import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS, FACILITY_TIER_MAP } from '../data';
import { computeLocalInflationMult } from './economy';
import { loadWorldMapAssetsSync } from './loadWorldMapNode';
import { createNewGameState, selectHqRegion, advanceDay } from './simulation';
import { hydrateWorldGridFromBuffers } from './worldGrid';

hydrateWorldGridFromBuffers(loadWorldMapAssetsSync());

test('computeLocalInflationMult has no penalty below 20% and stays bounded at +32%', () => {
  assert.equal(computeLocalInflationMult(0, {}), 1.0);
  assert.equal(computeLocalInflationMult(15, {}), 1.0);
  assert.equal(computeLocalInflationMult(20, {}), 1.0);
  assert.ok(computeLocalInflationMult(50, {}) < 1.15);
  assert.equal(computeLocalInflationMult(100, {}), 1.32);
  assert.ok(computeLocalInflationMult(100, { auto_expansion: 1 }) < 1.32);
});

test('single starter Suppenstand in Deutschland stays profitable through day 560', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('Teststand', 'standard'), de.id);

  for (let d = 1; d <= 560; d++) {
    state = advanceDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Stand went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%`
    );
  }
  assert.ok(state.eur > 5000, `Expected cash growth, got ${state.eur}`);
});

test('single Dreirad in Deutschland stays profitable through day 560 without death spiral', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('Testrad', 'standard'), de.id);
  state.unlockedNodes = [...state.unlockedNodes, 'inf_dreirad'];
  state.placedFacilities = [{ ...state.placedFacilities[0], tierKey: 'dreirad' }];

  const day1 = advanceDay(state);
  assert.ok(day1.finance.netProfitEur > 150, `Expected healthy Day 1 profit, got ${day1.finance.netProfitEur}`);

  state = day1;
  for (let d = 2; d <= 560; d++) {
    state = advanceDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Dreirad went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%, share=${state.regions[de.id].marketShare}`
    );
  }
  assert.ok(
    FACILITY_TIER_MAP['dreirad'].capacity > FACILITY_TIER_MAP['stand'].capacity,
    'Dreirad capacity should exceed stand capacity'
  );
  assert.ok(state.eur > 50000, `Expected strong cash reserve by day 560, got ${state.eur}`);
});

test('single Dreirad in medium-wealth region (Spanien) stays profitable through day 360', () => {
  const es = REGIONS.find((r) => r.name === 'Spanien')!;
  let state = selectHqRegion(createNewGameState('TestES', 'standard'), es.id);
  state.unlockedNodes = [...state.unlockedNodes, 'inf_dreirad'];
  state.placedFacilities = [{ ...state.placedFacilities[0], tierKey: 'dreirad' }];

  for (let d = 1; d <= 360; d++) {
    state = advanceDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Dreirad in Spanien went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%`
    );
  }
});
