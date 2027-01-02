import { FACILITY_TIER_MAP, REGION_MAP, RESOURCE_POOL_DEFS } from '../data';
import {
  DIFFICULTY_CONFIG,
  type AuthorityGovernanceState,
  type ChaosArcState,
  type EnforcementDirectiveChoice,
  type EnforcementNoticeState,
  type GameState,
  type GovernanceMeasureId,
  type NewsItem,
  type OperationalEquilibriumState,
  type PlacedFacility,
  type RegionalHotspotState,
  type RegionState,
  type ResourcePoolRuntime,
} from '../types/game';
import { createInitialCharacters, updateCharacterRelation } from './characterEngine';
import { syncRegionFacilitiesFromPlaced } from './expansion';
import {
  applyAsymmetricEma,
  createInitialEquilibriumState,
  createInitialResourcePools,
} from './primitiveEngine';
import { getCellIndex, getWorldGrid } from './worldGrid';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export const SITE_CITATION_THRESHOLD = 72;
export const SITE_CITATION_RESET_THRESHOLD = 65;
export const SITE_DEFAULT_DAYS = 8;
export const REGION_QUORUM_WEIGHT = 3.0;
export const REGION_QUORUM_RESET_WEIGHT = 2.0;
export const REGION_QUORUM_DAYS = 5;

export interface GovernanceMeasureDef {
  id: GovernanceMeasureId;
  title: string;
  department: string;
  proseDesc: string;
  warmupDays: number;
  activeDays: number;
  baseDailyDamping: number;
}

export const GOVERNANCE_MEASURE_DEFS: Record<GovernanceMeasureId, GovernanceMeasureDef> = {
  chargen_rueckruf: {
    id: 'chargen_rueckruf',
    title: 'Freiwilliger Chargen-Rückruf',
    department: 'Qualitätssicherung & Logistik',
    proseDesc:
      'Zieht ausgelieferte Bestände zur Nachprüfung aus dem Handel zurück. Nach dreitägiger Rückholfrist sinkt die Standort-Exponiertheit über acht Tage spürbar, während die Ausgabemenge vorübergehend gedrosselt läuft.',
    warmupDays: 3,
    activeDays: 8,
    baseDailyDamping: 1.55,
  },
  compliance_etat: {
    id: 'compliance_etat',
    title: 'Externes Prüf- & Rechtsmandat',
    department: 'Rechtsabteilung & Wirtschaftsprüfung',
    proseDesc:
      'Mandatiert unabhängige Wirtschaftsprüfer zur formellen Begleitung laufender Verfahren. Nach zweitägiger Akteneinarbeitung dämpft das Mandat zehn Tage lang neue Ordnungsauflagen bei laufendem Tageshonorar.',
    warmupDays: 2,
    activeDays: 10,
    baseDailyDamping: 1.25,
  },
  standort_umbau: {
    id: 'standort_umbau',
    title: 'Diskrete Standort-Nachrüstung',
    department: 'Bauabteilung & Betriebstechnik',
    proseDesc:
      'Rüstet auffällige Betriebsstätten mit Schleusen, Schallschutz und getrennten Entsorgungswegen nach. Greift nach zwei Tagen Umbauvorlauf über sieben Tage und senkt lokale Sichtungsbefunde.',
    warmupDays: 2,
    activeDays: 7,
    baseDailyDamping: 1.1,
  },
};

export function createInitialGovernanceState(): AuthorityGovernanceState {
  return {
    skepticismLevel: 0,
    lastMeasureDay: 0,
    activeMeasures: [],
    probation: {
      daysRemaining: 0,
      dampingFactor: 0,
      sealedRegionsUntilDay: {},
    },
  };
}

export function getSkepticismEffectiveness(skepticismLevel: number): number {
  const lvl = clamp(Math.round(skepticismLevel), 0, 3);
  switch (lvl) {
    case 0:
      return 1.0;
    case 1:
      return 0.65;
    case 2:
      return 0.35;
    default:
      return 0.15;
  }
}

export function getSkepticismLabel(skepticismLevel: number): string {
  const lvl = clamp(Math.round(skepticismLevel), 0, 3);
  switch (lvl) {
    case 0:
      return 'Glaubwürdig';
    case 1:
      return 'Unter Beobachtung';
    case 2:
      return 'Routine-Ausrede';
    default:
      return 'Unglaubwürdig';
  }
}

export interface GovernanceMeasureQuote {
  measureId: GovernanceMeasureId;
  canStart: boolean;
  alreadyActive: boolean;
  reason?: string;
  upfrontEur: number;
  upfrontInf: number;
  dailyUpkeepEur: number;
  warmupDays: number;
  activeDays: number;
  effectivenessMult: number;
  effectiveDailyDamping: number;
}

export function getGovernanceMeasureQuote(
  state: GameState,
  measureId: GovernanceMeasureId
): GovernanceMeasureQuote {
  const def = GOVERNANCE_MEASURE_DEFS[measureId];
  const gov = state.governance ?? createInitialGovernanceState();
  const alreadyActive = gov.activeMeasures.some((m) => m.measureId === measureId);
  const netRev = Math.max(0, state.finance?.netRevenueEur ?? 0);
  const facCount = Math.max(1, state.placedFacilities.length);

  let upfrontEur = 0;
  let upfrontInf = 0;
  let dailyUpkeepEur = 0;

  if (measureId === 'chargen_rueckruf') {
    upfrontEur = Math.max(2400, Math.round(netRev * 1.15));
    dailyUpkeepEur = 0;
  } else if (measureId === 'compliance_etat') {
    upfrontEur = Math.max(1500, Math.round(netRev * 0.45));
    upfrontInf = 45;
    dailyUpkeepEur = Math.max(320, Math.round(netRev * 0.12));
  } else {
    upfrontEur = Math.max(2200, Math.round(facCount * 135 + netRev * 0.35));
    dailyUpkeepEur = 0;
  }

  const quietDays = gov.lastMeasureDay > 0 ? state.day - gov.lastMeasureDay : 999;
  const effectiveSkepticism =
    gov.lastMeasureDay > 0 && quietDays < 45
      ? clamp(gov.skepticismLevel + 1, 0, 3)
      : gov.skepticismLevel;
  const effectivenessMult = getSkepticismEffectiveness(effectiveSkepticism);
  const effectiveDailyDamping = round2(def.baseDailyDamping * effectivenessMult);

  let reason: string | undefined;
  if (alreadyActive) {
    reason = 'Maßnahme läuft bereits.';
  } else if (state.eur < upfrontEur) {
    reason = `Benötigt ${upfrontEur.toLocaleString('de-DE')} € liquide Mittel.`;
  } else if (state.inf < upfrontInf) {
    reason = `Benötigt ${upfrontInf} Einfluss.`;
  }

  return {
    measureId,
    canStart: !alreadyActive && state.eur >= upfrontEur && state.inf >= upfrontInf,
    alreadyActive,
    reason,
    upfrontEur,
    upfrontInf,
    dailyUpkeepEur,
    warmupDays: def.warmupDays,
    activeDays: def.activeDays,
    effectivenessMult,
    effectiveDailyDamping,
  };
}

export function startGovernanceMeasure(
  state: GameState,
  measureId: GovernanceMeasureId
): { ok: boolean; error?: string; state: GameState } {
  const quote = getGovernanceMeasureQuote(state, measureId);
  if (!quote.canStart) {
    return { ok: false, error: quote.reason ?? 'Maßnahme nicht verfügbar.', state };
  }

  const def = GOVERNANCE_MEASURE_DEFS[measureId];
  const prevGov = state.governance ?? createInitialGovernanceState();
  const quietDays = prevGov.lastMeasureDay > 0 ? state.day - prevGov.lastMeasureDay : 999;
  const nextSkepticism =
    prevGov.lastMeasureDay > 0 && quietDays < 45
      ? clamp(prevGov.skepticismLevel + 1, 0, 3)
      : prevGov.skepticismLevel;

  const nextGov: AuthorityGovernanceState = {
    ...prevGov,
    skepticismLevel: nextSkepticism,
    lastMeasureDay: state.day,
    activeMeasures: [
      ...prevGov.activeMeasures,
      {
        measureId,
        startedDay: state.day,
        warmupDaysLeft: quote.warmupDays,
        activeDaysLeft: quote.activeDays,
        effectiveDailyDamping: quote.effectiveDailyDamping,
        dailyEurUpkeep: quote.dailyUpkeepEur,
      },
    ],
  };

  const newsItem: NewsItem = {
    id: `news_gov_${measureId}_${state.day}`,
    day: state.day,
    headline: `${def.department}: „${def.title}“ eingeleitet (${quote.warmupDays} Tage Vorlauf).`,
    category: 'info',
  };

  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'LOBBY' as const,
            summary: `Prävention gestartet: ${def.title} (Skepsis ${nextSkepticism}/3, Vorlauf ${quote.warmupDays} T.)`,
          },
        ].slice(-250),
      }
    : state.telemetry;

  return {
    ok: true,
    state: {
      ...state,
      eur: round2(Math.max(0, state.eur - quote.upfrontEur)),
      inf: round2(Math.max(0, state.inf - quote.upfrontInf)),
      governance: nextGov,
      telemetry: nextTelemetry,
      news: [newsItem, ...state.news].slice(0, 120),
    },
  };
}

export interface GovernanceTickResult {
  governance: AuthorityGovernanceState;
  authorityDampingDelta: number;
  measureUpkeepEur: number;
  recallActive: boolean;
  probationDampingFactor: number;
  sightingReduction: number;
}

export function tickGovernanceState(state: GameState): GovernanceTickResult {
  const prev = state.governance ?? createInitialGovernanceState();

  // Decay skepticism by 1 step for every 45 quiet days since lastMeasureDay
  let skepticismLevel = prev.skepticismLevel;
  let lastMeasureDay = prev.lastMeasureDay;
  if (skepticismLevel > 0 && state.day - lastMeasureDay >= 45) {
    skepticismLevel = Math.max(0, skepticismLevel - 1);
    lastMeasureDay = state.day;
  }

  let authorityDampingDelta = 0;
  let measureUpkeepEur = 0;
  let recallActive = false;
  let sightingReduction = 0;

  const nextMeasures: AuthorityGovernanceState['activeMeasures'] = [];
  for (const m of prev.activeMeasures) {
    if (m.warmupDaysLeft > 0) {
      nextMeasures.push({
        ...m,
        warmupDaysLeft: m.warmupDaysLeft - 1,
      });
      continue;
    }

    if (m.activeDaysLeft > 0) {
      authorityDampingDelta -= m.effectiveDailyDamping;
      measureUpkeepEur += m.dailyEurUpkeep;
      if (m.measureId === 'chargen_rueckruf') {
        recallActive = true;
      } else if (m.measureId === 'standort_umbau') {
        sightingReduction += 4;
      }

      const rem = m.activeDaysLeft - 1;
      if (rem > 0) {
        nextMeasures.push({
          ...m,
          activeDaysLeft: rem,
        });
      }
    }
  }

  // Tick 30-day probation linearly from 0.70 -> 0.0
  const prevProbDays = prev.probation?.daysRemaining ?? 0;
  const probationDampingFactor =
    prevProbDays > 0 ? round2(0.7 * (prevProbDays / 30)) : 0;
  const nextProbDays = Math.max(0, prevProbDays - 1);
  const nextDamping = nextProbDays > 0 ? round2(0.7 * (nextProbDays / 30)) : 0;

  const nextSealed: Record<string, number> = {};
  for (const [rId, untilDay] of Object.entries(prev.probation?.sealedRegionsUntilDay ?? {})) {
    if (untilDay > state.day) {
      nextSealed[rId] = untilDay;
    }
  }

  return {
    governance: {
      skepticismLevel,
      lastMeasureDay,
      activeMeasures: nextMeasures,
      probation: {
        daysRemaining: nextProbDays,
        dampingFactor: nextDamping,
        sealedRegionsUntilDay: nextSealed,
      },
    },
    authorityDampingDelta: round2(authorityDampingDelta),
    measureUpkeepEur: round2(measureUpkeepEur),
    recallActive,
    probationDampingFactor,
    sightingReduction,
  };
}

/**
 * Capacity weight of a facility for regional oversight quorum (closes the single-mega-hub loophole).
 * One exposed Mega-Hub / Spaceport counts as much as 2.5–3.5 retail stands.
 */
export function getFacilityCapacityWeight(
  fac: Pick<PlacedFacility, 'role' | 'tierKey'>
): number {
  if (fac.role === 'satellite') return 0;
  if (fac.role === 'spaceport') return 3.5;
  if (
    fac.role === 'hub' ||
    fac.role === 'launder' ||
    fac.role === 'armory' ||
    fac.role === 'carrier' ||
    fac.tierKey === 'megakuppel' ||
    fac.tierKey === 'grosskueche'
  ) {
    return 2.5;
  }
  if (
    fac.role === 'military' ||
    fac.role === 'temple' ||
    fac.role === 'mine' ||
    fac.role === 'smelter' ||
    fac.tierKey === 'flagship' ||
    fac.tierKey === 'kettenfiliale'
  ) {
    return 1.6;
  }
  return 1.0;
}

export interface SpatialEnforcementTarget {
  reason: 'regional_quorum' | 'single_site_default';
  regionId: string;
  triggerFacilityId?: string;
}

export interface SpatialOversightEvalOptions {
  globalSiteExposureAdd: number;
  extraExposureSpikeByFacility?: Record<string, number>;
  activeMeasureDamping: number;
  probationDampingFactor: number;
  sightingReduction: number;
}

export interface SpatialOversightResult {
  placedFacilities: PlacedFacility[];
  oversight: OperationalEquilibriumState['oversight'];
  enforcementTarget: SpatialEnforcementTarget | null;
}

/**
 * Spatial Site Oversight Engine (replaces global 0–100% authoritiesLevel countdown):
 * - Computes per-site `exposureScore` (0..100) with asymmetric EMA (instant deterioration, alpha=0.25 recovery).
 * - `exposureScore >= 72` levies a non-blocking daily fine (`Ordnungsauflage`) and increments `citationDays`.
 * - Edge Hysteresis prevents edge-flickering around 72:
 *   - `>= 72` -> `citationDays + 1`
 *   - `65..71.99` -> `Math.max(0, citationDays - 1)` (NO hard reset at 71.9!)
 *   - `< 65` -> `0`
 * - Dual Enforcement Trigger:
 *   - Criterion A: Regional capacity-weighted exposed sum `>= 3.0` for `5` days (hysteresis `2.0..2.99` -> `-1/day`, `< 2.0` -> `0`).
 *   - Criterion B: Any single facility with `citationDays >= 8` (closes single-hotspot exploit).
 */
export function evaluateSpatialOversightTick(
  state: GameState,
  opts: SpatialOversightEvalOptions
): SpatialOversightResult {
  const grid = getWorldGrid();
  const diff = DIFFICULTY_CONFIG[state.difficulty] ?? DIFFICULTY_CONFIG.standard;
  const inspectionShield = clamp(state.mods?.inspectionShield ?? 0, 0, 0.75);
  const measureSuppression = Math.abs(opts.activeMeasureDamping) * 8.5;
  const prevOversight = state.equilibrium?.oversight ?? createInitialEquilibriumState().oversight;
  const prevStreaks = prevOversight.regionStreakDays ?? {};

  const prCountByRegion: Record<string, number> = {};
  for (const fac of state.placedFacilities) {
    if (fac.specialization === 'pr_zentrale') {
      prCountByRegion[fac.regionId] = (prCountByRegion[fac.regionId] ?? 0) + 1;
    }
  }

  let maxSiteExposure = 0;
  let exposureSum = 0;
  let groundCount = 0;
  let exposedFacilityCount = 0;
  let citedFacilityCount = 0;
  let maxCitationDays = 0;
  let dailyFinesEur = 0;

  const regionHotspotAcc: Record<
    string,
    { weightedScore: number; citedCount: number; maxExposure: number }
  > = {};

  let singleSiteTrigger: SpatialEnforcementTarget | null = null;

  const nextFacilities: PlacedFacility[] = state.placedFacilities.map((fac) => {
    if (fac.role === 'satellite') {
      return {
        ...fac,
        exposureScore: 0,
        citationDays: 0,
        dailyFineEur: 0,
      };
    }

    const idx = getCellIndex(fac.gx, fac.gy);
    const localAuth = grid.authorityControl[idx] ?? 35;
    const regState = state.regions[fac.regionId];
    const isCoup = regState?.regimeStatus === 'coup';

    let roleRisk = 0;
    if (fac.role === 'launder') roleRisk += 16;
    else if (fac.role === 'armory') roleRisk += 18;
    else if (fac.role === 'temple') roleRisk += 8;
    else if (fac.role === 'hub') roleRisk += 5;
    else if (fac.role === 'mine' || fac.role === 'smelter') roleRisk += 4;
    else if (fac.role === 'spaceport') roleRisk += 7;

    const launderingCap = Math.max(1, state.domainSystems?.mafia?.launderingCapacityPerDay ?? 0);
    const launderingInflow = Math.max(0, state.domainSystems?.mafia?.dailyDirtyIncomeEur ?? 0);
    const launderUtil = clamp(launderingInflow / launderingCap, 0, 1);

    if (fac.specialization === 'schatten_waschkueche') {
      roleRisk += round2(2 + 10 * launderUtil);
    }
    if (fac.specialization === 'militaer_depot') roleRisk -= 18;
    if ((fac.installedModules ?? []).includes('hinterzimmer_safe')) {
      roleRisk += round2(1 + 5 * launderUtil);
    }

    const prRegionBonus = Math.min(18, (prCountByRegion[fac.regionId] ?? 0) * 9);
    const nextSighting =
      opts.sightingReduction > 0 && (fac.sightingScore ?? 0) > 0
        ? round2(Math.max(0, (fac.sightingScore ?? 0) - opts.sightingReduction))
        : fac.sightingScore ?? 0;

    const isFieldStudy =
      (state.unlockedNodes ?? []).includes('spc_bio_laborratten') &&
      (state.unlockedNodes ?? []).includes('spc_uni_kooperation');
    const berndOut = Boolean(state.sandboxEngines?.berndCountered);
    const rodentScale = state.sandboxEngines
      ? clamp((state.sandboxEngines.ecology.rodentPopulation ?? 25) / 85, 0.2, 1.0)
      : 1.0;
    const sightingFactor = isFieldStudy || berndOut ? 0.08 : 0.34 * rodentScale;
    const sightingContrib = nextSighting * sightingFactor;
    const localSpike = opts.extraExposureSpikeByFacility?.[fac.id] ?? 0;
    const rawCore =
      localAuth * 0.34 +
      roleRisk +
      sightingContrib +
      opts.globalSiteExposureAdd * diff.pressureMult +
      localSpike;

    let targetExposure =
      rawCore * (1 - inspectionShield) - prRegionBonus - measureSuppression - (isCoup ? 30 : 0);

    // Probation damps excess exposure above quiet baseline (18)
    if (opts.probationDampingFactor > 0 && targetExposure > 18) {
      targetExposure = 18 + (targetExposure - 18) * (1 - clamp(opts.probationDampingFactor, 0, 0.8));
    }
    targetExposure = round2(clamp(targetExposure, 0, 100));

    // Asymmetric EMA: instant deterioration, 0.25 recovery (~3-5 days)
    const prevExp = fac.exposureScore ?? 0;
    const nextExposure = round2(
      applyAsymmetricEma(prevExp, targetExposure, 0.25, targetExposure > prevExp, 0.5)
    );

    // Edge Hysteresis on citationDays (prevents 71.9 hard-reset exploit!)
    const prevCit = fac.citationDays ?? 0;
    let nextCit = 0;
    if (nextExposure >= SITE_CITATION_THRESHOLD) {
      nextCit = prevCit + 1;
    } else if (nextExposure >= SITE_CITATION_RESET_THRESHOLD) {
      nextCit = Math.max(0, prevCit - 1);
    } else {
      nextCit = 0;
    }

    let dailyFine = 0;
    if (nextExposure >= SITE_CITATION_THRESHOLD) {
      const tier = FACILITY_TIER_MAP[fac.tierKey];
      const baseFine = Math.max(
        180,
        (tier?.upkeepEur ?? 80) * 0.95 + Math.max(0, fac.dailyProfitEur) * 0.24
      );
      const repeatMult = 1 + Math.min(0.65, Math.max(0, nextCit - 1) * 0.09);
      dailyFine = round2(baseFine * repeatMult);
      citedFacilityCount += 1;
      dailyFinesEur = round2(dailyFinesEur + dailyFine);

      const acc = regionHotspotAcc[fac.regionId] ?? {
        weightedScore: 0,
        citedCount: 0,
        maxExposure: 0,
      };
      acc.weightedScore = round2(acc.weightedScore + getFacilityCapacityWeight(fac));
      acc.citedCount += 1;
      acc.maxExposure = Math.max(acc.maxExposure, nextExposure);
      regionHotspotAcc[fac.regionId] = acc;
    }

    if (nextExposure >= 55) {
      exposedFacilityCount += 1;
    }
    if (nextExposure > maxSiteExposure) maxSiteExposure = nextExposure;
    if (nextCit > maxCitationDays) maxCitationDays = nextCit;
    exposureSum += nextExposure;
    groundCount += 1;

    if (nextCit >= SITE_DEFAULT_DAYS && !singleSiteTrigger) {
      singleSiteTrigger = {
        reason: 'single_site_default',
        regionId: fac.regionId,
        triggerFacilityId: fac.id,
      };
    }

    return {
      ...fac,
      sightingScore: nextSighting,
      exposureScore: nextExposure,
      citationDays: nextCit,
      dailyFineEur: dailyFine,
    };
  });

  // Update regional hotspot streak days with matching edge hysteresis
  const allTrackedRegions = new Set<string>([
    ...Object.keys(prevStreaks),
    ...Object.keys(regionHotspotAcc),
  ]);
  const nextRegionStreakDays: Record<string, number> = {};
  const hotspotRegions: RegionalHotspotState[] = [];
  let regionalQuorumTrigger: SpatialEnforcementTarget | null = null;

  for (const rId of allTrackedRegions) {
    const acc = regionHotspotAcc[rId] ?? {
      weightedScore: 0,
      citedCount: 0,
      maxExposure: 0,
    };
    const prevStreak = prevStreaks[rId] ?? 0;
    let nextStreak = 0;
    if (acc.weightedScore >= REGION_QUORUM_WEIGHT) {
      nextStreak = prevStreak + 1;
    } else if (acc.weightedScore >= REGION_QUORUM_RESET_WEIGHT) {
      nextStreak = Math.max(0, prevStreak - 1);
    } else {
      nextStreak = 0;
    }

    if (nextStreak > 0) {
      nextRegionStreakDays[rId] = nextStreak;
    }
    if (acc.weightedScore > 0 || nextStreak > 0) {
      hotspotRegions.push({
        regionId: rId,
        weightedScore: acc.weightedScore,
        streakDays: nextStreak,
        citedCount: acc.citedCount,
        maxExposure: acc.maxExposure,
      });
    }
    if (nextStreak >= REGION_QUORUM_DAYS && !regionalQuorumTrigger) {
      regionalQuorumTrigger = {
        reason: 'regional_quorum',
        regionId: rId,
      };
    }
  }

  hotspotRegions.sort(
    (a, b) => b.streakDays - a.streakDays || b.weightedScore - a.weightedScore
  );

  const enforcementTarget = regionalQuorumTrigger ?? singleSiteTrigger;

  return {
    placedFacilities: nextFacilities,
    oversight: {
      maxSiteExposure: round2(maxSiteExposure),
      avgSiteExposure: groundCount > 0 ? round2(exposureSum / groundCount) : 0,
      exposedFacilityCount,
      citedFacilityCount,
      maxCitationDays,
      dailyFinesEur: round2(dailyFinesEur),
      globalSiteExposureAdd: round2(opts.globalSiteExposureAdd),
      hotspotRegions: hotspotRegions.slice(0, 6),
      regionStreakDays: nextRegionStreakDays,
      enforcementTriggerReason: enforcementTarget?.reason ?? null,
    },
    enforcementTarget,
  };
}

interface ChaosArcTemplate {
  id: string;
  title: string;
  summary: string;
  durationDays: number;
  severity: ChaosArcState['severity'];
  characterId: ChaosArcState['characterId'];
  choices: ChaosArcState['choices'];
}

export const CHAOS_ARC_TEMPLATES: ChaosArcTemplate[] = [
  {
    id: 'vollstreckung_bescheid',
    title: 'Regionaler Vollstreckungs-Bescheid',
    summary:
      'Gezielte Vollstreckungsmaßnahme gegen dauerhaft beanstandete Betriebsstätten: Exponierte Anlagen im Schwerpunktgebiet wurden versiegelt, Kontoguthaben oberhalb des geschützten Betriebskapital-Sockels gepfändet und eine 30-tägige Bewährungsaufsicht verhängt.',
    durationDays: 30,
    severity: 'chaos',
    characterId: 'bedenklich',
    choices: [
      {
        id: 'dir_kooperation',
        label: 'Auflagenbescheid vollumfänglich zeichnen',
        description:
          'Unterwirft die verbleibenden Betriebe einem engmaschigen Prüfprotokoll und sichert vier zusätzliche Tage Bewährungsschutz.',
        relationCharacter: 'bedenklich',
        relationDelta: 12,
        outcomeHeadline: 'Vorstand zeichnet Auflagenbescheid: Betrieb läuft unter Bewährungsaufsicht weiter.',
        outcomeBody:
          'Die Aufsichtsbehörden bestätigen den Eingang der Unterlagen. Verbliebene Standorte setzen die Versorgung unter Aufsicht fort.',
      },
      {
        id: 'dir_rechtsmittel',
        label: 'Eilantrag gegen Standortsperren einreichen',
        description:
          'Setzt juristische und politische Kontakte ein, um die regionalen Sperrfristen auf elf Tage zu verkürzen.',
        relationCharacter: 'bedenklich',
        relationDelta: -6,
        outcomeHeadline: 'Verwaltungsgericht verkürzt regionale Sperrfristen im Eilverfahren.',
        outcomeBody:
          'Gegen Hinterlegung von Verfahrensgarantien werden die regionalen Expansionssperren vorzeitig gelockert.',
      },
      {
        id: 'dir_strukturumbau',
        label: 'Liefernetz konsolidieren & Bestände bereinigen',
        description:
          'Ordnet die verbleibenden Lieferketten neu, setzt lokale Sichtungsbefunde zurück und baut akute Standort-Exponiertheit ab.',
        relationCharacter: 'bedenklich',
        relationDelta: 6,
        outcomeHeadline: 'Konzernleitung legt Sanierungs- und Konsolidierungsplan für das Kernnetz vor.',
        outcomeBody:
          'Durch die Bereinigung auffälliger Nebenlinien beruhigt sich die Prüflage an den verbleibenden Standorten.',
      },
    ],
  },
];

/**
 * Targeted Regional / Single-Site Enforcement Crackdown (Vollstreckungs-Bescheid):
 * - Triggered ONLY by real spatial oversight escalation (Criterion A: regional weighted quorum >= 3.0 for 5d,
 *   or Criterion B: single site under citation >= 8d).
 * - Seizes ONLY offending exposed facilities in the hotspot region (never wipes unrelated clean regions;
 *   always keeps >= 1 facility globally so the run remains mathematically solvable).
 * - Immediately drops 100% of closed fixed costs via `syncRegionFacilitiesFromPlaced`.
 * - Protects a 12-day working-capital floor (`Math.max(2500, remainingDailyUpkeep * 12)`), confiscating 50%
 *   of liquid EUR strictly above that floor + 100% of unsecured secondary pools.
 * - Seals the hotspot region for 21 days and grants 30-day Probation (`dampingFactor: 0.70 -> 0.0`).
 */
export function triggerAuthorityCrackdown(
  state: GameState,
  target?: SpatialEnforcementTarget
): {
  state: GameState;
  news: NewsItem;
  notice: EnforcementNoticeState;
  arc: ChaosArcState;
  telemetrySummary: string;
} {
  const totalBefore = state.placedFacilities.length;
  const maxSeizable = Math.max(0, totalBefore - 1);

  // Identify primary hotspot region
  const primaryRegionId =
    target?.regionId ??
    state.equilibrium?.oversight?.hotspotRegions?.[0]?.regionId ??
    [...state.placedFacilities]
      .sort((a, b) => (b.exposureScore ?? 0) - (a.exposureScore ?? 0))[0]?.regionId ??
    state.hqRegionId;

  const triggerReason: 'regional_quorum' | 'single_site_default' =
    target?.reason ?? 'regional_quorum';

  // Select offending facilities ONLY within the hotspot region (preserving >= 1 global facility)
  const regionCandidates = state.placedFacilities
    .filter((f) => f.regionId === primaryRegionId && f.role !== 'satellite')
    .sort((a, b) => {
      const aTrigger = target?.triggerFacilityId === a.id ? 1000 : 0;
      const bTrigger = target?.triggerFacilityId === b.id ? 1000 : 0;
      const aScore = aTrigger + (a.citationDays ?? 0) * 15 + (a.exposureScore ?? 0);
      const bScore = bTrigger + (b.citationDays ?? 0) * 15 + (b.exposureScore ?? 0);
      return bScore - aScore;
    });

  const exposedInRegion = regionCandidates.filter(
    (f) =>
      f.id === target?.triggerFacilityId ||
      (f.citationDays ?? 0) > 0 ||
      (f.exposureScore ?? 0) >= SITE_CITATION_RESET_THRESHOLD
  );

  let seizedList: PlacedFacility[] = [];
  if (maxSeizable > 0) {
    const pool = exposedInRegion.length > 0 ? exposedInRegion : regionCandidates;
    const capCount =
      triggerReason === 'single_site_default'
        ? Math.min(maxSeizable, Math.max(1, exposedInRegion.length))
        : Math.min(maxSeizable, Math.max(1, Math.min(pool.length, Math.ceil(regionCandidates.length * 0.6))));
    seizedList = pool.slice(0, capCount);
  }

  const seizedIds = new Set(seizedList.map((f) => f.id));
  const remainingFacilities: PlacedFacility[] = state.placedFacilities
    .filter((f) => !seizedIds.has(f.id))
    .map((f) =>
      f.regionId === primaryRegionId
        ? {
            ...f,
            exposureScore: round2(Math.min(f.exposureScore ?? 0, 32)),
            citationDays: 0,
            dailyFineEur: 0,
          }
        : {
            ...f,
            citationDays: Math.max(0, (f.citationDays ?? 0) - 2),
          }
    );

  const affectedRegionIds = primaryRegionId ? [primaryRegionId] : [];

  // Immediately drop 100% of closed facility counts from region records so fixed costs scale down at once
  let nextRegions: Record<string, RegionState> = syncRegionFacilitiesFromPlaced(
    state.regions,
    remainingFacilities
  );

  const sealedDays = 21;
  const probationDays = 30;
  const sealedRegionsUntilDay: Record<string, number> = {
    ...(state.governance?.probation?.sealedRegionsUntilDay ?? {}),
  };

  for (const rId of affectedRegionIds) {
    const reg = nextRegions[rId];
    if (!reg) continue;
    sealedRegionsUntilDay[rId] = state.day + sealedDays;
    nextRegions = {
      ...nextRegions,
      [rId]: {
        ...reg,
        isBlocked: true,
        blockadeDaysLeft: Math.max(reg.blockadeDaysLeft, sealedDays),
        marketShare: round2(Math.max(0, reg.marketShare * 0.84)),
      },
    };
  }

  // Compute untouchable 12-day working-capital floor from remaining facilities
  const remainingDailyUpkeepEst = remainingFacilities.reduce((sum, f) => {
    const tier = FACILITY_TIER_MAP[f.tierKey];
    return sum + (tier?.upkeepEur ?? 60) * 1.65;
  }, 0);
  const protectedFloorEur = Math.max(2500, Math.round(remainingDailyUpkeepEst * 12));
  const excessCash = Math.max(0, state.eur - protectedFloorEur);
  const confiscatedEur = Math.round(excessCash * 0.5);
  const nextEur = round2(Math.max(0, state.eur - confiscatedEur));

  // Confiscate 100% of unsecured secondary pools
  const basePools = state.resourcePools ?? createInitialResourcePools();
  const nextPools: Record<string, ResourcePoolRuntime> = {};
  const confiscatedPools: Array<{ poolId: string; amount: number }> = [];

  for (const def of RESOURCE_POOL_DEFS) {
    const prevPool = basePools[def.poolId] ?? {
      poolId: def.poolId,
      amount: 0,
      dailyProduced: 0,
      dailyConvertedOrConsumed: 0,
      dailyCapacity: 0,
      peakAmount: 0,
      bottleneckRatio: 0,
    };
    let currentAmt = prevPool.amount;
    if (
      def.poolId === 'shadow_cash' &&
      currentAmt === 0 &&
      (state.domainSystems?.mafia?.dirtyEur ?? 0) > 0
    ) {
      currentAmt = state.domainSystems.mafia.dirtyEur;
    }
    if (def.unsecuredOnCrackdown && currentAmt > 0) {
      confiscatedPools.push({ poolId: def.poolId, amount: round2(currentAmt) });
      nextPools[def.poolId] = {
        ...prevPool,
        amount: 0,
      };
    } else {
      nextPools[def.poolId] = { ...prevPool, amount: currentAmt };
    }
  }

  const nextDomainSystems = state.domainSystems
    ? {
        ...state.domainSystems,
        mafia: {
          ...state.domainSystems.mafia,
          dirtyEur: 0,
        },
        explosiv: {
          ...state.domainSystems.explosiv,
          weaponsStock: 0,
        },
        pyro: {
          ...state.domainSystems.pyro,
          fuelStockLiters: 0,
        },
      }
    : state.domainSystems;

  const prevGov = state.governance ?? createInitialGovernanceState();
  const nextGov: AuthorityGovernanceState = {
    ...prevGov,
    probation: {
      daysRemaining: probationDays,
      dampingFactor: 0.7,
      sealedRegionsUntilDay,
    },
  };

  // Clear hotspot streak for enforced region and recompute derived max exposure
  const prevEq = state.equilibrium ?? createInitialEquilibriumState();
  const nextStreaks = { ...(prevEq.oversight.regionStreakDays ?? {}) };
  if (primaryRegionId) {
    delete nextStreaks[primaryRegionId];
  }
  const newMaxExp = remainingFacilities.reduce(
    (m, f) => Math.max(m, f.exposureScore ?? 0),
    0
  );
  const nextEquilibrium: OperationalEquilibriumState = {
    ...prevEq,
    oversight: {
      ...prevEq.oversight,
      maxSiteExposure: round2(newMaxExp),
      citedFacilityCount: remainingFacilities.filter((f) => (f.citationDays ?? 0) > 0).length,
      maxCitationDays: remainingFacilities.reduce(
        (m, f) => Math.max(m, f.citationDays ?? 0),
        0
      ),
      hotspotRegions: prevEq.oversight.hotspotRegions.filter(
        (h) => h.regionId !== primaryRegionId
      ),
      regionStreakDays: nextStreaks,
      enforcementTriggerReason: null,
    },
  };

  const seqNum = (state.chaosHistory?.length ?? 0) + 1;
  const caseNumber = `AZ-${state.day}-${100 + seqNum * 17}`;
  const legalFeeEur = Math.min(
    Math.max(1200, Math.round(nextEur * 0.14)),
    Math.max(0, Math.floor(nextEur * 0.35))
  );

  const directives: EnforcementDirectiveChoice[] = [
    {
      id: 'dir_kooperation',
      label: 'Auflagenbescheid vollumfänglich zeichnen',
      description:
        'Akzeptiert die Versiegelung ohne Rechtsstreit. Verlängert die Bewährungsaufsicht auf 34 Tage und beruhigt die Prüfer spürbar.',
    },
    {
      id: 'dir_rechtsmittel',
      label: 'Eilantrag gegen Standortsperren einreichen',
      description:
        'Beauftragt Verwaltungsjuristen mit der vorzeitigen Lockerung der regionalen Sperrfrist auf elf Tage.',
      upfrontEurCost: legalFeeEur > 0 ? legalFeeEur : undefined,
      upfrontInfCost: state.inf >= 20 ? 20 : undefined,
    },
    {
      id: 'dir_strukturumbau',
      label: 'Liefernetz konsolidieren & Bestände bereinigen',
      description:
        'Bereinigt auffällige Nebenlinien an allen verbliebenen Standorten, setzt Sichtungsbefunde zurück und senkt die Standort-Exponiertheit sofort.',
    },
  ];

  const notice: EnforcementNoticeState = {
    id: `enf_${state.day}_${seqNum}`,
    day: state.day,
    caseNumber,
    triggerReason,
    primaryRegionId,
    seizedFacilitiesCount: seizedList.length,
    remainingFacilitiesCount: remainingFacilities.length,
    affectedRegionIds,
    confiscatedEur,
    protectedFloorEur,
    confiscatedPools,
    sealedDays,
    probationDays,
    directives,
  };

  const regionName = REGION_MAP[primaryRegionId]?.name ?? primaryRegionId;
  const triggerLabel =
    triggerReason === 'single_site_default'
      ? `Einzelstandort-Verzug (${SITE_DEFAULT_DAYS} Tage unter Auflage)`
      : `Regionales Schwerpunkt-Quorum (${REGION_QUORUM_DAYS} Tage ≥ 3,0)`;

  const tpl = CHAOS_ARC_TEMPLATES[0];
  const arc: ChaosArcState = {
    id: tpl.id,
    title: `${tpl.title} · ${regionName}`,
    summary: `Auslöser: ${triggerLabel} · Versiegelt: ${seizedList.length} Standorte in ${regionName} · Gepfändet: ${confiscatedEur.toLocaleString('de-DE')} € (Sockel ${protectedFloorEur.toLocaleString('de-DE')} € geschützt).`,
    startedDay: state.day,
    daysLeft: probationDays,
    totalDays: probationDays,
    severity: 'chaos',
    choices: tpl.choices.map((c) =>
      c.id === 'dir_rechtsmittel' && legalFeeEur > 0 ? { ...c, eurCost: legalFeeEur } : c
    ),
    characterId: 'bedenklich',
  };

  const telemetrySummary = `Vollstreckung (${caseNumber}, ${triggerReason} in ${regionName}): -${seizedList.length} Standorte, -${confiscatedEur} € (Sockel ${protectedFloorEur} €), 30 T. Bewährung`;
  const nextPopupSeq = (state.telemetry?.nextPopupSeq ?? 1) + 1;
  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        nextPopupSeq,
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'CHAOS' as const,
            summary: telemetrySummary,
          },
        ].slice(-250),
        popupLog: [
          ...(state.telemetry.popupLog ?? []),
          {
            seq: nextPopupSeq - 1,
            day: state.day,
            category: 'chaos' as const,
            popupId: notice.id,
            title: 'Vollstreckungs-Bescheid',
            optionsOffered: directives.map((d) => d.id),
          },
        ],
      }
    : state.telemetry;

  const nextState: GameState = {
    ...state,
    phase: 'playing',
    speed: 0,
    eur: nextEur,
    authoritiesLevel: round2(newMaxExp),
    placedFacilities: remainingFacilities,
    regions: nextRegions,
    resourcePools: nextPools,
    domainSystems: nextDomainSystems,
    governance: nextGov,
    equilibrium: nextEquilibrium,
    activeEnforcementNotice: notice,
    activeChaosArc: arc,
    telemetry: nextTelemetry,
    comedyDirector: {
      lastModalDay: state.day,
      lastReviewDay: state.comedyDirector?.lastReviewDay ?? 0,
      lastChaosDay: state.day,
      lastNpcDay: state.comedyDirector?.lastNpcDay ?? 0,
      cooldownDays: 10,
      activePace: 'eskalation',
    },
  };

  const news: NewsItem = {
    id: `news_enf_${state.day}_${seqNum}`,
    day: state.day,
    headline: `VOLLSTRECKUNG ${regionName}: ${seizedList.length} Standorte versiegelt, ${confiscatedEur.toLocaleString('de-DE')} € gepfändet – 30 Tage Bewährung.`,
    category: 'crisis',
    regionId: primaryRegionId,
  };

  return { state: nextState, news, notice, arc, telemetrySummary };
}

export function triggerFailForwardChaosArc(
  state: GameState,
  _preferredId?: string
): { state: GameState; news: NewsItem; arc: ChaosArcState; telemetrySummary: string } {
  const res = triggerAuthorityCrackdown(state);
  return {
    state: res.state,
    news: res.news,
    arc: res.arc,
    telemetrySummary: res.telemetrySummary,
  };
}

export function resolveEnforcementDirective(
  state: GameState,
  directiveId: string
): {
  state: GameState;
  news: NewsItem | null;
  telemetrySummary: string | null;
} {
  const notice = state.activeEnforcementNotice;
  const arc = state.activeChaosArc;
  if (!notice && !arc) {
    return { state, news: null, telemetrySummary: null };
  }

  const directives = notice?.directives ?? [
    {
      id: 'dir_kooperation',
      label: 'Auflagenbescheid vollumfänglich zeichnen',
      description: '',
    },
  ];
  const chosen = directives.find((d) => d.id === directiveId) ?? directives[0];

  const eurCost = chosen.upfrontEurCost ?? 0;
  const infCost = chosen.upfrontInfCost ?? 0;
  const nextEur = round2(Math.max(0, state.eur - eurCost));
  const nextInf = round2(Math.max(0, state.inf - infCost));

  let nextRegions = state.regions;
  let nextFacilities = state.placedFacilities;
  const prevGov = state.governance ?? createInitialGovernanceState();
  let nextProbation = { ...prevGov.probation };
  const prevEq = state.equilibrium ?? createInitialEquilibriumState();
  let nextEq = prevEq;

  let outcomeHeadline = 'Auflagen bestätigt: Wiederaufbau unter Bewährung gestartet.';

  if (chosen.id === 'dir_kooperation') {
    nextProbation = {
      ...nextProbation,
      daysRemaining: Math.max(nextProbation.daysRemaining, 34),
      dampingFactor: 0.72,
    };
    nextFacilities = state.placedFacilities.map((f) => ({
      ...f,
      exposureScore: round2(Math.max(0, (f.exposureScore ?? 0) - 8)),
    }));
    outcomeHeadline =
      'Auflagen akzeptiert: Aufsichtsbehörden bestätigen 34-tägige Bewährungsfrist.';
  } else if (chosen.id === 'dir_rechtsmittel') {
    const reducedDays = 11;
    const nextSealed: Record<string, number> = {};
    for (const [rId, untilDay] of Object.entries(nextProbation.sealedRegionsUntilDay)) {
      nextSealed[rId] = Math.min(untilDay, state.day + reducedDays);
    }
    nextProbation = {
      ...nextProbation,
      sealedRegionsUntilDay: nextSealed,
    };
    nextRegions = { ...state.regions };
    for (const rId of notice?.affectedRegionIds ?? []) {
      const reg = nextRegions[rId];
      if (reg && reg.isBlocked) {
        nextRegions[rId] = {
          ...reg,
          blockadeDaysLeft: Math.min(reg.blockadeDaysLeft, reducedDays),
        };
      }
    }
    outcomeHeadline =
      'Eilantrag stattgegeben: Regionale Standortsperren auf elf Tage verkürzt.';
  } else if (chosen.id === 'dir_strukturumbau') {
    nextFacilities = state.placedFacilities.map((f) => ({
      ...f,
      sightingScore: 0,
      exposureScore: round2(Math.max(0, (f.exposureScore ?? 0) - 14)),
      citationDays: Math.max(0, (f.citationDays ?? 0) - 3),
    }));
    nextEq = {
      ...prevEq,
      trustFactor: round2(Math.min(1.0, prevEq.trustFactor + 0.06)),
    };
    outcomeHeadline =
      'Sanierungsplan umgesetzt: Verbliebene Standorte bereinigt und Exponiertheit reduziert.';
  }

  const newMaxExp = nextFacilities.reduce(
    (m, f) => Math.max(m, f.exposureScore ?? 0),
    0
  );
  nextEq = {
    ...nextEq,
    oversight: {
      ...nextEq.oversight,
      maxSiteExposure: round2(newMaxExp),
    },
  };

  const characters = state.characters ?? createInitialCharacters();
  const relDelta = chosen.id === 'dir_rechtsmittel' ? -6 : 10;
  const nextChars = updateCharacterRelation(characters, 'bedenklich', relDelta, state.day);

  const caseLabel = notice?.caseNumber ?? arc?.id ?? 'vollstreckung';
  const nextHistory = [
    ...(state.chaosHistory ?? []),
    {
      day: state.day,
      arcId: caseLabel,
      title: `Vollstreckungs-Bescheid ${caseLabel}`,
      outcome: outcomeHeadline,
    },
  ];

  const prevRecords = state.almanac?.records ?? {
    maxScoville: 1200,
    maxPricePerPortion: 5,
    maxIceMeltedPct: 0,
    totalChaosArcsSurvived: 0,
    maxDirtyCashEur: 0,
    longestRunDay: state.day,
    totalReviewsGenerated: 0,
    totalRocketsLaunched: 0,
  };

  const telemetrySummary = `Vollstreckungs-Direktive gewählt (${caseLabel}): ${chosen.label}`;
  const nextPopupSeq = (state.telemetry?.nextPopupSeq ?? 1) + 1;
  const nextTelemetry = state.telemetry
    ? {
        ...state.telemetry,
        nextPopupSeq,
        actions: [
          ...state.telemetry.actions,
          {
            day: state.day,
            kind: 'CHAOS' as const,
            summary: telemetrySummary,
          },
        ].slice(-250),
        eventLedger: [
          ...(state.telemetry.eventLedger ?? []),
          {
            day: state.day,
            eventId: caseLabel,
            triggerCause: notice?.triggerReason ?? 'spatial_enforcement',
            optionsOffered: directives.map((c) => c.id),
            chosenOption: chosen.id,
            wasGearCounter: false,
            authoritiesDelta: round2(newMaxExp - state.authoritiesLevel),
            cashDelta: round2(nextEur - state.eur),
          },
        ],
        popupLog: [
          ...(state.telemetry.popupLog ?? []),
          {
            seq: nextPopupSeq - 1,
            day: state.day,
            category: 'chaos' as const,
            popupId: notice?.id ?? caseLabel,
            title: `Vollstreckungs-Bescheid ${caseLabel}`,
            optionsOffered: directives.map((c) => c.id),
            chosenOptionId: chosen.id,
            chosenOptionLabel: chosen.label,
            outcomeSummary: outcomeHeadline,
          },
        ],
      }
    : state.telemetry;

  const nextState: GameState = {
    ...state,
    activeEnforcementNotice: null,
    activeChaosArc: null,
    effectiveCompanyName: state.companyName,
    eur: nextEur,
    inf: nextInf,
    authoritiesLevel: round2(newMaxExp),
    regions: nextRegions,
    placedFacilities: nextFacilities,
    equilibrium: nextEq,
    governance: {
      ...prevGov,
      probation: nextProbation,
    },
    characters: nextChars,
    chaosHistory: nextHistory,
    telemetry: nextTelemetry,
    speed: 1,
    almanac: {
      discoveredComboNames: state.almanac?.discoveredComboNames ?? [],
      discoveredTrophies: Array.from(
        new Set([...(state.almanac?.discoveredTrophies ?? []), 'trophy_fail_forward'])
      ),
      records: {
        ...prevRecords,
        totalChaosArcsSurvived: prevRecords.totalChaosArcsSurvived + 1,
      },
      unseenCount: (state.almanac?.unseenCount ?? 0) + 1,
    },
  };

  const news: NewsItem = {
    id: `news_enf_done_${caseLabel}_${state.day}`,
    day: state.day,
    headline: outcomeHeadline,
    category: 'warning',
  };

  return { state: nextState, news, telemetrySummary };
}

export function resolveChaosArcChoice(
  state: GameState,
  choiceId: string
): {
  state: GameState;
  news: NewsItem | null;
  arc: ChaosArcState | null;
  choice: ChaosArcState['choices'][number] | null;
  telemetrySummary: string | null;
} {
  const prevArc = state.activeChaosArc;
  const matchedChoice =
    prevArc?.choices.find((c) => c.id === choiceId) ?? prevArc?.choices[0] ?? null;
  const res = resolveEnforcementDirective(state, choiceId);
  return {
    state: res.state,
    news: res.news,
    arc: prevArc ?? null,
    choice: matchedChoice,
    telemetrySummary: res.telemetrySummary,
  };
}
