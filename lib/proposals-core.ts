/**
 * Proposals — pure model (no DB, no node imports) so the admin editor, its live preview,
 * the portal and the PDF all read the same rules. DB side: lib/proposals.ts.
 *
 * Amounts are whole minor units (paise / cents) like project_payments.
 * A proposal shows as "Proposal" while open and "Project Agreement" once accepted.
 */

export type ProposalCurrency = "INR" | "USD";
export type ProposalStatus = "draft" | "sent" | "accepted" | "superseded" | "withdrawn";
export type ProposalMode = "quick" | "review";

export interface ProposalItem { title: string; detail: string; amount: number | null }

export interface ProposalFields {
  mode: ProposalMode;           // quick: paying the advance accepts · review: the client accepts online first
  change_note: string;          // v2+: what changed, shown to the client
  prior_paid: number;           // revised agreement: already paid under the earlier version (set by the system)
  title: string;
  intro: string;
  items: ProposalItem[];
  excluded: string;
  timeline: string;
  terms: string;
  currency: ProposalCurrency;
  total: number;
  advance_pct: number;
  advance_amount: number;
  balance_note: string;
  valid_until: string | null;   // YYYY-MM-DD
}

export interface Proposal extends ProposalFields {
  id: string; project_id: string; number: number; version: number; status: ProposalStatus; mode: ProposalMode;
  payment_id: string | null; sent_at: string | null; viewed_at: string | null;
  accepted_at: string | null; accepted_via: "payment" | "click" | "studio" | null; accepted_name: string | null;
  changes_requested_at: string | null;
  created_at: string; updated_at: string;
}

/** What the document needs besides the proposal itself. */
export interface ProposalParty { clientName: string; business: string | null; projectTitle: string }

/* ── settings (Admin → Payments → Proposal defaults) ── */
export interface ProposalSettings {
  defaultMode: ProposalMode;
  autoFormTemplateId: string | null;   // sent once the advance is paid (or on acceptance when there's no advance)
  advancePct: number;
  validityDays: number;
  balanceNote: string;
  excluded: string;
  terms: string;
  welcome: { enabled: boolean; subject: string; heading: string; body: string };
}

export const DEFAULT_TERMS = [
  "Scope. The work covers the items listed in this proposal. Anything else is quoted separately before we start it.",
  "Payments. Work starts once the advance is received. The balance is due as stated above.",
  "Changes. Up to 2 rounds of changes on each design are included. Bigger changes in direction are quoted separately.",
  "Your part. You share content, photos, logins and approvals on time. Delays on your side move the timeline by the same amount.",
  "Third-party costs. Domain, hosting, paid apps or plugins, ad spend and WhatsApp/API message charges are not included unless listed, and are billed at cost.",
  "Ownership. Once paid in full, the designs and work made for this project are yours. We may show the work in our portfolio unless you ask us not to.",
  "Cancellation. You can pause or cancel at any time. Work already done is billed fairly and the rest of any payment is refunded, as per our Refund & Cancellation policy at nextbizstudio.com/legal/refund.",
].join("\n");

export const PROPOSAL_DEFAULTS: ProposalSettings = {
  defaultMode: "quick",
  autoFormTemplateId: null,
  advancePct: 50,
  validityDays: 14,
  balanceNote: "The balance is due before the project goes live.",
  excluded: "Domain and hosting fees\nPaid apps, plugins or themes\nAd spend\nContent writing and photography (unless listed above)",
  terms: DEFAULT_TERMS,
  welcome: {
    enabled: true,
    subject: "Welcome to NextBiz Studio, {first_name}",
    heading: "Thank you for choosing us",
    body: "Hi {first_name},\n\nThank you for choosing NextBiz Studio for {project}. We're glad to have you with us.\n\nWhat happens next: we're preparing your proposal with the features, timeline and price we discussed. It will reach you shortly, by email and in your client portal.\n\nYour client portal is where you can follow the project, message us and find every file we share. If you have any questions in the meantime, just reply to this email.",
  },
};

export function mergeProposalSettings(v: Partial<ProposalSettings> | null | undefined): ProposalSettings {
  const d = PROPOSAL_DEFAULTS;
  const w: Partial<ProposalSettings["welcome"]> = v?.welcome ?? {};
  return {
    defaultMode: v?.defaultMode === "review" ? "review" : "quick",
    autoFormTemplateId: typeof v?.autoFormTemplateId === "string" && /^[0-9a-f-]{36}$/i.test(v.autoFormTemplateId) ? v.autoFormTemplateId : null,
    advancePct: clampPct(v?.advancePct ?? d.advancePct),
    validityDays: Number.isInteger(v?.validityDays) && v!.validityDays! >= 0 && v!.validityDays! <= 365 ? v!.validityDays! : d.validityDays,
    balanceNote: typeof v?.balanceNote === "string" ? v.balanceNote : d.balanceNote,
    excluded: typeof v?.excluded === "string" ? v.excluded : d.excluded,
    terms: typeof v?.terms === "string" && v.terms.trim() ? v.terms : d.terms,
    welcome: {
      enabled: typeof w.enabled === "boolean" ? w.enabled : d.welcome.enabled,
      subject: w.subject?.trim() ? w.subject : d.welcome.subject,
      heading: typeof w.heading === "string" ? w.heading : d.welcome.heading,
      body: w.body?.trim() ? w.body : d.welcome.body,
    },
  };
}

/* ── money ── */
export const clampPct = (n: unknown) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : PROPOSAL_DEFAULTS.advancePct;
};
/** "15,000" / "₹15,000.50" → minor units; "" → null. Rejects negatives and silly sizes. */
export function parseMajor(v: string): number | null {
  const s = String(v ?? "").replace(/[,\s₹$]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n < 1e8 ? Math.round(n * 100) : null;
}
export const toMajorString = (minor: number | null | undefined) => (minor == null ? "" : String(Number(minor) / 100));
export function fmtMoney(minor: number, cur: ProposalCurrency | string = "INR") {
  const v = Number(minor) / 100;
  const opts = { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 };
  return cur === "USD" ? `$${v.toLocaleString("en-US", opts)}` : `₹${v.toLocaleString("en-IN", opts)}`;
}
/** Sum of priced lines (null when no line has a price). */
export function itemsTotal(items: ProposalItem[]): number | null {
  const priced = items.filter((i) => i.amount != null);
  return priced.length ? priced.reduce((a, i) => a + Number(i.amount), 0) : null;
}
/** Advance for a total and %, rounded to a whole rupee/dollar. */
export const advanceFor = (total: number, pct: number) => Math.round((Number(total) * clampPct(pct)) / 100 / 100) * 100;

/* ── labels ── */
export const proposalNo = (n: number) => `NBS-P-${String(n).padStart(4, "0")}`;
export const docKind = (status: ProposalStatus) => (status === "accepted" ? "Project Agreement" : "Proposal");
export const STATUS_LABEL: Record<ProposalStatus, string> = {
  draft: "Draft", sent: "Sent · waiting for the client", accepted: "Accepted", superseded: "Replaced by a newer version", withdrawn: "Withdrawn",
};
export function fmtDate(d: string | Date | null | undefined) {
  if (!d) return "";
  const v = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00+05:30`) : new Date(d);
  return isNaN(v.getTime()) ? "" : v.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}
/** Non-empty trimmed lines of a textarea. */
export const lines = (s: string | null | undefined) => String(s ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** The line at the end of the document: how this proposal is (or was) accepted. */
/** What's still to pay after the advance (and anything paid under an earlier version). */
export const balanceOf = (f: Pick<ProposalFields, "total" | "advance_amount" | "prior_paid">) => Math.max(0, Number(f.total) - Number(f.prior_paid || 0) - Number(f.advance_amount));

export function acceptText(p: Pick<Proposal, "status" | "mode" | "advance_amount" | "currency" | "accepted_at" | "accepted_via" | "accepted_name"> & { prior_paid?: number }): string {
  if (p.status === "accepted") {
    const by = p.accepted_via === "payment" ? "by paying the advance" : p.accepted_via === "click" ? `online${p.accepted_name ? ` by ${p.accepted_name}` : ""}` : "by the client's confirmation";
    return `Accepted on ${fmtDate(p.accepted_at)} ${by}.`;
  }
  const adv = Number(p.advance_amount) > 0 ? fmtMoney(Number(p.advance_amount), p.currency) : null;
  if (Number(p.prior_paid) > 0) return `Accept online from your client portal to confirm this revised agreement${adv ? `. We'll then ask for ${adv} to continue` : ""}.`;
  if (p.mode === "review") return `Accept online from your client portal${adv ? `. Once accepted, we'll ask for the advance of ${adv} to start` : ""}.`;
  return adv ? `Paying the advance of ${adv} confirms you accept this proposal and its terms.` : "Reply to confirm and we'll get started.";
}

/* ── input cleaning + checks ── */
export function cleanItems(raw: unknown): ProposalItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const amount = o.amount == null || o.amount === "" ? null : Number(o.amount);
    return {
      title: String(o.title ?? "").trim().slice(0, 160),
      detail: String(o.detail ?? "").trim().slice(0, 600),
      amount: amount != null && Number.isFinite(amount) && amount >= 0 && amount < 1e10 ? Math.round(amount) : null,
    };
  }).filter((i) => i.title);
}

/** Why this proposal can't be sent yet (null = ready). */
export function sendProblem(f: ProposalFields): string | null {
  if (!f.title.trim()) return "Give the proposal a title.";
  if (f.items.length === 0) return "Add at least one feature or deliverable.";
  if (!(f.total > 0)) return "Set the total price.";
  if (f.advance_amount > f.total - (f.prior_paid || 0)) return f.prior_paid ? "The amount due now can't be more than the total minus what's already paid." : "The advance can't be more than the total.";
  if (!f.prior_paid && f.advance_pct > 0 && f.advance_amount <= 0) return "Set the advance amount (or make the advance 0%).";
  return null;
}

/* ── prefill from the website planner (lead.plan → project.plan) ── */
export interface PlanFeatureLike { label: string; hint?: string; price?: number }
export function itemsFromPlan(features: PlanFeatureLike[], showPrices: boolean): ProposalItem[] {
  return features.map((f) => ({ title: f.label, detail: f.hint ?? "", amount: showPrices && f.price ? Math.round(f.price * 100) : null }));
}
