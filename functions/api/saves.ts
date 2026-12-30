interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run<T = unknown>(): Promise<{ success: boolean; results?: T[] }>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  first<T = unknown>(): Promise<T | null>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  AUTH_API_URL?: string;
}

interface PagesFunctionContext {
  request: Request;
  env: Env;
}

interface AuthUser {
  id: string;
  username: string;
}

interface CloudSaveRow {
  slot: string;
  company_name: string | null;
  day: number | null;
  global_market_share: number | null;
  authorities_level: number | null;
  difficulty: string | null;
  game_mode: string | null;
  save_version: number | null;
  saved_at: string;
}

const VALID_SLOTS = new Set(['autosave', 'slot_1', 'slot_2', 'slot_3']);
const DEFAULT_AUTH_URL = 'https://auth.suppenstudios.work';
const MAX_BODY_BYTES = 4_000_000;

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
  const allowOrigin =
    isAllowedOrigin(origin) && origin ? origin : 'https://inc.suppenstudios.work';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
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

async function ensureTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS cloud_saves (
        user_id TEXT NOT NULL,
        slot TEXT NOT NULL,
        company_name TEXT,
        day INTEGER,
        global_market_share REAL,
        authorities_level REAL,
        difficulty TEXT,
        game_mode TEXT,
        save_version INTEGER,
        state_json TEXT NOT NULL,
        saved_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, slot)
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS cloud_meta (
        user_id TEXT PRIMARY KEY,
        meta_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`
    )
    .run();
}

async function authenticateRequest(request: Request, env: Env): Promise<AuthUser | null> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const authBaseUrl = (env.AUTH_API_URL || DEFAULT_AUTH_URL).replace(/\/+$/, '');
  try {
    const res = await fetch(`${authBaseUrl}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: { id?: unknown; username?: unknown } };
    const id = typeof data?.user?.id === 'string' ? data.user.id.trim() : '';
    const username =
      typeof data?.user?.username === 'string' ? data.user.username.trim() : 'SuppenUser';
    if (!id) return null;
    return { id, username };
  } catch {
    return null;
  }
}

export async function onRequestOptions(context: PagesFunctionContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request),
  });
}

export async function onRequestGet(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const cors = buildCorsHeaders(request);

  const user = await authenticateRequest(request, env);
  if (!user) {
    return jsonResponse({ ok: false, error: 'Nicht authentifiziert.' }, 401, cors);
  }

  try {
    await ensureTables(env.DB);
    const url = new URL(request.url);
    const requestedSlot = url.searchParams.get('slot');

    if (requestedSlot) {
      if (!VALID_SLOTS.has(requestedSlot)) {
        return jsonResponse({ ok: false, error: 'Ungültiger Spielstand-Slot.' }, 400, cors);
      }

      const row = await env.DB.prepare(
        'SELECT slot, saved_at, state_json FROM cloud_saves WHERE user_id = ? AND slot = ?'
      )
        .bind(user.id, requestedSlot)
        .first<{ slot: string; saved_at: string; state_json: string }>();

      if (!row) {
        return jsonResponse({ ok: false, error: 'Spielstand nicht gefunden.' }, 404, cors);
      }

      let state: unknown = null;
      try {
        state = JSON.parse(row.state_json);
      } catch {
        return jsonResponse({ ok: false, error: 'Gespeicherter Spielstand ist beschädigt.' }, 500, cors);
      }

      return jsonResponse(
        {
          ok: true,
          slot: row.slot,
          savedAt: row.saved_at,
          state,
        },
        200,
        cors
      );
    }

    const slotsResult = await env.DB.prepare(
      `SELECT slot, company_name, day, global_market_share, authorities_level,
              difficulty, game_mode, save_version, saved_at
       FROM cloud_saves
       WHERE user_id = ?`
    )
      .bind(user.id)
      .all<CloudSaveRow>();

    const slots = (slotsResult.results || []).map((row) => ({
      slot: row.slot,
      exists: true,
      version: typeof row.save_version === 'number' ? row.save_version : 1,
      companyName: row.company_name ?? undefined,
      day: typeof row.day === 'number' ? row.day : undefined,
      globalMarketShare:
        typeof row.global_market_share === 'number' ? row.global_market_share : undefined,
      authoritiesLevel:
        typeof row.authorities_level === 'number' ? row.authorities_level : undefined,
      difficulty: row.difficulty ?? undefined,
      gameMode: row.game_mode ?? 'standard',
      savedAt: row.saved_at,
      source: 'cloud' as const,
    }));

    const metaRow = await env.DB.prepare(
      'SELECT meta_json FROM cloud_meta WHERE user_id = ?'
    )
      .bind(user.id)
      .first<{ meta_json: string }>();

    let meta: unknown = null;
    if (metaRow?.meta_json) {
      try {
        meta = JSON.parse(metaRow.meta_json);
      } catch {
        meta = null;
      }
    }

    return jsonResponse({ ok: true, slots, meta }, 200, cors);
  } catch (err) {
    console.error('GET /api/saves error:', err);
    return jsonResponse({ ok: false, error: 'Datenbankfehler beim Laden.' }, 500, cors);
  }
}

export async function onRequestPut(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const cors = buildCorsHeaders(request);

  const user = await authenticateRequest(request, env);
  if (!user) {
    return jsonResponse({ ok: false, error: 'Nicht authentifiziert.' }, 401, cors);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ ok: false, error: 'Request-Body konnte nicht gelesen werden.' }, 400, cors);
  }

  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: 'Spielstand ist zu groß.' }, 413, cors);
  }

  let body: {
    slot?: unknown;
    state?: Record<string, unknown>;
    savedAt?: unknown;
    meta?: Record<string, unknown>;
  };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ ok: false, error: 'Ungültiges JSON.' }, 400, cors);
  }

  if (!body || typeof body !== 'object') {
    return jsonResponse({ ok: false, error: 'Ungültige Anfrage.' }, 400, cors);
  }

  const hasSlotPayload = body.slot !== undefined && body.state !== undefined;
  const hasMetaPayload = body.meta !== undefined && body.meta !== null && typeof body.meta === 'object';

  if (!hasSlotPayload && !hasMetaPayload) {
    return jsonResponse({ ok: false, error: 'Kein Spielstand oder Meta-Objekt übergeben.' }, 400, cors);
  }

  try {
    await ensureTables(env.DB);
    const nowIso = new Date().toISOString();
    let savedAt = nowIso;

    if (hasSlotPayload) {
      const slot = typeof body.slot === 'string' ? body.slot.trim() : '';
      if (!VALID_SLOTS.has(slot)) {
        return jsonResponse({ ok: false, error: 'Ungültiger Spielstand-Slot.' }, 400, cors);
      }

      const state = body.state;
      if (!state || typeof state !== 'object') {
        return jsonResponse({ ok: false, error: 'Ungültiges state-Objekt.' }, 400, cors);
      }

      savedAt =
        typeof body.savedAt === 'string' && body.savedAt.trim().length > 0
          ? body.savedAt.trim()
          : nowIso;

      const companyName =
        typeof state.companyName === 'string' ? state.companyName.slice(0, 128) : null;
      const day = typeof state.day === 'number' && Number.isFinite(state.day) ? Math.round(state.day) : null;
      const globalMarketShare =
        typeof state.globalMarketShare === 'number' && Number.isFinite(state.globalMarketShare)
          ? state.globalMarketShare
          : null;
      const authoritiesLevel =
        typeof state.authoritiesLevel === 'number' && Number.isFinite(state.authoritiesLevel)
          ? state.authoritiesLevel
          : null;
      const difficulty = typeof state.difficulty === 'string' ? state.difficulty.slice(0, 32) : null;
      const gameMode = typeof state.gameMode === 'string' ? state.gameMode.slice(0, 32) : 'standard';
      const saveVersion =
        typeof state.version === 'number' && Number.isFinite(state.version)
          ? Math.round(state.version)
          : 1;

      await env.DB.prepare(
        `INSERT INTO cloud_saves (
          user_id, slot, company_name, day, global_market_share, authorities_level,
          difficulty, game_mode, save_version, state_json, saved_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, slot) DO UPDATE SET
          company_name = excluded.company_name,
          day = excluded.day,
          global_market_share = excluded.global_market_share,
          authorities_level = excluded.authorities_level,
          difficulty = excluded.difficulty,
          game_mode = excluded.game_mode,
          save_version = excluded.save_version,
          state_json = excluded.state_json,
          saved_at = excluded.saved_at,
          updated_at = excluded.updated_at`
      )
        .bind(
          user.id,
          slot,
          companyName,
          day,
          globalMarketShare,
          authoritiesLevel,
          difficulty,
          gameMode,
          saveVersion,
          JSON.stringify(state),
          savedAt,
          nowIso
        )
        .run();
    }

    if (hasMetaPayload) {
      await env.DB.prepare(
        `INSERT INTO cloud_meta (user_id, meta_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          meta_json = excluded.meta_json,
          updated_at = excluded.updated_at`
      )
        .bind(user.id, JSON.stringify(body.meta), nowIso)
        .run();
    }

    return jsonResponse({ ok: true, savedAt }, 200, cors);
  } catch (err) {
    console.error('PUT /api/saves error:', err);
    return jsonResponse({ ok: false, error: 'Datenbankfehler beim Speichern.' }, 500, cors);
  }
}

export async function onRequestDelete(context: PagesFunctionContext): Promise<Response> {
  const { request, env } = context;
  const cors = buildCorsHeaders(request);

  const user = await authenticateRequest(request, env);
  if (!user) {
    return jsonResponse({ ok: false, error: 'Nicht authentifiziert.' }, 401, cors);
  }

  const url = new URL(request.url);
  const slot = url.searchParams.get('slot');
  if (!slot || !VALID_SLOTS.has(slot)) {
    return jsonResponse({ ok: false, error: 'Ungültiger Spielstand-Slot.' }, 400, cors);
  }

  try {
    await ensureTables(env.DB);
    await env.DB.prepare('DELETE FROM cloud_saves WHERE user_id = ? AND slot = ?')
      .bind(user.id, slot)
      .run();

    return jsonResponse({ ok: true, slot }, 200, cors);
  } catch (err) {
    console.error('DELETE /api/saves error:', err);
    return jsonResponse({ ok: false, error: 'Datenbankfehler beim Löschen.' }, 500, cors);
  }
}
