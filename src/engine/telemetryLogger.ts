import { FACILITY_TIER_LABELS, FACILITY_TIER_MAP, NODE_MAP, PRESSURE_MAP, REGION_MAP, REGIONS } from '../data';
import { getActiveSpecialDomains } from './domainSystems';
import { getEffectiveUnlockedPaths, getNodeCostWeight } from './gearEngine';
import { getSeasonInfo } from './worldGrid';
import {
  AGB_VERSION,
  APP_VERSION,
  DIFFICULTY_CONFIG,
  type AuthoritiesBreakdown,
  type BalanceFlag,
  type DomainId,
  type GameState,
  type PressureId,
  type RegionMatrixRow,
  type TelemetryActionEntry,
  type TelemetryDiagnostics,
  type TelemetryPopupEntry,
  type TelemetrySnapshot,
  type TelemetryState,
} from '../types/game';

const MAX_ACTION_ENTRIES = 250;
const MAX_POPUP_ENTRIES = 500;
const SNAPSHOT_INTERVAL_DAYS = 10;
const REGION_MATRIX_INTERVAL_DAYS = 30;

const ALL_PRESSURE_IDS: PressureId[] = [
  'hygieneDruck',
  'fahndungsDruck',
  'konkurrenzDruck',
  'kostenDruck',
  'militaerInteresse',
  'raumfahrtInteresse',
  'unterweltAngebot',
  'guruResonanz',
];

const SPECIAL_DOMAIN_IDS: DomainId[] = [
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

const SECRET_DOMAIN_IDS = new Set<DomainId>([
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

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createInitialTelemetry(): TelemetryState {
  return {
    schemaVersion: 6,
    appVersion: APP_VERSION,
    agbVersion: AGB_VERSION,
    snapshots: [],
    last10DaysSnapshots: [],
    actions: [],
    unlockTimeline: [],
    buildTimeline: [],
    eventLedger: [],
    priceChanges: [],
    secretDiscoveries: [],
    regionMatrix: [],
    popupLog: [],
    nextPopupSeq: 1,
    authoritiesEventsLast10Days: [],
    currentLossStreakDays: 0,
    diagnostics: {
      firstPositiveCashflowDay: null,
      snowballDay: null,
      longestLossStreakDays: 0,
      maxIdleCashEur: 0,
      daysTooMuchCash: 0,
      gastroOnlyMaxShare: 0,
      spendByDomain: {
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
      },
      peakSpoilagePct: 0,
      peakCannibalizationPct: 0,
      overloadedHubDays: 0,
      worstRouteLabel: '—',
      peakAuthoritiesLevel: 0,
      daysAbove70Authorities: 0,
      gearCountersUsed: 0,
      standardResponsesUsed: 0,
      flags: [],
    },
  };
}

export function recordTelemetryAction(
  state: GameState,
  kind: TelemetryActionEntry['kind'],
  summary: string
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const nextActions: TelemetryActionEntry[] = [
    ...prev.actions,
    { day: state.day, kind, summary },
  ];
  const trimmed =
    nextActions.length > MAX_ACTION_ENTRIES
      ? nextActions.slice(nextActions.length - MAX_ACTION_ENTRIES)
      : nextActions;

  return {
    ...prev,
    actions: trimmed,
  };
}

export function recordTelemetryPopup(
  state: GameState,
  entry: Omit<TelemetryPopupEntry, 'seq' | 'day'> & { day?: number }
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const prevLog = prev.popupLog ?? [];

  // Update matching open entry in place when recording resolution/dismissal
  // so popups aren't double-counted (once on open, once on close).
  if (entry.chosenOptionId) {
    for (let i = prevLog.length - 1; i >= 0; i--) {
      const existing = prevLog[i];
      if (
        existing.popupId === entry.popupId &&
        existing.category === entry.category &&
        !existing.chosenOptionId
      ) {
        const nextLog = [...prevLog];
        nextLog[i] = {
          ...existing,
          ...entry,
          seq: existing.seq,
          day: existing.day,
          optionsOffered: entry.optionsOffered ?? existing.optionsOffered,
        };
        return {
          ...prev,
          popupLog: nextLog,
          nextPopupSeq: prev.nextPopupSeq ?? prevLog.length + 1,
        };
      }
    }
  }

  const seq = prev.nextPopupSeq ?? prevLog.length + 1;
  const fullEntry: TelemetryPopupEntry = {
    ...entry,
    seq,
    day: entry.day ?? state.day,
  };
  const nextLog = [...prevLog, fullEntry];
  const trimmed =
    nextLog.length > MAX_POPUP_ENTRIES
      ? nextLog.slice(nextLog.length - MAX_POPUP_ENTRIES)
      : nextLog;

  return {
    ...prev,
    popupLog: trimmed,
    nextPopupSeq: seq + 1,
  };
}

export function computeAuthoritiesBreakdown(state: GameState): AuthoritiesBreakdown {
  const diffMult = DIFFICULTY_CONFIG[state.difficulty]?.pressureMult ?? 1.0;

  const pressureContribution = (pid: PressureId): number => {
    const ps = state.pressures[pid];
    if (!ps || ps.value <= 58) return 0;
    const impact = PRESSURE_MAP[pid]?.authoritiesImpact ?? 0.32;
    const scale = ps.value > 75 ? 1.8 : 1.0;
    return round2(impact * scale * diffMult);
  };

  const fromHygiene = pressureContribution('hygieneDruck');
  const fromFahndung = pressureContribution('fahndungsDruck');
  const fromKonkurrenz = pressureContribution('konkurrenzDruck');
  const fromKosten = pressureContribution('kostenDruck');
  const coupCount = Object.values(state.regions).filter((r) => r.regimeStatus === 'coup').length;
  const fromCoups = round2(coupCount * 0.18);

  const recentEvts = (state.telemetry?.authoritiesEventsLast10Days ?? []).filter(
    (e) => state.day - e.day <= 10
  );
  const fromEventsLast10Days = round2(recentEvts.reduce((acc, e) => acc + e.delta, 0));

  const mitFactor =
    (state.mods.riskMitigationByPressure?.hygieneDruck ?? 0) +
    (state.mods.riskMitigationByPressure?.fahndungsDruck ?? 0);
  const mitigatedByDefense = round2(-Math.min(1.5, mitFactor * 0.45));

  const dailyNetDelta = round2(
    fromHygiene + fromFahndung + fromKonkurrenz + fromKosten + fromCoups + mitigatedByDefense
  );

  return {
    total: round2(state.authoritiesLevel),
    dailyNetDelta,
    fromHygiene,
    fromFahndung,
    fromKonkurrenz,
    fromKosten,
    fromCoups,
    fromEventsLast10Days,
    mitigatedByDefense,
  };
}

function buildRegionMatrixRows(state: GameState): RegionMatrixRow[] {
  const rows: RegionMatrixRow[] = [];
  for (const r of REGIONS) {
    const rs = state.regions[r.id];
    if (!rs) continue;
    const facs = state.placedFacilities.filter((f) => f.regionId === r.id);
    if (facs.length === 0 && rs.marketShare <= 0 && rs.regimeStatus === 'normal') continue;
    const hubCount = facs.filter(
      (f) => f.role === 'hub' || f.role === 'carrier' || f.role === 'spaceport'
    ).length;
    const undersuppliedCount = facs.filter((f) => f.supplyRatio < 0.98 && f.role !== 'satellite').length;
    rows.push({
      regionId: r.id,
      sharePct: round1(rs.marketShare),
      facilityCount: facs.length,
      hubCount,
      undersuppliedCount,
      avgDeliveryDays: round1(rs.effectiveDeliveryDays),
      avgSpoilagePct: round1(rs.spoilageRate * 100),
      dailyRevenue: Math.round(rs.dailyRevenueEur),
      dailyProfit: Math.round(rs.dailyProfitEur),
      priceMult: round2(rs.priceMultiplier),
      localResistance: Math.round(r.fastFoodResistance + rs.dynamicCompetitionBonus),
      regimeStatus: rs.regimeStatus ?? 'normal',
    });
  }
  return rows;
}

function buildSnapshot(state: GameState): TelemetrySnapshot {
  const season = getSeasonInfo(state.day);
  const pressures = {} as Record<PressureId, number>;
  const topPressureCauses = {} as Record<PressureId, string[]>;

  for (const pid of ALL_PRESSURE_IDS) {
    const ps = state.pressures[pid];
    pressures[pid] = round1(ps?.value ?? 0);
    topPressureCauses[pid] = (ps?.causes ?? [])
      .slice()
      .sort((a, b) => Math.abs(b.deltaPerDay) - Math.abs(a.deltaPerDay))
      .slice(0, 2)
      .map((c) => `${c.label} (${c.deltaPerDay >= 0 ? '+' : ''}${c.deltaPerDay})`);
  }

  const hubCount = state.placedFacilities.filter(
    (f) => f.role === 'hub' || f.role === 'carrier' || f.role === 'spaceport'
  ).length;

  return {
    day: state.day,
    monthIndex: season.monthIndex,
    seasonLabel: `${season.monthName} (${season.seasonLabel})`,
    globalMarketShare: round2(state.globalMarketShare),
    authoritiesLevel: round2(state.authoritiesLevel),
    expansionMode: state.mods.expansionMode,
    eur: Math.round(state.eur),
    dirtyEur: Math.round(state.domainSystems.mafia.dirtyEur),
    launderingCap: Math.round(state.domainSystems.mafia.launderingCapacityPerDay),
    rnd: round1(state.rnd),
    rndGain: round2(state.finance.rndGain),
    inf: round1(state.inf),
    infGain: round2(state.finance.infGain),
    grossRevenue: Math.round(state.finance.grossRevenueEur),
    rent: Math.round(state.finance.rentEur),
    staff: Math.round(state.finance.staffEur),
    ingredients: Math.round(state.finance.ingredientsEur),
    logistics: Math.round(state.finance.logisticsEur),
    overhead: Math.round(state.finance.overheadEur ?? 0),
    spoilageLoss: Math.round(state.finance.spoilageLossEur),
    spoilagePct: round1(state.finance.avgSpoilageRate * 100),
    cannibalizationPct: round1(state.finance.cannibalizationPct),
    tribute: Math.round(state.finance.tributeEur),
    netProfit: Math.round(state.finance.netProfitEur),
    profitMarginPct: round1(state.finance.profitMarginPct),
    totalFacilities: state.finance.totalFacilities,
    hubCount,
    avgHubUtilizationPct: round1(state.finance.avgHubUtilizationPct),
    undersuppliedCount: state.finance.undersuppliedCount,
    activeDomains: getActiveSpecialDomains(state.unlockedNodes),
    physics: { ...state.physics },
    pressures,
    topPressureCauses,
    tagCount: Object.keys(state.mods.activeTags).length,
    synergyCount: state.activeSynergies.length,
    authoritiesBreakdown: computeAuthoritiesBreakdown(state),
  };
}

export function recordTelemetrySnapshotIfDue(
  state: GameState,
  force = false
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const snap = buildSnapshot(state);

  // Rolling last-10-individual-days buffer (always updated once per day)
  const prevLast10 = prev.last10DaysSnapshots ?? [];
  const nextLast10 = [
    ...prevLast10.filter((s) => s.day !== snap.day),
    snap,
  ].slice(-10);

  // 30-day Region Matrix
  const prevMatrix = prev.regionMatrix ?? [];
  const matrixDue = force || state.day % REGION_MATRIX_INTERVAL_DAYS === 0;
  const nextMatrix = matrixDue
    ? [
        ...prevMatrix.filter((m) => m.day !== state.day),
        { day: state.day, rows: buildRegionMatrixRows(state) },
      ]
    : prevMatrix;

  const isDue =
    force ||
    prev.snapshots.length === 0 ||
    state.day === 1 ||
    state.day % SNAPSHOT_INTERVAL_DAYS === 0;

  if (!isDue) {
    return {
      ...prev,
      last10DaysSnapshots: nextLast10,
      regionMatrix: nextMatrix,
    };
  }

  const last = prev.snapshots[prev.snapshots.length - 1];
  if (last && last.day === snap.day && !force) {
    return {
      ...prev,
      last10DaysSnapshots: nextLast10,
      regionMatrix: nextMatrix,
    };
  }

  const nextSnaps =
    last && last.day === snap.day
      ? [...prev.snapshots.slice(0, -1), snap]
      : [...prev.snapshots, snap];

  return {
    ...prev,
    snapshots: nextSnaps,
    last10DaysSnapshots: nextLast10,
    regionMatrix: nextMatrix,
  };
}

function getNextExpensiveAvailableUpgradeEur(state: GameState): number {
  const owned = new Set(state.unlockedNodes);
  const unlockedPaths = getEffectiveUnlockedPaths(state);
  let maxCost = 0;

  for (const node of Object.values(NODE_MAP)) {
    if (owned.has(node.id)) continue;
    if (node.pathId && !unlockedPaths.has(node.pathId)) continue;
    const prereqsMet = (node.prereq ?? []).every((p) => owned.has(p));
    if (prereqsMet && node.cost.eur > maxCost) {
      maxCost = node.cost.eur;
    }
  }

  return maxCost;
}

function computeWorstRouteLabel(state: GameState): string {
  let worstDays = -1;
  let worstRegionId: string | null = null;
  let worstRouteType: string | null = null;

  for (const rs of Object.values(state.regions)) {
    const hasFac = rs.facilities.some((f) => f.count > 0);
    if (!hasFac) continue;
    if (rs.effectiveDeliveryDays > worstDays) {
      worstDays = rs.effectiveDeliveryDays;
      worstRegionId = rs.id;
      worstRouteType = rs.activeRouteType ?? 'land';
    }
  }

  if (!worstRegionId) return '—';
  const name = REGION_MAP[worstRegionId]?.name ?? worstRegionId;
  return `${name} (${worstRouteType}, ${worstDays.toFixed(1)} T.)`;
}

function computeBalanceFlags(
  state: GameState,
  diag: TelemetryDiagnostics
): BalanceFlag[] {
  const flags: BalanceFlag[] = [];
  const tel = state.telemetry ?? createInitialTelemetry();
  const activeSpecials = getActiveSpecialDomains(state.unlockedNodes);

  if (diag.daysTooMuchCash >= 15) {
    flags.push({
      code: 'TOO_MUCH_CASH',
      severity: diag.daysTooMuchCash >= 40 ? 'critical' : 'warn',
      message: `${diag.daysTooMuchCash} Tage mit >10× höchster verfügbarer Upgrade-Kosten (Peak: ${Math.round(diag.maxIdleCashEur)} €).`,
    });
  }

  if (state.day >= 120 && diag.peakAuthoritiesLevel < 35) {
    flags.push({
      code: 'LOW_AUTHORITY_PRESSURE',
      severity: 'warn',
      message: `Nach Tag ${state.day} liegt Peak-Behördendruck nur bei ${diag.peakAuthoritiesLevel.toFixed(1)} %.`,
    });
  }

  if (state.finance.totalFacilities >= 50 && diag.peakCannibalizationPct < 3) {
    flags.push({
      code: 'NO_CANNIBALIZATION',
      severity: 'warn',
      message: `${state.finance.totalFacilities} Filialen, aber Peak-Kannibalisierung nur ${diag.peakCannibalizationPct.toFixed(1)} %.`,
    });
  }

  if (diag.overloadedHubDays >= 5) {
    flags.push({
      code: 'HUB_OVERLOAD',
      severity: diag.overloadedHubDays >= 20 ? 'critical' : 'warn',
      message: `Liefer-Hubs waren an ${diag.overloadedHubDays} Tagen überlastet (aktuell ${state.finance.undersuppliedCount} unterversorgte Filialen).`,
    });
  }

  const mafia = state.domainSystems.mafia;
  if (
    mafia.dirtyEur > 1500 &&
    mafia.launderingCapacityPerDay < mafia.dailyDirtyIncomeEur * 0.65
  ) {
    flags.push({
      code: 'DIRTY_CASH_STALL',
      severity: 'warn',
      message: `Schwarzgeld-Stau (${Math.round(mafia.dirtyEur)} €): Waschkapazität (${Math.round(mafia.launderingCapacityPerDay)} €/T.) < Zufluss (${Math.round(mafia.dailyDirtyIncomeEur)} €/T.).`,
    });
  }

  // --- v3.0 Precision Diagnostic Flags ---
  const highMarginSnaps = tel.snapshots.filter((s) => s.grossRevenue > 500 && s.profitMarginPct > 45);
  if (highMarginSnaps.length >= 3) {
    flags.push({
      code: 'MARGIN_UNREALISTIC',
      severity: 'critical',
      message: `Gewinnmarge lag an ${highMarginSnaps.length} Messpunkten über 45 % (Zielkorridor: 12–32 %).`,
    });
  }

  // INSTANT_ROI: average payback < 8 days for any retail tier
  const tierProfits = new Map<string, { sum: number; count: number }>();
  for (const fac of state.placedFacilities) {
    if (fac.role !== 'retail' || fac.dailyProfitEur <= 0) continue;
    const entry = tierProfits.get(fac.tierKey) ?? { sum: 0, count: 0 };
    entry.sum += fac.dailyProfitEur;
    entry.count += 1;
    tierProfits.set(fac.tierKey, entry);
  }
  for (const [tierKey, info] of tierProfits.entries()) {
    const tier = FACILITY_TIER_MAP[tierKey];
    if (!tier) continue;
    const avgProfit = info.sum / info.count;
    const payback = tier.buildCostEur / avgProfit;
    if (payback < 8) {
      flags.push({
        code: 'INSTANT_ROI',
        severity: 'critical',
        message: `Gebäudetyp '${FACILITY_TIER_LABELS[tierKey] ?? tierKey}' amortisiert sich im Schnitt in ${payback.toFixed(1)} Tagen (< 8 T.).`,
      });
    }
  }

  // TELEPORT_SUPPLY: any supplied facility connected over >25° with local/land only
  const teleported = state.placedFacilities.filter(
    (f) => f.hubId && (f.hubDistanceDeg ?? 0) > 25 && (f.transportClass === 'local')
  );
  if (teleported.length > 0) {
    flags.push({
      code: 'TELEPORT_SUPPLY',
      severity: 'critical',
      message: `${teleported.length} Filiale(n) werden über >25° ohne Fern-/See-/Luft-Technologie beliefert.`,
    });
  }

  // UPGRADE_TOO_CHEAP: high-tier upgrade (costWeight >= 1.6) costs < 15% of daily profit
  const cheapUpgrades = (tel.unlockTimeline ?? []).filter((u) => {
    const node = NODE_MAP[u.nodeId];
    return node && getNodeCostWeight(node) >= 1.6 && u.dailyProfitBefore > 1000 && u.costEur < u.dailyProfitBefore * 0.15;
  });
  if (cheapUpgrades.length > 0) {
    flags.push({
      code: 'UPGRADE_TOO_CHEAP',
      severity: 'warn',
      message: `${cheapUpgrades.length} Spätspiel-Upgrade(s) kosteten weniger als 15 % eines Tagesgewinns.`,
    });
  }

  // ZERO_SYNERGY_RUN: >40 upgrades unlocked, 0 synergies triggered
  if (state.unlockedNodes.length >= 40 && state.activeSynergies.length === 0) {
    flags.push({
      code: 'ZERO_SYNERGY_RUN',
      severity: 'critical',
      message: `${state.unlockedNodes.length} Upgrades freigeschaltet, aber 0 Synergien ausgelöst!`,
    });
  }

  // UNINTENDED_SECRET_LEAK: secret node unlocked before domain was accepted in discoveredSecrets
  const disc = new Set(state.discoveredSecrets ?? []);
  const leaked = activeSpecials.filter((d) => SECRET_DOMAIN_IDS.has(d) && !disc.has(d));
  if (leaked.length > 0) {
    flags.push({
      code: 'UNINTENDED_SECRET_LEAK',
      severity: 'critical',
      message: `Secret-Domäne(n) aktiv ohne vorherige Entdeckung/Annahme: ${leaked.join(', ')}.`,
    });
  }

  return flags;
}

export function updateTelemetryDiagnostics(
  state: GameState,
  spendDelta?: { domain: DomainId; eur: number }
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const d = prev.diagnostics;

  const spendByDomain: Record<DomainId, number> = {
    gastro: d.spendByDomain?.gastro ?? 0,
    industrie: d.spendByDomain?.industrie ?? 0,
    militaer: d.spendByDomain?.militaer ?? 0,
    mafia: d.spendByDomain?.mafia ?? 0,
    biologie: d.spendByDomain?.biologie ?? 0,
    guru: d.spendByDomain?.guru ?? 0,
    raumfahrt: d.spendByDomain?.raumfahrt ?? 0,
    pyro: d.spendByDomain?.pyro ?? 0,
    explosiv: d.spendByDomain?.explosiv ?? 0,
    tiefsee: d.spendByDomain?.tiefsee ?? 0,
    tech: d.spendByDomain?.tech ?? 0,
    medien: d.spendByDomain?.medien ?? 0,
  };
  if (spendDelta && spendDelta.eur > 0) {
    spendByDomain[spendDelta.domain] = round2(
      (spendByDomain[spendDelta.domain] ?? 0) + spendDelta.eur
    );
  }

  const activeSpecials = getActiveSpecialDomains(state.unlockedNodes);
  const netProfit = state.finance.netProfitEur;

  let currentLossStreakDays = prev.currentLossStreakDays;
  let longestLossStreakDays = d.longestLossStreakDays;
  if (state.phase === 'playing' && !spendDelta) {
    if (netProfit < 0) {
      currentLossStreakDays += 1;
      if (currentLossStreakDays > longestLossStreakDays) {
        longestLossStreakDays = currentLossStreakDays;
      }
    } else {
      currentLossStreakDays = 0;
    }
  }

  const firstPositiveCashflowDay =
    d.firstPositiveCashflowDay === null && state.day >= 1 && netProfit > 0
      ? state.day
      : d.firstPositiveCashflowDay;

  const snowballDay =
    d.snowballDay === null && state.day >= 1 && netProfit > 100000
      ? state.day
      : d.snowballDay;

  const maxIdleCashEur = Math.max(d.maxIdleCashEur, state.eur);
  const nextExpensiveCost = getNextExpensiveAvailableUpgradeEur(state);
  const isTooMuchCash =
    !spendDelta &&
    state.phase === 'playing' &&
    nextExpensiveCost > 0 &&
    state.eur > 10 * nextExpensiveCost;
  const daysTooMuchCash = d.daysTooMuchCash + (isTooMuchCash ? 1 : 0);

  const gastroOnlyMaxShare =
    activeSpecials.length === 0
      ? Math.max(d.gastroOnlyMaxShare, state.globalMarketShare)
      : d.gastroOnlyMaxShare;

  const peakSpoilagePct = Math.max(
    d.peakSpoilagePct,
    round1(state.finance.avgSpoilageRate * 100)
  );
  const peakCannibalizationPct = Math.max(
    d.peakCannibalizationPct,
    round1(state.finance.cannibalizationPct)
  );
  const hasOverloadedHub = state.placedFacilities.some(
    (f) => f.role === 'hub' && f.utilization > 1.02
  );
  const overloadedHubDays =
    d.overloadedHubDays +
    (!spendDelta && hasOverloadedHub && state.finance.undersuppliedCount > 0 ? 1 : 0);

  const worstRouteLabel =
    state.finance.totalFacilities > 0 ? computeWorstRouteLabel(state) : d.worstRouteLabel;

  const peakAuthoritiesLevel = Math.max(d.peakAuthoritiesLevel, state.authoritiesLevel);
  const daysAbove70Authorities =
    d.daysAbove70Authorities + (!spendDelta && state.authoritiesLevel >= 70 ? 1 : 0);

  const updatedDiag: TelemetryDiagnostics = {
    firstPositiveCashflowDay,
    snowballDay,
    longestLossStreakDays,
    maxIdleCashEur: round2(maxIdleCashEur),
    daysTooMuchCash,
    gastroOnlyMaxShare: round2(gastroOnlyMaxShare),
    spendByDomain,
    peakSpoilagePct,
    peakCannibalizationPct,
    overloadedHubDays,
    worstRouteLabel,
    peakAuthoritiesLevel: round2(peakAuthoritiesLevel),
    daysAbove70Authorities,
    gearCountersUsed: d.gearCountersUsed,
    standardResponsesUsed: d.standardResponsesUsed,
    flags: [],
  };

  updatedDiag.flags = computeBalanceFlags(state, updatedDiag);

  return {
    ...prev,
    currentLossStreakDays,
    diagnostics: updatedDiag,
  };
}

export function formatTelemetryMarkdown(state: GameState): string {
  const tel = state.telemetry ?? createInitialTelemetry();
  const d = tel.diagnostics;
  const f = state.finance;
  const season = getSeasonInfo(state.day);
  const discovered = state.discoveredSecrets ?? [];
  const declined = state.declinedSecrets ?? [];

  const lines: string[] = [];
  lines.push(`# Suppe Inc. v4.2 Balancing-Report — ${state.companyName}`);
  lines.push('');
  lines.push('## 1. Run-Überblick');
  lines.push(
    `- **Dauer:** Tag ${state.day} (${season.monthName}, ${season.seasonLabel}) | **Ergebnis:** ${state.phase}${state.victoryKind ? ` (${state.victoryKind})` : ''} | **Schwierigkeit:** ${state.difficulty}`
  );
  lines.push(
    `- **Dominante Sparte:** ${state.stats.dominantDomain} | **Weltmarkt:** ${state.globalMarketShare.toFixed(1)} % | **Behörden:** ${state.authoritiesLevel.toFixed(1)} % | **Cash:** ${Math.round(state.eur)} €`
  );
  lines.push(
    `- **Entdeckte Secrets:** ${discovered.length > 0 ? discovered.join(', ') : 'keine (reine Gastro)'} | **Abgelehnte Secrets:** ${declined.length > 0 ? declined.join(', ') : 'keine'}`
  );
  lines.push(
    `- **Nodes:** ${state.unlockedNodes.length} | **Synergien:** ${state.activeSynergies.length} | **Filialen:** ${f.totalFacilities} | **Unterversorgt:** ${f.undersuppliedCount}`
  );
  lines.push('');

  // Phase table (~25-day intervals)
  const snaps = tel.snapshots;
  const phaseSnaps: TelemetrySnapshot[] = [];
  if (snaps.length <= 16) {
    phaseSnaps.push(...snaps);
  } else {
    for (let i = 0; i < snaps.length; i++) {
      if (i === 0 || i === snaps.length - 1 || snaps[i].day % 25 === 0 || snaps[i].day % 30 === 0) {
        phaseSnaps.push(snaps[i]);
      }
    }
  }

  lines.push('## 2. Phasen-Verlauf (~25-Tage-Takt)');
  lines.push('| Tag | Markt % | Behörden % | Kasse € | Netto/T. | Marge % | Hubs | Unterv. | Top-Treiber |');
  lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const s of phaseSnaps) {
    const ab = s.authoritiesBreakdown;
    let topDriver = '—';
    if (ab) {
      const pairs: Array<[string, number]> = [
        ['Hygiene', ab.fromHygiene],
        ['Fahndung', ab.fromFahndung],
        ['Konkurrenz', ab.fromKonkurrenz],
        ['Kosten', ab.fromKosten],
        ['Putsch', ab.fromCoups],
      ];
      pairs.sort((a, b) => b[1] - a[1]);
      if (pairs[0][1] > 0) topDriver = `${pairs[0][0]} (+${pairs[0][1]})`;
    }
    lines.push(
      `| ${s.day} | ${s.globalMarketShare.toFixed(1)} | ${s.authoritiesLevel.toFixed(1)} | ${s.eur} | ${s.netProfit} | ${s.profitMarginPct.toFixed(1)} | ${s.hubCount} | ${s.undersuppliedCount} | ${topDriver} |`
    );
  }
  lines.push('');

  // ROI Audit Table
  lines.push('## 3. ROI-Audit der Gebäudetypen');
  lines.push('| Gebäudetyp | Anzahl | Baukosten € | Ø Gewinn/T. | Amortisation |');
  lines.push('|---|---:|---:|---:|---:|');
  const roiMap = new Map<string, { count: number; sumProfit: number }>();
  for (const fac of state.placedFacilities) {
    const cur = roiMap.get(fac.tierKey) ?? { count: 0, sumProfit: 0 };
    cur.count += 1;
    cur.sumProfit += fac.dailyProfitEur;
    roiMap.set(fac.tierKey, cur);
  }
  if (roiMap.size === 0) {
    lines.push('| (keine Anlagen) | 0 | 0 | 0 | — |');
  } else {
    for (const [k, info] of roiMap.entries()) {
      const tier = FACILITY_TIER_MAP[k];
      const cost = tier?.buildCostEur ?? 0;
      const avg = info.sumProfit / info.count;
      const payback = avg > 0 && cost > 0 ? `${(cost / avg).toFixed(1)} T.` : '—';
      lines.push(`| ${FACILITY_TIER_LABELS[k] ?? k} | ${info.count} | ${cost} | ${Math.round(avg)} | ${payback} |`);
    }
  }
  lines.push('');

  // Top-5 Authority Drivers
  const abNow = computeAuthoritiesBreakdown(state);
  lines.push('## 4. Top-5-Gründe für den Behördenanstieg (aktuell)');
  const authDrivers: Array<[string, number]> = (
    [
      ['Fahndungsdruck', abNow.fromFahndung],
      ['Hygienedruck', abNow.fromHygiene],
      ['Kostendruck (Liquidität)', abNow.fromKosten],
      ['Konkurrenzdruck', abNow.fromKonkurrenz],
      ['Regionale Putsche', abNow.fromCoups],
    ] as Array<[string, number]>
  ).sort((a, b) => b[1] - a[1]);
  for (const [label, val] of authDrivers) {
    lines.push(`- **${label}:** +${val.toFixed(2)}/Tag`);
  }
  lines.push(`- Events (letzte 10 Tage): **${abNow.fromEventsLast10Days >= 0 ? '+' : ''}${abNow.fromEventsLast10Days.toFixed(1)}** | Abwehr-Dämpfung: **${abNow.mitigatedByDefense.toFixed(2)}/Tag**`);
  lines.push('');

  // Warning Flags
  lines.push('## 5. Automatische Balance-Warnflags');
  if (d.flags.length === 0) {
    lines.push('- Keine Auffälligkeiten.');
  } else {
    for (const fl of d.flags) {
      lines.push(`- **[FLAG: ${fl.code}]** (${fl.severity.toUpperCase()}) ${fl.message}`);
    }
  }
  lines.push('');

  lines.push('## Chronik-Umfang (ungekürzt in JSON v6)');
  lines.push(
    `- Unlocks: **${(tel.unlockTimeline ?? []).length}** | Bauten: **${(tel.buildTimeline ?? []).length}** | Events: **${(tel.eventLedger ?? []).length}** | Preis-Commits: **${(tel.priceChanges ?? []).length}** | Secret-Events: **${(tel.secretDiscoveries ?? []).length}** | Popups: **${(tel.popupLog ?? []).length}**`
  );

  return lines.join('\n');
}

export function exportTelemetryJson(state: GameState): string {
  const tel = state.telemetry ?? createInitialTelemetry();
  const payload = {
    schemaVersion: 6,
    appVersion: tel.appVersion ?? APP_VERSION,
    agbVersion: tel.agbVersion ?? AGB_VERSION,
    runId: state.runId ?? tel.runId ?? null,
    version: state.version,
    exportedAt: `day_${state.day}`,
    companyName: state.companyName,
    difficulty: state.difficulty,
    phase: state.phase,
    victoryKind: state.victoryKind ?? null,
    endReason: state.endReason ?? null,
    day: state.day,
    globalMarketShare: state.globalMarketShare,
    authoritiesLevel: state.authoritiesLevel,
    authoritiesBreakdown: computeAuthoritiesBreakdown(state),
    eur: state.eur,
    rnd: state.rnd,
    inf: state.inf,
    discoveredSecrets: state.discoveredSecrets ?? [],
    declinedSecrets: state.declinedSecrets ?? [],
    activeSpecialDomains: getActiveSpecialDomains(state.unlockedNodes),
    unlockedNodes: state.unlockedNodes,
    activeSynergies: state.activeSynergies,
    physics: state.physics,
    finance: state.finance,
    domainSystems: state.domainSystems,
    facilityTierLabels: FACILITY_TIER_LABELS,
    placedFacilities: state.placedFacilities,
    snapshots: tel.snapshots,
    last10DaysSnapshots: tel.last10DaysSnapshots ?? [],
    regionMatrix: tel.regionMatrix ?? [],
    unlockTimeline: tel.unlockTimeline ?? [],
    buildTimeline: tel.buildTimeline ?? [],
    eventLedger: tel.eventLedger ?? [],
    priceChanges: tel.priceChanges ?? [],
    secretDiscoveries: tel.secretDiscoveries ?? [],
    popupLog: tel.popupLog ?? [],
    actions: tel.actions,
    diagnostics: tel.diagnostics,
  };
  return JSON.stringify(payload, null, 2);
}

export const ALL_SPECIAL_DOMAIN_IDS = SPECIAL_DOMAIN_IDS;
