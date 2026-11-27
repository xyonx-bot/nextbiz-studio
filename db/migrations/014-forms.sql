-- 014 — "Project details" forms (client onboarding phase 3). Idempotent + additive.
-- A template is a reusable list of questions. Sending one to a project COPIES the questions (project_forms.fields),
-- so editing a template later never changes a form a client already has. Uploaded files go to project_files.

CREATE TABLE IF NOT EXISTS form_templates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  intro       TEXT,
  fields      JSONB NOT NULL DEFAULT '[]',   -- [{ id, label, type, help, required, options }]
  archived    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_forms (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    UUID NOT NULL REFERENCES client_projects(id) ON DELETE CASCADE,
  template_id   UUID REFERENCES form_templates(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  intro         TEXT,
  fields        JSONB NOT NULL DEFAULT '[]',
  answers       JSONB NOT NULL DEFAULT '{}', -- { fieldId: string | string[] }; file fields hold project_files ids
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'submitted')),
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  saved_at      TIMESTAMPTZ,
  submitted_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_forms_idx ON project_forms (project_id, created_at DESC);

-- starter templates, only on an empty table
INSERT INTO form_templates (name, intro, fields)
SELECT * FROM (VALUES
  ('Website or online store',
   'A few details so we can start designing. Skip anything you don''t have yet — you can save and come back.',
   '[{"id":"business","label":"Business name as it should appear","type":"text","help":"","required":true,"options":[]},
     {"id":"about","label":"Tell us about your business in a few lines","type":"textarea","help":"What you sell, who buys it, what makes you different.","required":true,"options":[]},
     {"id":"logo","label":"Your logo","type":"file","help":"PNG, SVG or PDF. No logo yet? Leave it empty.","required":false,"options":[]},
     {"id":"colors","label":"Brand colours","type":"text","help":"e.g. deep green and cream, or hex codes.","required":false,"options":[]},
     {"id":"likes","label":"2–3 websites you like","type":"textarea","help":"Links, and what you like about each.","required":false,"options":[]},
     {"id":"pages","label":"Pages you need","type":"multi","help":"","required":false,"options":["Home","About","Products / Services","Gallery","Blog","Contact","FAQ","Booking"]},
     {"id":"domain","label":"Do you already have a domain?","type":"choice","help":"","required":true,"options":["Yes","No, please help me buy one","Not sure"]},
     {"id":"photos","label":"Product or shop photos","type":"file","help":"Up to 7 MB per file. For many photos, share a Google Drive link below.","required":false,"options":[]},
     {"id":"drive","label":"Link to a folder with photos or content","type":"link","help":"","required":false,"options":[]},
     {"id":"contact","label":"Phone, email and address to show on the site","type":"textarea","help":"","required":true,"options":[]}]'::jsonb),
  ('Instagram / WhatsApp automation',
   'What we need to set up your automation. Logins are never asked here — we''ll do that together on a call.',
   '[{"id":"handle","label":"Instagram handle","type":"text","help":"e.g. @mellowmoon","required":true,"options":[]},
     {"id":"wa","label":"WhatsApp Business number","type":"phone","help":"The number customers message.","required":false,"options":[]},
     {"id":"goal","label":"What should the automation do?","type":"multi","help":"","required":true,"options":["Reply to comments with a DM","Answer common questions","Share prices / catalogue","Collect leads","Book appointments","Order updates"]},
     {"id":"faq","label":"Your top questions and the answers","type":"textarea","help":"One question per line, with the answer after it.","required":false,"options":[]},
     {"id":"tone","label":"How should replies sound?","type":"choice","help":"","required":false,"options":["Friendly and casual","Polite and formal","Hinglish","Same as how I reply now"]},
     {"id":"hours","label":"Business hours","type":"text","help":"","required":false,"options":[]}]'::jsonb),
  ('Branding',
   'Help us understand your brand before we start sketching.',
   '[{"id":"name","label":"Brand name","type":"text","help":"","required":true,"options":[]},
     {"id":"tagline","label":"Tagline (if any)","type":"text","help":"","required":false,"options":[]},
     {"id":"words","label":"Three words that describe your brand","type":"text","help":"","required":true,"options":[]},
     {"id":"audience","label":"Who are your customers?","type":"textarea","help":"","required":false,"options":[]},
     {"id":"colors","label":"Colours you like / dislike","type":"textarea","help":"","required":false,"options":[]},
     {"id":"refs","label":"Brands or logos you like","type":"file","help":"Screenshots are fine.","required":false,"options":[]}]'::jsonb)
) AS t(name, intro, fields)
WHERE NOT EXISTS (SELECT 1 FROM form_templates);
