import React from 'react';
import {
  BookOpen,
  Euro,
  FastForward,
  FlaskConical,
  Globe2,
  Megaphone,
  Menu,
  Pause,
  Play,
  ShieldAlert,
  Skull,
  Soup,
  Sparkles,
  Truck,
} from 'lucide-react';
import { getDisplaySoupName } from '../engine/comboLabEngine';
import { getEmpireTitle } from '../engine/reviewPressEngine';
import { soundEngine } from '../engine/sound';
import type { GameState, TabId, ViewTab } from '../types/game';

export interface HudBarProps {
  state: GameState;
  activeTab: ViewTab;
  buyableCounts: Record<TabId, number>;
  isAutoPaused?: boolean;
  onChangeTab: (tab: ViewTab) => void;
  onChangeSpeed: (speed: 0 | 1 | 2 | 4) => void;
  onOpenMenu: () => void;
  onOpenComboLab?: () => void;
  onOpenAlmanac?: () => void;
}

export interface BottomStatusBarProps {
  state: GameState;
}

function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString('de-DE');
}

const NAV_TABS: Array<{
  id: 'map' | TabId;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'map',
    label: 'Weltkarte',
    shortLabel: 'Karte',
    icon: <Globe2 className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'rezept',
    label: 'Rezept',
    shortLabel: 'Rezept',
    icon: <Soup className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'infrastruktur',
    label: 'Infrastruktur',
    shortLabel: 'Infra',
    icon: <Truck className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'specials',
    label: 'Specials',
    shortLabel: 'Specials',
    icon: <Sparkles className="h-3.5 w-3.5 shrink-0" />,
  },
];

export const HudBar: React.FC<HudBarProps> = ({
  state,
  activeTab,
  buyableCounts,
  isAutoPaused = false,
  onChangeTab,
  onChangeSpeed,
  onOpenMenu,
  onOpenComboLab,
  onOpenAlmanac,
}) => {
  const isPaused = state.speed === 0;
  const isNormal = state.speed === 1;
  const isFast = state.speed === 2 || state.speed === 4;

  const handleFastClick = () => {
    soundEngine.playClick();
    if (state.speed === 2) {
      onChangeSpeed(4);
    } else {
      onChangeSpeed(2);
    }
  };

  return (
    <header className="relative z-30 flex h-11 max-h-11 w-full shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/95 px-2 backdrop-blur-md sm:px-3">
      {/* Left / Center: Minimalist Single-Line Tabs */}
      <nav
        className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-1 [&::-webkit-scrollbar]:hidden"
        aria-label="Hauptbereiche"
      >
        {NAV_TABS.map((item) => {
          const active = activeTab === item.id;
          const badgeCount = item.id === 'map' ? 0 : buyableCounts[item.id] ?? 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onChangeTab(item.id);
              }}
              className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition sm:px-3 ${
                active
                  ? 'border-amber-500/60 bg-amber-500/18 text-amber-200 shadow-sm shadow-amber-500/10'
                  : 'border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span className="hidden sm:inline">{item.label}</span>
              <span className="sm:hidden">{item.shortLabel}</span>
              {badgeCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500/25 px-1 font-mono text-[10px] font-bold tabular-nums text-amber-300 ring-1 ring-amber-400/50">
                  <span className="hidden sm:inline">{badgeCount}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 sm:hidden" />
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Right: Compact Status Pill + Auto-Pause Badge + Tiny Speed Controls + Menu Button */}
      <div className="flex shrink-0 items-center gap-1.5">
        {isAutoPaused && (
          <span
            title="Automatisch pausiert im Upgrade-Tab (läuft auf der Weltkarte weiter)"
            className="inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md border border-amber-500/45 bg-amber-500/15 px-1.5 text-[10px] font-semibold tracking-tight text-amber-200"
          >
            Auto-Pause
          </span>
        )}
        <div className="flex h-8 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-1.5 sm:px-2">
          <span className="pr-1 font-mono text-[11px] font-semibold tabular-nums text-amber-200/95">
            Tag {state.day}
          </span>

          <span className="h-4 w-px bg-slate-700/80" aria-hidden="true" />

          <button
            type="button"
            title="Pausieren (Leertaste)"
            aria-label="Pausieren"
            onClick={() => {
              soundEngine.playClick();
              onChangeSpeed(0);
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded transition ${
              isPaused
                ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-500/50'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Pause className="h-3 w-3" />
          </button>

          <button
            type="button"
            title="Normales Tempo (1×)"
            aria-label="Tempo 1×"
            onClick={() => {
              soundEngine.playClick();
              onChangeSpeed(1);
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded transition ${
              isNormal
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Play className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={state.speed === 2 ? 'Schnellstes Tempo (4×)' : 'Doppeltes Tempo (2×)'}
            aria-label={state.speed === 4 ? 'Tempo 4×' : 'Tempo 2×'}
            onClick={handleFastClick}
            className={`inline-flex h-6 min-w-[26px] items-center justify-center gap-0.5 rounded px-1 font-mono text-[10px] font-bold transition ${
              isFast
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            {state.speed === 4 ? (
              '4×'
            ) : state.speed === 2 ? (
              '2×'
            ) : (
              <FastForward className="h-3 w-3" />
            )}
          </button>
        </div>

        {onOpenComboLab && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenComboLab();
            }}
            title={`Kombo-Kessel: ${getDisplaySoupName(state.comboLab)} (${getEmpireTitle(state)})`}
            aria-label="Kombo-Kessel öffnen"
            className="hidden h-8 items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 text-[11px] font-bold text-amber-200 transition hover:border-amber-400 hover:bg-amber-500/20 lg:inline-flex"
          >
            <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
            <span className="max-w-[110px] truncate">{getDisplaySoupName(state.comboLab)}</span>
          </button>
        )}

        {onOpenAlmanac && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenAlmanac();
            }}
            title="Das Große Buch der Suppe (Almanach)"
            aria-label="Almanach öffnen"
            className="relative inline-flex h-8 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 text-[11px] font-bold text-slate-200 transition hover:border-amber-500/55 hover:text-amber-200"
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden font-mono sm:inline">
              {(state.almanac?.discoveredTrophies.length ?? 0) + state.activeSynergies.length}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenMenu();
          }}
          title={`Menü öffnen · ${getEmpireTitle(state)}`}
          aria-label="Menü"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-200 transition hover:border-amber-500/55 hover:text-amber-200"
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({ state }) => {
  const dirtyEur = state.domainSystems.mafia.dirtyEur;
  const showDirty = dirtyEur > 0;
  const marketShare = Math.max(0, Math.min(100, state.globalMarketShare));
  const authorities = Math.max(0, Math.min(100, state.authoritiesLevel));
  const profitPositive = state.finance.netProfitEur >= 0;

  return (
    <footer className="relative z-20 flex h-10 max-h-10 w-full shrink-0 items-center justify-between gap-2 border-t border-slate-800/90 bg-slate-950/95 px-2.5 backdrop-blur-md sm:gap-4 sm:px-4">
      {/* Left: Crisp Resources */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
        <div
          className="flex items-center gap-1"
          title={`Tagesergebnis: ${profitPositive ? '+' : ''}${fmtCompact(
            state.finance.netProfitEur
          )} €`}
        >
          <Euro className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span className="font-mono text-xs font-bold tabular-nums text-slate-100">
            {fmtCompact(state.eur)}
          </span>
          <span
            className={`hidden font-mono text-[10px] tabular-nums md:inline ${
              profitPositive ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {profitPositive ? '+' : ''}
            {fmtCompact(state.finance.netProfitEur)}/T
          </span>
        </div>

        {showDirty && (
          <div
            className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/70 px-1.5 py-0.5"
            title="Schatten-€ (Unterwelt-Kasse)"
          >
            <Skull className="h-3 w-3 shrink-0 text-rose-400" />
            <span className="font-mono text-[10px] font-bold tabular-nums text-rose-200">
              {fmtCompact(dirtyEur)}
            </span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-wide text-rose-300/90 lg:inline">
              Schatten-€
            </span>
          </div>
        )}

        {(state.domainSystems.explosiv?.oreTons > 0 ||
          state.domainSystems.explosiv?.steelTons > 0 ||
          state.domainSystems.explosiv?.weaponsStock > 0) && (
          <div
            className="inline-flex items-center gap-1.5 rounded-full border border-yellow-500/45 bg-yellow-950/60 px-2 py-0.5"
            title="Erz / Stahl / Waffen (Rohstoff-Bestand)"
          >
            <span className="font-mono text-[10px] font-bold tabular-nums text-yellow-200">
              {Math.round(state.domainSystems.explosiv.oreTons)}t Erz
            </span>
            {state.domainSystems.explosiv.steelTons > 0 && (
              <span className="hidden font-mono text-[10px] font-bold tabular-nums text-slate-200 sm:inline">
                · {Math.round(state.domainSystems.explosiv.steelTons)}t St
              </span>
            )}
            {state.domainSystems.explosiv.weaponsStock > 0 && (
              <span className="hidden font-mono text-[10px] font-bold tabular-nums text-red-300 md:inline">
                · {Math.round(state.domainSystems.explosiv.weaponsStock)} Wf
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-1" title="Forschung & Entwicklung">
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="font-mono text-xs font-bold tabular-nums text-slate-100">
            {fmtCompact(state.rnd)}
          </span>
          <span className="hidden text-[10px] font-medium text-slate-400 sm:inline">
            F&E
          </span>
        </div>

        <div className="flex items-center gap-1" title="Einfluss">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-purple-400" />
          <span className="font-mono text-xs font-bold tabular-nums text-slate-100">
            {fmtCompact(state.inf)}
          </span>
          <span className="hidden text-[10px] font-medium text-slate-400 sm:inline">
            INF
          </span>
        </div>
      </div>

      {/* Right: Sleek Rebel Inc.-Style Horizontal Progress Bars */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5 sm:max-w-md sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex items-center justify-between gap-1 text-[9px] font-semibold uppercase tracking-wide sm:text-[10px]">
            <span className="truncate text-amber-300">
              <span className="hidden sm:inline">Marktanteil</span>
              <span className="sm:hidden">Markt</span>
            </span>
            <span className="shrink-0 font-mono tabular-nums text-amber-200">
              {marketShare.toFixed(0)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700/70">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-600 via-amber-500 to-amber-300 transition-all duration-300"
              style={{ width: `${marketShare}%` }}
            />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex items-center justify-between gap-1 text-[9px] font-semibold uppercase tracking-wide sm:text-[10px]">
            <span className="flex items-center gap-0.5 truncate text-rose-300">
              <ShieldAlert className="hidden h-2.5 w-2.5 shrink-0 sm:inline" />
              <span className="truncate">Behörden</span>
            </span>
            <span
              className={`shrink-0 font-mono tabular-nums ${
                authorities >= 75
                  ? 'text-rose-300'
                  : authorities >= 45
                  ? 'text-amber-300'
                  : 'text-slate-300'
              }`}
            >
              {authorities.toFixed(0)}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700/70">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                authorities >= 65
                  ? 'bg-gradient-to-r from-orange-500 to-rose-500'
                  : 'bg-gradient-to-r from-amber-500/80 to-rose-400'
              }`}
              style={{ width: `${authorities}%` }}
            />
          </div>
        </div>
      </div>
    </footer>
  );
};
