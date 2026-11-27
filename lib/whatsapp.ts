/**
 * WhatsApp Cloud API — send-only, approved templates only (business-initiated messages must be templates).
 * Sent through the private "NextBiz Automation" Meta app's system-user token on the studio's WABA (+91 90887 27191),
 * never NextBiz One's tokens. Env (server only):
 *   WA_TOKEN            system-user token with whatsapp_business_messaging on the WABA
 *   WA_PHONE_NUMBER_ID  the sending number's id
 *   WA_API_VERSION      optional, default v21.0
 * Templates (Admin → Clients → Onboarding settings): one AUTHENTICATION template for login codes (copy-code button) and
 * four UTILITY templates with fixed wording — Meta files open-ended "Hi {{1}}, {{2}}" text under Marketing (pricier),
 * so the variables only ever carry a name, a project title or an amount (WA_TEMPLATES below has the exact text).
 * Each has a URL button https://nextbizstudio.com/portal/{{1}}. Every send lands in whatsapp_log; login codes are capped.
 */
import { getPool } from "./db";

import { WA_KINDS, WA_TEMPLATES, type WaKind } from "./whatsapp-templates";
export { WA_KINDS, WA_TEMPLATES, type WaKind };

export interface WhatsAppSettings {
  enabled: boolean;
  otpTemplate: string;
  templates: Record<WaKind, string>;
  language: string;
  otpPerClientPerDay: number;
  otpPerMonth: number;
  notifyPerMonth: number;
}
export const WA_DEFAULTS: WhatsAppSettings = {
  enabled: false, otpTemplate: "nbs_login_code", language: "en",
  templates: Object.fromEntries(WA_KINDS.map((k) => [k, WA_TEMPLATES[k].name])) as Record<WaKind, string>,
  otpPerClientPerDay: 3, otpPerMonth: 200, notifyPerMonth: 500,
};
const int = (v: unknown, d: number, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : d; };
const tpl = (v: unknown, d: string) => (typeof v === "string" && /^[a-z0-9_]{1,60}$/.test(v) ? v : d);
export function mergeWa(v: Partial<WhatsAppSettings> | null | undefined): WhatsAppSettings {
  const d = WA_DEFAULTS;
  return {
    enabled: v?.enabled === true,
    otpTemplate: tpl(v?.otpTemplate, d.otpTemplate),
    templates: Object.fromEntries(WA_KINDS.map((k) => [k, tpl(v?.templates?.[k], d.templates[k])])) as Record<WaKind, string>,
    language: typeof v?.language === "string" && /^[a-z]{2}(_[A-Z]{2})?$/.test(v.language) ? v.language : d.language,
    otpPerClientPerDay: int(v?.otpPerClientPerDay, d.otpPerClientPerDay, 20), otpPerMonth: int(v?.otpPerMonth, d.otpPerMonth, 100000),
    notifyPerMonth: int(v?.notifyPerMonth, d.notifyPerMonth, 100000),
  };
}
export async function getWaSettings(): Promise<WhatsAppSettings> {
  try {
    const { rows } = await getPool().query<{ value: Partial<WhatsAppSettings> }>(`SELECT value FROM app_settings WHERE key = 'whatsapp'`);
    return mergeWa(rows[0]?.value);
  } catch { return WA_DEFAULTS; }
}
export async function saveWaSettings(v: WhatsAppSettings) {
  await getPool().query(`INSERT INTO app_settings (key, value, updated_at) VALUES ('whatsapp', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(mergeWa(v))]);
}

/** Keys present on this server (the switch in settings must be on too). */
export const waConfigured = () => Boolean(process.env.WA_TOKEN && process.env.WA_PHONE_NUMBER_ID);
export async function waOn(): Promise<boolean> { return waConfigured() && (await getWaSettings()).enabled; }

type Result = { ok: true; id: string } | { ok: false; skipped?: boolean; error: string };

async function log(r: Result, to: string, kind: "otp" | "notify", template: string, clientId: string | null) {
  const status = r.ok ? "sent" : "skipped" in r && r.skipped ? "skipped" : "failed";
  await getPool().query(`INSERT INTO whatsapp_log (client_id, to_phone, kind, template, status, provider_id, error) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [clientId, to, kind, template, status, r.ok ? r.id : null, r.ok ? null : r.error.slice(0, 500)]).catch(() => {});
}

async function post(to: string, template: string, language: string, components: unknown[]): Promise<Result> {
  try {
    const v = process.env.WA_API_VERSION || "v21.0";
    const r = await fetch(`https://graph.facebook.com/${v}/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WA_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: template, language: { code: language }, components } }),
      signal: AbortSignal.timeout(15000),
    });
    const d = (await r.json().catch(() => null)) as { messages?: { id: string }[]; error?: { message?: string } } | null;
    return r.ok && d?.messages?.[0]?.id ? { ok: true, id: d.messages[0].id } : { ok: false, error: d?.error?.message ?? `WhatsApp error ${r.status}` };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

async function count(sql: string, args: unknown[]) {
  const { rows } = await getPool().query<{ n: number }>(sql, args);
  return rows[0]?.n ?? 0;
}

/** Login code on WhatsApp, inside the caps. "limit" = a cap was hit (the caller tells the client to use email / ask the studio). */
export async function sendWaLoginCode(clientId: string, to: string, code: string): Promise<Result | { ok: false; limit: true; error: string }> {
  const s = await getWaSettings();
  if (!waConfigured() || !s.enabled) { const r = { ok: false as const, skipped: true, error: "WhatsApp isn't set up" }; await log(r, to, "otp", s.otpTemplate, clientId); return r; }
  const today = await count(`SELECT count(*)::int AS n FROM whatsapp_log WHERE client_id = $1 AND kind = 'otp' AND status = 'sent' AND created_at > now() - interval '1 day'`, [clientId]);
  const month = await count(`SELECT count(*)::int AS n FROM whatsapp_log WHERE kind = 'otp' AND status = 'sent' AND created_at > date_trunc('month', now())`, []);
  if (today >= s.otpPerClientPerDay || month >= s.otpPerMonth) {
    await log({ ok: false, skipped: true, error: today >= s.otpPerClientPerDay ? "daily limit for this client" : "monthly limit" }, to, "otp", s.otpTemplate, clientId);
    return { ok: false, limit: true, error: "limit" };
  }
  const r = await post(to, s.otpTemplate, s.language, [
    { type: "body", parameters: [{ type: "text", text: code }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
  ]);
  await log(r, to, "otp", s.otpTemplate, clientId);
  return r;
}

/** Template variables: one line, no newlines/tabs (Meta rejects them), short. */
const param = (t: string, max = 120) => ({ type: "text", text: String(t).replace(/\s+/g, " ").trim().slice(0, max) || "-" });

/** A fixed-wording update with a button into the portal. `path` is appended to https://<site>/portal/ (e.g. "l/<token>?next=..."). */
export async function sendWaNotify(clientId: string, to: string, kind: WaKind, firstName: string, params: string[], path: string): Promise<Result> {
  const s = await getWaSettings();
  const name = s.templates[kind];
  if (!waConfigured() || !s.enabled) { const r = { ok: false as const, skipped: true, error: "WhatsApp isn't set up" }; await log(r, to, "notify", name, clientId); return r; }
  const month = await count(`SELECT count(*)::int AS n FROM whatsapp_log WHERE kind = 'notify' AND status = 'sent' AND created_at > date_trunc('month', now())`, []);
  if (month >= s.notifyPerMonth) { const r = { ok: false as const, skipped: true, error: "monthly limit" }; await log(r, to, "notify", name, clientId); return r; }
  const r = await post(to, name, s.language, [
    { type: "body", parameters: [param(firstName, 60), ...params.map((x) => param(x))] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: path.replace(/^\/?portal\//, "").replace(/^\//, "") }] },
  ]);
  await log(r, to, "notify", name, clientId);
  return r;
}

/** This month's usage, for the settings page. */
export async function waUsage(): Promise<{ otp: number; notify: number; failed: number }> {
  try {
    const { rows } = await getPool().query(`SELECT
        count(*) FILTER (WHERE kind = 'otp' AND status = 'sent')::int AS otp,
        count(*) FILTER (WHERE kind = 'notify' AND status = 'sent')::int AS notify,
        count(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM whatsapp_log WHERE created_at > date_trunc('month', now())`);
    return rows[0];
  } catch { return { otp: 0, notify: 0, failed: 0 }; }
}
