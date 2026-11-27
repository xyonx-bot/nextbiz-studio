-- 015 — phone-only clients + WhatsApp (client onboarding phase 4). Idempotent + additive.
-- A client needs an email OR a WhatsApp number. phone_e164 = digits with country code, no "+" (919876543210).
-- channel = where updates go: email, whatsapp or both (WhatsApp only for the key moments; it costs per message).
ALTER TABLE clients ALTER COLUMN email DROP NOT NULL;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone_e164 TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'email';
ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_channel_check;
ALTER TABLE clients ADD CONSTRAINT clients_channel_check CHECK (channel IN ('email', 'whatsapp', 'both'));
ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_contact_check;
ALTER TABLE clients ADD CONSTRAINT clients_contact_check CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS clients_phone_uq ON clients (phone_e164) WHERE phone_e164 IS NOT NULL;

-- backfill: clean Indian mobiles typed into the old free-text phone field (skips anything ambiguous or duplicated)
WITH n AS (
  SELECT id, CASE
    WHEN length(d) = 10 AND d ~ '^[6-9]' THEN '91' || d
    WHEN length(d) = 12 AND d ~ '^91[6-9]' THEN d
    WHEN length(d) = 11 AND d ~ '^0[6-9]' THEN '91' || substr(d, 2) END AS e
  FROM (SELECT id, regexp_replace(COALESCE(phone, ''), '\D', '', 'g') AS d FROM clients WHERE phone_e164 IS NULL) x
), u AS (SELECT e FROM n WHERE e IS NOT NULL GROUP BY e HAVING count(*) = 1)
UPDATE clients c SET phone_e164 = n.e FROM n JOIN u ON u.e = n.e
 WHERE c.id = n.id AND NOT EXISTS (SELECT 1 FROM clients o WHERE o.phone_e164 = n.e);

-- every WhatsApp send (login codes are capped per client/day and per month — they cost money)
CREATE TABLE IF NOT EXISTS whatsapp_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id    UUID REFERENCES clients(id) ON DELETE SET NULL,
  to_phone     TEXT NOT NULL,
  kind         TEXT NOT NULL,            -- otp | notify
  template     TEXT NOT NULL,
  status       TEXT NOT NULL,            -- sent | failed | skipped
  provider_id  TEXT,
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_log_client_idx ON whatsapp_log (client_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_log_created_idx ON whatsapp_log (kind, created_at DESC);
