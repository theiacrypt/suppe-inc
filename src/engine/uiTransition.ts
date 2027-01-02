import type { ActiveView } from './pauseState';

export type GamePhase = 'menu' | 'select_hq' | 'playing' | 'victory' | 'defeat' | 'ended';

export interface UiLayerInput {
  phase: GamePhase;
  activeView: ActiveView;
  hasActiveModal: boolean;
  hasActiveStoryPopup: boolean;
  hasActiveCharacterDialog: boolean;
  hasActiveChaosArc: boolean;
  hasPendingPathReveal: boolean;
  tourActive: boolean;
  tourMenuOpen: boolean;
  legalOpen: boolean;
  telemetryOpen: boolean;
}

export interface UiLayerInteraction {
  /** Whether WorldMap interactive chrome, drawers, tooltips and animations should be active. */
  worldMapActive: boolean;
  /** Whether WorldMap should react to global Escape shortcuts. */
  worldMapKeyboardEnabled: boolean;
  /** Whether HexSkillTree should react to global Escape / Enter shortcuts. */
  upgradesKeyboardEnabled: boolean;
  /** Whether TourSpotlight should react to global keyboard shortcuts. */
  tourKeyboardEnabled: boolean;
  /** Whether App-level U / Tab / Space view shortcuts are allowed. */
  appViewShortcutsEnabled: boolean;
  /** Whether map-only contextual HUD nudges should be displayed. */
  showMapHudNudges: boolean;
}

/**
 * Single Source of Truth for view visibility and keyboard ownership across
 * Map, Upgrades, Drawers, Tours, Path Reveals, Legal and End screens.
 */
export function computeUiLayerInteraction(input: UiLayerInput): UiLayerInteraction {
  const isPlaying = input.phase === 'playing';
  const blockingOverlayOpen =
    !isPlaying ||
    input.hasActiveModal ||
    input.hasActiveStoryPopup ||
    input.hasActiveCharacterDialog ||
    input.hasActiveChaosArc ||
    input.legalOpen ||
    input.tourMenuOpen ||
    input.telemetryOpen;

  const worldMapActive = input.phase === 'select_hq' || (isPlaying && input.activeView === 'map');

  const worldMapKeyboardEnabled =
    worldMapActive &&
    !input.hasActiveModal &&
    !input.hasActiveStoryPopup &&
    !input.hasActiveCharacterDialog &&
    !input.hasActiveChaosArc &&
    !input.legalOpen &&
    !input.tourMenuOpen &&
    !input.telemetryOpen &&
    !input.tourActive &&
    !input.hasPendingPathReveal;

  const upgradesKeyboardEnabled =
    isPlaying &&
    input.activeView === 'upgrades' &&
    !blockingOverlayOpen &&
    !input.tourActive &&
    !input.hasPendingPathReveal;

  const tourKeyboardEnabled =
    input.tourActive && !input.legalOpen && !input.tourMenuOpen && !input.telemetryOpen;

  const appViewShortcutsEnabled =
    isPlaying && !blockingOverlayOpen && !input.tourActive && !input.hasPendingPathReveal;

  return {
    worldMapActive,
    worldMapKeyboardEnabled,
    upgradesKeyboardEnabled,
    tourKeyboardEnabled,
    appViewShortcutsEnabled,
    showMapHudNudges: isPlaying && input.activeView === 'map',
  };
}
