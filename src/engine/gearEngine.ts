import {
  BLOCKED_PATHS_BY_FLAG,
  FACILITY_TIER_MAP,
  getFacilityRoleForTierKey,
  NODE_MAP,
  NODE_PATH_MAP,
  PRESSURES,
  REGION_MAP,
  STARTER_PATH_IDS,
  UPGRADE_PATHS,
} from '../data';
import { INTEL_REVEAL_NODE_IDS } from './intelEngine';
import { getPoolCostAllowanceForNode } from './primitiveEngine';
import { evaluateSynergies } from './synergyEngine';
import {
  SPECIAL_MAP_TIERS,
  type AggregatedModifiers,
  type DomainId,
  type ExpansionMode,
  type FacilityTier,
  type GameState,
  type NewsItem,
  type NodeCost,
  type NodeMods,
  type NodePurchaseCheck,
  type PathRevealItem,
  type PathUnlockCondition,
  type PressureId,
  type SkillNodeData,
  type SynergyDef,
} from '../types/game';

const ALL_MOD_KEYS: Array<keyof NodeMods> = [
  'demand',
  'prestige',
  'revenueMult',
  'opCostMult',
  'rndRate',
  'infRate',
  'expansionSpeed',
  'spoilageReduction',
  'fastFoodBreak',
];

const ALL_DOMAINS: DomainId[] = [
  'gastro',
  'industrie',
  'militaer',
  'mafia',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
];

export const SECRET_DOMAIN_IDS: ReadonlySet<DomainId> = new Set<DomainId>([
  'militaer',
  'mafia',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
]);

const MAX_RISK_MITIGATION = 0.9;

function createEmptyRiskFactors(): Record<PressureId, number[]> {
  const map = {} as Record<PressureId, number[]>;
  for (const p of PRESSURES) {
    map[p.id] = [];
  }
  return map;
}

export function getSynergyPressureDelta(
  activeSynergies: SynergyDef[],
  pressureId: PressureId
): number {
  let delta = 0;
  for (const syn of activeSynergies) {
    const val = syn.pressureMod?.[pressureId];
    if (val !== undefined) {
      delta += val;
    }
  }
  return delta;
}

export function aggregateModifiers(
  unlockedNodes: string[],
  activeSynergies?: SynergyDef[]
): AggregatedModifiers {
  const synergies = activeSynergies ?? evaluateSynergies(unlockedNodes);
  const uniqueNodeIds = Array.from(new Set(unlockedNodes));

  const totals: Record<keyof NodeMods, number> = {
    demand: 0,
    prestige: 0,
    revenueMult: 0,
    opCostMult: 0,
    rndRate: 0,
    infRate: 0,
    expansionSpeed: 0,
    spoilageReduction: 0,
    fastFoodBreak: 0,
  };

  const activeTags: Record<string, number> = {};
  const riskFactors = createEmptyRiskFactors();
  const facilityTierMap = new Map<string, FacilityTier>();

  let hasFullAuto = false;
  let hasSemiAuto = false;

  // First pass: base node mods, tags, facilities, expansionMode, riskMitigation
  for (const nodeId of uniqueNodeIds) {
    const node = NODE_MAP[nodeId];
    if (!node) continue;

    if (node.mods) {
      for (const key of ALL_MOD_KEYS) {
        const val = node.mods[key];
        if (val !== undefined) {
          totals[key] += val;
        }
      }
    }

    if (node.tags) {
      for (const tag of node.tags) {
        activeTags[tag] = (activeTags[tag] ?? 0) + 1;
      }
    }

    if (node.facilityTier) {
      facilityTierMap.set(node.facilityTier.key, {
        ...node.facilityTier,
        role: node.facilityTier.role ?? getFacilityRoleForTierKey(node.facilityTier.key),
        unlockNodeId: node.facilityTier.unlockNodeId ?? node.id,
      });
    }

    if (node.expansionMode === 'full_auto') {
      hasFullAuto = true;
    } else if (node.expansionMode === 'semi_auto') {
      hasSemiAuto = true;
    }

    if (node.riskMitigation) {
      const { targetPressure, factor } = node.riskMitigation;
      if (factor > 0 && riskFactors[targetPressure]) {
        riskFactors[targetPressure].push(Math.min(factor, 0.95));
      }
    }
  }

  // Register specialized map-placeable infrastructure tiers whose unlockNodeId is owned
  const ownedSet = new Set(uniqueNodeIds);
  for (const specTier of SPECIAL_MAP_TIERS) {
    if (!specTier.unlockNodeId || ownedSet.has(specTier.unlockNodeId)) {
      facilityTierMap.set(specTier.key, { ...specTier });
    }
  }

  // Always ensure 'stand' is available as fallback
  if (!facilityTierMap.has('stand')) {
    const standTier = FACILITY_TIER_MAP['stand'];
    if (standTier) {
      facilityTierMap.set('stand', standTier);
    }
  }

  // Second pass: synergy effects and negative pressureMod mitigations
  for (const syn of synergies) {
    for (const key of ALL_MOD_KEYS) {
      const val = syn.effects[key];
      if (val !== undefined) {
        totals[key] += val;
      }
    }
    if (syn.pressureMod) {
      for (const [pId, pVal] of Object.entries(syn.pressureMod) as Array<[PressureId, number]>) {
        if (pVal < 0 && riskFactors[pId]) {
          riskFactors[pId].push(Math.min(Math.abs(pVal), 0.95));
        }
      }
    }
  }

  // Third pass: tagBonus (when target tag is active in activeTags)
  const tagBonusesApplied: AggregatedModifiers['tagBonusesApplied'] = [];
  for (const nodeId of uniqueNodeIds) {
    const node = NODE_MAP[nodeId];
    if (!node?.tagBonus) continue;
    const { tag, effect, value } = node.tagBonus;
    if ((activeTags[tag] ?? 0) > 0) {
      totals[effect] += value;
      tagBonusesApplied.push({
        sourceNodeId: nodeId,
        tag,
        effect,
        value,
        totalValue: value,
      });
    }
  }

  // Combine risk mitigation multiplicatively: 1 - prod(1 - factor), capped at 0.90
  const riskMitigationByPressure = {} as Record<PressureId, number>;
  for (const p of PRESSURES) {
    const factors = riskFactors[p.id];
    let remaining = 1;
    for (const f of factors) {
      remaining *= 1 - Math.max(0, Math.min(0.95, f));
    }
    riskMitigationByPressure[p.id] = Math.min(MAX_RISK_MITIGATION, Math.max(0, 1 - remaining));
  }

  // Derive proportional equilibrium defenses directly from node/synergy mitigations (0..0.75)
  const fahndungMit = riskMitigationByPressure.fahndungsDruck ?? 0;
  const hygieneMit = riskMitigationByPressure.hygieneDruck ?? 0;
  const konkurrenzMit = riskMitigationByPressure.konkurrenzDruck ?? 0;
  const inspectionShield = Math.min(
    0.75,
    Math.round((1 - (1 - fahndungMit) * (1 - hygieneMit * 0.45)) * 0.84 * 1000) / 1000
  );
  const trustProtection = Math.min(
    0.75,
    Math.round(hygieneMit * 0.84 * 1000) / 1000
  );
  const marketResilience = Math.min(
    0.75,
    Math.round(konkurrenzMit * 0.84 * 1000) / 1000
  );

  const roleOrder: Record<string, number> = {
    retail: 0,
    hub: 1,
    launder: 2,
    military: 3,
    temple: 4,
    carrier: 5,
    spaceport: 6,
    satellite: 7,
  };
  const unlockedFacilityTiers = Array.from(facilityTierMap.values()).sort((a, b) => {
    const ra = roleOrder[a.role ?? 'retail'] ?? 0;
    const rb = roleOrder[b.role ?? 'retail'] ?? 0;
    if (ra !== rb) return ra - rb;
    return a.capacity - b.capacity;
  });

  const expansionMode: ExpansionMode = hasFullAuto
    ? 'full_auto'
    : hasSemiAuto
      ? 'semi_auto'
      : 'manual';

  return {
    demand: totals.demand,
    prestige: totals.prestige,
    revenueMult: totals.revenueMult,
    opCostMult: totals.opCostMult,
    rndRate: totals.rndRate,
    infRate: totals.infRate,
    expansionSpeed: totals.expansionSpeed,
    spoilageReduction: totals.spoilageReduction,
    fastFoodBreak: totals.fastFoodBreak,
    activeTags,
    tagBonusesApplied,
    riskMitigationByPressure,
    inspectionShield,
    trustProtection,
    marketResilience,
    unlockedFacilityTiers,
    expansionMode,
    activeSynergies: synergies.map((s) => s.id),
  };
}

export function getNodeCostWeight(
  node: Pick<SkillNodeData, 'costWeight' | 'ringCostWeight' | 'ring'>
): number {
  if (typeof node.costWeight === 'number' && Number.isFinite(node.costWeight)) {
    return Math.max(0, node.costWeight);
  }
  if (typeof node.ringCostWeight === 'number' && Number.isFinite(node.ringCostWeight)) {
    return Math.max(0, node.ringCostWeight);
  }
  // Legacy fallback only if an older node without costWeight is passed
  if (typeof node.ring === 'number') {
    if (node.ring <= 2) return 0;
    if (node.ring === 3) return 1.0;
    if (node.ring === 4) return 1.6;
    return 2.4;
  }
  return 0;
}

/** @deprecated Alias kept for backward compatibility; use getNodeCostWeight. */
export const getNodeRingCostWeight = getNodeCostWeight;

export function shouldNodeScaleWithLateGame(
  node: Pick<SkillNodeData, 'scalesWithLateGame' | 'costWeight' | 'ringCostWeight' | 'ring'>
): boolean {
  if (typeof node.scalesWithLateGame === 'boolean') {
    return node.scalesWithLateGame;
  }
  return getNodeCostWeight(node) > 0;
}

export function computeWeightedLateSum(unlockedNodes: string[]): number {
  let sum = 0;
  for (const id of new Set(unlockedNodes)) {
    const n = NODE_MAP[id];
    if (!n) continue;
    sum += getNodeCostWeight(n);
  }
  return Math.min(40, Math.round(sum * 100) / 100);
}

export function computeActiveDomainCount(unlockedNodes: string[]): number {
  const domains = new Set<string>();
  for (const id of unlockedNodes) {
    const n = NODE_MAP[id];
    if (n?.domain) domains.add(n.domain);
  }
  return Math.max(1, domains.size);
}

export function computePurchasedInDomain(unlockedNodes: string[], domain: string | undefined): number {
  if (!domain) return 0;
  let count = 0;
  for (const id of new Set(unlockedNodes)) {
    const n = NODE_MAP[id];
    if (!n || n.domain !== domain) continue;
    // Early gastro basics (ring <= 2) stay excluded from intra-domain inflation
    if (n.domain === 'gastro' && typeof n.ring === 'number' && n.ring <= 2) continue;
    if (shouldNodeScaleWithLateGame(n)) {
      count += 1;
    }
  }
  return count;
}

/**
 * 2-Axis Late-Game Cost Curve (Euro-only):
 * - Spartenfaktor(n_d) = min(10.0, 1 + 0.26 * n_d + 0.04 * n_d^2)
 *   Strong progression strictly inside the same domain; new domains start at 1.00.
 * - Konzernfaktor(k)   = min(4.5, 1 + 0.40 * max(0, activeDomains - 1))
 *   Moderate, capped company-wide factor so opening new special domains late-game
 *   is a meaningful investment (~4-8 daily profits for early specials, higher for military/space)
 *   without causing an exponential freeze.
 * - R&D and INF are completely retired (always 0).
 */
export function getEffectiveNodeCost(
  state: Pick<GameState, 'unlockedNodes'>,
  node: Pick<SkillNodeData, 'scalesWithLateGame' | 'costWeight' | 'ringCostWeight' | 'ring' | 'cost' | 'domain'>
): NodeCost {
  if (node.cost.eur <= 0) {
    return { eur: 0, rnd: 0, inf: 0 };
  }
  if (!shouldNodeScaleWithLateGame(node)) {
    return { eur: node.cost.eur, rnd: 0, inf: 0 };
  }
  const nInDomain = computePurchasedInDomain(state.unlockedNodes, node.domain);
  const activeDomains = computeActiveDomainCount(state.unlockedNodes);
  const domainMult = Math.min(10.0, 1 + 0.26 * nInDomain + 0.04 * nInDomain * nInDomain);
  const groupMult = Math.min(4.5, 1 + 0.4 * Math.max(0, activeDomains - 1));
  return {
    eur: Math.round(node.cost.eur * domainMult * groupMult),
    rnd: 0,
    inf: 0,
  };
}

export function checkNodePurchase(state: GameState, nodeId: string): NodePurchaseCheck {
  const node = NODE_MAP[nodeId];
  if (!node) {
    return {
      canBuy: false,
      alreadyOwned: false,
      missingPrereqs: ['UNKNOWN_NODE'],
      missingCrossTabPrereqs: [],
      missingEventGate: null,
      missingResources: { eur: 0, rnd: 0, inf: 0 },
      physicsWarnings: [],
    };
  }

  const owned = new Set(state.unlockedNodes);
  const alreadyOwned = owned.has(nodeId);

  if (!alreadyOwned && INTEL_REVEAL_NODE_IDS.has(nodeId) && (state.sandboxEngines?.intel?.intelLevel ?? 0) < 1) {
    return {
      canBuy: false,
      alreadyOwned: false,
      missingPrereqs: [],
      missingCrossTabPrereqs: [],
      missingEventGate: null,
      missingResources: { eur: 0, rnd: 0, inf: 0 },
      physicsWarnings: [],
    };
  }

  const unlockedPaths = getEffectiveUnlockedPaths(state);
  const lockedByPathId =
    node.pathId && !unlockedPaths.has(node.pathId) ? node.pathId : null;

  const missingPrereqs = (node.prereq ?? []).filter((id) => !owned.has(id));
  const missingCrossTabPrereqs: string[] = [];

  let missingUnlockAnyOf: string[] = [];
  if (node.unlockAnyOf && node.unlockAnyOf.length > 0) {
    const anySatisfied = node.unlockAnyOf.some((id) => owned.has(id));
    if (!anySatisfied) {
      missingUnlockAnyOf = node.unlockAnyOf;
    }
  }

  const gateSet = new Set(state.unlockedEventGates);
  const missingEventGate =
    node.eventGate && !gateSet.has(node.eventGate) ? node.eventGate : null;

  // Mutually exclusive upgrade locks removed — all branches remain freely researchable
  const exclusiveSiblingIds: string[] = [];
  const lockedByExclusiveNodeId: string | null = null;

  // Blocked flag enforcement
  const blockedSet = new Set(state.blockedFlags ?? []);
  const blockedByFlag =
    node.requiresNoFlags?.find((flag) => blockedSet.has(flag)) ?? null;

  const effectiveCost = getEffectiveNodeCost(state, node);
  const poolAllowance = getPoolCostAllowanceForNode(state, node, effectiveCost.eur);
  const availableEurForNode = state.eur + poolAllowance.usablePoolEur;
  const usesDirtyCash =
    poolAllowance.poolId === 'shadow_cash' && poolAllowance.usablePoolEur > 0;

  const missingEur = Math.max(0, effectiveCost.eur - availableEurForNode);
  const missingRnd = 0;
  const missingInf = 0;

  const physicsWarnings: string[] = [];
  if (node.minPhysics) {
    if (
      node.minPhysics.shelfLifeDays !== undefined &&
      state.physics.shelfLifeDays < node.minPhysics.shelfLifeDays
    ) {
      physicsWarnings.push(
        `Empfohlene Haltbarkeit: ${node.minPhysics.shelfLifeDays} Tage (aktuell ${state.physics.shelfLifeDays} T.)`
      );
    }
    if (
      node.minPhysics.stability !== undefined &&
      state.physics.stability < node.minPhysics.stability
    ) {
      physicsWarnings.push(
        `Empfohlene Transport-Stabilität: ${node.minPhysics.stability} (aktuell ${state.physics.stability})`
      );
    }
  }

  const canBuy =
    !alreadyOwned &&
    lockedByPathId === null &&
    lockedByExclusiveNodeId === null &&
    blockedByFlag === null &&
    missingPrereqs.length === 0 &&
    missingUnlockAnyOf.length === 0 &&
    missingCrossTabPrereqs.length === 0 &&
    missingEventGate === null &&
    missingEur === 0 &&
    missingRnd === 0 &&
    missingInf === 0;

  return {
    canBuy,
    alreadyOwned,
    missingPrereqs,
    missingUnlockAnyOf,
    missingCrossTabPrereqs,
    missingEventGate,
    missingResources: {
      eur: missingEur,
      rnd: missingRnd,
      inf: missingInf,
    },
    physicsWarnings,
    usesDirtyCash,
    effectiveCost,
    lockedByExclusiveNodeId,
    exclusiveSiblingIds,
    poolPaymentPoolId: poolAllowance.poolId,
    poolPaymentAvailable: poolAllowance.usablePoolEur,
    blockedByFlag,
    lockedByPathId,
  };
}

/**
 * Returns the complete set of currently unlocked path IDs (always includes all starter paths).
 */
export function getEffectiveUnlockedPaths(state: Pick<GameState, 'unlockedPaths' | 'unlockedNodes' | 'discoveredSecrets'>): Set<string> {
  const set = new Set<string>(STARTER_PATH_IDS);
  for (const pid of state.unlockedPaths ?? []) {
    if (PATH_MAP_LOCAL[pid]) set.add(pid);
  }
  return set;
}

const PATH_MAP_LOCAL: Record<string, (typeof UPGRADE_PATHS)[number]> = Object.fromEntries(
  UPGRADE_PATHS.map((p) => [p.id, p])
);

/**
 * Evaluates a rich declarative PathUnlockCondition deterministically against current GameState.
 */
export function evaluatePathUnlockRule(state: GameState, rule: PathUnlockCondition): boolean {
  const owned = new Set(state.unlockedNodes);
  const flags = new Set(state.storyFlags ?? []);
  const gates = new Set(state.unlockedEventGates ?? []);
  const totalFacilities = state.placedFacilities?.length ?? state.finance?.totalFacilities ?? 0;
  const activeRegions =
    state.finance?.activeRegions ??
    Object.values(state.regions ?? {}).filter((r) => r.marketShare > 0 || r.facilities.some((f) => f.count > 0)).length;

  if (rule.allOf && rule.allOf.length > 0) {
    if (!rule.allOf.every((sub) => evaluatePathUnlockRule(state, sub))) return false;
  }
  if (rule.anyOf && rule.anyOf.length > 0) {
    if (!rule.anyOf.some((sub) => evaluatePathUnlockRule(state, sub))) return false;
  }
  if (rule.anyNodes && rule.anyNodes.length > 0) {
    if (!rule.anyNodes.some((id) => owned.has(id))) return false;
  }
  if (rule.allNodes && rule.allNodes.length > 0) {
    if (!rule.allNodes.every((id) => owned.has(id))) return false;
  }
  if (rule.anyFlags && rule.anyFlags.length > 0) {
    if (!rule.anyFlags.some((f) => flags.has(f))) return false;
  }
  if (rule.allFlags && rule.allFlags.length > 0) {
    if (!rule.allFlags.every((f) => flags.has(f))) return false;
  }
  if (rule.requiresNoFlags && rule.requiresNoFlags.length > 0) {
    const blockedFlags = new Set(state.blockedFlags ?? []);
    if (rule.requiresNoFlags.some((f) => blockedFlags.has(f) || flags.has(f))) return false;
  }
  if (rule.eventGate && !gates.has(rule.eventGate)) {
    return false;
  }
  if (rule.minFacilities !== undefined && totalFacilities < rule.minFacilities) {
    return false;
  }
  if (rule.minRegions !== undefined && activeRegions < rule.minRegions) {
    return false;
  }
  if (rule.minDay !== undefined && state.day < rule.minDay) {
    return false;
  }
  if (rule.minGlobalShare !== undefined && state.globalMarketShare < rule.minGlobalShare) {
    return false;
  }
  if (rule.minTotalRevenue !== undefined) {
    const rev = state.stats?.totalRevenueEur ?? 0;
    if (rev < rule.minTotalRevenue) return false;
  }
  if (rule.minPhysics) {
    const mp = rule.minPhysics;
    if (mp.shelfLifeDays !== undefined && state.physics.shelfLifeDays < mp.shelfLifeDays) return false;
    if (mp.stability !== undefined && state.physics.stability < mp.stability) return false;
    if (mp.nutrition !== undefined && state.physics.nutrition < mp.nutrition) return false;
    if (mp.naturalness !== undefined && state.physics.naturalness < mp.naturalness) return false;
    if (mp.addiction !== undefined && state.physics.addiction < mp.addiction) return false;
    if (mp.flammability !== undefined && state.physics.flammability < mp.flammability) return false;
  }
  if (rule.hasCoastalFacility) {
    const hasCoast = (state.placedFacilities ?? []).some((fac) => {
      const reg = REGION_MAP[fac.regionId];
      return Boolean(reg && (reg.isIsland || reg.hasPort));
    });
    if (!hasCoast) return false;
  }

  return true;
}

/**
 * Legacy helper kept for backward compatibility (always false for individual nodes now).
 */
export function isHiddenIslandConditionMet(
  _state: GameState,
  _node: { revealCondition?: { nodes?: string[]; minFacilities?: number; minTotalRevenue?: number; eventGate?: string } }
): boolean {
  return false;
}

export function isPathBlockedByDeclinedGate(
  state: Pick<GameState, 'blockedFlags' | 'declinedSecrets' | 'unlockedNodes'>,
  pathId: string,
  legacyDomain?: DomainId
): boolean {
  const path = PATH_MAP_LOCAL[pathId];
  if (path && path.nodes.some((n) => state.unlockedNodes.includes(n.id))) {
    return false;
  }
  for (const flag of state.blockedFlags ?? []) {
    const blockedPaths = BLOCKED_PATHS_BY_FLAG[flag];
    if (blockedPaths && blockedPaths.includes(pathId)) {
      return true;
    }
  }
  if (legacyDomain && (state.declinedSecrets ?? []).includes(legacyDomain)) {
    return true;
  }
  return false;
}

/**
 * Returns how many hops ahead a frontier node reveals in the Fog of War.
 * Completely decoupled from pricing (`costWeight` / `scalesWithLateGame`).
 */
export function getNodeFogLookahead(node: {
  fogLookahead?: 1 | 2;
  isStarterPath?: boolean;
  pathDepth?: number;
}): 1 | 2 {
  if (node.fogLookahead === 1 || node.fogLookahead === 2) {
    return node.fogLookahead;
  }
  return (node.pathDepth ?? 0) >= 2 ? 2 : 1;
}

/**
 * Anti-Spoiler Fog of War (decoupled from pricing & legacy rings):
 * - Owned nodes: always visible
 * - Nodes belonging to a locked path: NEVER visible
 * - Anchor node (prereq=[]) of an unlocked/starter path: always visible
 * - Discarded exclusiveGroup siblings of an owned node: always visible
 * - Direct 1-step children of an owned node inside an unlocked path: visible as buyable frontier
 * - 2-step grandchildren inside an unlocked path when the 1-step parent has `fogLookahead === 2`:
 *   visible for strategic planning & comparison
 */
export function isNodeVisibleInFog(
  state: GameState,
  node: {
    id: string;
    domain?: DomainId;
    pathId?: string;
    fogLookahead?: 1 | 2;
    prereq: string[];
    unlockAnyOf?: string[];
  }
): boolean {
  const owned = new Set(state.unlockedNodes);
  if (owned.has(node.id)) return true;

  // Covert intel reveal upgrades only appear once quiet anomalies have started (intelLevel >= 1)
  if (INTEL_REVEAL_NODE_IDS.has(node.id)) {
    const intelLevel = state.sandboxEngines?.intel?.intelLevel ?? 0;
    if (intelLevel < 1) return false;
  }

  const unlockedPaths = getEffectiveUnlockedPaths(state);
  const pathId = node.pathId ?? NODE_PATH_MAP[node.id]?.id;
  if (pathId && !unlockedPaths.has(pathId)) {
    return false;
  }

  // Cross-path convergence upgrades require ALL prerequisite paths to be unlocked
  // so no locked path is ever spoiled through a shared bridge.
  if ((node.prereq?.length ?? 0) > 1) {
    const allPrereqPathsUnlocked = node.prereq.every((pid) => {
      const pNode = NODE_MAP[pid];
      const pPathId = pNode?.pathId ?? NODE_PATH_MAP[pid]?.id;
      return !pPathId || unlockedPaths.has(pPathId);
    });
    if (!allPrereqPathsUnlocked) {
      return false;
    }
  }

  if ((node.prereq?.length ?? 0) === 0) {
    return true;
  }

  if (node.prereq.some((id) => owned.has(id))) return true;
  if (node.unlockAnyOf && node.unlockAnyOf.some((id) => owned.has(id))) return true;

  // Decoupled 2-hop frontier preview: NEVER spoil children of an unowned anchor node!
  // Only reveal grandchildren once the parent is itself unlocked by at least one owned prerequisite.
  const candidateParents = [...(node.prereq ?? []), ...(node.unlockAnyOf ?? [])];
  for (const parentId of candidateParents) {
    const parent = NODE_MAP[parentId];
    if (!parent || getNodeFogLookahead(parent) < 2) continue;
    if ((parent.prereq?.length ?? 0) === 0 && !owned.has(parent.id)) continue;
    const parentPathId = parent.pathId ?? NODE_PATH_MAP[parent.id]?.id;
    if (parentPathId && !unlockedPaths.has(parentPathId)) continue;
    const parentIsFrontier =
      parent.prereq.some((gp) => owned.has(gp)) ||
      Boolean(parent.unlockAnyOf?.some((gp) => owned.has(gp)));
    if (parentIsFrontier) {
      return true;
    }
  }

  return false;
}

/**
 * Checks all non-starter modular paths and unlocks any whose condition is newly met.
 * Strictly guarantees ZERO phantom popups and ZERO passive leaks of declined secret gates!
 */
export function checkAndUnlockPaths(
  state: GameState,
  overrideReveal?: { pathId: string; title?: string; body?: string }
): {
  unlockedPaths: string[];
  seenPathPopups: string[];
  newReveals: PathRevealItem[];
  news: NewsItem[];
  syncedSecrets: DomainId[];
} {
  const unlockedSet = getEffectiveUnlockedPaths(state);
  const seenSet = new Set<string>(state.seenPathPopups ?? []);
  const secretSet = new Set<DomainId>(state.discoveredSecrets ?? []);
  const newReveals: PathRevealItem[] = [];
  const news: NewsItem[] = [];
  let changed = false;

  for (const path of UPGRADE_PATHS) {
    if (path.starter) continue;
    if (unlockedSet.has(path.id)) continue;

    const isForced = overrideReveal?.pathId === path.id;
    if (!isForced && isPathBlockedByDeclinedGate(state, path.id, path.legacyDomain)) {
      continue;
    }
    const ruleMet = path.unlockRule ? evaluatePathUnlockRule(state, path.unlockRule) : false;
    if (!isForced && !ruleMet) continue;

    const anchor = path.nodes.find((n) => (n.prereq?.length ?? 0) === 0) ?? path.nodes[0];
    if (!anchor) continue;

    // Anti-phantom check: anchor must be invisible before unlock and visible after!
    const wasVisible = isNodeVisibleInFog(state, anchor);
    const nextUnlockedArr = Array.from(new Set([...unlockedSet, path.id]));
    const isNowVisible = isNodeVisibleInFog(
      { ...state, unlockedPaths: nextUnlockedArr },
      anchor
    );
    if (wasVisible || !isNowVisible) continue;

    unlockedSet.add(path.id);
    changed = true;
    if (path.legacyDomain) {
      secretSet.add(path.legacyDomain);
    }

    if (!seenSet.has(path.id)) {
      seenSet.add(path.id);
      const copyTitle =
        (isForced && overrideReveal?.title) ||
        path.revealCopy?.title ||
        anchor.name;
      const copyBody =
        (isForced && overrideReveal?.body) ||
        path.revealCopy?.body ||
        anchor.desc;

      // Anchor-only reveal: never spoil child nodes before the player upgrades the anchor
      const previewNodeIds = [anchor.id];

      newReveals.push({
        id: `reveal_${path.id}`,
        pathId: path.id,
        day: state.day,
        title: copyTitle,
        body: copyBody,
        accentColor: path.color,
        icon: path.icon,
        anchorNodeId: anchor.id,
        nodeIds: previewNodeIds,
      });

      news.push({
        id: `news_path_${path.id}_${state.day}`,
        day: state.day,
        headline: `${copyTitle} — neue Entwicklung verfügbar.`,
        category: 'domain',
      });
    }
  }

  return {
    unlockedPaths: changed ? Array.from(unlockedSet) : Array.from(unlockedSet),
    seenPathPopups: Array.from(seenSet),
    newReveals,
    news,
    syncedSecrets: Array.from(secretSet),
  };
}

/**
 * Returns only the domains that the player has actually discovered or unlocked.
 * Keeps secret domains completely hidden from filter menus and heatmap selectors.
 */
export function getDiscoveredDomains(state: GameState): DomainId[] {
  const found = new Set<DomainId>(['gastro']);
  for (const id of state.unlockedNodes) {
    const n = NODE_MAP[id];
    if (n) found.add(n.domain);
  }
  for (const dom of state.discoveredSecrets ?? []) {
    found.add(dom);
  }
  const unlockedPaths = getEffectiveUnlockedPaths(state);
  for (const pid of unlockedPaths) {
    const p = PATH_MAP_LOCAL[pid];
    if (p?.legacyDomain) found.add(p.legacyDomain);
  }
  return ALL_DOMAINS.filter((d) => found.has(d));
}

export function getDominantDomain(unlockedNodes: string[]): DomainId {
  const weights: Record<DomainId, number> = {
    gastro: 0,
    industrie: 0,
    militaer: 0,
    mafia: 0,
    biologie: 0,
    guru: 0,
    raumfahrt: 0,
    pyro: 0,
    explosiv: 0,
    tiefsee: 0,
    tech: 0,
    medien: 0,
  };

  for (const nodeId of new Set(unlockedNodes)) {
    const node = NODE_MAP[nodeId];
    if (!node) continue;
    // Deeper specialized upgrades weigh more so late specialization becomes dominant over starter gastro nodes
    weights[node.domain] += 1 + getNodeCostWeight(node) * 0.75 + (node.pathDepth ?? 0) * 0.25;
  }

  let best: DomainId = 'gastro';
  let bestWeight = -1;
  for (const domain of ALL_DOMAINS) {
    if (weights[domain] > bestWeight) {
      bestWeight = weights[domain];
      best = domain;
    }
  }
  return best;
}
