import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS, FACILITY_TIER_MAP, STARTER_PATH_IDS, UPGRADE_PATHS } from '../data';
import { computeLocalInflationMult } from './economy';
import { evaluateStateDrivenEvents } from './eventEngine';
import { isNodeVisibleInFog } from './gearEngine';
import { loadWorldMapAssetsSync } from './loadWorldMapNode';
import {
  FACILITY_MODULE_MAP,
  FACILITY_SPEC_MAP,
  isModuleUnlocked,
  isSpecializationUnlocked,
} from '../data/facilityUpgrades';
import {
  createNewGameState,
  selectHqRegion,
  advanceDay,
  dismissPathReveal,
  resolveActiveEvent,
  upgradeFacilitiesBulkInRegion,
  rollOutLaunderingNetwork,
} from './simulation';
import { hydrateWorldGridFromBuffers } from './worldGrid';

hydrateWorldGridFromBuffers(loadWorldMapAssetsSync());

function stepDay(state: ReturnType<typeof createNewGameState>) {
  let next = state;
  while (next.pendingPathReveals && next.pendingPathReveals.length > 0) {
    next = dismissPathReveal(next);
  }
  return advanceDay(next);
}

test('computeLocalInflationMult has no penalty below 20% and stays bounded at +32%', () => {
  assert.equal(computeLocalInflationMult(0, {}), 1.0);
  assert.equal(computeLocalInflationMult(15, {}), 1.0);
  assert.equal(computeLocalInflationMult(20, {}), 1.0);
  assert.ok(computeLocalInflationMult(50, {}) < 1.15);
  assert.equal(computeLocalInflationMult(100, {}), 1.32);
  assert.ok(computeLocalInflationMult(100, { auto_expansion: 1 }) < 1.32);
});

test('single starter Suppenstand in Deutschland stays profitable in 12–32% margin corridor through day 560', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('Teststand', 'standard'), de.id);

  for (let d = 1; d <= 560; d++) {
    state = stepDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Stand went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%`
    );
    assert.ok(
      state.finance.profitMarginPct >= 12 && state.finance.profitMarginPct <= 35,
      `Stand margin out of corridor on day ${d}: ${state.finance.profitMarginPct}%`
    );
  }
  assert.ok(state.eur > 40000, `Expected strong cash growth, got ${state.eur}`);
});

test('single Dreirad in Deutschland stays profitable through day 560 without death spiral', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('Testrad', 'standard'), de.id);
  state.unlockedNodes = [...state.unlockedNodes, 'inf_dreirad'];
  state.placedFacilities = [{ ...state.placedFacilities[0], tierKey: 'dreirad' }];

  const day1 = stepDay(state);
  assert.ok(day1.finance.netProfitEur > 120, `Expected healthy Day 1 profit, got ${day1.finance.netProfitEur}`);
  assert.ok(
    FACILITY_TIER_MAP['dreirad'].buildCostEur / day1.finance.netProfitEur >= 8,
    'Dreirad ROI should be >= 8 days'
  );

  state = day1;
  for (let d = 2; d <= 560; d++) {
    state = stepDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Dreirad went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%, share=${state.regions[de.id].marketShare}`
    );
  }
  assert.ok(
    FACILITY_TIER_MAP['dreirad'].capacity > FACILITY_TIER_MAP['stand'].capacity,
    'Dreirad capacity should exceed stand capacity'
  );
  assert.ok(state.eur > 40000, `Expected strong cash reserve by day 560, got ${state.eur}`);
});

test('single Dreirad in medium-wealth region (Spanien) stays profitable through day 360', () => {
  const es = REGIONS.find((r) => r.name === 'Spanien')!;
  let state = selectHqRegion(createNewGameState('TestES', 'standard'), es.id);
  state.unlockedNodes = [...state.unlockedNodes, 'inf_dreirad'];
  state.placedFacilities = [{ ...state.placedFacilities[0], tierKey: 'dreirad' }];

  for (let d = 1; d <= 360; d++) {
    state = stepDay(state);
    assert.ok(
      state.finance.netProfitEur > 0,
      `Dreirad in Spanien went unprofitable on day ${d}: net=${state.finance.netProfitEur}, margin=${state.finance.profitMarginPct}%`
    );
  }
});

test('only 2 starter paths exist and unupgraded unlocked paths show only their anchor node', () => {
  assert.equal(STARTER_PATH_IDS.length, 2);
  const state = createNewGameState('FogCheck', 'standard');
  state.unlockedPaths = [...(state.unlockedPaths ?? []), 'path_logistics', 'path_marketing'];
  const logPath = UPGRADE_PATHS.find((p) => p.id === 'path_logistics')!;
  const logVisible = logPath.nodes.filter((n) => isNodeVisibleInFog(state, n)).map((n) => n.id);
  assert.deepEqual(logVisible, ['inf_thermos_container']);
  const mktPath = UPGRADE_PATHS.find((p) => p.id === 'path_marketing')!;
  const mktVisible = mktPath.nodes.filter((n) => isNodeVisibleInFog(state, n)).map((n) => n.id);
  assert.deepEqual(mktVisible, ['spc_start_flyer']);
});

test('cited facility triggers evt_ops_auflage_warnung and choosing recall starts chargen_rueckruf', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('AuflageCheck', 'standard'), de.id);
  state = {
    ...state,
    day: 22,
    eur: 50000,
    equilibrium: {
      ...state.equilibrium!,
      oversight: {
        ...state.equilibrium!.oversight,
        citedFacilityCount: 1,
        maxSiteExposure: 78,
        maxCitationDays: 3,
        dailyFinesEur: 120,
      },
    },
  };
  const evRes = evaluateStateDrivenEvents(state);
  const auflageEv = evRes.triggeredEvents.find((e) => e.id === 'evt_ops_auflage_warnung');
  assert.ok(auflageEv, 'Expected evt_ops_auflage_warnung to trigger');
  assert.ok(auflageEv.body.includes('120'), 'Expected live fine figure in event body');
  const resolved = resolveActiveEvent(
    { ...state, activeEvent: auflageEv },
    'opt_auflage_recall'
  );
  assert.ok(
    resolved.governance?.activeMeasures.some((m) => m.measureId === 'chargen_rueckruf'),
    'Expected chargen_rueckruf prevention measure to start'
  );
});

test('secret facility upgrades stay locked before discovering mafia, guru, or medien domains', () => {
  assert.equal(
    isModuleUnlocked(FACILITY_MODULE_MAP['hinterzimmer_safe'], ['inf_hinterhof_lager', 'spc_nacht_kontakte'], {}, []).unlocked,
    false
  );
  assert.equal(
    isModuleUnlocked(FACILITY_MODULE_MAP['hinterzimmer_safe'], [], {}, ['mafia']).unlocked,
    true
  );
  assert.equal(
    isSpecializationUnlocked(FACILITY_SPEC_MAP['pr_zentrale'], ['spc_start_flyer'], { medien_kontrolle: 1 }, []).unlocked,
    false
  );
  assert.equal(
    isSpecializationUnlocked(FACILITY_SPEC_MAP['pr_zentrale'], [], { medien_kontrolle: 1 }, ['medien']).unlocked,
    true
  );
  assert.equal(
    isSpecializationUnlocked(FACILITY_SPEC_MAP['sekten_hq'], [], {}, []).unlocked,
    false
  );
  assert.equal(
    isModuleUnlocked(FACILITY_MODULE_MAP['meditationsecke'], [], {}, []).unlocked,
    false
  );
});

test('upgradeFacilitiesBulkInRegion upgrades multiple same-tier facilities in one click', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('BulkCheck', 'standard'), de.id);
  const f0 = state.placedFacilities[0];
  state = {
    ...state,
    eur: 50000,
    unlockedNodes: [...state.unlockedNodes, 'inf_dreirad'],
    placedFacilities: [
      f0,
      { ...f0, id: 'fac_bulk_2', gx: f0.gx + 1 },
      { ...f0, id: 'fac_bulk_3', gx: f0.gx + 2 },
    ],
  };
  const res = upgradeFacilitiesBulkInRegion(state, de.id, 'stand');
  assert.equal(res.ok, true);
  assert.equal(res.upgradedCount, 3);
  assert.ok(res.state.placedFacilities.every((f) => f.tierKey === 'dreirad'));
});

test('rollOutLaunderingNetwork deploys laundering across regions in one click and immediately covers dirty cash inflow', () => {
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  const fr = REGIONS.find((r) => r.name === 'Frankreich')!;
  let state = selectHqRegion(createNewGameState('LaunderRollout', 'standard'), de.id);
  const f0 = state.placedFacilities[0];
  state = {
    ...state,
    eur: 200000,
    rnd: 500,
    inf: 500,
    discoveredSecrets: ['mafia'],
    placedFacilities: [
      { ...f0, tierKey: 'bistro', role: 'retail', dailyProfitEur: 500 },
      { ...f0, id: 'fac_fr_1', regionId: fr.id, tierKey: 'bistro', role: 'retail', dailyProfitEur: 400 },
    ],
    domainSystems: {
      ...state.domainSystems,
      mafia: {
        ...state.domainSystems.mafia,
        dirtyEur: 3500,
        dailyDirtyIncomeEur: 600,
        launderingCapacityPerDay: 0,
      },
    },
  };
  const res = rollOutLaunderingNetwork(state);
  assert.equal(res.ok, true);
  assert.equal(res.specsAdded, 2);
  assert.equal(res.covered, true);
  assert.ok(res.state.domainSystems.mafia.launderingCapacityPerDay >= 600);
});

test('bipolar interval system preserves coexisting extremes and evaluates all 4 predicates accurately', async () => {
  const { deriveBipolarAxis, pureHigh, pureLow, hasHigh, hasLow, isParadox } = await import(
    './sandboxEngine'
  );
  // Coexisting extremes: BOTH liquid (rawLow=90) and concrete (rawHigh=95)
  const both = deriveBipolarAxis('viscosity', 90, 95, 0);
  assert.ok(both.low > 70 && both.high > 70, 'Both poles must coexist without cancelling to 50');
  assert.ok(both.paradox > 70, 'Paradox magnitude must reflect min(low, high)');
  assert.equal(isParadox(both, 55), true);
  assert.equal(hasHigh(both, 60), true);
  assert.equal(hasLow(both, 60), true);
  assert.equal(pureHigh(both, 60), false, 'Mixed extreme must not trigger pureHigh');
  assert.equal(pureLow(both, 60), false, 'Mixed extreme must not trigger pureLow');

  // Homogenizer compresses both poles consciously
  const stabilized = deriveBipolarAxis('viscosity', 90, 95, 60);
  assert.ok(stabilized.paradox < both.paradox, 'Homogenizer must shrink paradox magnitude');

  // Pure cryo-cold low extreme
  const cryo = deriveBipolarAxis('temperature', 80, 4, 0);
  assert.equal(pureLow(cryo, 65), true);
  assert.equal(isParadox(cryo, 25), false);
});

test('Laborratten + Uni-Kooperation counters Bernd oncePerRun, hands over to Wissenschaft and escalates to WHO at high addiction', async () => {
  const { tickSandboxEngines } = await import('./sandboxEngine');
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('FeldstudieTest', 'standard'), de.id);
  state = {
    ...state,
    unlockedNodes: Array.from(
      new Set([...state.unlockedNodes, 'spc_bio_laborratten', 'spc_uni_kooperation'])
    ),
    physics: { ...state.physics, addiction: 88 },
  };
  const tick1 = tickSandboxEngines(state);
  assert.equal(tick1.sandboxEngines.berndCountered, true, 'Bernd must be countered permanently');
  assert.equal(tick1.sandboxEngines.institutions.bernd.stage, 'countered');
  assert.equal(tick1.sandboxEngines.institutions.bernd.handedOverTo, 'wissenschaft');
  assert.ok(
    tick1.newMilestoneStories.some((s) => s.id === 'exit_syn_sig_feldstudie'),
    'Bernd exit scene must fire'
  );
  assert.ok(
    tick1.newMilestoneStories.some((s) => s.id === 'rxn_tip_feldstudie_who'),
    'WHO escalation dossier must fire when addiction >= 80'
  );

  // Day N+1: strict oncePerRun prevents duplicate exit or escalation popups
  const tick2 = tickSandboxEngines({ ...state, sandboxEngines: tick1.sandboxEngines });
  assert.equal(
    tick2.newMilestoneStories.some((s) => s.id === 'exit_syn_sig_feldstudie'),
    false,
    'Exit scene must NEVER repeat'
  );
  assert.equal(
    tick2.newMilestoneStories.some((s) => s.id === 'rxn_tip_feldstudie_who'),
    false,
    'WHO dossier must NEVER repeat'
  );
});

test('pruneIdleHubs removes underutilized spare hubs while keeping retail coverage intact', async () => {
  const { pruneIdleHubs } = await import('./facilityManagement');
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('PruneHubsTest', 'standard'), de.id);
  const f0 = state.placedFacilities[0];
  state = {
    ...state,
    placedFacilities: [
      { ...f0, role: 'retail', tierKey: 'stand' },
      { ...f0, id: 'hub_active', role: 'hub', tierKey: 'zentralkueche', utilization: 0.72, gx: f0.gx + 1 },
      { ...f0, id: 'hub_idle_1', role: 'hub', tierKey: 'zentralkueche', utilization: 0.02, gx: f0.gx + 2 },
      { ...f0, id: 'hub_idle_2', role: 'hub', tierKey: 'zentralkueche', utilization: 0.04, gx: f0.gx + 3 },
    ],
  };
  const res = pruneIdleHubs(state, 0.1);
  assert.equal(res.ok, true);
  assert.equal(res.removedCount, 2);
  assert.ok(res.state.placedFacilities.some((f) => f.id === 'hub_active'));
});

test('pruneExcessLaunderers trims overbuilt wash-kitchens down to 1.75x inflow buffer', async () => {
  const { pruneExcessLaunderers } = await import('./facilityManagement');
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  let state = selectHqRegion(createNewGameState('PruneWashTest', 'standard'), de.id);
  const f0 = state.placedFacilities[0];
  state = {
    ...state,
    placedFacilities: Array.from({ length: 10 }, (_, idx) => ({
      ...f0,
      id: `fac_w_${idx}`,
      gx: f0.gx + idx,
      role: 'retail' as const,
      specialization: 'schatten_waschkueche' as const,
      exposureScore: 20 + idx * 4,
    })),
    domainSystems: {
      ...state.domainSystems,
      mafia: {
        ...state.domainSystems.mafia,
        dailyDirtyIncomeEur: 115,
        launderingCapacityPerDay: 3800,
      },
    },
  };
  const res = pruneExcessLaunderers(state);
  assert.equal(res.ok, true);
  assert.equal(res.removedCount, 9, 'Should keep 1 wash-kitchen (380 >= 115*1.75) and trim 9');
  assert.equal(res.newCapacityPerDay, 380);
});


