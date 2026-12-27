import { FACILITY_TIER_MAP, REGION_MAP, REGIONS } from '../data';
import {
  computeRegionAndGlobalEconomy,
  computeRegionMetrics,
  getRegionFacilityStats,
  hasBlockadeBypass,
} from './economy';
import type {
  AggregatedModifiers,
  BuildPreview,
  FacilityInstance,
  GameState,
  RouteType,
  SoupPhysics,
} from '../types/game';

function coordDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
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

    // Direct land neighbor gets priority
    let dist = coordDistance(r.mapCoords, target.mapCoords);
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
  const dist = coordDistance(from.mapCoords, to.mapCoords);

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
  } else if (hasAir && (from.airRoutes.includes(toRegionId) || owned.has('inf_ind_flugzeug') || dist > 180)) {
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

  // Expansion speed slightly trims transit times
  const speedTrim = Math.max(0.5, 1 - Math.min(mods.expansionSpeed, 200) * 0.0022);
  const deliveryDays = Math.max(0.5, Math.round(baseDays * speedTrim * 10) / 10);

  return { routeType, deliveryDays };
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

export function computeBuildPreview(
  state: GameState,
  regionId: string,
  tierKey: string
): BuildPreview {
  const region = REGION_MAP[regionId];
  const tier = FACILITY_TIER_MAP[tierKey] ?? FACILITY_TIER_MAP['stand'];
  const rs = state.regions[regionId];

  if (!region || !tier || !rs) {
    return {
      regionId,
      tier: tier ?? { key: 'stand', buildCostEur: 180, capacity: 120, upkeepEur: 15, reachRadius: 1 },
      buildCostEur: tier?.buildCostEur ?? 180,
      canAfford: false,
      climateFitLabel: 'Unbekannt',
      climatePenaltyPct: 0,
      effectiveResistance: 0,
      deliveryDays: 1,
      spoilagePct: 0,
      estimatedDailyProfitEur: 0,
      estimatedDailyPortions: 0,
      routeType: 'land',
      warnings: ['Unbekannte Region oder Filial-Typ.'],
    };
  }

  const fromId = rs.connectedFromId ?? findNearestActiveRegion(regionId, state);
  const route =
    regionId === state.hqRegionId
      ? { routeType: 'land' as RouteType, deliveryDays: 0.5 }
      : chooseBestRoute(fromId, regionId, state.unlockedNodes, state.mods, state.physics);

  const cur = getRegionFacilityStats(rs);
  const before = computeRegionMetrics({
    region,
    totalCount: cur.totalCount,
    totalCapacity: cur.totalCapacity,
    totalUpkeep: cur.totalUpkeep,
    deliveryDays: route.deliveryDays,
    isBlocked: rs.isBlocked,
    marketShare: rs.marketShare,
    physics: state.physics,
    mods: state.mods,
    difficulty: state.difficulty,
  });

  const after = computeRegionMetrics({
    region,
    totalCount: cur.totalCount + 1,
    totalCapacity: cur.totalCapacity + tier.capacity,
    totalUpkeep: cur.totalUpkeep + tier.upkeepEur,
    deliveryDays: route.deliveryDays,
    isBlocked: rs.isBlocked,
    marketShare: rs.marketShare,
    physics: state.physics,
    mods: state.mods,
    difficulty: state.difficulty,
  });

  const warnings: string[] = [];
  if (after.climatePenalty >= 0.4) {
    warnings.push(`Klima-Malus: ${after.climateLabel} (-${Math.round(after.climatePenalty * 100)}% Nachfrage)`);
  }
  if (after.effectiveDeliveryDays > state.physics.shelfLifeDays) {
    warnings.push(
      `Lieferweg (${after.effectiveDeliveryDays.toFixed(1)} T.) übersteigt Haltbarkeit (${state.physics.shelfLifeDays} T.)!`
    );
  }
  if (rs.isBlocked && !hasBlockadeBypass(state.mods.activeTags)) {
    warnings.push('Region ist blockiert – kaum Verkauf ohne Umgehungs-Tech!');
  }
  if (after.effectiveResistance >= 55) {
    warnings.push(`Hoher Fast-Food-Widerstand (${Math.round(after.effectiveResistance)}%)`);
  }
  const deltaProfit = after.dailyProfitEur - before.dailyProfitEur;
  if (deltaProfit < 0) {
    warnings.push('Dieser Standort würde aktuell Verlust verursachen.');
  }

  return {
    regionId,
    tier,
    buildCostEur: tier.buildCostEur,
    canAfford: state.eur >= tier.buildCostEur,
    climateFitLabel: after.climateLabel,
    climatePenaltyPct: Math.round(after.climatePenalty * 100),
    effectiveResistance: Math.round(after.effectiveResistance),
    deliveryDays: after.effectiveDeliveryDays,
    spoilagePct: Math.round(after.spoilageRate * 100),
    estimatedDailyProfitEur: Math.round(deltaProfit * 100) / 100,
    estimatedDailyPortions: Math.max(0, after.dailyPortions - before.dailyPortions),
    routeType: route.routeType,
    warnings,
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
  const unlockedTier = state.mods.unlockedFacilityTiers.find((t) => t.key === tierKey);
  if (!unlockedTier) {
    return { ok: false, error: 'Dieser Filialtyp ist noch nicht freigeschaltet.', state };
  }
  if (state.eur < unlockedTier.buildCostEur) {
    return {
      ok: false,
      error: `Zu wenig Budget (${Math.floor(state.eur)} € / ${unlockedTier.buildCostEur} €).`,
      state,
    };
  }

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

  const updatedRegion = {
    ...rs,
    facilities: addFacilityToList(rs.facilities, tierKey, 1),
    connectedFromId: fromId,
    activeRouteType: route.routeType,
    effectiveDeliveryDays: route.deliveryDays,
  };

  const draft: GameState = {
    ...state,
    eur: Math.round((state.eur - unlockedTier.buildCostEur) * 100) / 100,
    regions: {
      ...state.regions,
      [regionId]: updatedRegion,
    },
    stats: {
      ...state.stats,
      totalFacilitiesBuilt: state.stats.totalFacilitiesBuilt + 1,
    },
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
    },
  };
}

export function runAutoExpansion(state: GameState): {
  state: GameState;
  newRegionIds: string[];
  newSatelliteCount: number;
} {
  const mode = state.mods.expansionMode;
  if (mode === 'manual') {
    return { state, newRegionIds: [], newSatelliteCount: 0 };
  }

  const nextRegions = { ...state.regions };
  const newRegionIds: string[] = [];
  let newSatelliteCount = 0;

  const activeRegionIds = REGIONS.filter(
    (r) => getRegionFacilityStats(nextRegions[r.id]).totalCount > 0
  ).map((r) => r.id);

  if (activeRegionIds.length === 0) {
    return { state, newRegionIds, newSatelliteCount };
  }

  const bypass = hasBlockadeBypass(state.mods.activeTags);
  const speedFactor = 1 + Math.max(0, state.mods.expansionSpeed) / 100;
  const maxSatellitesPerRegion = mode === 'full_auto' ? 8 : 4;

  // Determine candidate regions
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

  // In full_auto with global air/ant/military/rocket tech, allow expanding to any region
  const owned = new Set(state.unlockedNodes);
  const hasGlobalReach =
    mode === 'full_auto' &&
    (owned.has('inf_raum_raketen') ||
      owned.has('inf_mil_luftabwurf') ||
      owned.has('inf_mil_drohnen_schwarm') ||
      owned.has('inf_bio_ameisenstrassen') ||
      owned.has('inf_ind_flugzeug'));

  // Determine best auto satellite tier (keep affordable/lightweight: stand in semi, stand/dreirad/foodtruck in full)
  const autoTierKey =
    mode === 'full_auto' && owned.has('inf_foodtruck')
      ? 'foodtruck'
      : mode === 'full_auto' && owned.has('inf_dreirad')
        ? 'dreirad'
        : 'stand';

  for (const region of REGIONS) {
    const rs = nextRegions[region.id];
    const { totalCount } = getRegionFacilityStats(rs);
    const isActive = totalCount > 0;
    const isNeighbor = neighborSet.has(region.id);

    const eligible = isActive || isNeighbor || hasGlobalReach;
    if (!eligible) continue;

    // Respect blockades unless bypass tag is active
    if (rs.isBlocked && !bypass) continue;

    // Cap satellites per region
    if (totalCount >= maxSatellitesPerRegion) continue;

    // Progress rate per day
    let gain = 0;
    if (mode === 'semi_auto') {
      gain = isActive ? 2.4 * speedFactor : isNeighbor ? 3.2 * speedFactor : 0;
    } else {
      gain = isActive
        ? 4.0 * speedFactor
        : isNeighbor
          ? 8.5 * speedFactor
          : hasGlobalReach
            ? 5.2 * speedFactor
            : 0;
    }

    if (gain <= 0) continue;

    const updatedProgress = rs.autoProgress + gain;
    if (updatedProgress >= 100) {
      const fromId = isActive
        ? rs.connectedFromId ?? state.hqRegionId
        : findNearestActiveRegion(region.id, { ...state, regions: nextRegions });
      const route =
        region.id === state.hqRegionId
          ? { routeType: 'land' as RouteType, deliveryDays: 0.5 }
          : chooseBestRoute(fromId, region.id, state.unlockedNodes, state.mods, state.physics);

      const tierToSpawn = isActive ? autoTierKey : 'stand';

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

  if (newSatelliteCount === 0 && nextRegions === state.regions) {
    return { state, newRegionIds, newSatelliteCount };
  }

  return {
    state: {
      ...state,
      regions: nextRegions,
      stats: {
        ...state.stats,
        totalFacilitiesBuilt: state.stats.totalFacilitiesBuilt + newSatelliteCount,
      },
    },
    newRegionIds,
    newSatelliteCount,
  };
}
