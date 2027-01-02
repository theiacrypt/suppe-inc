import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_NODES } from '../data';
import {
  buildRunChronicleSummary,
  computeSuppenaura,
  computeUpgradePercent,
  detectRunArchetype,
  formatCompanyGenitive,
  mapProgressIndexToAura,
} from './chronicleEngine';
import { createInitialSandboxEnginesState } from './sandboxEngine';
import { createNewGameState } from './simulation';
import {
  SIDEQUEST_RUN_COMPLETE_ENDPOINT,
  buildSidequestPayload,
  submitRunAuraXp,
} from '../services/sidequestBridge';

test('mapProgressIndexToAura matches exact k=4.5 curve reference points and hard cap', () => {
  assert.equal(mapProgressIndexToAura(0), 0);
  assert.equal(mapProgressIndexToAura(-0.5), 0);
  assert.equal(mapProgressIndexToAura(0.1), 64);
  assert.equal(mapProgressIndexToAura(0.25), 234);
  assert.equal(mapProgressIndexToAura(0.5), 953);
  assert.equal(mapProgressIndexToAura(0.75), 3171);
  assert.equal(mapProgressIndexToAura(0.9), 6336);
  assert.equal(mapProgressIndexToAura(1.0), 10000);
  assert.equal(mapProgressIndexToAura(1.8), 10000);
});

test('computeUpgradePercent enforces strict 0% / 1..99% / 100% boundary logic', () => {
  const total = ALL_NODES.length;
  assert.equal(computeUpgradePercent(0, total), 0);
  assert.equal(computeUpgradePercent(1, total), 1);
  assert.equal(computeUpgradePercent(total - 1, total), 99);
  assert.equal(computeUpgradePercent(total, total), 100);
});

test('formatCompanyGenitive avoids awkward double-s or Inc.s', () => {
  assert.equal(formatCompanyGenitive('Suppe Inc.'), 'Suppe Inc.');
  assert.equal(formatCompanyGenitive('Brühen-Max'), 'Brühen-Max');
  assert.equal(formatCompanyGenitive('Suppen-AG'), 'Suppen-AG');
  assert.equal(formatCompanyGenitive('Kessel-GmbH'), 'Kessel-GmbH');
  assert.equal(formatCompanyGenitive('Oma Erna'), 'Oma Ernas');
});

test('early Day-12 run produces short obituary and tiny aura', () => {
  const state = createNewGameState('Kleine Kelle', 'standard');
  state.day = 12;
  state.runId = 'test_early_12';
  state.globalMarketShare = 0.2;
  state.unlockedNodes = [];

  const breakdown = computeSuppenaura(state);
  assert.ok(breakdown.suppenaura < 50, `Expected tiny aura, got ${breakdown.suppenaura}`);
  assert.equal(breakdown.upgradePercent, 0);

  const summary = buildRunChronicleSummary(state, 'manual');
  assert.equal(summary.archetypeId, 'early_exit');
  assert.match(summary.chronicleText, /Kleine Kelle/);
  assert.match(summary.chronicleText, /12 Tage/);
  assert.doesNotMatch(summary.chronicleText, /0 Standorten/);
  assert.doesNotMatch(summary.chronicleText, /Weltmarktanteil/);
});

test('escalated Day-720 run with Laborratten + Uni avoids motif duplication and yields high aura', () => {
  const state = createNewGameState('Suppe Inc.', 'standard');
  state.day = 720;
  state.runId = 'test_deep_720';
  state.globalMarketShare = 65;
  state.unlockedNodes = [
    ...ALL_NODES.slice(0, 320).map((n) => n.id),
    'spc_bio_laborratten',
    'spc_uni_kooperation',
  ];
  state.discoveredSecrets = ['biologie', 'industrie', 'mafia', 'pyro', 'medien', 'tech'];
  state.sandboxEngines = createInitialSandboxEnginesState(state);
  state.sandboxEngines.activeReactionIds = [
    'syn_sig_feldstudie',
    'par_beton_fluessig',
    'par_labor_natur',
    'syn_sig_wach_auf_trank',
  ];
  state.sandboxEngines.berndCountered = true;
  state.sandboxEngines.berndExitId = 'syn_sig_feldstudie';
  state.sandboxEngines.institutions.bernd.stage = 'countered';
  state.sandboxEngines.institutions.bernd.handedOverTo = 'wissenschaft';
  state.sandboxEngines.institutions.wissenschaft.escalationLevel = 3;
  state.sandboxEngines.institutions.finanzamt.escalationLevel = 2;
  state.sandboxEngines.institutions.who.escalationLevel = 2;
  state.sandboxEngines.physics.activeParadoxAxes = ['viscosity', 'naturalness'];
  state.sandboxEngines.physics.incoherence = 48;

  const summaryA = buildRunChronicleSummary(state, 'manual');
  const summaryB = buildRunChronicleSummary(state, 'manual');

  // Deterministic across reloads
  assert.equal(summaryA.chronicleText, summaryB.chronicleText);
  assert.equal(summaryA.suppenaura, summaryB.suppenaura);
  assert.ok(summaryA.suppenaura >= 1500, `Expected high aura, got ${summaryA.suppenaura}`);

  // Topic deduplication: Beat 2 mentions Drittmittel/Nager, Beat 3 does NOT repeat Ratten/Immatrikulation
  const sentences = summaryA.chronicleText;
  assert.match(sentences, /Drittmittel-Probanden/);
  assert.match(sentences, /Dr\. Bedenklich/);
  assert.doesNotMatch(sentences, /Ratten.*Ratten/i);
  assert.equal(detectRunArchetype(state), 'academic_excess');
  assert.ok(summaryA.highlights.length >= 2 && summaryA.highlights.length <= 4);
  assert.ok(summaryA.funStats.length >= 3 && summaryA.funStats.length <= 5);
});

test('sidequestBridge sends zero requests when Suppenaura is 0', async () => {
  const state = createNewGameState('Null-Topf', 'standard');
  state.day = 1;
  state.runId = 'run_zero_01';
  state.unlockedNodes = [];
  state.globalMarketShare = 0;

  const summary = buildRunChronicleSummary(state, 'manual');
  summary.suppenaura = 0;

  let calls = 0;
  const result = await submitRunAuraXp(summary, {
    tokenOverride: 'secret-token',
    fetchFn: async () => {
      calls += 1;
      throw new Error('Should not be called');
    },
  });

  assert.equal(calls, 0);
  assert.equal(result.status, 'zero_aura');
  assert.equal(result.awardedXp, 0);
});

test('sidequestBridge enforces contract, error honesty, and cross-slot idempotency', async () => {
  const state = createNewGameState('Suppe Inc.', 'standard');
  state.day = 90;
  state.runId = 'run_bridge_99';
  state.globalMarketShare = 12;
  const summary = buildRunChronicleSummary(state, 'manual');
  assert.ok(summary.suppenaura > 0);

  let capturedUrl = '';
  let capturedBody: Record<string, unknown> = {};
  let capturedAuth = '';

  // 1. Happy path
  const okRes = await submitRunAuraXp(summary, {
    tokenOverride: 'tok_123',
    baseUrlOverride: 'https://sidequest.example',
    fetchFn: async (input, init) => {
      capturedUrl = String(input);
      capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      capturedBody = JSON.parse(String(init?.body ?? '{}'));
      return new Response(
        JSON.stringify({
          ok: true,
          awarded: true,
          alreadyAwarded: false,
          awardedXp: summary.suppenaura,
          totalXp: 4200,
          referenceId: `suppe_inc_run_${summary.runId}`,
        }),
        { status: 200 }
      );
    },
  });

  assert.equal(capturedUrl, `https://sidequest.example${SIDEQUEST_RUN_COMPLETE_ENDPOINT}`);
  assert.equal(capturedAuth, 'Bearer tok_123');
  assert.deepEqual(capturedBody, buildSidequestPayload(summary));
  assert.equal(okRes.status, 'sent');
  assert.equal(okRes.awardedXp, summary.suppenaura);

  // 2. HTTP 500 must NEVER blindly display success
  const failRes = await submitRunAuraXp(summary, {
    tokenOverride: 'tok_123',
    baseUrlOverride: 'https://sidequest.example',
    fetchFn: async () => new Response(JSON.stringify({ error: 'DB down' }), { status: 500 }),
  });
  assert.equal(failRes.status, 'failed');
  assert.equal(failRes.awardedXp, 0);
  assert.equal(failRes.httpStatus, 500);

  // 3. awardedRunIds blocks duplicate POST completely
  let dupCalls = 0;
  const dupRes = await submitRunAuraXp(summary, {
    tokenOverride: 'tok_123',
    awardedRunIds: [summary.runId],
    fetchFn: async () => {
      dupCalls += 1;
      return new Response('{}', { status: 200 });
    },
  });
  assert.equal(dupCalls, 0);
  assert.equal(dupRes.status, 'already_sent');

  // 4. alreadyAwarded: true from server
  const alreadyServerRes = await submitRunAuraXp(summary, {
    tokenOverride: 'tok_123',
    baseUrlOverride: 'https://sidequest.example',
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          ok: true,
          awarded: false,
          alreadyAwarded: true,
          awardedXp: summary.suppenaura,
          totalXp: 4200,
          referenceId: `suppe_inc_run_${summary.runId}`,
        }),
        { status: 200 }
      ),
  });
  assert.equal(alreadyServerRes.status, 'already_sent');
});
