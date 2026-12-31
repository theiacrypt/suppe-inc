import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Crosshair,
  Euro,
  Flame,
  FlaskConical,
  Globe2,
  Info,
  Megaphone,
  Orbit,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Snowflake,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { PRESSURES, SYSTEM_TAGS, SYSTEM_TAG_MAP } from '../data';
import { getPhysicsThresholds } from '../engine/physics';
import type { BalanceFlag, GameState, PressureDef, TempProfile } from '../types/game';

interface AnalyticsPanelProps {
  state: GameState;
}

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

function fmtDelta(n: number): string {
  const rounded = n.toFixed(2).replace('.', ',');
  return n > 0 ? `+${rounded}%/Tag` : `${rounded}%/Tag`;
}

const TEMP_BADGE: Record<
  TempProfile,
  { label: string; desc: string; className: string; icon: React.ReactNode }
> = {
  hot: {
    label: 'Heiß-Profil',
    desc: 'Optimal in kalten & gemäßigten Regionen; Malus in Hitze/Tropen ohne Kalt-Tag.',
    className: 'border-orange-500/50 bg-orange-500/15 text-orange-200',
    icon: <Flame className="h-4 w-4 text-orange-400" />,
  },
  cold: {
    label: 'Kalt-Profil',
    desc: 'Optimal in heißen & tropischen Regionen; Malus in Kälte ohne Heiß-Tag.',
    className: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200',
    icon: <Snowflake className="h-4 w-4 text-cyan-400" />,
  },
  dual: {
    label: 'Dual-Temperatur',
    desc: 'Vollständig klimaangepasst auf jedem Kontinent — kein Temperatur-Malus.',
    className: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
    icon: <Sparkles className="h-4 w-4 text-emerald-400" />,
  },
};

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({ state }) => {
  const { physics, finance, pressures, causalQueue, mods, domainSystems } = state;
  const thresholds = getPhysicsThresholds(physics);
  const tempInfo = TEMP_BADGE[physics.temp];
  const flags: BalanceFlag[] = state.telemetry?.diagnostics?.flags ?? [];
  const antFrozen = domainSystems.biology.antThroughputFactor < 0.7;

  const OPERATIONAL_LABELS: Record<string, string> = {
    hygieneDruck: 'Qualitäts- & Hygiene-Risiko',
    fahndungsDruck: 'Rechts- & Behörden-Reibung',
    konkurrenzDruck: 'Markt-Gegenwind',
    kostenDruck: 'Liquiditäts-Notlage',
  };
  const operationalPressures = PRESSURES.filter((p) => {
    if (p.type !== 'crisis') return false;
    if (p.id === 'kostenDruck') return (pressures.kostenDruck?.value ?? 0) > 0;
    return true;
  });

  const activeTagEntries = SYSTEM_TAGS.filter((t) => (mods.activeTags[t.id] ?? 0) > 0).map(
    (t) => ({ def: t, count: mods.activeTags[t.id] ?? 0 })
  );

  const physicsBars: Array<{
    label: string;
    value: number;
    max: number;
    display: string;
    color: string;
    markers: Array<{ at: number; label: string; active: boolean; warn?: boolean }>;
  }> = [
    {
      label: 'Transport-Stabilität',
      value: physics.stability,
      max: 100,
      display: `${physics.stability}/100`,
      color: 'from-amber-600 to-amber-300',
      markers: [
        { at: 25, label: 'Tankzug (25)', active: thresholds.tankzug },
        { at: 30, label: 'Ameisen (30)', active: thresholds.ameisen },
        { at: 40, label: 'Luftabwurf (40)', active: thresholds.luftabwurf },
        { at: 45, label: 'Drohnen (45)', active: thresholds.drohnen },
        { at: 80, label: 'Raketen (80)', active: thresholds.raketen },
      ],
    },
    {
      label: 'Nährwert',
      value: physics.nutrition,
      max: 100,
      display: `${physics.nutrition}/100`,
      color: 'from-emerald-600 to-emerald-300',
      markers: [
        { at: 55, label: 'Militär (55)', active: physics.nutrition >= 55 },
        { at: 70, label: 'Top-Ration (70)', active: physics.nutrition >= 70 },
      ],
    },
    {
      label: 'Natürlichkeit',
      value: physics.naturalness,
      max: 100,
      display: `${physics.naturalness}/100`,
      color: physics.naturalness < 35 ? 'from-red-600 to-orange-400' : 'from-lime-600 to-emerald-400',
      markers: [],
    },
    {
      label: 'Suchtfaktor',
      value: physics.addiction,
      max: 100,
      display: `${physics.addiction}/100`,
      color: physics.addiction >= 45 ? 'from-rose-600 to-red-400' : 'from-purple-600 to-fuchsia-400',
      markers: [
        { at: 45, label: 'Sucht-Risiko (45)', active: physics.addiction >= 45, warn: true },
      ],
    },
  ];

  const renderPressureCard = (def: PressureDef) => {
    const pState = pressures[def.id];
    const value = pState?.value ?? 0;
    const dailyDelta = pState?.dailyDelta ?? 0;
    const isCritical = value >= def.triggerThreshold;
    const isWarning = !isCritical && value >= def.warningThreshold;

    const borderClass = isCritical
      ? 'border-red-500/70 bg-red-950/25'
      : isWarning
      ? 'border-amber-500/60 bg-amber-950/20'
      : 'border-slate-800 bg-slate-950/65';

    const barClass = isCritical
      ? 'bg-gradient-to-r from-red-600 to-rose-400'
      : isWarning
      ? 'bg-gradient-to-r from-amber-600 to-amber-300'
      : def.type === 'domain_gate'
      ? 'bg-gradient-to-r from-cyan-600 to-emerald-400'
      : 'bg-gradient-to-r from-slate-500 to-cyan-400';

    const mitigationPct = Math.round((mods.riskMitigationByPressure[def.id] ?? 0) * 100);

    return (
      <div key={def.id} className={`rounded-xl border p-4 transition ${borderClass}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-100">
                {OPERATIONAL_LABELS[def.id] ?? def.name}
              </h4>
              {isCritical && (
                <span className="rounded border border-red-400/60 bg-red-500/25 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-200">
                  Kritisch
                </span>
              )}
              {isWarning && (
                <span className="rounded border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                  Warnung
                </span>
              )}
            </div>
            {mitigationPct > 0 && (
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Risiko-Dämpfung aktiv: -{mitigationPct}%
              </div>
            )}
          </div>

          <div className="text-right font-mono">
            <div
              className={`text-base font-bold ${
                isCritical
                  ? 'text-red-300'
                  : isWarning
                  ? 'text-amber-300'
                  : 'text-slate-100'
              }`}
            >
              {value.toFixed(1)}%
            </div>
            <div
              className={`text-[11px] font-semibold ${
                dailyDelta > 0.01
                  ? def.type === 'crisis'
                    ? 'text-red-300'
                    : 'text-cyan-300'
                  : dailyDelta < -0.01
                  ? 'text-emerald-300'
                  : 'text-slate-500'
              }`}
            >
              {fmtDelta(dailyDelta)}
            </div>
          </div>
        </div>

        <div className="relative mt-2.5 h-2.5 overflow-hidden rounded-full border border-slate-700/80 bg-slate-900">
          <div
            className={`h-full transition-all duration-300 ${barClass}`}
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
          <div
            className="absolute bottom-0 top-0 w-px bg-amber-300/70"
            style={{ left: `${def.warningThreshold}%` }}
            title={`Warnschwelle ${def.warningThreshold}%`}
          />
        </div>

        {/* Causes list */}
        <div className="mt-3 space-y-1">
          {(pState?.causes ?? []).length === 0 ? (
            <div className="text-[11px] italic text-slate-500">
              Aktuell keine aktiven Einflussfaktoren.
            </div>
          ) : (
            pState.causes.map((cause, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-800/80 bg-slate-900/70 px-2.5 py-1 text-[11px]"
              >
                <span className="truncate text-slate-300">{cause.label}</span>
                <span
                  className={`shrink-0 font-mono font-semibold ${
                    cause.kind === 'mitigation'
                      ? 'text-emerald-300'
                      : def.type === 'domain_gate'
                      ? 'text-cyan-300'
                      : 'text-red-300'
                  }`}
                >
                  {fmtDelta(cause.deltaPerDay)}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Cooldown / Triggered */}
        {pState && (pState.cooldownDays > 0 || pState.triggeredCount > 0) && (
          <div className="mt-2 flex items-center gap-3 text-[10px] text-slate-400">
            {pState.triggeredCount > 0 && (
              <span>Ausgelöst: {pState.triggeredCount}×</span>
            )}
            {pState.cooldownDays > 0 && (
              <span className="text-emerald-300">
                Schonfrist: {pState.cooldownDays} Tage
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-950 p-4 lg:p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Row: Soup Datasheet + Finance Report */}
        <div className="grid gap-6 xl:grid-cols-2">
          {/* Suppen-Datenblatt */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
                  <FlaskConical className="h-5 w-5 text-amber-400" />
                  Suppen-Datenblatt
                </h2>
                <p className="text-xs text-slate-400">
                  Physikalische Eigenschaften bestimmen Lieferrouten, Verderb & Anfragen
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${tempInfo.className}`}
                title={tempInfo.desc}
              >
                {tempInfo.icon}
                {tempInfo.label}
              </div>
            </div>

            {/* Shelf Life highlight */}
            <div className="mb-4 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Haltbarkeit (Shelf Life)
                </span>
                <span className="font-mono text-xl font-black text-amber-300">
                  {physics.shelfLifeDays >= 999 ? '∞' : physics.shelfLifeDays}{' '}
                  <span className="text-xs font-medium text-slate-400">Tage</span>
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-300 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.log10(Math.max(1, physics.shelfLifeDays)) / 2.6 * 100)}%`,
                  }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    physics.shelfLifeDays >= 30
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  {physics.shelfLifeDays >= 30 ? '✓' : '○'} Militär (30 T.)
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    physics.shelfLifeDays >= 90
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  {physics.shelfLifeDays >= 90 ? '✓' : '○'} Raumfahrt (90 T.)
                </span>
                <span className="rounded border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-slate-300">
                  {tempInfo.desc}
                </span>
              </div>
            </div>

            {/* 4 physics bars */}
            <div className="space-y-4">
              {physicsBars.map((bar) => (
                <div key={bar.label}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">{bar.label}</span>
                    <span className="font-mono font-bold text-slate-100">{bar.display}</span>
                  </div>
                  <div className="relative h-3 overflow-hidden rounded-full border border-slate-700/80 bg-slate-950">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 ${bar.color}`}
                      style={{
                        width: `${Math.max(0, Math.min(100, (bar.value / bar.max) * 100))}%`,
                      }}
                    />
                    {bar.markers.map((m) => (
                      <div
                        key={m.label}
                        className={`absolute bottom-0 top-0 w-0.5 ${
                          m.warn ? 'bg-red-400/90' : m.active ? 'bg-emerald-300' : 'bg-slate-400/70'
                        }`}
                        style={{ left: `${m.at}%` }}
                        title={m.label}
                      />
                    ))}
                  </div>
                  {bar.markers.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {bar.markers.map((m) => (
                        <span
                          key={m.label}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            m.warn
                              ? m.active
                                ? 'border-red-500/50 bg-red-500/20 text-red-200'
                                : 'border-slate-700 bg-slate-800/70 text-slate-400'
                              : m.active
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-slate-800/70 text-slate-400'
                          }`}
                        >
                          {m.active ? (m.warn ? '⚠ ' : '✓ ') : '○ '}
                          {m.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Finanzbericht */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
                  <Euro className="h-5 w-5 text-amber-400" />
                  Tages-Finanzbericht
                </h2>
                <p className="text-xs text-slate-400">
                  Umsätze, Verderb-Verluste und laufende Konzernkosten
                </p>
              </div>
              <div
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-sm font-black ${
                  finance.netProfitEur >= 0
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-red-500/50 bg-red-500/20 text-red-300'
                }`}
              >
                {finance.netProfitEur >= 0 ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <TrendingDown className="h-4 w-4" />
                )}
                {finance.netProfitEur >= 0 ? '+' : ''}
                {fmtEur(finance.netProfitEur)}/Tag
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Bruttoumsatz</span>
                <span className="font-mono font-semibold text-slate-100">
                  {fmtEur(finance.grossRevenueEur)}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 font-medium text-red-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Verderb-Verlust ({(finance.avgSpoilageRate * 100).toFixed(1)}%)
                </span>
                <span className="font-mono font-bold text-red-300">
                  -{fmtEur(finance.spoilageLossEur)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-800 pt-2">
                <span className="font-semibold text-amber-200">Nettoumsatz</span>
                <span className="font-mono font-bold text-amber-200">
                  {fmtEur(finance.netRevenueEur)}
                </span>
              </div>

              <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2 text-xs">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Standort-Mieten</span>
                  <span className="font-mono text-slate-300">-{fmtEur(finance.rentEur)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Personal & Küchenbetrieb</span>
                  <span className="font-mono text-slate-300">-{fmtEur(finance.staffEur)}</span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Zutaten & Rohstoffe</span>
                  <span className="font-mono text-slate-300">
                    -{fmtEur(finance.ingredientsEur ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Logistik & Lieferketten</span>
                  <span className="font-mono text-slate-300">
                    -{fmtEur(finance.logisticsEur)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Mafia-Tribut</span>
                  <span
                    className={`font-mono ${
                      (finance.tributeEur ?? 0) > 0 ? 'text-rose-300' : 'text-slate-500'
                    }`}
                  >
                    -{fmtEur(finance.tributeEur ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-800/80 pt-1.5 font-semibold text-slate-200">
                  <span>Gesamtkosten</span>
                  <span className="font-mono text-red-200">
                    -{fmtEur(finance.totalCostsEur)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Portionen / Tag</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-100">
                  {Math.round(finance.totalPortions).toLocaleString('de-DE')}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center gap-1 text-[11px] text-cyan-300">
                  <FlaskConical className="h-3 w-3" /> F&E-Zuwachs
                </div>
                <div className="mt-1 font-mono text-base font-bold text-cyan-200">
                  +{finance.rndGain.toFixed(1)}/T
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center gap-1 text-[11px] text-purple-300">
                  <Megaphone className="h-3 w-3" /> INF-Zuwachs
                </div>
                <div className="mt-1 font-mono text-base font-bold text-purple-200">
                  +{finance.infGain.toFixed(1)}/T
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center gap-1 text-[11px] text-slate-400">
                  <Globe2 className="h-3 w-3" /> Aktive Regionen
                </div>
                <div className="mt-1 font-mono text-base font-bold text-slate-100">
                  {finance.activeRegions}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Gesamtanlagen</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-100">
                  {finance.totalFacilities}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Ø Verderb-Quote</div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    finance.avgSpoilageRate > 0.15
                      ? 'text-red-300'
                      : finance.avgSpoilageRate > 0.05
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {(finance.avgSpoilageRate * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Marge %</div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    (finance.profitMarginPct ?? 0) >= 10
                      ? 'text-emerald-300'
                      : (finance.profitMarginPct ?? 0) >= 0
                      ? 'text-amber-300'
                      : 'text-red-300'
                  }`}
                >
                  {(finance.profitMarginPct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Kannibalisierung</div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    (finance.cannibalizationPct ?? 0) > 20
                      ? 'text-red-300'
                      : (finance.cannibalizationPct ?? 0) > 8
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {(finance.cannibalizationPct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-[11px] text-slate-400">Hub-Ausl. / Unterv.</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-100">
                  {(finance.avgHubUtilizationPct ?? 0).toFixed(0)}%{' '}
                  <span
                    className={`text-xs ${
                      (finance.undersuppliedCount ?? 0) > 0
                        ? 'text-red-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    ({finance.undersuppliedCount ?? 0})
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Domänen-Subsysteme */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
                <Sparkles className="h-5 w-5 text-amber-400" />
                Domänen-Subsysteme
              </h2>
              <p className="text-xs text-slate-400">
                Live-Zustand aller Spezial-Sparten jenseits des klassischen Suppenstands
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs text-amber-200">
              {finance.seasonLabel || 'Frühling'} · Monat {(finance.monthIndex ?? 0) + 1}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {/* Mafia */}
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-300">
                <Skull className="h-4 w-4" />
                Mafia
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Sauber</span>
                  <span className="font-mono font-semibold text-emerald-300">
                    {fmtEur(state.eur)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Schmutzig</span>
                  <span className="font-mono font-semibold text-rose-300">
                    {fmtEur(domainSystems.mafia.dirtyEur)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-rose-500/20 pt-1.5">
                  <span className="text-slate-400">Geldwäsche/T</span>
                  <span className="font-mono text-slate-100">
                    {Math.round(domainSystems.mafia.dailyLaunderedEur).toLocaleString('de-DE')} /{' '}
                    {Math.round(domainSystems.mafia.launderingCapacityPerDay).toLocaleString(
                      'de-DE'
                    )}{' '}
                    €
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Tribut/T</span>
                  <span className="font-mono text-rose-200">
                    -{fmtEur(domainSystems.mafia.dailyTributeEur)}
                  </span>
                </div>
              </div>
            </div>

            {/* Biologie */}
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <Bug className="h-4 w-4" />
                Biologie
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Ratten-Filialen</span>
                  <span className="font-mono font-semibold text-emerald-200">
                    {domainSystems.biology.activeRatFacilities}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Max. Sichtungs-Spur</span>
                  <span
                    className={`font-mono font-semibold ${
                      domainSystems.biology.maxLocalSighting >= 60
                        ? 'text-red-300'
                        : 'text-slate-100'
                    }`}
                  >
                    {domainSystems.biology.maxLocalSighting.toFixed(1)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-emerald-500/20 pt-1.5">
                  <span className="text-slate-400">Ameisen-Durchsatz</span>
                  <span
                    className={`font-mono font-semibold ${
                      antFrozen ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {Math.round(domainSystems.biology.antThroughputFactor * 100)}%
                  </span>
                </div>
                {antFrozen && (
                  <div className="flex items-center gap-1 rounded border border-cyan-500/45 bg-cyan-950/40 px-2 py-1 text-[10px] font-bold text-cyan-200">
                    <Snowflake className="h-3 w-3 shrink-0" />
                    Kältestarre aktiv! ({domainSystems.biology.frozenAntDays} T.)
                  </div>
                )}
              </div>
            </div>

            {/* Militär */}
            <div className="rounded-xl border border-lime-500/40 bg-lime-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-lime-300">
                <Crosshair className="h-4 w-4" />
                Militär
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Vertrag</span>
                  <span
                    className={`font-mono font-semibold ${
                      domainSystems.military.activeContract
                        ? 'text-lime-300'
                        : 'text-slate-500'
                    }`}
                  >
                    {domainSystems.military.activeContract ? 'AKTIV' : 'Inaktiv'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Quote (L/Tag)</span>
                  <span className="font-mono text-slate-100">
                    {Math.round(domainSystems.military.dailyQuotaLiters).toLocaleString('de-DE')} L
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Geliefert</span>
                  <span
                    className={`font-mono font-semibold ${
                      domainSystems.military.dailyDeliveredLiters <
                      domainSystems.military.dailyQuotaLiters
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {Math.round(domainSystems.military.dailyDeliveredLiters).toLocaleString(
                      'de-DE'
                    )}{' '}
                    L
                  </span>
                </div>
                <div className="flex justify-between border-t border-lime-500/20 pt-1.5">
                  <span className="text-slate-400">Verfehlte Tage</span>
                  <span
                    className={`font-mono font-bold ${
                      domainSystems.military.missedQuotaDays > 0
                        ? 'text-red-300'
                        : 'text-slate-300'
                    }`}
                  >
                    {domainSystems.military.missedQuotaDays}
                  </span>
                </div>
              </div>
            </div>

            {/* Guru */}
            <div className="rounded-xl border border-purple-500/40 bg-purple-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-purple-300">
                <Sparkles className="h-4 w-4" />
                Guru
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Anhänger</span>
                  <span className="font-mono font-semibold text-purple-200">
                    {Math.round(domainSystems.guru.cultFollowers).toLocaleString('de-DE')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Spenden/Tag</span>
                  <span className="font-mono font-semibold text-emerald-300">
                    +{fmtEur(domainSystems.guru.dailyDonationEur)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-purple-500/20 pt-1.5">
                  <span className="text-slate-400">Aussteiger-Druck</span>
                  <span
                    className={`font-mono font-semibold ${
                      domainSystems.guru.dropoutPressure >= 60
                        ? 'text-red-300'
                        : domainSystems.guru.dropoutPressure >= 30
                        ? 'text-amber-300'
                        : 'text-slate-200'
                    }`}
                  >
                    {domainSystems.guru.dropoutPressure.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Raumfahrt */}
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
                <Orbit className="h-4 w-4" />
                Raumfahrt
              </div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Orbital-Slots</span>
                  <span className="font-mono font-semibold text-cyan-200">
                    {domainSystems.space.orbitalSlotsUsed} /{' '}
                    {domainSystems.space.orbitalSlotsMax}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Startplätze</span>
                  <span className="font-mono text-slate-100">
                    {domainSystems.space.spaceportCount}
                  </span>
                </div>
                <div className="flex justify-between border-t border-cyan-500/20 pt-1.5">
                  <span className="text-slate-400">Start-Effizienz</span>
                  <span className="font-mono font-semibold text-emerald-300">
                    {Math.round(domainSystems.space.avgLaunchEfficiency * 100)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Raketenstarts</span>
                  <span className="font-mono text-slate-300">
                    {domainSystems.space.rocketsLaunched}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Operational Pressure Monitor */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
          <div className="mb-4">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
              <Activity className="h-5 w-5 text-amber-400" />
              Operative Spannungen
            </h2>
            <p className="text-xs text-slate-400">
              Jede betriebliche Reibung baut sich transparent über messbare Ursachen auf
              (Warnung ab 65%, Auslösung bei 100%). Neue Pfade entstehen durch Entscheidungen,
              Physik und Meilensteine — nicht durch künstliche Interessens-Balken.
            </p>
          </div>

          <div>
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Shield className="h-3.5 w-3.5" />
              Aktive Belastungen ({operationalPressures.length})
            </h3>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {operationalPressures.map(renderPressureCard)}
            </div>
          </div>
        </section>

        {/* Bottom Row: Causal Event Queue + Active System Tags */}
        <div className="grid gap-6 xl:grid-cols-2">
          {/* Causal Queue */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
              <Clock className="h-5 w-5 text-orange-400" />
              Aktive Kausal-Warteschlange ({causalQueue.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Bevorstehende Folge-Ereignisse aus früheren Entscheidungen
            </p>

            <div className="mt-4 space-y-2.5">
              {causalQueue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-8 text-center text-xs text-slate-400">
                  Keine offenen Folge-Ereignisse geplant.
                </div>
              ) : (
                causalQueue.map((item) => {
                  const prevented = Boolean(
                    item.preventedByTag && (mods.activeTags[item.preventedByTag] ?? 0) > 0
                  );
                  const tagLabel = item.preventedByTag
                    ? SYSTEM_TAG_MAP[item.preventedByTag]?.name ?? item.preventedByTag
                    : null;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 ${
                        prevented
                          ? 'border-emerald-500/40 bg-emerald-950/20'
                          : 'border-orange-500/40 bg-slate-950/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-100">
                          {item.title}
                        </span>
                        <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200">
                          in {item.daysLeft} T.
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        Auslöser: {item.sourceLabel}
                      </div>
                      {tagLabel && (
                        <div
                          className={`mt-2 inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                            prevented
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-slate-800 text-slate-400'
                          }`}
                        >
                          {prevented ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" />
                              Neutralisiert durch Tag: {tagLabel}
                            </>
                          ) : (
                            <>Abwehrbar mit Tag: {tagLabel}</>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Active System Tags */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
              <Tag className="h-5 w-5 text-cyan-400" />
              Aktive System-Tags ({activeTagEntries.length}/{SYSTEM_TAGS.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Tags koppeln Knoten über den gesamten Entwicklungsbaum und schalten Konter-Optionen frei
            </p>

            <div className="mt-4">
              {activeTagEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 py-8 text-center text-xs text-slate-400">
                  Noch keine System-Tags aktiv.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {activeTagEntries.map(({ def, count }) => (
                    <div
                      key={def.id}
                      className="rounded-xl border border-cyan-500/35 bg-cyan-950/15 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-cyan-100">
                          {def.name}
                        </span>
                        <span className="rounded-full border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                          ×{count}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-400">
                        {def.desc}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Balance Warning Flags */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100">
                <ShieldAlert className="h-5 w-5 text-amber-400" />
                Balance-Diagnose & Warnflags ({flags.length})
              </h2>
              <p className="text-xs text-slate-400">
                Automatische Telemetrie-Hinweise zur Ökonomie, Gastro-Glasdecke und Druckkurve
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 font-mono text-xs text-slate-300">
              Gastro-Glasdecke:{' '}
              <strong className="text-amber-300">
                {(state.telemetry?.diagnostics?.gastroOnlyMaxShare ?? 0).toFixed(1)}%
              </strong>
            </span>
          </div>

          {flags.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/15 px-4 py-3 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Keine aktiven Balance-Warnflags — alle Systeme laufen im vorgesehenen Zielkorridor.
            </div>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2">
              {flags.map((flag, i) => {
                const isCrit = flag.severity === 'critical';
                const isWarn = flag.severity === 'warn';
                return (
                  <div
                    key={`${flag.code}-${i}`}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                      isCrit
                        ? 'border-red-500/50 bg-red-950/30 text-red-100'
                        : isWarn
                        ? 'border-amber-500/45 bg-amber-950/25 text-amber-100'
                        : 'border-cyan-500/40 bg-cyan-950/20 text-cyan-100'
                    }`}
                  >
                    {isCrit ? (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    ) : isWarn ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-90">
                        [FLAG: {flag.code}]
                      </div>
                      <p className="mt-0.5 leading-snug">{flag.message}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
