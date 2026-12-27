import {
  FACILITY_TIER_MAP,
  REGION_MAP,
  REGIONS,
  TOTAL_POPULATION_M,
} from '../data';
import { getClimatePenalty } from './physics';
import {
  DIFFICULTY_CONFIG,
  type AggregatedModifiers,
  type DailyFinanceReport,
  type DifficultyId,
  type GameState,
  type RegionData,
  type RegionState,
  type SoupPhysics,
} from '../types/game';

const BASE_PRICE_BY_WEALTH: Record<RegionData['wealth'], number> = {
  low: 1.55,
  medium: 2.05,
  high: 2.65,
};

const BYPASS_TAGS = [
  'grenz_umgehung',
  'militaer_freigabe',
  'orbital_logistik',
  'untergrund_netz',
  'schwarm_logistik',
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function hasBlockadeBypass(activeTags: Record<string, number>): boolean {
  return BYPASS_TAGS.some((tag) => (activeTags[tag] ?? 0) > 0);
}

export function computeOpCostFactor(opCostMult: number): number {
  if (opCostMult <= 0) {
    // Hyperbolic reduction so stacking negative opCostMult stays rewarding without collapsing to 0
    return Math.max(0.2, 1 / (1 + Math.abs(opCostMult) / 100));
  }
  return 1 + opCostMult / 100;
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

export interface RegionEconomyCalc {
  dailyPortions: number;
  grossRevenueEur: number;
  spoilageRate: number;
  spoilageLossEur: number;
  netRevenueEur: number;
  rentEur: number;
  staffEur: number;
  logisticsEur: number;
  totalCostsEur: number;
  dailyProfitEur: number;
  climatePenalty: number;
  climateLabel: string;
  effectiveResistance: number;
  shareGainPerDay: number;
  effectiveDeliveryDays: number;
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
  } = params;

  const diff = DIFFICULTY_CONFIG[difficulty];
  const climate = getClimatePenalty(region.climate, physics, mods.activeTags);
  const bypass = hasBlockadeBypass(mods.activeTags);

  const effectiveDeliveryDays = isBlocked && !bypass ? deliveryDays + 4 : deliveryDays;

  if (totalCount <= 0 || totalCapacity <= 0) {
    const effectiveResistance = clamp(
      region.fastFoodResistance * diff.resistanceMult -
        mods.fastFoodBreak * 1.15 -
        physics.addiction * 0.35 -
        physics.nutrition * 0.18,
      0,
      95
    );
    return {
      dailyPortions: 0,
      grossRevenueEur: 0,
      spoilageRate: 0,
      spoilageLossEur: 0,
      netRevenueEur: 0,
      rentEur: 0,
      staffEur: 0,
      logisticsEur: 0,
      totalCostsEur: 0,
      dailyProfitEur: 0,
      climatePenalty: climate.penalty,
      climateLabel: climate.label,
      effectiveResistance,
      shareGainPerDay: 0,
      effectiveDeliveryDays,
    };
  }

  // Price per portion
  const basePrice = BASE_PRICE_BY_WEALTH[region.wealth];
  const revenueFactor = Math.max(0.5, 1 + mods.revenueMult / 100);
  const prestigeBonus = 1 + Math.min(mods.prestige, 400) * 0.0018;
  const addictionPriceBonus = 1 + physics.addiction * 0.003;
  const pricePerPortion =
    basePrice * revenueFactor * prestigeBonus * addictionPriceBonus * diff.revenueMult;

  // Resistance & demand
  const effectiveResistance = clamp(
    region.fastFoodResistance * diff.resistanceMult -
      mods.fastFoodBreak * 1.15 -
      physics.addiction * 0.35 -
      physics.nutrition * 0.18,
    0,
    95
  );
  const resistanceFactor = Math.max(0.18, 1 - effectiveResistance / 120);
  const demandBoost =
    1 +
    Math.min(mods.demand, 600) * 0.0045 +
    physics.addiction * 0.006 +
    physics.nutrition * 0.003;
  const climateFactor = Math.max(0.25, 1 - climate.penalty);
  const blockadeFactor = isBlocked ? (bypass ? 0.85 : 0.15) : 1.0;

  const utilization = clamp(0.58 * demandBoost * resistanceFactor * climateFactor, 0.12, 1.35);
  const dailyPortions = Math.max(1, Math.round(totalCapacity * utilization * blockadeFactor));

  // Spoilage calculation
  let rawSpoilage = 0;
  if (effectiveDeliveryDays <= physics.shelfLifeDays) {
    rawSpoilage = clamp(0.015 + Math.max(0, effectiveDeliveryDays - 0.5) * 0.015, 0.01, 0.08);
  } else {
    const excess = effectiveDeliveryDays - physics.shelfLifeDays;
    rawSpoilage = Math.min(0.85, 0.06 + (excess / Math.max(1, physics.shelfLifeDays)) * 0.45);
  }
  const spoilageReductionFactor = Math.max(0.05, 1 - Math.max(0, mods.spoilageReduction) / 100);
  const spoilageRate = clamp(
    rawSpoilage * climate.spoilageMult * spoilageReductionFactor,
    0.005,
    0.92
  );

  const grossRevenueEur = dailyPortions * pricePerPortion;
  const spoilageLossEur = grossRevenueEur * spoilageRate;
  const netRevenueEur = grossRevenueEur - spoilageLossEur;

  // Operating costs
  const opCostFactor = computeOpCostFactor(mods.opCostMult);
  const rentScale = 0.34 + 0.05 * Math.min(Math.max(0, totalCount - 1), 12);
  const rentEur = region.baseRentEur * rentScale * opCostFactor * diff.costMult;
  const staffEur = totalUpkeep * 0.75 * opCostFactor * diff.costMult;
  const logisticsEur =
    (totalUpkeep * 0.25 + effectiveDeliveryDays * totalCount * 3.5) * opCostFactor * diff.costMult;
  const totalCostsEur = rentEur + staffEur + logisticsEur;
  const dailyProfitEur = netRevenueEur - totalCostsEur;

  // Market share growth per day
  const popScale = Math.max(0.55, Math.sqrt(region.populationM / 60));
  const capacityFactor = Math.max(0.5, Math.log10(totalCapacity + 10) - 0.85);
  const techShareBoost =
    1 +
    Math.min(mods.demand, 800) * 0.0028 +
    Math.min(mods.expansionSpeed, 600) * 0.003 +
    Math.min(mods.fastFoodBreak, 500) * 0.003 +
    physics.addiction * 0.008 +
    physics.nutrition * 0.004;
  const tailMult = marketShare >= 90 ? 0.85 : 1.0;
  const shareBlockFactor = isBlocked ? (bypass ? 0.65 : 0) : 1.0;

  const shareGainPerDay =
    marketShare >= 100
      ? 0
      : ((0.38 * capacityFactor * techShareBoost * resistanceFactor * climateFactor * tailMult) /
          Math.pow(popScale, 0.55)) *
        shareBlockFactor;

  return {
    dailyPortions,
    grossRevenueEur,
    spoilageRate,
    spoilageLossEur,
    netRevenueEur,
    rentEur,
    staffEur,
    logisticsEur,
    totalCostsEur,
    dailyProfitEur,
    climatePenalty: climate.penalty,
    climateLabel: climate.label,
    effectiveResistance,
    shareGainPerDay,
    effectiveDeliveryDays,
  };
}

export function computeRegionAndGlobalEconomy(
  state: GameState,
  advanceShare = true
): {
  regions: Record<string, RegionState>;
  finance: DailyFinanceReport;
  globalMarketShare: number;
} {
  const nextRegions: Record<string, RegionState> = {};

  let grossRevenueEur = 0;
  let spoilageLossEur = 0;
  let netRevenueEur = 0;
  let rentEur = 0;
  let staffEur = 0;
  let logisticsEur = 0;
  let totalPortions = 0;
  let activeRegions = 0;
  let totalFacilities = 0;
  let spoilageWeightSum = 0;
  let weightedShareSum = 0;

  const activeClimates = new Set<RegionData['climate']>();

  for (const region of REGIONS) {
    const prev = state.regions[region.id];
    const { totalCount, totalCapacity, totalUpkeep } = getRegionFacilityStats(prev);
    const deliveryDays =
      prev.connectedFromId === null && region.id === state.hqRegionId
        ? 0.5
        : prev.effectiveDeliveryDays || 0.5;

    const calc = computeRegionMetrics({
      region,
      totalCount,
      totalCapacity,
      totalUpkeep,
      deliveryDays,
      isBlocked: prev.isBlocked,
      marketShare: prev.marketShare,
      physics: state.physics,
      mods: state.mods,
      difficulty: state.difficulty,
    });

    const prevShare = prev.marketShare;
    const nextShare = advanceShare
      ? clamp(prevShare + calc.shareGainPerDay, 0, 100)
      : prevShare;

    const crossed50 = prevShare < 50 && nextShare >= 50;
    const crossed100 = prevShare < 100 && nextShare >= 100;
    const milestoneClaimable = prev.milestoneClaimable || crossed50 || crossed100;

    let warningLevel: RegionState['warningLevel'] = 'none';
    if (totalCount > 0) {
      activeRegions += 1;
      totalFacilities += totalCount;
      activeClimates.add(region.climate);

      grossRevenueEur += calc.grossRevenueEur;
      spoilageLossEur += calc.spoilageLossEur;
      netRevenueEur += calc.netRevenueEur;
      rentEur += calc.rentEur;
      staffEur += calc.staffEur;
      logisticsEur += calc.logisticsEur;
      totalPortions += calc.dailyPortions;
      spoilageWeightSum += calc.spoilageRate * calc.dailyPortions;

      if (prev.isBlocked || calc.spoilageRate >= 0.45 || calc.dailyProfitEur < -25) {
        warningLevel = 'crisis';
      } else if (calc.climatePenalty >= 0.4 || calc.spoilageRate >= 0.2 || calc.dailyProfitEur < 0) {
        warningLevel = 'warn';
      }
    }

    weightedShareSum += nextShare * region.populationM;

    nextRegions[region.id] = {
      ...prev,
      marketShare: nextShare,
      spoilageRate: calc.spoilageRate,
      effectiveDeliveryDays: calc.effectiveDeliveryDays,
      climatePenalty: calc.climatePenalty,
      dailyRevenueEur: Math.round(calc.netRevenueEur * 100) / 100,
      dailyUpkeepEur: Math.round(calc.totalCostsEur * 100) / 100,
      dailyProfitEur: Math.round(calc.dailyProfitEur * 100) / 100,
      dailyPortions: calc.dailyPortions,
      warningLevel,
      milestoneClaimable,
    };
  }

  const totalCostsEur = rentEur + staffEur + logisticsEur;
  const netProfitEur = netRevenueEur - totalCostsEur;
  const avgSpoilageRate = totalPortions > 0 ? spoilageWeightSum / totalPortions : 0;
  const globalMarketShare =
    TOTAL_POPULATION_M > 0 ? clamp(weightedShareSum / TOTAL_POPULATION_M, 0, 100) : 0;

  const rndGain =
    activeRegions > 0
      ? Math.round(
          (0.9 +
            activeRegions * 0.45 +
            activeClimates.size * 0.65 +
            totalPortions / 1800 +
            state.mods.rndRate * 0.35) *
            100
        ) / 100
      : 0;

  const infGain =
    activeRegions > 0
      ? Math.round(
          (0.7 +
            activeRegions * 0.3 +
            globalMarketShare * 0.22 +
            state.mods.prestige * 0.05 +
            state.physics.addiction * 0.04 +
            state.mods.infRate * 0.35) *
            100
        ) / 100
      : 0;

  const finance: DailyFinanceReport = {
    grossRevenueEur: Math.round(grossRevenueEur * 100) / 100,
    spoilageLossEur: Math.round(spoilageLossEur * 100) / 100,
    netRevenueEur: Math.round(netRevenueEur * 100) / 100,
    rentEur: Math.round(rentEur * 100) / 100,
    staffEur: Math.round(staffEur * 100) / 100,
    logisticsEur: Math.round(logisticsEur * 100) / 100,
    totalCostsEur: Math.round(totalCostsEur * 100) / 100,
    netProfitEur: Math.round(netProfitEur * 100) / 100,
    totalPortions,
    avgSpoilageRate,
    rndGain,
    infGain,
    activeRegions,
    totalFacilities,
  };

  return {
    regions: nextRegions,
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
