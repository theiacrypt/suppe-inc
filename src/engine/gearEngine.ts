import { FACILITY_TIER_MAP, getFacilityRoleForTierKey, NODE_MAP, PRESSURES } from '../data';
import { evaluateSynergies } from './synergyEngine';
import {
  SPECIAL_MAP_TIERS,
  type AggregatedModifiers,
  type DomainId,
  type ExpansionMode,
  type FacilityTier,
  type GameState,
  type NodeMods,
  type NodePurchaseCheck,
  type PressureId,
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
    unlockedFacilityTiers,
    expansionMode,
    activeSynergies: synergies.map((s) => s.id),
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

  const missingPrereqs = (node.prereq ?? []).filter((id) => !owned.has(id));
  const missingCrossTabPrereqs = (node.crossTabPrereq ?? []).filter((id) => !owned.has(id));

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

  const isMafia = node.domain === 'mafia';
  const dirtyAvailable = isMafia ? Math.max(0, state.domainSystems?.mafia?.dirtyEur ?? 0) : 0;
  const availableEurForNode = state.eur + dirtyAvailable;
  const usesDirtyCash = isMafia && dirtyAvailable > 0;

  const missingEur = Math.max(0, node.cost.eur - availableEurForNode);
  const missingRnd = Math.max(0, node.cost.rnd - state.rnd);
  const missingInf = Math.max(0, node.cost.inf - state.inf);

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
  };
}

/**
 * Checks whether a hidden island anchor's revealCondition is met by the current game state.
 * Zero Math.random() — purely deterministic from player actions & operational metrics.
 */
export function isHiddenIslandConditionMet(
  state: GameState,
  node: { revealCondition?: { nodes?: string[]; minFacilities?: number; minTotalRevenue?: number; eventGate?: string } }
): boolean {
  const rc = node.revealCondition;
  if (!rc) return false;
  const owned = new Set(state.unlockedNodes);
  if (rc.nodes && rc.nodes.some((id) => owned.has(id))) return true;
  if (rc.eventGate && state.unlockedEventGates.includes(rc.eventGate)) return true;
  if (
    rc.minFacilities !== undefined &&
    (state.placedFacilities?.length ?? state.finance.totalFacilities) >= rc.minFacilities
  ) {
    return true;
  }
  if (
    rc.minTotalRevenue !== undefined &&
    (state.stats.totalRevenueEur ?? state.stats.peakDailyRevenue * Math.max(1, state.day * 0.4)) >=
      rc.minTotalRevenue
  ) {
    return true;
  }
  return false;
}

/**
 * Anti-Spoiler Fog of War (Rebel Inc.-style progressive reveal):
 * - Owned nodes: always visible
 * - Open multi-origin anchors (prereq=[] && !unlockAnyOf && !revealCondition): always visible
 * - Hidden anchors (revealCondition set): visible ONLY once revealedHiddenIslands includes node.id OR condition met
 * - Direct 1-step children (prereq OR unlockAnyOf references an owned node): visible as dim buyable silhouettes
 * - Everything else: completely invisible (no ??? spoiler blobs!)
 */
export function isNodeVisibleInFog(
  state: GameState,
  node: {
    id: string;
    domain?: DomainId;
    prereq: string[];
    unlockAnyOf?: string[];
    revealCondition?: { nodes?: string[]; minFacilities?: number; minTotalRevenue?: number; eventGate?: string };
    hiddenIslandId?: string;
    secret?: boolean;
  }
): boolean {
  const owned = new Set(state.unlockedNodes);
  if (owned.has(node.id)) return true;

  // v3.0 Strict anti-spoiler rule: secret domains NEVER appear until discovered via tipping event!
  if (node.domain && SECRET_DOMAIN_IDS.has(node.domain)) {
    const discovered = state.discoveredSecrets ?? [];
    if (!discovered.includes(node.domain)) {
      return false;
    }
    // Once secret domain is discovered, show its entire arm cleanly (or unlocked + 1-step frontier)
    const isArmRoot = node.prereq.length === 0 || node.prereq.some((pid) => {
      const p = NODE_MAP[pid];
      return p && !SECRET_DOMAIN_IDS.has(p.domain);
    });
    if (isArmRoot) return true;
    return node.prereq.some((id) => owned.has(id)) || (node.unlockAnyOf?.some((id) => owned.has(id)) ?? false);
  }

  const isAnchor = (node.prereq?.length ?? 0) === 0 && (!node.unlockAnyOf || node.unlockAnyOf.length === 0);
  if (isAnchor) {
    if (!node.revealCondition) return true;
    const revealed = state.revealedHiddenIslands ?? [];
    if (
      revealed.includes(node.id) ||
      (node.hiddenIslandId && revealed.includes(node.hiddenIslandId))
    ) {
      return true;
    }
    return isHiddenIslandConditionMet(state, node);
  }

  // Visible when any direct parent or convergence incoming branch is owned
  if (node.prereq.some((id) => owned.has(id))) return true;
  if (node.unlockAnyOf && node.unlockAnyOf.some((id) => owned.has(id))) return true;

  return false;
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
    // Higher rings weigh slightly more so late specialization becomes dominant over starter gastro nodes
    weights[node.domain] += 1 + node.ring * 0.5;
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
