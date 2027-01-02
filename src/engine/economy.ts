import {
  FACILITY_TIER_MAP,
  getFacilityRoleForTierKey,
  REGION_MAP,
  REGIONS,
  TOTAL_POPULATION_M,
} from '../data';
import { FACILITY_MODULE_MAP, FACILITY_SPEC_MAP } from '../data/facilityUpgrades';
import { getActiveSpecialDomains, isSecretDomainActive } from './domainSystems';
import { gridToLonLat, haversineKm } from './mapProjection';
import { getClimatePenalty } from './physics';
import {
  areCellsOnSameLandmass,
  getCellDistanceDeg,
  getCellIndex,
  getCellSeasonalTempC,
  getCellTerrainInfo,
  getSeasonInfo,
  getWorldGrid,
  GRID_H,
  GRID_SCALE,
  GRID_W,
  gridDistance,
} from './worldGrid';
import {
  DIFFICULTY_CONFIG,
  type AggregatedModifiers,
  type DailyFinanceReport,
  type DifficultyId,
  type FacilityRole,
  type GameState,
  type PlacedFacility,
  type RegionData,
  type RegionState,
  type SoupPhysics,
  type TerrainType,
  type TransportClass,
} from '../types/game';

const BASE_PRICE_BY_WEALTH: Record<RegionData['wealth'], number> = {
  low: 2.2,
  medium: 3.4,
  high: 4.8,
};

const BYPASS_TAGS = [
  'grenz_umgehung',
  'militaer_freigabe',
  'orbital_logistik',
  'untergrund_netz',
  'schwarm_logistik',
];

const SELF_COOK_KEYS = new Set(['stand', 'dreirad', 'foodtruck']);
const HUB_DEPENDENT_KEYS = new Set([
  'bistro',
  'diner',
  'flagship',
  'drivethru',
  'megakuppel',
  'kaserne',
  'tempel',
  'mondkantine',
]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function hasBlockadeBypass(activeTags: Record<string, number>): boolean {
  return BYPASS_TAGS.some((tag) => (activeTags[tag] ?? 0) > 0);
}

export function computeOpCostFactor(
  opCostMult: number,
  allowExtremeSecret = false
): number {
  if (opCostMult <= 0) {
    // Hard v4.4 floor: max -28% normal operating cost reduction (0.72x); extreme secret labor down to 0.48x
    const floor = allowExtremeSecret ? 0.48 : 0.72;
    const raw = 1 - Math.abs(opCostMult) / 100;
    return Math.max(floor, Math.max(raw, 1 / (1 + Math.abs(opCostMult) / 100)));
  }
  return 1 + opCostMult / 100;
}

export interface TransportCapability {
  maxLandDeg: number;
  canSea: boolean;
  canAir: boolean;
  hasSecretBypass: boolean;
  hasArcticMelt: boolean;
}

export function evaluateTransportCapability(
  unlockedNodes: string[],
  activeTags: Record<string, number>
): TransportCapability {
  const owned = new Set(unlockedNodes);
  let maxLandDeg = 12;
  if (owned.has('inf_kuehl_lkw') || (activeTags['kuehlkette'] ?? 0) > 0) {
    maxLandDeg = Math.max(maxLandDeg, 25);
  }
  if (
    owned.has('inf_ind_tankzuege') ||
    owned.has('inf_tankzug') ||
    owned.has('inf_ind_pipeline') ||
    owned.has('inf_pyro_pipeline_heizung')
  ) {
    maxLandDeg = Math.max(maxLandDeg, 50);
  }
  const canSea =
    owned.has('inf_ind_kuehlhafen') ||
    owned.has('inf_ind_frachtschiff') ||
    owned.has('inf_ind_container_modul') ||
    owned.has('inf_mil_flugzeugtraeger') ||
    owned.has('inf_pyro_polar_hafen') ||
    owned.has('inf_mafia_uboote') ||
    owned.has('inf_mafia_hafen_monopol') ||
    (activeTags['seefracht'] ?? 0) > 0;
  const canAir =
    owned.has('inf_ind_flugzeug') ||
    owned.has('inf_mil_luftabwurf') ||
    owned.has('inf_mil_drohnen_schwarm') ||
    owned.has('inf_mafia_nacht_flug') ||
    owned.has('inf_bio_schwarm_drohnen') ||
    owned.has('inf_raum_drohnen_port') ||
    owned.has('inf_raum_raketen') ||
    (activeTags['luftfracht'] ?? 0) > 0;
  const hasSecretBypass =
    owned.has('inf_mafia_uboote') ||
    owned.has('inf_mil_luftabwurf') ||
    owned.has('inf_bio_schwarm_drohnen') ||
    owned.has('inf_raum_raketen') ||
    hasBlockadeBypass(activeTags);
  const hasArcticMelt =
    owned.has('inf_pyro_eis_schmelze') ||
    owned.has('inf_pyro_polar_hafen') ||
    (activeTags['eis_schmelze'] ?? 0) > 0;

  return { maxLandDeg, canSea, canAir, hasSecretBypass, hasArcticMelt };
}

export function canConnectCells(
  fromGx: number,
  fromGy: number,
  toGx: number,
  toGy: number,
  toRegionId: string,
  state: Pick<GameState, 'unlockedNodes' | 'mods'>,
  precomputedCap?: TransportCapability
): { ok: boolean; transportClass: TransportClass; distanceDeg: number; reason?: string } {
  const distDeg = round2(getCellDistanceDeg(fromGx, fromGy, toGx, toGy));
  const sameLand = areCellsOnSameLandmass(fromGx, fromGy, toGx, toGy);
  const cap = precomputedCap ?? evaluateTransportCapability(state.unlockedNodes, state.mods.activeTags);

  if (sameLand) {
    if (distDeg <= 12) {
      return { ok: true, transportClass: 'local', distanceDeg: distDeg };
    }
    if (distDeg <= cap.maxLandDeg) {
      return { ok: true, transportClass: 'land', distanceDeg: distDeg };
    }
    if (cap.canAir) {
      return { ok: true, transportClass: 'air', distanceDeg: distDeg };
    }
    if (cap.hasSecretBypass) {
      return { ok: true, transportClass: 'secret', distanceDeg: distDeg };
    }
    return {
      ok: false,
      transportClass: 'land',
      distanceDeg: distDeg,
      reason: `Zu weit entfernt (${distDeg.toFixed(1)}° > ${cap.maxLandDeg}° Land-Reichweite). Erforsche Kühl-LKW (25°), Tankzüge (50°) oder baue einen näheren Hub.`,
    };
  }

  // Overseas / Island jump
  if (toRegionId === 'reg_gl' && cap.hasArcticMelt) {
    return { ok: true, transportClass: 'secret', distanceDeg: distDeg };
  }
  if (cap.hasSecretBypass && distDeg <= 180) {
    return { ok: true, transportClass: 'secret', distanceDeg: distDeg };
  }
  if (cap.canAir) {
    return { ok: true, transportClass: 'air', distanceDeg: distDeg };
  }
  if (cap.canSea) {
    return { ok: true, transportClass: 'sea', distanceDeg: distDeg };
  }
  return {
    ok: false,
    transportClass: 'sea',
    distanceDeg: distDeg,
    reason: 'Kein See- oder Luftweg aus deinem Netzwerk erreichbar – erforsche Übersee-Containerterminals oder Frachtflugzeuge.',
  };
}

export function isHubRole(role: FacilityRole): boolean {
  return role === 'hub' || role === 'carrier' || role === 'spaceport';
}

export function isIndustryRole(role: FacilityRole): boolean {
  return role === 'mine' || role === 'smelter' || role === 'armory';
}

export function requiresHubSupply(tierKey: string, role: FacilityRole): boolean {
  if (isHubRole(role) || isIndustryRole(role) || role === 'satellite' || role === 'launder') {
    return false;
  }
  if (SELF_COOK_KEYS.has(tierKey)) return false;
  return HUB_DEPENDENT_KEYS.has(tierKey) || role === 'retail' || role === 'temple' || role === 'military';
}

export function getRegionFacilityStats(regionState: RegionState): {
  totalCount: number;
  totalCapacity: number;
  totalUpkeep: number;
} {
  let totalCount = 0;
  let totalCapacity = 0;
  let totalUpkeep = 0;

  for (const inst of regionState.facilities) {
    if (inst.count <= 0) continue;
    const tier = FACILITY_TIER_MAP[inst.tierKey];
    if (!tier) continue;
    totalCount += inst.count;
    totalCapacity += tier.capacity * inst.count;
    totalUpkeep += tier.upkeepEur * inst.count;
  }

  return { totalCount, totalCapacity, totalUpkeep };
}

/**
 * Seasonal temperature demand/spoilage impact for a specific cell on a given day.
 * Hot-only soups suffer in summer (> 24 °C); cold-only soups suffer in winter (< 5 °C).
 */
export function computeSeasonalTempEffect(
  tempC: number,
  physics: SoupPhysics,
  activeTags: Record<string, number>
): { demandMult: number; spoilageMult: number; penalty: number; label: string } {
  const hasColdTag = (activeTags['kalt_geeignet'] ?? 0) > 0;
  const hasHotTag = (activeTags['heiss_geeignet'] ?? 0) > 0;

  if (physics.temp === 'dual' || (hasColdTag && hasHotTag)) {
    return { demandMult: 1.0, spoilageMult: 1.0, penalty: 0, label: 'Allwetter-Optimal' };
  }

  if (physics.temp === 'hot') {
    if (tempC > 24 && !hasColdTag) {
      const severity = clamp((tempC - 24) / 14, 0, 1);
      const demandMult = 1 - severity * 0.48;
      const spoilageMult = 1 + severity * 0.95;
      return {
        demandMult,
        spoilageMult,
        penalty: round2(1 - demandMult),
        label: `Sommer-Hitze (${tempC.toFixed(0)} °C)`,
      };
    }
    if (tempC > 27 && hasColdTag) {
      const severity = clamp((tempC - 27) / 14, 0, 1);
      return {
        demandMult: 1 - severity * 0.14,
        spoilageMult: 1 + severity * 0.25,
        penalty: round2(severity * 0.14),
        label: `Warm (${tempC.toFixed(0)} °C, angepasst)`,
      };
    }
    // Cold winter boosts hot soup slightly!
    if (tempC < 10) {
      return { demandMult: 1.08, spoilageMult: 0.9, penalty: 0, label: `Ideal kühl (${tempC.toFixed(0)} °C)` };
    }
    return { demandMult: 1.0, spoilageMult: 1.0, penalty: 0, label: `Optimal (${tempC.toFixed(0)} °C)` };
  }

  // cold soup
  if (tempC < 6 && !hasHotTag) {
    const severity = clamp((6 - tempC) / 18, 0, 1);
    const demandMult = 1 - severity * 0.46;
    const spoilageMult = 1 + severity * 0.35;
    return {
      demandMult,
      spoilageMult,
      penalty: round2(1 - demandMult),
      label: `Winter-Kälte (${tempC.toFixed(0)} °C)`,
    };
  }
  if (tempC < 4 && hasHotTag) {
    const severity = clamp((4 - tempC) / 18, 0, 1);
    return {
      demandMult: 1 - severity * 0.12,
      spoilageMult: 1.05,
      penalty: round2(severity * 0.12),
      label: `Kühl (${tempC.toFixed(0)} °C, angepasst)`,
    };
  }
  return { demandMult: 1.0, spoilageMult: 1.0, penalty: 0, label: `Optimal (${tempC.toFixed(0)} °C)` };
}

const CATCHMENT_KM_BY_TIER: Record<string, number> = {
  stand: 35,
  dreirad: 55,
  foodtruck: 85,
  bistro: 110,
  diner: 135,
  flagship: 185,
  drivethru: 210,
  megakuppel: 290,
  feldkueche: 120,
  kaserne: 170,
  tempel: 280,
  zentralkueche: 1550,
  grosskueche: 2850,
  bunker: 2200,
  startplatz: 2400,
  traeger: 2000,
  carrier: 2000,
  satellit: 3200,
  satellite: 3200,
  waschsalon: 120,
  launder: 120,
};

export function getFacilityCatchmentKm(tierKey: string, role: FacilityRole): number {
  const byTier = CATCHMENT_KM_BY_TIER[tierKey];
  if (byTier !== undefined) return byTier;
  if (role === 'carrier') return 2000;
  if (role === 'satellite') return 3200;
  if (role === 'launder') return 120;
  return Math.max(35, Math.round((FACILITY_TIER_MAP[tierKey]?.reachRadius ?? 0.5) * 111));
}

const CATCHMENT_HEX_RADIUS_BY_TIER: Record<string, number> = {
  stand: 2,
  dreirad: 4,
  foodtruck: 6,
  bistro: 8,
  diner: 10,
  flagship: 14,
  drivethru: 16,
  megakuppel: 22,
  feldkueche: 9,
  kaserne: 13,
  tempel: 22,
  zentralkueche: 115,
  grosskueche: 210,
  bunker: 165,
  startplatz: 180,
  traeger: 150,
  carrier: 150,
  satellit: 240,
  satellite: 240,
  waschsalon: 8,
  launder: 8,
};

export function getFacilityCatchmentHexRadius(tierKey: string, role: FacilityRole): number {
  const byTier = CATCHMENT_HEX_RADIUS_BY_TIER[tierKey];
  if (byTier !== undefined) return byTier;
  if (role === 'carrier') return 150;
  if (role === 'satellite') return 240;
  if (role === 'launder') return 8;
  return Math.max(2, Math.round(getFacilityCatchmentKm(tierKey, role) / 13));
}

export function getFacilityLonLat(
  fac: Pick<PlacedFacility, 'gx' | 'gy' | 'lon' | 'lat'>
): { lon: number; lat: number } {
  if (
    typeof fac.lon === 'number' &&
    Number.isFinite(fac.lon) &&
    typeof fac.lat === 'number' &&
    Number.isFinite(fac.lat)
  ) {
    return { lon: fac.lon, lat: fac.lat };
  }
  return gridToLonLat(fac.gx, fac.gy, GRID_W, GRID_H);
}

interface CannibalizationIndexEntry {
  id: string;
  lon: number;
  lat: number;
  sqrtCosLat: number;
  radKm: number;
  cap: number;
}

export interface CannibalizationSpatialIndex {
  bands: CannibalizationIndexEntry[][];
  maxRadKm: number;
}

const CANN_LAT_BAND_DEG = 8;
const CANN_LAT_BAND_COUNT = Math.ceil(180 / CANN_LAT_BAND_DEG) + 1;

export function buildCannibalizationIndex(
  existing: PlacedFacility[]
): CannibalizationSpatialIndex {
  const bands: CannibalizationIndexEntry[][] = Array.from(
    { length: CANN_LAT_BAND_COUNT },
    () => []
  );
  let maxRadKm = 35;

  for (let i = 0; i < existing.length; i++) {
    const other = existing[i];
    if (other.role === 'satellite' || isHubRole(other.role)) continue;
    const oTier = FACILITY_TIER_MAP[other.tierKey];
    const radKm = getFacilityCatchmentKm(other.tierKey, other.role);
    if (radKm > maxRadKm) maxRadKm = radKm;
    const oPos = getFacilityLonLat(other);
    const cosLat = Math.max(0, Math.cos((oPos.lat * Math.PI) / 180));
    const bandIdx = clamp(
      Math.floor((oPos.lat + 90) / CANN_LAT_BAND_DEG),
      0,
      CANN_LAT_BAND_COUNT - 1
    );
    bands[bandIdx].push({
      id: other.id,
      lon: oPos.lon,
      lat: oPos.lat,
      sqrtCosLat: Math.sqrt(cosLat),
      radKm,
      cap: oTier?.capacity ?? 120,
    });
  }

  return { bands, maxRadKm };
}

/**
 * Computes spatial overlap cannibalization for a target footprint using spherical
 * haversine distance (km) against existing non-hub, non-satellite facilities.
 * Returns cannibalizationPct (0..100) and effective demand share (0.24..1.0).
 */
export function computeCellCannibalization(
  gx: number,
  gy: number,
  reachRadius: number,
  capacity: number,
  existing: PlacedFacility[],
  ignoreFacilityId?: string,
  targetLonLat?: { lon: number; lat: number },
  targetTierKey?: string,
  spatialIndex?: CannibalizationSpatialIndex
): { cannibalizationPct: number; demandShareFactor: number } {
  if (capacity <= 0) return { cannibalizationPct: 0, demandShareFactor: 1 };
  const targetPos =
    targetLonLat && Number.isFinite(targetLonLat.lon) && Number.isFinite(targetLonLat.lat)
      ? targetLonLat
      : gridToLonLat(gx, gy, GRID_W, GRID_H);
  const rKm = targetTierKey
    ? getFacilityCatchmentKm(targetTierKey, 'retail')
    : Math.max(35, reachRadius * 111.32);
  let competingCap = 0;

  if (spatialIndex) {
    const targetCosLat = Math.max(0, Math.cos((targetPos.lat * Math.PI) / 180));
    const targetSqrtCos = Math.sqrt(targetCosLat);
    const maxPossibleOverlapKm = rKm + spatialIndex.maxRadKm;
    const bandSpan = Math.ceil(maxPossibleOverlapKm / (CANN_LAT_BAND_DEG * 110));
    const centerBand = clamp(
      Math.floor((targetPos.lat + 90) / CANN_LAT_BAND_DEG),
      0,
      CANN_LAT_BAND_COUNT - 1
    );
    const bMin = Math.max(0, centerBand - bandSpan);
    const bMax = Math.min(CANN_LAT_BAND_COUNT - 1, centerBand + bandSpan);

    for (let b = bMin; b <= bMax; b++) {
      const bucket = spatialIndex.bands[b];
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i];
        if (entry.id === ignoreFacilityId) continue;
        const overlapDistKm = rKm + entry.radKm;
        // Exact spherical latitude & Jordan longitude lower bounds (zero false negatives across ±180° & poles)
        if (Math.abs(targetPos.lat - entry.lat) * 110 >= overlapDistKm) continue;
        let dLon = Math.abs(targetPos.lon - entry.lon);
        if (dLon > 180) dLon = 360 - dLon;
        if (70 * targetSqrtCos * entry.sqrtCosLat * dLon >= overlapDistKm) continue;

        const dKm = haversineKm(targetPos.lon, targetPos.lat, entry.lon, entry.lat);
        if (dKm < overlapDistKm) {
          const overlapFactor = clamp(1 - dKm / overlapDistKm, 0, 1);
          const weight = overlapFactor * (0.45 + 0.55 * overlapFactor);
          competingCap += entry.cap * weight;
        }
      }
    }
  } else {
    for (const other of existing) {
      if (other.id === ignoreFacilityId) continue;
      if (other.role === 'satellite' || isHubRole(other.role)) continue;
      const oTier = FACILITY_TIER_MAP[other.tierKey];
      const oRadKm = getFacilityCatchmentKm(other.tierKey, other.role);
      const overlapDistKm = rKm + oRadKm;
      const oPos = getFacilityLonLat(other);
      if (Math.abs(targetPos.lat - oPos.lat) * 110 >= overlapDistKm) continue;
      const dKm = haversineKm(targetPos.lon, targetPos.lat, oPos.lon, oPos.lat);
      if (dKm < overlapDistKm) {
        const overlapFactor = clamp(1 - dKm / overlapDistKm, 0, 1);
        // Squared overlap factor so very close pins cannibalize strongly, distant edges lightly
        const weight = overlapFactor * (0.45 + 0.55 * overlapFactor);
        competingCap += (oTier?.capacity ?? 120) * weight;
      }
    }
  }

  if (competingCap <= 0) {
    return { cannibalizationPct: 0, demandShareFactor: 1 };
  }

  const share = capacity / (capacity + competingCap);
  const demandShareFactor = clamp(share, 0.24, 1.0);
  const cannibalizationPct = round2(clamp((1 - demandShareFactor) * 100, 0, 76));
  return { cannibalizationPct, demandShareFactor };
}

/**
 * Computes market inflation multiplier driven by high local market share,
 * mitigated by automation/cheap-labor domain tags.
 */
export function computeLocalInflationMult(
  marketShare: number,
  activeTags: Record<string, number>
): number {
  let mitigation = 1.0;
  if ((activeTags['auto_expansion'] ?? 0) > 0) mitigation *= 0.72;
  if ((activeTags['ratten_kueche'] ?? 0) > 0) mitigation *= 0.68;
  if ((activeTags['kult_hingabe'] ?? 0) > 0) mitigation *= 0.74;
  if ((activeTags['militaer_freigabe'] ?? 0) > 0) mitigation *= 0.8;
  // Progressive monopoly cost curve: zero penalty below 20% local share, up to +32% at 100%
  const shareFrac = clamp((marketShare - 20) / 80, 0, 1);
  const effectiveShareInflation = Math.pow(shareFrac, 1.35) * 0.32 * Math.max(0.35, mitigation);
  return round2(1 + effectiveShareInflation);
}

/**
 * Computes price elasticity demand factor for region priceMultiplier (0.70..1.60).
 */
export function computePriceElasticityFactor(
  priceMultiplier: number,
  addiction: number
): number {
  const pm = clamp(priceMultiplier, 0.7, 1.6);
  // High addiction reduces price sensitivity; fresh customers resist steep price hikes!
  const elasticity = clamp(1.6 - (addiction / 100) * 0.75, 0.6, 1.6);
  return clamp(Math.pow(pm, -elasticity), 0.3, 1.55);
}

/**
 * v3.0: No artificial gastro glass ceiling!
 * Pure gastronomy & classic food industry can cleanly reach 100% global market share.
 * Secret domains are strictly optional bonus/veteran paths.
 */
export function getMarketShareCeiling(
  _activeSpecialDomainCount: number,
  _activeSynergyCount: number
): { cap: number; wallStart: number } {
  return { cap: 100, wallStart: 100 };
}

export interface RegionEconomyCalc {
  dailyPortions: number;
  grossRevenueEur: number;
  spoilageRate: number;
  spoilageLossEur: number;
  netRevenueEur: number;
  ingredientsEur: number;
  rentEur: number;
  staffEur: number;
  logisticsEur: number;
  tributeEur: number;
  totalCostsEur: number;
  dailyProfitEur: number;
  climatePenalty: number;
  climateLabel: string;
  effectiveResistance: number;
  shareGainPerDay: number;
  effectiveDeliveryDays: number;
  dynamicCompetitionBonus: number;
  localInflationMult: number;
}

export function computeRegionMetrics(params: {
  region: RegionData;
  totalCount: number;
  totalCapacity: number;
  totalUpkeep: number;
  deliveryDays: number;
  isBlocked: boolean;
  marketShare: number;
  physics: SoupPhysics;
  mods: AggregatedModifiers;
  difficulty: DifficultyId;
  priceMultiplier?: number;
  activeSpecialDomainCount?: number;
  activeSynergyCount?: number;
  day?: number;
}): RegionEconomyCalc {
  const {
    region,
    totalCount,
    totalCapacity,
    totalUpkeep,
    deliveryDays,
    isBlocked,
    marketShare,
    physics,
    mods,
    difficulty,
    priceMultiplier = 1.0,
    activeSpecialDomainCount = 0,
    activeSynergyCount = 0,
  } = params;

  const diff = DIFFICULTY_CONFIG[difficulty];
  const climate = getClimatePenalty(region.climate, physics, mods.activeTags);
  const bypass = hasBlockadeBypass(mods.activeTags);
  const effectiveDeliveryDays = isBlocked && !bypass ? deliveryDays + 4 : deliveryDays;

  const { cap: ceilingCap, wallStart } = getMarketShareCeiling(
    activeSpecialDomainCount,
    activeSynergyCount
  );

  let dynamicCompetitionBonus = 0;
  if (activeSpecialDomainCount === 0 && marketShare >= 28) {
    dynamicCompetitionBonus = clamp((marketShare - 24) * 2.2, 0, 45);
  } else if (activeSpecialDomainCount === 1 && marketShare >= 48) {
    dynamicCompetitionBonus = clamp((marketShare - 44) * 1.4, 0, 28);
  }

  const localInflationMult = computeLocalInflationMult(marketShare, mods.activeTags);

  const effectiveResistance = clamp(
    region.fastFoodResistance * diff.resistanceMult +
      dynamicCompetitionBonus -
      mods.fastFoodBreak * 1.05 -
      physics.addiction * 0.32 -
      physics.nutrition * 0.16,
    0,
    98
  );

  if (totalCount <= 0 || totalCapacity <= 0) {
    return {
      dailyPortions: 0,
      grossRevenueEur: 0,
      spoilageRate: 0,
      spoilageLossEur: 0,
      netRevenueEur: 0,
      ingredientsEur: 0,
      rentEur: 0,
      staffEur: 0,
      logisticsEur: 0,
      tributeEur: 0,
      totalCostsEur: 0,
      dailyProfitEur: 0,
      climatePenalty: climate.penalty,
      climateLabel: climate.label,
      effectiveResistance,
      shareGainPerDay: 0,
      effectiveDeliveryDays,
      dynamicCompetitionBonus: round2(dynamicCompetitionBonus),
      localInflationMult,
    };
  }

  const pm = clamp(priceMultiplier, 0.7, 1.6);
  const elasticity = computePriceElasticityFactor(pm, physics.addiction);
  const basePrice = BASE_PRICE_BY_WEALTH[region.wealth];
  const revenueFactor = Math.max(0.55, 1 + Math.min(mods.revenueMult, 320) / 160);
  const prestigeBonus = 1 + Math.min(mods.prestige, 400) * 0.0014;
  const addictionPriceBonus = 1 + physics.addiction * 0.0024;
  const pricePerPortion =
    basePrice * pm * revenueFactor * prestigeBonus * addictionPriceBonus * diff.revenueMult;

  const resistanceFactor = Math.max(0.14, 1 - effectiveResistance / 118);
  const demandBoost =
    1 +
    Math.min(mods.demand, 600) * 0.0038 +
    physics.addiction * 0.0052 +
    physics.nutrition * 0.0025;
  const climateFactor = Math.max(0.28, 1 - climate.penalty);
  const blockadeFactor = isBlocked ? (bypass ? 0.85 : 0.15) : 1.0;

  const utilization = clamp(
    0.72 * demandBoost * resistanceFactor * climateFactor * elasticity,
    0.1,
    1.28
  );
  const dailyPortions = Math.max(1, Math.round(totalCapacity * utilization * blockadeFactor));

  let rawSpoilage = 0;
  if (effectiveDeliveryDays <= physics.shelfLifeDays) {
    rawSpoilage = clamp(0.015 + Math.max(0, effectiveDeliveryDays - 0.5) * 0.014, 0.01, 0.08);
  } else {
    const excess = effectiveDeliveryDays - physics.shelfLifeDays;
    rawSpoilage = Math.min(0.85, 0.06 + (excess / Math.max(1, physics.shelfLifeDays)) * 0.45);
  }
  const spoilageReductionFactor = Math.max(0.08, 1 - Math.max(0, mods.spoilageReduction) / 100);
  const spoilageRate = clamp(
    rawSpoilage * climate.spoilageMult * spoilageReductionFactor,
    0.005,
    0.92
  );

  const grossRevenueEur = dailyPortions * pricePerPortion;
  const spoilageLossEur = grossRevenueEur * spoilageRate;
  const netRevenueEur = grossRevenueEur - spoilageLossEur;

  const opCostFactor = computeOpCostFactor(mods.opCostMult);
  const ingredientsEur = dailyPortions * 0.68 * opCostFactor * diff.costMult;
  const rentScale = 0.34 + 0.055 * Math.min(Math.max(0, totalCount - 1), 16);
  const rentEur =
    region.baseRentEur * rentScale * localInflationMult * opCostFactor * diff.costMult;
  const staffEur = totalUpkeep * 0.92 * localInflationMult * opCostFactor * diff.costMult;
  const logisticsEur =
    (totalUpkeep * 0.28 + effectiveDeliveryDays * totalCount * 4.0) *
    opCostFactor *
    diff.costMult;
  const tributeEur = 0;
  const totalCostsEur = ingredientsEur + rentEur + staffEur + logisticsEur + tributeEur;
  const dailyProfitEur = netRevenueEur - totalCostsEur;

  const popScale = Math.max(0.55, Math.sqrt(region.populationM / 60));
  const capacityFactor = Math.max(0.48, Math.log10(totalCapacity + 10) - 0.85);
  const techShareBoost =
    1 +
    Math.min(mods.demand, 800) * 0.0024 +
    Math.min(mods.expansionSpeed, 600) * 0.0026 +
    Math.min(mods.fastFoodBreak, 500) * 0.0032 +
    physics.addiction * 0.007 +
    physics.nutrition * 0.0035 +
    activeSpecialDomainCount * 0.16;

  // Apply glass ceiling damping cleanly
  let ceilingFactor = 1.0;
  if (marketShare >= ceilingCap) {
    ceilingFactor = 0;
  } else if (marketShare > wallStart) {
    const t = clamp((marketShare - wallStart) / Math.max(1, ceilingCap - wallStart), 0, 1);
    ceilingFactor = Math.max(0.02, 1 - Math.pow(t, 1.35));
  }

  const shareBlockFactor = isBlocked ? (bypass ? 0.65 : 0) : 1.0;
  const shareGainPerDay =
    marketShare >= ceilingCap
      ? 0
      : ((0.20 * capacityFactor * techShareBoost * resistanceFactor * climateFactor * ceilingFactor) /
          Math.pow(popScale, 0.58)) *
        shareBlockFactor;

  return {
    dailyPortions,
    grossRevenueEur,
    spoilageRate,
    spoilageLossEur,
    netRevenueEur,
    ingredientsEur,
    rentEur,
    staffEur,
    logisticsEur,
    tributeEur,
    totalCostsEur,
    dailyProfitEur,
    climatePenalty: climate.penalty,
    climateLabel: climate.label,
    effectiveResistance,
    shareGainPerDay,
    effectiveDeliveryDays,
    dynamicCompetitionBonus: round2(dynamicCompetitionBonus),
    localInflationMult,
  };
}

export function computeRegionAndGlobalEconomy(
  state: GameState,
  advanceShare = true
): {
  regions: Record<string, RegionState>;
  placedFacilities: PlacedFacility[];
  finance: DailyFinanceReport;
  globalMarketShare: number;
} {
  const grid = getWorldGrid();
  const season = getSeasonInfo(state.day);
  const diff = DIFFICULTY_CONFIG[state.difficulty];
  const owned = new Set(state.unlockedNodes);
  const bypass = hasBlockadeBypass(state.mods.activeTags);
  const opCostFactor = computeOpCostFactor(state.mods.opCostMult);
  const activeSpecials = getActiveSpecialDomains(state.unlockedNodes);
  const activeSpecialCount = activeSpecials.length;
  const activeSynergyCount = state.activeSynergies.length;
  const { cap: ceilingCap, wallStart } = getMarketShareCeiling(
    activeSpecialCount,
    activeSynergyCount
  );

  const hasMafiaProtection =
    isSecretDomainActive(state, 'mafia') &&
    (owned.has('spc_mafia_kontakt') ||
      owned.has('inf_mafia_schatten_zellen') ||
      owned.has('spc_mafia_schatten_zellen') ||
      (isSecretDomainActive(state, 'militaer') && owned.has('spc_mil_soeldner')));
  const hasRatKitchen =
    isSecretDomainActive(state, 'biologie') && (state.mods.activeTags['ratten_kueche'] ?? 0) > 0;
  const hasRobots =
    isSecretDomainActive(state, 'explosiv') && (state.mods.activeTags['robotik'] ?? 0) > 0;
  const hasTempleVol = isSecretDomainActive(state, 'guru') && owned.has('inf_guru_tempel');
  const eqTrustFactor = clamp(state.equilibrium?.trustFactor ?? 1.0, 0.5, 1.15);
  const eqCompetitionOffset = clamp(state.equilibrium?.competitionFrictionPct ?? 0, 0, 45);
  const eqOpCostSurchargeMult = 1 + clamp(state.equilibrium?.opCostSurchargePct ?? 0, 0, 0.45);
  const opCostFactorV3 =
    computeOpCostFactor(state.mods.opCostMult, hasRatKitchen || hasRobots || hasTempleVol) *
    eqOpCostSurchargeMult;
  const prCenterCountByRegion: Record<string, number> = {};
  for (const f of state.placedFacilities) {
    if (f.specialization === 'pr_zentrale') {
      prCenterCountByRegion[f.regionId] = (prCenterCountByRegion[f.regionId] ?? 0) + 1;
    }
  }
  const hasRocket = isSecretDomainActive(state, 'raumfahrt') && owned.has('inf_raum_raketen');
  const hasPyroFuel = isSecretDomainActive(state, 'pyro') && owned.has('inf_pyro_raffinerie');
  const hasAnt =
    isSecretDomainActive(state, 'biologie') &&
    (owned.has('inf_bio_ameisenstrassen') || owned.has('inf_bio_schwarm_drohnen'));
  const antFactor = isSecretDomainActive(state, 'biologie')
    ? (state.domainSystems?.biology?.antThroughputFactor ?? 1.0)
    : 1.0;

  // Satellite global bonus (each satellite lifts demand/awareness near its orbit)
  const satellites = state.placedFacilities.filter((f) => f.role === 'satellite');
  const satelliteCoverageBonus = Math.min(0.45, satellites.length * 0.08);

  // ---------------------------------------------------------------------------
  // Pass 1: Strict Hub-and-spoke assignment (load-aware, NO cross-ocean teleport!)
  // ---------------------------------------------------------------------------
  const hubs = state.placedFacilities.filter((f) => isHubRole(f.role));
  const transportCap = evaluateTransportCapability(state.unlockedNodes, state.mods.activeTags);
  const hubDemandMap: Record<string, number> = {};
  const hubCapacityMap: Record<string, number> = {};
  const hubMaxDegMap: Record<string, number> = {};
  const hubPosMap: Record<string, { lon: number; lat: number }> = {};
  for (const h of hubs) {
    const t = FACILITY_TIER_MAP[h.tierKey];
    const capBase = t?.capacity ?? 3000;
    let capMult = 1.0;
    let reachBonusDeg = 0;
    if (h.installedModules && h.installedModules.length > 0) {
      for (const modId of h.installedModules) {
        const mod = FACILITY_MODULE_MAP[modId];
        if (mod?.effects.hubCapacityMult) capMult *= mod.effects.hubCapacityMult;
        if (mod?.effects.hubReachBonusDeg) reachBonusDeg += mod.effects.hubReachBonusDeg;
      }
    }
    hubCapacityMap[h.id] = capBase * (h.role === 'spaceport' ? 1.25 : 1.0) * capMult;
    hubMaxDegMap[h.id] = Math.max(t?.reachRadius ?? 12, 12) + reachBonusDeg;
    hubDemandMap[h.id] = 0;
    hubPosMap[h.id] = getFacilityLonLat(h);
  }

  const assignedHubByFacId: Record<string, string | null> = {};
  const deliveryDaysByFacId: Record<string, number> = {};
  const transportClassByFacId: Record<string, TransportClass> = {};
  const hubDistDegByFacId: Record<string, number> = {};
  const supplyBlockedByFacId: Record<string, string | undefined> = {};
  const autarkicCountByRegion: Record<string, number> = {};
  const MAX_AUTARKIC_PER_REGION = 3;

  const speedBonus = Math.max(
    0.45,
    1 - Math.min(state.mods.expansionSpeed, 200) * 0.0022
  );

  // Route hub-dependent facilities before small autarkic retail so bistros/flagships get priority
  const routingOrder = [...state.placedFacilities].sort((a, b) => {
    const aRole = a.role ?? getFacilityRoleForTierKey(a.tierKey);
    const bRole = b.role ?? getFacilityRoleForTierKey(b.tierKey);
    const aNeeds = requiresHubSupply(a.tierKey, aRole) ? 0 : 1;
    const bNeeds = requiresHubSupply(b.tierKey, bRole) ? 0 : 1;
    return aNeeds - bNeeds;
  });

  for (const fac of routingOrder) {
    if (fac.role === 'satellite' || isIndustryRole(fac.role)) {
      assignedHubByFacId[fac.id] = null;
      deliveryDaysByFacId[fac.id] = 0.2;
      transportClassByFacId[fac.id] = 'local';
      hubDistDegByFacId[fac.id] = 0;
      continue;
    }

    const tier = FACILITY_TIER_MAP[fac.tierKey];
    const needsHub = requiresHubSupply(fac.tierKey, fac.role);
    const isSmallRetail = SELF_COOK_KEYS.has(fac.tierKey) && !isHubRole(fac.role);
    const idx = getCellIndex(fac.gx, fac.gy);
    const terrainInfo = getCellTerrainInfo(grid.terrain[idx] as TerrainType);

    if (hubs.length > 0 && !isHubRole(fac.role)) {
      let bestHub: PlacedFacility | null = null;
      let bestScore = Infinity;
      let bestDistKm = Infinity;
      let bestUtil = Infinity;
      let bestConnDeg = Infinity;
      let bestClass: TransportClass = 'local';
      let nearestAnyDist = Infinity;
      let nearestBlockReason: string | undefined;
      let facPos: { lon: number; lat: number } | null = null;

      for (let hi = 0; hi < hubs.length; hi++) {
        const h = hubs[hi];
        const d = gridDistance(fac.gx, fac.gy, h.gx, h.gy);
        const conn = canConnectCells(h.gx, h.gy, fac.gx, fac.gy, fac.regionId, state, transportCap);
        if (d < nearestAnyDist) {
          nearestAnyDist = d;
          nearestBlockReason = conn.reason;
        }
        if (!conn.ok) continue;
        // Respect hub's physical reach radius (+ hub_turbo_flotte bonus) unless sea/air/secret covers it
        const hubMaxDeg = hubMaxDegMap[h.id];
        const reachOk =
          conn.distanceDeg <= hubMaxDeg ||
          conn.transportClass === 'sea' ||
          conn.transportClass === 'air' ||
          conn.transportClass === 'secret';
        if (!reachOk) {
          if (d === nearestAnyDist) {
            nearestBlockReason = `Hub ${h.id} zu weit (${conn.distanceDeg.toFixed(1)}° > ${hubMaxDeg}° Hub-Radius).`;
          }
          continue;
        }

        const currentUtil = hubDemandMap[h.id] / Math.max(1, hubCapacityMap[h.id]);
        const score =
          Math.max(0.5, conn.distanceDeg) * (1 + Math.max(0, currentUtil - 0.85) * 4.5);

        let isBetter = false;
        if (score < bestScore - 1e-6) {
          isBetter = true;
          bestDistKm = Infinity; // lazily computed only if a future hub ties this score
        } else if (Math.abs(score - bestScore) <= 1e-6 && bestHub) {
          if (!facPos) facPos = getFacilityLonLat(fac);
          if (!Number.isFinite(bestDistKm)) {
            const prevPos = hubPosMap[bestHub.id];
            bestDistKm = haversineKm(facPos.lon, facPos.lat, prevPos.lon, prevPos.lat);
          }
          const hPos = hubPosMap[h.id];
          const distKm = haversineKm(facPos.lon, facPos.lat, hPos.lon, hPos.lat);
          if (
            distKm < bestDistKm - 1e-4 ||
            (Math.abs(distKm - bestDistKm) <= 1e-4 && currentUtil < bestUtil)
          ) {
            isBetter = true;
            bestDistKm = distKm;
          }
        }

        if (isBetter) {
          bestScore = score;
          bestUtil = currentUtil;
          bestConnDeg = conn.distanceDeg;
          bestHub = h;
          bestClass = conn.transportClass;
        }
      }

      if (bestHub) {
        assignedHubByFacId[fac.id] = bestHub.id;
        transportClassByFacId[fac.id] = bestClass;
        hubDistDegByFacId[fac.id] = round2(bestConnDeg);
        const speedDeg = hasRocket
          ? 28 * GRID_SCALE
          : hasAnt
          ? 14 * GRID_SCALE * antFactor
          : 9.5 * GRID_SCALE * terrainInfo.landSpeedMult;
        deliveryDaysByFacId[fac.id] = clamp(
          (0.35 + bestConnDeg / Math.max(2, speedDeg)) * speedBonus,
          0.3,
          10
        );
        if (needsHub) {
          hubDemandMap[bestHub.id] += tier?.capacity ?? 600;
        } else {
          hubDemandMap[bestHub.id] += (tier?.capacity ?? 120) * 0.15;
        }
        continue;
      } else if (needsHub) {
        supplyBlockedByFacId[fac.id] =
          nearestBlockReason ?? 'Kein erreichbarer Hub im Liefernetzwerk.';
        hubDistDegByFacId[fac.id] = Number.isFinite(nearestAnyDist) ? round2(nearestAnyDist) : 0;
        transportClassByFacId[fac.id] = 'local';
      }
    }

    // Enforce max 3 autarkic small retail facilities per region without a reachable hub
    if (isSmallRetail) {
      const usedAutarkic = autarkicCountByRegion[fac.regionId] ?? 0;
      if (usedAutarkic < MAX_AUTARKIC_PER_REGION) {
        autarkicCountByRegion[fac.regionId] = usedAutarkic + 1;
      } else {
        supplyBlockedByFacId[fac.id] =
          'Limit von 3 autarken Kleinständen in dieser Region erreicht – baue eine Zentralküche (Hub).';
      }
    }

    assignedHubByFacId[fac.id] = null;
    if (isHubRole(fac.role)) {
      deliveryDaysByFacId[fac.id] = 0.4;
      transportClassByFacId[fac.id] = 'local';
      hubDistDegByFacId[fac.id] = 0;
    } else {
      const regState = state.regions[fac.regionId];
      deliveryDaysByFacId[fac.id] =
        fac.regionId === state.hqRegionId
          ? 0.5
          : Math.max(0.5, regState?.effectiveDeliveryDays || 0.8);
      transportClassByFacId[fac.id] = transportClassByFacId[fac.id] ?? 'local';
    }
  }

  const hubSupplyRatioMap: Record<string, number> = {};
  const hubUtilMap: Record<string, number> = {};
  let hubUtilSum = 0;
  for (const h of hubs) {
    const cap = Math.max(1, hubCapacityMap[h.id]);
    const dem = hubDemandMap[h.id];
    const util = dem / cap;
    hubUtilMap[h.id] = util;
    hubUtilSum += util;
    hubSupplyRatioMap[h.id] = util <= 1 ? 1 : clamp(cap / dem, 0.25, 1);
  }
  const avgHubUtilizationPct =
    hubs.length > 0 ? round2((hubUtilSum / hubs.length) * 100) : 0;

  // ---------------------------------------------------------------------------
  // Pass 2: Evaluate each PlacedFacility spatially
  // ---------------------------------------------------------------------------
  const nextRegions: Record<string, RegionState> = {};
  const regAgg: Record<
    string,
    {
      gross: number;
      spoilageLoss: number;
      netRev: number;
      ingredients: number;
      rent: number;
      staff: number;
      logistics: number;
      tribute: number;
      portions: number;
      capacity: number;
      spoilageWeight: number;
      cannibWeight: number;
      supplyWeight: number;
      deliveryWeight: number;
      climatePenWeight: number;
      count: number;
    }
  > = {};

  for (const r of REGIONS) {
    regAgg[r.id] = {
      gross: 0,
      spoilageLoss: 0,
      netRev: 0,
      ingredients: 0,
      rent: 0,
      staff: 0,
      logistics: 0,
      tribute: 0,
      portions: 0,
      capacity: 0,
      spoilageWeight: 0,
      cannibWeight: 0,
      supplyWeight: 0,
      deliveryWeight: 0,
      climatePenWeight: 0,
      count: 0,
    };
  }

  let undersuppliedCount = 0;
  let specRndGain = 0;
  let specInfGain = 0;
  let retailCount = 0;
  let smallStandCount = 0;
  const activeClimates = new Set<RegionData['climate']>();
  const updatedFacilities: PlacedFacility[] = [];
  const recallOutputMult = state.governance?.activeMeasures?.some(
    (m) => m.measureId === 'chargen_rueckruf' && m.warmupDaysLeft === 0 && m.activeDaysLeft > 0
  )
    ? 0.88
    : 1.0;

  const cannibalizationIndex =
    state.placedFacilities.length >= 24
      ? buildCannibalizationIndex(state.placedFacilities)
      : undefined;

  for (const fac of state.placedFacilities) {
    const region = REGION_MAP[fac.regionId];
    const prevReg = state.regions[fac.regionId];
    const tier = FACILITY_TIER_MAP[fac.tierKey] ?? FACILITY_TIER_MAP['stand'];
    if (!region || !prevReg || !tier) {
      updatedFacilities.push(fac);
      continue;
    }

    const agg = regAgg[region.id];
    agg.count += 1;
    activeClimates.add(region.climate);

    const role = fac.role ?? getFacilityRoleForTierKey(fac.tierKey);
    const isNonRetailInfra =
      role === 'satellite' || isHubRole(role) || role === 'launder' || isIndustryRole(role);
    if (role === 'retail' || role === 'temple' || role === 'military') {
      retailCount += 1;
    }
    if (fac.tierKey === 'stand') {
      smallStandCount += 1;
    }

    const specId = fac.specialization ?? 'none';
    const specDef = FACILITY_SPEC_MAP[specId];
    if (specDef?.effects.rndPerDay) specRndGain += specDef.effects.rndPerDay;
    if (specDef?.effects.infPerDay) specInfGain += specDef.effects.infPerDay;

    const mods = fac.installedModules;
    const hasMods = Boolean(mods && mods.length > 0);
    const hasKuehlPuffer = hasMods && mods!.includes('kuehl_puffer');
    const hasAllwetterZelt = hasMods && mods!.includes('allwetter_zelt');
    const hasVipTerminal = hasMods && mods!.includes('vip_terminal');
    const hasSolarKessel = hasMods && mods!.includes('solar_kessel');
    const isMilDepot = specId === 'militaer_depot' || Boolean(specDef?.effects.blockadeImmune);
    const rentStaffMult = hasSolarKessel
      ? (FACILITY_MODULE_MAP['solar_kessel'].effects.rentStaffMult ?? 0.78)
      : 1.0;

    const idx = getCellIndex(fac.gx, fac.gy);
    const localTempC = getCellSeasonalTempC(idx, state.day);
    const tempEffect = computeSeasonalTempEffect(
      localTempC,
      state.physics,
      state.mods.activeTags
    );
    const allwetterMult = hasAllwetterZelt
      ? (FACILITY_MODULE_MAP['allwetter_zelt'].effects.seasonalPenaltyMult ?? 0.45)
      : 1.0;
    const effTempDemandMult =
      tempEffect.demandMult < 1
        ? 1 - (1 - tempEffect.demandMult) * allwetterMult
        : tempEffect.demandMult;
    const effTempSpoilageMult =
      tempEffect.spoilageMult > 1
        ? 1 + (tempEffect.spoilageMult - 1) * allwetterMult
        : tempEffect.spoilageMult;
    const effTempPenalty = tempEffect.penalty * allwetterMult;

    const popDensity = grid.population[idx]; // 0..1
    const wealthIdx = grid.wealthPrice[idx]; // 0.32..1.85
    const localComp = grid.baseCompetition[idx]; // 0..100
    const uw = grid.underworld[idx]; // 0..100

    const pm = clamp(prevReg.priceMultiplier ?? 1.0, 0.7, 1.6);
    const localInflationMult = computeLocalInflationMult(
      prevReg.marketShare,
      state.mods.activeTags
    );

    const assignedHubId = assignedHubByFacId[fac.id];
    const needsHub = requiresHubSupply(fac.tierKey, role);
    const isCoup = prevReg.regimeStatus === 'coup';
    const isEmbargo = prevReg.regimeStatus === 'embargo';
    let supplyRatio = 1.0;
    let utilReport = 0;

    if (isHubRole(role)) {
      utilReport = round2(hubUtilMap[fac.id] ?? 0);
      supplyRatio = round2(hubSupplyRatioMap[fac.id] ?? 1);
    } else if (role === 'satellite' || role === 'launder' || isIndustryRole(role)) {
      supplyRatio = 1.0;
      utilReport = 1.0;
    } else if (assignedHubId) {
      supplyRatio = hubSupplyRatioMap[assignedHubId] ?? 1;
      if (hasKuehlPuffer && supplyRatio < 1) {
        supplyRatio = clamp(
          supplyRatio + (FACILITY_MODULE_MAP['kuehl_puffer'].effects.supplyFloorBonus ?? 0.15),
          0,
          1
        );
      }
    } else if (needsHub || Boolean(supplyBlockedByFacId[fac.id])) {
      // v3.1 Strict no-teleport & max-3-autarky rule: unreached/over-limit retail produces 0 portions!
      supplyRatio = 0;
    }

    if (!isNonRetailInfra && round2(supplyRatio) < 0.98) {
      undersuppliedCount += 1;
    }

    const baseDeliveryDays = deliveryDaysByFacId[fac.id] ?? 0.5;
    const deliveryDays =
      (prevReg.isBlocked || isEmbargo) && !bypass && !isMilDepot
        ? baseDeliveryDays + 4.5
        : baseDeliveryDays;

    // Non-retail infrastructure facilities generate upkeep (+ modest direct revenue if launder/spaceport)
    if (isNonRetailInfra) {
      const upkeepBase = tier.upkeepEur * opCostFactorV3 * diff.costMult;
      const rentEur = isCoup ? 0 : upkeepBase * 0.35 * localInflationMult * rentStaffMult;
      const staffDiscount = hasRobots ? 0.45 : hasRatKitchen ? 0.72 : 1.0;
      const staffEur = upkeepBase * 0.45 * localInflationMult * staffDiscount * rentStaffMult;
      const fuelDiscount = hasPyroFuel ? 0.62 : 1.0;
      const logEur = upkeepBase * 0.2 * fuelDiscount;
      const directRev =
        role === 'launder'
          ? 240 * diff.revenueMult
          : role === 'spaceport'
          ? 4200 * diff.revenueMult
          : 0;
      const profit = directRev - (rentEur + staffEur + logEur);

      agg.gross += directRev;
      agg.netRev += directRev;
      agg.rent += rentEur;
      agg.staff += staffEur;
      agg.logistics += logEur;

      updatedFacilities.push({
        ...fac,
        hubId: assignedHubId,
        supplyRatio: round2(supplyRatio),
        utilization: utilReport,
        cannibalizationPct: 0,
        dailyProfitEur: round2(profit),
        dailyPortions: 0,
        dailySpoilageRate: 0,
        deliveryDays: round2(deliveryDays),
        transportClass: transportClassByFacId[fac.id] ?? 'local',
        hubDistanceDeg: hubDistDegByFacId[fac.id] ?? 0,
        supplyBlockedReason: supplyBlockedByFacId[fac.id],
      });
      continue;
    }

    // Retail / Military / Temple facilities
    let { cannibalizationPct, demandShareFactor } = computeCellCannibalization(
      fac.gx,
      fac.gy,
      tier.reachRadius,
      tier.capacity,
      state.placedFacilities,
      fac.id,
      getFacilityLonLat(fac),
      fac.tierKey,
      cannibalizationIndex
    );
    if (specId === 'gourmet_flaggschiff') {
      const cannMult = specDef?.effects.cannibalizationMult ?? 0.65;
      cannibalizationPct = round2(cannibalizationPct * cannMult);
      demandShareFactor = clamp(1 - (1 - demandShareFactor) * cannMult, 0.24, 1.0);
    }

    // Dynamic fast-food counter-offensive (realistic market friction, never wipes out early single stalls)
    let dynComp = 0;
    if (!isCoup && prevReg.marketShare >= 55) {
      dynComp = clamp((prevReg.marketShare - 50) * 0.24, 0, 12);
    }

    const localPrCompShield = Math.min(14, (prCenterCountByRegion[region.id] ?? 0) * 6);
    const localEqComp = Math.max(0, eqCompetitionOffset - localPrCompShield);
    const effRes = isCoup
      ? 0
      : clamp(
          (region.fastFoodResistance * 0.6 + localComp * 0.4) * diff.resistanceMult +
            dynComp +
            localEqComp -
            state.mods.fastFoodBreak * 1.05 -
            state.physics.addiction * 0.32 -
            state.physics.nutrition * 0.16,
          0,
          96
        );

    const resistanceFactor = isCoup ? 1.0 : Math.max(0.16, 1 - effRes / 120);
    const popFactor = 0.62 + popDensity * 0.62;
    const elasticity = computePriceElasticityFactor(pm, state.physics.addiction);
    const demandBoost =
      1 +
      Math.log1p(Math.max(0, state.mods.demand) / 120) * 0.35 +
      state.physics.addiction * 0.004 +
      state.physics.nutrition * 0.002 +
      satelliteCoverageBonus;
    const blockadeFactor =
      (prevReg.isBlocked || isEmbargo) && !isCoup && !isMilDepot ? (bypass ? 0.8 : 0.18) : 1.0;
    const vipUtilMult = hasVipTerminal
      ? 1 + (FACILITY_MODULE_MAP['vip_terminal'].effects.utilizationBonusPct ?? 14) / 100
      : 1.0;

    const saturationFriction =
      !isCoup && prevReg.marketShare > 90
        ? 1 - clamp((prevReg.marketShare - 90) / 10, 0, 1) * 0.08
        : 1.0;

    // Raw demand utilization before hub supply clamp (scaled by equilibrium customer trust)
    const rawUtil = clamp(
      0.74 *
        popFactor *
        demandBoost *
        resistanceFactor *
        effTempDemandMult *
        demandShareFactor *
        elasticity *
        blockadeFactor *
        vipUtilMult *
        saturationFriction *
        recallOutputMult *
        eqTrustFactor,
      0.08,
      1.28
    );

    const effectiveUtil = rawUtil * supplyRatio;
    const portions = supplyRatio <= 0 ? 0 : Math.max(1, Math.round(tier.capacity * effectiveUtil));

    // Spoilage
    let rawSpoilage = 0;
    if (deliveryDays <= state.physics.shelfLifeDays) {
      rawSpoilage = clamp(0.015 + Math.max(0, deliveryDays - 0.5) * 0.014, 0.01, 0.08);
    } else {
      const excess = deliveryDays - state.physics.shelfLifeDays;
      rawSpoilage = Math.min(
        0.85,
        0.06 + (excess / Math.max(1, state.physics.shelfLifeDays)) * 0.45
      );
    }
    const spRed = Math.max(0.12, 1 - Math.max(0, state.mods.spoilageReduction) / 100);
    const specSpoilMult = specDef?.effects.spoilageMult ?? 1.0;
    const modSpoilMult = hasKuehlPuffer
      ? (FACILITY_MODULE_MAP['kuehl_puffer'].effects.spoilageMult ?? 0.6)
      : 1.0;
    const spoilageRate = clamp(
      rawSpoilage * effTempSpoilageMult * spRed * specSpoilMult * modSpoilMult,
      0.005,
      0.92
    );

    // Revenue with v3 diminishing returns + regional willingness-to-pay cap
    const basePrice = BASE_PRICE_BY_WEALTH[region.wealth];
    const wealthPriceAdj = clamp(0.85 + (wealthIdx - 0.6) * 0.28, 0.72, 1.38);
    const revenueFactor =
      state.mods.revenueMult >= 0
        ? 1 + Math.log1p(state.mods.revenueMult / 100) * 0.22
        : Math.max(0.65, 1 + state.mods.revenueMult / 200);
    const prestigeBonus = 1 + Math.log1p(Math.max(0, state.mods.prestige) / 120) * 0.1;
    const addictionPriceBonus = 1 + state.physics.addiction * 0.0014;
    const gourmetPriceMult =
      specId === 'gourmet_flaggschiff'
        ? 1 + (specDef?.effects.priceCapBonusPct ?? 18) / 100
        : 1.0;
    const rawPrice =
      basePrice *
      wealthPriceAdj *
      pm *
      revenueFactor *
      prestigeBonus *
      addictionPriceBonus *
      diff.revenueMult;
    const maxWillingnessPrice =
      basePrice *
      wealthPriceAdj *
      (state.physics.addiction >= 75 || isCoup ? 2.15 : 1.75) *
      gourmetPriceMult;
    const pricePerPortion = Math.min(rawPrice * gourmetPriceMult, maxWillingnessPrice);

    const grossRev = portions * pricePerPortion;
    const spLoss = grossRev * spoilageRate;
    const netRev = grossRev - spLoss;

    // v4.5 Balanced Gastronomy P&L: smooth 12–36% net margins across early, mid, and late game
    const ingredientRatio = clamp(
      0.40 + Math.max(0, revenueFactor - 1) * 0.38 + Math.max(0, rawUtil - 0.72) * 0.14,
      0.39,
      0.59
    );
    const ingredientsEur = grossRev * ingredientRatio * (hasRobots ? 0.94 : 1.0);

    const serviceLoadMult = 1 + Math.max(0, rawUtil - 0.68) * 0.6;
    const revScaleMult = 1 + Math.max(0, revenueFactor - 1) * 0.62;
    const cellRentFactor = clamp(0.68 + wealthIdx * 0.36, 0.52, 1.54);
    const rentEur = isCoup
      ? 0
      : Math.max(18, tier.upkeepEur * 0.36) *
        cellRentFactor *
        localInflationMult *
        revScaleMult *
        opCostFactorV3 *
        diff.costMult *
        rentStaffMult;
    const wageDiscount = hasRobots ? 0.66 : hasRatKitchen ? 0.8 : hasTempleVol ? 0.74 : 1.0;
    const staffEur =
      Math.max(16, tier.upkeepEur * 0.41) *
      cellRentFactor *
      localInflationMult *
      serviceLoadMult *
      wageDiscount *
      opCostFactorV3 *
      diff.costMult *
      rentStaffMult;
    const fuelDiscount = hasPyroFuel ? 0.72 : 1.0;
    // Includes variable packaging, utilities & hub handling proportional to revenue
    const logisticsEur =
      (tier.upkeepEur * 0.12 +
        deliveryDays * (2.2 + tier.capacity * 0.012) +
        grossRev * 0.15) *
      fuelDiscount *
      opCostFactorV3 *
      diff.costMult;

    // High-underworld tribute (15..25% of net rev * 0.35 local street cut) unless protected / coup
    let tributeEur = 0;
    if (uw >= 62 && !hasMafiaProtection && !isCoup) {
      const rate = 0.15 + clamp((uw - 62) / 38, 0, 1) * 0.1;
      tributeEur = netRev * rate * 0.35;
    }

    const totalFacCost = ingredientsEur + rentEur + staffEur + logisticsEur + tributeEur;
    const profit = netRev - totalFacCost;

    agg.gross += grossRev;
    agg.spoilageLoss += spLoss;
    agg.netRev += netRev;
    agg.ingredients += ingredientsEur;
    agg.rent += rentEur;
    agg.staff += staffEur;
    agg.logistics += logisticsEur;
    agg.tribute += tributeEur;
    agg.portions += portions;
    agg.capacity += tier.capacity;
    agg.spoilageWeight += spoilageRate * portions;
    agg.cannibWeight += cannibalizationPct * tier.capacity;
    agg.supplyWeight += supplyRatio * tier.capacity;
    agg.deliveryWeight += deliveryDays * Math.max(1, tier.capacity);
    agg.climatePenWeight += effTempPenalty * Math.max(1, tier.capacity);

    updatedFacilities.push({
      ...fac,
      hubId: assignedHubId,
      supplyRatio: round2(supplyRatio),
      utilization: round2(effectiveUtil),
      cannibalizationPct,
      dailyProfitEur: round2(profit),
      dailyPortions: portions,
      dailySpoilageRate: round2(spoilageRate),
      deliveryDays: round2(deliveryDays),
      transportClass: transportClassByFacId[fac.id] ?? 'local',
      hubDistanceDeg: hubDistDegByFacId[fac.id] ?? 0,
      supplyBlockedReason: supplyBlockedByFacId[fac.id],
    });
  }

  // ---------------------------------------------------------------------------
  // Pass 3: Aggregate regional metrics & global market share with Glass Ceiling
  // ---------------------------------------------------------------------------
  let grossRevenueEur = 0;
  let spoilageLossEur = 0;
  let netRevenueEur = 0;
  let ingredientsEur = 0;
  let rentEur = 0;
  let staffEur = 0;
  let logisticsEur = 0;
  let tributeEur = 0;
  let totalPortions = 0;
  let totalCapWeight = 0;
  let spoilageWeightSum = 0;
  let cannibWeightSum = 0;
  let activeRegions = 0;
  let totalFacilities = updatedFacilities.length;
  let weightedShareSum = 0;

  for (const region of REGIONS) {
    const prev = state.regions[region.id];
    const agg = regAgg[region.id];
    const localInflationMult = computeLocalInflationMult(
      prev.marketShare,
      state.mods.activeTags
    );

    let dynamicCompetitionBonus = 0;
    if (activeSpecialCount === 0 && prev.marketShare >= 28) {
      dynamicCompetitionBonus = clamp((prev.marketShare - 24) * 2.2, 0, 45);
    } else if (activeSpecialCount === 1 && prev.marketShare >= 48) {
      dynamicCompetitionBonus = clamp((prev.marketShare - 44) * 1.4, 0, 28);
    }
    if (activeSpecialCount === 0 && state.globalMarketShare >= 32) {
      dynamicCompetitionBonus = Math.max(
        dynamicCompetitionBonus,
        clamp((state.globalMarketShare - 28) * 2.4, 0, 45)
      );
    }

    const avgSpoilage = agg.portions > 0 ? agg.spoilageWeight / agg.portions : 0;
    const avgCannib = agg.capacity > 0 ? agg.cannibWeight / agg.capacity : 0;
    const avgSupply = agg.capacity > 0 ? agg.supplyWeight / agg.capacity : 1;
    const avgDelivery =
      agg.capacity > 0
        ? agg.deliveryWeight / agg.capacity
        : prev.effectiveDeliveryDays || 0.5;
    const avgClimatePen =
      agg.capacity > 0
        ? agg.climatePenWeight / agg.capacity
        : getClimatePenalty(region.climate, state.physics, state.mods.activeTags).penalty;

    const totalRegCost =
      agg.ingredients + agg.rent + agg.staff + agg.logistics + agg.tribute;
    const regProfit = agg.netRev - totalRegCost;

    // Market share growth with Kartell-/Preiskrieg-Mauer
    let shareGain = 0;
    if (agg.portions > 0) {
      const isRegCoup = prev.regimeStatus === 'coup';
      const regPrShield = Math.min(14, (prCenterCountByRegion[region.id] ?? 0) * 6);
      const regEqComp = Math.max(0, eqCompetitionOffset - regPrShield);
      const effRes = isRegCoup
        ? 0
        : clamp(
            region.fastFoodResistance * diff.resistanceMult +
              dynamicCompetitionBonus +
              regEqComp -
              state.mods.fastFoodBreak * 1.05 -
              state.physics.addiction * 0.32 -
              state.physics.nutrition * 0.16,
            0,
            96
          );
      const resFactor = isRegCoup ? 1.0 : Math.max(0.16, 1 - effRes / 120);
      const popScale = Math.max(0.55, Math.sqrt(region.populationM / 60));
      const capacityFactor = Math.max(0.45, Math.log10(agg.capacity + 10) - 0.82);
      const techBoost =
        1 +
        Math.log1p(Math.max(0, state.mods.demand) / 140) * 0.42 +
        Math.log1p(Math.max(0, state.mods.expansionSpeed) / 120) * 0.35 +
        Math.log1p(Math.max(0, state.mods.fastFoodBreak) / 100) * 0.38 +
        state.physics.addiction * 0.005 +
        state.physics.nutrition * 0.003 +
        Math.min(0.45, activeSynergyCount * 0.06) +
        (isRegCoup ? 1.8 : 0);

      const climateFactor = Math.max(0.28, 1 - avgClimatePen);
      const blockFactor = (prev.isBlocked || prev.regimeStatus === 'embargo') && !isRegCoup ? (bypass ? 0.65 : 0) : 1.0;

      // v3.0: No glass ceiling — pure gastro & industrie can reach 100%!
      shareGain =
        ((0.28 * capacityFactor * techBoost * resFactor * climateFactor) /
          Math.pow(popScale, 0.56)) *
        blockFactor;
    }

    const prevShare = prev.marketShare;
    const isRegCoupShare = prev.regimeStatus === 'coup';
    const capacityCapPct =
      agg.capacity <= 0
        ? 0
        : clamp((agg.capacity / Math.max(120, region.populationM * 4)) * 100, 0, 100);
    const effectiveCap = isRegCoupShare
      ? Math.min(ceilingCap, Math.max(capacityCapPct, 45))
      : Math.min(ceilingCap, capacityCapPct);
    const nextShare = advanceShare
      ? clamp(Math.min(prevShare + shareGain, Math.max(prevShare, effectiveCap)), 0, ceilingCap)
      : prevShare;

    const crossed50 = prevShare < 50 && nextShare >= 50;
    const crossed100 = prevShare < 100 && nextShare >= 100;
    const milestoneClaimable = prev.milestoneClaimable || crossed50 || crossed100;

    let warningLevel: RegionState['warningLevel'] = 'none';
    if (agg.count > 0) {
      activeRegions += 1;
      grossRevenueEur += agg.gross;
      spoilageLossEur += agg.spoilageLoss;
      netRevenueEur += agg.netRev;
      ingredientsEur += agg.ingredients;
      rentEur += agg.rent;
      staffEur += agg.staff;
      logisticsEur += agg.logistics;
      tributeEur += agg.tribute;
      totalPortions += agg.portions;
      totalCapWeight += agg.capacity;
      spoilageWeightSum += agg.spoilageWeight;
      cannibWeightSum += agg.cannibWeight;

      if (prev.isBlocked || avgSpoilage >= 0.45 || regProfit < -40 || avgSupply < 0.72) {
        warningLevel = 'crisis';
      } else if (
        avgClimatePen >= 0.35 ||
        avgSpoilage >= 0.2 ||
        regProfit < 0 ||
        avgCannib >= 30
      ) {
        warningLevel = 'warn';
      }
    }

    weightedShareSum += nextShare * region.populationM;

    nextRegions[region.id] = {
      ...prev,
      marketShare: nextShare,
      spoilageRate: round2(avgSpoilage),
      effectiveDeliveryDays: round2(avgDelivery),
      climatePenalty: round2(avgClimatePen),
      dailyRevenueEur: round2(agg.netRev),
      dailyUpkeepEur: round2(totalRegCost),
      dailyProfitEur: round2(regProfit),
      dailyPortions: agg.portions,
      warningLevel,
      milestoneClaimable,
      dynamicCompetitionBonus: round2(dynamicCompetitionBonus),
      localInflationMult,
      cannibalizationPct: round2(avgCannib),
      hubSupplyRatio: round2(avgSupply),
    };
  }

  // Smooth progressive corporate management overhead (no step-cliff at 160/350 branches)
  let overheadEur = 0;
  if (retailCount > 30) {
    overheadEur += (retailCount - 30) * 32;
  }
  if (smallStandCount > 40) {
    overheadEur += (smallStandCount - 40) * 28;
  }
  if (retailCount > 120) {
    overheadEur += (retailCount - 120) * 42;
  }
  if (retailCount > 280) {
    overheadEur += (retailCount - 280) * 55;
  }
  overheadEur = Math.min(overheadEur, grossRevenueEur * 0.1);
  if (hasRobots) overheadEur *= 0.65;

  const totalCostsEur =
    ingredientsEur + rentEur + staffEur + logisticsEur + tributeEur + overheadEur;
  const netProfitEur = netRevenueEur - totalCostsEur;
  const avgSpoilageRate = totalPortions > 0 ? spoilageWeightSum / totalPortions : 0;
  const globalCannibalizationPct =
    totalCapWeight > 0 ? round2(cannibWeightSum / totalCapWeight) : 0;
  const profitMarginPct =
    netRevenueEur > 0 ? round2((netProfitEur / netRevenueEur) * 100) : 0;

  const rawGlobalShare =
    TOTAL_POPULATION_M > 0 ? clamp(weightedShareSum / TOTAL_POPULATION_M, 0, 100) : 0;
  const globalMarketShare = clamp(rawGlobalShare, 0, ceilingCap);

  const rndGain =
    activeRegions > 0
      ? round2(
          0.95 +
            activeRegions * 0.42 +
            activeClimates.size * 0.6 +
            totalPortions / 2000 +
            state.mods.rndRate * 0.36 +
            specRndGain
        )
      : 0;

  const infGain =
    activeRegions > 0
      ? round2(
          0.75 +
            activeRegions * 0.3 +
            globalMarketShare * 0.22 +
            state.mods.prestige * 0.05 +
            state.physics.addiction * 0.04 +
            state.mods.infRate * 0.36 +
            specInfGain
        )
      : 0;

  const finance: DailyFinanceReport = {
    grossRevenueEur: round2(grossRevenueEur),
    spoilageLossEur: round2(spoilageLossEur),
    netRevenueEur: round2(netRevenueEur),
    rentEur: round2(rentEur),
    staffEur: round2(staffEur),
    logisticsEur: round2(logisticsEur),
    overheadEur: round2(overheadEur),
    totalCostsEur: round2(totalCostsEur),
    netProfitEur: round2(netProfitEur),
    totalPortions,
    avgSpoilageRate: round2(avgSpoilageRate),
    rndGain,
    infGain,
    activeRegions,
    totalFacilities,
    ingredientsEur: round2(ingredientsEur),
    tributeEur: round2(tributeEur),
    cannibalizationPct: globalCannibalizationPct,
    profitMarginPct,
    avgHubUtilizationPct,
    undersuppliedCount,
    dirtyIncomeEur: round2(state.domainSystems?.mafia?.dailyDirtyIncomeEur ?? 0),
    launderedEur: round2(state.domainSystems?.mafia?.dailyLaunderedEur ?? 0),
    seasonLabel: `${season.monthName} · ${season.seasonLabel}`,
    monthIndex: season.monthIndex,
  };

  return {
    regions: nextRegions,
    placedFacilities: updatedFacilities,
    finance,
    globalMarketShare,
  };
}

export function recomputeRegionConnections(
  regions: Record<string, RegionState>,
  hqRegionId: string | null,
  chooseRoute: (
    fromId: string | null,
    toId: string
  ) => { routeType: RegionState['activeRouteType']; deliveryDays: number }
): Record<string, RegionState> {
  const next: Record<string, RegionState> = {};
  for (const r of REGIONS) {
    const rs = regions[r.id];
    if (!rs) continue;
    const { totalCount } = getRegionFacilityStats(rs);
    if (totalCount > 0 && r.id !== hqRegionId) {
      const route = chooseRoute(rs.connectedFromId ?? hqRegionId, r.id);
      next[r.id] = {
        ...rs,
        activeRouteType: route.routeType,
        effectiveDeliveryDays: route.deliveryDays,
      };
    } else if (r.id === hqRegionId) {
      next[r.id] = {
        ...rs,
        connectedFromId: null,
        activeRouteType: 'land',
        effectiveDeliveryDays: 0.5,
      };
    } else {
      next[r.id] = { ...rs };
    }
  }
  return next;
}

export function getRegionDataOrNull(regionId: string): RegionData | null {
  return REGION_MAP[regionId] ?? null;
}
