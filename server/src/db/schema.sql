PRAGMA foreign_keys = ON;

-- Insurance product catalogue (at least four distinct products are seeded).
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT,
  description TEXT,
  coverage_type TEXT NOT NULL DEFAULT 'own_damage'
    CHECK (coverage_type IN ('own_damage','third_party')),
  zero_dep_available INTEGER NOT NULL DEFAULT 0,
  default_zero_dep INTEGER NOT NULL DEFAULT 0,
  default_ncb_percent REAL NOT NULL DEFAULT 0,
  default_base_od_premium_inr INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Customer accounts. One account can own many vehicles.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  address TEXT,
  password_hash TEXT NOT NULL,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registration_number TEXT NOT NULL,
  registration_normalized TEXT NOT NULL UNIQUE,
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  variant TEXT,
  year INTEGER,
  first_registration_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user ON vehicles(user_id);

-- Exactly one policy per vehicle.
CREATE TABLE IF NOT EXISTS policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  policy_number TEXT NOT NULL UNIQUE,
  vehicle_id INTEGER NOT NULL UNIQUE REFERENCES vehicles(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  idv_inr INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  zero_dep_addon INTEGER NOT NULL DEFAULT 0,
  ncb_percent REAL NOT NULL DEFAULT 0,
  base_od_premium_inr INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_policies_vehicle ON policies(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_policies_plan ON policies(plan_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS garages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  garage_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT,
  city TEXT NOT NULL,
  state TEXT,
  pincode TEXT,
  network INTEGER NOT NULL DEFAULT 0,
  latitude REAL,
  longitude REAL,
  phone TEXT,
  rating REAL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_garages_city ON garages(city);
CREATE INDEX IF NOT EXISTS idx_garages_pincode ON garages(pincode);
CREATE INDEX IF NOT EXISTS idx_garages_network ON garages(network);

CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id TEXT NOT NULL UNIQUE,
  policy_id INTEGER NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('accident','theft','flood','fire','glass')),
  incident_date TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  description TEXT NOT NULL,
  garage_id INTEGER REFERENCES garages(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  flags_json TEXT NOT NULL DEFAULT '[]',
  missing_documents_json TEXT NOT NULL DEFAULT '[]',
  provided_documents_json TEXT NOT NULL DEFAULT '[]',
  gross_estimate_inr INTEGER NOT NULL DEFAULT 0,
  estimated_payable_inr INTEGER NOT NULL DEFAULT 0,
  depreciated_total_inr INTEGER NOT NULL DEFAULT 0,
  deductible_inr INTEGER NOT NULL DEFAULT 1000,
  car_age_months INTEGER NOT NULL DEFAULT 0,
  zero_dep_applied INTEGER NOT NULL DEFAULT 0,
  zero_dep_approved_before INTEGER NOT NULL DEFAULT 0,
  ncb_stake_inr INTEGER NOT NULL DEFAULT 0,
  exclusion_text TEXT,
  assessment_rule TEXT,
  assessment_reason TEXT,
  assessment_json TEXT NOT NULL DEFAULT '{}',
  reminders_sent INTEGER NOT NULL DEFAULT 0,
  last_reminder_at TEXT,
  sla_breached_at TEXT,
  customer_decision TEXT,
  customer_decided_at TEXT,
  status_updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_claims_policy ON claims(policy_id);
CREATE INDEX IF NOT EXISTS idx_claims_user ON claims(user_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_created ON claims(created_at);
CREATE INDEX IF NOT EXISTS idx_claims_incident ON claims(incident_date);

CREATE TABLE IF NOT EXISTS claim_estimate_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  part_type TEXT NOT NULL CHECK (part_type IN ('plastic','rubber','fibreglass','glass','paint','labour','metal')),
  description TEXT NOT NULL,
  amount_inr INTEGER NOT NULL CHECK (amount_inr >= 0),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_estimate_lines_claim ON claim_estimate_lines(claim_id);

CREATE TABLE IF NOT EXISTS claim_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  original_name TEXT NOT NULL,
  stored_name TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  uploaded_by_type TEXT NOT NULL DEFAULT 'customer',
  uploaded_by_name TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  verified_by TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_claim ON claim_documents(claim_id);

CREATE TABLE IF NOT EXISTS claim_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_name TEXT,
  from_status TEXT,
  to_status TEXT,
  message TEXT NOT NULL,
  customer_visible INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_claim ON claim_events(claim_id, created_at);

CREATE TABLE IF NOT EXISTS ops_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ops',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id INTEGER REFERENCES claims(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  audience TEXT NOT NULL,
  template TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'QUEUED',
  dedupe_key TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_claim ON notifications(claim_id);
CREATE INDEX IF NOT EXISTS idx_notifications_audience ON notifications(audience, status);

CREATE TABLE IF NOT EXISTS counters (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

-- Phase 3 review copilot. A run is an advisory draft, never a claim decision.
CREATE TABLE IF NOT EXISTS agent_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL UNIQUE,
  claim_id INTEGER NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  claim_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  model TEXT NOT NULL,
  recommendation TEXT,
  recommended_status TEXT,
  confidence TEXT,
  summary TEXT,
  reasons_json TEXT NOT NULL DEFAULT '[]',
  customer_message TEXT,
  next_action TEXT,
  escalate INTEGER NOT NULL DEFAULT 1,
  escalation_reason TEXT,
  guardrail_note TEXT,
  tool_calls_json TEXT NOT NULL DEFAULT '[]',
  transcript_json TEXT NOT NULL DEFAULT '[]',
  error_text TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_by TEXT,
  decided_at TEXT,
  final_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_claim ON agent_runs(claim_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_status ON agent_runs(status);
