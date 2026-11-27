-- 012 — proposals (client onboarding phase 1). Idempotent + additive.
-- One row per VERSION. A project's current proposal is its highest version that isn't withdrawn.
-- Status: draft → sent → accepted; an older sent version becomes 'superseded' when a newer one is sent.
-- Amounts are whole minor units (paise / cents), like project_payments.

CREATE SEQUENCE IF NOT EXISTS proposal_number_seq START 1;

CREATE TABLE IF NOT EXISTS proposals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL REFERENCES client_projects(id) ON DELETE CASCADE,
  number          INT  NOT NULL,                 -- shared by every version of one proposal: NBS-P-0012
  version         INT  NOT NULL DEFAULT 1,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'superseded', 'withdrawn')),
  mode            TEXT NOT NULL DEFAULT 'quick' CHECK (mode IN ('quick', 'review')),
  title           TEXT NOT NULL,
  intro           TEXT,
  items           JSONB NOT NULL DEFAULT '[]',   -- [{ title, detail, amount|null }]
  excluded        TEXT,                          -- "Not included"
  timeline        TEXT,
  terms           TEXT,
  currency        TEXT NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR', 'USD')),
  total           BIGINT NOT NULL DEFAULT 0 CHECK (total >= 0),
  advance_pct     INT NOT NULL DEFAULT 50 CHECK (advance_pct BETWEEN 0 AND 100),
  advance_amount  BIGINT NOT NULL DEFAULT 0 CHECK (advance_amount >= 0),
  balance_note    TEXT,                          -- when the balance is due
  valid_until     DATE,
  payment_id      UUID REFERENCES project_payments(id) ON DELETE SET NULL,  -- the advance request
  sent_at         TIMESTAMPTZ,
  viewed_at       TIMESTAMPTZ,
  accepted_at     TIMESTAMPTZ,
  accepted_via    TEXT CHECK (accepted_via IN ('payment', 'click', 'studio')),
  accepted_name   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proposals_project_idx ON proposals (project_id, version DESC);
CREATE UNIQUE INDEX IF NOT EXISTS proposals_number_version_uq ON proposals (number, version);
CREATE INDEX IF NOT EXISTS proposals_payment_idx ON proposals (payment_id) WHERE payment_id IS NOT NULL;
