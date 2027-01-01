import {
  NODE_MAP,
  PRIMITIVE_RULES,
  REGION_MAP,
  RESOURCE_POOL_DEFS,
} from '../data';
import {
  getCellIndex,
  getCellSeasonalTempC,
  getWorldGrid,
} from './worldGrid';
import type {
  AuditFinding,
  AuditOrigin,
  FacilityModuleId,
  FrictionMetricSource,
  GameState,
  IndexedSkillNode,
  OperationalEquilibriumState,
  ResolvedPrimitiveBinding,
  ResourcePoolRuntime,
} from '../types/game';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function createInitialEquilibriumState(): OperationalEquilibriumState {
  return {
    trustFactor: 1.0,
    targetTrustFactor: 1.0,
    lastTrustDelta: 0,
    competitionFrictionPct: 0,
    opCostSurchargePct: 0,
    liquidityStress: {
      active: false,
      runwayDays: 999,
      dailyOverdraftEur: 0,
      lossStreakDays: 0,
    },
    oversight: {
      maxSiteExposure: 0,
      avgSiteExposure: 0,
      exposedFacilityCount: 0,
      citedFacilityCount: 0,
      maxCitationDays: 0,
      dailyFinesEur: 0,
      globalSiteExposureAdd: 0,
      hotspotRegions: [],
      regionStreakDays: {},
      enforcementTriggerReason: null,
    },
  };
}

/**
 * Asymmetric Exponential Moving Average:
 * - Deterioration (`isWorse === true`) takes effect 100% immediately in the same tick.
 * - Recovery (`isWorse === false`) lags smoothly via `alphaRecovery` over ~3–5 ticks
 *   to prevent flickering exploits without introducing 0–100% Game-Over buckets.
 */
export function applyAsymmetricEma(
  prev: number,
  target: number,
  alphaRecovery: number,
  isWorse: boolean,
  snapEpsilon = 0.004
): number {
  if (isWorse) {
    return target;
  }
  const next = prev + (target - prev) * clamp(alphaRecovery, 0.05, 1);
  if (Math.abs(target - next) <= snapEpsilon) {
    return target;
  }
  return next;
}

export function createInitialResourcePools(): Record<string, ResourcePoolRuntime> {
  const pools: Record<string, ResourcePoolRuntime> = {};
  for (const def of RESOURCE_POOL_DEFS) {
    pools[def.poolId] = {
      poolId: def.poolId,
      amount: 0,
      dailyProduced: 0,
      dailyConvertedOrConsumed: 0,
      dailyCapacity: 0,
      peakAmount: 0,
      bottleneckRatio: 0,
    };
  }
  return pools;
}

/**
 * Resolves all active BehaviorPrimitiveBindings from owned nodes and active tags,
 * attaching O(1) PrimitiveProvenance (including sourceNodeId) directly to each binding.
 */
export function resolveActivePrimitiveBindings(
  state: Pick<GameState, 'unlockedNodes' | 'mods'>
): ResolvedPrimitiveBinding[] {
  const ownedSet = new Set(state.unlockedNodes);
  const activeTags = state.mods?.activeTags ?? {};

  // Build O(1) first-owned-node index per tag for causal provenance
  const firstNodeByTag: Record<string, string> = {};
  for (const nid of state.unlockedNodes) {
    const node = NODE_MAP[nid];
    if (!node?.tags) continue;
    for (const tag of node.tags) {
      if (!firstNodeByTag[tag]) {
        firstNodeByTag[tag] = nid;
      }
    }
  }

  const resolved: ResolvedPrimitiveBinding[] = [];

  for (const entry of PRIMITIVE_RULES.bindings) {
    let isActive = false;
    let sourceNodeId: string | undefined;
    let sourceTagId: string | undefined;

    if (entry.triggerNodeId) {
      if (ownedSet.has(entry.triggerNodeId)) {
        isActive = true;
        sourceNodeId = entry.triggerNodeId;
      }
    } else if (entry.triggerTag) {
      if ((activeTags[entry.triggerTag] ?? 0) > 0) {
        isActive = true;
        sourceTagId = entry.triggerTag;
        sourceNodeId = firstNodeByTag[entry.triggerTag];
      }
    } else {
      // Unconditional world-layer or operational state rule
      isActive = true;
    }

    if (!isActive) continue;

    resolved.push({
      ...entry.binding,
      bindingId: entry.bindingId,
      sourceNodeId,
      sourceTagId,
      auditTemplateId: entry.auditTemplateId,
    });
  }

  // Also support inline primitiveBindings declared directly on SkillNodeData
  for (const nid of state.unlockedNodes) {
    const node = NODE_MAP[nid];
    if (!node?.primitiveBindings?.length) continue;
    for (let i = 0; i < node.primitiveBindings.length; i++) {
      resolved.push({
        ...node.primitiveBindings[i],
        bindingId: `${nid}_inline_${i}`,
        sourceNodeId: nid,
      });
    }
  }

  return resolved;
}

/**
 * Evaluates `allowPoolForCost` bindings generically without any hardcoded domain checks.
 */
export function getPoolCostAllowanceForNode(
  state: GameState,
  node: Pick<IndexedSkillNode, 'id' | 'tags'>,
  effectiveEurCost: number
): {
  poolId: string | null;
  maxPoolSpendEur: number;
  availablePoolAmount: number;
  usablePoolEur: number;
} {
  if (effectiveEurCost <= 0 || !node.tags || node.tags.length === 0) {
    return { poolId: null, maxPoolSpendEur: 0, availablePoolAmount: 0, usablePoolEur: 0 };
  }

  const nodeTags = new Set(node.tags);
  const bindings = resolveActivePrimitiveBindings(state);
  let bestPoolId: string | null = null;
  let bestShare = 0;

  for (const b of bindings) {
    if (b.primitive !== 'allowPoolForCost') continue;
    if (!nodeTags.has(b.eligibleUpgradeTag)) continue;
    if (b.maxShareOfEurCost > bestShare) {
      bestShare = clamp(b.maxShareOfEurCost, 0, 1);
      bestPoolId = b.poolId;
    }
  }

  if (!bestPoolId || bestShare <= 0) {
    return { poolId: null, maxPoolSpendEur: 0, availablePoolAmount: 0, usablePoolEur: 0 };
  }

  const poolAmount = Math.max(
    0,
    state.resourcePools?.[bestPoolId]?.amount ??
      (bestPoolId === 'shadow_cash' ? state.domainSystems?.mafia?.dirtyEur ?? 0 : 0)
  );
  const maxPoolSpendEur = round2(effectiveEurCost * bestShare);
  const usablePoolEur = round2(Math.min(poolAmount, maxPoolSpendEur));

  return {
    poolId: bestPoolId,
    maxPoolSpendEur,
    availablePoolAmount: round2(poolAmount),
    usablePoolEur,
  };
}

export interface FrictionChannelTotals {
  trustPenalty: number;
  competitionOffset: number;
  opCostSurcharge: number;
  siteExposureAdd: number;
}

export interface PrimitiveTickEvaluation {
  resourcePools: Record<string, ResourcePoolRuntime>;
  convertedCashEur: number;
  quotaBonusEur: number;
  quotaFineEur: number;
  revenueDrainEur: number;
  revenueDrainRegions: string[];
  revenueDrainFacilityCount: number;
  logisticsThroughputFactor: number;
  spoilageFactor: number;
  localDemandFactor: number;
  climateSlowdownTriggered: boolean;
  avgFacilityTempC: number;
  frictionChannels: FrictionChannelTotals;
  quotaSummary: {
    active: boolean;
    dailyQuota: number;
    dailyDelivered: number;
    missedToday: boolean;
    sourceNodeId?: string;
    auditTemplateId?: string;
  };
  slotSummaries: Record<
    string,
    { used: number; max: number; providers: number; sourceNodeId?: string; auditTemplateId?: string }
  >;
  primitiveFindings: AuditFinding[];
}

function readGridLayerValue(
  grid: ReturnType<typeof getWorldGrid>,
  layer: 'underworld' | 'authority' | 'wealth' | 'population' | 'ore' | 'guru',
  idx: number
): number {
  switch (layer) {
    case 'underworld':
      return grid.underworld[idx] ?? 0;
    case 'authority':
      return grid.authorityControl[idx] ?? 0;
    case 'wealth':
      return clamp(((grid.wealthPrice[idx] ?? 1) / 1.85) * 100, 0, 100);
    case 'population':
      return clamp((grid.population[idx] ?? 0) * 100, 0, 100);
    case 'ore':
      return grid.ore[idx] ?? 0;
    case 'guru':
      return grid.burnout[idx] ?? 0;
  }
}

function readFrictionMetric(
  state: GameState,
  source: FrictionMetricSource,
  highResRegionsAbove30: number,
  requiredTag?: string
): number {
  switch (source) {
    case 'avgSpoilageRate':
      return state.finance?.avgSpoilageRate ?? 0;
    case 'naturalness':
      return state.physics?.naturalness ?? 100;
    case 'addiction':
      return state.physics?.addiction ?? 0;
    case 'globalMarketShare':
      return state.globalMarketShare ?? 0;
    case 'fastFoodBreak':
      return state.mods?.fastFoodBreak ?? 0;
    case 'maxLocalSighting':
      return state.domainSystems?.biology?.maxLocalSighting ?? 0;
    case 'dropoutPressure':
      return state.domainSystems?.guru?.dropoutPressure ?? 0;
    case 'highResRegionsAbove30':
      return highResRegionsAbove30;
    case 'requiredTagOnly':
      if (!requiredTag) return 1;
      return (state.mods?.activeTags?.[requiredTag] ?? 0) > 0 ? 1 : 0;
  }
}

function getDepartmentForFrictionChannel(
  channel: 'trustPenalty' | 'competitionOffset' | 'opCostSurcharge' | 'siteExposureAdd',
  templateId?: string
): AuditFinding['department'] {
  if (templateId === 'tpl_friction_chemie' || templateId === 'tpl_friction_naturalness') {
    return 'kueche';
  }
  if (channel === 'trustPenalty') return 'kueche';
  if (channel === 'competitionOffset' || channel === 'opCostSurcharge') return 'buchhaltung';
  return 'rechtsabteilung';
}

export function evaluateBehaviorPrimitivesTick(state: GameState): PrimitiveTickEvaluation {
  const grid = getWorldGrid();
  const activeTags = state.mods?.activeTags ?? {};
  const bindings = resolveActivePrimitiveBindings(state);

  const prevPools = state.resourcePools ?? createInitialResourcePools();
  const nextPools: Record<string, ResourcePoolRuntime> = {};
  for (const def of RESOURCE_POOL_DEFS) {
    const prev = prevPools[def.poolId];
    nextPools[def.poolId] = {
      poolId: def.poolId,
      amount: prev?.amount ?? 0,
      dailyProduced: 0,
      dailyConvertedOrConsumed: 0,
      dailyCapacity: 0,
      peakAmount: prev?.peakAmount ?? 0,
      bottleneckRatio: 0,
    };
  }

  // Pre-count facility roles, specializations, and modules in O(F)
  const roleCounts: Record<string, number> = {};
  const specCounts: Record<string, number> = {};
  const moduleCounts: Record<string, number> = {};
  let tempSum = 0;
  let tempCount = 0;

  for (const fac of state.placedFacilities) {
    roleCounts[fac.role] = (roleCounts[fac.role] ?? 0) + 1;
    if (fac.specialization && fac.specialization !== 'none') {
      specCounts[fac.specialization] = (specCounts[fac.specialization] ?? 0) + 1;
    }
    if (fac.installedModules) {
      for (const mod of fac.installedModules) {
        moduleCounts[mod] = (moduleCounts[mod] ?? 0) + 1;
      }
    }
    if (fac.role !== 'satellite') {
      tempSum += getCellSeasonalTempC(getCellIndex(fac.gx, fac.gy), state.day);
      tempCount += 1;
    }
  }
  const avgFacilityTempC = tempCount > 0 ? round2(tempSum / tempCount) : 15;

  let highResRegionsAbove30 = 0;
  for (const rs of Object.values(state.regions ?? {})) {
    const def = REGION_MAP[rs.id];
    if (def && def.fastFoodResistance >= 40 && rs.marketShare >= 30) {
      highResRegionsAbove30 += 1;
    }
  }

  const poolProvenance: Record<string, { sourceNodeId?: string; auditTemplateId?: string }> = {};
  const primitiveFindings: AuditFinding[] = [];
  const frictionChannels: FrictionChannelTotals = {
    trustPenalty: 0,
    competitionOffset: 0,
    opCostSurcharge: 0,
    siteExposureAdd: 0,
  };

  let convertedCashEur = 0;
  let quotaBonusEur = 0;
  let quotaFineEur = 0;
  let revenueDrainEur = 0;
  const revenueDrainRegionSet = new Set<string>();
  let revenueDrainFacilityCount = 0;
  let drainAuditTemplateId: string | undefined;

  let logisticsThroughputFactor = 1.0;
  let spoilageFactor = 1.0;
  let localDemandFactor = 1.0;
  let climateSlowdownTriggered = false;

  const slotSummaries: PrimitiveTickEvaluation['slotSummaries'] = {};
  let quotaSummary: PrimitiveTickEvaluation['quotaSummary'] = {
    active: false,
    dailyQuota: 0,
    dailyDelivered: 0,
    missedToday: false,
  };

  // Pass 1: Inflows (`producePool` + `scaleByGridLayer`)
  for (const b of bindings) {
    if (b.primitive === 'producePool') {
      const pool = nextPools[b.poolId];
      if (!pool) continue;
      let units = 0;
      if (b.sourceKind === 'tagCount') {
        units = activeTags[b.sourceKey] ?? 0;
      } else if (b.sourceKind === 'facilityRole') {
        units = roleCounts[b.sourceKey] ?? 0;
      } else if (b.sourceKind === 'facilityModule') {
        units = moduleCounts[b.sourceKey as FacilityModuleId] ?? 0;
      }
      if (units <= 0) continue;
      let inflow = units * b.ratePerUnit;
      if (b.maxDailyInflow !== undefined) {
        inflow = Math.min(inflow, b.maxDailyInflow);
      }
      pool.dailyProduced = round2(pool.dailyProduced + inflow);
      if (!poolProvenance[b.poolId]?.sourceNodeId && b.sourceNodeId) {
        poolProvenance[b.poolId] = {
          sourceNodeId: b.sourceNodeId,
          auditTemplateId: b.auditTemplateId,
        };
      }
    } else if (b.primitive === 'scaleByGridLayer') {
      if (b.mitigatedByTag && (activeTags[b.mitigatedByTag] ?? 0) > 0) {
        continue;
      }
      let totalGridEffect = 0;
      for (const fac of state.placedFacilities) {
        if (fac.role === 'satellite') continue;
        const idx = getCellIndex(fac.gx, fac.gy);
        const val = readGridLayerValue(grid, b.gridLayer, idx);
        if (val < b.minCellValue) continue;
        const norm = clamp((val - b.minCellValue) / Math.max(1, 100 - b.minCellValue), 0, 1);

        if (b.targetEffect === 'poolInflow' && b.poolId) {
          totalGridEffect += (0.35 + 0.65 * norm) * b.factorAtMax;
        } else if (b.targetEffect === 'revenueDrain') {
          const approxRev = Math.max(
            0,
            fac.dailyProfitEur > 0 ? fac.dailyProfitEur * 1.6 : fac.dailyPortions * 1.8
          );
          const drain = approxRev * (0.55 + 0.45 * norm) * b.factorAtMax;
          if (drain > 0.5) {
            revenueDrainEur += drain;
            revenueDrainFacilityCount += 1;
            revenueDrainRegionSet.add(fac.regionId);
            drainAuditTemplateId = b.auditTemplateId;
          }
        } else if (b.targetEffect === 'localDemand') {
          totalGridEffect += norm * b.factorAtMax;
        }
      }

      if (b.targetEffect === 'poolInflow' && b.poolId && totalGridEffect > 0) {
        const pool = nextPools[b.poolId];
        if (pool) {
          pool.dailyProduced = round2(pool.dailyProduced + Math.min(1800, totalGridEffect));
          if (!poolProvenance[b.poolId]?.sourceNodeId && b.sourceNodeId) {
            poolProvenance[b.poolId] = {
              sourceNodeId: b.sourceNodeId,
              auditTemplateId: b.auditTemplateId,
            };
          }
        }
      } else if (b.targetEffect === 'localDemand' && state.placedFacilities.length > 0) {
        localDemandFactor = round2(
          clamp(localDemandFactor + totalGridEffect / state.placedFacilities.length, 0.5, 1.5)
        );
      }
    }
  }

  // Apply daily production to pools
  for (const pool of Object.values(nextPools)) {
    pool.amount = round2(Math.max(0, pool.amount + pool.dailyProduced));
  }

  // Pass 2: Conversions (`convertPoolToCash`) & Slot Budgets (`consumeCapacitySlot`)
  const conversionCapByPool: Record<
    string,
    { cap: number; mult: number; sourceNodeId?: string; auditTemplateId?: string }
  > = {};
  for (const b of bindings) {
    if (b.primitive === 'convertPoolToCash') {
      let units = 0;
      if (b.capacitySourceKind === 'tagCount') {
        units = activeTags[b.capacitySourceKey] ?? 0;
      } else if (b.capacitySourceKind === 'facilityRole') {
        units = roleCounts[b.capacitySourceKey] ?? 0;
      } else if (b.capacitySourceKind === 'facilitySpec') {
        units = specCounts[b.capacitySourceKey] ?? 0;
      } else if (b.capacitySourceKind === 'facilityModule') {
        units = moduleCounts[b.capacitySourceKey] ?? 0;
      }
      if (units <= 0) continue;
      const entry = conversionCapByPool[b.fromPoolId] ?? {
        cap: 0,
        mult: b.cashMultiplier,
        sourceNodeId: b.sourceNodeId,
        auditTemplateId: b.auditTemplateId,
      };
      entry.cap += units * b.capacityPerUnit;
      entry.mult = Math.max(entry.mult, b.cashMultiplier);
      if (!entry.sourceNodeId && b.sourceNodeId) entry.sourceNodeId = b.sourceNodeId;
      if (!entry.auditTemplateId && b.auditTemplateId) entry.auditTemplateId = b.auditTemplateId;
      conversionCapByPool[b.fromPoolId] = entry;
    } else if (b.primitive === 'consumeCapacitySlot') {
      const providers = roleCounts[b.providedByRole] ?? 0;
      const used = roleCounts[b.consumedByRole] ?? 0;
      const max = b.baseSlots + providers * b.slotsPerProvider;
      slotSummaries[b.slotPoolId] = {
        used,
        max,
        providers,
        sourceNodeId: b.sourceNodeId,
        auditTemplateId: b.auditTemplateId,
      };
      const slotPool = nextPools[b.slotPoolId];
      if (slotPool) {
        slotPool.amount = used;
        slotPool.dailyCapacity = max;
        slotPool.peakAmount = Math.max(slotPool.peakAmount, used);
        slotPool.bottleneckRatio = max > 0 ? round2(used / max) : 0;
      }
      if (used >= max && max > 0 && b.auditTemplateId) {
        primitiveFindings.push({
          id: `af_slot_${b.slotPoolId}`,
          templateId: b.auditTemplateId,
          department: 'logistik',
          origin: 'operational_network',
          severity: used > max ? 'kritisch' : 'warnung',
          sourceNodeId: b.sourceNodeId,
          impactScore: 48 + (used - max) * 15,
          metrics: {
            usedSlots: used,
            maxSlots: max,
          },
        });
      }
    }
  }

  for (const [poolId, conv] of Object.entries(conversionCapByPool)) {
    const pool = nextPools[poolId];
    if (!pool) continue;
    pool.dailyCapacity = round2(conv.cap);
    const available = pool.amount;
    const convertedUnits = round2(Math.min(available, conv.cap));
    pool.dailyConvertedOrConsumed = convertedUnits;
    pool.amount = round2(Math.max(0, available - convertedUnits));
    pool.peakAmount = round2(Math.max(pool.peakAmount, pool.amount));
    pool.bottleneckRatio = conv.cap > 0 ? round2(available / conv.cap) : available > 0 ? 9.99 : 0;
    convertedCashEur = round2(convertedCashEur + convertedUnits * conv.mult);

    const prov = poolProvenance[poolId];
    const tplId = conv.auditTemplateId ?? prov?.auditTemplateId;
    if (pool.amount > Math.max(900, conv.cap * 1.4) && tplId) {
      primitiveFindings.push({
        id: `af_backlog_${poolId}`,
        templateId: tplId,
        department: 'buchhaltung',
        origin: 'internal_node',
        severity: pool.amount > Math.max(2400, conv.cap * 3) ? 'kritisch' : 'warnung',
        sourceNodeId: conv.sourceNodeId ?? prov?.sourceNodeId,
        impactScore: clamp(35 + pool.bottleneckRatio * 12, 35, 92),
        metrics: {
          poolAmount: Math.round(pool.amount),
          dailyCap: Math.round(conv.cap),
        },
      });
    }
  }

  // Update peakAmount for pools without conversion bindings
  for (const pool of Object.values(nextPools)) {
    pool.peakAmount = round2(Math.max(pool.peakAmount, pool.amount));
  }

  // Pass 3: Climate Thresholds, Pool Overflow Rules, Flat State Friction Rules & Quota Contracts
  for (const b of bindings) {
    if (b.primitive === 'climateThresholdRule') {
      if ((activeTags[b.requiredTag] ?? 0) <= 0 || tempCount === 0) continue;
      // Warmth / tunnel tags protect against cold threshold rules naturally
      const hasThermalShield =
        b.tempComparison === 'below' &&
        ((activeTags['untergrund_netz'] ?? 0) > 0 ||
          state.unlockedNodes.includes('inf_bio_maulwurf') ||
          state.unlockedNodes.includes('rez_ind_selbstwaermer'));
      if (hasThermalShield) continue;

      const triggered =
        b.tempComparison === 'below'
          ? avgFacilityTempC < b.thresholdC
          : avgFacilityTempC > b.thresholdC;
      if (!triggered) continue;

      if (b.targetMetric === 'logisticsThroughput') {
        logisticsThroughputFactor = Math.min(logisticsThroughputFactor, b.penaltyOrBonusFactor);
        climateSlowdownTriggered = true;
      } else if (b.targetMetric === 'spoilageRate') {
        spoilageFactor = round2(spoilageFactor * b.penaltyOrBonusFactor);
      } else if (b.targetMetric === 'localDemand') {
        localDemandFactor = round2(localDemandFactor * b.penaltyOrBonusFactor);
      }

      if (b.auditTemplateId) {
        primitiveFindings.push({
          id: `af_climate_${b.bindingId}`,
          templateId: b.auditTemplateId,
          department: 'logistik',
          origin: 'external_environment',
          severity: b.penaltyOrBonusFactor <= 0.35 ? 'kritisch' : 'warnung',
          sourceNodeId: b.sourceNodeId,
          impactScore: 68,
          metrics: {
            throughputPct: Math.round(b.penaltyOrBonusFactor * 100),
            avgTempC: Math.round(avgFacilityTempC * 10) / 10,
          },
        });
      }
    } else if (b.primitive === 'poolOverflowRule') {
      const pool = nextPools[b.poolId];
      if (!pool || pool.amount <= b.freeAllowance) continue;
      const ratio = clamp(
        (pool.amount - b.freeAllowance) / Math.max(1, b.fullScaleExcess),
        0,
        1
      );
      const effect = round2(ratio * b.maxEffect);
      if (effect <= 0) continue;

      frictionChannels[b.targetChannel] = round2(frictionChannels[b.targetChannel] + effect);

      if (b.auditTemplateId && !primitiveFindings.some((f) => f.templateId === b.auditTemplateId)) {
        primitiveFindings.push({
          id: `af_overflow_${b.poolId}`,
          templateId: b.auditTemplateId,
          department: 'rechtsabteilung',
          origin: b.origin,
          severity: ratio >= 0.65 ? 'kritisch' : 'warnung',
          sourceNodeId: b.sourceNodeId ?? poolProvenance[b.poolId]?.sourceNodeId,
          impactScore: clamp(44 + ratio * 38, 44, 88),
          metrics: {
            poolAmount: Math.round(pool.amount),
            dailyCap: Math.round(pool.dailyCapacity),
            exposureAdd: Math.round(effect * 10) / 10,
          },
        });
      }
    } else if (b.primitive === 'stateFrictionRule') {
      if (b.requiredTag && (activeTags[b.requiredTag] ?? 0) <= 0) {
        continue;
      }
      const metricVal = readFrictionMetric(
        state,
        b.metricSource,
        highResRegionsAbove30,
        b.requiredTag
      );

      let ratio = 0;
      if (b.metricSource === 'requiredTagOnly') {
        ratio = metricVal > 0 ? 1 : 0;
      } else if (b.direction === 'above') {
        if (metricVal <= b.startThreshold) continue;
        ratio = clamp(
          (metricVal - b.startThreshold) /
            Math.max(0.0001, b.fullThreshold - b.startThreshold),
          0,
          1
        );
      } else {
        if (metricVal >= b.startThreshold) continue;
        ratio = clamp(
          (b.startThreshold - metricVal) /
            Math.max(0.0001, b.startThreshold - b.fullThreshold),
          0,
          1
        );
      }

      if (ratio <= 0) continue;

      let shieldCount = 0;
      if (b.shieldTags && b.shieldTags.length > 0) {
        for (const tag of b.shieldTags) {
          if ((activeTags[tag] ?? 0) > 0) shieldCount += 1;
        }
      }
      const shieldFactor = clamp(
        shieldCount * (b.shieldReductionPerTag ?? 0.2),
        0,
        b.maxShieldReduction ?? 0.6
      );
      const effect = round2(ratio * b.maxEffect * (1 - shieldFactor));
      if (effect <= 0.001) continue;

      frictionChannels[b.targetChannel] = round2(frictionChannels[b.targetChannel] + effect);

      // Emit a causal finding when meaningful (spoilage/rats/followers have richer dedicated builders below)
      const skipDedicatedTemplate =
        b.auditTemplateId === 'tpl_spoilage_loss' ||
        b.auditTemplateId === 'tpl_rat_sighting_exposure' ||
        b.auditTemplateId === 'tpl_follower_scrutiny';

      if (b.auditTemplateId && !skipDedicatedTemplate) {
        const shouldReport =
          b.targetChannel === 'trustPenalty'
            ? effect >= 0.03
            : b.targetChannel === 'competitionOffset'
              ? effect >= 3
              : b.targetChannel === 'opCostSurcharge'
                ? effect >= 0.04
                : effect >= 4;
        if (shouldReport) {
          primitiveFindings.push({
            id: `af_friction_${b.auditTemplateId}`,
            templateId: b.auditTemplateId,
            department: getDepartmentForFrictionChannel(b.targetChannel, b.auditTemplateId),
            origin: b.origin,
            severity: ratio >= 0.7 ? 'kritisch' : ratio >= 0.35 ? 'warnung' : 'hinweis',
            sourceNodeId: b.sourceNodeId,
            impactScore: clamp(32 + ratio * 46, 32, 86),
            metrics: {
              naturalness: Math.round(state.physics?.naturalness ?? 100),
              addiction: Math.round(state.physics?.addiction ?? 0),
              trustLossPct: Math.round(effect * 100),
              exposureAdd: Math.round(effect * 10) / 10,
              sharePct: Math.round((state.globalMarketShare ?? 0) * 10) / 10,
              competitionPct: Math.round(effect * 10) / 10,
            },
          });
        }
      }
    } else if (b.primitive === 'quotaContractRule') {
      if ((activeTags[b.activationTag] ?? 0) <= 0) continue;
      const activeRegions = Math.max(1, state.finance.activeRegions || 1);
      const dailyQuota = Math.round(activeRegions * b.dailyPortionQuotaPerRegion);
      const dailyDelivered = Math.round(
        state.finance.totalPortions * 0.35 * Math.max(0.15, 1 - state.finance.avgSpoilageRate)
      );
      const missedToday = dailyDelivered < dailyQuota;
      quotaSummary = {
        active: true,
        dailyQuota,
        dailyDelivered,
        missedToday,
        sourceNodeId: b.sourceNodeId,
        auditTemplateId: b.auditTemplateId,
      };
      if (!missedToday) {
        quotaBonusEur = round2(quotaBonusEur + b.dailyBonusEur + activeRegions * 45);
      } else {
        quotaFineEur = round2(quotaFineEur + b.missedQuotaFineEur);
        frictionChannels.siteExposureAdd = round2(
          frictionChannels.siteExposureAdd + b.missedQuotaExposureAdd
        );
        if (b.auditTemplateId) {
          primitiveFindings.push({
            id: `af_quota_${b.bindingId}`,
            templateId: b.auditTemplateId,
            department: 'rechtsabteilung',
            origin: b.origin,
            severity: 'warnung',
            sourceNodeId: b.sourceNodeId,
            impactScore: 64,
            metrics: {
              deliveredAmount: dailyDelivered,
              quotaAmount: dailyQuota,
              missedDays: (state.domainSystems?.military?.missedQuotaDays ?? 0) + 1,
            },
          });
        }
      }
    }
  }

  if (revenueDrainEur >= 25 && drainAuditTemplateId) {
    primitiveFindings.push({
      id: 'af_underworld_drain',
      templateId: drainAuditTemplateId,
      department: 'buchhaltung',
      origin: 'external_environment',
      severity: revenueDrainEur >= 450 ? 'warnung' : 'hinweis',
      sourceRegionIds: Array.from(revenueDrainRegionSet).slice(0, 3),
      impactScore: clamp(30 + revenueDrainEur / 25, 30, 74),
      metrics: {
        affectedCount: revenueDrainFacilityCount,
        drainEur: Math.round(revenueDrainEur),
      },
    });
  }

  return {
    resourcePools: nextPools,
    convertedCashEur: round2(convertedCashEur),
    quotaBonusEur: round2(quotaBonusEur),
    quotaFineEur: round2(quotaFineEur),
    revenueDrainEur: round2(revenueDrainEur),
    revenueDrainRegions: Array.from(revenueDrainRegionSet),
    revenueDrainFacilityCount,
    logisticsThroughputFactor,
    spoilageFactor,
    localDemandFactor,
    climateSlowdownTriggered,
    avgFacilityTempC,
    frictionChannels,
    quotaSummary,
    slotSummaries,
    primitiveFindings,
  };
}

/**
 * Builds the complete language-free causal audit buffer (`state.auditFindings`) for the current tick.
 * Strictly emits ONLY structured IDs, explicit `AuditOrigin`, and numeric metrics — zero prose in engine core!
 */
export function buildCausalAuditFindings(
  state: GameState,
  primitiveFindings: AuditFinding[] = []
): AuditFinding[] {
  const findings: AuditFinding[] = [...primitiveFindings];
  const fin = state.finance;
  const eq = state.equilibrium;

  // 1. Spoilage diagnostics (operational_network)
  if (fin.avgSpoilageRate >= 0.06 && fin.spoilageLossEur >= 25) {
    const worstSpoilRegions = Object.values(state.regions)
      .filter((r) => r.dailyPortions > 0 && r.spoilageRate >= 0.08)
      .sort((a, b) => b.spoilageRate - a.spoilageRate)
      .slice(0, 3)
      .map((r) => r.id);

    findings.push({
      id: 'af_spoilage_loss',
      templateId: 'tpl_spoilage_loss',
      department: 'kueche',
      origin: 'operational_network',
      severity: fin.avgSpoilageRate >= 0.18 ? 'kritisch' : 'warnung',
      sourceRegionIds: worstSpoilRegions,
      impactScore: clamp(40 + fin.avgSpoilageRate * 180, 40, 94),
      metrics: {
        lossPct: Math.round(fin.avgSpoilageRate * 1000) / 10,
        lossEur: Math.round(fin.spoilageLossEur),
        shelfLifeDays: state.physics.shelfLifeDays,
      },
    });
  }

  // 2. Hub undersupply (operational_network)
  if ((fin.undersuppliedCount ?? 0) > 0) {
    const undersuppliedRegs = Array.from(
      new Set(
        state.placedFacilities
          .filter((f) => f.supplyRatio < 0.98 && f.role === 'retail')
          .map((f) => f.regionId)
      )
    ).slice(0, 3);

    findings.push({
      id: 'af_hub_undersupply',
      templateId: 'tpl_hub_undersupply',
      department: 'logistik',
      origin: 'operational_network',
      severity: fin.undersuppliedCount >= 6 ? 'kritisch' : 'warnung',
      sourceRegionIds: undersuppliedRegs,
      impactScore: clamp(46 + fin.undersuppliedCount * 4.5, 46, 93),
      metrics: {
        affectedCount: fin.undersuppliedCount,
        hubUtilPct: Math.round(fin.avgHubUtilizationPct ?? 0),
      },
    });
  }

  // 3. Seasonal climate drag (external_environment — separates weather dips from new upgrades!)
  const climateAffectedRegions = Object.values(state.regions)
    .filter((r) => r.dailyPortions > 0 && r.climatePenalty >= 0.14)
    .sort((a, b) => b.climatePenalty - a.climatePenalty);
  if (climateAffectedRegions.length > 0) {
    const avgClimPen =
      climateAffectedRegions.reduce((acc, r) => acc + r.climatePenalty, 0) /
      climateAffectedRegions.length;
    const sampleFac = state.placedFacilities.find(
      (f) => f.regionId === climateAffectedRegions[0].id && f.role !== 'satellite'
    );
    const seasonTempC = sampleFac
      ? Math.round(getCellSeasonalTempC(getCellIndex(sampleFac.gx, sampleFac.gy), state.day) * 10) / 10
      : 15;
    findings.push({
      id: 'af_seasonal_climate_drag',
      templateId: 'tpl_seasonal_climate_drag',
      department: 'kueche',
      origin: 'external_environment',
      severity: avgClimPen >= 0.28 ? 'warnung' : 'hinweis',
      sourceRegionIds: climateAffectedRegions.slice(0, 3).map((r) => r.id),
      impactScore: clamp(30 + avgClimPen * 120, 30, 74),
      metrics: {
        climatePenaltyPct: Math.round(avgClimPen * 100),
        seasonTempC,
      },
    });
  }

  // 4. Cannibalization overlap (operational_network)
  if ((fin.cannibalizationPct ?? 0) >= 10) {
    const cannibRegs = Object.values(state.regions)
      .filter((r) => r.cannibalizationPct >= 12)
      .sort((a, b) => b.cannibalizationPct - a.cannibalizationPct)
      .slice(0, 3)
      .map((r) => r.id);

    findings.push({
      id: 'af_cannibalization',
      templateId: 'tpl_cannibalization_overlap',
      department: 'buchhaltung',
      origin: 'operational_network',
      severity: fin.cannibalizationPct >= 24 ? 'warnung' : 'hinweis',
      sourceRegionIds: cannibRegs,
      impactScore: clamp(28 + fin.cannibalizationPct * 1.6, 28, 78),
      metrics: {
        cannibalizationPct: Math.round(fin.cannibalizationPct * 10) / 10,
      },
    });
  }

  // 5. Corporate coordination overhead (operational_network)
  const overhead = fin.overheadEur ?? 0;
  if (overhead >= 250 && fin.netRevenueEur > 0) {
    const overheadSharePct = round2((overhead / Math.max(1, fin.netRevenueEur)) * 100);
    if (overheadSharePct >= 2.5) {
      findings.push({
        id: 'af_coordination_overhead',
        templateId: 'tpl_coordination_overhead',
        department: 'verwaltung',
        origin: 'operational_network',
        severity: overheadSharePct >= 11 ? 'warnung' : 'hinweis',
        impactScore: clamp(26 + overheadSharePct * 3.4, 26, 82),
        metrics: {
          facilityCount: fin.totalFacilities,
          overheadEur: Math.round(overhead),
          overheadSharePct,
        },
      });
    }
  }

  // 6. Liquidity stress & overdraft (operational_network)
  if (eq?.liquidityStress?.active) {
    findings.push({
      id: 'af_liquidity_overdraft',
      templateId: 'tpl_liquidity_overdraft',
      department: 'buchhaltung',
      origin: 'operational_network',
      severity:
        eq.liquidityStress.dailyOverdraftEur > 0 || eq.liquidityStress.runwayDays <= 5
          ? 'kritisch'
          : 'warnung',
      impactScore: clamp(62 + Math.min(30, eq.liquidityStress.lossStreakDays * 4), 62, 95),
      metrics: {
        runwayDays: Math.min(99, Math.max(0, Math.round(eq.liquidityStress.runwayDays))),
        lossStreakDays: eq.liquidityStress.lossStreakDays,
        overdraftEur: Math.round(eq.liquidityStress.dailyOverdraftEur),
      },
    });
  }

  // 7. Regional market saturation (>82%) (external_environment)
  const saturatedRegions = Object.values(state.regions)
    .filter((r) => r.marketShare >= 82 && r.dailyPortions > 0)
    .sort((a, b) => b.marketShare - a.marketShare);
  if (saturatedRegions.length > 0) {
    findings.push({
      id: 'af_saturation_friction',
      templateId: 'tpl_saturation_friction',
      department: 'buchhaltung',
      origin: 'external_environment',
      severity: saturatedRegions.length >= 6 ? 'warnung' : 'hinweis',
      sourceRegionIds: saturatedRegions.slice(0, 3).map((r) => r.id),
      impactScore: clamp(24 + saturatedRegions.length * 3, 24, 66),
      metrics: {
        saturatedCount: saturatedRegions.length,
      },
    });
  }

  // 8. Hygiene sighting exposure (internal_node)
  const maxSighting = state.domainSystems?.biology?.maxLocalSighting ?? 0;
  if (maxSighting >= 35) {
    const ratSourceNode = state.unlockedNodes.find((id) =>
      NODE_MAP[id]?.tags?.includes('ratten_kueche')
    );
    const exposedFacs = state.placedFacilities
      .filter((f) => (f.sightingScore ?? 0) >= 35)
      .sort((a, b) => (b.sightingScore ?? 0) - (a.sightingScore ?? 0));
    findings.push({
      id: 'af_sighting_exposure',
      templateId: 'tpl_rat_sighting_exposure',
      department: 'kueche',
      origin: 'internal_node',
      severity: maxSighting >= 70 ? 'kritisch' : 'warnung',
      sourceNodeId: ratSourceNode,
      sourceRegionIds: Array.from(new Set(exposedFacs.map((f) => f.regionId))).slice(0, 3),
      impactScore: clamp(42 + maxSighting * 0.5, 42, 91),
      metrics: {
        affectedCount: exposedFacs.length,
        maxSighting: Math.round(maxSighting),
      },
    });
  }

  // 9. Follower network scrutiny (internal_node)
  const followers = state.domainSystems?.guru?.cultFollowers ?? 0;
  const dropoutPct = state.domainSystems?.guru?.dropoutPressure ?? 0;
  if (followers >= 400 && dropoutPct >= 25) {
    const cultNode = state.unlockedNodes.find((id) =>
      NODE_MAP[id]?.tags?.includes('kult_hingabe')
    );
    findings.push({
      id: 'af_follower_scrutiny',
      templateId: 'tpl_follower_scrutiny',
      department: 'rechtsabteilung',
      origin: 'internal_node',
      severity: dropoutPct >= 60 ? 'kritisch' : 'warnung',
      sourceNodeId: cultNode,
      impactScore: clamp(36 + dropoutPct * 0.6, 36, 85),
      metrics: {
        followers: Math.round(followers),
        donationEur: Math.round(state.domainSystems?.guru?.dailyDonationEur ?? 0),
        dropoutPct: Math.round(dropoutPct),
      },
    });
  }

  // 10. Spatial Site Citations & Regional Hotspot Quorum (replaces old 0-100% authority bar!)
  if (eq?.oversight) {
    if (eq.oversight.citedFacilityCount > 0) {
      const citedRegionIds = Array.from(
        new Set(
          state.placedFacilities
            .filter((f) => (f.citationDays ?? 0) > 0 || (f.exposureScore ?? 0) >= 72)
            .map((f) => f.regionId)
        )
      ).slice(0, 3);
      findings.push({
        id: 'af_site_citation_active',
        templateId: 'tpl_site_citation_active',
        department: 'rechtsabteilung',
        origin: 'operational_network',
        severity: eq.oversight.maxCitationDays >= 5 ? 'kritisch' : 'warnung',
        sourceRegionIds: citedRegionIds,
        impactScore: clamp(68 + eq.oversight.maxCitationDays * 4, 68, 99),
        metrics: {
          citedCount: eq.oversight.citedFacilityCount,
          dailyFinesEur: Math.round(eq.oversight.dailyFinesEur),
          maxCitationDays: eq.oversight.maxCitationDays,
        },
      });
    }

    const topHotspot = eq.oversight.hotspotRegions
      .filter((h) => h.weightedScore >= 2.0 || h.streakDays >= 2)
      .sort((a, b) => b.streakDays - a.streakDays || b.weightedScore - a.weightedScore)[0];
    if (topHotspot) {
      findings.push({
        id: 'af_regional_hotspot_quorum',
        templateId: 'tpl_regional_hotspot_quorum',
        department: 'rechtsabteilung',
        origin: 'operational_network',
        severity: topHotspot.streakDays >= 3 || topHotspot.weightedScore >= 3.0 ? 'kritisch' : 'warnung',
        sourceRegionIds: [topHotspot.regionId],
        impactScore: clamp(72 + topHotspot.streakDays * 6, 72, 98),
        metrics: {
          weightedScore: round2(topHotspot.weightedScore),
          streakDays: topHotspot.streakDays,
        },
      });
    }
  }

  // 11. Probation status (operational_network)
  const probDays = state.governance?.probation?.daysRemaining ?? 0;
  if (probDays > 0) {
    findings.push({
      id: 'af_probation_active',
      templateId: 'tpl_probation_active',
      department: 'rechtsabteilung',
      origin: 'operational_network',
      severity: 'hinweis',
      impactScore: 89,
      metrics: {
        daysLeft: probDays,
        dampingPct: Math.round((state.governance?.probation?.dampingFactor ?? 0) * 100),
      },
    });
  }

  // Deduplicate by id and return top 8 sorted by impactScore descending
  const dedup = new Map<string, AuditFinding>();
  for (const f of findings) {
    const existing = dedup.get(f.id);
    if (!existing || f.impactScore > existing.impactScore) {
      dedup.set(f.id, f);
    }
  }

  return Array.from(dedup.values())
    .sort((a, b) => b.impactScore - a.impactScore)
    .slice(0, 8);
}

export type { AuditOrigin };
