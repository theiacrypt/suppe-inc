import React from 'react';
import {
  AlertTriangle,
  Euro,
  FastForward,
  Megaphone,
  Menu,
  Newspaper,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { formatHeadlineForPlayer } from '../engine/auditFormatter';
import { getEmpireTitle } from '../engine/reviewPressEngine';
import { renderRedactedSegmentsText } from '../engine/intelEngine';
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
  onToggleAutoExpansion?: () => void;
  onExecuteLobbying?: () => void;
  onOpenRegionPriceHint?: () => void;
  onJumpToProblemHub?: (facilityId: string, regionId: string) => void;
  onJumpToLaunderCandidate?: () => void;
  onAutoBuildLaundering?: () => void;
  onQuickBuildTier?: (tierKey: string) => void;
}

export interface BottomStatusBarProps {
  state: GameState;
  onOpenNewsArchive?: (tab: 'press' | 'reviews') => void;
}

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
  onToggleAutoExpansion,
  onExecuteLobbying,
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

  const lobbyCostEur = Math.max(25000, Math.round(state.placedFacilities.length * 400));
  const showLobbyButton = citedCount > 0 || maxExposure >= 50;
  const lobbyCooldownLeft =
    state.lastLobbyDay !== undefined
      ? Math.max(0, LOBBY_COOLDOWN_DAYS - (state.day - state.lastLobbyDay))
      : 0;
  const canLobby = lobbyCooldownLeft === 0 && state.eur >= lobbyCostEur;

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

  const intelRevealed = Boolean(state.sandboxEngines?.intel?.intelRevealed);
  const visibleActiveInstitutions = state.sandboxEngines?.institutions
    ? Object.values(state.sandboxEngines.institutions).filter((inst) => {
        if (inst.id === 'geheimdienst' && !intelRevealed) return false;
        return inst.stage === 'active' || inst.stage === 'conflict';
      })
    : [];
  const visibleActiveCount = visibleActiveInstitutions.length;
  const hasVisibleConflict = visibleActiveInstitutions.some((i) => i.stage === 'conflict');

  const hasOversightAlert = visibleActiveCount > 0 || hasVisibleConflict;

  const revisionTone = hasVisibleConflict
    ? 'border-[#0E7490]/75 bg-[#0C2630] text-[#67E8F9] hover:border-[#22D3EE]'
    : visibleActiveCount > 0
    ? 'border-[#991B1B]/75 bg-[#2A1414] text-[#FCA5A5] hover:border-[#DC2626]'
    : 'border-[#2E2A25] bg-[#1C1A17] text-[#C8C0B4] hover:border-[#854D0E]/70';

  const revisionLabel = visibleActiveCount > 0 ? `${visibleActiveCount}` : '';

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
    <header className="flex h-12 max-h-12 w-full shrink-0 items-center justify-between gap-1.5 border-b border-[#2E2A25] bg-[#141311]/95 px-2 backdrop-blur-md sm:gap-2 sm:px-3.5">
      {/* Left: Kasse (€), Market Share (%), Day & Compact Speed Controls */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          data-tour="hud-resources"
          onClick={() => {
            soundEngine.playClick();
            onOpenFinance?.();
          }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded border border-[#2E2A25] bg-[#1C1A17] px-2 transition hover:border-[#C8963E] sm:gap-2 sm:px-2.5"
          title="Kasse & Tagesbilanz öffnen"
        >
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-[#E5C98B] sm:text-xs">
            <Euro className="h-3 w-3 shrink-0 text-[#C8963E]" />
            <span>{fmtCompact(state.eur)}</span>
          </span>
          <span className="h-3.5 w-px bg-[#2E2A25]" aria-hidden="true" />
          <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#86EFAC] sm:gap-1 sm:text-xs">
            <TrendingUp className="hidden h-3 w-3 shrink-0 text-[#4ADE80] sm:inline" />
            <span>{state.globalMarketShare.toFixed(1)}%</span>
          </span>
        </button>

        <div
          data-tour="hud-speed"
          className="flex h-8 shrink-0 items-center gap-0.5 rounded border border-[#2E2A25] bg-[#1C1A17] px-1 sm:gap-1 sm:px-2"
        >
          <div className="hidden flex-col pr-1 leading-none sm:flex">
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#E5C98B]">
              Tag {state.day}
            </span>
            <span className="hidden max-w-[92px] truncate text-[9px] text-[#9E9589] xl:block">
              {state.finance.seasonLabel}
            </span>
          </div>
          <span className="pr-0.5 font-mono text-[10px] font-semibold tabular-nums text-[#E5C98B] sm:hidden">
            T{state.day}
          </span>

          <span className="hidden h-4 w-px bg-[#2E2A25] sm:block" aria-hidden="true" />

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
            className={`inline-flex h-6 min-w-[24px] items-center justify-center gap-0.5 rounded-xs px-1 font-mono text-[10px] font-semibold transition ${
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

      {/* Right: Upgrades, Aufsicht (subtle unless active), PR (only when needed), Menu */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button
          data-tour="hud-upgrades-btn"
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleUpgradesView();
          }}
          title="Upgrades umschalten (Taste U oder Tab)"
          aria-pressed={isInUpgrades}
          className={`inline-flex h-8 items-center gap-1 whitespace-nowrap rounded border px-2 text-[11px] font-semibold tracking-tight transition sm:gap-1.5 sm:px-3 sm:text-xs ${
            isInUpgrades
              ? 'border-[#E3DAC9] bg-[#E3DAC9] text-[#1C1917]'
              : 'border-[#854D0E] bg-[#241C13] text-[#F3E5C8] hover:border-[#C8963E] hover:bg-[#2E2317]'
          }`}
        >
          <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
          <span>Upgrades</span>
          {totalBuyable > 0 && (
            <span
              className={`font-mono text-[10.5px] font-bold tabular-nums ${
                isInUpgrades ? 'text-[#854D0E]' : 'text-[#E5C98B]'
              }`}
            >
              ({totalBuyable})
            </span>
          )}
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
                ? `Öffentlichkeitsarbeit noch ${lobbyCooldownLeft} Tag(e) gesperrt`
                : `Öffentlichkeitsarbeit & Gremienpflege (${fmtCompact(lobbyCostEur)} €)`
            }
            className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 text-[10.5px] font-semibold transition lg:inline-flex ${
              canLobby
                ? 'border-[#5B4B7A] bg-[#1F1A29] text-[#DDD6FE] hover:border-[#8B7AB0]'
                : 'cursor-not-allowed border-[#2E2A25] bg-[#191715] text-[#6E675F]'
            }`}
          >
            <Megaphone className="h-3 w-3 shrink-0" />
            <span>
              {lobbyCooldownLeft > 0 ? `PR (${lobbyCooldownLeft}T)` : `PR ${fmtCompact(lobbyCostEur)}€`}
            </span>
          </button>
        )}

        <button
          type="button"
          data-tour="hud-authorities"
          onClick={() => {
            soundEngine.playClick();
            onOpenOversight?.();
          }}
          className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 font-mono text-[11px] font-semibold tabular-nums transition ${revisionTone} ${
            hasOversightAlert ? '' : 'opacity-80 hover:opacity-100'
          }`}
          title={`Behörden-Akte öffnen · ${visibleActiveCount} aktive ${
            visibleActiveCount === 1 ? 'Stelle' : 'Stellen'
          }`}
          aria-label="Behörden-Akte öffnen"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden md:inline">Aufsicht</span>
          {revisionLabel && <span>{revisionLabel}</span>}
        </button>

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
}) => {
  const latestNews = state.news[0] ?? null;
  const intelRevealed = Boolean(state.sandboxEngines?.intel?.intelRevealed);
  const displayHeadline = latestNews
    ? latestNews.redactedBodySegments && latestNews.redactedBodySegments.length > 0
      ? `${formatHeadlineForPlayer(latestNews.headline, state)} — ${renderRedactedSegmentsText(
          latestNews.redactedBodySegments,
          intelRevealed
        )}`
      : formatHeadlineForPlayer(latestNews.headline, state)
    : null;

  return (
    <footer className="relative z-20 flex h-9 max-h-9 w-full shrink-0 items-center border-t border-[#2E2A25] bg-[#141311]/95 px-2 backdrop-blur-md sm:px-3.5">
      <button
        type="button"
        onClick={() => {
          soundEngine.playClick();
          onOpenNewsArchive?.('press');
        }}
        title="Nachrichten-Archiv & Gäste-Stimmen öffnen"
        className="group flex h-7 w-full min-w-0 items-center gap-2 rounded px-2 text-left transition hover:bg-[#1C1A17]"
      >
        <Newspaper className="h-3.5 w-3.5 shrink-0 text-[#C8963E]" />
        {latestNews && displayHeadline ? (
          <>
            <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-[#C8963E]">
              T{latestNews.day}
            </span>
            {latestNews.hasRedactions && (
              <span
                className={`shrink-0 rounded border px-1 py-px font-mono text-[9px] font-semibold uppercase tracking-wide ${
                  intelRevealed
                    ? 'border-amber-500/45 bg-amber-950/50 text-amber-200'
                    : 'border-stone-700 bg-stone-900 text-stone-400'
                }`}
              >
                {intelRevealed ? 'Entschlüsselt' : 'Geschwärzt'}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate font-prose text-[12px] text-[#EBE5D8] group-hover:text-white">
              {displayHeadline}
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-[11.5px] italic text-[#8A8277]">
            Keine aktuellen Schlagzeilen …
          </span>
        )}
        <span className="hidden shrink-0 font-mono text-[10px] text-[#8A8277] transition group-hover:text-[#E5C98B] sm:inline">
          Archiv
        </span>
      </button>
    </footer>
  );
};
