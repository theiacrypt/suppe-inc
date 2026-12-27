import React from 'react';
import {
  Activity,
  BookOpen,
  Euro,
  FastForward,
  FlaskConical,
  Globe2,
  Home,
  Megaphone,
  Pause,
  Play,
  Save,
  ShieldAlert,
  Skull,
  Sparkles,
  Soup,
  Terminal,
  Truck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { NODE_MAP, PRESSURES } from '../data';
import type { GameState, TabId, ViewTab } from '../types/game';
import { soundEngine } from '../engine/sound';

interface HudBarProps {
  state: GameState;
  activeTab: ViewTab;
  muted: boolean;
  buyableCounts: Record<TabId, number>;
  telemetryOpen?: boolean;
  onChangeTab: (tab: ViewTab) => void;
  onChangeSpeed: (speed: 0 | 1 | 2 | 4) => void;
  onOpenSave: () => void;
  onOpenCodex: () => void;
  onToggleTelemetry?: () => void;
  onToggleMute: () => void;
  onReturnMenu: () => void;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
];

function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString('de-DE');
}

function fmtRate(n: number): string {
  const prefix = n > 0 ? '+' : '';
  return `${prefix}${fmtCompact(n)}/T`;
}

export const HudBar: React.FC<HudBarProps> = ({
  state,
  activeTab,
  muted,
  buyableCounts,
  telemetryOpen = false,
  onChangeTab,
  onChangeSpeed,
  onOpenSave,
  onOpenCodex,
  onToggleTelemetry,
  onToggleMute,
  onReturnMenu,
}) => {
  const hasPressureWarning = PRESSURES.some(
    (p) => (state.pressures[p.id]?.value ?? 0) >= p.warningThreshold
  );
  const hasPressureCritical = PRESSURES.some(
    (p) => (state.pressures[p.id]?.value ?? 0) >= 95
  );
  const showDirtyCash =
    state.domainSystems.mafia.dirtyEur > 0 ||
    state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === 'mafia');
  const monthLabel = MONTH_SHORT[state.finance.monthIndex ?? 0] ?? 'Jan';

  const navItems: Array<{
    id: ViewTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    warn?: boolean;
    critical?: boolean;
  }> = [
    { id: 'map', label: 'Weltkarte', icon: <Globe2 className="h-4 w-4" /> },
    {
      id: 'rezept',
      label: 'Rezept',
      icon: <Soup className="h-4 w-4" />,
      badge: buyableCounts.rezept,
    },
    {
      id: 'infrastruktur',
      label: 'Infrastruktur',
      icon: <Truck className="h-4 w-4" />,
      badge: buyableCounts.infrastruktur,
    },
    {
      id: 'specials',
      label: 'Specials',
      icon: <Sparkles className="h-4 w-4" />,
      badge: buyableCounts.specials,
    },
    {
      id: 'analytics',
      label: 'Analyse & Druck',
      icon: <Activity className="h-4 w-4" />,
      warn: hasPressureWarning,
      critical: hasPressureCritical,
    },
  ];

  const profitPositive = state.finance.netProfitEur >= 0;

  return (
    <header className="relative z-30 shrink-0 border-b border-slate-700/80 bg-slate-950/95 shadow-lg backdrop-blur">
      {/* Top Cockpit Row */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-800/80 px-3 py-2 lg:flex-nowrap lg:px-4">
        {/* Brand + Day */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/50 bg-gradient-to-br from-amber-500/25 to-orange-700/25 text-amber-300 shadow-inner">
            <Soup className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="max-w-[140px] truncate text-sm font-bold tracking-tight text-slate-100">
              {state.companyName}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-amber-300/90">
              <span>Tag {state.day}</span>
              <span
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0 text-[10px] font-semibold text-amber-200/90"
                title="Jahreszeit & Monat"
              >
                {state.finance.seasonLabel || 'Frühling'} · {monthLabel}
              </span>
              <span className="hidden text-slate-600 sm:inline">·</span>
              <span className="hidden text-slate-400 sm:inline">
                {state.mods.expansionMode === 'full_auto'
                  ? 'Voll-Auto'
                  : state.mods.expansionMode === 'semi_auto'
                  ? 'Halb-Auto'
                  : 'Manuell'}
              </span>
            </div>
          </div>
        </div>

        {/* Time Controls */}
        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 p-1">
          {([
            { speed: 0 as const, label: 'Pause', icon: <Pause className="h-3.5 w-3.5" /> },
            { speed: 1 as const, label: '1x', icon: <Play className="h-3.5 w-3.5" /> },
            { speed: 2 as const, label: '2x', icon: <FastForward className="h-3.5 w-3.5" /> },
            { speed: 4 as const, label: '4x', icon: <FastForward className="h-3.5 w-3.5" /> },
          ]).map((btn) => {
            const active = state.speed === btn.speed;
            return (
              <button
                key={btn.speed}
                type="button"
                title={
                  btn.speed === 0
                    ? 'Pausieren (Leertaste)'
                    : `Geschwindigkeit ${btn.label}`
                }
                onClick={() => {
                  soundEngine.playClick();
                  onChangeSpeed(btn.speed);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition ${
                  active
                    ? btn.speed === 0
                      ? 'bg-red-500/25 text-red-200 ring-1 ring-red-500/50'
                      : 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                {btn.speed === 4 ? (
                  <span className="font-mono text-[11px] font-bold">4x</span>
                ) : btn.speed === 2 ? (
                  <span className="font-mono text-[11px] font-bold">2x</span>
                ) : (
                  btn.icon
                )}
              </button>
            );
          })}
          <span
            className="hidden px-1.5 font-mono text-[10px] text-slate-500 xl:inline"
            title="Leertaste pausiert oder setzt fort"
          >
            [Space]
          </span>
        </div>

        {/* Live Resources */}
        <div className="flex flex-1 flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-center">
          {/* EUR */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1">
            <Euro className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="leading-tight">
              <div className="font-mono text-xs font-bold text-slate-100 sm:text-sm">
                {fmtCompact(state.eur)} €
              </div>
              <div
                className={`font-mono text-[10px] font-medium ${
                  profitPositive ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {fmtRate(state.finance.netProfitEur)}
              </div>
            </div>
          </div>

          {/* Schatten-€ (Mafia-Kasse) */}
          {showDirtyCash && (
            <div
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/55 bg-rose-950/55 px-2.5 py-1 shadow-inner"
              title={`Schatten-€ (Mafia-Kasse) · Wäsche-Kapazität: ${fmtCompact(
                state.domainSystems.mafia.launderingCapacityPerDay
              )} €/Tag`}
            >
              <Skull className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <div className="leading-tight">
                <div className="font-mono text-xs font-bold text-rose-200 sm:text-sm">
                  {fmtCompact(state.domainSystems.mafia.dirtyEur)} €
                </div>
                <div className="font-mono text-[9px] font-semibold uppercase tracking-wide text-rose-300/90">
                  Schatten-€
                </div>
              </div>
            </div>
          )}

          {/* F&E */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1">
            <FlaskConical className="h-4 w-4 shrink-0 text-cyan-400" />
            <div className="leading-tight">
              <div className="font-mono text-xs font-bold text-slate-100 sm:text-sm">
                {fmtCompact(state.rnd)}
                <span className="ml-1 text-[10px] font-normal text-slate-400">F&E</span>
              </div>
              <div className="font-mono text-[10px] font-medium text-cyan-300">
                {fmtRate(state.finance.rndGain)}
              </div>
            </div>
          </div>

          {/* INF */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1">
            <Megaphone className="h-4 w-4 shrink-0 text-purple-400" />
            <div className="leading-tight">
              <div className="font-mono text-xs font-bold text-slate-100 sm:text-sm">
                {fmtCompact(state.inf)}
                <span className="ml-1 text-[10px] font-normal text-slate-400">INF</span>
              </div>
              <div className="font-mono text-[10px] font-medium text-purple-300">
                {fmtRate(state.finance.infGain)}
              </div>
            </div>
          </div>
        </div>

        {/* Dual Progress Bars */}
        <div className="flex w-full shrink-0 items-center gap-3 sm:w-auto lg:w-[300px]">
          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide">
              <span className="text-amber-300">Marktanteil</span>
              <span className="font-mono text-amber-200">
                {state.globalMarketShare.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full border border-slate-700/80 bg-slate-900">
              <div
                className="h-full rounded-full bg-gradient-to-r from-orange-600 via-amber-500 to-amber-300 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, state.globalMarketShare))}%` }}
              />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide">
              <span className="flex items-center gap-1 text-red-300">
                <ShieldAlert className="h-3 w-3" />
                Behörden
              </span>
              <span
                className={`font-mono ${
                  state.authoritiesLevel >= 75
                    ? 'text-red-300'
                    : state.authoritiesLevel >= 45
                    ? 'text-amber-300'
                    : 'text-cyan-300'
                }`}
              >
                {state.authoritiesLevel.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full border border-slate-700/80 bg-slate-900">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  state.authoritiesLevel >= 65
                    ? 'bg-gradient-to-r from-orange-500 to-red-500'
                    : 'bg-gradient-to-r from-cyan-500 to-red-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, state.authoritiesLevel))}%` }}
              />
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex shrink-0 items-center gap-1">
          {onToggleTelemetry && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onToggleTelemetry();
              }}
              title="Live-Telemetrie & Balancing Monitor (F9)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                telemetryOpen
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200 shadow-sm shadow-amber-500/20'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50 hover:text-amber-300'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden font-mono xl:inline">F9 Monitor</span>
              <span className="font-mono xl:hidden">F9</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenSave();
            }}
            title="Speichern"
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
          >
            <Save className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenCodex();
            }}
            title="Synergie-Codex & Erfolge"
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
          >
            <BookOpen className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleMute();
            }}
            title={muted ? 'Ton einschalten' : 'Stummschalten'}
            className={`rounded-lg border p-2 transition ${
              muted
                ? 'border-red-500/40 bg-red-500/15 text-red-300'
                : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-amber-500/50 hover:text-amber-300'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onReturnMenu();
            }}
            title="Zum Hauptmenü"
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Primary Navigation Tabs */}
      <nav className="flex items-center gap-1 overflow-x-auto bg-slate-900/90 px-3 py-1.5 lg:px-4">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onChangeTab(item.id);
              }}
              className={`relative flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-semibold transition ${
                active
                  ? 'border-amber-500/70 bg-amber-500/20 text-amber-200 shadow-sm shadow-amber-500/10'
                  : 'border-transparent bg-transparent text-slate-400 hover:border-slate-700 hover:bg-slate-800/70 hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="ml-0.5 rounded-full border border-amber-400/50 bg-amber-500/25 px-1.5 py-0.2 font-mono text-[10px] font-bold text-amber-200">
                  {item.badge}
                </span>
              )}
              {item.warn && (
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    item.critical
                      ? 'animate-ping bg-red-500'
                      : 'animate-pulse bg-amber-400'
                  }`}
                  title={
                    item.critical
                      ? 'Kritischer Druck >= 95%'
                      : 'Warnung: Druck >= 65%'
                  }
                />
              )}
            </button>
          );
        })}

        <div className="ml-auto hidden items-center gap-3 pr-1 text-[11px] text-slate-400 xl:flex">
          <span>
            Regionen:{' '}
            <strong className="font-mono text-slate-200">
              {state.finance.activeRegions}
            </strong>
          </span>
          <span>
            Anlagen:{' '}
            <strong className="font-mono text-slate-200">
              {state.finance.totalFacilities}
            </strong>
          </span>
          <span>
            Synergien:{' '}
            <strong className="font-mono text-emerald-300">
              {state.activeSynergies.length}
            </strong>
          </span>
        </div>
      </nav>
    </header>
  );
};
