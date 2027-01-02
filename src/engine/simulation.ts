import { NODE_MAP, REGION_MAP, REGIONS, STARTER_PATH_IDS, UPGRADE_PATHS } from '../data';
import {
  canExecuteRegionalCoup,
  createInitialDomainSubsystems,
  updateDomainSubsystems,
} from './domainSystems';
import { computeRegionAndGlobalEconomy, recomputeRegionConnections } from './economy';
import {
  composeMilestoneStoryItem,
  composeSynergyStoryItem,
  enqueueStoryItems as enqueueStoryItemsArray,
  eventToStoryItem,
  formatRevenueEur,
} from './eventComposer';
import {
  applyEventOption,
  createInitialPressures,
  evaluateAchievements,
  evaluateStateDrivenEvents,
  getContextNewsForTick,
} from './eventEngine';
import { chooseBestRoute, runAutoExpansion, setRegionPriceMultiplier } from './expansion';
import {
  assignFacilitySpecialization,
  demolishFacility,
  executeInfLobbying,
  installFacilityModule,
  removeFacilityModule,
  renameFacility,
  toggleAutoExpansionPaused,
  upgradeFacilityTier,
  upgradeFacilitiesBulkInRegion,
  rollOutLaunderingNetwork,
  pruneIdleHubs,
  pruneExcessLaunderers,
} from './facilityManagement';
import {
  aggregateModifiers,
  checkAndUnlockPaths,
  checkNodePurchase,
  getDominantDomain,
  getEffectiveNodeCost,
} from './gearEngine';
import { HEX_MAX_LOD, hexToLonLat, lonLatToHex } from './hexGrid';
import { gridToLonLat, lonLatToGrid } from './mapProjection';
import { computeSoupPhysics } from './physics';
import {
  applyAsymmetricEma,
  buildCausalAuditFindings,
  createInitialEquilibriumState,
  createInitialResourcePools,
  getPoolCostAllowanceForNode,
} from './primitiveEngine';
import { evaluateSynergies } from './synergyEngine';
import { createInitialCharacters } from './characterEngine';
import {
  createInitialGovernanceState,
  evaluateSpatialOversightTick,
  resolveEnforcementDirective,
  startGovernanceMeasure,
  tickGovernanceState,
  triggerAuthorityCrackdown,
} from './chaosEngine';
import { computeComboLabState, createInitialComboLab } from './comboLabEngine';
import { createInitialMissionSystem, tickMissionSystem } from './missionEngine';
import { createInitialSandboxEnginesState, tickSandboxEngines } from './sandboxEngine';
import {
  createInitialAlmanac,
  createInitialComedyDirector,
  tickReviewAndPress,
} from './reviewPressEngine';
import {
  createInitialTelemetry,
  recordTelemetryAction,
  recordTelemetryPopup,
  recordTelemetrySnapshotIfDue,
  updateTelemetryDiagnostics,
} from './telemetryLogger';
import {
  GRID_H,
  GRID_W,
  canBuildOnCell,
  findBestBuildCellInRegion,
  getNearestRegionId,
  getRegionAvgOre,
  getSeasonInfo,
} from './worldGrid';
import {
  DIFFICULTY_CONFIG,
  DOMAIN_META,
  type DailyFinanceReport,
  type DifficultyId,
  type GameState,
  type NewsItem,
  type PlacedFacility,
  type RegionState,
  type SandboxMood,
  type StartScenarioId,
  type StoryModalItem,
  type SynergyDef,
} from '../types/game';

export {
  applyEventOption,
  assignFacilitySpecialization,
  demolishFacility,
  executeInfLobbying,
  installFacilityModule,
  removeFacilityModule,
  renameFacility,
  setRegionPriceMultiplier,
  toggleAutoExpansionPaused,
  upgradeFacilityTier,
  upgradeFacilitiesBulkInRegion,
  rollOutLaunderingNetwork,
  pruneIdleHubs,
  pruneExcessLaunderers,
};
export const setRegionPrice = setRegionPriceMultiplier;

export function startPreventionMeasure(
  state: GameState,
  measureId: Parameters<typeof startGovernanceMeasure>[1]
): ReturnType<typeof startGovernanceMeasure> {
  const res = startGovernanceMeasure(state, measureId);
  if (!res.ok) return res;
  const recomputed = recomputeDerivedState(res.state, false);
  return {
    ok: true,
    state: {
      ...recomputed,
      auditFindings: buildCausalAuditFindings(recomputed),
    },
  };
}

export function resolveEnforcementNotice(
  state: GameState,
  directiveId: string
): ReturnType<typeof resolveEnforcementDirective> {
  const res = resolveEnforcementDirective(state, directiveId);
  const recomputed = recomputeDerivedState(res.state, false);
  return {
    ...res,
    state: {
      ...recomputed,
      auditFindings: buildCausalAuditFindings(recomputed),
    },
  };
}

const STARTER_NODES = ['rez_gemuesebruehe', 'inf_stand'];
const MAX_NEWS_ITEMS = 120;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function createInitialRegions(): Record<string, RegionState> {
  const map: Record<string, RegionState> = {};
  for (const r of REGIONS) {
    map[r.id] = {
      id: r.id,
      marketShare: 0,
      facilities: [],
      isBlocked: false,
      blockadeDaysLeft: 0,
      connectedFromId: null,
      activeRouteType: null,
      spoilageRate: 0,
      effectiveDeliveryDays: 0,
      climatePenalty: 0,
      dailyRevenueEur: 0,
      dailyUpkeepEur: 0,
      dailyProfitEur: 0,
      dailyPortions: 0,
      autoProgress: 0,
      warningLevel: 'none',
      milestoneClaimable: false,
      priceMultiplier: 1.0,
      dynamicCompetitionBonus: 0,
      localInflationMult: 1.0,
      cannibalizationPct: 0,
      hubSupplyRatio: 1.0,
      cultFollowers: 0,
      regimeStatus: 'normal',
      oreDeposit: getRegionAvgOre(r.id),
    };
  }
  return map;
}

function createEmptyFinance(): DailyFinanceReport {
  const season = getSeasonInfo(1);
  return {
    grossRevenueEur: 0,
    spoilageLossEur: 0,
    netRevenueEur: 0,
    rentEur: 0,
    staffEur: 0,
    logisticsEur: 0,
    totalCostsEur: 0,
    netProfitEur: 0,
    totalPortions: 0,
    avgSpoilageRate: 0,
    rndGain: 0,
    infGain: 0,
    activeRegions: 0,
    totalFacilities: 0,
    ingredientsEur: 0,
    tributeEur: 0,
    cannibalizationPct: 0,
    profitMarginPct: 0,
    avgHubUtilizationPct: 0,
    undersuppliedCount: 0,
    dirtyIncomeEur: 0,
    launderedEur: 0,
    oversightFinesEur: 0,
    overdraftInterestEur: 0,
    seasonLabel: `${season.monthName} · ${season.seasonLabel}`,
    monthIndex: season.monthIndex,
  };
}

function mergeNews(existing: NewsItem[], incoming: NewsItem[]): NewsItem[] {
  if (incoming.length === 0) return existing;
  const seen = new Set<string>();
  const combined: NewsItem[] = [];
  for (const item of [...incoming, ...existing]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
    if (combined.length >= MAX_NEWS_ITEMS) break;
  }
  return combined;
}

export function enqueueStoryItems(state: GameState, items: StoryModalItem[]): GameState {
  if (items.length === 0) return state;
  const nextQueue = enqueueStoryItemsArray(state.storyQueue ?? [], items);
  if (nextQueue === state.storyQueue) return state;
  const frontEvent = nextQueue[0]?.event ?? null;
  return {
    ...state,
    storyQueue: nextQueue,
    activeEvent: frontEvent,
  };
}

export function dismissStoryModal(state: GameState): GameState {
  const queue = state.storyQueue ?? [];
  if (queue.length === 0) {
    return state;
  }
  const front = queue[0];
  // Only shift non-event items (events must be resolved via resolveActiveEvent)
  if (front.event) {
    return state;
  }
  const nextQueue = queue.slice(1);
  const nextActiveEvent = nextQueue[0]?.event ?? null;
  return {
    ...state,
    storyQueue: nextQueue,
    activeEvent: nextActiveEvent,
  };
}

export function dismissPathReveal(state: GameState): GameState {
  const list = state.pendingPathReveals ?? [];
  if (list.length === 0) return state;
  return {
    ...state,
    pendingPathReveals: list.slice(1),
  };
}

export function toggleMilestonePopups(state: GameState): GameState {
  return {
    ...state,
    milestonePopupsEnabled: !(state.milestonePopupsEnabled ?? true),
  };
}

function recomputeDerivedState(state: GameState, advanceShare = false): GameState {
  const physics = computeSoupPhysics(state.unlockedNodes);
  const synergies = evaluateSynergies(state.unlockedNodes);
  const mods = aggregateModifiers(state.unlockedNodes, synergies);
  const activeSynergies = synergies.map((s) => s.id);

  const reconnectedRegions = recomputeRegionConnections(
    state.regions,
    state.hqRegionId,
    (fromId, toId) => chooseBestRoute(fromId, toId, state.unlockedNodes, mods, physics)
  );

  const draft: GameState = {
    ...state,
    physics,
    mods,
    activeSynergies,
    regions: reconnectedRegions,
  };

  const econ = computeRegionAndGlobalEconomy(draft, advanceShare);
  return {
    ...draft,
    regions: econ.regions,
    placedFacilities: econ.placedFacilities,
    finance: econ.finance,
    globalMarketShare: econ.globalMarketShare,
  };
}

export function createNewGameState(
  companyName = 'Suppe Inc.',
  difficulty: DifficultyId = 'standard',
  sandboxMood: SandboxMood = 'freies_imperium',
  startScenario: StartScenarioId = 'bodenstaendig'
): GameState {
  const diff = DIFFICULTY_CONFIG[difficulty] ?? DIFFICULTY_CONFIG.standard;
  const unlockedNodes = [...STARTER_NODES];
  const physics = computeSoupPhysics(unlockedNodes);
  const synergies = evaluateSynergies(unlockedNodes);
  const mods = aggregateModifiers(unlockedNodes, synergies);
  const dominantDomain = getDominantDomain(unlockedNodes);
  const cleanName = companyName.trim() || 'Suppe Inc.';

  const isChaosKessel = sandboxMood === 'chaos_kessel';
  const discoveredSecrets: GameState['discoveredSecrets'] = isChaosKessel
    ? ['militaer', 'mafia', 'biologie', 'guru', 'raumfahrt', 'pyro', 'explosiv', 'tiefsee', 'tech', 'medien']
    : startScenario === 'groenland'
    ? ['pyro']
    : startScenario === 'kellerkueche'
    ? ['biologie']
    : [];

  const unlockedPaths: string[] = isChaosKessel
    ? UPGRADE_PATHS.map((p) => p.id)
    : startScenario === 'groenland'
    ? Array.from(new Set([...STARTER_PATH_IDS, 'path_pyro']))
    : startScenario === 'kellerkueche'
    ? Array.from(new Set([...STARTER_PATH_IDS, 'path_rats', 'path_swarm']))
    : [...STARTER_PATH_IDS];

  const characters = createInitialCharacters();
  if (startScenario === 'kellerkueche') {
    characters.remington = {
      ...characters.remington,
      relation: 42,
      mood: 'wohlgesonnen',
    };
  }

  const startEur =
    diff.startEur + (isChaosKessel ? 35000 : 0) + (startScenario === 'groenland' ? 6000 : 0);
  const startRnd = diff.startRnd + (isChaosKessel ? 60 : 0);
  const startInf = diff.startInf + (isChaosKessel ? 35 : 0);

  return {
    version: 5,
    gameMode: 'standard',
    phase: 'select_hq',
    companyName: cleanName,
    effectiveCompanyName: cleanName,
    difficulty,
    sandboxMood,
    startScenario,
    day: 0,
    speed: 0,
    hqRegionId: null,

    eur: startEur,
    rnd: startRnd,
    inf: startInf,

    globalMarketShare: 0,
    authoritiesLevel: 0,

    unlockedNodes,
    unlockedEventGates: [],
    discoveredSecrets,
    declinedSecrets: [],
    activeSynergies: synergies.map((s) => s.id),
    unlockedAchievements: [],

    unlockedPaths,
    seenPathPopups: [...unlockedPaths],
    pendingPathReveals: [],
    storyFlags: [],
    storyMemory: [],
    eventEscalation: {},
    consecutiveLossDays: 0,

    regions: createInitialRegions(),
    placedFacilities: [],
    nextFacilitySeq: 1,
    domainSystems: createInitialDomainSubsystems(),
    pressures: createInitialPressures(),
    physics,
    mods,
    finance: createEmptyFinance(),
    telemetry: createInitialTelemetry(),

    causalQueue: [],
    activeEvent: null,
    pendingEvents: [],
    storyQueue: [],
    revealedHiddenIslands: [],
    branchDecisionCounts: {},
    milestonePopupsEnabled: true,
    recentSynergyBanner: null,
    eventHistory: [],
    resolvedOneTimeEvents: [],

    missions: createInitialMissionSystem(),
    comboLab: createInitialComboLab(),
    characters,
    activeChaosArc: null,
    chaosHistory: [],
    reviews: [],
    almanac: createInitialAlmanac(),
    comedyDirector: createInitialComedyDirector(),
    facilityNames: {},
    facilityGimmicks: {},
    secretMilestonesShown: [],
    globalVictoryReached: false,
    pressureSignalStage: {},

    resourcePools: createInitialResourcePools(),
    auditFindings: [],
    governance: createInitialGovernanceState(),
    equilibrium: createInitialEquilibriumState(),
    eventLatches: {},
    lockedExclusiveGroups: {},
    blockedFlags: [],
    activeEnforcementNotice: null,

    news: [
      {
        id: 'news_init_0',
        day: 0,
        headline: `${cleanName} gegründet: Wähle einen Land-Standort für den ersten Suppenstand.`,
        category: 'info',
      },
    ],
    selectedFacilityTierKey: null,
    autoExpansionPaused: false,
    lastLobbyDay: undefined,
    stats: {
      peakDailyProfit: 0,
      peakDailyRevenue: 0,
      totalRevenueEur: 0,
      cumulativeGrossRevenueEur: 0,
      cumulativePortions: 0,
      totalFacilitiesBuilt: 0,
      crisesMitigated: 0,
      eventsResolved: 0,
      synergiesTriggered: synergies.length,
      dominantDomain,
      daysToHalfWorld: null,
    },
  };
}

export function selectHqAtCell(
  state: GameState,
  gx: number,
  gy: number,
  exactLonLat?: { lon: number; lat: number }
): GameState {
  const cellValid = canBuildOnCell(gx, gy, 'retail', state.unlockedNodes, exactLonLat);
  const regionId = getNearestRegionId(gx, gy);
  const region = REGION_MAP[regionId];
  if (!region) return state;

  const targetCell = cellValid.valid
    ? { gx, gy }
    : findBestBuildCellInRegion(regionId, [], 'retail', state.unlockedNodes);
  const fallbackLL = gridToLonLat(targetCell.gx, targetCell.gy, GRID_W, GRID_H);
  const resolvedLonLat = cellValid.valid && exactLonLat ? exactLonLat : fallbackLL;
  const hqHex = lonLatToHex(resolvedLonLat.lon, resolvedLonLat.lat, HEX_MAX_LOD);
  const centeredLL = hexToLonLat(hqHex.col, hqHex.row, HEX_MAX_LOD);
  const syncedCell = lonLatToGrid(centeredLL.lon, centeredLL.lat, GRID_W, GRID_H);
  const hqLon = centeredLL.lon;
  const hqLat = centeredLL.lat;

  const prevRegion = state.regions[regionId];
  const hqFacility: PlacedFacility = {
    id: `fac_${state.nextFacilitySeq}`,
    tierKey: 'stand',
    role: 'retail',
    gx: syncedCell.gx,
    gy: syncedCell.gy,
    lon: hqLon,
    lat: hqLat,
    hexCol: hqHex.col,
    hexRow: hqHex.row,
    regionId,
    builtDay: 1,
    isAuto: false,
    hubId: null,
    supplyRatio: 1,
    utilization: 0.78,
    cannibalizationPct: 0,
    dailyProfitEur: 0,
    dailyPortions: 0,
    dailySpoilageRate: 0,
    deliveryDays: 0.5,
    sightingScore: 0,
    exposureScore: 0,
    citationDays: 0,
    dailyFineEur: 0,
  };

  const updatedRegions: Record<string, RegionState> = {
    ...state.regions,
    [regionId]: {
      ...prevRegion,
      facilities: [{ tierKey: 'stand', count: 1 }],
      connectedFromId: null,
      activeRouteType: 'land',
      effectiveDeliveryDays: 0.5,
      marketShare: Math.max(prevRegion.marketShare, 0.5),
    },
  };

  const draft: GameState = {
    ...state,
    phase: 'playing',
    day: 1,
    speed: 1,
    hqRegionId: regionId,
    regions: updatedRegions,
    placedFacilities: [hqFacility],
    nextFacilitySeq: state.nextFacilitySeq + 1,
    selectedFacilityTierKey: null,
    stats: {
      ...state.stats,
      totalFacilitiesBuilt: Math.max(1, state.stats.totalFacilitiesBuilt + 1),
    },
  };

  const recomputed = recomputeDerivedState(draft, false);
  const startNews: NewsItem = {
    id: `news_hq_${regionId}`,
    day: 1,
    headline: `Erster Suppenstand in ${region.name} (${syncedCell.gx},${syncedCell.gy}) eröffnet! Der Kessel dampft.`,
    category: 'milestone',
    regionId,
  };

  const achResult = evaluateAchievements(recomputed);
  let finalState: GameState = {
    ...recomputed,
    unlockedAchievements: Array.from(
      new Set([...recomputed.unlockedAchievements, ...achResult.newlyUnlocked.map((a) => a.id)])
    ),
    news: mergeNews(recomputed.news, [startNews, ...achResult.news]),
  };

  const withAct = recordTelemetryAction(
    finalState,
    'SYSTEM',
    `HQ in ${region.name} (${syncedCell.gx},${syncedCell.gy}) gegründet.`
  );
  finalState = { ...finalState, telemetry: withAct };
  finalState = {
    ...finalState,
    telemetry: recordTelemetrySnapshotIfDue(finalState, true),
  };

  return finalState;
}

export function selectHqRegion(state: GameState, regionId: string): GameState {
  const region = REGION_MAP[regionId];
  if (!region) {
    return state;
  }
  const bestCell = findBestBuildCellInRegion(regionId, [], 'retail', state.unlockedNodes);
  return selectHqAtCell(state, bestCell.gx, bestCell.gy);
}

export function purchaseNode(
  state: GameState,
  nodeId: string
): { ok: boolean; error?: string; state: GameState; newSynergies: SynergyDef[] } {
  const check = checkNodePurchase(state, nodeId);
  if (check.alreadyOwned) {
    return { ok: false, error: 'Bereits freigeschaltet.', state, newSynergies: [] };
  }
  if (check.blockedByFlag) {
    return {
      ok: false,
      error: 'Dieser Zweig wurde durch eine frühere Grundsatzentscheidung verworfen.',
      state,
      newSynergies: [],
    };
  }
  if (check.lockedByPathId) {
    return {
      ok: false,
      error: 'Dieser Entwicklungszweig ist noch nicht freigeschaltet.',
      state,
      newSynergies: [],
    };
  }
  if (check.missingPrereqs.length > 0 || (check.missingUnlockAnyOf?.length ?? 0) > 0) {
    return { ok: false, error: 'Voraussetzungen fehlen.', state, newSynergies: [] };
  }
  if (check.missingCrossTabPrereqs.length > 0) {
    return { ok: false, error: 'Tab-übergreifende Voraussetzung fehlt.', state, newSynergies: [] };
  }
  if (check.missingEventGate) {
    return {
      ok: false,
      error: `Ereignis-Freischaltung benötigt: ${check.missingEventGate}`,
      state,
      newSynergies: [],
    };
  }
  if (
    check.missingResources.eur > 0 ||
    check.missingResources.rnd > 0 ||
    check.missingResources.inf > 0
  ) {
    return { ok: false, error: 'Nicht genügend Ressourcen.', state, newSynergies: [] };
  }

  const node = NODE_MAP[nodeId];
  if (!node) {
    return { ok: false, error: 'Unbekannte Technologie.', state, newSynergies: [] };
  }

  const effectiveCost = check.effectiveCost ?? getEffectiveNodeCost(state, node);
  const poolAllowance = getPoolCostAllowanceForNode(state, node, effectiveCost.eur);
  const fromPool = poolAllowance.usablePoolEur;
  const fromClean = Math.max(0, effectiveCost.eur - fromPool);
  const nextEur = round2(Math.max(0, state.eur - fromClean));

  const basePools = state.resourcePools ?? createInitialResourcePools();
  let nextPools = basePools;
  let nextDirty = state.domainSystems?.mafia?.dirtyEur ?? 0;

  if (poolAllowance.poolId && fromPool > 0) {
    const targetPool = basePools[poolAllowance.poolId];
    const currentAmt =
      targetPool?.amount ??
      (poolAllowance.poolId === 'shadow_cash' ? nextDirty : 0);
    const updatedAmt = round2(Math.max(0, currentAmt - fromPool));
    if (targetPool) {
      nextPools = {
        ...basePools,
        [poolAllowance.poolId]: {
          ...targetPool,
          amount: updatedAmt,
        },
      };
    }
    if (poolAllowance.poolId === 'shadow_cash') {
      nextDirty = updatedAmt;
    }
  }

  const nextLockedExclusiveGroups: Record<string, string> = {};

  const prevExpansionMode = state.mods.expansionMode;
  const prevSynergyIds = new Set(state.activeSynergies);
  const nextUnlocked = [...state.unlockedNodes, nodeId];
  const nextSynergies = evaluateSynergies(nextUnlocked);
  const newSynergies = nextSynergies.filter((s) => !prevSynergyIds.has(s.id));

  const incomingNews: NewsItem[] = [];
  for (const syn of newSynergies) {
    incomingNews.push({
      id: `news_syn_${syn.id}_${state.day}`,
      day: state.day,
      headline: `SYNERGIE: ${syn.name} — ${syn.newsHeadline}`,
      category: 'synergy',
    });
  }

  if (node.domain !== 'gastro') {
    const domMeta = DOMAIN_META[node.domain];
    incomingNews.push({
      id: `news_node_${node.id}_${state.day}`,
      day: state.day,
      headline: `${domMeta.short}: ${node.name} in Betrieb genommen.`,
      category: 'domain',
    });
  }

  const latestSyn = newSynergies.length > 0 ? newSynergies[newSynergies.length - 1] : null;

  const draft: GameState = {
    ...state,
    eur: nextEur,
    rnd: round2(Math.max(0, state.rnd - effectiveCost.rnd)),
    inf: round2(Math.max(0, state.inf - effectiveCost.inf)),
    resourcePools: nextPools,
    lockedExclusiveGroups: nextLockedExclusiveGroups,
    domainSystems: {
      ...state.domainSystems,
      mafia: {
        ...state.domainSystems.mafia,
        dirtyEur: nextDirty,
      },
    },
    unlockedNodes: nextUnlocked,
    recentSynergyBanner: latestSyn
      ? {
          id: latestSyn.id,
          name: latestSyn.name,
          desc: latestSyn.desc,
          day: state.day,
        }
      : state.recentSynergyBanner,
    stats: {
      ...state.stats,
      synergiesTriggered: state.stats.synergiesTriggered + newSynergies.length,
      dominantDomain: getDominantDomain(nextUnlocked),
    },
  };

  const recomputed = recomputeDerivedState(draft, false);
  const refreshedAudit = buildCausalAuditFindings(recomputed);
  const achResult = evaluateAchievements(recomputed);

  let nextTelemetry = updateTelemetryDiagnostics(recomputed, {
    domain: node.domain,
    eur: effectiveCost.eur,
  });
  let tempState: GameState = { ...recomputed, auditFindings: refreshedAudit, telemetry: nextTelemetry };
  nextTelemetry = recordTelemetryAction(
    tempState,
    'UNLOCK',
    `${node.name} (${node.domain}, ${effectiveCost.eur} €${fromPool > 0 ? ` inkl. ${poolAllowance.poolId}` : ''})`
  );
  nextTelemetry = {
    ...nextTelemetry,
    unlockTimeline: [
      ...(nextTelemetry.unlockTimeline ?? []),
      {
        day: state.day,
        nodeId: node.id,
        domain: node.domain,
        costEur: effectiveCost.eur,
        eurBefore: Math.round(state.eur),
        eurAfter: Math.round(recomputed.eur),
        dailyProfitBefore: Math.round(state.finance.netProfitEur),
        dailyProfitAfter: Math.round(recomputed.finance.netProfitEur),
      },
    ],
  };
  tempState = { ...tempState, telemetry: nextTelemetry };

  for (const syn of newSynergies) {
    nextTelemetry = recordTelemetryAction(tempState, 'SYNERGY', `Symbiose: ${syn.name}`);
    tempState = { ...tempState, telemetry: nextTelemetry };
  }

  if (recomputed.mods.expansionMode !== prevExpansionMode) {
    nextTelemetry = recordTelemetrySnapshotIfDue(tempState, true);
  }

  const synergyStoryItems = newSynergies.map((syn) =>
    composeSynergyStoryItem(recomputed, syn)
  );
  const pathRes = checkAndUnlockPaths(recomputed);
  const existingReveals = recomputed.pendingPathReveals ?? [];
  const nextPendingReveals = [
    ...existingReveals,
    ...pathRes.newReveals.filter((r) => !existingReveals.some((e) => e.id === r.id)),
  ];
  const nextStoryQueue = enqueueStoryItemsArray(recomputed.storyQueue ?? [], synergyStoryItems);
  const nextActiveEvent = nextStoryQueue[0]?.event ?? recomputed.activeEvent;
  const nextSpeed = nextStoryQueue.length > 0 || nextPendingReveals.length > 0 ? 0 : recomputed.speed;

  return {
    ok: true,
    newSynergies,
    state: {
      ...recomputed,
      auditFindings: refreshedAudit,
      speed: nextSpeed,
      activeEvent: nextActiveEvent,
      storyQueue: nextStoryQueue,
      unlockedPaths: pathRes.unlockedPaths,
      seenPathPopups: pathRes.seenPathPopups,
      discoveredSecrets: pathRes.syncedSecrets,
      pendingPathReveals: nextPendingReveals,
      telemetry: nextTelemetry,
      unlockedAchievements: Array.from(
        new Set([...recomputed.unlockedAchievements, ...achResult.newlyUnlocked.map((a) => a.id)])
      ),
      news: mergeNews(recomputed.news, [...incomingNews, ...pathRes.news, ...achResult.news]),
    },
  };
}

export function advanceDay(state: GameState): GameState {
  if (
    state.phase !== 'playing' ||
    state.activeEvent !== null ||
    state.activeEnforcementNotice != null ||
    (state.storyQueue?.length ?? 0) > 0 ||
    (state.pendingPathReveals?.length ?? 0) > 0
  ) {
    return state;
  }

  const prevShare = state.globalMarketShare;

  // 1. Recompute physics, synergies, and modifiers
  const physics = computeSoupPhysics(state.unlockedNodes);
  const synergies = evaluateSynergies(state.unlockedNodes);
  const mods = aggregateModifiers(state.unlockedNodes, synergies);

  // 2. Decrement region blockades & embargoes
  const unblockedNews: NewsItem[] = [];
  const tickedRegions: Record<string, RegionState> = {};
  for (const r of REGIONS) {
    let rs = state.regions[r.id];
    if (rs.isBlocked && rs.blockadeDaysLeft > 0) {
      const nextDays = rs.blockadeDaysLeft - 1;
      const cleared = nextDays <= 0;
      if (cleared) {
        unblockedNews.push({
          id: `news_unblock_${r.id}_${state.day}`,
          day: state.day,
          headline: `Blockade in ${r.name} wurde aufgehoben – Lieferwege wieder offen.`,
          category: 'info',
          regionId: r.id,
        });
      }
      rs = {
        ...rs,
        isBlocked: !cleared,
        blockadeDaysLeft: Math.max(0, nextDays),
      };
    }
    if (rs.regimeStatus === 'embargo' && (rs.embargoDaysLeft ?? 0) > 0) {
      const nextEmb = (rs.embargoDaysLeft ?? 0) - 1;
      rs = {
        ...rs,
        regimeStatus: nextEmb <= 0 ? 'normal' : 'embargo',
        embargoDaysLeft: Math.max(0, nextEmb),
      };
    }
    tickedRegions[r.id] = rs;
  }

  let current: GameState = {
    ...state,
    physics,
    mods,
    activeSynergies: synergies.map((s) => s.id),
    regions: tickedRegions,
  };

  if (current.recentSynergyBanner && current.day - current.recentSynergyBanner.day >= 6) {
    current = { ...current, recentSynergyBanner: null };
  }

  // 3. Auto-expansion (spawns real PlacedFacility pins & hubs when >92% util)
  const expResult = runAutoExpansion(current);
  current = expResult.state;
  const expansionNews: NewsItem[] = [];
  for (const rId of expResult.newRegionIds) {
    const rData = REGION_MAP[rId];
    if (rData) {
      expansionNews.push({
        id: `news_exp_${rId}_${current.day}`,
        day: current.day,
        headline: `Expansion: Erster Außenposten in ${rData.name} eröffnet.`,
        category: 'info',
        regionId: rId,
      });
    }
  }

  // 4a. Tick inertial prevention measures & 30-day probation governance
  const govTick = tickGovernanceState(current);
  const govAdjustedFacilities =
    govTick.sightingReduction > 0
      ? current.placedFacilities.map((f) =>
          (f.sightingScore ?? 0) > 0
            ? { ...f, sightingScore: round2(Math.max(0, f.sightingScore - govTick.sightingReduction)) }
            : f
        )
      : current.placedFacilities;

  current = {
    ...current,
    governance: govTick.governance,
    placedFacilities: govAdjustedFacilities,
  };

  // 4b. Domain-Free Behavior Primitives & Subsystem Compatibility Projection
  const domRes = updateDomainSubsystems(current);
  const updatedRegionsWithCult: Record<string, RegionState> = { ...current.regions };
  for (const [rId, cult] of Object.entries(domRes.regionCultUpdates)) {
    if (updatedRegionsWithCult[rId]) {
      updatedRegionsWithCult[rId] = {
        ...updatedRegionsWithCult[rId],
        cultFollowers: cult,
      };
    }
  }

  // 4c. Proportional Equilibrium Friction with Asymmetric EMA Recovery (instant harm, lagged recovery)
  const prevEq = current.equilibrium ?? createInitialEquilibriumState();
  const ch = domRes.primitiveEval.frictionChannels;
  const trustProtection = clamp(current.mods.trustProtection ?? 0, 0, 0.75);
  const marketResilience = clamp(current.mods.marketResilience ?? 0, 0, 0.75);
  const rawTrustPenalty = clamp(ch.trustPenalty * (1 - trustProtection), 0, 0.55);
  const targetTrustFactor = round2(clamp(1.0 - rawTrustPenalty, 0.45, 1.0));
  const trustFactor = applyAsymmetricEma(
    prevEq.trustFactor,
    targetTrustFactor,
    0.28,
    targetTrustFactor < prevEq.trustFactor,
    0.004
  );
  const competitionFrictionPct = round2(
    clamp(ch.competitionOffset * (1 - marketResilience), 0, 45)
  );
  const opCostSurchargePct = round2(clamp(ch.opCostSurcharge, 0, 0.45));

  const preEconEquilibrium = {
    ...prevEq,
    trustFactor,
    targetTrustFactor,
    competitionFrictionPct,
    opCostSurchargePct,
  };

  current = {
    ...current,
    resourcePools: domRes.resourcePools,
    domainSystems: domRes.domainSystems,
    placedFacilities: domRes.placedFacilities,
    regions: updatedRegionsWithCult,
    equilibrium: preEconEquilibrium,
  };

  // 5. Deep spatial economy & market share growth (applies live trustFactor, competition & opCost friction)
  const econ = computeRegionAndGlobalEconomy(current, true);
  const nextRnd = round2(current.rnd + econ.finance.rndGain);
  const nextInf = round2(current.inf + econ.finance.infGain);

  const daysToHalfWorld =
    current.stats.daysToHalfWorld === null && econ.globalMarketShare >= 50
      ? current.day
      : current.stats.daysToHalfWorld;

  current = {
    ...current,
    regions: econ.regions,
    placedFacilities: econ.placedFacilities,
    finance: econ.finance,
    globalMarketShare: econ.globalMarketShare,
    rnd: nextRnd,
    inf: nextInf,
    stats: {
      ...current.stats,
      peakDailyRevenue: Math.max(current.stats.peakDailyRevenue, econ.finance.netRevenueEur),
      totalRevenueEur: round2(
        (current.stats.totalRevenueEur ?? 0) + Math.max(0, econ.finance.netRevenueEur)
      ),
      cumulativeGrossRevenueEur: round2(
        (current.stats.cumulativeGrossRevenueEur ?? 0) + Math.max(0, econ.finance.grossRevenueEur)
      ),
      cumulativePortions:
        (current.stats.cumulativePortions ?? 0) + Math.max(0, Math.round(econ.finance.totalPortions)),
      dominantDomain: getDominantDomain(current.unlockedNodes),
      daysToHalfWorld,
    },
  };

  // 5b. Spatial Site Oversight (per-facility EMA exposure, edge-hysteresis citations, dual enforcement triggers)
  const oversightRes = evaluateSpatialOversightTick(current, {
    globalSiteExposureAdd: ch.siteExposureAdd,
    extraExposureSpikeByFacility: domRes.extraExposureSpikeByFacility,
    activeMeasureDamping: govTick.authorityDampingDelta,
    probationDampingFactor: govTick.probationDampingFactor,
    sightingReduction: govTick.sightingReduction,
  });

  // 5c. Settle cash flow including non-blocking Ordnungsauflagen, prevention upkeep, and liquidity overdraft
  const oversightFinesEur = round2(oversightRes.oversight.dailyFinesEur + domRes.extraFineEur);
  const preOverdraftNet = round2(
    econ.finance.netProfitEur +
      domRes.extraEurDelta -
      govTick.measureUpkeepEur -
      oversightFinesEur
  );
  const nextConsecutiveLossDays =
    preOverdraftNet < 0 ? (current.consecutiveLossDays ?? 0) + 1 : 0;
  const cashBeforeOverdraft = round2(current.eur + preOverdraftNet);
  const dailyBurn = preOverdraftNet < 0 ? Math.abs(preOverdraftNet) : 0;
  const runwayDays =
    dailyBurn > 0.01 ? round2(Math.max(0, cashBeforeOverdraft) / dailyBurn) : 999;
  const acuteLiquidityStress =
    cashBeforeOverdraft < 0 ||
    (nextConsecutiveLossDays >= 3 && runwayDays < 5 && econ.finance.totalCostsEur > 0);
  const overdraftInterestEur = acuteLiquidityStress
    ? round2(
        Math.min(
          econ.finance.totalCostsEur * 0.01,
          Math.max(0, -cashBeforeOverdraft) * 0.015
        )
      )
    : 0;

  const nextEur = round2(Math.max(0, cashBeforeOverdraft - overdraftInterestEur));
  const finalTotalCostsEur = round2(
    econ.finance.totalCostsEur + oversightFinesEur + overdraftInterestEur
  );
  const finalNetProfitEur = round2(
    econ.finance.netProfitEur - oversightFinesEur - overdraftInterestEur
  );
  const finalFinance: DailyFinanceReport = {
    ...econ.finance,
    oversightFinesEur,
    overdraftInterestEur,
    totalCostsEur: finalTotalCostsEur,
    netProfitEur: finalNetProfitEur,
    profitMarginPct:
      econ.finance.netRevenueEur > 0
        ? round2((finalNetProfitEur / econ.finance.netRevenueEur) * 100)
        : 0,
    dirtyIncomeEur: domRes.domainSystems.mafia.dailyDirtyIncomeEur,
    launderedEur: domRes.domainSystems.mafia.dailyLaunderedEur,
  };

  const nextEquilibrium = {
    ...preEconEquilibrium,
    oversight: oversightRes.oversight,
    liquidityStress: {
      active: acuteLiquidityStress,
      runwayDays,
      dailyOverdraftEur: overdraftInterestEur,
      lossStreakDays: nextConsecutiveLossDays,
    },
  };

  // Compatibility mirror only (telemetry & press flavor read authoritiesLevel)
  const authoritiesMirror = round2(oversightRes.oversight.maxSiteExposure);

  current = {
    ...current,
    eur: nextEur,
    consecutiveLossDays: nextConsecutiveLossDays,
    placedFacilities: oversightRes.placedFacilities,
    finance: finalFinance,
    equilibrium: nextEquilibrium,
    authoritiesLevel: authoritiesMirror,
    stats: {
      ...current.stats,
      peakDailyProfit: Math.max(current.stats.peakDailyProfit, finalNetProfitEur),
    },
  };

  // 6. State-driven events with latch hysteresis (zero 0-100% pressure buckets!)
  const evResult = evaluateStateDrivenEvents(current);
  const nextGates = Array.from(
    new Set([...current.unlockedEventGates, ...evResult.unlockedGates])
  );

  let nextActiveEvent = current.activeEvent;
  let nextPendingEvents = [...current.pendingEvents, ...evResult.triggeredEvents];
  let nextSpeed = current.speed;
  const newStoryItems: StoryModalItem[] = [];
  const nextResolvedOneTime = [...current.resolvedOneTimeEvents];

  // Check newly unlockable modular paths after expansion & revenue update
  const pathRes = checkAndUnlockPaths(current);
  const existingReveals = current.pendingPathReveals ?? [];
  const nextPendingReveals = [
    ...existingReveals,
    ...pathRes.newReveals.filter((r) => !existingReveals.some((e) => e.id === r.id)),
  ];
  if (nextPendingReveals.length > 0) {
    nextSpeed = 0;
  }

  // Check major share & portion milestone popups
  if (current.milestonePopupsEnabled ?? true) {
    for (const threshold of [25, 50, 75]) {
      const msId = `ms_share_${threshold}`;
      if (
        prevShare < threshold &&
        current.globalMarketShare >= threshold &&
        !nextResolvedOneTime.includes(msId)
      ) {
        nextResolvedOneTime.push(msId);
        newStoryItems.push(
          composeMilestoneStoryItem(
            current,
            threshold === 50
              ? 'Halbe Welt löffelt mit'
              : threshold === 75
              ? 'Drei Viertel unter der Kelle'
              : 'Ein Viertel des Weltmarkts',
            `${current.companyName} überschreitet ${threshold} % des globalen Marktes. Die Festkost-Verbände laden zum Krisengipfel – mit lauwarmem Filterkaffee.`,
            `share_${threshold}`,
            `Kumulierter Umsatz: ${formatRevenueEur(current.stats.totalRevenueEur ?? 0)} € · Marktanteil: ${current.globalMarketShare.toFixed(1)} %`
          )
        );
      }
    }

    const portionsMsId = 'ms_1m_portions';
    if (
      current.finance.totalPortions >= 1_000_000 &&
      !nextResolvedOneTime.includes(portionsMsId)
    ) {
      nextResolvedOneTime.push(portionsMsId);
      newStoryItems.push(
        composeMilestoneStoryItem(
          current,
          'Eine Million Portionen an einem Tag',
          `An einem einzigen Tag hat ${current.companyName} über eine Million Schalen ausgegeben. Die Löffelindustrie meldet Lieferschwierigkeiten.`,
          '1m_portions',
          `Tagesabsatz: ${formatRevenueEur(current.finance.totalPortions)} Portionen`
        )
      );
    }
  }

  if (evResult.newStoryItems.length > 0) {
    newStoryItems.push(...evResult.newStoryItems);
  }

  // Enqueue triggered events via the parametric event composer
  for (const ev of evResult.triggeredEvents) {
    newStoryItems.push(eventToStoryItem(current, ev));
  }

  const nextStoryQueue = enqueueStoryItemsArray(current.storyQueue ?? [], newStoryItems);
  if (nextStoryQueue.length > 0) {
    nextActiveEvent = nextStoryQueue[0].event ?? null;
  } else if (!nextActiveEvent && nextPendingEvents.length > 0) {
    nextActiveEvent = nextPendingEvents[0];
    nextPendingEvents = nextPendingEvents.slice(1);
  }

  // Popups are logged ONCE in App.tsx on resolve/dismiss with chosenOptionId and dwellMs (no duplicate open rows!)
  const popupTelemetry = current.telemetry;

  current = {
    ...current,
    pressures: evResult.pressures,
    pressureSignalStage: evResult.pressureSignalStage,
    eventLatches: evResult.eventLatches,
    unlockedEventGates: nextGates,
    causalQueue: evResult.updatedQueue,
    activeEvent: nextActiveEvent,
    pendingEvents: nextPendingEvents,
    storyQueue: nextStoryQueue,
    unlockedPaths: pathRes.unlockedPaths,
    seenPathPopups: pathRes.seenPathPopups,
    discoveredSecrets: pathRes.syncedSecrets,
    pendingPathReveals: nextPendingReveals,
    resolvedOneTimeEvents: nextResolvedOneTime,
    telemetry: popupTelemetry,
    speed: nextSpeed,
  };

  // 6b. Language-free Causal Audit Findings Buffer with explicit origin tags (0 prose strings in tick!)
  current = {
    ...current,
    auditFindings: buildCausalAuditFindings(current, domRes.primitiveFindings),
  };

  // 7. Contextual news & achievements
  const contextNews = getContextNewsForTick(current, prevShare);
  const achResult = evaluateAchievements(current);
  const nextAchievements = Array.from(
    new Set([...current.unlockedAchievements, ...achResult.newlyUnlocked.map((a) => a.id)])
  );
  if (achResult.newlyUnlocked.length > 0) {
    let achTelemetry = current.telemetry;
    for (const ach of achResult.newlyUnlocked) {
      achTelemetry = recordTelemetryPopup(
        { ...current, telemetry: achTelemetry },
        {
          category: 'achievement',
          popupId: ach.id,
          title: ach.title,
          outcomeSummary: ach.desc,
        }
      );
    }
    current = { ...current, telemetry: achTelemetry };
  }

  const incomingNews = [
    ...pathRes.news,
    ...domRes.bonusNews,
    ...evResult.newNews,
    ...achResult.news,
    ...contextNews,
    ...expansionNews,
    ...unblockedNews,
  ];

  // 7b. Tick v4.0 Open-Ended Sandbox Micro-Engines (deterministic)
  const nextComboLab = computeComboLabState(current);
  current = { ...current, comboLab: nextComboLab };

  const missionRes = tickMissionSystem(current);
  current = missionRes.state;
  incomingNews.push(...missionRes.news);

  const pressRes = tickReviewAndPress(current);
  current = { ...current };

  // 7c. Coupled 5-Engine Satire-Sandbox Core (Bipolar Physics, 10 Institutions, oncePerRun)
  const sandboxRes = tickSandboxEngines(current);
  const boundedSandboxCost = Math.min(
    sandboxRes.extraDailyCostEur,
    Math.max(0, current.finance.netProfitEur * 0.14)
  );
  if (sandboxRes.newTickerNews.length > 0) {
    incomingNews.push(...sandboxRes.newTickerNews);
  }
  const mergedStoryQueue =
    sandboxRes.newMilestoneStories.length > 0
      ? enqueueStoryItemsArray(current.storyQueue ?? [], sandboxRes.newMilestoneStories)
      : current.storyQueue ?? [];
  current = {
    ...current,
    sandboxEngines: sandboxRes.sandboxEngines,
    eur: round2(Math.max(0, current.eur - boundedSandboxCost)),
    storyQueue: mergedStoryQueue,
    speed:
      sandboxRes.newMilestoneStories.some((s) => s.id.startsWith('exit_'))
        ? 0
        : current.speed,
  };
  current = {
    ...current,
    reviews: pressRes.reviews,
    almanac: pressRes.almanac,
    comedyDirector: pressRes.comedyDirector,
  };
  incomingNews.push(...pressRes.bonusNews);

  // 8. Open-Ended Sandbox Milestones & Fail-Forward Chaos-Arcs (NO Game Over!)
  const phase: GameState['phase'] = current.phase;
  const endReason = current.endReason;
  let globalVictoryReached = current.globalVictoryReached ?? false;

  if (current.globalMarketShare >= 99.5 && !globalVictoryReached) {
    globalVictoryReached = true;
    const prevAlm = current.almanac ?? createInitialAlmanac();
    current = {
      ...current,
      globalVictoryReached: true,
      almanac: {
        ...prevAlm,
        discoveredTrophies: Array.from(
          new Set([...prevAlm.discoveredTrophies, 'trophy_global_100'])
        ),
        unseenCount: prevAlm.unseenCount + 1,
      },
    };
    incomingNews.push({
      id: `news_victory_${current.day}`,
      day: current.day,
      headline: `SONDERAUSGABE an Tag ${current.day}: ${current.companyName} erreicht ${current.globalMarketShare.toFixed(1)} % Weltmarktanteil – und kocht einfach weiter!`,
      category: 'milestone',
    });
  }

  if (
    oversightRes.enforcementTarget !== null &&
    !current.activeEnforcementNotice &&
    !current.sandboxEngines?.berndCountered &&
    !current.activeChaosArc
  ) {
    const crackRes = triggerAuthorityCrackdown(current, oversightRes.enforcementTarget);
    const postCrackRecomputed = recomputeDerivedState(crackRes.state, false);
    current = {
      ...postCrackRecomputed,
      auditFindings: buildCausalAuditFindings(postCrackRecomputed, domRes.primitiveFindings),
    };
    nextSpeed = 0;
    incomingNews.push(crackRes.news);
  }

  const phaseChanged = phase !== current.phase;

  // 9. Update telemetry diagnostics & 10-day snapshot (force on phase change)
  let nextTelemetry = updateTelemetryDiagnostics({ ...current, phase });
  nextTelemetry = recordTelemetrySnapshotIfDue(
    { ...current, phase, telemetry: nextTelemetry },
    phaseChanged
  );

  return {
    ...current,
    phase,
    globalVictoryReached,
    speed: nextSpeed,
    endReason,
    unlockedAchievements: nextAchievements,
    telemetry: nextTelemetry,
    news: mergeNews(current.news, incomingNews),
    day: current.day + 1,
  };
}

export function resolveActiveEvent(state: GameState, optionId: string): GameState {
  if (!state.activeEvent) {
    return state;
  }

  const eventToResolve = state.activeEvent;
  const chosenOpt = eventToResolve.options.find((o) => o.id === optionId);
  let afterOption = applyEventOption(state, eventToResolve, optionId);
  if (chosenOpt?.effects.startPreventionMeasure) {
    const govRes = startGovernanceMeasure(afterOption, chosenOpt.effects.startPreventionMeasure);
    if (govRes.ok) {
      afterOption = govRes.state;
    }
  }

  const nextStoryQueue = (afterOption.storyQueue ?? []).filter(
    (item) => item.event?.id !== eventToResolve.id
  );
  let nextPending = afterOption.pendingEvents.filter((ev) => ev.id !== eventToResolve.id);
  let nextActiveEvent: GameState['activeEvent'] = null;
  let nextSpeed = afterOption.speed;

  if (nextStoryQueue.length > 0) {
    nextActiveEvent = nextStoryQueue[0].event ?? null;
  } else if (nextPending.length > 0) {
    nextActiveEvent = nextPending[0];
    nextPending = nextPending.slice(1);
  } else {
    nextActiveEvent = null;
  }

  const baseState: GameState = {
    ...afterOption,
    activeEvent: nextActiveEvent,
    pendingEvents: nextPending,
    storyQueue: nextStoryQueue,
    speed: nextSpeed,
    stats: {
      ...afterOption.stats,
      eventsResolved:
        afterOption.stats.eventsResolved > state.stats.eventsResolved
          ? afterOption.stats.eventsResolved
          : state.stats.eventsResolved + 1,
    },
  };

  const recomputed = recomputeDerivedState(baseState, false);
  const pathRes = checkAndUnlockPaths(
    recomputed,
    chosenOpt?.effects.unlockPathId
      ? { pathId: chosenOpt.effects.unlockPathId }
      : undefined
  );
  const existingReveals = recomputed.pendingPathReveals ?? [];
  const nextPendingReveals = [
    ...existingReveals,
    ...pathRes.newReveals.filter((r) => !existingReveals.some((e) => e.id === r.id)),
  ];
  const afterPaths: GameState = {
    ...recomputed,
    unlockedPaths: pathRes.unlockedPaths,
    seenPathPopups: pathRes.seenPathPopups,
    discoveredSecrets: pathRes.syncedSecrets,
    pendingPathReveals: nextPendingReveals,
  };

  const achResult = evaluateAchievements(afterPaths);

  let finalState: GameState = afterPaths;
  const extraNews = [...pathRes.news, ...achResult.news];
  let finalSpeed = pathRes.newReveals.length > 0 ? 0 : afterPaths.speed;

  if (finalState.phase === 'playing') {
    if (finalState.globalMarketShare >= 99.5 && !finalState.globalVictoryReached) {
      const prevAlm = finalState.almanac ?? createInitialAlmanac();
      finalState = {
        ...finalState,
        globalVictoryReached: true,
        almanac: {
          ...prevAlm,
          discoveredTrophies: Array.from(
            new Set([...prevAlm.discoveredTrophies, 'trophy_global_100'])
          ),
          unseenCount: prevAlm.unseenCount + 1,
        },
      };
      extraNews.push({
        id: `news_victory_ev_${finalState.day}`,
        day: finalState.day,
        headline: `SONDERAUSGABE: ${finalState.companyName} erreicht 100 % Marktanteil – und kocht fröhlich weiter!`,
        category: 'milestone',
      });
    }
  }

  return {
    ...finalState,
    speed: finalSpeed,
    unlockedAchievements: Array.from(
      new Set([...finalState.unlockedAchievements, ...achResult.newlyUnlocked.map((a) => a.id)])
    ),
    news: mergeNews(finalState.news, extraNews),
  };
}

export function claimRegionMilestone(state: GameState, regionId: string): GameState {
  const region = REGION_MAP[regionId];
  const rs = state.regions[regionId];
  if (!region || !rs || !rs.milestoneClaimable) {
    return state;
  }

  const isFull = rs.marketShare >= 100;
  const wealthMult = region.wealth === 'high' ? 1.35 : region.wealth === 'medium' ? 1.0 : 0.75;
  const eurBonus = Math.round((isFull ? 550 : 280) * wealthMult);
  const infBonus = isFull ? 16 : 8;

  const newsItem: NewsItem = {
    id: `news_ms_${regionId}_${isFull ? 100 : 50}_${state.day}`,
    day: state.day,
    headline: `Meilenstein ${isFull ? '100%' : '50%'} in ${region.name}: +${eurBonus} € & +${infBonus} INF Bonus!`,
    category: 'milestone',
    regionId,
  };

  return {
    ...state,
    eur: round2(state.eur + eurBonus),
    inf: round2(state.inf + infBonus),
    regions: {
      ...state.regions,
      [regionId]: {
        ...rs,
        milestoneClaimable: false,
      },
    },
    news: mergeNews(state.news, [newsItem]),
  };
}

export function executeRegionalCoup(
  state: GameState,
  regionId: string
): { ok: boolean; error?: string; state: GameState } {
  const check = canExecuteRegionalCoup(state, regionId);
  if (!check.allowed) {
    return { ok: false, error: check.reason ?? 'Putsch derzeit nicht möglich.', state };
  }
  const region = REGION_MAP[regionId];
  if (!region) {
    return { ok: false, error: 'Region unbekannt.', state };
  }

  const nextRegions: Record<string, RegionState> = { ...state.regions };
  // Target becomes Suppen-Protektorat (0% tax/rent/hygiene, resistance 0, fast-food banned!)
  nextRegions[regionId] = {
    ...nextRegions[regionId],
    regimeStatus: 'coup',
    isBlocked: false,
    blockadeDaysLeft: 0,
    embargoDaysLeft: 0,
    marketShare: Math.max(nextRegions[regionId].marketShare, 45),
  };

  // International shockwave: neighboring regions impose embargoes unless already couped
  let newEmbargoes = 0;
  for (const nbId of region.neighbors) {
    const nb = nextRegions[nbId];
    if (nb && nb.regimeStatus === 'normal') {
      nextRegions[nbId] = {
        ...nb,
        regimeStatus: 'embargo',
        embargoDaysLeft: 20,
      };
      newEmbargoes += 1;
    }
  }

  const coupExposureSpike = 20;
  const nextPlacedFacilities = state.placedFacilities.map((f) =>
    f.regionId === regionId
      ? { ...f, exposureScore: 0, citationDays: 0, dailyFineEur: 0 }
      : {
          ...f,
          exposureScore: clamp(round2((f.exposureScore ?? 0) + coupExposureSpike), 0, 100),
        }
  );
  const maxExp = nextPlacedFacilities.reduce((m, f) => Math.max(m, f.exposureScore ?? 0), 0);
  const prevEq = state.equilibrium ?? createInitialEquilibriumState();

  const draft: GameState = {
    ...state,
    regions: nextRegions,
    placedFacilities: nextPlacedFacilities,
    equilibrium: {
      ...prevEq,
      oversight: {
        ...prevEq.oversight,
        maxSiteExposure: maxExp,
      },
    },
    authoritiesLevel: round2(maxExp),
    domainSystems: {
      ...state.domainSystems,
      explosiv: {
        ...state.domainSystems.explosiv,
        weaponsStock: Math.max(0, round2((state.domainSystems.explosiv?.weaponsStock ?? 0) - 25)),
        coupsExecuted: (state.domainSystems.explosiv?.coupsExecuted ?? 0) + 1,
        embargoCount: (state.domainSystems.explosiv?.embargoCount ?? 0) + newEmbargoes,
      },
    },
    news: mergeNews(state.news, [
      {
        id: `news_coup_${regionId}_${state.day}`,
        day: state.day,
        headline: `PUTSCH in ${region.name}! Suppen-Protektorat errichtet – ${newEmbargoes} Nachbarregionen verhängen Handelsembargos.`,
        category: 'crisis',
        regionId,
      },
    ]),
    telemetry: {
      ...recordTelemetryAction(
        state,
        'SYSTEM',
        `COUP ${regionId}: Protektorat errichtet (+${coupExposureSpike} Exponiertheit außerhalb, ${newEmbargoes} Embargos)`
      ),
      authoritiesEventsLast10Days: [
        ...(state.telemetry?.authoritiesEventsLast10Days ?? []).filter((e) => state.day - e.day <= 10),
        { day: state.day, delta: coupExposureSpike },
      ],
    },
  };

  const recomputed = recomputeDerivedState(draft, false);
  return { ok: true, state: recomputed };
}
