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
  getRegionFacilityStats,
  hasBlockadeBypass,
  isHubRole,
  requiresHubSupply,
} from './economy';
import { checkAndRevealHiddenIslands, enqueueStoryItems } from './eventComposer';
import { recordTelemetryAction } from './telemetryLogger';
import { REGION_LON_LAT } from '../data/regionIsoMap';
import { gridToLonLat, haversineKm } from './mapProjection';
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
  type GameState,
  type PlacedFacility,
  type RegionState,
  type RouteType,
  type SoupPhysics,
  type TerrainType,
} from '../types/game';

const MIN_FACILITY_SPACING_KM = 15;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function resolveLonLat(
  gx: number,
  gy: number,
  exactLonLat?: { lon: number; lat: number }
): { lon: number; lat: number } {
  const base = exactLonLat ?? gridToLonLat(gx, gy, GRID_W, GRID_H);
  return { lon: round2(base.lon), lat: round2(base.lat) };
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
  const cellCheck = canBuildOnCell(gx, gy, role, state.unlockedNodes);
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
          state.placedFacilities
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
      region.wealth === 'high' ? 2.75 : region.wealth === 'medium' ? 2.15 : 1.55;
    const wealthPriceAdj = clamp(0.84 + (wealthIdx - 0.6) * 0.24, 0.72, 1.32);
    const revFactor = Math.max(0.55, 1 + Math.min(state.mods.revenueMult, 320) / 160);
    const price =
      basePrice *
      wealthPriceAdj *
      pm *
      revFactor *
      (1 + Math.min(state.mods.prestige, 400) * 0.0014) *
      (1 + state.physics.addiction * 0.0024) *
      diff.revenueMult;

    const netRev = estimatedDailyPortions * price * (1 - spRate);
    const isSelfCook = tier.key === 'stand' || tier.key === 'dreirad' || tier.key === 'foodtruck';
    const ingCost = estimatedDailyPortions * (isSelfCook ? 0.68 * 1.28 : 0.68) * opCostFactor * diff.costMult;
    const rentCost = Math.max(46, tier.upkeepEur * 2.55) * localRentMult * localInflationMult * opCostFactor * diff.costMult;
    const staffCost =
      Math.max(32, tier.upkeepEur * 1.9) *
      localInflationMult *
      ((state.mods.activeTags['ratten_kueche'] ?? 0) > 0 ? 0.68 : 1.0) *
      opCostFactor *
      diff.costMult;
    const logCost = (tier.upkeepEur * 0.35 + deliveryDays * (2.5 + tier.capacity * 0.012)) * opCostFactor * diff.costMult;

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
  if (tempEffect.penalty >= 0.25) {
    warnings.push(
      `Saison-Klima: ${tempEffect.label} (-${Math.round(tempEffect.penalty * 100)} % Nachfrage)`
    );
  }
  if (cannibalizationPct >= 25) {
    warnings.push(
      `Kannibalisierung: ${Math.round(cannibalizationPct)} % Überlappung mit eigenen Filialen!`
    );
  }
  if (requiresHubSupply(tier.key, role) && hubEst.hubSupplyRatio < 0.95) {
    warnings.push(
      state.placedFacilities.some((f) => isHubRole(f.role))
        ? `Nächster Hub überlastet (${Math.round(hubEst.hubSupplyRatio * 100)} % Versorgung)!`
        : 'Kein Liefer-Hub vorhanden (Großfiliale läuft nur auf 62 % Notversorgung)!'
    );
  }
  if (deliveryDays > state.physics.shelfLifeDays) {
    warnings.push(
      `Lieferweg (${deliveryDays.toFixed(1)} T.) > Haltbarkeit (${state.physics.shelfLifeDays} T.)!`
    );
  }
  if (costMult > 1.01) {
    warnings.push(
      `Terrain-Aufschlag ${terrainInfo.label}: ×${costMult.toFixed(2)} Baukosten.`
    );
  }
  if (payWithDirtyCash && dirtyAvail > 0) {
    warnings.push('Mafia-Bau: nutzt zuerst Schwarzgeld (Dirty €).');
  }
  if (estimatedDailyProfitEur < 0 && role === 'retail') {
    warnings.push('Dieser Standort würde aktuell Verlust verursachen.');
  }

  const targetLL = resolveLonLat(gx, gy, exactLonLat);
  const spacingCheck = findTooCloseFacility(
    targetLL.lon,
    targetLL.lat,
    role,
    state.placedFacilities
  );
  const spacingWarning = spacingCheck.tooClose
    ? `Zu nah an bestehender Filiale (< ${MIN_FACILITY_SPACING_KM} km)`
    : undefined;
  if (spacingWarning) {
    warnings.unshift(spacingWarning);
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

  return {
    regionId: region.id,
    tier,
    buildCostEur: effectiveBuildCost,
    canAfford: canAffordEff && connectivity.ok && !spacingCheck.tooClose,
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
    terrainValid: cellCheck.valid && connectivity.ok && !spacingCheck.tooClose,
    cannibalizationPct: Math.round(cannibalizationPct),
    localTempC,
    localRentMult,
    localControlPct,
    hubSupplyRatio: hubEst.hubSupplyRatio,
    role,
    payWithDirtyCash,
    transportClass: connectivity.transportClass,
    hubDistanceDeg: connectivity.distanceDeg,
    connectivityBlocked: !connectivity.ok || spacingCheck.tooClose,
    blockedReason: !connectivity.ok ? connectivity.reason : spacingWarning,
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
  role: string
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

  let bestOk: {
    hubId: string | null;
    distanceDeg: number;
    transportClass: 'local' | 'land' | 'sea' | 'air' | 'secret';
  } | null = null;
  let nearestReason: string | undefined;
  let nearestDist = Infinity;

  for (const fac of state.placedFacilities) {
    if (fac.role === 'satellite') continue;
    const conn = canConnectCells(fac.gx, fac.gy, gx, gy, regionId, state);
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
      'Kein See- oder Luftweg aus deinem Netzwerk erreichbar – erforsche Übersee-Containerterminals oder Frachtflugzeuge.',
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
  const cellCheck = canBuildOnCell(gx, gy, role, state.unlockedNodes);
  if (!cellCheck.valid) {
    return { ok: false, error: cellCheck.reason ?? 'Ungültiges Terrain.', state };
  }

  const targetLL = resolveLonLat(gx, gy, exactLonLat);
  const spacingCheck = findTooCloseFacility(
    targetLL.lon,
    targetLL.lat,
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

  const grid = getWorldGrid();
  const terrain = grid.terrain[getCellIndex(gx, gy)] as TerrainType;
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
    lon: targetLL.lon,
    lat: targetLL.lat,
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

  const draft: GameState = {
    ...state,
    eur: nextEur,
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

  const hiddenRes = checkAndRevealHiddenIslands(baseBuiltState);
  if (hiddenRes.revealedIds.length === 0) {
    return {
      ok: true,
      state: baseBuiltState,
    };
  }

  const nextStoryQueue = enqueueStoryItems(
    baseBuiltState.storyQueue ?? [],
    hiddenRes.storyItems
  );
  const nextNews = [...hiddenRes.news, ...baseBuiltState.news].slice(0, 120);

  return {
    ok: true,
    state: {
      ...baseBuiltState,
      revealedHiddenIslands: Array.from(
        new Set([...(baseBuiltState.revealedHiddenIslands ?? []), ...hiddenRes.revealedIds])
      ),
      storyQueue: nextStoryQueue,
      speed: nextStoryQueue.length > 0 && !isAuto ? 0 : baseBuiltState.speed,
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
  let workingPlaced = [...state.placedFacilities];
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

  // Smart Auto-Hub: default to zentralkueche (65k); only upgrade to grosskueche (420k)
  // when total overload deficit > 5,000 portions AND workingEur >= 750,000.
  const existingHubs = workingPlaced.filter((f) => isHubRole(f.role));
  const totalHubOverloadDeficit = existingHubs.reduce((sum, h) => {
    const cap = FACILITY_TIER_MAP[h.tierKey]?.capacity ?? 0;
    return sum + Math.max(0, h.utilization - 1) * cap;
  }, 0);

  const hubTierKey =
    owned.has('inf_ind_grosskueche') &&
    totalHubOverloadDeficit > 5000 &&
    workingEur >= 750000
      ? 'grosskueche'
      : owned.has('inf_zentralkueche')
      ? 'zentralkueche'
      : null;

  if (hubTierKey) {
    const hubTier = FACILITY_TIER_MAP[hubTierKey];
    if (hubTier) {
      let targetHubRegionId: string | null = null;

      // Condition 1: existing hub > 90% utilization AND global avg hub utilization > 85%
      if (state.finance.avgHubUtilizationPct > 85) {
        let worstHub: PlacedFacility | null = null;
        for (const h of existingHubs) {
          if (h.utilization > 0.9 && (!worstHub || h.utilization > worstHub.utilization)) {
            worstHub = h;
          }
        }
        if (worstHub) {
          targetHubRegionId = worstHub.regionId;
        }
      }

      // Condition 2: a region has >= 3 small retail stands AND NO reachable hub anywhere has utilization < 0.85
      if (!targetHubRegionId) {
        const underloadedHubs = existingHubs.filter((h) => h.utilization < 0.85);
        for (const rId of activeRegionIds) {
          const smallStands = workingPlaced.filter(
            (f) => f.regionId === rId && SMALL_RETAIL_KEYS.has(f.tierKey)
          );
          if (smallStands.length < 3) continue;
          const sampleStand = smallStands[0];
          const hasReachableUnderloadedHub = underloadedHubs.some(
            (h) =>
              checkBuildConnectivity(
                { ...state, placedFacilities: [h] },
                sampleStand.gx,
                sampleStand.gy,
                rId,
                'retail'
              ).ok
          );
          if (!hasReachableUnderloadedHub) {
            targetHubRegionId = rId;
            break;
          }
        }
      }

      if (targetHubRegionId) {
        const workingHubState = { ...state, placedFacilities: workingPlaced };
        const cell = findBestBuildCellInRegion(
          targetHubRegionId,
          workingPlaced,
          'hub',
          state.unlockedNodes,
          MIN_AUTO_POP,
          (gx, gy) => {
            const ll = resolveLonLat(gx, gy);
            return (
              checkBuildConnectivity(workingHubState, gx, gy, targetHubRegionId!, 'hub').ok &&
              !findTooCloseFacility(ll.lon, ll.lat, 'hub', workingPlaced).tooClose
            );
          }
        );
        const idx = getCellIndex(cell.gx, cell.gy);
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
        const hubLL = resolveLonLat(cell.gx, cell.gy);
        const hubSpacing = findTooCloseFacility(hubLL.lon, hubLL.lat, 'hub', workingPlaced);
        const conn = checkBuildConnectivity(
          { ...state, placedFacilities: workingPlaced },
          cell.gx,
          cell.gy,
          targetHubRegionId,
          'hub'
        );
        if (
          terrain !== 0 &&
          grid.population[idx] >= MIN_AUTO_POP &&
          conn.ok &&
          !hubSpacing.tooClose &&
          workingEur >= hubCost * 1.1
        ) {
          workingEur = round2(workingEur - hubCost);
          workingPlaced.push({
            id: `fac_${nextSeq}`,
            tierKey: hubTierKey,
            role: 'hub',
            gx: cell.gx,
            gy: cell.gy,
            lon: hubLL.lon,
            lat: hubLL.lat,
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
          autoBuildEntries.push({
            day: state.day,
            tierKey: hubTierKey,
            regionId: targetHubRegionId,
            gx: cell.gx,
            gy: cell.gy,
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

  const pickSmartRetailTier = (availableEur: number): string => {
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
    if (rs.isBlocked && !bypass) continue;
    if (totalCount >= maxPerRegion) continue;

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
      const tierToSpawn = isActive ? pickSmartRetailTier(workingEur) : 'stand';
      const tierObj = FACILITY_TIER_MAP[tierToSpawn] ?? FACILITY_TIER_MAP['stand'];
      const workingRetailState = { ...state, placedFacilities: workingPlaced };
      const cell = findBestBuildCellInRegion(
        region.id,
        workingPlaced,
        'retail',
        state.unlockedNodes,
        MIN_AUTO_POP,
        (gx, gy) => {
          const ll = resolveLonLat(gx, gy);
          return (
            checkBuildConnectivity(workingRetailState, gx, gy, region.id, 'retail').ok &&
            !findTooCloseFacility(ll.lon, ll.lat, 'retail', workingPlaced).tooClose
          );
        }
      );
      const cellIdx = getCellIndex(cell.gx, cell.gy);
      const cellTerrain = grid.terrain[cellIdx] as TerrainType;

      // Require real inhabitation (never Greenland North Pole)
      if (cellTerrain === 0 || grid.population[cellIdx] < MIN_AUTO_POP) {
        nextRegions[region.id] = {
          ...rs,
          autoProgress: Math.min(updatedProgress, 99),
        };
        continue;
      }

      const retailLL = resolveLonLat(cell.gx, cell.gy);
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
        { ...state, placedFacilities: workingPlaced },
        cell.gx,
        cell.gy,
        region.id,
        'retail'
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
        gx: cell.gx,
        gy: cell.gy,
        lon: retailLL.lon,
        lat: retailLL.lat,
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
      autoBuildEntries.push({
        day: state.day,
        tierKey: tierToSpawn,
        regionId: region.id,
        gx: cell.gx,
        gy: cell.gy,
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
