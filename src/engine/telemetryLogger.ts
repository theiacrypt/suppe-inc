import { FACILITY_TIER_LABELS, NODE_MAP, REGION_MAP } from '../data';
import { getActiveSpecialDomains } from './domainSystems';
import { getSeasonInfo } from './worldGrid';
import type {
  BalanceFlag,
  DomainId,
  GameState,
  PressureId,
  TelemetryActionEntry,
  TelemetryDiagnostics,
  TelemetrySnapshot,
  TelemetryState,
} from '../types/game';

const MAX_ACTION_ENTRIES = 250;
const SNAPSHOT_INTERVAL_DAYS = 10;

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
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createInitialTelemetry(): TelemetryState {
  return {
    snapshots: [],
    actions: [],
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
  };
}

export function recordTelemetrySnapshotIfDue(
  state: GameState,
  force = false
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const isDue =
    force ||
    prev.snapshots.length === 0 ||
    state.day === 1 ||
    state.day % SNAPSHOT_INTERVAL_DAYS === 0;

  if (!isDue) return prev;

  const snap = buildSnapshot(state);
  const last = prev.snapshots[prev.snapshots.length - 1];
  if (last && last.day === snap.day && !force) {
    return prev;
  }

  const nextSnaps =
    last && last.day === snap.day
      ? [...prev.snapshots.slice(0, -1), snap]
      : [...prev.snapshots, snap];

  return {
    ...prev,
    snapshots: nextSnaps,
  };
}

function getNextExpensiveAvailableUpgradeEur(state: GameState): number {
  const owned = new Set(state.unlockedNodes);
  let maxCost = 0;

  for (const node of Object.values(NODE_MAP)) {
    if (owned.has(node.id)) continue;
    const prereqsMet = (node.prereq ?? []).every((p) => owned.has(p));
    const crossMet = (node.crossTabPrereq ?? []).every((p) => owned.has(p));
    const gateMet = !node.eventGate || state.unlockedEventGates.includes(node.eventGate);
    if (prereqsMet && crossMet && gateMet && node.cost.eur > maxCost) {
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
  const activeSpecials = getActiveSpecialDomains(state.unlockedNodes);

  if (diag.daysTooMuchCash >= 15) {
    flags.push({
      code: 'TOO_MUCH_CASH',
      severity: diag.daysTooMuchCash >= 40 ? 'critical' : 'warn',
      message: `${diag.daysTooMuchCash} Tage mit >10× höchster verfügbarer Upgrade-Kosten (Peak: ${Math.round(diag.maxIdleCashEur)} €).`,
    });
  }

  if (diag.gastroOnlyMaxShare > 50) {
    flags.push({
      code: 'GASTRO_BYPASS',
      severity: 'critical',
      message: `Reine Gastro erreichte ${diag.gastroOnlyMaxShare.toFixed(1)} % Weltmarktanteil (Ziel-Glasdecke: ~35–44 %).`,
    });
  }

  if (state.day >= 120 && diag.peakAuthoritiesLevel < 40) {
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

  if (state.day >= 160) {
    const unused = SPECIAL_DOMAIN_IDS.filter((d) => !activeSpecials.includes(d));
    if (unused.length >= 5) {
      flags.push({
        code: 'DEAD_DOMAINS',
        severity: 'info',
        message: `Erst ${activeSpecials.length}/6 Spezial-Sparten aktiv (unberührt: ${unused.join(', ')}).`,
      });
    }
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

  return flags;
}

export function updateTelemetryDiagnostics(
  state: GameState,
  spendDelta?: { domain: DomainId; eur: number }
): TelemetryState {
  const prev = state.telemetry ?? createInitialTelemetry();
  const d = prev.diagnostics;

  const spendByDomain: Record<DomainId, number> = { ...d.spendByDomain };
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
  const overloadedHubDays =
    d.overloadedHubDays + (!spendDelta && state.finance.undersuppliedCount > 0 ? 1 : 0);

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
  const activeSpecials = getActiveSpecialDomains(state.unlockedNodes);
  const season = getSeasonInfo(state.day);

  const lines: string[] = [];
  lines.push(`# Suppe Inc. v2.0 Telemetrie — ${state.companyName}`);
  lines.push(
    `**Tag:** ${state.day} (${season.monthName}, ${season.seasonLabel}) | **Phase:** ${state.phase} | **Schwierigkeit:** ${state.difficulty} | **Modus:** ${state.mods.expansionMode}`
  );
  lines.push(
    `**Weltmarkt:** ${state.globalMarketShare.toFixed(1)} % | **Behörden:** ${state.authoritiesLevel.toFixed(1)} % | **Cash:** ${Math.round(state.eur)} € | **Schwarzgeld:** ${Math.round(state.domainSystems.mafia.dirtyEur)} € (Wäsche: ${Math.round(state.domainSystems.mafia.launderingCapacityPerDay)} €/T.)`
  );
  lines.push(
    `**F&E:** ${state.rnd.toFixed(1)} (+${f.rndGain.toFixed(2)}/T.) | **INF:** ${state.inf.toFixed(1)} (+${f.infGain.toFixed(2)}/T.) | **Nodes:** ${state.unlockedNodes.length} | **Synergien:** ${state.activeSynergies.length} | **Filialen:** ${f.totalFacilities}`
  );
  lines.push('');

  // Sample up to 20 snapshots evenly
  const snaps = tel.snapshots;
  const sampled: TelemetrySnapshot[] = [];
  if (snaps.length <= 20) {
    sampled.push(...snaps);
  } else {
    for (let i = 0; i < 20; i++) {
      const idx = Math.round((i / 19) * (snaps.length - 1));
      sampled.push(snaps[idx]);
    }
  }

  lines.push('## Verlaufs-Snapshots (10-Tage-Takt)');
  lines.push('| Tag | Markt % | Behörden % | Cash € | Dirty € | Profit €/T. | Marge % | Verderb % | Kannib % | Filialen | Hubs (Ausl.) |');
  lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const s of sampled) {
    lines.push(
      `| ${s.day} | ${s.globalMarketShare.toFixed(1)} | ${s.authoritiesLevel.toFixed(1)} | ${s.eur} | ${s.dirtyEur} | ${s.netProfit} | ${s.profitMarginPct.toFixed(1)} | ${s.spoilagePct.toFixed(1)} | ${s.cannibalizationPct.toFixed(1)} | ${s.totalFacilities} | ${s.hubCount} (${s.avgHubUtilizationPct.toFixed(0)}%) |`
    );
  }
  lines.push('');

  lines.push('## Aktuelle P&L (Tagesbilanz)');
  lines.push(
    `- Bruttoumsatz: **${Math.round(f.grossRevenueEur)} €** | Verderb: **-${Math.round(f.spoilageLossEur)} €** (${(f.avgSpoilageRate * 100).toFixed(1)} %) | Netto: **${Math.round(f.netRevenueEur)} €**`
  );
  lines.push(
    `- Zutaten: **${Math.round(f.ingredientsEur)} €** | Miete: **${Math.round(f.rentEur)} €** | Personal: **${Math.round(f.staffEur)} €** | Logistik: **${Math.round(f.logisticsEur)} €** | Tribut: **${Math.round(f.tributeEur)} €**`
  );
  lines.push(
    `- Reingewinn: **${Math.round(f.netProfitEur)} €** (${f.profitMarginPct.toFixed(1)} %) | Portionen: **${f.totalPortions}** | Kannibalisierung: **${f.cannibalizationPct.toFixed(1)} %**`
  );
  lines.push('');

  lines.push('## Sparten-Mix & Ausgaben');
  const spendParts = (Object.entries(d.spendByDomain) as Array<[DomainId, number]>).map(
    ([dom, eur]) => `${dom}: ${Math.round(eur)} €`
  );
  lines.push(`- Aktive Spezial-Sparten (${activeSpecials.length}/6): **${activeSpecials.length > 0 ? activeSpecials.join(', ') : 'nur Gastro'}**`);
  lines.push(`- Investitionen: ${spendParts.join(' | ')}`);
  lines.push('');

  lines.push('## Engpässe & Diagnostik');
  lines.push(
    `- Erstes Plus: Tag ${d.firstPositiveCashflowDay ?? '—'} | Snowball (>100k/T.): Tag ${d.snowballDay ?? '—'} | Längste Verlustserie: ${d.longestLossStreakDays} T.`
  );
  lines.push(
    `- Peak-Verderb: ${d.peakSpoilagePct.toFixed(1)} % | Peak-Kannib.: ${d.peakCannibalizationPct.toFixed(1)} % | Hub-Überlastung: ${d.overloadedHubDays} T. | Schlechteste Route: ${d.worstRouteLabel}`
  );
  lines.push(
    `- Peak-Behörden: ${d.peakAuthoritiesLevel.toFixed(1)} % | Tage >70 %: ${d.daysAbove70Authorities} | Gear-Konter vs. Standard: ${d.gearCountersUsed}/${d.standardResponsesUsed}`
  );
  lines.push(
    `- Gastro-only Peak: ${d.gastroOnlyMaxShare.toFixed(1)} % | Max Idle Cash: ${Math.round(d.maxIdleCashEur)} € (${d.daysTooMuchCash} T. >10×)`
  );
  lines.push('');

  lines.push('## Balance-Flags');
  if (d.flags.length === 0) {
    lines.push('- Keine Auffälligkeiten.');
  } else {
    for (const fl of d.flags) {
      lines.push(`- **[${fl.severity.toUpperCase()} ${fl.code}]** ${fl.message}`);
    }
  }
  lines.push('');

  lines.push('## Letzte 12 Aktionen / Ereignisse');
  const recent = tel.actions.slice(-12);
  if (recent.length === 0) {
    lines.push('- (keine Aktionen erfasst)');
  } else {
    for (const a of recent) {
      lines.push(`- T${a.day} [${a.kind}] ${a.summary}`);
    }
  }

  return lines.join('\n');
}

export function exportTelemetryJson(state: GameState): string {
  const tel = state.telemetry ?? createInitialTelemetry();
  const payload = {
    version: state.version,
    exportedAt: `day_${state.day}`,
    companyName: state.companyName,
    difficulty: state.difficulty,
    phase: state.phase,
    day: state.day,
    globalMarketShare: state.globalMarketShare,
    authoritiesLevel: state.authoritiesLevel,
    eur: state.eur,
    rnd: state.rnd,
    inf: state.inf,
    activeSpecialDomains: getActiveSpecialDomains(state.unlockedNodes),
    unlockedNodes: state.unlockedNodes,
    activeSynergies: state.activeSynergies,
    physics: state.physics,
    finance: state.finance,
    domainSystems: state.domainSystems,
    facilityTierLabels: FACILITY_TIER_LABELS,
    placedFacilities: state.placedFacilities,
    snapshots: tel.snapshots,
    actions: tel.actions,
    diagnostics: tel.diagnostics,
  };
  return JSON.stringify(payload, null, 2);
}
