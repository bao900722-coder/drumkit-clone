-- One-time "Studio export" unlock (Waffo) and the session store for sign-in.
-- Orders are the site's own record of what was offered, before the provider
-- confirms anything; entitlements are granted only from a provider order this
-- project's checkout created, verified server-side with the merchant key.
CREATE TABLE IF NOT EXISTS pay_orders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT 'onetime',
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL DEFAULT 'waffo',
  provider_order_id TEXT,
  buyer_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pay_orders_buyer ON pay_orders (project_id, buyer_hash, created_at);
CREATE TABLE IF NOT EXISTS pay_entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  buyer_hash TEXT NOT NULL,
  tier TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'waffo',
  provider_order_id TEXT NOT NULL,
  amount_usd REAL,
  granted_at TEXT NOT NULL,
  UNIQUE (project_id, provider, provider_order_id)
);
CREATE INDEX IF NOT EXISTS pay_entitlements_buyer ON pay_entitlements (project_id, buyer_hash);
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  user_name TEXT,
  user_picture TEXT,
  provider TEXT NOT NULL DEFAULT 'google',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
