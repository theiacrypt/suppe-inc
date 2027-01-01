import test from 'node:test';
import assert from 'node:assert/strict';
import { computeUiLayerInteraction, type UiLayerInput } from './uiTransition';

const BASE_PLAYING_MAP: UiLayerInput = {
  phase: 'playing',
  activeView: 'map',
  hasActiveModal: false,
  hasActiveStoryPopup: false,
  hasActiveCharacterDialog: false,
  hasActiveChaosArc: false,
  hasPendingPathReveal: false,
  tourActive: false,
  tourMenuOpen: false,
  legalOpen: false,
  telemetryOpen: false,
};

test('map view activates map chrome and keyboard and hides upgrade shortcuts', () => {
  const res = computeUiLayerInteraction(BASE_PLAYING_MAP);
  assert.equal(res.worldMapActive, true);
  assert.equal(res.worldMapKeyboardEnabled, true);
  assert.equal(res.upgradesKeyboardEnabled, false);
  assert.equal(res.tourKeyboardEnabled, false);
  assert.equal(res.appViewShortcutsEnabled, true);
  assert.equal(res.showMapHudNudges, true);
});

test('switching to upgrades deactivates map chrome, map keys, and map HUD nudges', () => {
  const res = computeUiLayerInteraction({
    ...BASE_PLAYING_MAP,
    activeView: 'upgrades',
  });
  assert.equal(res.worldMapActive, false);
  assert.equal(res.worldMapKeyboardEnabled, false);
  assert.equal(res.upgradesKeyboardEnabled, true);
  assert.equal(res.appViewShortcutsEnabled, true);
  assert.equal(res.showMapHudNudges, false);
});

test('path reveal in upgrades suppresses map and upgrades keyboard shortcuts', () => {
  const res = computeUiLayerInteraction({
    ...BASE_PLAYING_MAP,
    activeView: 'upgrades',
    hasPendingPathReveal: true,
  });
  assert.equal(res.worldMapActive, false);
  assert.equal(res.worldMapKeyboardEnabled, false);
  assert.equal(res.upgradesKeyboardEnabled, false);
  assert.equal(res.appViewShortcutsEnabled, false);
  assert.equal(res.showMapHudNudges, false);
});

test('modals and telemetry drawer block underlying view keyboard shortcuts', () => {
  for (const patch of [
    { hasActiveModal: true },
    { hasActiveStoryPopup: true },
    { hasActiveCharacterDialog: true },
    { hasActiveChaosArc: true },
    { tourMenuOpen: true },
    { legalOpen: true },
    { telemetryOpen: true },
  ] satisfies Partial<UiLayerInput>[]) {
    const mapRes = computeUiLayerInteraction({ ...BASE_PLAYING_MAP, ...patch });
    assert.equal(mapRes.worldMapKeyboardEnabled, false);
    assert.equal(mapRes.appViewShortcutsEnabled, false);

    const upgRes = computeUiLayerInteraction({
      ...BASE_PLAYING_MAP,
      activeView: 'upgrades',
      ...patch,
    });
    assert.equal(upgRes.upgradesKeyboardEnabled, false);
    assert.equal(upgRes.appViewShortcutsEnabled, false);
  }
});

test('legal modal, tour menu, or telemetry drawer above an active tour disables tour Escape shortcut', () => {
  const tourAlone = computeUiLayerInteraction({ ...BASE_PLAYING_MAP, tourActive: true });
  assert.equal(tourAlone.tourKeyboardEnabled, true);
  assert.equal(tourAlone.worldMapKeyboardEnabled, false);
  assert.equal(tourAlone.appViewShortcutsEnabled, false);

  assert.equal(
    computeUiLayerInteraction({ ...BASE_PLAYING_MAP, tourActive: true, legalOpen: true })
      .tourKeyboardEnabled,
    false
  );
  assert.equal(
    computeUiLayerInteraction({ ...BASE_PLAYING_MAP, tourActive: true, tourMenuOpen: true })
      .tourKeyboardEnabled,
    false
  );
  assert.equal(
    computeUiLayerInteraction({ ...BASE_PLAYING_MAP, tourActive: true, telemetryOpen: true })
      .tourKeyboardEnabled,
    false
  );
});

test('select_hq phase keeps map active and disables map nudges and view toggles', () => {
  const res = computeUiLayerInteraction({ ...BASE_PLAYING_MAP, phase: 'select_hq' });
  assert.equal(res.worldMapActive, true);
  assert.equal(res.worldMapKeyboardEnabled, true);
  assert.equal(res.upgradesKeyboardEnabled, false);
  assert.equal(res.appViewShortcutsEnabled, false);
  assert.equal(res.showMapHudNudges, false);
});

test('victory and defeat screens deactivate map chrome and all underlying shortcuts', () => {
  for (const phase of ['victory', 'defeat'] as const) {
    const res = computeUiLayerInteraction({ ...BASE_PLAYING_MAP, phase, activeView: 'map' });
    assert.equal(res.worldMapActive, false);
    assert.equal(res.worldMapKeyboardEnabled, false);
    assert.equal(res.upgradesKeyboardEnabled, false);
    assert.equal(res.appViewShortcutsEnabled, false);
    assert.equal(res.showMapHudNudges, false);
  }
});
