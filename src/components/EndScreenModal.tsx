import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Download,
  Home,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { exportTelemetryJson, formatTelemetryMarkdown } from '../engine/telemetryLogger';
import { DOMAIN_META } from '../types/game';
import type { GameState } from '../types/game';
import { soundEngine } from '../engine/sound';

interface EndScreenModalProps {
  state: GameState;
  onNewGame: () => void;
  onMainMenu: () => void;
}

function downloadRunJson(state: GameState): void {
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

export const EndScreenModal: React.FC<EndScreenModalProps> = ({
  state,
  onNewGame,
  onMainMenu,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const isVictory = state.phase === 'victory';
  const domainMeta = DOMAIN_META[state.stats.dominantDomain];
  const flags = state.telemetry?.diagnostics?.flags ?? [];
  const gastroCap = state.telemetry?.diagnostics?.gastroOnlyMaxShare ?? 0;

  const handleCopyBalancingLog = async () => {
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
      downloadRunJson(state);
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2200);
    } catch {
      setDownloaded(false);
    }
  };

  const statCards = [
    {
      label: 'Gespielte Tage',
      value: `${state.day}`,
      icon: <TrendingUp className="h-4 w-4 text-amber-400" />,
    },
    {
      label: 'Gebaute Anlagen',
      value: `${state.stats.totalFacilitiesBuilt}`,
      icon: <Building2 className="h-4 w-4 text-cyan-400" />,
    },
    {
      label: 'Max. Tagesgewinn',
      value: `${Math.round(state.stats.peakDailyProfit).toLocaleString('de-DE')} €`,
      icon: <TrendingUp className="h-4 w-4 text-emerald-400" />,
    },
    {
      label: 'Dominante Domäne',
      value: domainMeta.label,
      icon: (
        <span
          className="h-3 w-3 rounded-full"
          style={{ backgroundColor: domainMeta.color }}
        />
      ),
    },
    {
      label: 'Symbiosen aktiviert',
      value: `${state.stats.synergiesTriggered}`,
      icon: <Sparkles className="h-4 w-4 text-amber-300" />,
    },
    {
      label: 'Krisen abgewehrt',
      value: `${state.stats.crisesMitigated}`,
      icon: <ShieldAlert className="h-4 w-4 text-emerald-300" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div
        className={`max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border bg-slate-900 shadow-2xl ${
          isVictory ? 'border-amber-500/60' : 'border-red-500/60'
        }`}
      >
        <div
          className={`px-6 py-7 text-center ${
            isVictory
              ? 'bg-gradient-to-b from-amber-500/20 via-amber-900/10 to-slate-900'
              : 'bg-gradient-to-b from-red-500/20 via-red-950/15 to-slate-900'
          }`}
        >
          <div
            className={`mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border shadow-lg ${
              isVictory
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                : 'border-red-400/60 bg-red-500/20 text-red-300'
            }`}
          >
            {isVictory ? (
              <Trophy className="h-8 w-8" />
            ) : (
              <ShieldAlert className="h-8 w-8" />
            )}
          </div>

          <div
            className={`text-xs font-bold uppercase tracking-[0.22em] ${
              state.victoryKind === 'world_dictatorship'
                ? 'text-red-400'
                : isVictory
                ? 'text-amber-300'
                : 'text-red-300'
            }`}
          >
            {state.victoryKind === 'world_dictatorship'
              ? 'Geheimer Alternativ-Sieg'
              : isVictory
              ? 'Konzern-Triumph'
              : 'Insolvenz & Verbot'}
          </div>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-slate-100">
            {state.victoryKind === 'world_dictatorship'
              ? 'Welt-Suppen-Diktatur!'
              : isVictory
              ? 'Totale Suppen-Dominanz!'
              : 'Das Imperium ist gefallen'}
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            <span className="font-semibold text-amber-200">{state.companyName}</span> —{' '}
            {state.endReason ??
              (isVictory
                ? 'Die gesamte Weltbevölkerung löffelt nach Ihrem Rezept.'
                : 'Die Behörden haben sämtliche Suppenkessel versiegelt.')}
          </p>
        </div>

        <div className="space-y-4 px-6 pb-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {statCards.map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                  {card.icon}
                  {card.label}
                </div>
                <div className="mt-1.5 text-lg font-bold text-slate-100">{card.value}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs text-slate-300">
            <span>
              Marktanteil:{' '}
              <strong className="text-amber-300">
                {state.globalMarketShare.toFixed(1)}%
              </strong>
            </span>
            <span>
              Behörden:{' '}
              <strong className="text-red-300">
                {state.authoritiesLevel.toFixed(1)}%
              </strong>
            </span>
            <span>
              Gastro-Glasdecke:{' '}
              <strong className="text-amber-200">{gastroCap.toFixed(1)}%</strong>
            </span>
            <span>
              Knoten:{' '}
              <strong className="text-cyan-300">{state.unlockedNodes.length}</strong>
            </span>
          </div>

          {/* Active Balance Flags */}
          {flags.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Aktive Balance-Flags ({flags.length})
              </div>
              {flags.map((flag, i) => {
                const isCrit = flag.severity === 'critical';
                const isWarn = flag.severity === 'warn';
                return (
                  <div
                    key={`${flag.code}-${i}`}
                    className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                      isCrit
                        ? 'border-red-500/45 bg-red-950/30 text-red-100'
                        : isWarn
                        ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
                        : 'border-cyan-500/40 bg-cyan-950/20 text-cyan-100'
                    }`}
                  >
                    {isCrit ? (
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    ) : isWarn ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    ) : (
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                    )}
                    <span>
                      <strong className="mr-1 font-mono">[FLAG: {flag.code}]</strong>
                      {flag.message}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCopyBalancingLog}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Log kopiert!' : 'Balancing-Log kopieren (Chat-Format)'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-200"
            >
              {downloaded ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {downloaded ? 'Gespeichert' : 'Rohdaten (.json)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onMainMenu();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-500"
            >
              <Home className="h-4 w-4" />
              Hauptmenü
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNewGame();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              Neues Spiel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
