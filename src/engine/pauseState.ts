export type ActiveView = 'map' | 'upgrades';

export interface PauseStateInput {
  userPaused: boolean;
  activeView: ActiveView;
  hasActiveEvent: boolean;
  hasActiveChaosArc: boolean;
  hasActiveCharacterDialog: boolean;
  hasActiveStoryPopup: boolean;
  hasActiveModal: boolean;
  tourActive?: boolean;
  legalOpen?: boolean;
  hasPendingPathReveal?: boolean;
}

/**
 * Single Source of Truth for whether the simulation tick should be paused.
 * No modal/popup/synergy close handler may directly mutate userPaused or resume
 * the simulation while the player is inside the Upgrades overlay or another
 * blocking overlay is still open.
 */
export function computeEffectivePaused(input: PauseStateInput): boolean {
  const isInUpgradesView = input.activeView === 'upgrades';
  const hasBlockingOverlay =
    input.hasActiveEvent ||
    input.hasActiveChaosArc ||
    input.hasActiveCharacterDialog ||
    input.hasActiveStoryPopup ||
    input.hasActiveModal ||
    Boolean(input.tourActive) ||
    Boolean(input.legalOpen) ||
    Boolean(input.hasPendingPathReveal);
  return input.userPaused || isInUpgradesView || hasBlockingOverlay;
}
