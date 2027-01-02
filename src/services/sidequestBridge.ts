import { SUPPENAURA_MAX } from '../engine/chronicleEngine';
import type { RunSummaryState, XpTransferState } from '../types/game';
import { ssoClient } from './sso';

/** Configurable Sidequest endpoint for end-of-run Suppenaura XP transfers */
export const SIDEQUEST_RUN_COMPLETE_ENDPOINT = '/api/xp/run-complete';
export const SIDEQUEST_SOURCE_APP = 'suppe-inc';

export interface SidequestRunCompleteRequest {
  sourceApp: typeof SIDEQUEST_SOURCE_APP;
  runId: string;
  referenceId: string;
  xp: number;
  maxXp: number;
  companyName: string;
  day: number;
  upgradePercent: number;
  archetype: string;
  auraTitle: string;
}

export interface SidequestRunCompleteResponse {
  ok: boolean;
  awarded: boolean;
  alreadyAwarded: boolean;
  awardedXp: number;
  totalXp: number;
  referenceId: string;
}

export interface SubmitRunAuraOptions {
  /** Known run IDs already transferred across save slots (localStorage meta guard) */
  awardedRunIds?: string[];
  /** Custom fetch override for unit tests */
  fetchFn?: typeof fetch;
  /** Custom token override for unit tests */
  tokenOverride?: string | null;
  /** Custom base URL override for unit tests */
  baseUrlOverride?: string;
}

const inFlightRunIds = new Set<string>();

export function buildSidequestReferenceId(runId: string): string {
  return `suppe_inc_run_${runId}`;
}

export function buildSidequestPayload(summary: RunSummaryState): SidequestRunCompleteRequest {
  const safeXp = Math.max(0, Math.min(SUPPENAURA_MAX, Math.round(summary.suppenaura)));
  return {
    sourceApp: SIDEQUEST_SOURCE_APP,
    runId: summary.runId,
    referenceId: buildSidequestReferenceId(summary.runId),
    xp: safeXp,
    maxXp: SUPPENAURA_MAX,
    companyName: summary.companyName,
    day: summary.closedAtDay,
    upgradePercent: summary.upgradePercent,
    archetype: summary.archetypeId,
    auraTitle: summary.auraTitle,
  };
}

function isValidResponsePayload(data: unknown): data is SidequestRunCompleteResponse {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.ok === 'boolean' &&
    typeof obj.awarded === 'boolean' &&
    typeof obj.alreadyAwarded === 'boolean' &&
    typeof obj.awardedXp === 'number' &&
    Number.isFinite(obj.awardedXp) &&
    typeof obj.totalXp === 'number' &&
    Number.isFinite(obj.totalXp) &&
    typeof obj.referenceId === 'string'
  );
}

/**
 * Idempotently submits the run's Suppenaura 1:1 as XP to Sidequest.
 * - Never sends a request when Suppenaura is 0.
 * - Never reports success blindly on HTTP error or unexpected JSON.
 * - Protects against duplicate calls via saved state, meta awardedRunIds, and in-flight lock.
 */
export async function submitRunAuraXp(
  summary: RunSummaryState,
  options: SubmitRunAuraOptions = {}
): Promise<XpTransferState> {
  const referenceId = buildSidequestReferenceId(summary.runId);
  const safeXp = Math.max(0, Math.min(SUPPENAURA_MAX, Math.round(summary.suppenaura)));

  // 1. Zero-Aura special case: never contact Sidequest
  if (safeXp <= 0) {
    return {
      status: 'zero_aura',
      awardedXp: 0,
      referenceId,
    };
  }

  // 2. Existing terminal status on the run snapshot
  if (summary.xpTransfer.status === 'sent' || summary.xpTransfer.status === 'already_sent') {
    return {
      ...summary.xpTransfer,
      status: 'already_sent',
      referenceId,
    };
  }

  // 3. Cross-slot persistent idempotency guard
  if (options.awardedRunIds?.includes(summary.runId)) {
    return {
      status: 'already_sent',
      awardedXp: summary.xpTransfer.awardedXp > 0 ? summary.xpTransfer.awardedXp : safeXp,
      totalXp: summary.xpTransfer.totalXp,
      referenceId,
      transferredAt: summary.xpTransfer.transferredAt,
    };
  }

  // 4. Prevent concurrent double-clicks / React strict-mode double effects
  if (inFlightRunIds.has(summary.runId)) {
    return {
      status: 'pending',
      awardedXp: 0,
      referenceId,
    };
  }

  // 5. Guest mode (no SSO token)
  const token =
    options.tokenOverride !== undefined ? options.tokenOverride : ssoClient.getToken();
  if (!token) {
    return {
      status: 'guest',
      awardedXp: 0,
      referenceId,
    };
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const baseUrl = (options.baseUrlOverride ?? ssoClient.getSidequestUrl()).replace(/\/+$/, '');
  const endpoint = `${baseUrl}${SIDEQUEST_RUN_COMPLETE_ENDPOINT}`;
  const payload = buildSidequestPayload(summary);

  inFlightRunIds.add(summary.runId);
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok) {
      const serverMsg =
        body &&
        typeof body === 'object' &&
        typeof (body as Record<string, unknown>).error === 'string'
          ? ((body as Record<string, unknown>).error as string)
          : `HTTP ${res.status}`;
      return {
        status: 'failed',
        awardedXp: 0,
        referenceId,
        httpStatus: res.status,
        error: serverMsg,
      };
    }

    if (!isValidResponsePayload(body)) {
      return {
        status: 'failed',
        awardedXp: 0,
        referenceId,
        httpStatus: res.status,
        error: 'Unerwartete Antwort von Sidequest',
      };
    }

    if (!body.ok) {
      return {
        status: 'failed',
        awardedXp: 0,
        referenceId: body.referenceId || referenceId,
        httpStatus: res.status,
        error: 'Sidequest hat die Gutschrift abgelehnt',
      };
    }

    const nowIso = new Date().toISOString();
    if (body.alreadyAwarded) {
      return {
        status: 'already_sent',
        awardedXp: Math.max(0, Math.round(body.awardedXp)),
        totalXp: Math.round(body.totalXp),
        referenceId: body.referenceId || referenceId,
        transferredAt: nowIso,
        httpStatus: res.status,
      };
    }

    if (body.awarded) {
      return {
        status: 'sent',
        awardedXp: Math.max(0, Math.round(body.awardedXp)),
        totalXp: Math.round(body.totalXp),
        referenceId: body.referenceId || referenceId,
        transferredAt: nowIso,
        httpStatus: res.status,
      };
    }

    // Backend returned ok:true but neither awarded nor alreadyAwarded
    return {
      status: 'failed',
      awardedXp: 0,
      totalXp: Math.round(body.totalXp),
      referenceId: body.referenceId || referenceId,
      httpStatus: res.status,
      error: 'Keine XP-Gutschrift bestätigt',
    };
  } catch (err) {
    return {
      status: 'failed',
      awardedXp: 0,
      referenceId,
      error: err instanceof Error ? err.message : 'Verbindungsfehler',
    };
  } finally {
    inFlightRunIds.delete(summary.runId);
  }
}
