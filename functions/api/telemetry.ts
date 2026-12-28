interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = unknown>(): Promise<{ success: boolean; results?: T[] }>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  first<T = unknown>(): Promise<T | null>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

interface Env {
  DB: D1Database;
  TELEMETRY_READ_TOKEN?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: Env;
}

interface IncomingPopup {
  seq?: unknown;
  day?: unknown;
  category?: unknown;
  popupId?: unknown;
  title?: unknown;
  chosenOptionId?: unknown;
  chosenOptionLabel?: unknown;
  dwellMs?: unknown;
}

interface IncomingTelemetryPayload {
  runId?: unknown;
  schemaVersion?: unknown;
  appVersion?: unknown;
  agbVersion?: unknown;
  companyName?: unknown;
  difficulty?: unknown;
  phase?: unknown;
  day?: unknown;
  globalMarketShare?: unknown;
  authoritiesLevel?: unknown;
  finance?: {
    netProfitEur?: unknown;
    profitMarginPct?: unknown;
    totalFacilities?: unknown;
  };
  diagnostics?: {
    flags?: unknown;
  };
  popupLog?: unknown;
}

const MAX_BODY_BYTES = 2_000_000;
const D1_BATCH_CHUNK_SIZE = 100;

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    return (
      host === 'inc.suppenstudios.work' ||
      host === 'suppe-inc.pages.dev' ||
      host.endsWith('.suppe-inc.pages.dev') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowOrigin = isAllowedOrigin(origin) && origin
    ? origin
    : 'https://inc.suppenstudios.work';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders,
    },
  });
}

function asNullableString(v: unknown, maxLen = 256): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, maxLen);
}

function asNullableNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asNullableInt(v: unknown): number | null {
  const n = asNullableNumber(v);
  return n === null ? null : Math.round(n);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function onRequestOptions(context: PagesFunctionContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request),
  });
}

export async function onRequestPost(context: PagesFunctionContext): Promise<Response> {
  const cors = buildCorsHeaders(context.request);

  if (!context.env.DB) {
    return jsonResponse({ ok: false, error: 'db_binding_missing' }, 503, cors);
  }

  const contentLengthHeader = context.request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, cors);
    }
  }

  let rawBody: string;
  try {
    rawBody = await context.request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_body' }, 400, cors);
  }

  const byteLength = new TextEncoder().encode(rawBody).length;
  if (byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, cors);
  }

  let payload: IncomingTelemetryPayload;
  try {
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ ok: false, error: 'payload_must_be_object' }, 400, cors);
    }
    payload = parsed as IncomingTelemetryPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400, cors);
  }

  const runId = asNullableString(payload.runId, 128);
  const schemaVersion = asNullableInt(payload.schemaVersion);
  const appVersion = asNullableString(payload.appVersion, 64);

  if (!runId || schemaVersion === null || !appVersion) {
    return jsonResponse(
      { ok: false, error: 'missing_required_fields', required: ['runId', 'schemaVersion', 'appVersion'] },
      400,
      cors
    );
  }

  const nowIso = new Date().toISOString();
  const agbVersion = asNullableString(payload.agbVersion, 32);
  const companyName = asNullableString(payload.companyName, 120);
  const difficulty = asNullableString(payload.difficulty, 32);
  const phase = asNullableString(payload.phase, 32);
  const day = asNullableInt(payload.day);
  const globalMarketShare = asNullableNumber(payload.globalMarketShare);
  const authoritiesLevel = asNullableNumber(payload.authoritiesLevel);
  const netProfitEur = asNullableNumber(payload.finance?.netProfitEur);
  const profitMarginPct = asNullableNumber(payload.finance?.profitMarginPct);
  const totalFacilities = asNullableInt(payload.finance?.totalFacilities);
  const flagsJson = JSON.stringify(
    Array.isArray(payload.diagnostics?.flags) ? payload.diagnostics.flags : []
  );

  const popupLogRaw = Array.isArray(payload.popupLog) ? (payload.popupLog as IncomingPopup[]) : [];
  const popupCount = popupLogRaw.length;

  try {
    await context.env.DB.prepare(
      `INSERT INTO telemetry_runs (
        run_id,
        app_version,
        schema_version,
        agb_version,
        company_name,
        difficulty,
        phase,
        day,
        global_market_share,
        authorities_level,
        net_profit_eur,
        profit_margin_pct,
        total_facilities,
        popup_count,
        flags_json,
        payload_json,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(run_id) DO UPDATE SET
        app_version = excluded.app_version,
        schema_version = excluded.schema_version,
        agb_version = excluded.agb_version,
        company_name = excluded.company_name,
        difficulty = excluded.difficulty,
        phase = excluded.phase,
        day = excluded.day,
        global_market_share = excluded.global_market_share,
        authorities_level = excluded.authorities_level,
        net_profit_eur = excluded.net_profit_eur,
        profit_margin_pct = excluded.profit_margin_pct,
        total_facilities = excluded.total_facilities,
        popup_count = excluded.popup_count,
        flags_json = excluded.flags_json,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at`
    )
      .bind(
        runId,
        appVersion,
        schemaVersion,
        agbVersion,
        companyName,
        difficulty,
        phase,
        day,
        globalMarketShare,
        authoritiesLevel,
        netProfitEur,
        profitMarginPct,
        totalFacilities,
        popupCount,
        flagsJson,
        rawBody,
        nowIso,
        nowIso
      )
      .run();

    const popupStatements: D1PreparedStatement[] = [];
    for (const p of popupLogRaw) {
      if (!p || typeof p !== 'object') continue;
      const popupSeq = asNullableInt(p.seq);
      const popupDay = asNullableInt(p.day);
      const category = asNullableString(p.category, 64);
      const popupId = asNullableString(p.popupId, 160);
      if (popupSeq === null || popupDay === null || !category || !popupId) continue;

      const title = asNullableString(p.title, 200);
      const chosenOption =
        asNullableString(p.chosenOptionId, 128) ?? asNullableString(p.chosenOptionLabel, 200);
      const dwellMs = asNullableInt(p.dwellMs);

      popupStatements.push(
        context.env.DB.prepare(
          `INSERT OR IGNORE INTO telemetry_popups (
            run_id,
            app_version,
            popup_seq,
            day,
            category,
            popup_id,
            title,
            chosen_option,
            dwell_ms,
            created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          runId,
          appVersion,
          popupSeq,
          popupDay,
          category,
          popupId,
          title,
          chosenOption,
          dwellMs,
          nowIso
        )
      );
    }

    for (let i = 0; i < popupStatements.length; i += D1_BATCH_CHUNK_SIZE) {
      const chunk = popupStatements.slice(i, i + D1_BATCH_CHUNK_SIZE);
      await context.env.DB.batch(chunk);
    }

    return jsonResponse(
      { ok: true, runId, popupsStored: popupStatements.length },
      200,
      cors
    );
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: 'd1_write_failed',
        detail: err instanceof Error ? err.message : 'unknown',
      },
      500,
      cors
    );
  }
}

export async function onRequestGet(context: PagesFunctionContext): Promise<Response> {
  const cors = buildCorsHeaders(context.request);
  const configuredToken = context.env.TELEMETRY_READ_TOKEN?.trim();
  const authHeader = context.request.headers.get('Authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (configuredToken && bearerToken && constantTimeEquals(bearerToken, configuredToken)) {
    if (!context.env.DB) {
      return jsonResponse({ ok: false, error: 'db_binding_missing' }, 503, cors);
    }
    try {
      const { results } = await context.env.DB.prepare(
        `SELECT
          run_id,
          app_version,
          schema_version,
          agb_version,
          company_name,
          difficulty,
          phase,
          day,
          global_market_share,
          authorities_level,
          net_profit_eur,
          profit_margin_pct,
          total_facilities,
          popup_count,
          flags_json,
          created_at,
          updated_at
        FROM telemetry_runs
        ORDER BY updated_at DESC
        LIMIT 50`
      ).all();
      return jsonResponse({ ok: true, count: results.length, runs: results }, 200, cors);
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          error: 'd1_read_failed',
          detail: err instanceof Error ? err.message : 'unknown',
        },
        500,
        cors
      );
    }
  }

  return jsonResponse(
    {
      ok: true,
      service: 'suppe-inc-telemetry',
      schemaVersion: 6,
    },
    200,
    cors
  );
}
