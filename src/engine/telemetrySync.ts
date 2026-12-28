import { AGB_VERSION, APP_VERSION, type GameState, type PersistentMeta } from '../types/game';
import { exportTelemetryJson } from './telemetryLogger';

function hashStringDeterministic(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function ensureRunId(state: GameState): string {
  if (state.runId && state.runId.trim().length > 0) {
    return state.runId;
  }
  if (state.telemetry?.runId && state.telemetry.runId.trim().length > 0) {
    return state.telemetry.runId;
  }

  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }

  // Deterministic fallback when Web Crypto randomUUID is unavailable
  const stamp = Date.now().toString(36);
  const seed = `${state.companyName}|${state.difficulty}|${state.day}|${state.nextFacilitySeq}|${state.unlockedNodes.length}|${state.hqRegionId ?? 'none'}`;
  const digest = hashStringDeterministic(seed);
  const digest2 = hashStringDeterministic(`${digest}|${state.eur}|${state.globalMarketShare}`);
  return `run_${stamp}_${digest}_${digest2}`;
}

export async function uploadTelemetry(
  state: GameState,
  meta: PersistentMeta,
  reason: string,
  useBeacon = false
): Promise<{ ok: boolean; status?: number; error?: string }> {
  if (meta.acceptedAgbVersion !== AGB_VERSION || meta.telemetryOptOut === true) {
    return { ok: false, error: 'telemetry_disabled' };
  }

  try {
    const runId = ensureRunId(state);
    const parsed = JSON.parse(exportTelemetryJson(state)) as Record<string, unknown>;
    const payload: Record<string, unknown> = {
      ...parsed,
      reason,
      runId,
      appVersion: APP_VERSION,
      agbVersion: AGB_VERSION,
      viewport:
        typeof window !== 'undefined'
          ? { w: window.innerWidth, h: window.innerHeight }
          : undefined,
    };
    const body = JSON.stringify(payload);

    if (
      useBeacon &&
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function'
    ) {
      const blob = new Blob([body], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/telemetry', blob);
      return queued
        ? { ok: true, status: 202 }
        : { ok: false, error: 'beacon_rejected' };
    }

    const res = await fetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    });

    if (!res.ok) {
      return { ok: false, status: res.status, error: `http_${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}
