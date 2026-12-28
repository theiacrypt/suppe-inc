-- Suppe Inc. v4.2 Telemetrie-Schema (Cloudflare D1)
-- Pseudonyme Spielverlaufs-, Balancing- & Popup-Logs (ohne Klarnamen/E-Mail/Zahlungsdaten)

CREATE TABLE IF NOT EXISTS telemetry_runs (
  run_id TEXT PRIMARY KEY,
  app_version TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  agb_version TEXT,
  company_name TEXT,
  difficulty TEXT,
  phase TEXT,
  day INTEGER,
  global_market_share REAL,
  authorities_level REAL,
  net_profit_eur REAL,
  profit_margin_pct REAL,
  total_facilities INTEGER,
  popup_count INTEGER,
  flags_json TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_popups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  app_version TEXT NOT NULL,
  popup_seq INTEGER NOT NULL,
  day INTEGER NOT NULL,
  category TEXT NOT NULL,
  popup_id TEXT NOT NULL,
  title TEXT,
  chosen_option TEXT,
  dwell_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(run_id, popup_seq)
);

CREATE INDEX IF NOT EXISTS idx_telemetry_runs_version ON telemetry_runs(app_version, updated_at);
CREATE INDEX IF NOT EXISTS idx_telemetry_popups_run_cat ON telemetry_popups(run_id, category);
