import { BASE_PHYSICS, NODE_MAP } from '../data';
import type { RegionData, SoupPhysics, TempProfile } from '../types/game';

export interface ClimatePenaltyResult {
  penalty: number;
  spoilageMult: number;
  label: string;
}

export interface PhysicsThresholds {
  tankzug: boolean;
  ameisen: boolean;
  luftabwurf: boolean;
  drohnen: boolean;
  raketen: boolean;
  militaerInterest: boolean;
  raumfahrtInterest: boolean;
  pyroInterest: boolean;
  explosivInterest: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeSoupPhysics(unlockedNodes: string[]): SoupPhysics {
  let shelfLifeDays = BASE_PHYSICS.shelfLifeDays;
  let stability = BASE_PHYSICS.stability;
  let nutrition = BASE_PHYSICS.nutrition;
  let naturalness = BASE_PHYSICS.naturalness;
  let addiction = BASE_PHYSICS.addiction;
  let flammability = BASE_PHYSICS.flammability ?? 0;

  let sawHot = BASE_PHYSICS.temp === 'hot';
  let sawCold = BASE_PHYSICS.temp === 'cold';
  let sawDual = BASE_PHYSICS.temp === 'dual';

  const uniqueNodes = new Set(unlockedNodes);
  for (const nodeId of uniqueNodes) {
    const node = NODE_MAP[nodeId];
    if (!node?.physics) continue;
    const delta = node.physics;

    if (delta.shelfLifeDays !== undefined) shelfLifeDays += delta.shelfLifeDays;
    if (delta.stability !== undefined) stability += delta.stability;
    if (delta.nutrition !== undefined) nutrition += delta.nutrition;
    if (delta.naturalness !== undefined) naturalness += delta.naturalness;
    if (delta.addiction !== undefined) addiction += delta.addiction;
    if (delta.flammability !== undefined) flammability += delta.flammability;

    if (delta.temp === 'dual') {
      sawDual = true;
    } else if (delta.temp === 'hot') {
      sawHot = true;
    } else if (delta.temp === 'cold') {
      sawCold = true;
    }
  }

  let temp: TempProfile = BASE_PHYSICS.temp;
  if (sawDual || (sawHot && sawCold)) {
    temp = 'dual';
  } else if (sawCold) {
    temp = 'cold';
  } else if (sawHot) {
    temp = 'hot';
  }

  return {
    shelfLifeDays: clamp(Math.round(shelfLifeDays), 1, 9999),
    temp,
    stability: clamp(Math.round(stability), 0, 100),
    nutrition: clamp(Math.round(nutrition), 0, 100),
    naturalness: clamp(Math.round(naturalness), 0, 100),
    addiction: clamp(Math.round(addiction), 0, 100),
    flammability: clamp(Math.round(flammability), 0, 100),
  };
}

export function getClimatePenalty(
  climate: RegionData['climate'],
  physics: SoupPhysics,
  activeTags: Record<string, number>
): ClimatePenaltyResult {
  const hasColdTag = (activeTags['kalt_geeignet'] ?? 0) > 0;
  const hasHotTag = (activeTags['heiss_geeignet'] ?? 0) > 0;

  if (physics.temp === 'dual') {
    return { penalty: 0, spoilageMult: 1, label: 'Optimal' };
  }

  if (climate === 'temperate') {
    return { penalty: 0, spoilageMult: 1, label: 'Optimal' };
  }

  if (climate === 'hot' || climate === 'tropical') {
    if (physics.temp === 'cold') {
      return { penalty: 0, spoilageMult: 1, label: 'Optimal' };
    }
    if (hasColdTag) {
      return {
        penalty: climate === 'tropical' ? 0.12 : 0.08,
        spoilageMult: climate === 'tropical' ? 1.2 : 1.1,
        label: 'Teilweise angepasst',
      };
    }
    return {
      penalty: 0.5,
      spoilageMult: 2,
      label: 'Ungeeignet (Hitze)',
    };
  }

  // climate === 'cold'
  if (physics.temp === 'hot') {
    return { penalty: 0, spoilageMult: 1, label: 'Optimal' };
  }
  if (hasHotTag) {
    return {
      penalty: 0.1,
      spoilageMult: 1.1,
      label: 'Teilweise angepasst',
    };
  }
  return {
    penalty: 0.5,
    spoilageMult: 1.5,
    label: 'Ungeeignet (Kälte)',
  };
}

export function getPhysicsThresholds(physics: SoupPhysics): PhysicsThresholds {
  return {
    tankzug: physics.stability >= 25,
    ameisen: physics.stability >= 30,
    luftabwurf: physics.stability >= 40,
    drohnen: physics.stability >= 45,
    raketen: physics.stability >= 80,
    militaerInterest: physics.shelfLifeDays >= 30 && physics.nutrition >= 55,
    raumfahrtInterest: physics.stability >= 45 && physics.shelfLifeDays >= 90,
    pyroInterest: physics.flammability >= 20,
    explosivInterest: physics.flammability >= 40 && physics.stability >= 35,
  };
}
