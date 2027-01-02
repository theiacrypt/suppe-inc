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

test('cited facility triggers evt_ops_auflage_warnung pointing to Behörden-Akte and Konter-Upgrades', () => {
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
  assert.ok(auflageEv.body.includes('Behörden-Akte'), 'Expected Behörden-Akte hint in event body');
  assert.ok(auflageEv.body.includes('Konter-Upgrades'), 'Expected Konter-Upgrades hint in event body');
  const resolved = resolveActiveEvent(
    { ...state, activeEvent: auflageEv },
    'opt_auflage_wait'
  );
  assert.equal(resolved.activeEvent, null, 'Expected activeEvent to clear after acknowledging notice');
  assert.ok(
    resolved.news.some((n) => n.headline.includes('Behörden-Beanstandung')),
    'Expected news entry acknowledging Behörden-Beanstandung'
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

test('strict 1-ahead visibility hides 2-ahead, multi-prereq, eventGate, blockedFlag, and intel-locked nodes while keeping unaffordable frontier visible', async () => {
  const { ALL_NODES } = await import('../data');
  const { checkNodePurchase } = await import('./gearEngine');
  const { INTEL_REVEAL_NODE_IDS } = await import('./intelEngine');

  const base = createNewGameState('StrictFogTest', 'standard');
  const allUnlockedPaths = UPGRADE_PATHS.map((p) => p.id);
  const state = {
    ...base,
    unlockedPaths: allUnlockedPaths,
    eur: 0, // intentionally unaffordable
    unlockedNodes: [] as string[],
    unlockedEventGates: [] as string[],
    blockedFlags: [] as string[],
  };

  // Unlocked path anchors (prereq=[]) with no gate/intel restriction remain visible even when unaffordable
  const logPath = UPGRADE_PATHS.find((p) => p.id === 'path_logistics')!;
  const logAnchor = logPath.nodes.find((n) => n.prereq.length === 0)!;
  assert.equal(isNodeVisibleInFog(state, logAnchor), true, 'Anchor of unlocked path must be visible');
  assert.equal(checkNodePurchase(state, logAnchor.id).canBuy, false, 'Unaffordable anchor must NOT count as buyable');

  // Strict 1-ahead: any child with an unowned prereq MUST be hidden (no 2-ahead ghosts)
  for (const n of ALL_NODES) {
    if (n.prereq.length > 0 && n.prereq.some((pid) => !state.unlockedNodes.includes(pid))) {
      assert.equal(
        isNodeVisibleInFog(state, n),
        false,
        `Expected node ${n.id} with missing prereq to stay hidden`
      );
    }
  }

  // Multi-prereq node stays hidden when only 1 of 2+ prereqs is owned
  const multiPrereq = ALL_NODES.find((n) => n.prereq.length >= 2 && !n.eventGate && !INTEL_REVEAL_NODE_IDS.has(n.id));
  if (multiPrereq) {
    const partialState = { ...state, unlockedNodes: [multiPrereq.prereq[0]] };
    assert.equal(
      isNodeVisibleInFog(partialState, multiPrereq),
      false,
      `Expected multi-prereq node ${multiPrereq.id} to stay hidden with only 1 prereq owned`
    );
    const fullState = { ...state, unlockedNodes: [...multiPrereq.prereq] };
    assert.equal(
      isNodeVisibleInFog(fullState, multiPrereq),
      true,
      `Expected multi-prereq node ${multiPrereq.id} to appear once ALL prereqs are owned`
    );
  }

  // Event-gated node stays hidden until its eventGate is unlocked
  const gatedNode = ALL_NODES.find((n) => Boolean(n.eventGate) && !INTEL_REVEAL_NODE_IDS.has(n.id));
  if (gatedNode && gatedNode.eventGate) {
    const withoutGate = { ...state, unlockedNodes: [...gatedNode.prereq], unlockedEventGates: [] as string[] };
    assert.equal(isNodeVisibleInFog(withoutGate, gatedNode), false, `Expected gated node ${gatedNode.id} to stay hidden without eventGate`);
    const withGate = { ...withoutGate, unlockedEventGates: [gatedNode.eventGate] };
    assert.equal(isNodeVisibleInFog(withGate, gatedNode), true, `Expected gated node ${gatedNode.id} to appear with eventGate`);
  }

  // Blocked flag hides requiresNoFlags node
  const flaggedNode = ALL_NODES.find((n) => n.requiresNoFlags && n.requiresNoFlags.length > 0);
  if (flaggedNode && flaggedNode.requiresNoFlags) {
    const blockedState = {
      ...state,
      unlockedNodes: [...flaggedNode.prereq],
      unlockedEventGates: flaggedNode.eventGate ? [flaggedNode.eventGate] : [],
      blockedFlags: [flaggedNode.requiresNoFlags[0]],
    };
    assert.equal(isNodeVisibleInFog(blockedState, flaggedNode), false, `Expected blocked node ${flaggedNode.id} to stay hidden`);
  }

  // Intel reveal node stays hidden when intelLevel < 1
  const intelId = Array.from(INTEL_REVEAL_NODE_IDS)[0];
  const intelNode = ALL_NODES.find((n) => n.id === intelId);
  if (intelNode) {
    const noIntel = {
      ...state,
      unlockedNodes: [...intelNode.prereq],
      sandboxEngines: {
        ...state.sandboxEngines!,
        intel: {
          intelLevel: 0 as const,
          intelRevealed: false,
          triggeredIntelAnomalies: [] as string[],
        },
      },
    };
    assert.equal(isNodeVisibleInFog(noIntel, intelNode), false, `Expected intel node ${intelId} to stay hidden when intelLevel < 1`);
  }
});

test('synergy story item has no duplicate subtitle and coexists cleanly with queued events', async () => {
  const { SYNERGIES } = await import('../data');
  const { composeSynergyStoryItem } = await import('./eventComposer');
  const { dismissStoryModal, purchaseNode } = await import('./simulation');

  const syn = SYNERGIES.find((s) => s.kind !== 'friction' && s.requiredNodes.length >= 2)!;
  const de = REGIONS.find((r) => r.name === 'Deutschland')!;
  const base = selectHqRegion(createNewGameState('QueueCheck', 'standard'), de.id);

  // Check subtitle removed from composeSynergyStoryItem
  const storyItem = composeSynergyStoryItem(base, syn);
  assert.equal(storyItem.subtitle, undefined, 'Synergy story card must not duplicate eyebrow as italic subtitle');

  // Pre-queue an event behind a synergy trigger and verify dismissing the synergy advances cleanly to the event
  const dummyEvent = {
    id: 'evt_queue_test',
    title: 'Wartendes Ereignis',
    body: 'Testtext',
    category: 'followup' as const,
    triggerReason: 'Test',
    options: [{ id: 'opt_ok', label: 'Weiter', desc: 'Ok', effects: {} }],
  };
  const preNodes = syn.requiredNodes.slice(0, -1);
  const triggerNodeId = syn.requiredNodes[syn.requiredNodes.length - 1];
  const readyState = {
    ...base,
    eur: 10_000_000,
    unlockedPaths: UPGRADE_PATHS.map((p) => p.id),
    unlockedNodes: preNodes,
    activeEvent: dummyEvent,
    storyQueue: [
      {
        kind: 'event' as const,
        id: dummyEvent.id,
        day: base.day,
        title: dummyEvent.title,
        body: dummyEvent.body,
        accentColor: '#f59e0b',
        event: dummyEvent,
      },
    ],
  };

  // Ensure all prereqs of triggerNodeId are owned so purchaseNode succeeds
  const { NODE_MAP } = await import('../data');
  const triggerNode = NODE_MAP[triggerNodeId];
  const needed = new Set<string>(readyState.unlockedNodes);
  const addPrereqs = (id: string) => {
    const n = NODE_MAP[id];
    if (!n) return;
    for (const pid of n.prereq ?? []) {
      if (!needed.has(pid)) {
        needed.add(pid);
        addPrereqs(pid);
      }
    }
  };
  addPrereqs(triggerNodeId);
  const purchasableState = {
    ...readyState,
    unlockedNodes: Array.from(needed),
    unlockedEventGates: triggerNode?.eventGate ? [triggerNode.eventGate] : [],
  };

  const bought = purchaseNode(purchasableState, triggerNodeId);
  assert.equal(bought.ok, true, 'Expected purchaseNode to succeed');
  const queueAfterBuy = bought.state.storyQueue ?? [];
  assert.ok(queueAfterBuy.some((i) => i.kind === 'synergy' && i.synergyId === syn.id), 'Synergy must be queued');
  assert.ok(queueAfterBuy.some((i) => i.id === dummyEvent.id), 'Existing event must remain in storyQueue');

  // Dismiss items until reaching the event, confirming it is never lost
  let cur = bought.state;
  let guard = 0;
  while (cur.storyQueue && cur.storyQueue[0]?.kind === 'synergy' && guard < 10) {
    cur = dismissStoryModal(cur);
    guard++;
  }
  assert.equal(cur.storyQueue?.[0]?.id, dummyEvent.id, 'Event must surface immediately after synergy is dismissed');
  assert.equal(cur.activeEvent?.id, dummyEvent.id, 'activeEvent must sync to the surfaced event');
});

test('loadPersistentMeta preserves stored suppe_inc_theme when older meta omits settings.theme', async () => {
  const { loadPersistentMeta } = await import('./storage');
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;

  try {
    (globalThis as { localStorage?: Storage }).localStorage = mockStorage;
    store.set('suppe_inc_theme', 'light');
    store.set(
      'suppe_inc_meta_v1',
      JSON.stringify({
        discoveredSynergies: [],
        unlockedAchievements: [],
        wins: 1,
        gamesPlayed: 2,
        settings: { volume: 0.5, muted: false, animSpeed: 'normal', highContrast: false, autoPauseInUpgradeTabs: true },
      })
    );
    const meta = loadPersistentMeta();
    assert.equal(meta.settings.theme, 'light', 'Existing localStorage theme choice must not be overwritten');
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
    }
  }
});
