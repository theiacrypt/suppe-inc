import {
  FACILITY_TIER_LABELS,
  FACILITY_TIER_MAP,
  getFacilityRoleForTierKey,
  NODE_MAP,
  REGION_MAP,
  REGIONS,
} from '../data';
import {
  canConnectCells,
  computeCellCannibalization,
  computeLocalInflationMult,
  computeOpCostFactor,
  computePriceElasticityFactor,
  computeRegionAndGlobalEconomy,
  computeSeasonalTempEffect,
  evaluateTransportCapability,
  getRegionFacilityStats,
  hasBlockadeBypass,
  isHubRole,
  requiresHubSupply,
  type TransportCapability,
} from './economy';
import { checkAndUnlockPaths } from './gearEngine';
import { recordTelemetryAction } from './telemetryLogger';
import {
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  clampHexRow,
  findNearestFreeLandHex,
  getParentHex,
  hexToLonLat,
  hexToWorldPx,
  isHexLand,
  isHexLandMaskHydrated,
  lonLatToHex,
  worldPxToHex,
  wrapHexCol,
} from './hexGrid';
import { REGION_LON_LAT } from '../data/regionIsoMap';
import { gridToLonLat, haversineKm, lonLatToGrid } from './mapProjection';
import {
  canBuildOnCell,
  findBestBuildCellInRegion,
  getCellIndex,
  getCellSeasonalTempC,
  getCellTerrainInfo,
  getNearestRegionId,
  getWorldGrid,
  GRID_H,
  GRID_SCALE,
  GRID_W,
  gridDistance,
  svgToGrid,
} from './worldGrid';
import {
  DIFFICULTY_CONFIG,
  type AggregatedModifiers,
  type BuildPreview,
  type FacilityInstance,
  type FacilityRole,
  type GameState,
  type HexLodLevel,
  type PlacedFacility,
  type RegionState,
  type RouteType,
  type SoupPhysics,
  type TerrainType,
} from '../types/game';

const MIN_FACILITY_SPACING_KM = 15;
const HEX_OCCUPIED_BUILD_ERROR =
  'Dieses Sechseck ist bereits bebaut – klicke darauf, um die Filiale zu bearbeiten.';
const HEX_OCCUPIED_PREVIEW_WARNING = 'Dieses Sechseck ist bereits bebaut.';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function resolveLonLat(
  gx: number,
  gy: number,
  exactLonLat?: { lon: number; lat: number }
): { lon: number; lat: number } {
  const base = exactLonLat ?? gridToLonLat(gx, gy, GRID_W, GRID_H);
  return { lon: round3(base.lon), lat: round3(base.lat) };
}

function snapLonLatToLod6Hex(
  rawLon: number,
  rawLat: number
): { hexCol: number; hexRow: number; lon: number; lat: number } {
  const { col: hexCol, row: hexRow } = lonLatToHex(rawLon, rawLat, HEX_MAX_LOD);
  const center = hexToLonLat(hexCol, hexRow, HEX_MAX_LOD);
  return {
    hexCol,
    hexRow,
    lon: round3(center.lon),
    lat: round3(center.lat),
  };
}

function getFacilityHexCoords(fac: PlacedFacility): { col: number; row: number } {
  if (
    typeof fac.hexCol === 'number' &&
    Number.isFinite(fac.hexCol) &&
    typeof fac.hexRow === 'number' &&
    Number.isFinite(fac.hexRow)
  ) {
    return { col: fac.hexCol, row: fac.hexRow };
  }
  const ll =
    fac.lon !== undefined && fac.lat !== undefined
      ? { lon: fac.lon, lat: fac.lat }
      : gridToLonLat(fac.gx, fac.gy, GRID_W, GRID_H);
  return lonLatToHex(ll.lon, ll.lat, HEX_MAX_LOD);
}

function buildOccupiedHexKeys(placed: PlacedFacility[]): Set<string> {
  const keys = new Set<string>();
  for (const fac of placed) {
    if (fac.role === 'satellite') continue;
    const hc = getFacilityHexCoords(fac);
    keys.add(`${hc.col},${hc.row}`);
  }
  return keys;
}

function isHexOccupiedByFacility(
  hexCol: number,
  hexRow: number,
  role: string,
  placed: PlacedFacility[]
): boolean {
  if (role === 'satellite') return false;
  for (const fac of placed) {
    if (fac.role === 'satellite') continue;
    const hc = getFacilityHexCoords(fac);
    if (hc.col === hexCol && hc.row === hexRow) {
      return true;
    }
  }
  return false;
}

function validateCellAtHex(
  gx: number,
  gy: number,
  hexCol: number,
  hexRow: number,
  role: FacilityRole,
  unlockedNodes: string[],
  terrain: TerrainType
): { valid: boolean; reason?: string } {
  if (role === 'satellite') {
    return { valid: true };
  }
  if (isHexLandMaskHydrated()) {
    const land = isHexLand(hexCol, hexRow, HEX_MAX_LOD);
    if (role === 'carrier') {
      if (!land || terrain === 0 || terrain === 1) {
        return { valid: true };
      }
      return {
        valid: false,
        reason: 'Suppen-Träger operieren nur auf Wasser oder an Küsten.',
      };
    }
    if (land) {
      return { valid: true };
    }
    return {
      valid: false,
      reason: 'Offenes Wasser ist gesperrt (nur mit Schwimmendem Suppen-Träger bebaubar).',
    };
  }
  return canBuildOnCell(gx, gy, role, unlockedNodes);
}

function findTooCloseFacility(
  lon: number,
  lat: number,
  role: string,
  placed: PlacedFacility[]
): { tooClose: boolean; distanceKm: number } {
  if (role === 'satellite') {
    return { tooClose: false, distanceKm: Infinity };
  }
  let minKm = Infinity;
  for (const other of placed) {
    if (other.role === 'satellite') continue;
    const oLL =
      other.lon !== undefined && other.lat !== undefined
        ? { lon: other.lon, lat: other.lat }
        : gridToLonLat(other.gx, other.gy, GRID_W, GRID_H);
    const latDiff = Math.abs(lat - oLL.lat);
    // Exact spherical lower bound: 1° lat >= 111.19 km, so latDiff * 110 >= minKm && latDiff > 0.16 (>17.7 km > 15 km) can never improve minKm or trigger tooClose
    if (latDiff > 0.16 && latDiff * 110 >= minKm) continue;
    const dKm = haversineKm(lon, lat, oLL.lon, oLL.lat);
    if (dKm < minKm) minKm = dKm;
    if (dKm < MIN_FACILITY_SPACING_KM) {
      return { tooClose: true, distanceKm: dKm };
    }
  }
  return { tooClose: false, distanceKm: minKm };
}

function coordDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Great-circle region distance normalized to legacy SVG units (~30 km/unit)
 * so real spherical routing (incl. trans-Pacific) keeps v3.0 delivery-day balance.
 */
function regionRouteDistance(fromId: string, toId: string): number {
  const a = REGION_LON_LAT[fromId];
  const b = REGION_LON_LAT[toId];
  if (a && b) {
    return haversineKm(a.lon, a.lat, b.lon, b.lat) / 30;
  }
  const from = REGION_MAP[fromId];
  const to = REGION_MAP[toId];
  if (from && to) {
    return coordDistance(from.mapCoords, to.mapCoords);
  }
  return 100;
}

function isMafiaFacilityTier(tierKey: string, unlockNodeId?: string): boolean {
  if (tierKey === 'waschsalon') return true;
  if (unlockNodeId && NODE_MAP[unlockNodeId]?.domain === 'mafia') return true;
  return false;
}

function addFacilityToList(list: FacilityInstance[], tierKey: string, delta = 1): FacilityInstance[] {
  const existing = list.find((f) => f.tierKey === tierKey);
  if (existing) {
    return list.map((f) =>
      f.tierKey === tierKey ? { ...f, count: f.count + delta } : f
    );
  }
  return [...list, { tierKey, count: delta }];
}

function removeFacilityFromList(list: FacilityInstance[], tierKey: string, delta = 1): FacilityInstance[] {
  return list
    .map((f) => (f.tierKey === tierKey ? { ...f, count: f.count - delta } : f))
    .filter((f) => f.count > 0);
}

export function syncRegionFacilitiesFromPlaced(
  regions: Record<string, RegionState>,
  placedFacilities: PlacedFacility[]
): Record<string, RegionState> {
  const countsByRegion: Record<string, Record<string, number>> = {};
  for (const fac of placedFacilities) {
    if (!countsByRegion[fac.regionId]) countsByRegion[fac.regionId] = {};
    countsByRegion[fac.regionId][fac.tierKey] =
      (countsByRegion[fac.regionId][fac.tierKey] ?? 0) + 1;
  }

  const next: Record<string, RegionState> = {};
  for (const r of REGIONS) {
    const rs = regions[r.id];
    if (!rs) continue;
    const map = countsByRegion[r.id] ?? {};
    const list: FacilityInstance[] = Object.entries(map).map(([tierKey, count]) => ({
      tierKey,
      count,
    }));
    next[r.id] = {
      ...rs,
      facilities: list,
    };
  }
  return next;
}

export function findNearestActiveRegion(
  targetRegionId: string,
  state: GameState
): string | null {
  const target = REGION_MAP[targetRegionId];
  if (!target) return state.hqRegionId;

  let bestId: string | null = null;
  let bestDist = Infinity;

  for (const r of REGIONS) {
    if (r.id === targetRegionId) continue;
    const rs = state.regions[r.id];
    if (!rs) continue;
    const { totalCount } = getRegionFacilityStats(rs);
    if (totalCount <= 0) continue;

    let dist = regionRouteDistance(r.id, targetRegionId);
    if (r.neighbors.includes(targetRegionId)) {
      dist *= 0.45;
    } else if (r.seaRoutes.includes(targetRegionId) || r.airRoutes.includes(targetRegionId)) {
      dist *= 0.72;
    }
    if (dist < bestDist) {
      bestDist = dist;
      bestId = r.id;
    }
  }

  return bestId ?? state.hqRegionId;
}

export function chooseBestRoute(
  fromRegionId: string | null,
  toRegionId: string,
  unlockedNodes: string[],
  mods: AggregatedModifiers,
  physics: SoupPhysics
): { routeType: RouteType; deliveryDays: number } {
  const to = REGION_MAP[toRegionId];
  if (!to || !fromRegionId || fromRegionId === toRegionId) {
    return { routeType: 'land', deliveryDays: 0.5 };
  }
  const from = REGION_MAP[fromRegionId];
  if (!from) {
    return { routeType: 'land', deliveryDays: 2 };
  }

  const owned = new Set(unlockedNodes);
  const dist = regionRouteDistance(fromRegionId, toRegionId);

  const hasRocket = owned.has('inf_raum_raketen');
  const hasMilitary =
    owned.has('inf_mil_luftabwurf') || owned.has('inf_mil_drohnen_schwarm');
  const hasAnt =
    owned.has('inf_bio_ameisenstrassen') || owned.has('inf_bio_schwarm_drohnen');
  const hasAir = owned.has('inf_ind_flugzeug') || (from.hasAirport && to.hasAirport);
  const hasSea =
    from.seaRoutes.includes(toRegionId) ||
    to.seaRoutes.includes(fromRegionId) ||
    (from.hasPort && to.hasPort);

  let routeType: RouteType = 'land';
  let baseDays = 1.2 + dist / 85;

  if (hasRocket) {
    routeType = 'rocket';
    baseDays = 0.6 + dist / 480;
    if (physics.stability < 80) {
      baseDays += (80 - physics.stability) * 0.08;
    }
  } else if (hasMilitary) {
    routeType = 'military';
    baseDays = 0.9 + dist / 260;
    const reqStab = owned.has('inf_mil_drohnen_schwarm') ? 45 : 40;
    if (physics.stability < reqStab) {
      baseDays += (reqStab - physics.stability) * 0.1;
    }
  } else if (hasAnt) {
    routeType = 'ant';
    baseDays = 1.1 + dist / 220;
    const reqStab = owned.has('inf_bio_schwarm_drohnen') ? 35 : 30;
    if (physics.stability < reqStab) {
      baseDays += (reqStab - physics.stability) * 0.09;
    }
  } else if (from.neighbors.includes(toRegionId)) {
    routeType = 'land';
    baseDays = 0.8 + dist / 110;
  } else if (
    hasAir &&
    (from.airRoutes.includes(toRegionId) || owned.has('inf_ind_flugzeug') || dist > 180)
  ) {
    routeType = 'air';
    baseDays = 1.0 + dist / 240;
    if (owned.has('inf_ind_flugzeug') && physics.stability < 40) {
      baseDays += (40 - physics.stability) * 0.08;
    }
  } else if (hasSea) {
    routeType = 'sea';
    baseDays = 1.8 + dist / 115;
  } else {
    routeType = 'land';
    baseDays = 1.6 + dist / 75;
  }

  const speedTrim = Math.max(0.5, 1 - Math.min(mods.expansionSpeed, 200) * 0.0022);
  const deliveryDays = Math.max(0.5, Math.round(baseDays * speedTrim * 10) / 10);

  return { routeType, deliveryDays };
}

function estimateNearestHubForCell(
  state: GameState,
  gx: number,
  gy: number,
  tierKey: string,
  role: ReturnType<typeof getFacilityRoleForTierKey>,
  terrainSpeedMult: number
): { deliveryDays: number; hubSupplyRatio: number } {
  if (role === 'satellite') {
    return { deliveryDays: 0.2, hubSupplyRatio: 1 };
  }
  if (isHubRole(role)) {
    return { deliveryDays: 0.4, hubSupplyRatio: 1 };
  }

  const hubs = state.placedFacilities.filter((f) => isHubRole(f.role));
  const needsHub = requiresHubSupply(tierKey, role);
  const owned = new Set(state.unlockedNodes);
  const hasRocket = owned.has('inf_raum_raketen');
  const hasAnt =
    owned.has('inf_bio_ameisenstrassen') || owned.has('inf_bio_schwarm_drohnen');
  const antFactor = state.domainSystems?.biology?.antThroughputFactor ?? 1.0;
  const speedBonus = Math.max(
    0.45,
    1 - Math.min(state.mods.expansionSpeed, 200) * 0.0022
  );

  if (hubs.length === 0) {
    return {
      deliveryDays: 0.65,
      hubSupplyRatio: needsHub ? 0.62 : 1,
    };
  }

  let bestHub: PlacedFacility | null = null;
  let bestDist = Infinity;
  for (const h of hubs) {
    const d = gridDistance(gx, gy, h.gx, h.gy);
    if (d < bestDist) {
      bestDist = d;
      bestHub = h;
    }
  }

  if (!bestHub) {
    return { deliveryDays: 0.8, hubSupplyRatio: needsHub ? 0.62 : 1 };
  }

  const speedDiv = hasRocket
    ? 28 * GRID_SCALE
    : hasAnt
    ? 14 * GRID_SCALE * antFactor
    : 9.5 * GRID_SCALE * Math.max(0.35, terrainSpeedMult);
  const deliveryDays = clamp(
    (0.35 + bestDist / Math.max(2, speedDiv)) * speedBonus,
    0.3,
    10
  );
  const hubSupplyRatio = needsHub ? clamp(bestHub.supplyRatio || 1, 0.25, 1) : 1;
  return { deliveryDays: round2(deliveryDays), hubSupplyRatio: round2(hubSupplyRatio) };
}

export function computeBuildPreviewAtCell(
  state: GameState,
  gx: number,
  gy: number,
  tierKey: string,
  exactLonLat?: { lon: number; lat: number }
): BuildPreview {
  const grid = getWorldGrid();
  const tier = FACILITY_TIER_MAP[tierKey] ?? FACILITY_TIER_MAP['stand'];
  const role = tier.role ?? getFacilityRoleForTierKey(tier.key);
  const idx = getCellIndex(gx, gy);
  const terrain = grid.terrain[idx] as TerrainType;
  const terrainInfo = getCellTerrainInfo(terrain);
  const rawLL = resolveLonLat(gx, gy, exactLonLat);
  const snapped = snapLonLatToLod6Hex(rawLL.lon, rawLL.lat);
  const cellCheck = validateCellAtHex(
    gx,
    gy,
    snapped.hexCol,
    snapped.hexRow,
    role,
    state.unlockedNodes,
    terrain
  );
  const regionId = getNearestRegionId(gx, gy);
  const region = REGION_MAP[regionId] ?? REGIONS[0];
  const rs = state.regions[region.id];
  const diff = DIFFICULTY_CONFIG[state.difficulty];

  const isMountainMonastery =
    terrain === 3 && role === 'temple' && state.unlockedNodes.includes('inf_guru_kloster_kueche');
  const costMult =
    role === 'satellite' || role === 'carrier'
      ? 1.0
      : isMountainMonastery
      ? 1.0
      : terrainInfo.buildCostMult;
  const buildCostEur = Math.round(tier.buildCostEur * costMult);

  const payWithDirtyCash = isMafiaFacilityTier(tier.key, tier.unlockNodeId);
  const dirtyAvail = payWithDirtyCash ? Math.max(0, state.domainSystems?.mafia?.dirtyEur ?? 0) : 0;
  const canAfford = state.eur + dirtyAvail >= buildCostEur;

  const localTempC = Math.round(getCellSeasonalTempC(idx, state.day) * 10) / 10;
  const tempEffect = computeSeasonalTempEffect(
    localTempC,
    state.physics,
    state.mods.activeTags
  );
  const popDensity = grid.population[idx];
  const wealthIdx = grid.wealthPrice[idx];
  const localComp = grid.baseCompetition[idx];
  const localControlPct = Math.round(grid.authorityControl[idx]);
  const localRentMult = round2(clamp(0.75 + wealthIdx * 0.32, 0.55, 1.65));

  const fromId =
    region.id === state.hqRegionId
      ? null
      : rs?.connectedFromId ?? findNearestActiveRegion(region.id, state);
  const route =
    region.id === state.hqRegionId
      ? { routeType: 'land' as RouteType, deliveryDays: 0.5 }
      : chooseBestRoute(fromId, region.id, state.unlockedNodes, state.mods, state.physics);

  const hubEst = estimateNearestHubForCell(
    state,
    gx,
    gy,
    tier.key,
    role,
    terrainInfo.landSpeedMult
  );
  const deliveryDays =
    rs?.isBlocked && !hasBlockadeBypass(state.mods.activeTags)
      ? hubEst.deliveryDays + 4
      : hubEst.deliveryDays;

  const { cannibalizationPct, demandShareFactor } =
    role === 'satellite' || isHubRole(role)
      ? { cannibalizationPct: 0, demandShareFactor: 1 }
      : computeCellCannibalization(
          gx,
          gy,
          tier.reachRadius,
          tier.capacity,
          state.placedFacilities,
          undefined,
          { lon: snapped.lon, lat: snapped.lat },
          tier.key
        );

  const dynComp = rs?.dynamicCompetitionBonus ?? 0;
  const effRes = clamp(
    (region.fastFoodResistance * 0.6 + localComp * 0.4) * diff.resistanceMult +
      dynComp -
      state.mods.fastFoodBreak * 1.05 -
      state.physics.addiction * 0.32 -
      state.physics.nutrition * 0.16,
    0,
    98
  );

  // Estimate daily portions & profit
  let estimatedDailyPortions = 0;
  let estimatedDailyProfitEur = 0;
  let spoilagePct = 0;

  const opCostFactor = computeOpCostFactor(state.mods.opCostMult);
  const localInflationMult = computeLocalInflationMult(
    rs?.marketShare ?? 0,
    state.mods.activeTags
  );

  if (role === 'satellite' || isHubRole(role) || role === 'launder') {
    const upkeep = tier.upkeepEur * opCostFactor * diff.costMult * localInflationMult;
    const directRev =
      role === 'launder'
        ? 95 * diff.revenueMult
        : role === 'spaceport'
        ? 120 * diff.revenueMult
        : 0;
    estimatedDailyProfitEur = round2(directRev - upkeep);
  } else {
    const pm = clamp(rs?.priceMultiplier ?? 1.0, 0.7, 1.6);
    const elasticity = computePriceElasticityFactor(pm, state.physics.addiction);
    const resistanceFactor = Math.max(0.14, 1 - effRes / 118);
    const popFactor = 0.62 + popDensity * 0.62;
    const demandBoost =
      1 +
      Math.min(state.mods.demand, 600) * 0.0038 +
      state.physics.addiction * 0.0052 +
      state.physics.nutrition * 0.0025;
    const rawUtil = clamp(
      0.72 *
        popFactor *
        demandBoost *
        resistanceFactor *
        tempEffect.demandMult *
        demandShareFactor *
        elasticity,
      0.08,
      1.32
    );
    estimatedDailyPortions = Math.max(
      1,
      Math.round(tier.capacity * rawUtil * hubEst.hubSupplyRatio)
    );

    let rawSp = 0.02;
    if (deliveryDays <= state.physics.shelfLifeDays) {
      rawSp = clamp(0.015 + Math.max(0, deliveryDays - 0.5) * 0.014, 0.01, 0.08);
    } else {
      rawSp = Math.min(
        0.85,
        0.06 + ((deliveryDays - state.physics.shelfLifeDays) / Math.max(1, state.physics.shelfLifeDays)) * 0.45
      );
    }
    const spRed = Math.max(0.08, 1 - Math.max(0, state.mods.spoilageReduction) / 100);
    const spRate = clamp(rawSp * tempEffect.spoilageMult * spRed, 0.005, 0.92);
    spoilagePct = Math.round(spRate * 100);

    const basePrice =
      region.wealth === 'high' ? 4.8 : region.wealth === 'medium' ? 3.4 : 2.2;
    const wealthPriceAdj = clamp(0.85 + (wealthIdx - 0.6) * 0.28, 0.72, 1.38);
    const revFactor =
      state.mods.revenueMult >= 0
        ? 1 + Math.log1p(state.mods.revenueMult / 100) * 0.22
        : Math.max(0.65, 1 + state.mods.revenueMult / 200);
    const prestigeBonus = 1 + Math.log1p(Math.max(0, state.mods.prestige) / 120) * 0.1;
    const addictionPriceBonus = 1 + state.physics.addiction * 0.0014;
    const rawPrice =
      basePrice *
      wealthPriceAdj *
      pm *
      revFactor *
      prestigeBonus *
      addictionPriceBonus *
      diff.revenueMult;
    const maxWillingnessPrice =
      basePrice * wealthPriceAdj * (state.physics.addiction >= 75 ? 2.15 : 1.75);
    const price = Math.min(rawPrice, maxWillingnessPrice);

    const grossRev = estimatedDailyPortions * price;
    const netRev = grossRev * (1 - spRate);
    const estUtil = estimatedDailyPortions / Math.max(1, tier.capacity);
    const ingredientRatio = clamp(
      0.40 + Math.max(0, revFactor - 1) * 0.28 + Math.max(0, estUtil - 0.72) * 0.14,
      0.39,
      0.59
    );
    const ingCost = grossRev * ingredientRatio;
    const serviceLoadMult = 1 + Math.max(0, estUtil - 0.68) * 0.6;
    const revScaleMult = 1 + Math.max(0, revFactor - 1) * 0.42;
    const cellRentFactor = clamp(0.68 + wealthIdx * 0.36, 0.52, 1.54);
    const rentCost =
      Math.max(18, tier.upkeepEur * 0.36) *
      cellRentFactor *
      localInflationMult *
      revScaleMult *
      opCostFactor *
      diff.costMult;
    const staffCost =
      Math.max(16, tier.upkeepEur * 0.41) *
      cellRentFactor *
      localInflationMult *
      serviceLoadMult *
      ((state.mods.activeTags['ratten_kueche'] ?? 0) > 0 ? 0.8 : 1.0) *
      opCostFactor *
      diff.costMult;
    const logCost =
      (tier.upkeepEur * 0.12 +
        deliveryDays * (2.2 + tier.capacity * 0.012) +
        grossRev * 0.15) *
      opCostFactor *
      diff.costMult;

    estimatedDailyProfitEur = round2(netRev - (ingCost + rentCost + staffCost + logCost));
  }

  const warnings: string[] = [];
  if (!cellCheck.valid && cellCheck.reason) {
    warnings.push(cellCheck.reason);
  }
  if (role === 'satellite') {
    const { orbitalSlotsUsed, orbitalSlotsMax } = state.domainSystems.space;
    if (orbitalSlotsUsed >= orbitalSlotsMax) {
      warnings.push(
        `Alle Orbital-Slots belegt (${orbitalSlotsUsed}/${orbitalSlotsMax}) – Weltraumbahnhof bauen!`
      );
    }
  }
  if (cellCheck.valid && tempEffect.penalty >= 0.25) {
    warnings.push(`Jahreszeit gerade ungünstig (${tempEffect.label})`);
  }
  if (cellCheck.valid && cannibalizationPct >= 25) {
    warnings.push('Liegt nah an einer eigenen Filiale — kann sich Kunden abjagen.');
  }
  if (cellCheck.valid && requiresHubSupply(tier.key, role) && hubEst.hubSupplyRatio < 0.95) {
    warnings.push(
      state.placedFacilities.some((f) => isHubRole(f.role))
        ? 'Nächster Hub ist ausgelastet — bau einen weiteren Hub in der Nähe.'
        : 'Noch kein Hub vorhanden — die Filiale läuft vorerst nur mit Notversorgung.'
    );
  }
  if (cellCheck.valid && deliveryDays > state.physics.shelfLifeDays) {
    warnings.push('Der Lieferweg ist lang — ein Hub in der Nähe oder bessere Haltbarkeit hilft.');
  }
  if (cellCheck.valid && costMult > 1.01) {
    warnings.push(`Aufwendiges Gelände (${terrainInfo.label}) — etwas höhere Baukosten.`);
  }
  if (payWithDirtyCash && dirtyAvail > 0) {
    warnings.push('Nutzt für den Bau zuerst Schwarzgeld.');
  }
  if (cellCheck.valid && estimatedDailyProfitEur < 0 && role === 'retail') {
    warnings.push('Dieser Standort würde aktuell Verlust machen.');
  }

  const hexOccupied = isHexOccupiedByFacility(
    snapped.hexCol,
    snapped.hexRow,
    role,
    state.placedFacilities
  );
  const hexOccupiedWarning = hexOccupied ? HEX_OCCUPIED_PREVIEW_WARNING : undefined;

  const spacingCheck = findTooCloseFacility(
    snapped.lon,
    snapped.lat,
    role,
    state.placedFacilities
  );
  const spacingWarning =
    !hexOccupied && spacingCheck.tooClose
      ? `Zu nah an bestehender Filiale (< ${MIN_FACILITY_SPACING_KM} km)`
      : undefined;
  if (spacingWarning) {
    warnings.unshift(spacingWarning);
  }
  if (hexOccupiedWarning) {
    warnings.unshift(hexOccupiedWarning);
  }

  const sealedUntilDay = state.governance?.probation?.sealedRegionsUntilDay?.[region.id] ?? 0;
  const isRegionSealed = sealedUntilDay > state.day;
  const sealedReason = isRegionSealed
    ? `Behördliche Standortsperre bis Tag ${sealedUntilDay} (Vollstreckungsauflage).`
    : undefined;
  if (sealedReason) {
    warnings.unshift(sealedReason);
  }

  const connectivity = checkBuildConnectivity(state, gx, gy, region.id, role);
  if (!connectivity.ok && connectivity.reason) {
    warnings.unshift(connectivity.reason);
  }
  const effectiveBuildCost = computeEffectiveBuildCost(
    state,
    tier,
    terrain,
    role,
    region.id,
    terrainInfo.buildCostMult
  );
  const canAffordEff = state.eur + dirtyAvail >= effectiveBuildCost;
  const placementBlocked = !connectivity.ok || hexOccupied || spacingCheck.tooClose || isRegionSealed;

  return {
    regionId: region.id,
    tier,
    buildCostEur: effectiveBuildCost,
    canAfford: canAffordEff && !placementBlocked,
    climateFitLabel: tempEffect.label,
    climatePenaltyPct: Math.round(tempEffect.penalty * 100),
    effectiveResistance: Math.round(effRes),
    deliveryDays,
    spoilagePct,
    estimatedDailyProfitEur,
    estimatedDailyPortions,
    routeType: route.routeType,
    warnings,
    gx,
    gy,
    terrain,
    terrainLabel: terrainInfo.label,
    terrainValid: cellCheck.valid && !placementBlocked,
    cannibalizationPct: Math.round(cannibalizationPct),
    localTempC,
    localRentMult,
    localControlPct,
    hubSupplyRatio: hubEst.hubSupplyRatio,
    role,
    payWithDirtyCash,
    transportClass: connectivity.transportClass,
    hubDistanceDeg: connectivity.distanceDeg,
    connectivityBlocked: placementBlocked,
    blockedReason: sealedReason
      ? sealedReason
      : !connectivity.ok
      ? connectivity.reason
      : hexOccupiedWarning ?? spacingWarning,
    hexCol: snapped.hexCol,
    hexRow: snapped.hexRow,
    hexLod: HEX_MAX_LOD,
  };
}

export function computeBuildPreview(
  state: GameState,
  regionId: string,
  tierKey: string
): BuildPreview {
  const tier = FACILITY_TIER_MAP[tierKey] ?? FACILITY_TIER_MAP['stand'];
  const role = tier.role ?? getFacilityRoleForTierKey(tier.key);
  const reg = REGION_MAP[regionId];
  const cell = reg
    ? findBestBuildCellInRegion(regionId, state.placedFacilities, role, state.unlockedNodes)
    : svgToGrid(512, 148);
  return computeBuildPreviewAtCell(state, cell.gx, cell.gy, tierKey);
}

function computeEffectiveBuildCost(
  state: GameState,
  tier: { key: string; buildCostEur: number },
  terrain: TerrainType,
  role: string,
  regionId: string,
  terrainMult: number
): number {
  const isMountainMonastery =
    terrain === 3 && role === 'temple' && state.unlockedNodes.includes('inf_guru_kloster_kueche');
  let costMult =
    role === 'satellite' || role === 'carrier'
      ? 1.0
      : isMountainMonastery
      ? 1.0
      : terrainMult;

  // Pyro Arctic melt: -75% build cost in Greenland/Iceland/arctic terrain
  const hasArcticMelt =
    state.unlockedNodes.includes('inf_pyro_eis_schmelze') ||
    (state.mods.activeTags['eis_schmelze'] ?? 0) > 0;
  if (hasArcticMelt && (regionId === 'reg_gl' || regionId === 'reg_is' || terrain === 5)) {
    costMult *= 0.25;
  }

  // Pyro Cryogenic rocket fuel: -60% Raumfahrt build costs
  if (
    state.unlockedNodes.includes('rez_pyro_raketentreibstoff') &&
    (role === 'spaceport' || role === 'satellite' || tier.key === 'mondkantine')
  ) {
    costMult *= 0.4;
  }

  // Explosiv Robot factory: -35% mega-structure build costs
  if (
    state.unlockedNodes.includes('inf_exp_roboter_fabrik') &&
    (tier.key === 'megakuppel' || tier.key === 'grosskueche' || tier.key === 'bunker')
  ) {
    costMult *= 0.65;
  }

  // Explosiv Mountain blasting: halve mountain build penalty
  if (terrain === 3 && state.unlockedNodes.includes('inf_exp_gebirgssprengung')) {
    costMult = Math.min(costMult, 1.05);
  }

  return Math.max(100, Math.round(tier.buildCostEur * costMult));
}

export function checkBuildConnectivity(
  state: GameState,
  gx: number,
  gy: number,
  regionId: string,
  role: string,
  precomputedCap?: TransportCapability
): {
  ok: boolean;
  hubId: string | null;
  distanceDeg: number;
  transportClass: 'local' | 'land' | 'sea' | 'air' | 'secret';
  reason?: string;
} {
  // First facility ever, or orbital satellite / sea carrier can deploy freely
  if (state.placedFacilities.length === 0 || role === 'satellite' || role === 'carrier') {
    return { ok: true, hubId: null, distanceDeg: 0, transportClass: 'local' };
  }

  const cap = precomputedCap ?? evaluateTransportCapability(state.unlockedNodes, state.mods.activeTags);
  let bestOk: {
    hubId: string | null;
    distanceDeg: number;
    transportClass: 'local' | 'land' | 'sea' | 'air' | 'secret';
  } | null = null;
  let nearestReason: string | undefined;
  let nearestDist = Infinity;

  for (const fac of state.placedFacilities) {
    if (fac.role === 'satellite') continue;
    const conn = canConnectCells(fac.gx, fac.gy, gx, gy, regionId, state, cap);
    if (conn.distanceDeg < nearestDist) {
      nearestDist = conn.distanceDeg;
      nearestReason = conn.reason;
    }
    if (!conn.ok) continue;
    if (!bestOk || conn.distanceDeg < bestOk.distanceDeg) {
      bestOk = {
        hubId: isHubRole(fac.role) ? fac.id : null,
        distanceDeg: conn.distanceDeg,
        transportClass: conn.transportClass,
      };
    }
  }

  if (bestOk) {
    return { ok: true, ...bestOk };
  }
  return {
    ok: false,
    hubId: null,
    distanceDeg: Number.isFinite(nearestDist) ? nearestDist : 0,
    transportClass: 'sea',
    reason:
      nearestReason ??
      'Kein See- oder Luftweg aus deinem Netzwerk erreichbar. Schalte Übersee-Containerterminals oder Frachtflugzeuge frei.',
  };
}

export function buildFacilityAtCell(
  state: GameState,
  gx: number,
  gy: number,
  tierKey: string,
  isAuto = false,
  exactLonLat?: { lon: number; lat: number }
): { ok: boolean; error?: string; state: GameState } {
  const unlockedTier = state.mods.unlockedFacilityTiers.find((t) => t.key === tierKey);
  if (!unlockedTier) {
    return { ok: false, error: 'Dieser Filialtyp ist noch nicht freigeschaltet.', state };
  }

  const role = unlockedTier.role ?? getFacilityRoleForTierKey(unlockedTier.key);
  const grid = getWorldGrid();
  const terrain = grid.terrain[getCellIndex(gx, gy)] as TerrainType;
  const rawLL = resolveLonLat(gx, gy, exactLonLat);
  const snapped = snapLonLatToLod6Hex(rawLL.lon, rawLL.lat);

  const cellCheck = validateCellAtHex(
    gx,
    gy,
    snapped.hexCol,
    snapped.hexRow,
    role,
    state.unlockedNodes,
    terrain
  );
  if (!cellCheck.valid) {
    return { ok: false, error: cellCheck.reason ?? 'Ungültiges Terrain.', state };
  }

  if (
    isHexOccupiedByFacility(
      snapped.hexCol,
      snapped.hexRow,
      role,
      state.placedFacilities
    )
  ) {
    return { ok: false, error: HEX_OCCUPIED_BUILD_ERROR, state };
  }

  const spacingCheck = findTooCloseFacility(
    snapped.lon,
    snapped.lat,
    role,
    state.placedFacilities
  );
  if (spacingCheck.tooClose) {
    return {
      ok: false,
      error: `Zu nah an bestehender Filiale (< ${MIN_FACILITY_SPACING_KM} km).`,
      state,
    };
  }

  const targetRegionId = getNearestRegionId(gx, gy);
  const sealedUntilDay = state.governance?.probation?.sealedRegionsUntilDay?.[targetRegionId] ?? 0;
  if (sealedUntilDay > state.day) {
    return {
      ok: false,
      error: `Behördliche Standortsperre bis Tag ${sealedUntilDay} (Vollstreckungsauflage).`,
      state,
    };
  }
  const connectivity = checkBuildConnectivity(state, gx, gy, targetRegionId, role);
  if (!connectivity.ok) {
    return {
      ok: false,
      error: connectivity.reason ?? 'Standort ist nicht mit deinem Liefernetzwerk verbunden.',
      state,
    };
  }

  // Enforce orbital slot cap for satellites
  if (role === 'satellite') {
    const { orbitalSlotsUsed, orbitalSlotsMax } = state.domainSystems.space;
    if (orbitalSlotsUsed >= orbitalSlotsMax) {
      return {
        ok: false,
        error: `Keine freien Orbital-Slots (${orbitalSlotsUsed}/${orbitalSlotsMax}). Baue einen Weltraumbahnhof!`,
        state,
      };
    }
  }

  const terrainInfo = getCellTerrainInfo(terrain);
  const buildCostEur = computeEffectiveBuildCost(
    state,
    unlockedTier,
    terrain,
    role,
    targetRegionId,
    terrainInfo.buildCostMult
  );

  const isMafia = isMafiaFacilityTier(unlockedTier.key, unlockedTier.unlockNodeId);
  const dirtyAvail = isMafia ? Math.max(0, state.domainSystems.mafia.dirtyEur) : 0;

  let nextDirty = state.domainSystems.mafia.dirtyEur;
  let nextEur = state.eur;

  if (isAuto) {
    // Auto-expansion charges clean EUR if available (callers guard budget when needed)
    if (nextEur < buildCostEur) {
      return { ok: false, error: 'Auto-Expansion: Budget erschöpft.', state };
    }
    nextEur = round2(nextEur - buildCostEur);
  } else if (isMafia) {
    if (nextEur + dirtyAvail < buildCostEur) {
      return {
        ok: false,
        error: `Zu wenig Budget (${Math.floor(nextEur)} € sauber + ${Math.floor(dirtyAvail)} € dirty / ${buildCostEur} €).`,
        state,
      };
    }
    const fromDirty = Math.min(dirtyAvail, buildCostEur);
    const fromClean = buildCostEur - fromDirty;
    nextDirty = round2(dirtyAvail - fromDirty);
    nextEur = round2(nextEur - fromClean);
  } else {
    if (nextEur < buildCostEur) {
      return {
        ok: false,
        error: `Zu wenig sauberes Budget (${Math.floor(nextEur)} € / ${buildCostEur} €).`,
        state,
      };
    }
    nextEur = round2(nextEur - buildCostEur);
  }

  const regionId = getNearestRegionId(gx, gy);
  const rs = state.regions[regionId];
  if (!rs) {
    return { ok: false, error: 'Regionsstatus fehlt.', state };
  }

  const fromId =
    regionId === state.hqRegionId
      ? null
      : rs.connectedFromId ?? findNearestActiveRegion(regionId, state);
  const route =
    regionId === state.hqRegionId
      ? { routeType: 'land' as RouteType, deliveryDays: 0.5 }
      : chooseBestRoute(fromId, regionId, state.unlockedNodes, state.mods, state.physics);

  const newFac: PlacedFacility = {
    id: `fac_${state.nextFacilitySeq}`,
    tierKey: unlockedTier.key,
    role,
    gx,
    gy,
    lon: snapped.lon,
    lat: snapped.lat,
    hexCol: snapped.hexCol,
    hexRow: snapped.hexRow,
    regionId,
    builtDay: state.day,
    isAuto,
    hubId: null,
    supplyRatio: 1,
    utilization: 0.7,
    cannibalizationPct: 0,
    dailyProfitEur: 0,
    dailyPortions: 0,
    dailySpoilageRate: 0,
    deliveryDays: route.deliveryDays,
    sightingScore: 0,
  };

  const nextPlaced = [...state.placedFacilities, newFac];
  const updatedRegions = {
    ...state.regions,
    [regionId]: {
      ...rs,
      facilities: addFacilityToList(rs.facilities, unlockedTier.key, 1),
      connectedFromId: fromId,
      activeRouteType: route.routeType,
      effectiveDeliveryDays: route.deliveryDays,
    },
  };

  const nextResourcePools =
    nextDirty !== state.domainSystems.mafia.dirtyEur && state.resourcePools?.shadow_cash
      ? {
          ...state.resourcePools,
          shadow_cash: {
            ...state.resourcePools.shadow_cash,
            amount: nextDirty,
          },
        }
      : state.resourcePools;

  const draft: GameState = {
    ...state,
    eur: nextEur,
    ...(nextResourcePools ? { resourcePools: nextResourcePools } : {}),
    domainSystems: {
      ...state.domainSystems,
      mafia: {
        ...state.domainSystems.mafia,
        dirtyEur: nextDirty,
      },
      space:
        role === 'satellite'
          ? {
              ...state.domainSystems.space,
              orbitalSlotsUsed: state.domainSystems.space.orbitalSlotsUsed + 1,
            }
          : role === 'spaceport'
          ? {
              ...state.domainSystems.space,
              spaceportCount: state.domainSystems.space.spaceportCount + 1,
              orbitalSlotsMax: state.domainSystems.space.orbitalSlotsMax + 2,
            }
          : state.domainSystems.space,
    },
    regions: updatedRegions,
    placedFacilities: nextPlaced,
    nextFacilitySeq: state.nextFacilitySeq + 1,
    stats: {
      ...state.stats,
      totalFacilitiesBuilt: state.stats.totalFacilitiesBuilt + 1,
    },
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const label = FACILITY_TIER_LABELS[unlockedTier.key] ?? unlockedTier.key;
  const regionName = REGION_MAP[regionId]?.name ?? regionId;
  const withTelemetry = recordTelemetryAction(
    draft,
    'BUILD',
    `${isAuto ? '[Auto] ' : ''}${label} in ${regionName} (${gx},${gy}) für ${buildCostEur} €`
  );
  const nextBuildTimeline = [
    ...(withTelemetry.buildTimeline ?? []),
    {
      day: state.day,
      tierKey: unlockedTier.key,
      regionId,
      gx,
      gy,
      costEur: buildCostEur,
      isAuto,
      hubId: connectivity.hubId,
      distanceDeg: connectivity.distanceDeg,
      transportType: connectivity.transportClass,
    },
  ];

  const baseBuiltState: GameState = {
    ...draft,
    regions: econ.regions,
    placedFacilities: econ.placedFacilities,
    finance: econ.finance,
    globalMarketShare: econ.globalMarketShare,
    telemetry: {
      ...withTelemetry,
      buildTimeline: nextBuildTimeline,
    },
  };

  const pathRes = checkAndUnlockPaths(baseBuiltState);
  if (pathRes.newReveals.length === 0) {
    return {
      ok: true,
      state: {
        ...baseBuiltState,
        unlockedPaths: pathRes.unlockedPaths,
        seenPathPopups: pathRes.seenPathPopups,
        discoveredSecrets: pathRes.syncedSecrets,
      },
    };
  }

  const nextPendingReveals = [
    ...(baseBuiltState.pendingPathReveals ?? []),
    ...pathRes.newReveals.filter(
      (r) => !(baseBuiltState.pendingPathReveals ?? []).some((e) => e.id === r.id)
    ),
  ];
  const nextNews = [...pathRes.news, ...baseBuiltState.news].slice(0, 120);

  return {
    ok: true,
    state: {
      ...baseBuiltState,
      unlockedPaths: pathRes.unlockedPaths,
      seenPathPopups: pathRes.seenPathPopups,
      discoveredSecrets: pathRes.syncedSecrets,
      pendingPathReveals: nextPendingReveals,
      speed: nextPendingReveals.length > 0 && !isAuto ? 0 : baseBuiltState.speed,
      news: nextNews,
    },
  };
}

export function buildFacilityInRegion(
  state: GameState,
  regionId: string,
  tierKey: string
): { ok: boolean; error?: string; state: GameState } {
  const region = REGION_MAP[regionId];
  if (!region) {
    return { ok: false, error: 'Region nicht gefunden.', state };
  }
  const tier = FACILITY_TIER_MAP[tierKey] ?? FACILITY_TIER_MAP['stand'];
  const role = tier.role ?? getFacilityRoleForTierKey(tier.key);
  const cell = findBestBuildCellInRegion(
    regionId,
    state.placedFacilities,
    role,
    state.unlockedNodes
  );
  return buildFacilityAtCell(state, cell.gx, cell.gy, tierKey, false);
}

export function setRegionPriceMultiplier(
  state: GameState,
  regionId: string,
  multiplier: number,
  logTelemetry = true
): GameState {
  const rs = state.regions[regionId];
  if (!rs) return state;

  const prevMult = round2(rs.priceMultiplier ?? 1.0);
  const clamped = round2(clamp(multiplier, 0.7, 1.6));
  const draft: GameState = {
    ...state,
    regions: {
      ...state.regions,
      [regionId]: {
        ...rs,
        priceMultiplier: clamped,
      },
    },
  };
  const econ = computeRegionAndGlobalEconomy(draft, false);
  const shouldLog = logTelemetry && Math.abs(clamped - prevMult) >= 0.01;
  const telemetry = shouldLog
    ? (() => {
        const t = recordTelemetryAction(
          draft,
          'PRICE',
          `PRICE ${regionId}: ${prevMult.toFixed(2)} -> ${clamped.toFixed(2)}`
        );
        return {
          ...t,
          priceChanges: [
            ...(t.priceChanges ?? []),
            { day: state.day, regionId, fromMult: prevMult, toMult: clamped },
          ],
        };
      })()
    : state.telemetry;

  return {
    ...draft,
    regions: econ.regions,
    placedFacilities: econ.placedFacilities,
    finance: econ.finance,
    globalMarketShare: econ.globalMarketShare,
    telemetry,
  };
}

export function runAutoExpansion(state: GameState): {
  state: GameState;
  newRegionIds: string[];
  newSatelliteCount: number;
} {
  const mode = state.mods.expansionMode;
  if (mode === 'manual' || state.autoExpansionPaused === true) {
    return { state, newRegionIds: [], newSatelliteCount: 0 };
  }
  if (state.finance.profitMarginPct < 8 && state.finance.totalFacilities >= 10) {
    return { state, newRegionIds: [], newSatelliteCount: 0 };
  }

  const grid = getWorldGrid();
  const workingPlaced = [...state.placedFacilities];
  const autoOccupiedHexKeys = buildOccupiedHexKeys(workingPlaced);
  let nextSeq = state.nextFacilitySeq;
  let workingEur = state.eur;
  const nextRegions = { ...state.regions };
  const newRegionIds: string[] = [];
  let newSatelliteCount = 0;
  const autoBuildEntries = [...(state.telemetry?.buildTimeline ?? [])];
  const AUTO_FRANCHISE_COST_MULT = 0.65;
  const MIN_AUTO_POP = 0.08;
  const SMALL_RETAIL_KEYS = new Set(['stand', 'dreirad', 'foodtruck']);

  const activeRegionIds = REGIONS.filter(
    (r) => getRegionFacilityStats(nextRegions[r.id]).totalCount > 0
  ).map((r) => r.id);

  if (activeRegionIds.length === 0) {
    return { state, newRegionIds, newSatelliteCount };
  }

  const bypass = hasBlockadeBypass(state.mods.activeTags);
  const speedFactor = 1 + Math.max(0, state.mods.expansionSpeed) / 100;
  const maxPerRegion = mode === 'full_auto' ? 7 : 4;
  const owned = new Set(state.unlockedNodes);
  const transportCap = evaluateTransportCapability(state.unlockedNodes, state.mods.activeTags);

  // Smart Auto-Hub (Phase 1 Fix):
  // 1) Upgrade existing overloaded zentralkueche in-place to grosskueche BEFORE building new hubs.
  // 2) Never spam hubs into a region that already has >= 2 idle hubs (< 25% util) or built an auto-hub in the last 12 days.
  // 3) Place relief hubs near the actual overloaded/undersupplied cluster instead of random high-latitude cells.
  const existingHubs = workingPlaced.filter((f) => isHubRole(f.role));
  const totalHubOverloadDeficit = existingHubs.reduce((sum, h) => {
    const cap = FACILITY_TIER_MAP[h.tierKey]?.capacity ?? 0;
    return sum + Math.max(0, h.utilization - 1) * cap;
  }, 0);

  const AUTO_HUB_REGION_COOLDOWN_DAYS = 12;
  const idleHubsByRegion = new Map<string, number>();
  const lastAutoHubDayByRegion = new Map<string, number>();
  for (const h of existingHubs) {
    if (h.utilization < 0.25) {
      idleHubsByRegion.set(h.regionId, (idleHubsByRegion.get(h.regionId) ?? 0) + 1);
    }
    if (h.isAuto) {
      const prevDay = lastAutoHubDayByRegion.get(h.regionId) ?? -999;
      if (h.builtDay > prevDay) lastAutoHubDayByRegion.set(h.regionId, h.builtDay);
    }
  }

  const undersuppliedByRegion = new Map<string, PlacedFacility[]>();
  for (const f of workingPlaced) {
    if (f.role === 'retail' && (f.supplyRatio ?? 1) < 0.96) {
      const arr = undersuppliedByRegion.get(f.regionId) ?? [];
      arr.push(f);
      undersuppliedByRegion.set(f.regionId, arr);
    }
  }

  let upgradedHubInPlace = false;
  if (owned.has('inf_ind_grosskueche') && workingEur >= 420000) {
    const upgradeCandidate = existingHubs
      .filter((h) => h.tierKey === 'zentralkueche' && h.utilization > 0.88)
      .sort((a, b) => b.utilization - a.utilization)[0];
    if (upgradeCandidate) {
      const oldTier = FACILITY_TIER_MAP['zentralkueche'];
      const newTier = FACILITY_TIER_MAP['grosskueche'];
      const upgradeCost = Math.max(
        50000,
        Math.round(((newTier?.buildCostEur ?? 420000) - (oldTier?.buildCostEur ?? 65000)) * 0.85)
      );
      if (newTier && workingEur >= upgradeCost * 1.15) {
        const idxFac = workingPlaced.findIndex((f) => f.id === upgradeCandidate.id);
        if (idxFac >= 0) {
          workingEur = round2(workingEur - upgradeCost);
          workingPlaced[idxFac] = {
            ...workingPlaced[idxFac],
            tierKey: 'grosskueche',
            utilization: Math.min(0.65, workingPlaced[idxFac].utilization * 0.45),
          };
          const regObj = nextRegions[upgradeCandidate.regionId];
          if (regObj) {
            nextRegions[upgradeCandidate.regionId] = {
              ...regObj,
              facilities: addFacilityToList(
                removeFacilityFromList(regObj.facilities, 'zentralkueche', 1),
                'grosskueche',
                1
              ),
            };
          }
          autoBuildEntries.push({
            day: state.day,
            tierKey: 'grosskueche',
            regionId: upgradeCandidate.regionId,
            gx: upgradeCandidate.gx,
            gy: upgradeCandidate.gy,
            costEur: upgradeCost,
            isAuto: true,
            hubId: upgradeCandidate.hubId ?? upgradeCandidate.id,
            distanceDeg: upgradeCandidate.hubDistanceDeg ?? 0,
            transportType: upgradeCandidate.transportClass ?? 'local',
          });
          upgradedHubInPlace = true;
        }
      }
    }
  }

  const hubTierKey =
    !upgradedHubInPlace &&
    owned.has('inf_ind_grosskueche') &&
    totalHubOverloadDeficit > 1800 &&
    workingEur >= 450000
      ? 'grosskueche'
      : !upgradedHubInPlace && owned.has('inf_zentralkueche')
      ? 'zentralkueche'
      : null;

  if (hubTierKey) {
    const hubTier = FACILITY_TIER_MAP[hubTierKey];
    if (hubTier) {
      let targetHubRegionId: string | null = null;
      let anchorFacility: PlacedFacility | null = null;

      const isRegionEligibleForNewHub = (rId: string): boolean => {
        if ((idleHubsByRegion.get(rId) ?? 0) >= 2) return false;
        const lastDay = lastAutoHubDayByRegion.get(rId) ?? -999;
        if (state.day - lastDay < AUTO_HUB_REGION_COOLDOWN_DAYS) return false;
        return true;
      };

      // Condition 1: Build relief hub strictly for a genuinely overloaded hub OR undersupplied cluster
      // (avoid spawning global Arctic hubs when avg utilization is low)
      const genuineUndersuppliedEntry = Array.from(undersuppliedByRegion.entries())
        .filter(([rId, list]) => list.length > 0 && isRegionEligibleForNewHub(rId))
        .sort((a, b) => b[1].length - a[1].length)[0];

      if (genuineUndersuppliedEntry) {
        targetHubRegionId = genuineUndersuppliedEntry[0];
        anchorFacility = genuineUndersuppliedEntry[1][0];
      } else if (state.finance.avgHubUtilizationPct > 74) {
        let worstHub: PlacedFacility | null = null;
        for (const h of existingHubs) {
          if (
            h.utilization > 0.9 &&
            isRegionEligibleForNewHub(h.regionId) &&
            (!worstHub || h.utilization > worstHub.utilization)
          ) {
            worstHub = h;
          }
        }
        if (worstHub) {
          targetHubRegionId = worstHub.regionId;
          anchorFacility = worstHub;
        }
      }

      // Condition 2: Region has >= 3 small retail stands AND no reachable hub has spare capacity
      if (!targetHubRegionId) {
        const underloadedHubs = existingHubs.filter((h) => h.utilization < 0.85);
        const smallStandsByRegion = new Map<string, { count: number; sample: PlacedFacility }>();
        for (let i = 0; i < workingPlaced.length; i++) {
          const f = workingPlaced[i];
          if (!SMALL_RETAIL_KEYS.has(f.tierKey)) continue;
          const prev = smallStandsByRegion.get(f.regionId);
          if (prev) prev.count += 1;
          else smallStandsByRegion.set(f.regionId, { count: 1, sample: f });
        }
        for (const rId of activeRegionIds) {
          if (!isRegionEligibleForNewHub(rId)) continue;
          const entry = smallStandsByRegion.get(rId);
          if (!entry || entry.count < 3) continue;
          const sampleStand = entry.sample;
          const hasReachableUnderloadedHub = underloadedHubs.some(
            (h) =>
              canConnectCells(h.gx, h.gy, sampleStand.gx, sampleStand.gy, rId, state, transportCap)
                .ok
          );
          if (!hasReachableUnderloadedHub) {
            targetHubRegionId = rId;
            anchorFacility = sampleStand;
            break;
          }
        }
      }

      if (targetHubRegionId) {
        const workingHubState = { ...state, placedFacilities: workingPlaced };
        const isCellValidForHub = (gx: number, gy: number) => {
          const rawLL = resolveLonLat(gx, gy);
          const snapped = snapLonLatToLod6Hex(rawLL.lon, rawLL.lat);
          return (
            !autoOccupiedHexKeys.has(`${snapped.hexCol},${snapped.hexRow}`) &&
            !findTooCloseFacility(snapped.lon, snapped.lat, 'hub', workingPlaced).tooClose &&
            checkBuildConnectivity(
              workingHubState,
              gx,
              gy,
              targetHubRegionId!,
              'hub',
              transportCap
            ).ok
          );
        };

        // Search around the bottleneck anchor first so hubs never jump to remote Arctic cells
        let cell: { gx: number; gy: number } | null = null;
        if (anchorFacility) {
          const radiusSteps = [2, 4, 6, 9, 12];
          outer: for (const rad of radiusSteps) {
            for (let dy = -rad; dy <= rad; dy += 1) {
              for (let dx = -rad; dx <= rad; dx += 1) {
                if (Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
                const gx = ((anchorFacility.gx + dx) % GRID_W + GRID_W) % GRID_W;
                const gy = clamp(anchorFacility.gy + dy, 0, GRID_H - 1);
                const cIdx = getCellIndex(gx, gy);
                if (grid.terrain[cIdx] === 0) continue;
                if (grid.population[cIdx] < MIN_AUTO_POP) continue;
                if (grid.regionIndex[cIdx] !== REGIONS.findIndex((r) => r.id === targetHubRegionId)) {
                  continue;
                }
                if (isCellValidForHub(gx, gy)) {
                  cell = { gx, gy };
                  break outer;
                }
              }
            }
          }
        }
        if (!cell) {
          cell = findBestBuildCellInRegion(
            targetHubRegionId,
            workingPlaced,
            'hub',
            state.unlockedNodes,
            MIN_AUTO_POP,
            isCellValidForHub
          );
        }

        const rawHubLL = resolveLonLat(cell.gx, cell.gy);
        const initialHubHex = lonLatToHex(rawHubLL.lon, rawHubLL.lat, HEX_MAX_LOD);
        const finalHubHex = autoOccupiedHexKeys.has(`${initialHubHex.col},${initialHubHex.row}`)
          ? findNearestFreeLandHex(initialHubHex.col, initialHubHex.row, autoOccupiedHexKeys, false)
          : initialHubHex;
        const finalHubCenter = hexToLonLat(finalHubHex.col, finalHubHex.row, HEX_MAX_LOD);
        const hubLL = { lon: round3(finalHubCenter.lon), lat: round3(finalHubCenter.lat) };
        const hubGrid = lonLatToGrid(hubLL.lon, hubLL.lat, GRID_W, GRID_H);
        const idx = getCellIndex(hubGrid.gx, hubGrid.gy);
        const terrain = grid.terrain[idx] as TerrainType;
        const terrainInfo = getCellTerrainInfo(terrain);
        const hubCost = computeEffectiveBuildCost(
          state,
          hubTier,
          terrain,
          'hub',
          targetHubRegionId,
          terrainInfo.buildCostMult
        );
        const hubSpacing = findTooCloseFacility(hubLL.lon, hubLL.lat, 'hub', workingPlaced);
        const hubStillOccupied = autoOccupiedHexKeys.has(`${finalHubHex.col},${finalHubHex.row}`);
        const conn = checkBuildConnectivity(
          workingHubState,
          hubGrid.gx,
          hubGrid.gy,
          targetHubRegionId,
          'hub',
          transportCap
        );
        const hubOnLand = isHexLandMaskHydrated()
          ? isHexLand(finalHubHex.col, finalHubHex.row, HEX_MAX_LOD)
          : terrain !== 0;
        if (
          hubOnLand &&
          grid.population[idx] >= MIN_AUTO_POP &&
          conn.ok &&
          !hubStillOccupied &&
          !hubSpacing.tooClose &&
          workingEur >= hubCost * 1.1
        ) {
          workingEur = round2(workingEur - hubCost);
          workingPlaced.push({
            id: `fac_${nextSeq}`,
            tierKey: hubTierKey,
            role: 'hub',
            gx: hubGrid.gx,
            gy: hubGrid.gy,
            lon: hubLL.lon,
            lat: hubLL.lat,
            hexCol: finalHubHex.col,
            hexRow: finalHubHex.row,
            regionId: targetHubRegionId,
            builtDay: state.day,
            isAuto: true,
            hubId: conn.hubId,
            supplyRatio: 1,
            utilization: 0.5,
            cannibalizationPct: 0,
            dailyProfitEur: 0,
            dailyPortions: 0,
            dailySpoilageRate: 0,
            deliveryDays: 0.4,
            sightingScore: 0,
            transportClass: conn.transportClass,
            hubDistanceDeg: conn.distanceDeg,
          });
          autoOccupiedHexKeys.add(`${finalHubHex.col},${finalHubHex.row}`);
          autoBuildEntries.push({
            day: state.day,
            tierKey: hubTierKey,
            regionId: targetHubRegionId,
            gx: hubGrid.gx,
            gy: hubGrid.gy,
            costEur: hubCost,
            isAuto: true,
            hubId: conn.hubId,
            distanceDeg: conn.distanceDeg,
            transportType: conn.transportClass,
          });
          nextSeq += 1;
          newSatelliteCount += 1;
          nextRegions[targetHubRegionId] = {
            ...nextRegions[targetHubRegionId],
            facilities: addFacilityToList(nextRegions[targetHubRegionId].facilities, hubTierKey, 1),
          };
        }
      }
    }
  }

  const neighborSet = new Set<string>();
  for (const rId of activeRegionIds) {
    const rd = REGION_MAP[rId];
    if (!rd) continue;
    for (const n of rd.neighbors) neighborSet.add(n);
    if (mode === 'full_auto') {
      for (const s of rd.seaRoutes) neighborSet.add(s);
      for (const a of rd.airRoutes) neighborSet.add(a);
    }
  }

  // Strictly match real sea/air/secret global reach techs (no inf_bio_ameisenstrassen!)
  const hasGlobalReach =
    mode === 'full_auto' &&
    (owned.has('inf_ind_flugzeug') ||
      owned.has('inf_mil_luftabwurf') ||
      owned.has('inf_mil_drohnen_schwarm') ||
      owned.has('inf_bio_schwarm_drohnen') ||
      owned.has('inf_raum_raketen'));

  const bistroTierDef = FACILITY_TIER_MAP['bistro'];
  const bistroUnlocked = Boolean(
    bistroTierDef && (!bistroTierDef.unlockNodeId || owned.has(bistroTierDef.unlockNodeId))
  );
  const pickSmartRetailTier = (availableEur: number, hasSpareHub: boolean): string => {
    if (hasSpareHub && bistroUnlocked && availableEur >= 120000) return 'bistro';
    if (owned.has('inf_foodtruck') && availableEur >= 35000) return 'foodtruck';
    if (owned.has('inf_dreirad') && availableEur >= 14000) return 'dreirad';
    return 'stand';
  };

  for (const region of REGIONS) {
    const rs = nextRegions[region.id];
    const { totalCount } = getRegionFacilityStats(rs);
    const isActive = totalCount > 0;
    const isNeighbor = neighborSet.has(region.id);

    const eligible = isActive || isNeighbor || hasGlobalReach;
    if (!eligible) continue;
    if ((state.governance?.probation?.sealedRegionsUntilDay?.[region.id] ?? 0) > state.day) continue;
    if (rs.isBlocked && !bypass) continue;
    if (totalCount >= maxPerRegion) continue;

    // Avoid spawning a 4th+ starving small retail stand in a region without a reachable spare hub
    const regionSmallCount = workingPlaced.filter(
      (f) => f.regionId === region.id && SMALL_RETAIL_KEYS.has(f.tierKey)
    ).length;
    const regionSample = workingPlaced.find((f) => f.regionId === region.id);
    const hasSpareReachableHub = Boolean(
      regionSample &&
        workingPlaced.some(
          (h) =>
            isHubRole(h.role) &&
            h.utilization < 0.96 &&
            canConnectCells(h.gx, h.gy, regionSample.gx, regionSample.gy, region.id, state, transportCap)
              .ok
        )
    );
    if (regionSmallCount >= 3 && !hasSpareReachableHub) continue;

    let gain = 0;
    if (mode === 'semi_auto') {
      gain = isActive ? 2.1 * speedFactor : isNeighbor ? 3.0 * speedFactor : 0;
    } else {
      gain = isActive
        ? 3.4 * speedFactor
        : isNeighbor
        ? 7.8 * speedFactor
        : hasGlobalReach
        ? 4.8 * speedFactor
        : 0;
    }

    if (gain <= 0) continue;

    const updatedProgress = rs.autoProgress + gain;
    if (updatedProgress >= 100) {
      const tierToSpawn = isActive ? pickSmartRetailTier(workingEur, hasSpareReachableHub) : 'stand';
      const tierObj = FACILITY_TIER_MAP[tierToSpawn] ?? FACILITY_TIER_MAP['stand'];
      const workingRetailState = { ...state, placedFacilities: workingPlaced };
      const cell = findBestBuildCellInRegion(
        region.id,
        workingPlaced,
        'retail',
        state.unlockedNodes,
        MIN_AUTO_POP,
        (gx, gy) => {
          const rawLL = resolveLonLat(gx, gy);
          const snapped = snapLonLatToLod6Hex(rawLL.lon, rawLL.lat);
          return (
            !autoOccupiedHexKeys.has(`${snapped.hexCol},${snapped.hexRow}`) &&
            !findTooCloseFacility(snapped.lon, snapped.lat, 'retail', workingPlaced).tooClose &&
            checkBuildConnectivity(
              workingRetailState,
              gx,
              gy,
              region.id,
              'retail',
              transportCap
            ).ok
          );
        }
      );
      const rawRetailLL = resolveLonLat(cell.gx, cell.gy);
      const initialRetailHex = lonLatToHex(rawRetailLL.lon, rawRetailLL.lat, HEX_MAX_LOD);
      const finalRetailHex = autoOccupiedHexKeys.has(`${initialRetailHex.col},${initialRetailHex.row}`)
        ? findNearestFreeLandHex(initialRetailHex.col, initialRetailHex.row, autoOccupiedHexKeys, false)
        : initialRetailHex;
      const finalRetailCenter = hexToLonLat(finalRetailHex.col, finalRetailHex.row, HEX_MAX_LOD);
      const retailLL = { lon: round3(finalRetailCenter.lon), lat: round3(finalRetailCenter.lat) };
      const retailGrid = lonLatToGrid(retailLL.lon, retailLL.lat, GRID_W, GRID_H);
      const cellIdx = getCellIndex(retailGrid.gx, retailGrid.gy);
      const cellTerrain = grid.terrain[cellIdx] as TerrainType;

      // Require real inhabitation (never Greenland North Pole)
      if (cellTerrain === 0 || grid.population[cellIdx] < MIN_AUTO_POP) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      if (autoOccupiedHexKeys.has(`${finalRetailHex.col},${finalRetailHex.row}`)) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      const retailSpacing = findTooCloseFacility(retailLL.lon, retailLL.lat, 'retail', workingPlaced);
      if (retailSpacing.tooClose) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      // Strict v3.1 connectivity check: identical rules to manual building!
      const conn = checkBuildConnectivity(
        workingRetailState,
        retailGrid.gx,
        retailGrid.gy,
        region.id,
        'retail',
        transportCap
      );
      if (!conn.ok) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      // Charge 65% of regular build cost as franchise share
      const terrainInfo = getCellTerrainInfo(cellTerrain);
      const regularCost = computeEffectiveBuildCost(
        state,
        tierObj,
        cellTerrain,
        'retail',
        region.id,
        terrainInfo.buildCostMult
      );
      const franchiseCost = Math.max(100, Math.round(regularCost * AUTO_FRANCHISE_COST_MULT));
      if (workingEur < franchiseCost) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      const fromId = isActive
        ? rs.connectedFromId ?? state.hqRegionId
        : findNearestActiveRegion(region.id, { ...state, regions: nextRegions });
      const route =
        region.id === state.hqRegionId
          ? { routeType: 'land' as RouteType, deliveryDays: 0.5 }
          : chooseBestRoute(fromId, region.id, state.unlockedNodes, state.mods, state.physics);

      workingEur = round2(workingEur - franchiseCost);
      workingPlaced.push({
        id: `fac_${nextSeq}`,
        tierKey: tierToSpawn,
        role: 'retail',
        gx: retailGrid.gx,
        gy: retailGrid.gy,
        lon: retailLL.lon,
        lat: retailLL.lat,
        hexCol: finalRetailHex.col,
        hexRow: finalRetailHex.row,
        regionId: region.id,
        builtDay: state.day,
        isAuto: true,
        hubId: conn.hubId,
        supplyRatio: 1,
        utilization: 0.7,
        cannibalizationPct: 0,
        dailyProfitEur: 0,
        dailyPortions: 0,
        dailySpoilageRate: 0,
        deliveryDays: route.deliveryDays,
        sightingScore: 0,
        transportClass: conn.transportClass,
        hubDistanceDeg: conn.distanceDeg,
      });
      autoOccupiedHexKeys.add(`${finalRetailHex.col},${finalRetailHex.row}`);
      autoBuildEntries.push({
        day: state.day,
        tierKey: tierToSpawn,
        regionId: region.id,
        gx: retailGrid.gx,
        gy: retailGrid.gy,
        costEur: franchiseCost,
        isAuto: true,
        hubId: conn.hubId,
        distanceDeg: conn.distanceDeg,
        transportType: conn.transportClass,
      });
      nextSeq += 1;

      nextRegions[region.id] = {
        ...rs,
        facilities: addFacilityToList(rs.facilities, tierToSpawn, 1),
        connectedFromId: fromId,
        activeRouteType: route.routeType,
        effectiveDeliveryDays: route.deliveryDays,
        autoProgress: updatedProgress - 100,
      };
      newSatelliteCount += 1;
      if (!isActive) {
        newRegionIds.push(region.id);
      }
    } else {
      nextRegions[region.id] = {
        ...rs,
        autoProgress: updatedProgress,
      };
    }
  }

  if (newSatelliteCount === 0 && workingEur === state.eur) {
    return {
      state: { ...state, regions: nextRegions },
      newRegionIds,
      newSatelliteCount,
    };
  }

  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        buildTimeline: autoBuildEntries,
      }
    : state.telemetry;

  return {
    state: {
      ...state,
      eur: workingEur,
      regions: nextRegions,
      placedFacilities: workingPlaced,
      nextFacilitySeq: nextSeq,
      telemetry: nextTelemetry,
      stats: {
        ...state.stats,
        totalFacilitiesBuilt: state.stats.totalFacilitiesBuilt + newSatelliteCount,
      },
    },
    newRegionIds,
    newSatelliteCount,
  };
}

/**
 * Deterministically finds the highest-population free valid LOD-6 hex inside a
 * coarser hex `(coarseCol, coarseRow)` at `coarseLod`.
 */
export function findBestFreeHexInCoarseHex(
  state: GameState,
  coarseCol: number,
  coarseRow: number,
  coarseLod: HexLodLevel,
  role: FacilityRole
): { col: number; row: number; gx: number; gy: number; lon: number; lat: number } | null {
  const grid = getWorldGrid();
  const occupied = role === 'satellite' ? new Set<string>() : buildOccupiedHexKeys(state.placedFacilities);
  const hydrated = isHexLandMaskHydrated();
  const normalizedParent = getParentHex(coarseCol, coarseRow, coarseLod, coarseLod);
  const { wx, wy } = hexToWorldPx(normalizedParent.col, normalizedParent.row, coarseLod);
  const coarseR = HEX_LOD_CONFIGS[coarseLod].hexR;
  const cfg6 = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const colRadius = Math.ceil(coarseR / cfg6.hexW) + 1;
  const rowRadius = Math.ceil(coarseR / cfg6.rowH) + 1;
  const span = Math.max(colRadius * 2 + 1, rowRadius * 2 + 1);
  const primaryStep = span > 16 ? Math.ceil(span / 16) : 1;
  const center6 = worldPxToHex(wx, wy, HEX_MAX_LOD);

  const scan = (
    step: number
  ): { col: number; row: number; gx: number; gy: number; lon: number; lat: number } | null => {
    let best: { col: number; row: number; gx: number; gy: number; lon: number; lat: number } | null = null;
    let bestPop = -1;

    for (let dr = -rowRadius; dr <= rowRadius; dr += step) {
      const r = clampHexRow(center6.row + dr, HEX_MAX_LOD);
      for (let dc = -colRadius; dc <= colRadius; dc += step) {
        const c = wrapHexCol(center6.col + dc, HEX_MAX_LOD);
        const parent = getParentHex(c, r, HEX_MAX_LOD, coarseLod);
        if (parent.col !== normalizedParent.col || parent.row !== normalizedParent.row) {
          continue;
        }
        if (role !== 'satellite' && occupied.has(`${c},${r}`)) {
          continue;
        }
        const center = hexToLonLat(c, r, HEX_MAX_LOD);
        const lon = round3(center.lon);
        const lat = round3(center.lat);
        const { gx, gy } = lonLatToGrid(lon, lat, GRID_W, GRID_H);
        const idx = getCellIndex(gx, gy);
        const terrain = grid.terrain[idx] as TerrainType;

        if (role === 'carrier') {
          const validWater = hydrated
            ? !isHexLand(c, r, HEX_MAX_LOD) || terrain === 0 || terrain === 1
            : terrain === 0 || terrain === 1;
          if (!validWater) continue;
        } else if (role !== 'satellite') {
          const validLand = hydrated ? isHexLand(c, r, HEX_MAX_LOD) : terrain !== 0;
          if (!validLand) continue;
        }

        const pop = grid.population[idx] ?? 0;
        if (pop > bestPop) {
          bestPop = pop;
          best = { col: c, row: r, gx, gy, lon, lat };
        }
      }
    }

    return best;
  };

  const sampled = scan(primaryStep);
  if (sampled) return sampled;
  if (primaryStep > 1) return scan(1);
  return null;
}
