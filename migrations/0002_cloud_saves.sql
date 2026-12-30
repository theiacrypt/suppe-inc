-- Suppe Inc. Cloud-Saves & Persistent Meta (Cloudflare D1)
-- Verknüpft mit Suppenstudios ID (user_id)

CREATE TABLE IF NOT EXISTS cloud_saves (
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
);

CREATE TABLE IF NOT EXISTS cloud_meta (
  user_id TEXT PRIMARY KEY,
  meta_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_saves_user_updated ON cloud_saves(user_id, updated_at);
