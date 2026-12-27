import { SYNERGIES, SYNERGY_MAP } from '../data';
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

export function evaluateSynergies(unlockedNodes: string[]): SynergyDef[] {
  const owned = new Set(unlockedNodes);
  return SYNERGIES.filter((syn) => syn.requiredNodes.every((reqId) => owned.has(reqId)));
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
