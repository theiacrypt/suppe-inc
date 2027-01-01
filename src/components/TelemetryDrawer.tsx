import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  Check,
  CloudUpload,
  Copy,
  Crosshair,
  Download,
  Info,
  Orbit,
  ShieldAlert,
  Skull,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { exportTelemetryJson, formatTelemetryMarkdown } from '../engine/telemetryLogger';
import {
  APP_VERSION,
  type BalanceFlag,
  type GameState,
  type TelemetryActionEntry,
  type TelemetrySnapshot,
} from '../types/game';
import { soundEngine } from '../engine/sound';

interface TelemetrySyncStatus {
  lastSyncedAt: string | null;
  syncing: boolean;
  lastError: string | null;
}

interface TelemetryDrawerProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  telemetrySyncStatus?: TelemetrySyncStatus;
  onSyncTelemetryNow?: () => void;
  telemetryOptOut?: boolean;
  onToggleTelemetryOptOut?: () => void;
}

type ActionFilter = 'ALLE' | TelemetryActionEntry['kind'];

const ACTION_FILTERS: ActionFilter[] = [
  'ALLE',
  'BUILD',
  'UPGRADE',
  'DEMOLISH',
  'ROLE',
  'MODULE',
  'UNLOCK',
  'EVENT',
  'SYNERGY',
  'CHAOS',
  'LOBBY',
  'AUTO_EXP',
  'PRICE',
  'GATE',
  'POPUP',
  'LEGAL',
  'SYSTEM',
];

const ACTION_LABELS: Record<TelemetryActionEntry['kind'], string> = {
  BUILD: 'BAU',
  UPGRADE: 'UPGR',
  DEMOLISH: 'ABRISS',
  ROLE: 'ROLLE',
  MODULE: 'MODUL',
  UNLOCK: 'UNLOCK',
  PRICE: 'PREIS',
  EVENT: 'EVENT',
  SYNERGY: 'SYN',
  GATE: 'GATE',
  AUTO_EXP: 'AUTO',
  LOBBY: 'LOBBY',
  CHAOS: 'CHAOS',
  POPUP: 'POPUP',
  LEGAL: 'LEGAL',
  SYSTEM: 'SYS',
};

const ACTION_BADGE_CLASS: Record<TelemetryActionEntry['kind'], string> = {
  BUILD: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  UNLOCK: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
  EVENT: 'border-red-500/40 bg-red-500/15 text-red-300',
  SYNERGY: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  PRICE: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
  GATE: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
  UPGRADE: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  DEMOLISH: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  ROLE: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
  MODULE: 'border-teal-500/40 bg-teal-500/15 text-teal-300',
  AUTO_EXP: 'border-lime-500/40 bg-lime-500/15 text-lime-300',
  LOBBY: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
  CHAOS: 'border-pink-500/50 bg-pink-500/20 text-pink-200',
  POPUP: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
  LEGAL: 'border-yellow-500/40 bg-yellow-500/15 text-yellow-200',
  SYSTEM: 'border-slate-600 bg-slate-800 text-slate-300',
};

const FLAG_STYLES: Record<
  BalanceFlag['severity'],
  { box: string; badge: string; icon: React.ReactNode }
> = {
  critical: {
    box: 'border-red-500/50 bg-red-950/35 text-red-100',
    badge: 'bg-red-500/25 text-red-200 border-red-400/50',
    icon: <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-400" />,
  },
  warn: {
    box: 'border-amber-500/45 bg-amber-950/25 text-amber-100',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
    icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />,
  },
  info: {
    box: 'border-cyan-500/40 bg-cyan-950/20 text-cyan-100',
    badge: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40',
    icon: <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" />,
  },
};

function fmtEur(n: number): string {
  return `${Math.round(n).toLocaleString('de-DE')} €`;
}

function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString('de-DE');
}

function triggerJsonDownload(state: GameState): void {
  const json = exportTelemetryJson(state);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `suppe-inc-run-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface SparklineCardProps {
  title: string;
  values: number[];
  color: string;
  fillColor: string;
  currentLabel: string;
  unit?: string;
  zeroLine?: boolean;
  fixedRange?: [number, number];
}

const SparklineCard: React.FC<SparklineCardProps> = ({
  title,
  values,
  color,
  fillColor,
  currentLabel,
  unit = '',
  zeroLine = false,
  fixedRange,
}) => {
  const width = 200;
  const height = 46;
  const padX = 2;
  const padY = 5;

  const { linePath, areaPath, zeroY, minVal, maxVal } = useMemo(() => {
    if (values.length === 0) {
      return { linePath: '', areaPath: '', zeroY: null, minVal: 0, maxVal: 0 };
    }
    const rawMin = fixedRange ? fixedRange[0] : Math.min(...values, zeroLine ? 0 : Infinity);
    const rawMax = fixedRange ? fixedRange[1] : Math.max(...values, zeroLine ? 0 : -Infinity);
    const span = rawMax - rawMin || 1;
    const min = rawMin;
    const max = rawMax;

    const toX = (i: number) =>
      values.length === 1
        ? width / 2
        : padX + (i / (values.length - 1)) * (width - padX * 2);
    const toY = (v: number) =>
      padY + (1 - (v - min) / span) * (height - padY * 2);

    const pts = values.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const line =
      pts.length === 1
        ? `M ${padX} ${pts[0].y.toFixed(1)} L ${width - padX} ${pts[0].y.toFixed(1)}`
        : pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' ');
    const area =
      pts.length === 1
        ? `M ${padX} ${pts[0].y.toFixed(1)} L ${width - padX} ${pts[0].y.toFixed(1)} L ${width - padX} ${height} L ${padX} ${height} Z`
        : `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${height} L ${pts[0].x.toFixed(1)} ${height} Z`;

    const zY = zeroLine && min <= 0 && max >= 0 ? toY(0) : null;
    return { linePath: line, areaPath: area, zeroY: zY, minVal: min, maxVal: max };
  }, [values, zeroLine, fixedRange]);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <span className="font-mono text-xs font-bold" style={{ color }}>
          {currentLabel}
        </span>
      </div>
      <div className="relative h-[46px] w-full overflow-hidden rounded border border-slate-800/70 bg-slate-900/60">
        {values.length === 0 ? (
          <div className="flex h-full items-center justify-center font-mono text-[10px] text-slate-500">
            Keine Snapshots
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            {zeroY !== null && (
              <line
                x1={0}
                y1={zeroY}
                x2={width}
                y2={zeroY}
                stroke="rgba(148,163,184,0.35)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            )}
            <path d={areaPath} fill={fillColor} />
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth={1.8}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>
      <div className="mt-1 flex items-center justify-between font-mono text-[9px] text-slate-500">
        <span>
          Min {Math.round(minVal)}
          {unit}
        </span>
        <span>{values.length} Pkt.</span>
        <span>
          Max {Math.round(maxVal)}
          {unit}
        </span>
      </div>
    </div>
  );
};

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  open,
  state,
  onClose,
  telemetrySyncStatus,
  onSyncTelemetryNow,
  telemetryOptOut = false,
  onToggleTelemetryOptOut,
}) => {
  const [filter, setFilter] = useState<ActionFilter>('ALLE');
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const snapshots: TelemetrySnapshot[] = state.telemetry?.snapshots ?? [];
  const actions: TelemetryActionEntry[] = state.telemetry?.actions ?? [];
  const popupLog = state.telemetry?.popupLog ?? [];
  const flags: BalanceFlag[] = state.telemetry?.diagnostics?.flags ?? [];

  const filteredActions = useMemo(() => {
    const base =
      filter === 'ALLE' ? actions : actions.filter((a) => a.kind === filter);
    return [...base].reverse().slice(0, 80);
  }, [actions, filter]);

  const profitSeries = useMemo(() => snapshots.map((s) => s.netProfit), [snapshots]);
  const spoilageSeries = useMemo(() => snapshots.map((s) => s.spoilagePct), [snapshots]);
  const shareSeries = useMemo(
    () => snapshots.map((s) => s.globalMarketShare),
    [snapshots]
  );
  const authSeries = useMemo(() => snapshots.map((s) => s.authoritiesLevel), [snapshots]);

  const handleCopyMarkdown = async () => {
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(formatTelemetryMarkdown(state));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadJson = () => {
    soundEngine.playClick();
    try {
      triggerJsonDownload(state);
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2200);
    } catch {
      setDownloaded(false);
    }
  };

  if (!open) return null;

  const { finance, domainSystems } = state;

  const guvRows: Array<{ label: string; value: string; tone?: string; bold?: boolean }> = [
    { label: 'Bruttoumsatz', value: fmtEur(finance.grossRevenueEur), tone: 'text-slate-100' },
    { label: 'Mieten', value: `-${fmtEur(finance.rentEur)}`, tone: 'text-slate-300' },
    { label: 'Personal', value: `-${fmtEur(finance.staffEur)}`, tone: 'text-slate-300' },
    {
      label: 'Zutaten',
      value: `-${fmtEur(finance.ingredientsEur ?? 0)}`,
      tone: 'text-slate-300',
    },
    { label: 'Logistik', value: `-${fmtEur(finance.logisticsEur)}`, tone: 'text-slate-300' },
    {
      label: `Verderb (${(finance.avgSpoilageRate * 100).toFixed(1)}%)`,
      value: `-${fmtEur(finance.spoilageLossEur)}`,
      tone: finance.avgSpoilageRate > 0.12 ? 'text-red-300' : 'text-amber-200',
    },
    {
      label: 'Kannibalisierung %',
      value: `${(finance.cannibalizationPct ?? 0).toFixed(1)}%`,
      tone: (finance.cannibalizationPct ?? 0) > 15 ? 'text-amber-300' : 'text-slate-200',
    },
    {
      label: 'Mafia-Tribut',
      value: `-${fmtEur(finance.tributeEur ?? domainSystems.mafia.dailyTributeEur ?? 0)}`,
      tone: (finance.tributeEur ?? 0) > 0 ? 'text-rose-300' : 'text-slate-500',
    },
    {
      label: 'Netto-Gewinn',
      value: `${finance.netProfitEur >= 0 ? '+' : ''}${fmtEur(finance.netProfitEur)}`,
      tone: finance.netProfitEur >= 0 ? 'text-emerald-300' : 'text-red-300',
      bold: true,
    },
    {
      label: 'Marge %',
      value: `${(finance.profitMarginPct ?? 0).toFixed(1)}%`,
      tone:
        (finance.profitMarginPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-red-300',
      bold: true,
    },
  ];

  const antFrozen = domainSystems.biology.antThroughputFactor < 0.7;

  return (
    <aside
      className="fixed bottom-0 right-0 top-0 z-[45] flex w-full max-w-[540px] flex-col border-l border-amber-500/40 bg-slate-950/96 shadow-2xl shadow-black/70 backdrop-blur-md"
      aria-label="Telemetrie & Balancing Monitor"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/95 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-300">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black tracking-tight text-slate-100">
                Live-Telemetrie & Balancing
              </h2>
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                F9
              </span>
            </div>
            <div className="font-mono text-[10px] text-slate-400">
              v{APP_VERSION} · JSON v6 · {popupLog.length} Popups · Tag {state.day} ·{' '}
              {snapshots.length} Snapshots · {actions.length} Events
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onClose();
          }}
          className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 transition hover:border-amber-500/50 hover:text-white"
          title="Schließen (F9 / Esc)"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* 1-Click Exports */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/60 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? 'Log kopiert!' : 'Balancing-Log kopieren (Chat-Format)'}
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/90 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-200"
          >
            {downloaded ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {downloaded ? 'Download gestartet' : 'Rohdaten (.json)'}
          </button>
        </div>

        {/* Cloudflare D1 Sync & Opt-Out */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/75 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-slate-200">Suppenstudios D1-Telemetrie</div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                {telemetrySyncStatus?.syncing
                  ? 'Übertragung läuft…'
                  : telemetrySyncStatus?.lastError
                  ? `Fehler: ${telemetrySyncStatus.lastError}`
                  : telemetrySyncStatus?.lastSyncedAt
                  ? `Letzter Sync: ${new Date(telemetrySyncStatus.lastSyncedAt).toLocaleTimeString('de-DE')}`
                  : 'Letzter Sync: noch nicht gesendet'}
              </div>
            </div>

            {onSyncTelemetryNow && (
              <button
                type="button"
                disabled={telemetrySyncStatus?.syncing || telemetryOptOut}
                onClick={() => {
                  soundEngine.playClick();
                  onSyncTelemetryNow();
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  telemetrySyncStatus?.syncing || telemetryOptOut
                    ? 'cursor-not-allowed border-slate-700 bg-slate-800/60 text-slate-500'
                    : 'border-cyan-500/55 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                }`}
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>Jetzt an Suppenstudios senden</span>
              </button>
            )}
          </div>

          {onToggleTelemetryOptOut && (
            <div className="flex items-center justify-between border-t border-slate-800/80 pt-2">
              <span className="text-[11px] text-slate-300">
                Anonyme Telemetrie-Übertragung pausieren (Opt-Out)
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onToggleTelemetryOptOut();
                }}
                aria-pressed={telemetryOptOut}
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition ${
                  telemetryOptOut
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                    : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {telemetryOptOut ? 'Opt-Out aktiv' : 'Sync aktiv'}
              </button>
            </div>
          )}
        </div>

        {/* 4 Inline SVG Sparklines */}
        <section>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            Verlauf ({snapshots.length} Messpunkte)
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <SparklineCard
              title="Gewinn €/Tag"
              values={profitSeries}
              color={finance.netProfitEur >= 0 ? '#34d399' : '#f87171'}
              fillColor={
                finance.netProfitEur >= 0
                  ? 'rgba(52,211,153,0.14)'
                  : 'rgba(248,113,113,0.16)'
              }
              currentLabel={`${finance.netProfitEur >= 0 ? '+' : ''}${fmtCompact(
                finance.netProfitEur
              )} €`}
              unit="€"
              zeroLine
            />
            <SparklineCard
              title="Verderb %"
              values={spoilageSeries}
              color="#fbbf24"
              fillColor="rgba(251,191,36,0.14)"
              currentLabel={`${(finance.avgSpoilageRate * 100).toFixed(1)}%`}
              unit="%"
              fixedRange={[0, Math.max(25, ...spoilageSeries, 1)]}
            />
            <SparklineCard
              title="Marktanteil %"
              values={shareSeries}
              color="#f59e0b"
              fillColor="rgba(245,158,11,0.16)"
              currentLabel={`${state.globalMarketShare.toFixed(1)}%`}
              unit="%"
              fixedRange={[0, 100]}
            />
            <SparklineCard
              title="Behörden %"
              values={authSeries}
              color="#f87171"
              fillColor="rgba(248,113,113,0.16)"
              currentLabel={`${state.authoritiesLevel.toFixed(1)}%`}
              unit="%"
              fixedRange={[0, 100]}
            />
          </div>
        </section>

        {/* Live 24h GuV Table */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Live 24h-GuV & Effizienz
            </h3>
            <span className="font-mono text-[10px] text-slate-400">
              Hub-Ausl.: {(finance.avgHubUtilizationPct ?? 0).toFixed(0)}% · Unterv.:{' '}
              <strong
                className={
                  (finance.undersuppliedCount ?? 0) > 0
                    ? 'text-red-300'
                    : 'text-emerald-300'
                }
              >
                {finance.undersuppliedCount ?? 0}
              </strong>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {guvRows.map((row) => (
              <div
                key={row.label}
                className={`flex items-center justify-between border-b border-slate-800/70 py-1 ${
                  row.bold ? 'font-bold' : ''
                }`}
              >
                <span className="truncate text-slate-400">{row.label}</span>
                <span className={`font-mono ${row.tone ?? 'text-slate-200'}`}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Domänen-Subsystem-Zeile */}
        <section>
          <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Domänen-Subsysteme
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-rose-500/35 bg-rose-950/20 p-2 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-rose-300">
                <Skull className="h-3 w-3" /> Mafia
              </div>
              <div className="mt-1 font-mono text-rose-200">
                {fmtCompact(domainSystems.mafia.dirtyEur)} €
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Wäsche: {fmtCompact(domainSystems.mafia.dailyLaunderedEur)}/
                {fmtCompact(domainSystems.mafia.launderingCapacityPerDay)}
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-2 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-emerald-300">
                <Bug className="h-3 w-3" /> Biologie
              </div>
              <div className="mt-1 font-mono text-emerald-200">
                {domainSystems.biology.activeRatFacilities} Ratten · Spur{' '}
                {domainSystems.biology.maxLocalSighting.toFixed(0)}
              </div>
              <div
                className={`font-mono text-[10px] ${
                  antFrozen ? 'text-cyan-300' : 'text-slate-400'
                }`}
              >
                Ameisen: {Math.round(domainSystems.biology.antThroughputFactor * 100)}%
                {antFrozen ? ' ❄' : ''}
              </div>
            </div>

            <div className="rounded-lg border border-lime-500/35 bg-lime-950/20 p-2 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-lime-300">
                <Crosshair className="h-3 w-3" /> Militär
              </div>
              <div className="mt-1 font-mono text-lime-200">
                {fmtCompact(domainSystems.military.dailyDeliveredLiters)}/
                {fmtCompact(domainSystems.military.dailyQuotaLiters)} L
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Fehltage: {domainSystems.military.missedQuotaDays}
              </div>
            </div>

            <div className="rounded-lg border border-purple-500/35 bg-purple-950/20 p-2 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-purple-300">
                <Sparkles className="h-3 w-3" /> Guru
              </div>
              <div className="mt-1 font-mono text-purple-200">
                {fmtCompact(domainSystems.guru.cultFollowers)} Anh.
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                +{fmtCompact(domainSystems.guru.dailyDonationEur)} €/T
              </div>
            </div>

            <div className="col-span-2 rounded-lg border border-cyan-500/35 bg-cyan-950/20 p-2 text-[11px] sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 font-bold text-cyan-300">
                  <Orbit className="h-3 w-3" /> Raumfahrt
                </span>
                <span className="font-mono text-[10px] text-cyan-200">
                  Effizienz: {Math.round(domainSystems.space.avgLaunchEfficiency * 100)}%
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-slate-200">
                <span>
                  Orbital-Slots: {domainSystems.space.orbitalSlotsUsed}/
                  {domainSystems.space.orbitalSlotsMax}
                </span>
                <span className="text-[10px] text-slate-400">
                  Startplätze: {domainSystems.space.spaceportCount} · Raketen:{' '}
                  {domainSystems.space.rocketsLaunched}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Balance Warning Flags */}
        <section>
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Balance-Warnflags ({flags.length})</span>
            <span className="font-mono text-[10px] text-slate-500">
              Gastro-Cap: {(state.telemetry?.diagnostics?.gastroOnlyMaxShare ?? 0).toFixed(1)}%
            </span>
          </div>
          {flags.length === 0 ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 px-3 py-2 text-xs text-emerald-300">
              Keine Auffälligkeiten erkannt — Balancing im Zielkorridor.
            </div>
          ) : (
            <div className="space-y-1.5">
              {flags.map((flag, i) => {
                const st = FLAG_STYLES[flag.severity];
                return (
                  <div
                    key={`${flag.code}-${i}`}
                    className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${st.box}`}
                  >
                    {st.icon}
                    <div className="min-w-0 flex-1">
                      <span
                        className={`mr-1.5 inline-block rounded border px-1.5 py-0.2 font-mono text-[10px] font-bold ${st.badge}`}
                      >
                        [FLAG: {flag.code}]
                      </span>
                      <span className="leading-snug">{flag.message}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Filterable Live Action Log */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Aktionsprotokoll ({filteredActions.length})
            </span>
          </div>
          <div className="mb-2 flex flex-wrap gap-1">
            {ACTION_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setFilter(f);
                }}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                  filter === f
                    ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {f === 'ALLE' ? 'ALLE' : ACTION_LABELS[f]}
              </button>
            ))}
          </div>

          <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/90 p-2 font-mono text-[11px]">
            {filteredActions.length === 0 ? (
              <div className="py-4 text-center text-slate-500">
                Keine Einträge für Filter „{filter === 'ALLE' ? 'ALLE' : ACTION_LABELS[filter]}“.
              </div>
            ) : (
              filteredActions.map((entry, idx) => (
                <div
                  key={`${entry.day}-${entry.kind}-${idx}`}
                  className="flex items-start gap-2 rounded px-1.5 py-1 hover:bg-slate-900/80"
                >
                  <span className="shrink-0 text-slate-500">T{entry.day}</span>
                  <span
                    className={`shrink-0 rounded border px-1 py-0 text-[9px] font-bold ${
                      ACTION_BADGE_CLASS[entry.kind]
                    }`}
                  >
                    {ACTION_LABELS[entry.kind]}
                  </span>
                  <span className="text-slate-200">{entry.summary}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
