import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Euro,
  FastForward,
  FlaskConical,
  HelpCircle,
  Megaphone,
  Menu,
  Newspaper,
  Pause,
  Play,
  ShieldAlert,
  Skull,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import { getDisplaySoupName } from '../engine/comboLabEngine';
import { getEmpireTitle } from '../engine/reviewPressEngine';
import { soundEngine } from '../engine/sound';
import type { ActiveView } from '../engine/pauseState';
import type { GameState, TabId } from '../types/game';

export interface HudBarProps {
  state: GameState;
  activeView: ActiveView;
  buyableCounts: Record<TabId, number>;
  isEffectivelyPaused: boolean;
  userSpeed: 1 | 2 | 4;
  onToggleUpgradesView: () => void;
  onTogglePause: () => void;
  onSetUserSpeed: (speed: 1 | 2 | 4) => void;
  onOpenMenu: () => void;
  onOpenComboLab?: () => void;
  onOpenAlmanac?: () => void;
  onToggleAutoExpansion?: () => void;
  onExecuteLobbying?: () => void;
  onOpenTours?: () => void;
  onOpenRegionPriceHint?: () => void;
}

export interface BottomStatusBarProps {
  state: GameState;
  onOpenNewsArchive?: (tab: 'press' | 'reviews') => void;
}

const LOBBY_COST_INF = 120;
const LOBBY_COOLDOWN_DAYS = 15;

function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString('de-DE');
}

export const HudBar: React.FC<HudBarProps> = ({
  state,
  activeView,
  buyableCounts,
  isEffectivelyPaused,
  userSpeed,
  onToggleUpgradesView,
  onTogglePause,
  onSetUserSpeed,
  onOpenMenu,
  onOpenComboLab,
  onOpenAlmanac,
  onToggleAutoExpansion,
  onExecuteLobbying,
  onOpenTours,
  onOpenRegionPriceHint,
}) => {
  const isInUpgrades = activeView === 'upgrades';
  const totalBuyable =
    (buyableCounts.rezept ?? 0) +
    (buyableCounts.infrastruktur ?? 0) +
    (buyableCounts.specials ?? 0);

  // Strict visual consistency: Play / Fast never light up while effectively paused
  const showPaused = isEffectivelyPaused;
  const showNormal = !isEffectivelyPaused && userSpeed === 1;
  const showFast = !isEffectivelyPaused && (userSpeed === 2 || userSpeed === 4);

  const showAutoExpToggle = state.mods.expansionMode !== 'manual';
  const autoPaused = Boolean(state.autoExpansionPaused);

  const showLobbyButton = state.authoritiesLevel >= 20 || state.inf >= LOBBY_COST_INF;
  const lobbyCooldownLeft =
    state.lastLobbyDay !== undefined
      ? Math.max(0, LOBBY_COOLDOWN_DAYS - (state.day - state.lastLobbyDay))
      : 0;
  const canLobby = lobbyCooldownLeft === 0 && state.inf >= LOBBY_COST_INF;

  const showCapacityNudge =
    state.finance.totalFacilities === 1 && state.day >= 45 && state.globalMarketShare < 0.6;
  const showLowMarginNudge =
    !showCapacityNudge &&
    state.finance.totalFacilities >= 5 &&
    state.finance.profitMarginPct < 10;

  const authTone =
    state.authoritiesLevel >= 70
      ? 'border-rose-500/55 bg-rose-950/70 text-rose-200'
      : state.authoritiesLevel >= 40
      ? 'border-amber-500/50 bg-amber-950/55 text-amber-200'
      : 'border-slate-800 bg-slate-900/90 text-slate-300';

  const handleFastClick = () => {
    soundEngine.playClick();
    if (!isEffectivelyPaused && userSpeed === 2) {
      onSetUserSpeed(4);
    } else {
      onSetUserSpeed(2);
    }
  };

  return (
    <header className="relative z-30 flex h-12 max-h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/95 px-2.5 backdrop-blur-md sm:px-3.5">
      {/* Left: Company Name + Dynamic Title, Day/Season, Speed Controls */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <div className="hidden min-w-0 flex-col leading-tight 2xl:flex">
          <span className="max-w-[140px] truncate text-xs font-extrabold tracking-tight text-slate-100">
            {state.effectiveCompanyName ?? state.companyName}
          </span>
          <span className="max-w-[140px] truncate text-[9.5px] font-medium text-amber-300/80">
            {getEmpireTitle(state)}
          </span>
        </div>

        <span className="hidden h-5 w-px bg-slate-800 2xl:block" aria-hidden="true" />

        <div
          data-tour="hud-speed"
          className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-1.5 sm:px-2"
        >
          <div className="flex flex-col pr-1 leading-none">
            <span className="font-mono text-[11px] font-bold tabular-nums text-amber-200">
              Tag {state.day}
            </span>
            <span className="hidden max-w-[88px] truncate text-[9px] text-slate-400 sm:block">
              {state.finance.seasonLabel}
            </span>
          </div>

          <span className="h-4 w-px bg-slate-700/80" aria-hidden="true" />

          <button
            type="button"
            title={showPaused ? 'Fortsetzen (Leertaste)' : 'Pausieren (Leertaste)'}
            aria-label="Pausieren"
            onClick={() => {
              soundEngine.playClick();
              onTogglePause();
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded transition ${
              showPaused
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
              onSetUserSpeed(1);
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded transition ${
              showNormal
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            <Play className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={userSpeed === 2 ? 'Schnellstes Tempo (4×)' : 'Doppeltes Tempo (2×)'}
            aria-label={userSpeed === 4 ? 'Tempo 4×' : 'Tempo 2×'}
            onClick={handleFastClick}
            className={`inline-flex h-6 min-w-[26px] items-center justify-center gap-0.5 rounded px-1 font-mono text-[10px] font-bold transition ${
              showFast
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            {userSpeed === 4 && !isEffectivelyPaused ? (
              '4×'
            ) : userSpeed === 2 && !isEffectivelyPaused ? (
              '2×'
            ) : (
              <FastForward className="h-3 w-3" />
            )}
          </button>
        </div>

        {/* Compact Resources & Market Share Pill (data-tour="hud-resources") */}
        <div
          data-tour="hud-resources"
          className="hidden h-8 shrink-0 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 lg:flex"
          title="Kasse (€), Forschung (F&E), Einfluss (INF) & globaler Marktanteil"
        >
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-amber-200">
            <Euro className="h-3 w-3 text-amber-400" />
            {fmtCompact(state.eur)}
          </span>
          <span className="hidden h-3.5 w-px bg-slate-700/80 xl:block" aria-hidden="true" />
          <span className="hidden items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-cyan-200 xl:inline-flex">
            <FlaskConical className="h-3 w-3 text-cyan-400" />
            {fmtCompact(state.rnd)}
          </span>
          <span className="hidden items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-purple-200 xl:inline-flex">
            <Megaphone className="h-3 w-3 text-purple-400" />
            {fmtCompact(state.inf)}
          </span>
          <span className="h-3.5 w-px bg-slate-700/80" aria-hidden="true" />
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums text-emerald-300">
            <TrendingUp className="h-3 w-3 text-emerald-400" />
            {state.globalMarketShare.toFixed(1)}%
          </span>
        </div>

        {/* Authorities Meter & Optional Auto-Expansion Toggle */}
        <div
          data-tour="hud-authorities"
          className={`hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 font-mono text-[11px] font-bold tabular-nums md:inline-flex ${authTone}`}
          title="Behörden-Aufmerksamkeit (ab 100 % startet ein Fail-Forward-Chaos-Arc)"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{state.authoritiesLevel.toFixed(0)}%</span>
        </div>

        {showAutoExpToggle && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onToggleAutoExpansion?.();
            }}
            title={
              autoPaused
                ? 'Auto-Expansion ist pausiert – klicken zum Fortsetzen'
                : 'Auto-Expansion ist aktiv – klicken zum Pausieren'
            }
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition ${
              autoPaused
                ? 'border-amber-500/55 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            <span>{autoPaused ? 'Auto: PAUSE' : 'Auto: AN'}</span>
          </button>
        )}

        {isInUpgrades && (
          <span
            title="Simulation pausiert, solange das Upgrade-Menü geöffnet ist"
            className="hidden h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-rose-500/40 bg-rose-500/12 px-2 text-[10px] font-semibold tracking-tight text-rose-200 2xl:inline-flex"
          >
            <Pause className="h-2.5 w-2.5" />
            Pausiert
          </span>
        )}
      </div>

      {/* Center: Prominent Dual-UI Toggle (Entwicklung / Upgrades) */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          data-tour="hud-upgrades-btn"
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleUpgradesView();
          }}
          title="Entwicklung / Upgrades umschalten (Taste U oder Tab)"
          aria-pressed={isInUpgrades}
          className={`inline-flex h-8 items-center gap-2 rounded-xl border px-3 text-xs font-extrabold tracking-tight shadow-sm transition sm:px-3.5 ${
            isInUpgrades
              ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-amber-500/25'
              : 'border-amber-500/55 bg-gradient-to-r from-amber-500/20 to-orange-500/15 text-amber-200 hover:border-amber-400 hover:from-amber-500/30 hover:to-orange-500/25'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Upgrades</span>
          {totalBuyable > 0 && (
            <span
              className={`inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold tabular-nums ${
                isInUpgrades
                  ? 'bg-slate-950/25 text-slate-950'
                  : 'bg-amber-500/30 text-amber-200 ring-1 ring-amber-400/60'
              }`}
            >
              {totalBuyable}
            </span>
          )}
          <kbd
            className={`hidden rounded px-1 py-0.5 font-mono text-[9px] font-bold lg:inline ${
              isInUpgrades
                ? 'bg-slate-950/15 text-slate-900'
                : 'border border-slate-700/80 bg-slate-900/70 text-slate-400'
            }`}
          >
            U
          </kbd>
        </button>

        {showLobbyButton && (
          <button
            type="button"
            disabled={!canLobby}
            onClick={() => {
              soundEngine.playClick();
              onExecuteLobbying?.();
            }}
            title={
              lobbyCooldownLeft > 0
                ? `Krisen-PR & Lobbying noch ${lobbyCooldownLeft} Tag(e) im Cooldown (120 INF)`
                : 'Krisen-PR & Lobbying (-120 INF): -14 Behörden, -20 Fahndung'
            }
            className={`hidden h-8 shrink-0 items-center gap-1 rounded-lg border px-2 text-[10.5px] font-bold transition sm:inline-flex ${
              canLobby
                ? 'border-purple-500/55 bg-purple-500/15 text-purple-200 hover:border-purple-400 hover:bg-purple-500/25'
                : 'cursor-not-allowed border-slate-800 bg-slate-900/60 text-slate-500'
            }`}
          >
            <Megaphone className="h-3 w-3 shrink-0" />
            <span>
              {lobbyCooldownLeft > 0 ? `Lobby (${lobbyCooldownLeft}T)` : 'Lobby 120'}
            </span>
          </button>
        )}
      </div>

      {/* Right: Kombo-Kessel, Almanach, Hilfe/Touren, Menü */}
      <div className="flex shrink-0 items-center gap-1.5">
        {onOpenComboLab && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenComboLab();
            }}
            title={`Kombo-Kessel: ${getDisplaySoupName(state.comboLab)} (${getEmpireTitle(state)})`}
            aria-label="Kombo-Kessel öffnen"
            className="hidden h-8 items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 text-[11px] font-bold text-amber-200 transition hover:border-amber-400 hover:bg-amber-500/20 xl:inline-flex"
          >
            <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
            <span className="max-w-[96px] truncate">{getDisplaySoupName(state.comboLab)}</span>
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

        {onOpenTours && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenTours();
            }}
            title="Hilfe & interaktive Touren"
            aria-label="Hilfe und Touren öffnen"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/90 text-slate-200 transition hover:border-amber-500/55 hover:text-amber-200"
          >
            <HelpCircle className="h-4 w-4" />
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

      {/* Non-blocking contextual nudge banner */}
      {showCapacityNudge && (
        <div className="pointer-events-none absolute left-1/2 top-[54px] z-30 -translate-x-1/2">
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/55 bg-amber-950/92 px-3 py-1 text-[11px] font-semibold text-amber-100 shadow-lg backdrop-blur-md">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>Kapazitäts-Limit erreicht: Baue eine 2. Filiale auf der Karte!</span>
          </div>
        </div>
      )}

      {showLowMarginNudge && (
        <div className="absolute left-1/2 top-[54px] z-30 -translate-x-1/2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onOpenRegionPriceHint?.();
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/55 bg-amber-950/92 px-3 py-1 text-[11px] font-semibold text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-400 hover:bg-amber-900/95"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>Marge unter 10 % – Preisregler anpassen oder Filialen aufwerten</span>
          </button>
        </div>
      )}
    </header>
  );
};

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({ state, onOpenNewsArchive }) => {
  const [storyMode, setStoryMode] = useState<'press' | 'reviews'>('press');

  const dirtyEur = state.domainSystems.mafia.dirtyEur;
  const showDirty = dirtyEur > 0;
  const profitPositive = state.finance.netProfitEur >= 0;

  const latestNews = state.news[0] ?? null;
  const latestReview = state.reviews?.[0] ?? null;

  return (
    <footer className="relative z-20 flex h-10 max-h-10 w-full shrink-0 items-center justify-between gap-2 border-t border-slate-800/90 bg-slate-950/95 px-2.5 backdrop-blur-md sm:gap-4 sm:px-4">
      {/* Left: Pure Operational Resources */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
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

        <div className="flex items-center gap-1" title="Forschung & Entwicklung">
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="font-mono text-xs font-bold tabular-nums text-slate-100">
            {fmtCompact(state.rnd)}
          </span>
          <span className="hidden text-[10px] font-medium text-slate-400 sm:inline">F&E</span>
        </div>

        <div className="flex items-center gap-1" title="Einfluss">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-purple-400" />
          <span className="font-mono text-xs font-bold tabular-nums text-slate-100">
            {fmtCompact(state.inf)}
          </span>
          <span className="hidden text-[10px] font-medium text-slate-400 sm:inline">INF</span>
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
      </div>

      {/* Center/Right: Switchable Diegetic Story Bar (Suopdeutsche Zeitung <-> Gäste-Stimmen) */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <div className="flex shrink-0 rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[10px] font-bold">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setStoryMode('press');
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition ${
              storyMode === 'press'
                ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Suopdeutsche Zeitung"
          >
            <Newspaper className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">Suopdeutsche</span>
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setStoryMode('reviews');
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition ${
              storyMode === 'reviews'
                ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Gäste-Stimmen"
          >
            <Star className="h-3 w-3 shrink-0" />
            <span className="hidden sm:inline">Gäste</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenNewsArchive?.(storyMode);
          }}
          title={
            storyMode === 'press'
              ? 'Archiv der Suopdeutschen Zeitung öffnen'
              : 'Alle Gäste-Stimmen öffnen'
          }
          className="group flex min-w-0 max-w-xl flex-1 items-center gap-2 rounded-lg border border-slate-800/90 bg-slate-900/80 px-2.5 py-1 text-left transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          {storyMode === 'press' ? (
            latestNews ? (
              <>
                <span className="shrink-0 font-mono text-[9.5px] font-bold tabular-nums text-sky-300/85">
                  T{latestNews.day}
                </span>
                <span className="min-w-0 truncate text-[11px] text-slate-200 group-hover:text-white">
                  {latestNews.headline}
                </span>
              </>
            ) : (
              <span className="truncate text-[11px] italic text-slate-500">
                Keine aktuellen Schlagzeilen …
              </span>
            )
          ) : latestReview ? (
            <>
              <span className="shrink-0 text-[10px] tracking-tight text-amber-400">
                {'★'.repeat(latestReview.stars)}
              </span>
              <span className="min-w-0 truncate text-[11px] text-slate-200 group-hover:text-white">
                „{latestReview.text}“
              </span>
            </>
          ) : (
            <span className="truncate text-[11px] italic text-slate-500">
              Noch keine Gäste-Bewertungen …
            </span>
          )}
        </button>
      </div>
    </footer>
  );
};
