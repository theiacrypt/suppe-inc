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
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import { RESOURCE_POOL_DEFS } from '../data';
import { getDisplaySoupName } from '../engine/comboLabEngine';
import { getEmpireTitle } from '../engine/reviewPressEngine';
import { soundEngine } from '../engine/sound';
import type { ActiveView } from '../engine/pauseState';
import type { GameState } from '../types/game';

export interface HudBarProps {
  state: GameState;
  activeView: ActiveView;
  buyableCount: number;
  isEffectivelyPaused: boolean;
  userSpeed: 1 | 2 | 4;
  onToggleUpgradesView: () => void;
  onTogglePause: () => void;
  onSetUserSpeed: (speed: 1 | 2 | 4) => void;
  onOpenMenu: () => void;
  onOpenFinance?: () => void;
  onOpenOversight?: () => void;
  onOpenComboLab?: () => void;
  onOpenAlmanac?: () => void;
  onToggleAutoExpansion?: () => void;
  onExecuteLobbying?: () => void;
  onOpenTours?: () => void;
  onOpenRegionPriceHint?: () => void;
  onJumpToProblemHub?: (facilityId: string, regionId: string) => void;
  onJumpToLaunderCandidate?: () => void;
  onAutoBuildLaundering?: () => void;
  onQuickBuildTier?: (tierKey: string) => void;
}

export interface BottomStatusBarProps {
  state: GameState;
  onOpenNewsArchive?: (tab: 'press' | 'reviews') => void;
  onOpenFinance?: () => void;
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
  buyableCount,
  isEffectivelyPaused,
  userSpeed,
  onToggleUpgradesView,
  onTogglePause,
  onSetUserSpeed,
  onOpenMenu,
  onOpenFinance,
  onOpenOversight,
  onOpenComboLab,
  onOpenAlmanac,
  onToggleAutoExpansion,
  onExecuteLobbying,
  onOpenTours,
  onOpenRegionPriceHint,
  onJumpToProblemHub,
  onJumpToLaunderCandidate,
  onAutoBuildLaundering,
  onQuickBuildTier,
}) => {
  const isInUpgrades = activeView === 'upgrades';
  const totalBuyable = buyableCount;

  const showPaused = isEffectivelyPaused;
  const showNormal = !isEffectivelyPaused && userSpeed === 1;
  const showFast = !isEffectivelyPaused && (userSpeed === 2 || userSpeed === 4);

  const showAutoExpToggle = state.mods.expansionMode !== 'manual';
  const autoPaused = Boolean(state.autoExpansionPaused);

  const eq = state.equilibrium;
  const citedCount = eq?.oversight?.citedFacilityCount ?? 0;
  const maxExposure = eq?.oversight?.maxSiteExposure ?? state.authoritiesLevel ?? 0;
  const activeHotspotCount = (eq?.oversight?.hotspotRegions ?? []).filter((h) => h.streakDays > 0).length;
  const findingsCount = state.auditFindings?.length ?? 0;
  const hasCriticalFinding = (state.auditFindings ?? []).some((f) => f.severity === 'kritisch');

  const showLobbyButton = citedCount > 0 || maxExposure >= 50 || state.inf >= LOBBY_COST_INF;
  const lobbyCooldownLeft =
    state.lastLobbyDay !== undefined
      ? Math.max(0, LOBBY_COOLDOWN_DAYS - (state.day - state.lastLobbyDay))
      : 0;
  const canLobby = lobbyCooldownLeft === 0 && state.inf >= LOBBY_COST_INF;

  const showCapacityNudge =
    !isInUpgrades &&
    state.finance.totalFacilities === 1 &&
    state.day >= 45 &&
    state.globalMarketShare < 0.6;
  const showLowMarginNudge =
    !isInUpgrades &&
    !showCapacityNudge &&
    state.finance.totalFacilities >= 5 &&
    state.finance.profitMarginPct < 10;

  // Live pre-fail-forward supply-chain alerts with concrete player actions
  const undersuppliedCount = state.finance.undersuppliedCount ?? 0;
  const overloadedHub = (state.placedFacilities ?? [])
    .filter((f) => (f.role === 'hub' || f.role === 'carrier' || f.role === 'spaceport') && (f.utilization ?? 0) > 0.92)
    .sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0))[0];
  const hasHubTierUnlocked = state.unlockedNodes.includes('inf_zentralkueche');
  const hasMafiaDiscovered = (state.discoveredSecrets ?? []).includes('mafia');
  const mafiaSys = state.domainSystems?.mafia;
  const showDirtyCashAlert =
    !isInUpgrades &&
    Boolean(
      mafiaSys &&
        mafiaSys.dirtyEur >= 500 &&
        mafiaSys.dailyDirtyIncomeEur > 0 &&
        mafiaSys.launderingCapacityPerDay < mafiaSys.dailyDirtyIncomeEur * 0.85
    );
  const avgSpoilageRate = state.finance.avgSpoilageRate ?? 0;
  const showSpoilageAlert =
    !isInUpgrades &&
    state.finance.totalFacilities >= 2 &&
    avgSpoilageRate >= 0.14;
  const showChainAlerts =
    !isInUpgrades &&
    (undersuppliedCount > 0 || showDirtyCashAlert || showSpoilageAlert);

  const probationDays = state.governance?.probation?.daysRemaining ?? 0;

  const revisionTone =
    citedCount > 0 || activeHotspotCount > 0 || hasCriticalFinding
      ? 'border-[#991B1B]/75 bg-[#2A1414] text-[#FCA5A5] hover:border-[#DC2626]'
      : maxExposure >= 55 || findingsCount > 0
      ? 'border-[#854D0E]/75 bg-[#261D12] text-[#FDE68A] hover:border-[#D97706]'
      : 'border-[#2E2A25] bg-[#1C1A17] text-[#D6CFC2] hover:border-[#854D0E]/70';

  const revisionLabel =
    citedCount > 0
      ? `Aufsicht · ${citedCount} ${citedCount === 1 ? 'Auflage' : 'Auflagen'}`
      : findingsCount > 0
      ? `Aufsicht · ${findingsCount} ${findingsCount === 1 ? 'Hinweis' : 'Hinweise'}`
      : 'Aufsicht';

  const handleFastClick = () => {
    soundEngine.playClick();
    if (!isEffectivelyPaused && userSpeed === 2) {
      onSetUserSpeed(4);
    } else {
      onSetUserSpeed(2);
    }
  };

  return (
    <div className="relative z-30 flex w-full shrink-0 flex-col">
    <header className="flex h-12 max-h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-[#2E2A25] bg-[#141311]/95 px-2.5 backdrop-blur-md sm:px-3.5">
      {/* Left: Company Name + Dynamic Title, Day/Season, Speed Controls */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <div className="hidden min-w-0 flex-col leading-tight 2xl:flex">
          <span className="max-w-[148px] truncate font-display text-xs font-semibold tracking-tight text-[#EBE5D8]">
            {state.effectiveCompanyName ?? state.companyName}
          </span>
          <span className="max-w-[148px] truncate text-[10px] text-[#B89758]">
            {getEmpireTitle(state)}
          </span>
        </div>

        <span className="hidden h-5 w-px bg-[#2E2A25] 2xl:block" aria-hidden="true" />

        <div
          data-tour="hud-speed"
          className="flex h-8 shrink-0 items-center gap-1 rounded border border-[#2E2A25] bg-[#1C1A17] px-1.5 sm:px-2"
        >
          <div className="flex flex-col pr-1 leading-none">
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#E5C98B]">
              Tag {state.day}
            </span>
            <span className="hidden max-w-[92px] truncate text-[9px] text-[#9E9589] sm:block">
              {state.finance.seasonLabel}
            </span>
          </div>

          <span className="h-4 w-px bg-[#2E2A25]" aria-hidden="true" />

          <button
            type="button"
            title={showPaused ? 'Fortsetzen (Leertaste)' : 'Pausieren (Leertaste)'}
            aria-label="Pausieren"
            onClick={() => {
              soundEngine.playClick();
              onTogglePause();
            }}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-xs transition ${
              showPaused
                ? 'bg-[#991B1B]/35 text-[#FCA5A5] ring-1 ring-[#991B1B]/70'
                : 'text-[#9E9589] hover:bg-[#2A2622] hover:text-[#EBE5D8]'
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
            className={`inline-flex h-6 w-6 items-center justify-center rounded-xs transition ${
              showNormal
                ? 'bg-[#C8963E] text-[#141311]'
                : 'text-[#9E9589] hover:bg-[#2A2622] hover:text-[#EBE5D8]'
            }`}
          >
            <Play className="h-3 w-3" />
          </button>

          <button
            type="button"
            title={userSpeed === 2 ? 'Schnellstes Tempo (4×)' : 'Doppeltes Tempo (2×)'}
            aria-label={userSpeed === 4 ? 'Tempo 4×' : 'Tempo 2×'}
            onClick={handleFastClick}
            className={`inline-flex h-6 min-w-[26px] items-center justify-center gap-0.5 rounded-xs px-1 font-mono text-[10px] font-semibold transition ${
              showFast
                ? 'bg-[#C8963E] text-[#141311]'
                : 'text-[#9E9589] hover:bg-[#2A2622] hover:text-[#EBE5D8]'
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

        {/* Compact Resources & Market Share Bar (clickable for Kasse & Tagesbilanz) */}
        <button
          type="button"
          data-tour="hud-resources"
          onClick={() => {
            soundEngine.playClick();
            onOpenFinance?.();
          }}
          className="hidden h-8 shrink-0 items-center gap-2 rounded border border-[#2E2A25] bg-[#1C1A17] px-2.5 transition hover:border-[#C8963E] lg:flex"
          title="Kasse & Tagesbilanz öffnen"
        >
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[#E5C98B]">
            <Euro className="h-3 w-3 text-[#C8963E]" />
            {fmtCompact(state.eur)}
          </span>
          <span className="hidden h-3.5 w-px bg-[#2E2A25] xl:block" aria-hidden="true" />
          <span className="hidden items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[#CBD5E1] xl:inline-flex">
            <FlaskConical className="h-3 w-3 text-[#7DD3FC]" />
            {fmtCompact(state.rnd)}
          </span>
          <span className="hidden items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[#DDD6FE] xl:inline-flex">
            <Megaphone className="h-3 w-3 text-[#C4B5FD]" />
            {fmtCompact(state.inf)}
          </span>
          <span className="h-3.5 w-px bg-[#2E2A25]" aria-hidden="true" />
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[#86EFAC]">
            <TrendingUp className="h-3 w-3 text-[#4ADE80]" />
            {state.globalMarketShare.toFixed(1)}%
          </span>
        </button>

        {/* Interactive Oversight & Prevention Popover Button */}
        <button
          type="button"
          data-tour="hud-authorities"
          onClick={() => {
            soundEngine.playClick();
            onOpenOversight?.();
          }}
          className={`hidden h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2 font-mono text-[11px] font-semibold tabular-nums transition md:inline-flex ${revisionTone}`}
          title={`Standort-Aufsicht & Prävention öffnen · Exponiertheit ${maxExposure.toFixed(0)}/100 · ${citedCount} aktive Auflagen`}
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{revisionLabel}</span>
          {probationDays > 0 && (
            <span className="hidden text-[10px] font-normal text-[#86EFAC] xl:inline">
              · Bewährung ({probationDays}T)
            </span>
          )}
        </button>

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
            className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 text-[10.5px] font-semibold transition ${
              autoPaused
                ? 'border-[#854D0E]/70 bg-[#261D12] text-[#FDE68A] hover:border-[#C8963E]'
                : 'border-[#14532D]/80 bg-[#122319] text-[#86EFAC] hover:border-[#22C55E]/70'
            }`}
          >
            <span>{autoPaused ? 'Auto: Pause' : 'Auto: Aktiv'}</span>
          </button>
        )}

        {isInUpgrades && (
          <span
            title="Simulation pausiert, solange die Upgrades geöffnet sind"
            className="hidden h-6 shrink-0 items-center gap-1 whitespace-nowrap px-1.5 text-[10px] font-medium text-[#FCA5A5] 2xl:inline-flex"
          >
            <Pause className="h-2.5 w-2.5" />
            Pausiert
          </span>
        )}
      </div>

      {/* Center: Prominent Dual-UI Toggle (Upgrades) */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          data-tour="hud-upgrades-btn"
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleUpgradesView();
          }}
          title="Upgrades umschalten (Taste U oder Tab)"
          aria-pressed={isInUpgrades}
          className={`inline-flex h-8 items-center gap-2 whitespace-nowrap rounded border px-3 text-xs font-semibold tracking-tight transition sm:px-3.5 ${
            isInUpgrades
              ? 'border-[#E3DAC9] bg-[#E3DAC9] text-[#1C1917]'
              : 'border-[#854D0E] bg-[#241C13] text-[#F3E5C8] hover:border-[#C8963E] hover:bg-[#2E2317]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Upgrades</span>
          {totalBuyable > 0 && (
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                isInUpgrades ? 'text-[#854D0E]' : 'text-[#E5C98B]'
              }`}
            >
              · {totalBuyable}
            </span>
          )}
          <kbd
            className={`hidden rounded-xs px-1 py-0.5 font-mono text-[9px] lg:inline ${
              isInUpgrades
                ? 'bg-[#1C1917]/12 text-[#1C1917]'
                : 'border border-[#3D362E] bg-[#141311] text-[#9E9589]'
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
                ? `Öffentlichkeitsarbeit noch ${lobbyCooldownLeft} Tag(e) gesperrt (120 INF)`
                : 'Öffentlichkeitsarbeit & Gremienpflege (120 INF)'
            }
            className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 text-[10.5px] font-semibold transition sm:inline-flex ${
              canLobby
                ? 'border-[#5B4B7A] bg-[#1F1A29] text-[#DDD6FE] hover:border-[#8B7AB0]'
                : 'cursor-not-allowed border-[#2E2A25] bg-[#191715] text-[#6E675F]'
            }`}
          >
            <Megaphone className="h-3 w-3 shrink-0" />
            <span>
              {lobbyCooldownLeft > 0 ? `Lobby (${lobbyCooldownLeft}T)` : 'Lobby 120'}
            </span>
          </button>
        )}
      </div>

      {/* Right:Revision, Kombo-Kessel, Almanach, Hilfe/Touren, Menü */}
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
            className="hidden h-8 items-center gap-1.5 whitespace-nowrap rounded border border-[#3D352B] bg-[#1C1A17] px-2 text-[11px] font-semibold text-[#E5C98B] transition hover:border-[#C8963E] xl:inline-flex"
          >
            <FlaskConical className="h-3.5 w-3.5 text-[#C8963E]" />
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
            className="relative inline-flex h-8 items-center gap-1 whitespace-nowrap rounded border border-[#2E2A25] bg-[#1C1A17] px-2 text-[11px] font-semibold text-[#EBE5D8] transition hover:border-[#C8963E]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#C8963E]" />
            <span className="hidden font-mono tabular-nums sm:inline">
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
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2E2A25] bg-[#1C1A17] text-[#EBE5D8] transition hover:border-[#C8963E]"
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
          className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2E2A25] bg-[#1C1A17] text-[#EBE5D8] transition hover:border-[#C8963E]"
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>
    </header>

      {/* Non-blocking contextual nudge / chain-alert bar docked cleanly below header (never overlaps map controls) */}
      {(showCapacityNudge || (showLowMarginNudge && !showChainAlerts) || showChainAlerts) && (
        <div
          aria-label="Aktuelle Hinweise"
          className="flex w-full shrink-0 flex-wrap items-center justify-center gap-1.5 border-b border-[#2E2A25] bg-[#141311]/92 px-2.5 py-1.5 backdrop-blur-sm"
        >
          {showCapacityNudge && (
            <div className="inline-flex items-center gap-1.5 border border-[#C7BBA6] bg-[#E3DAC9] px-2.5 py-1 text-[11px] font-semibold text-[#1C1917]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#854D0E]" />
              <span>Kapazitätsgrenze erreicht: Eröffne eine zweite Filiale auf der Karte.</span>
            </div>
          )}

          {showLowMarginNudge && !showChainAlerts && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenRegionPriceHint?.();
              }}
              className="inline-flex items-center gap-1.5 border border-[#C7BBA6] bg-[#E3DAC9] px-2.5 py-1 text-[11px] font-semibold text-[#1C1917] transition hover:bg-[#EAE2D3]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#854D0E]" />
              <span>Marge unter 10 % — Preisregler oder Tagesbilanz prüfen</span>
            </button>
          )}

          {showChainAlerts && undersuppliedCount > 0 && (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded border border-[#991B1B]/80 bg-[#2A1414]/95 px-2.5 py-1 text-[11px] font-semibold text-[#FCA5A5]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F87171]" />
              <span>
                {overloadedHub
                  ? `Hub überlastet (${Math.round((overloadedHub.utilization ?? 1) * 100)}%) · ${undersuppliedCount} unterv.`
                  : `${undersuppliedCount} Filialen ohne Hub-Versorgung`}
              </span>
              {overloadedHub && onJumpToProblemHub && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onJumpToProblemHub(overloadedHub.id, overloadedHub.regionId);
                  }}
                  className="rounded-xs border border-[#FCA5A5]/45 bg-[#3F1D1D] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEE2E2] hover:bg-[#5B2525]"
                >
                  Zum Hub
                </button>
              )}
              {hasHubTierUnlocked && onQuickBuildTier ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onQuickBuildTier('zentralkueche');
                  }}
                  className="rounded-xs border border-[#FCD34D]/60 bg-[#78350F] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7] hover:bg-[#92400E]"
                >
                  Hub bauen
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onToggleUpgradesView();
                  }}
                  className="rounded-xs border border-[#FCA5A5]/45 bg-[#3F1D1D] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEE2E2] hover:bg-[#5B2525]"
                >
                  Logistik
                </button>
              )}
              {showAutoExpToggle && !autoPaused && onToggleAutoExpansion && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onToggleAutoExpansion();
                  }}
                  className="rounded-xs border border-[#FCA5A5]/45 bg-[#1C1A17] px-1.5 py-0.5 text-[10px] font-semibold text-[#FDE68A] hover:bg-[#2A2622]"
                >
                  Auto-Pause
                </button>
              )}
            </div>
          )}

          {showChainAlerts && showDirtyCashAlert && mafiaSys && (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded border border-[#854D0E]/85 bg-[#261D12]/95 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" />
              <span>
                Schwarzgeld-Stau {fmtCompact(mafiaSys.dirtyEur)} € (
                {Math.round(mafiaSys.launderingCapacityPerDay)}/
                {Math.round(mafiaSys.dailyDirtyIncomeEur)} €/T)
              </span>
              {hasMafiaDiscovered && onAutoBuildLaundering && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onAutoBuildLaundering();
                  }}
                  className="rounded-xs border border-[#FDE68A]/70 bg-[#D97706] px-1.5 py-0.5 text-[10px] font-bold text-[#1C1917] hover:bg-[#F59E0B] cursor-pointer"
                  title="Baut automatisch Schatten-Waschküchen & Hinterzimmer-Safes über deine Regionen, bis der tägliche Zufluss gedeckt ist"
                >
                  Stau auto-lösen
                </button>
              )}
              {hasMafiaDiscovered && onJumpToLaunderCandidate ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onJumpToLaunderCandidate();
                  }}
                  className="rounded-xs border border-[#FDE68A]/50 bg-[#713F12] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF9C3] hover:bg-[#854D0E]"
                  title="Springt zu einer Filiale, in der du Schatten-Waschküche (+380 €/T.) oder Hinterzimmer-Safe (+180 €/T.) aktivieren kannst"
                >
                  Filiale
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onToggleUpgradesView();
                  }}
                  className="rounded-xs border border-[#FDE68A]/50 bg-[#713F12] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF9C3] hover:bg-[#854D0E]"
                >
                  Tarnung
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOpenFinance?.();
                }}
                className="rounded-xs border border-[#FDE68A]/40 bg-[#3B2A14] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7] hover:bg-[#4F391C]"
              >
                Erklärung
              </button>
            </div>
          )}

          {showChainAlerts && showSpoilageAlert && (
            <div className="inline-flex items-center gap-1.5 rounded border border-[#854D0E]/85 bg-[#261D12]/95 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#FB923C]" />
              <span>Hoher Verderb: {(avgSpoilageRate * 100).toFixed(1)} %</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOpenComboLab?.();
                }}
                className="rounded-xs border border-[#FDE68A]/40 bg-[#3B2A14] px-1.5 py-0.5 text-[10px] font-semibold text-[#FEF3C7] hover:bg-[#4F391C]"
              >
                Rezeptur
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({
  state,
  onOpenNewsArchive,
  onOpenFinance,
}) => {
  const [storyMode, setStoryMode] = useState<'press' | 'reviews'>('press');

  const profitPositive = state.finance.netProfitEur >= 0;
  const latestNews = state.news[0] ?? null;
  const latestReview = state.reviews?.[0] ?? null;

  const visibleSecondaryPools = RESOURCE_POOL_DEFS.map((def) => ({
    def,
    amount: state.resourcePools?.[def.poolId]?.amount ?? 0,
  })).filter((p) => p.amount >= 1);

  return (
    <footer className="relative z-20 flex h-10 max-h-10 w-full shrink-0 items-center justify-between gap-2 border-t border-[#2E2A25] bg-[#141311]/95 px-2.5 backdrop-blur-md sm:gap-4 sm:px-4">
      {/* Left: Pure Operational Resources + Generic Unboxed Secondary Pools */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onOpenFinance?.();
          }}
          className="flex items-center gap-1 rounded px-1 py-0.5 transition hover:bg-[#24211D]"
          title={`Tagesbilanz öffnen · Ergebnis: ${profitPositive ? '+' : ''}${fmtCompact(
            state.finance.netProfitEur
          )} €`}
        >
          <Euro className="h-3.5 w-3.5 shrink-0 text-[#C8963E]" />
          <span className="font-mono text-xs font-semibold tabular-nums text-[#EBE5D8]">
            {fmtCompact(state.eur)}
          </span>
          <span
            className={`hidden font-mono text-[10px] tabular-nums md:inline ${
              profitPositive ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
            }`}
          >
            {profitPositive ? '+' : ''}
            {fmtCompact(state.finance.netProfitEur)}/T
          </span>
        </button>

        <div className="flex items-center gap-1" title="Forschung & Entwicklung">
          <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
          <span className="font-mono text-xs font-semibold tabular-nums text-[#EBE5D8]">
            {fmtCompact(state.rnd)}
          </span>
          <span className="hidden text-[10px] text-[#9E9589] sm:inline">F&amp;E</span>
        </div>

        <div className="flex items-center gap-1" title="Einfluss">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#C4B5FD]" />
          <span className="font-mono text-xs font-semibold tabular-nums text-[#EBE5D8]">
            {fmtCompact(state.inf)}
          </span>
          <span className="hidden text-[10px] text-[#9E9589] sm:inline">INF</span>
        </div>

        {visibleSecondaryPools.length > 0 && (
          <div className="hidden items-center gap-1.5 font-mono text-[10.5px] text-[#D6CFC2] tabular-nums lg:flex">
            {visibleSecondaryPools.slice(0, 4).map((pool, idx) => (
              <React.Fragment key={pool.def.poolId}>
                <span className="text-[#5E574F]" aria-hidden="true">
                  {idx === 0 ? '|' : '·'}
                </span>
                <span title={pool.def.label}>
                  {fmtCompact(pool.amount)} {pool.def.unit}
                </span>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      {/* Center/Right: Switchable Diegetic Story Bar (Suopdeutsche Zeitung <-> Gäste-Stimmen) */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <div className="flex shrink-0 rounded border border-[#2E2A25] bg-[#1C1A17] p-0.5 text-[10px] font-semibold">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setStoryMode('press');
            }}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xs px-2 py-0.5 transition ${
              storyMode === 'press'
                ? 'bg-[#E3DAC9] text-[#1C1917]'
                : 'text-[#9E9589] hover:text-[#EBE5D8]'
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
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-xs px-2 py-0.5 transition ${
              storyMode === 'reviews'
                ? 'bg-[#E3DAC9] text-[#1C1917]'
                : 'text-[#9E9589] hover:text-[#EBE5D8]'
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
          className="group flex min-w-0 max-w-xl flex-1 items-center gap-2 rounded border border-[#2E2A25] bg-[#1C1A17] px-2.5 py-1 text-left transition hover:border-[#C8963E]"
        >
          {storyMode === 'press' ? (
            latestNews ? (
              <>
                <span className="shrink-0 font-mono text-[9.5px] font-semibold tabular-nums text-[#C8963E]">
                  T{latestNews.day}
                </span>
                <span className="min-w-0 truncate font-prose text-[11.5px] text-[#EBE5D8] group-hover:text-white">
                  {latestNews.headline}
                </span>
              </>
            ) : (
              <span className="truncate text-[11px] italic text-[#78716C]">
                Keine aktuellen Schlagzeilen …
              </span>
            )
          ) : latestReview ? (
            <>
              <span className="shrink-0 text-[10px] tracking-tight text-[#C8963E]">
                {'★'.repeat(latestReview.stars)}
              </span>
              <span className="min-w-0 truncate font-prose text-[11.5px] text-[#EBE5D8] group-hover:text-white">
                „{latestReview.text}“
              </span>
            </>
          ) : (
            <span className="truncate text-[11px] italic text-[#78716C]">
              Noch keine Gäste-Bewertungen …
            </span>
          )}
        </button>
      </div>
    </footer>
  );
};
