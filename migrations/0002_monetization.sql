-- CalHub Monetization & Read-only Sharing Schema (v2.1)
-- 780 JPY one-time purchase per shared calendar space

ALTER TABLE spaces ADD COLUMN is_pro INTEGER NOT NULL DEFAULT 0;
ALTER TABLE spaces ADD COLUMN pro_activated_at INTEGER;
ALTER TABLE spaces ADD COLUMN stripe_session_id TEXT;
ALTER TABLE spaces ADD COLUMN buyer_email_hash TEXT;
ALTER TABLE spaces ADD COLUMN view_only_token TEXT;

CREATE INDEX IF NOT EXISTS idx_spaces_view_only_token ON spaces(view_only_token);
