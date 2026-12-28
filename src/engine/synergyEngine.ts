import { NODE_MAP, SYNERGIES, SYNERGY_MAP } from '../data';
import type { SynergyDef } from '../types/game';

export interface SynergyProgress {
  active: boolean;
  ownedCount: number;
  totalCount: number;
  missingIds: string[];
}

export interface NodeSynergyEntry {
  synergy: SynergyDef;
  active: boolean;
  ownedCount: number;
  totalCount: number;
}

export interface NodeInteractionSummary {
  sameTabPartnerIds: string[];
  crossTabPartners: Array<{ nodeId: string; tab: string; synergyId: string; isFriction: boolean }>;
  synergyCount: number;
  frictionCount: number;
  activeCount: number;
}

/**
 * Evaluates all active interactions (synergies, chains, cross-domain combos, and soft frictions).
 * Kept backwards-compatible so existing callers keep receiving active SynergyDef records.
 */
export function evaluateSynergies(unlockedNodes: string[]): SynergyDef[] {
  const owned = new Set(unlockedNodes);
  return SYNERGIES.filter((syn) => syn.requiredNodes.every((reqId) => owned.has(reqId)));
}

/**
 * Returns only active soft-friction reactions (`kind === 'friction'`).
 * Soft frictions never lock tiles; they surface sideEffectTags, review hooks, and comedy tension.
 */
export function evaluateFrictionReactions(unlockedNodes: string[]): SynergyDef[] {
  const owned = new Set(unlockedNodes);
  return SYNERGIES.filter(
    (syn) => syn.kind === 'friction' && syn.requiredNodes.every((reqId) => owned.has(reqId))
  );
}

/**
 * Returns all active non-friction synergies (`kind !== 'friction'`).
 */
export function evaluatePositiveSynergies(unlockedNodes: string[]): SynergyDef[] {
  const owned = new Set(unlockedNodes);
  return SYNERGIES.filter(
    (syn) => syn.kind !== 'friction' && syn.requiredNodes.every((reqId) => owned.has(reqId))
  );
}

/**
 * Collects unique active side-effect tags from both active friction reactions and unlocked node mutatesTags.
 */
export function getActiveSideEffectTags(unlockedNodes: string[]): string[] {
  const tags = new Set<string>();
  for (const fric of evaluateFrictionReactions(unlockedNodes)) {
    if (fric.sideEffectTag) tags.add(fric.sideEffectTag);
  }
  for (const id of unlockedNodes) {
    const node = NODE_MAP[id];
    if (!node?.mutatesTags) continue;
    for (const t of node.mutatesTags) tags.add(t);
  }
  return Array.from(tags);
}

export function getSynergyProgress(synergyId: string, unlockedNodes: string[]): SynergyProgress {
  const synergy = SYNERGY_MAP[synergyId];
  if (!synergy) {
    return {
      active: false,
      ownedCount: 0,
      totalCount: 0,
      missingIds: [],
    };
  }

  const owned = new Set(unlockedNodes);
  const missingIds = synergy.requiredNodes.filter((reqId) => !owned.has(reqId));
  const totalCount = synergy.requiredNodes.length;
  const ownedCount = totalCount - missingIds.length;

  return {
    active: totalCount > 0 && missingIds.length === 0,
    ownedCount,
    totalCount,
    missingIds,
  };
}

export function getSynergiesForNode(nodeId: string, unlockedNodes: string[]): NodeSynergyEntry[] {
  const owned = new Set(unlockedNodes);
  const matches = SYNERGIES.filter((syn) => syn.requiredNodes.includes(nodeId));
  return matches.map((synergy) => {
    const totalCount = synergy.requiredNodes.length;
    const ownedCount = synergy.requiredNodes.filter((reqId) => owned.has(reqId)).length;
    return {
      synergy,
      active: totalCount > 0 && ownedCount === totalCount,
      ownedCount,
      totalCount,
    };
  });
}

/**
 * Returns connected partner node IDs participating in synergies or soft-friction reactions with `nodeId`.
 */
export function getConnectedInteractionNodeIds(
  nodeId: string,
  unlockedNodes: string[] = []
): NodeInteractionSummary {
  const source = NODE_MAP[nodeId];
  if (!source) {
    return {
      sameTabPartnerIds: [],
      crossTabPartners: [],
      synergyCount: 0,
      frictionCount: 0,
      activeCount: 0,
    };
  }

  const entries = getSynergiesForNode(nodeId, unlockedNodes);
  const sameTab = new Set<string>();
  const crossTab: NodeInteractionSummary['crossTabPartners'] = [];
  let synergyCount = 0;
  let frictionCount = 0;
  let activeCount = 0;

  for (const entry of entries) {
    const isFriction = entry.synergy.kind === 'friction';
    if (isFriction) frictionCount += 1;
    else synergyCount += 1;
    if (entry.active) activeCount += 1;

    for (const reqId of entry.synergy.requiredNodes) {
      if (reqId === nodeId) continue;
      const partner = NODE_MAP[reqId];
      if (!partner) continue;
      if (partner.tab === source.tab) {
        sameTab.add(reqId);
      } else {
        crossTab.push({
          nodeId: reqId,
          tab: partner.tab,
          synergyId: entry.synergy.id,
          isFriction,
        });
      }
    }
  }

  return {
    sameTabPartnerIds: Array.from(sameTab),
    crossTabPartners: crossTab,
    synergyCount,
    frictionCount,
    activeCount,
  };
}
