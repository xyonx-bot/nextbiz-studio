-- 013 — proposals: review mode (client accepts online / asks for changes) + revised agreements. Idempotent + additive.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS change_note TEXT;                 -- "what changed", shown on v2+
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS prior_paid BIGINT NOT NULL DEFAULT 0;  -- paid under earlier accepted versions
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS accepted_ip TEXT;                 -- hashed, for online acceptance
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS changes_requested_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS proposal_comments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id  UUID NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
  author       TEXT NOT NULL CHECK (author IN ('client', 'studio')),
  body         TEXT NOT NULL,
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proposal_comments_idx ON proposal_comments (proposal_id, created_at);
