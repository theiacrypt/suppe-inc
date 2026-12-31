import {
  FACILITY_TIER_MAP,
  getFacilityRoleForTierKey,
  NODE_MAP,
  NODE_PATH_MAP,
  PRESSURES,
  REGION_MAP,
  STARTER_PATH_IDS,
  UPGRADE_PATHS,
} from '../data';
import { evaluateSynergies } from './synergyEngine';
import {
  SPECIAL_MAP_TIERS,
  type AggregatedModifiers,
  type DomainId,
  type ExpansionMode,
  type FacilityTier,
  type GameState,
  type NewsItem,
  type NodeMods,
  type NodePurchaseCheck,
  type PathRevealItem,
  type PathUnlockCondition,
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

  const isMafia =
    node.domain === 'mafia' ||
    node.pathId === 'path_underworld' ||
    node.pathId === 'path_stimulants';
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

/**
 * Strict Anti-Spoiler Fog of War for the 1-Tab Nameless Path Canvas:
 * - Owned nodes: always visible
 * - Nodes belonging to a locked path: NEVER visible
 * - Anchor node (prereq=[]) of an unlocked/starter path: always visible
 * - Direct 1-step children of an owned node inside an unlocked path: visible as buyable frontier
 * - Everything deeper: completely invisible
 */
export function isNodeVisibleInFog(
  state: GameState,
  node: {
    id: string;
    domain?: DomainId;
    pathId?: string;
    prereq: string[];
    unlockAnyOf?: string[];
  }
): boolean {
  const owned = new Set(state.unlockedNodes);
  if (owned.has(node.id)) return true;

  const pathId = node.pathId ?? NODE_PATH_MAP[node.id]?.id;
  if (pathId) {
    const unlockedPaths = getEffectiveUnlockedPaths(state);
    if (!unlockedPaths.has(pathId)) {
      return false;
    }
  }

  if ((node.prereq?.length ?? 0) === 0) {
    return true;
  }

  if (node.prereq.some((id) => owned.has(id))) return true;
  if (node.unlockAnyOf && node.unlockAnyOf.some((id) => owned.has(id))) return true;

  return false;
}

/**
 * Checks all non-starter modular paths and unlocks any whose condition is newly met.
 * Strictly guarantees ZERO phantom popups:
 * - Fires ONLY when a path newly transitions locked -> unlocked
 * - Verifies its anchor node was NOT visible before and IS visible now
 * - Fires at most ONCE per path per run (tracked in seenPathPopups)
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

      // Include the anchor plus up to 3 nearby path nodes for ideal spotlight camera framing
      const previewNodeIds = [
        anchor.id,
        ...path.nodes
          .filter((n) => n.id !== anchor.id && n.prereq.includes(anchor.id))
          .slice(0, 4)
          .map((n) => n.id),
      ];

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
