import React from 'react';
import {
  FACILITY_TIER_LABELS,
  REGION_MAP,
  RESOURCE_POOL_DEFS,
  SYSTEM_TAGS,
  SYSTEM_TAG_MAP,
} from '../data';
import { formatAuditFindingForUi } from '../engine/auditFormatter';
import {
  createInitialGovernanceState,
  getGovernanceMeasureQuote,
  getSkepticismEffectiveness,
  getSkepticismLabel,
  GOVERNANCE_MEASURE_DEFS,
} from '../engine/chaosEngine';
import { createInitialEquilibriumState } from '../engine/primitiveEngine';
import type {
  GameState,
  GovernanceMeasureId,
  TempProfile,
} from '../types/game';

export interface AnalyticsPanelProps {
  state: GameState;
  onStartPreventionMeasure?: (measureId: GovernanceMeasureId) => void;
}

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

function fmtSignedEur(n: number): string {
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${Math.round(n).toLocaleString('de-DE')} €`;
}

const TEMP_LABELS: Record<TempProfile, { title: string; summary: string }> = {
  hot: {
    title: 'Heiß-Rezeptur',
    summary:
      'Stabil in kalten und gemäßigten Märkten; erhöhte Kühl- und Verderbreibung in heißen Klimazonen.',
  },
  cold: {
    title: 'Kalt-Rezeptur',
    summary:
      'Stabil in warmen und tropischen Märkten; Absatzreibung in Frostregionen ohne Heiß-Ausgleich.',
  },
  dual: {
    title: 'Zwei-Zonen-Temperierung',
    summary: 'Klimastabil über sämtliche Kontinental- und Jahreszeitenzonen.',
  },
};

const MEASURE_ORDER: GovernanceMeasureId[] = [
  'chargen_rueckruf',
  'compliance_etat',
  'standort_umbau',
];

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  state,
  onStartPreventionMeasure,
}) => {
  const { physics, finance, causalQueue, mods } = state;
  const governance = state.governance ?? createInitialGovernanceState();
  const eq = state.equilibrium ?? createInitialEquilibriumState();
  const renderedFindings = (state.auditFindings ?? []).map(formatAuditFindingForUi);

  const skepticismEffPct = Math.round(
    getSkepticismEffectiveness(governance.skepticismLevel) * 100
  );
  const skepticismLabel = getSkepticismLabel(governance.skepticismLevel);
  const quietDaysSinceMeasure =
    governance.lastMeasureDay > 0 ? Math.max(0, state.day - governance.lastMeasureDay) : null;

  const sealedRegionEntries = Object.entries(
    governance.probation?.sealedRegionsUntilDay ?? {}
  )
    .filter(([, untilDay]) => untilDay > state.day)
    .map(([regionId, untilDay]) => ({
      regionId,
      name: REGION_MAP[regionId]?.name ?? regionId,
      daysLeft: Math.max(1, untilDay - state.day),
    }));

  const citedFacilities = state.placedFacilities
    .filter((f) => (f.citationDays ?? 0) > 0 || (f.exposureScore ?? 0) >= 65)
    .sort((a, b) => (b.citationDays ?? 0) - (a.citationDays ?? 0) || (b.exposureScore ?? 0) - (a.exposureScore ?? 0))
    .slice(0, 8);

  const activeHotspots = (eq.oversight?.hotspotRegions ?? [])
    .filter((h) => h.weightedScore >= 1.0 || h.streakDays > 0)
    .sort((a, b) => b.streakDays - a.streakDays || b.weightedScore - a.weightedScore)
    .slice(0, 6);

  const activePools = RESOURCE_POOL_DEFS.map((def) => {
    const rt = state.resourcePools?.[def.poolId];
    return {
      def,
      amount: rt?.amount ?? 0,
      dailyProduced: rt?.dailyProduced ?? 0,
      dailyOutflow: rt?.dailyConvertedOrConsumed ?? 0,
      dailyCapacity: rt?.dailyCapacity ?? 0,
    };
  }).filter(
    (entry) =>
      entry.amount > 0.01 ||
      entry.dailyProduced > 0.01 ||
      entry.dailyOutflow > 0.01 ||
      entry.dailyCapacity > 0.01
  );

  const activeTagEntries = SYSTEM_TAGS.filter((t) => (mods.activeTags[t.id] ?? 0) > 0).map(
    (t) => ({ def: t, count: mods.activeTags[t.id] ?? 0 })
  );

  const tempMeta = TEMP_LABELS[physics.temp];
  const maxExp = eq.oversight?.maxSiteExposure ?? 0;
  const citedCount = eq.oversight?.citedFacilityCount ?? 0;
  const oversightStatusLabel =
    citedCount > 0
      ? `${citedCount} ${citedCount === 1 ? 'Standort unter Auflage' : 'Standorte unter Auflage'}`
      : maxExp >= 55
      ? 'Erhöhte Standort-Beobachtung'
      : 'Unauffällige Regelaufsicht';

  return (
    <div className="min-h-full bg-[#171513] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Aktenkopf / Dossier Masthead */}
        <header className="dossier-sheet px-6 py-5 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#C7BBA6] pb-4">
            <div>
              <div className="font-mono text-xs tracking-wide text-[#57534E] tabular-nums">
                Konzern-Hauptakte · Tag {state.day} · {finance.seasonLabel}
              </div>
              <h1
                className="mt-1 font-display text-2xl font-semibold text-[#1C1917] sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Revisions-, Rechts- &amp; Bilanzbericht —{' '}
                {state.effectiveCompanyName ?? state.companyName}
              </h1>
            </div>
            <div className="text-left sm:text-right">
              <div className="font-mono text-xs text-[#57534E]">Liquide Hauptkasse</div>
              <div className="font-mono text-xl font-semibold text-[#1C1917] tabular-nums">
                {fmtEur(state.eur)}
              </div>
              <div className="font-mono text-xs text-[#57534E] tabular-nums">
                Weltmarkt {state.globalMarketShare.toFixed(1)} % · {finance.totalFacilities}{' '}
                Standorte
              </div>
            </div>
          </div>

          <p className="mt-3 max-w-prose font-prose text-[15px] leading-[1.65] text-[#57534E]">
            Zusammenfassende Nachprüfung der laufenden Konzernvorlagen, Lieferketten,
            Nebenbuchhaltungen und behördlichen Auflagen. Sämtliche Feststellungen beruhen auf
            den real verbuchten Tagesbewegungen.
          </p>
        </header>

        {/* 01. Interner Revisions- & Laborbericht (Ex-Post Kausal-Anker) */}
        <section className="dossier-sheet px-6 py-6 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
            <h2 className="font-display text-xl font-semibold text-[#1C1917]">
              01. Interner Revisions- &amp; Laborbericht
            </h2>
            <span className="font-mono text-xs text-[#57534E] tabular-nums">
              {renderedFindings.length}{' '}
              {renderedFindings.length === 1 ? 'Prüfvermerk' : 'Prüfvermerke'}
            </span>
          </div>

          {renderedFindings.length === 0 ? (
            <div className="dossier-recessed mt-4 px-5 py-5">
              <p className="max-w-prose font-prose text-[15px] leading-[1.68] text-[#1C1917]">
                Für den laufenden Abrechnungszeitraum liegen keine außergewöhnlichen
                Beanstandungen der Innenrevision vor. Kühlketten, Bestandsbücher und
                Standortabrechnungen bewegen sich im regulären Toleranzbereich.
              </p>
            </div>
          ) : (
            <div className="mt-2 divide-y divide-[#C7BBA6]">
              {renderedFindings.map((item) => {
                const severityColor =
                  item.severity === 'kritisch'
                    ? 'text-[#991B1B]'
                    : item.severity === 'warnung'
                    ? 'text-[#854D0E]'
                    : 'text-[#14532D]';

                return (
                  <article key={item.id} className="py-4 first:pt-3 last:pb-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
                      <span className={`font-mono font-semibold ${severityColor}`}>
                        {item.severityLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-mono ${
                          item.origin === 'external_environment'
                            ? 'text-[#854D0E]'
                            : item.origin === 'operational_network'
                            ? 'text-[#1C1917]'
                            : 'text-[#57534E]'
                        }`}
                      >
                        {item.originLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.departmentLabel}</span>
                      {item.sourceNodeName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Ursache: Vorlage „{item.sourceNodeName}“</span>
                        </>
                      )}
                      {item.regionNames.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Betroffen: {item.regionNames.join(', ')}</span>
                        </>
                      )}
                    </div>

                    <h3
                      className="mt-1 font-display text-lg font-semibold text-[#1C1917]"
                      style={{ textWrap: 'balance' }}
                    >
                      {item.headline}
                    </h3>

                    <p className="mt-1.5 max-w-prose font-prose text-[15px] leading-[1.68] text-[#1C1917]">
                      {item.body}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 02. Standort-Aufsicht, Ordnungsauflagen & Prävention */}
        <section className="dossier-sheet px-6 py-6 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#C7BBA6] pb-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                02. Standort-Aufsicht, Auflagen &amp; Prävention
              </h2>
              <p className="mt-0.5 font-prose text-sm text-[#57534E]">
                Auffällige Betriebsstätten erhalten ab Exponiertheit 72 laufende Ordnungsauflagen.
                Ein regionaler Schwerpunkt (Last ≥ 3,0 über 5 Tage) oder ein Einzelstandort im
                Verzug (8 Tage) löst eine gezielte Vollstreckung aus.
              </p>
            </div>
            <div className="text-left font-mono tabular-nums sm:text-right">
              <div
                className={`text-lg font-semibold ${
                  citedCount > 0
                    ? 'text-[#991B1B]'
                    : maxExp >= 55
                    ? 'text-[#854D0E]'
                    : 'text-[#1C1917]'
                }`}
              >
                Spitzen-Exponiertheit: {maxExp.toFixed(1)} / 100
              </div>
              <div className="text-xs text-[#57534E]">
                {oversightStatusLabel}
                {(eq.oversight?.dailyFinesEur ?? 0) > 0
                  ? ` · Bußgelder ${fmtEur(eq.oversight.dailyFinesEur)}/Tag`
                  : ''}
              </div>
            </div>
          </div>

          {/* Kennzahlenstreifen der Rechtsabteilung */}
          <div className="dossier-recessed mt-4 grid gap-4 px-5 py-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-[#57534E]">Prüfer-Einschätzung</div>
              <div className="mt-0.5 font-display text-base font-semibold text-[#1C1917]">
                {skepticismLabel}
              </div>
              <div className="mt-0.5 font-mono text-xs text-[#57534E] tabular-nums">
                Wirksamkeit {skepticismEffPct} %
                {quietDaysSinceMeasure !== null && governance.skepticismLevel > 0
                  ? ` · Erholung in ${Math.max(0, 45 - quietDaysSinceMeasure)} ruhigen T.`
                  : ''}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#57534E]">Bewährungsaufsicht</div>
              {governance.probation.daysRemaining > 0 ? (
                <>
                  <div className="mt-0.5 font-mono text-base font-semibold text-[#14532D] tabular-nums">
                    Aktiv · noch {governance.probation.daysRemaining} Tage
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#57534E] tabular-nums">
                    Standort-Exponiertheit gedämpft um −
                    {Math.round(governance.probation.dampingFactor * 100)} %
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-0.5 font-display text-base font-semibold text-[#1C1917]">
                    Keine laufende Bewährung
                  </div>
                  <div className="mt-0.5 text-xs text-[#57534E]">
                    Abschirmung −{Math.round((mods.inspectionShield ?? 0) * 100)} % durch
                    Konzernstruktur
                  </div>
                </>
              )}
            </div>

            <div>
              <div className="text-xs text-[#57534E]">Behördliche Sperrgebiete</div>
              {sealedRegionEntries.length > 0 ? (
                <div className="mt-0.5 space-y-0.5 font-mono text-xs text-[#991B1B] tabular-nums">
                  {sealedRegionEntries.map((entry) => (
                    <div key={entry.regionId}>
                      {entry.name} · noch {entry.daysLeft} T. versiegelt
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="mt-0.5 font-display text-base font-semibold text-[#1C1917]">
                    Keine Versiegelungen
                  </div>
                  <div className="mt-0.5 text-xs text-[#57534E]">
                    Sämtliche Ländermärkte zugänglich
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Aktive Ordnungsauflagen & Regionale Schwerpunkte */}
          {(citedFacilities.length > 0 || activeHotspots.length > 0) && (
            <div className="mt-4 grid gap-4 border-t border-[#C7BBA6] pt-4 lg:grid-cols-2">
              <div>
                <div className="text-xs font-semibold text-[#57534E]">
                  Standorte im Prüfungsfokus ({citedFacilities.length})
                </div>
                {citedFacilities.length === 0 ? (
                  <p className="mt-2 font-prose text-xs italic text-[#57534E]">
                    Keine einzelnen Betriebsstätten im Grenzbereich.
                  </p>
                ) : (
                  <dl className="mt-2 divide-y divide-[#C7BBA6]/70 text-xs">
                    {citedFacilities.map((fac) => {
                      const facName =
                        state.facilityNames?.[fac.id] ||
                        FACILITY_TIER_LABELS[fac.tierKey] ||
                        fac.tierKey;
                      const regName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
                      const cited = (fac.citationDays ?? 0) > 0;
                      return (
                        <div
                          key={fac.id}
                          className="flex items-baseline justify-between gap-2 py-1.5"
                        >
                          <dt className="min-w-0 truncate font-prose text-[#1C1917]">
                            <span className="font-semibold">{facName}</span>
                            <span className="mx-1 text-[#57534E]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[#57534E]">{regName}</span>
                          </dt>
                          <dd className="shrink-0 font-mono tabular-nums">
                            <span
                              className={
                                cited
                                  ? 'font-semibold text-[#991B1B]'
                                  : 'text-[#854D0E]'
                              }
                            >
                              {Math.round(fac.exposureScore ?? 0)}/100
                            </span>
                            {cited && (
                              <span className="ml-1.5 text-[#991B1B]">
                                · Auflage {fac.citationDays}/8 T.
                                {(fac.dailyFineEur ?? 0) > 0
                                  ? ` (−${Math.round(fac.dailyFineEur ?? 0)} €)`
                                  : ''}
                              </span>
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-[#57534E]">
                  Regionale Prüfungs-Schwerpunkte ({activeHotspots.length})
                </div>
                {activeHotspots.length === 0 ? (
                  <p className="mt-2 font-prose text-xs italic text-[#57534E]">
                    Kein regionales Schwerpunkt-Quorum (≥ 3,0) im Aufbau.
                  </p>
                ) : (
                  <dl className="mt-2 divide-y divide-[#C7BBA6]/70 text-xs">
                    {activeHotspots.map((hs) => {
                      const regName = REGION_MAP[hs.regionId]?.name ?? hs.regionId;
                      const isQuorum = hs.weightedScore >= 3.0;
                      return (
                        <div
                          key={hs.regionId}
                          className="flex items-baseline justify-between gap-2 py-1.5"
                        >
                          <dt className="font-prose font-semibold text-[#1C1917]">{regName}</dt>
                          <dd className="shrink-0 font-mono tabular-nums">
                            <span
                              className={
                                isQuorum ? 'font-semibold text-[#991B1B]' : 'text-[#854D0E]'
                              }
                            >
                              Last {hs.weightedScore.toFixed(1).replace('.', ',')} / 3,0
                            </span>
                            <span className="ml-1.5 text-[#57534E]">
                              · Quorum {hs.streakDays}/5 T. ({hs.citedCount} Standorte)
                            </span>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
              </div>
            </div>
          )}

          {/* Laufende Mandate */}
          {governance.activeMeasures.length > 0 && (
            <div className="mt-4 border-t border-[#C7BBA6] pt-4">
              <div className="text-xs font-semibold text-[#57534E]">
                Laufende Anordnungen ({governance.activeMeasures.length})
              </div>
              <div className="mt-2 divide-y divide-[#C7BBA6]/70">
                {governance.activeMeasures.map((active) => {
                  const def = GOVERNANCE_MEASURE_DEFS[active.measureId];
                  const isWarmup = active.warmupDaysLeft > 0;
                  return (
                    <div
                      key={`${active.measureId}-${active.startedDay}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-[#1C1917]">{def.title}</span>
                        <span className="mx-1.5 text-[#57534E]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-[#57534E]">{def.department}</span>
                      </div>
                      <div className="font-mono text-xs tabular-nums">
                        {isWarmup ? (
                          <span className="text-[#854D0E]">
                            Vorlauf: greift in {active.warmupDaysLeft} T.
                          </span>
                        ) : (
                          <span className="text-[#14532D]">
                            Wirksam: noch {active.activeDaysLeft} T. (−
                            {active.effectiveDailyDamping.toFixed(2)} Pkt./Tag)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Verfügbare Präventions-Maßnahmen */}
          <div className="mt-5 divide-y divide-[#C7BBA6] border-t border-[#C7BBA6]">
            {MEASURE_ORDER.map((measureId) => {
              const def = GOVERNANCE_MEASURE_DEFS[measureId];
              const quote = getGovernanceMeasureQuote(state, measureId);

              return (
                <div
                  key={measureId}
                  className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="font-display text-base font-semibold text-[#1C1917]">
                        {def.title}
                      </h3>
                      <span className="text-xs text-[#57534E]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-[#57534E]">{def.department}</span>
                    </div>

                    <p className="mt-1 max-w-prose font-prose text-[15px] leading-[1.65] text-[#1C1917]">
                      {def.proseDesc}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs text-[#57534E] tabular-nums">
                      <span>Sofortetat: {fmtEur(quote.upfrontEur)}</span>
                      {quote.upfrontInf > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{quote.upfrontInf} INF</span>
                        </>
                      )}
                      {quote.dailyUpkeepEur > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Honorar: {fmtEur(quote.dailyUpkeepEur)}/Tag</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        Vorlauf: {quote.warmupDays} T. / Laufzeit: {quote.activeDays} T.
                      </span>
                    </div>

                    {!quote.canStart && quote.reason && (
                      <div className="mt-1 text-xs text-[#991B1B]">{quote.reason}</div>
                    )}
                  </div>

                  <div className="shrink-0 sm:pt-1">
                    <button
                      type="button"
                      disabled={!quote.canStart || !onStartPreventionMeasure}
                      onClick={() => onStartPreventionMeasure?.(measureId)}
                      className={`min-h-[40px] whitespace-nowrap border px-4 py-2 text-xs font-semibold transition ${
                        quote.canStart && onStartPreventionMeasure
                          ? 'border-[#1C1917] bg-[#1C1917] text-[#F5EFE4] hover:bg-[#312C27]'
                          : 'cursor-not-allowed border-[#C7BBA6] bg-[#DDD2BE] text-[#78716C]'
                      }`}
                    >
                      {quote.alreadyActive ? 'Läuft bereits' : 'Maßnahme anordnen'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Zweispaltige Hauptbuchhaltung & Laborblatt */}
        <div className="grid items-stretch gap-6 lg:grid-cols-2">
          {/* 03. Tages-Finanzbericht & Betriebskennzahlen */}
          <section className="dossier-sheet flex flex-col justify-between px-6 py-6 sm:px-8">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
                <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                  03. Tages-Finanzbericht
                </h2>
                <span
                  className={`font-mono text-base font-semibold tabular-nums ${
                    finance.netProfitEur >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]'
                  }`}
                >
                  {fmtSignedEur(finance.netProfitEur)}/Tag
                </span>
              </div>

              <dl className="mt-4 divide-y divide-[#C7BBA6]/70 text-sm">
                <div className="flex items-center justify-between py-2">
                  <dt className="font-prose text-[#1C1917]">Bruttoumsatz</dt>
                  <dd className="font-mono font-medium text-[#1C1917] tabular-nums">
                    {fmtEur(finance.grossRevenueEur)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="font-prose text-[#991B1B]">
                    Verderb-Abschreibung ({(finance.avgSpoilageRate * 100).toFixed(1)} %)
                  </dt>
                  <dd className="font-mono font-medium text-[#991B1B] tabular-nums">
                    −{fmtEur(finance.spoilageLossEur)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2 font-semibold">
                  <dt className="font-prose text-[#1C1917]">Realisierter Nettoumsatz</dt>
                  <dd className="font-mono text-[#1C1917] tabular-nums">
                    {fmtEur(finance.netRevenueEur)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 text-xs text-[#57534E]">
                  <dt>Standortmieten &amp; Pacht</dt>
                  <dd className="font-mono tabular-nums">−{fmtEur(finance.rentEur)}</dd>
                </div>
                <div className="flex items-center justify-between py-1.5 text-xs text-[#57534E]">
                  <dt>Personal, Küchenbetrieb &amp; Koordinationsstab</dt>
                  <dd className="font-mono tabular-nums">−{fmtEur(finance.staffEur)}</dd>
                </div>
                <div className="flex items-center justify-between py-1.5 text-xs text-[#57534E]">
                  <dt>Rohstoffe &amp; Rezeptur</dt>
                  <dd className="font-mono tabular-nums">
                    −{fmtEur(finance.ingredientsEur ?? 0)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 text-xs text-[#57534E]">
                  <dt>Logistik &amp; Ferntransport</dt>
                  <dd className="font-mono tabular-nums">−{fmtEur(finance.logisticsEur)}</dd>
                </div>
                {(finance.tributeEur ?? 0) > 0 && (
                  <div className="flex items-center justify-between py-1.5 text-xs text-[#991B1B]">
                    <dt>Sonderabgaben &amp; Schutzgelder</dt>
                    <dd className="font-mono tabular-nums">
                      −{fmtEur(finance.tributeEur ?? 0)}
                    </dd>
                  </div>
                )}
                {(finance.oversightFinesEur ?? 0) > 0 && (
                  <div className="flex items-center justify-between py-1.5 text-xs text-[#991B1B]">
                    <dt>Ordnungsbußgelder &amp; Auflagen</dt>
                    <dd className="font-mono tabular-nums">
                      −{fmtEur(finance.oversightFinesEur ?? 0)}
                    </dd>
                  </div>
                )}
                {(finance.overdraftInterestEur ?? 0) > 0 && (
                  <div className="flex items-center justify-between py-1.5 text-xs text-[#991B1B]">
                    <dt>Überziehungs- &amp; Dispozins</dt>
                    <dd className="font-mono tabular-nums">
                      −{fmtEur(finance.overdraftInterestEur ?? 0)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between py-2 font-semibold">
                  <dt className="font-prose text-[#1C1917]">Summe Betriebsaufwand</dt>
                  <dd className="font-mono text-[#991B1B] tabular-nums">
                    −{fmtEur(finance.totalCostsEur)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="dossier-recessed mt-5 grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3.5 sm:grid-cols-3">
              <div>
                <div className="text-[11px] text-[#57534E]">Portionen / Tag</div>
                <div className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
                  {Math.round(finance.totalPortions).toLocaleString('de-DE')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#57534E]">Umsatzrendite</div>
                <div
                  className={`font-mono text-sm font-semibold tabular-nums ${
                    (finance.profitMarginPct ?? 0) >= 10
                      ? 'text-[#14532D]'
                      : (finance.profitMarginPct ?? 0) >= 0
                      ? 'text-[#854D0E]'
                      : 'text-[#991B1B]'
                  }`}
                >
                  {(finance.profitMarginPct ?? 0).toFixed(1)} %
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#57534E]">Standort-Überlappung</div>
                <div className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
                  {(finance.cannibalizationPct ?? 0).toFixed(1)} %
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#57534E]">Forschung &amp; Entwicklung</div>
                <div className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
                  +{finance.rndGain.toFixed(1)} / Tag
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#57534E]">Einfluss-Zuwachs</div>
                <div className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
                  +{finance.infGain.toFixed(1)} / Tag
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#57534E]">Depot-Auslastung / Unterv.</div>
                <div className="font-mono text-sm font-semibold text-[#1C1917] tabular-nums">
                  {(finance.avgHubUtilizationPct ?? 0).toFixed(0)} % ·{' '}
                  {finance.undersuppliedCount ?? 0}
                </div>
              </div>
            </div>
          </section>

          {/* 04. Rezeptur- & Transport-Laborblatt (ohne Spoiler-Gate-Badges!) */}
          <section className="dossier-sheet flex flex-col justify-between px-6 py-6 sm:px-8">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
                <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                  04. Rezeptur- &amp; Transport-Laborblatt
                </h2>
                <span className="font-mono text-xs text-[#57534E]">{tempMeta.title}</span>
              </div>

              <div className="dossier-recessed mt-4 px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#57534E]">
                    Transport-Haltbarkeit
                  </span>
                  <span className="font-mono text-xl font-semibold text-[#1C1917] tabular-nums">
                    {physics.shelfLifeDays >= 999 ? 'Unbegrenzt' : `${physics.shelfLifeDays} Tage`}
                  </span>
                </div>
                <p className="mt-1.5 font-prose text-xs leading-relaxed text-[#57534E]">
                  {tempMeta.summary}
                </p>
              </div>

              <div className="mt-5 space-y-4">
                {[
                  {
                    label: 'Transport-Stabilität',
                    value: physics.stability,
                    note: 'Bestimmt Bruchsicherheit und zulässige Ferntransportmittel.',
                  },
                  {
                    label: 'Nährwertdichte',
                    value: physics.nutrition,
                    note: 'Maßgeblich für Sättigung, Großabnehmer und Versorgungsaufträge.',
                  },
                  {
                    label: 'Natürlichkeit',
                    value: physics.naturalness,
                    note: 'Beeinflusst Gäste-Vertrauen sowie Lebensmittelprüfungen.',
                  },
                  {
                    label: 'Bindungs- & Gewöhnungsgrad',
                    value: physics.addiction,
                    note: 'Steigert Wiederkaufrate, weckt bei hohen Werten jedoch Aufsichtsbehörden.',
                  },
                ].map((metric) => (
                  <div key={metric.label}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-semibold text-[#1C1917]">{metric.label}</span>
                      <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                        {metric.value} / 100
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden border border-[#C7BBA6] bg-[#DDD2BE]">
                      <div
                        className="h-full bg-[#1C1917]"
                        style={{
                          width: `${Math.max(0, Math.min(100, metric.value))}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1 font-prose text-xs text-[#57534E]">{metric.note}</p>
                  </div>
                ))}
              </div>
            </div>

            {activeTagEntries.length > 0 && (
              <div className="mt-5 border-t border-[#C7BBA6] pt-3">
                <div className="text-xs font-semibold text-[#57534E]">
                  Vermerkte Betriebseigenschaften ({activeTagEntries.length})
                </div>
                <p className="mt-1 font-prose text-xs leading-relaxed text-[#1C1917]">
                  {activeTagEntries
                    .map(({ def, count }) => (count > 1 ? `${def.name} (${count}×)` : def.name))
                    .join(' · ')}
                </p>
              </div>
            )}
          </section>
        </div>

        {/* 05. Bestands- & Nebenbuchhaltung (Generisch aus RESOURCE_POOL_DEFS) */}
        <section className="dossier-sheet px-6 py-6 sm:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
            <h2 className="font-display text-xl font-semibold text-[#1C1917]">
              05. Bestands- &amp; Nebenbuchhaltung
            </h2>
            <span className="font-mono text-xs text-[#57534E]">
              Sonderbestände &amp; Sachkonten
            </span>
          </div>

          {activePools.length === 0 ? (
            <p className="mt-4 max-w-prose font-prose text-[15px] leading-[1.68] text-[#57534E]">
              Derzeit werden ausschließlich reguläre Euro-, Forschungs- und Einflusskonten
              geführt. Keine aktiven Nebenbestände oder Sonderlager verzeichnet.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#C7BBA6] text-xs text-[#57534E]">
                    <th className="py-2 pr-4 font-semibold">Bestandskonto</th>
                    <th className="px-3 py-2 text-right font-semibold">Lagerbestand</th>
                    <th className="px-3 py-2 text-right font-semibold">Zugang / Tag</th>
                    <th className="px-3 py-2 text-right font-semibold">Abgang / Umwandlung</th>
                    <th className="py-2 pl-3 text-right font-semibold">Sicherung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C7BBA6]/70 font-mono text-xs tabular-nums">
                  {activePools.map((entry) => {
                    return (
                      <tr key={entry.def.poolId}>
                        <td className="py-2.5 pr-4 font-prose text-sm font-medium text-[#1C1917]">
                          {entry.def.label}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#1C1917]">
                          {Math.round(entry.amount).toLocaleString('de-DE')} {entry.def.unit}
                          {entry.dailyCapacity > 0
                            ? ` (Kap. ${Math.round(entry.dailyCapacity).toLocaleString('de-DE')}/T.)`
                            : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[#14532D]">
                          +{entry.dailyProduced.toFixed(1)} {entry.def.unit}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[#57534E]">
                          −{entry.dailyOutflow.toFixed(1)} {entry.def.unit}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-prose">
                          {entry.def.unsecuredOnCrackdown ? (
                            <span className="text-[#991B1B]">Pfändbar bei Vollstreckung</span>
                          ) : (
                            <span className="text-[#57534E]">Betriebsgebunden</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 06. Laufende Markt- & Standort-Gleichgewichte & Wiedervorlagen */}
        <div className="grid items-stretch gap-6 lg:grid-cols-3">
          <section className="dossier-sheet px-6 py-6 sm:px-8 lg:col-span-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
              <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                06. Laufende Markt- &amp; Standort-Gleichgewichte
              </h2>
              <span className="font-mono text-xs text-[#57534E]">
                Proportionale Betriebsreibung · Asymmetrische Erholung
              </span>
            </div>

            <div className="mt-4 divide-y divide-[#C7BBA6]">
              {/* 1. Gäste-Vertrauen */}
              <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5 first:pt-0">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Gäste-Vertrauen &amp; Marken-Nachfrage
                  </h3>
                  <p className="mt-0.5 font-prose text-xs leading-relaxed text-[#57534E]">
                    Qualitäts- und Rezepturreibung drückt sofort auf die Filialauslastung; nach
                    Behebung erholt sich das Vertrauen über 3–5 Tage.
                    {(mods.trustProtection ?? 0) > 0
                      ? ` Interne Vertrauens-Abschirmung −${Math.round(
                          (mods.trustProtection ?? 0) * 100
                        )} %.`
                      : ''}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-base font-semibold ${
                      eq.trustFactor < 0.8
                        ? 'text-[#991B1B]'
                        : eq.trustFactor < 0.94
                        ? 'text-[#854D0E]'
                        : 'text-[#14532D]'
                    }`}
                  >
                    {Math.round(eq.trustFactor * 100)} %
                  </div>
                  <div className="text-xs text-[#57534E]">
                    {eq.targetTrustFactor > eq.trustFactor + 0.005
                      ? `Erholt sich → ${Math.round(eq.targetTrustFactor * 100)} %`
                      : eq.trustFactor >= 0.995
                      ? 'Voll im Gleichgewicht'
                      : 'Aktive Nachfragereibung'}
                  </div>
                </div>
              </div>

              {/* 2. Wettbewerbs-Gegenwind */}
              <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Wettbewerbs- &amp; Branchen-Gegenwind
                  </h3>
                  <p className="mt-0.5 font-prose text-xs leading-relaxed text-[#57534E]">
                    Mit wachsendem Weltmarktanteil formiert sich Gegenwerbung der Festkost-Verbände
                    und dämpft den regionalen Marktanteils-Zuwachs.
                    {(mods.marketResilience ?? 0) > 0
                      ? ` Markenschutz −${Math.round((mods.marketResilience ?? 0) * 100)} %.`
                      : ''}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-base font-semibold ${
                      eq.competitionFrictionPct >= 14
                        ? 'text-[#991B1B]'
                        : eq.competitionFrictionPct >= 6
                        ? 'text-[#854D0E]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    +{eq.competitionFrictionPct.toFixed(1).replace('.', ',')} Pkt.
                  </div>
                  <div className="text-xs text-[#57534E]">
                    {eq.competitionFrictionPct >= 14
                      ? 'Starker Gegenwind'
                      : eq.competitionFrictionPct >= 6
                      ? 'Spürbare Konkurrenz'
                      : 'Ruhiges Marktumfeld'}
                  </div>
                </div>
              </div>

              {/* 3. Liquiditäts- & Dispo-Lage */}
              <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Liquiditäts- &amp; Dispo-Lage
                  </h3>
                  <p className="mt-0.5 font-prose text-xs leading-relaxed text-[#57534E]">
                    Reale Kassenlage statt abstraktem Kostendruck: Anhaltende Unterdeckung löst
                    sofortige Überziehungszinsen aus.
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-base font-semibold ${
                      eq.liquidityStress.active ? 'text-[#991B1B]' : 'text-[#14532D]'
                    }`}
                  >
                    {eq.liquidityStress.active ? 'Dispo aktiv' : 'Stabil'}
                  </div>
                  <div className="text-xs text-[#57534E]">
                    {eq.liquidityStress.active
                      ? `Reichweite ${eq.liquidityStress.runwayDays.toFixed(1)} T. · −${fmtEur(
                          eq.liquidityStress.dailyOverdraftEur
                        )}/T.`
                      : eq.liquidityStress.lossStreakDays > 0
                      ? `${eq.liquidityStress.lossStreakDays} Verlusttage in Folge`
                      : 'Kein Finanzierungsengpass'}
                  </div>
                </div>
              </div>

              {/* 4. Betriebskosten-Zuschlag & Standort-Exponiertheit */}
              <div className="flex flex-wrap items-baseline justify-between gap-3 py-3.5 last:pb-0">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Standort-Exponiertheit &amp; Betriebszuschläge
                  </h3>
                  <p className="mt-0.5 font-prose text-xs leading-relaxed text-[#57534E]">
                    Exponierte Betriebe und unbereinigte Bestandsüberhänge erzeugen unmittelbare
                    Ordnungsbußgelder und laufende Prüfungszuschläge.
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div
                    className={`text-base font-semibold ${
                      citedCount > 0
                        ? 'text-[#991B1B]'
                        : maxExp >= 55 || eq.opCostSurchargePct > 0.02
                        ? 'text-[#854D0E]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    Spitze {maxExp.toFixed(1)} / 100
                  </div>
                  <div className="text-xs text-[#57534E]">
                    {eq.opCostSurchargePct > 0.001
                      ? `Betriebszuschlag +${(eq.opCostSurchargePct * 100).toFixed(1)} %`
                      : `${citedCount} Auflagen · ${eq.oversight.maxCitationDays}/8 Verzugstage`}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="dossier-sheet px-6 py-6 sm:px-8">
            <div className="flex items-baseline justify-between gap-2 border-b border-[#C7BBA6] pb-3">
              <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                Wiedervorlagen
              </h2>
              <span className="font-mono text-xs text-[#57534E] tabular-nums">
                {causalQueue.length} offen
              </span>
            </div>

            {causalQueue.length === 0 ? (
              <p className="mt-4 font-prose text-sm leading-relaxed text-[#57534E]">
                Keine terminierten Folgeakten aus früheren Vorstandsentscheidungen anhängig.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#C7BBA6]">
                {causalQueue.map((item) => {
                  const prevented = Boolean(
                    item.preventedByTag && (mods.activeTags[item.preventedByTag] ?? 0) > 0
                  );
                  const tagLabel = item.preventedByTag
                    ? SYSTEM_TAG_MAP[item.preventedByTag]?.name ?? item.preventedByTag
                    : null;

                  return (
                    <div key={item.id} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold text-[#1C1917]">
                          {item.title}
                        </h3>
                        <span className="shrink-0 font-mono text-xs font-semibold text-[#854D0E] tabular-nums">
                          in {item.daysLeft} T.
                        </span>
                      </div>
                      <p className="mt-0.5 font-prose text-xs text-[#57534E]">
                        Ursprung: {item.sourceLabel}
                      </p>
                      {tagLabel && (
                        <p
                          className={`mt-1 font-prose text-xs ${
                            prevented ? 'text-[#14532D]' : 'text-[#57534E]'
                          }`}
                        >
                          {prevented
                            ? `Abgesichert durch ${tagLabel}`
                            : `Abwendbar durch ${tagLabel}`}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
