import { BLOCKED_GATE_RULES, FACILITY_TIER_LABELS, NODE_MAP, REGION_MAP } from '../data';
import {
  createInitialResourcePools,
  evaluateBehaviorPrimitivesTick,
  type PrimitiveTickEvaluation,
} from './primitiveEngine';
import {
  getCellIndex,
  getWorldGrid,
} from './worldGrid';
import type {
  AuditFinding,
  DomainId,
  DomainSubsystemsState,
  GameState,
  NewsItem,
  PlacedFacility,
  ResourcePoolRuntime,
} from '../types/game';

export const SPECIAL_DOMAINS: DomainId[] = [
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function createInitialDomainSubsystems(): DomainSubsystemsState {
  return {
    mafia: {
      dirtyEur: 0,
      launderingCapacityPerDay: 0,
      dailyLaunderedEur: 0,
      dailyDirtyIncomeEur: 0,
      dailyTributeEur: 0,
      totalLaunderedEur: 0,
      peakDirtyEur: 0,
    },
    biology: {
      activeRatFacilities: 0,
      ratScandalsTriggered: 0,
      antThroughputFactor: 1.0,
      frozenAntDays: 0,
      maxLocalSighting: 0,
    },
    military: {
      activeContract: false,
      dailyQuotaLiters: 0,
      dailyDeliveredLiters: 0,
      missedQuotaDays: 0,
      contractIncomeEur: 0,
    },
    guru: {
      cultFollowers: 0,
      dailyDonationEur: 0,
      dropoutPressure: 0,
    },
    space: {
      orbitalSlotsUsed: 0,
      orbitalSlotsMax: 2,
      spaceportCount: 0,
      avgLaunchEfficiency: 0.75,
      rocketsLaunched: 0,
    },
    pyro: {
      flammabilityRating: 0,
      fuelStockLiters: 0,
      dailyFuelProducedLiters: 0,
      arcticMeltPct: 0,
      rocketFuelActive: false,
      fireIncidents: 0,
    },
    explosiv: {
      oreTons: 0,
      dailyOreMined: 0,
      steelTons: 0,
      dailySteelSmelted: 0,
      weaponsStock: 0,
      dailyWeaponsProduced: 0,
      robotsActive: 0,
      coupsExecuted: 0,
      embargoCount: 0,
    },
  };
}

export const SECRET_DOMAINS: ReadonlySet<DomainId> = new Set<DomainId>([
  'mafia',
  'militaer',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
]);

export function isDomainBlockedByGate(state: Pick<GameState, 'declinedSecrets' | 'blockedFlags' | 'unlockedNodes'>, domain: DomainId): boolean {
  const ownsDomainNode = state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === domain);
  if (ownsDomainNode) return false;
  if ((state.declinedSecrets ?? []).includes(domain)) return true;
  const blockedFlags = new Set(state.blockedFlags ?? []);
  return BLOCKED_GATE_RULES.some(
    (r) => r.legacyDomain === domain && blockedFlags.has(r.blockedFlag)
  );
}

export function isSecretDomainActive(state: GameState, domain: DomainId): boolean {
  if (!SECRET_DOMAINS.has(domain)) return true;
  if (isDomainBlockedByGate(state, domain)) return false;
  return state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === domain);
}

export function getActiveSpecialDomains(unlockedNodes: string[]): DomainId[] {
  const present = new Set<DomainId>();
  for (const id of unlockedNodes) {
    const node = NODE_MAP[id];
    if (node && node.domain !== 'gastro') {
      present.add(node.domain);
    }
  }
  return SPECIAL_DOMAINS.filter((d) => present.has(d));
}

export function computeLaunderingCapacity(state: GameState): number {
  const evalSnap = evaluateBehaviorPrimitivesTick(state);
  return evalSnap.resourcePools.shadow_cash?.dailyCapacity ?? 0;
}

export interface DomainSubsystemsUpdateResult {
  domainSystems: DomainSubsystemsState;
  resourcePools: Record<string, ResourcePoolRuntime>;
  primitiveEval: PrimitiveTickEvaluation;
  primitiveFindings: AuditFinding[];
  placedFacilities: PlacedFacility[];
  regionCultUpdates: Record<string, number>;
  bonusNews: NewsItem[];
  extraExposureSpikeByFacility: Record<string, number>;
  extraEurDelta: number;
  extraFineEur: number;
  extraPrestigeHit: number;
  antFrostActive: boolean;
}

export function updateDomainSubsystems(state: GameState): DomainSubsystemsUpdateResult {
  const grid = getWorldGrid();
  const prev = state.domainSystems ?? createInitialDomainSubsystems();
  const bonusNews: NewsItem[] = [];
  const activeTags = state.mods.activeTags ?? {};

  // Sync legacy domainSystems values into resourcePools if migrating from an older save
  const basePools = state.resourcePools ?? createInitialResourcePools();
  const hydratedPools: Record<string, ResourcePoolRuntime> = {
    ...basePools,
    shadow_cash: {
      ...(basePools.shadow_cash ?? {
        poolId: 'shadow_cash',
        amount: 0,
        dailyProduced: 0,
        dailyConvertedOrConsumed: 0,
        dailyCapacity: 0,
        peakAmount: 0,
        bottleneckRatio: 0,
      }),
      amount:
        state.resourcePools?.shadow_cash !== undefined
          ? state.resourcePools.shadow_cash.amount
          : prev.mafia.dirtyEur,
      peakAmount: Math.max(
        basePools.shadow_cash?.peakAmount ?? 0,
        prev.mafia.peakDirtyEur
      ),
    },
    raw_ore: {
      ...(basePools.raw_ore ?? {
        poolId: 'raw_ore',
        amount: 0,
        dailyProduced: 0,
        dailyConvertedOrConsumed: 0,
        dailyCapacity: 0,
        peakAmount: 0,
        bottleneckRatio: 0,
      }),
      amount:
        state.resourcePools?.raw_ore !== undefined
          ? state.resourcePools.raw_ore.amount
          : prev.explosiv.oreTons,
    },
    refined_steel: {
      ...(basePools.refined_steel ?? {
        poolId: 'refined_steel',
        amount: 0,
        dailyProduced: 0,
        dailyConvertedOrConsumed: 0,
        dailyCapacity: 0,
        peakAmount: 0,
        bottleneckRatio: 0,
      }),
      amount:
        state.resourcePools?.refined_steel !== undefined
          ? state.resourcePools.refined_steel.amount
          : prev.explosiv.steelTons,
    },
    device_stock: {
      ...(basePools.device_stock ?? {
        poolId: 'device_stock',
        amount: 0,
        dailyProduced: 0,
        dailyConvertedOrConsumed: 0,
        dailyCapacity: 0,
        peakAmount: 0,
        bottleneckRatio: 0,
      }),
      amount:
        state.resourcePools?.device_stock !== undefined
          ? state.resourcePools.device_stock.amount
          : prev.explosiv.weaponsStock,
    },
    fuel_reserve: {
      ...(basePools.fuel_reserve ?? {
        poolId: 'fuel_reserve',
        amount: 0,
        dailyProduced: 0,
        dailyConvertedOrConsumed: 0,
        dailyCapacity: 0,
        peakAmount: 0,
        bottleneckRatio: 0,
      }),
      amount:
        state.resourcePools?.fuel_reserve !== undefined
          ? state.resourcePools.fuel_reserve.amount
          : prev.pyro.fuelStockLiters,
    },
  };

  // Run the 100% domain-free primitive engine tick
  const prim = evaluateBehaviorPrimitivesTick({
    ...state,
    resourcePools: hydratedPools,
  });

  const extraExposureSpikeByFacility: Record<string, number> = {};
  let extraEurDelta = round2(prim.convertedCashEur + prim.quotaBonusEur);
  let extraFineEur = round2(prim.quotaFineEur);
  let extraPrestigeHit = 0;

  // Local facility sighting scores driven purely by active tags & grid layers
  const hasKitchenSwarmTag =
    !isDomainBlockedByGate(state, 'biologie') && (activeTags['ratten_kueche'] ?? 0) > 0;
  const stealthTagCount = activeTags['tarnung'] ?? 0;
  const mediaTagCount = activeTags['medien_kontrolle'] ?? 0;
  const sightingDamping =
    (stealthTagCount > 0 ? 0.56 : 1.0) * (mediaTagCount > 0 ? 0.55 : 1.0);

  let activeRatFacilities = 0;
  let ratScandalsTriggered = prev.biology.ratScandalsTriggered;
  let maxLocalSighting = 0;
  let scandalsToday = 0;

  const updatedFacilities: PlacedFacility[] = state.placedFacilities.map((fac) => {
    if (fac.role === 'satellite') return fac;
    let sighting = fac.sightingScore ?? 0;
    if (hasKitchenSwarmTag) {
      activeRatFacilities += 1;
      const idx = getCellIndex(fac.gx, fac.gy);
      const authCtrl = grid.authorityControl[idx] / 100;
      const eco = grid.ecosystem[idx] / 100;
      sighting += (0.35 + authCtrl * 1.15 + eco * 0.45) * sightingDamping;
      if (sighting >= 100) {
        sighting = 28;
        if (scandalsToday < 1) {
          scandalsToday += 1;
          ratScandalsTriggered += 1;
          extraExposureSpikeByFacility[fac.id] = 28;
          extraFineEur = round2(extraFineEur + Math.max(450, Math.round(fac.dailyProfitEur * 0.85)));
          extraPrestigeHit += 5;
          const customName = state.facilityNames?.[fac.id]?.trim();
          const tierLabel = FACILITY_TIER_LABELS[fac.tierKey] ?? 'Filiale';
          const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
          const siteLabel = customName || `${tierLabel} in ${regionName}`;
          bonusNews.push({
            id: `news_sighting_${fac.id}_${state.day}`,
            day: state.day,
            headline: `Hygiene-Eklat (${siteLabel}): Amtsärzte verhängen Sofortauflagen.`,
            category: 'crisis',
            regionId: fac.regionId,
          });
        }
      }
    } else if (sighting > 0) {
      sighting = Math.max(0, sighting - 1.5);
    }

    const rounded = round2(clamp(sighting, 0, 100));
    if (rounded > maxLocalSighting) maxLocalSighting = rounded;
    return rounded === fac.sightingScore ? fac : { ...fac, sightingScore: rounded };
  });

  // Follower network regional projection (respects declined/blocked gate strictly!)
  const followerActive =
    !isDomainBlockedByGate(state, 'guru') &&
    ((activeTags['kult_hingabe'] ?? 0) > 0 ||
      updatedFacilities.some((f) => f.role === 'temple'));
  const regionCultUpdates: Record<string, number> = {};
  let totalFollowers = 0;
  let dropoutPressure = followerActive ? prev.guru.dropoutPressure : 0;
  let dailyDonationEur = 0;

  if (followerActive) {
    const templeCount = updatedFacilities.filter((f) => f.role === 'temple').length;
    const convRate = 0.0026 + templeCount * 0.0012;
    for (const [rId, rs] of Object.entries(state.regions)) {
      const prevCult = rs.cultFollowers ?? 0;
      const gained = rs.dailyPortions * convRate;
      const loss = prevCult * (dropoutPressure / 100) * 0.012;
      const nextCult = Math.max(0, Math.round(prevCult + gained - loss));
      regionCultUpdates[rId] = nextCult;
      totalFollowers += nextCult;
    }
    const hasRelShield = (activeTags['religionsschutz'] ?? 0) > 0;
    dailyDonationEur = round2(totalFollowers * (0.14 + (hasRelShield ? 0.06 : 0)));
    extraEurDelta = round2(extraEurDelta + dailyDonationEur);

    const maxExposure = state.equilibrium?.oversight?.maxSiteExposure ?? 0;
    const dpDelta =
      (totalFollowers > 800 ? 0.5 : 0.18) +
      (maxExposure >= 58 ? 0.45 : 0) -
      (hasRelShield ? 0.55 : 0) -
      (mediaTagCount > 0 ? 0.4 : 0) -
      Math.min(0.9, templeCount * 0.25);
    dropoutPressure = round2(clamp(dropoutPressure + dpDelta, 0, 100));
    if (prim.resourcePools.follower_network) {
      prim.resourcePools.follower_network.amount = totalFollowers;
    }
  } else {
    for (const rId of Object.keys(state.regions)) {
      regionCultUpdates[rId] = 0;
    }
    if (prim.resourcePools.follower_network) {
      prim.resourcePools.follower_network.amount = 0;
    }
  }

  // Smelting chain coupling on generic pools (raw_ore -> refined_steel -> device_stock)
  const orePool = prim.resourcePools.raw_ore;
  const steelPool = prim.resourcePools.refined_steel;
  const devicePool = prim.resourcePools.device_stock;
  if (orePool && steelPool && steelPool.dailyProduced > 0) {
    const maxFromOre = round2(Math.min(steelPool.dailyProduced, orePool.amount / 1.2));
    const oreUsed = round2(maxFromOre * 1.2);
    orePool.amount = round2(Math.max(0, orePool.amount - oreUsed));
    const diff = steelPool.dailyProduced - maxFromOre;
    if (diff > 0) {
      steelPool.amount = round2(Math.max(0, steelPool.amount - diff));
      steelPool.dailyProduced = maxFromOre;
    }
  }
  if (steelPool && devicePool && devicePool.dailyProduced > 0) {
    const maxDevices = round2(Math.min(devicePool.dailyProduced, steelPool.amount));
    steelPool.amount = round2(Math.max(0, steelPool.amount - maxDevices));
    const diff = devicePool.dailyProduced - maxDevices;
    if (diff > 0) {
      devicePool.amount = round2(Math.max(0, devicePool.amount - diff));
      devicePool.dailyProduced = maxDevices;
    }
  }

  // Project derived compatibility snapshot onto DomainSubsystemsState
  const shadowPool = prim.resourcePools.shadow_cash;
  const fuelPool = prim.resourcePools.fuel_reserve;
  const orbSlot = prim.slotSummaries.orbital_slots;
  const antFrostActive = prim.climateSlowdownTriggered;
  const frozenAntDays = antFrostActive ? prev.biology.frozenAntDays + 1 : prev.biology.frozenAntDays;
  const spaceportCount = updatedFacilities.filter((f) => f.role === 'spaceport').length;
  let launchEffSum = 0;
  for (const f of updatedFacilities) {
    if (f.role === 'spaceport') {
      const orbVal = grid.orbital[getCellIndex(f.gx, f.gy)];
      launchEffSum += clamp(0.52 + (orbVal / 100) * 0.48, 0.52, 1.0);
    }
  }
  const hasArcticTag = (activeTags['eis_schmelze'] ?? 0) > 0;
  const arcticMeltPct = hasArcticTag
    ? round2(clamp((prev.pyro?.arcticMeltPct ?? 0) + 1.2, 0, 100))
    : prev.pyro?.arcticMeltPct ?? 0;

  return {
    domainSystems: {
      mafia: {
        dirtyEur: shadowPool?.amount ?? 0,
        launderingCapacityPerDay: shadowPool?.dailyCapacity ?? 0,
        dailyLaunderedEur: shadowPool?.dailyConvertedOrConsumed ?? 0,
        dailyDirtyIncomeEur: shadowPool?.dailyProduced ?? 0,
        dailyTributeEur: prim.revenueDrainEur,
        totalLaunderedEur: round2(
          prev.mafia.totalLaunderedEur + (shadowPool?.dailyConvertedOrConsumed ?? 0)
        ),
        peakDirtyEur: Math.max(prev.mafia.peakDirtyEur, shadowPool?.peakAmount ?? 0),
      },
      biology: {
        activeRatFacilities,
        ratScandalsTriggered,
        antThroughputFactor: prim.logisticsThroughputFactor,
        frozenAntDays,
        maxLocalSighting,
      },
      military: {
        activeContract: prim.quotaSummary.active,
        dailyQuotaLiters: prim.quotaSummary.dailyQuota,
        dailyDeliveredLiters: prim.quotaSummary.dailyDelivered,
        missedQuotaDays: prim.quotaSummary.missedToday
          ? prev.military.missedQuotaDays + 1
          : prev.military.missedQuotaDays,
        contractIncomeEur: prim.quotaBonusEur,
      },
      guru: {
        cultFollowers: totalFollowers,
        dailyDonationEur,
        dropoutPressure,
      },
      space: {
        orbitalSlotsUsed: orbSlot?.used ?? updatedFacilities.filter((f) => f.role === 'satellite').length,
        orbitalSlotsMax: orbSlot?.max ?? 2 + spaceportCount * 2,
        spaceportCount,
        avgLaunchEfficiency: spaceportCount > 0 ? round2(launchEffSum / spaceportCount) : 0.75,
        rocketsLaunched:
          (activeTags['orbital_logistik'] ?? 0) > 0
            ? prev.space.rocketsLaunched + Math.max(1, spaceportCount)
            : prev.space.rocketsLaunched,
      },
      pyro: {
        flammabilityRating: state.physics.flammability ?? 0,
        fuelStockLiters: Math.round(fuelPool?.amount ?? 0),
        dailyFuelProducedLiters: Math.round(fuelPool?.dailyProduced ?? 0),
        arcticMeltPct,
        rocketFuelActive:
          (activeTags['pyro_treibstoff'] ?? 0) > 0 && (activeTags['orbital_logistik'] ?? 0) > 0,
        fireIncidents: prev.pyro?.fireIncidents ?? 0,
      },
      explosiv: {
        oreTons: orePool?.amount ?? 0,
        dailyOreMined: orePool?.dailyProduced ?? 0,
        steelTons: steelPool?.amount ?? 0,
        dailySteelSmelted: steelPool?.dailyProduced ?? 0,
        weaponsStock: devicePool?.amount ?? 0,
        dailyWeaponsProduced: devicePool?.dailyProduced ?? 0,
        robotsActive:
          (activeTags['robotik'] ?? 0) > 0
            ? Math.min(500, Math.floor((steelPool?.amount ?? 0) * 0.8 + updatedFacilities.length))
            : prev.explosiv?.robotsActive ?? 0,
        coupsExecuted: prev.explosiv?.coupsExecuted ?? 0,
        embargoCount: prev.explosiv?.embargoCount ?? 0,
      },
    },
    resourcePools: prim.resourcePools,
    primitiveEval: prim,
    primitiveFindings: prim.primitiveFindings,
    placedFacilities: updatedFacilities,
    regionCultUpdates,
    bonusNews,
    extraExposureSpikeByFacility,
    extraEurDelta: round2(extraEurDelta),
    extraFineEur: round2(extraFineEur),
    extraPrestigeHit: round2(extraPrestigeHit),
    antFrostActive,
  };
}

export function canExecuteRegionalCoup(
  state: GameState,
  regionId: string
): { allowed: boolean; reason?: string } {
  const rs = state.regions[regionId];
  if (!rs) return { allowed: false, reason: 'Region unbekannt.' };
  if (rs.regimeStatus === 'coup') return { allowed: false, reason: 'Bereits ein Sonderprotektorat.' };
  if (!state.unlockedNodes.includes('spc_exp_putsch')) {
    return { allowed: false, reason: 'Erfordert entsprechende Sondervollmacht.' };
  }
  const deviceStock =
    state.resourcePools?.device_stock?.amount ?? state.domainSystems?.explosiv?.weaponsStock ?? 0;
  if (deviceStock < 25) {
    return { allowed: false, reason: 'Mindestens 25 Sondergerät-Einheiten im Bestand benötigt.' };
  }
  const hasLocalPresence = state.placedFacilities.some(
    (f) =>
      f.regionId === regionId &&
      (f.role === 'military' || f.role === 'temple' || f.role === 'launder' || f.role === 'armory')
  );
  const followers =
    state.resourcePools?.follower_network?.amount ?? state.domainSystems?.guru?.cultFollowers ?? 0;
  if (!hasLocalPresence && followers < 2500) {
    return { allowed: false, reason: 'Benötigt operative Sonderinfrastruktur in der Zielregion.' };
  }
  return { allowed: true };
}
