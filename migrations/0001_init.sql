-- Drumkit Clone — the site's own D1 tables (owner-accounts.md).
-- Applied with: npx wrangler d1 migrations apply DB --env preview --remote
--           and: npx wrangler d1 migrations apply DB --env production --remote

-- The contact form's messages (POST /api/_site/contact). `visitor` is a salted
-- SHA-256 digest of the caller IP used only for the per-visitor rate limit —
-- no raw address is retained. `payload` is the JSON object the form sent
-- (name, email, message, page).
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  visitor TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_contact_visitor_time
  ON shipsite_contact_messages (visitor, created_at);

-- The measurement kit's aggregate events (POST /api/_site/events). `props`
-- carries the kit's props JSON (retry, probe and funnel tags included).
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  sid TEXT,
  created_at TEXT
);
