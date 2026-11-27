/**
 * Proposals — DB side (db/migrations/012-proposals.sql). Rules + types: lib/proposals-core.ts.
 * One row per version. Only a draft can be edited; a sent one is revised into a new draft version.
 */
import { getPool } from "./db";
import {
  PROPOSAL_DEFAULTS, advanceFor, cleanItems, mergeProposalSettings,
  type Proposal, type ProposalFields, type ProposalItem, type ProposalSettings,
} from "./proposals-core";
import { buildPlan, type Answers } from "./planner-core";
import { getPricing } from "./planner";
import type { Project } from "./portal";

const COLS = `id, project_id, number, version, status, mode, title, COALESCE(intro, '') AS intro, items, COALESCE(excluded, '') AS excluded,
  COALESCE(timeline, '') AS timeline, COALESCE(terms, '') AS terms, currency, total::float8 AS total, advance_pct, advance_amount::float8 AS advance_amount,
  COALESCE(balance_note, '') AS balance_note, to_char(valid_until, 'YYYY-MM-DD') AS valid_until, payment_id, sent_at, viewed_at,
  accepted_at, accepted_via, accepted_name, COALESCE(change_note, '') AS change_note, prior_paid::float8 AS prior_paid, changes_requested_at,
  created_at, updated_at`;
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/* ── settings (app_settings 'proposals') ── */
export async function getProposalSettings(): Promise<ProposalSettings> {
  try {
    const { rows } = await getPool().query<{ value: Partial<ProposalSettings> }>(`SELECT value FROM app_settings WHERE key = 'proposals'`);
    return mergeProposalSettings(rows[0]?.value);
  } catch { return PROPOSAL_DEFAULTS; }
}
export async function saveProposalSettings(next: ProposalSettings) {
  await getPool().query(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('proposals', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(mergeProposalSettings(next))]);
}

/* ── queries ── */
export async function getProposal(id: string): Promise<Proposal | null> {
  if (!isId(id)) return null;
  const { rows } = await getPool().query(`SELECT ${COLS} FROM proposals WHERE id = $1`, [id]);
  return rows[0] ?? null;
}
/** Every version of a project's proposals, newest first. */
export async function listProposals(projectId: string): Promise<Proposal[]> {
  const { rows } = await getPool().query(`SELECT ${COLS} FROM proposals WHERE project_id = $1 ORDER BY number DESC, version DESC`, [projectId]);
  return rows;
}
/** The version that matters now: the newest one that isn't withdrawn (a draft counts — admin sees it). */
export async function currentProposal(projectId: string): Promise<Proposal | null> {
  const { rows } = await getPool().query(
    `SELECT ${COLS} FROM proposals WHERE project_id = $1 AND status <> 'withdrawn' ORDER BY number DESC, version DESC LIMIT 1`, [projectId]);
  return rows[0] ?? null;
}
/** What the client sees: the newest sent or accepted version. */
export async function clientProposal(projectId: string): Promise<Proposal | null> {
  const { rows } = await getPool().query(
    `SELECT ${COLS} FROM proposals WHERE project_id = $1 AND status IN ('sent', 'accepted') ORDER BY number DESC, version DESC LIMIT 1`, [projectId]);
  return rows[0] ?? null;
}

/* ── prefill ── */
/** A fresh draft's fields: settings defaults, plus the planner plan when the project came from /plan. */
export async function draftDefaults(project: Project, s: ProposalSettings): Promise<ProposalFields> {
  const valid = new Date(Date.now() + s.validityDays * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const base: ProposalFields = {
    mode: s.defaultMode, change_note: "", prior_paid: 0,
    title: project.title, intro: "", items: [], excluded: s.excluded, timeline: "", terms: s.terms,
    currency: project.value_currency === "USD" ? "USD" : "INR", total: project.value_amount != null ? Number(project.value_amount) : 0,
    advance_pct: s.advancePct, advance_amount: 0, balance_note: s.balanceNote, valid_until: s.validityDays ? valid : null,
  };
  const plan = project.plan as { answers?: Answers; recommended?: string } | null;
  if (plan?.answers) {
    try {
      const pricing = await getPricing();
      const built = buildPlan(pricing, plan.answers);
      const opt = built.options.find((o) => o.tier === (plan.recommended ?? built.recommended)) ?? built.options[1];
      const items: ProposalItem[] = [
        ...opt.features.map((f) => ({ title: f.label, detail: f.hint ?? "", amount: null })),
        ...opt.extras.map((f) => ({ title: f.label, detail: f.hint ?? "", amount: pricing.showPrices && f.price ? Math.round(f.price * 100) : null })),
      ];
      base.items = items;
      base.intro = `${built.type.label}, ${opt.name} plan${plan.answers.industry ? ` for your ${plan.answers.industry} business` : ""}.`;
      base.timeline = `About ${opt.weeks} week${opt.weeks === 1 ? "" : "s"} from the day we receive the advance and your content.`;
      if (!base.total && opt.price) base.total = Math.round(opt.price * 100);
    } catch { /* planner changed shape — start blank */ }
  }
  base.advance_amount = advanceFor(base.total, base.advance_pct);
  return base;
}

/* ── writes ── */
export async function createDraft(projectId: string, f: ProposalFields): Promise<Proposal> {
  const { rows } = await getPool().query(
    `INSERT INTO proposals (project_id, number, version, title, intro, items, excluded, timeline, terms, currency, total, advance_pct, advance_amount, balance_note, valid_until, mode)
     VALUES ($1, nextval('proposal_number_seq'), 1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [projectId, f.title, f.intro, JSON.stringify(cleanItems(f.items)), f.excluded, f.timeline, f.terms, f.currency, f.total, f.advance_pct, f.advance_amount, f.balance_note, f.valid_until, f.mode]);
  return (await getProposal(rows[0].id))!;
}

/** Save a draft's fields. Returns false when it isn't a draft any more (sent meanwhile). */
export async function saveDraft(id: string, f: ProposalFields): Promise<boolean> {
  const r = await getPool().query(
    `UPDATE proposals SET title = $2, intro = $3, items = $4, excluded = $5, timeline = $6, terms = $7, currency = $8, total = $9,
       advance_pct = $10, advance_amount = $11, balance_note = $12, valid_until = $13,
       mode = CASE WHEN prior_paid > 0 THEN 'review' ELSE $14 END, change_note = $15, updated_at = now()
     WHERE id = $1 AND status = 'draft'`,
    [id, f.title, f.intro, JSON.stringify(cleanItems(f.items)), f.excluded, f.timeline, f.terms, f.currency, f.total, f.advance_pct, f.advance_amount, f.balance_note, f.valid_until, f.mode, f.change_note]);
  return (r.rowCount ?? 0) > 0;
}

/**
 * A sent or accepted proposal → a new draft version with the same content (reuses an open draft).
 * Revising an ACCEPTED one makes a "revised agreement": review mode, what's already paid carried over, nothing due by default.
 */
export async function reviseProposal(id: string): Promise<Proposal | null> {
  const p = await getProposal(id);
  if (!p || (p.status !== "sent" && p.status !== "accepted")) return null;
  const { rows: open } = await getPool().query(`SELECT id FROM proposals WHERE number = $1 AND status = 'draft'`, [p.number]);
  if (open[0]) return getProposal(open[0].id);
  const accepted = p.status === "accepted";
  const { rows } = await getPool().query(
    `INSERT INTO proposals (project_id, number, version, mode, title, intro, items, excluded, timeline, terms, currency, total, advance_pct, advance_amount,
                            balance_note, valid_until, prior_paid)
     SELECT project_id, number, (SELECT MAX(version) + 1 FROM proposals WHERE number = $2),
            CASE WHEN $3 THEN 'review' ELSE mode END, title, intro, items, excluded, timeline, terms, currency, total,
            CASE WHEN $3 THEN 0 ELSE advance_pct END, CASE WHEN $3 THEN 0 ELSE advance_amount END, balance_note, valid_until,
            CASE WHEN $3 THEN (SELECT COALESCE(SUM(pp.amount), 0) FROM project_payments pp
                                WHERE pp.status = 'paid' AND pp.id IN (SELECT payment_id FROM proposals WHERE number = $2 AND payment_id IS NOT NULL))
                 ELSE prior_paid END
       FROM proposals WHERE id = $1 RETURNING id`, [id, p.number, accepted]);
  return getProposal(rows[0].id);
}

export async function deleteDraft(id: string, projectId: string) {
  await getPool().query(`DELETE FROM proposals WHERE id = $1 AND project_id = $2 AND status = 'draft'`, [id, projectId]);
}

/** The sent version(s) this draft replaces (same number, still open). */
export async function openSentVersions(p: Proposal): Promise<Proposal[]> {
  const { rows } = await getPool().query(`SELECT ${COLS} FROM proposals WHERE number = $1 AND status = 'sent' AND id <> $2`, [p.number, p.id]);
  return rows;
}

/** draft → sent; older sent versions of the same proposal become superseded. */
export async function markSent(id: string, paymentId: string | null): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(
      `UPDATE proposals SET status = 'sent', payment_id = $2, sent_at = now(), updated_at = now() WHERE id = $1 AND status = 'draft' RETURNING number`, [id, paymentId]);
    if (!r.rows[0]) { await client.query("ROLLBACK"); return false; }
    await client.query(`UPDATE proposals SET status = 'superseded', updated_at = now() WHERE number = $1 AND id <> $2 AND status = 'sent'`, [r.rows[0].number, id]);
    await client.query("COMMIT");
    return true;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
}

/** A newly accepted version replaces any earlier accepted version of the same proposal. */
async function supersedeOlderAccepted(p: Proposal) {
  await getPool().query(`UPDATE proposals SET status = 'superseded', updated_at = now() WHERE number = $1 AND id <> $2 AND status = 'accepted'`, [p.number, p.id]);
}

/** Advance paid → the proposal it belongs to is accepted. Returns the proposal the first time only. */
export async function acceptByPayment(paymentId: string): Promise<Proposal | null> {
  const { rows } = await getPool().query(
    `UPDATE proposals SET status = 'accepted', accepted_at = now(), accepted_via = 'payment', updated_at = now()
      WHERE payment_id = $1 AND status = 'sent' AND mode = 'quick' RETURNING id`, [paymentId]);
  const p = rows[0] ? await getProposal(rows[0].id) : null;
  if (p) await supersedeOlderAccepted(p);
  return p;
}
/** The client accepts online (review mode). Returns the proposal the first time only. */
export async function acceptByClient(id: string, name: string, ipHash: string | null): Promise<Proposal | null> {
  const { rows } = await getPool().query(
    `UPDATE proposals SET status = 'accepted', accepted_at = now(), accepted_via = 'click', accepted_name = $2, accepted_ip = $3, updated_at = now()
      WHERE id = $1 AND status = 'sent' RETURNING id`, [id, name, ipHash]);
  const p = rows[0] ? await getProposal(rows[0].id) : null;
  if (p) await supersedeOlderAccepted(p);
  return p;
}
export async function proposalByPayment(paymentId: string): Promise<Proposal | null> {
  const { rows } = await getPool().query(`SELECT ${COLS} FROM proposals WHERE payment_id = $1 ORDER BY version DESC LIMIT 1`, [paymentId]);
  return rows[0] ?? null;
}
export async function setProposalPayment(id: string, paymentId: string) {
  await getPool().query(`UPDATE proposals SET payment_id = $2, updated_at = now() WHERE id = $1`, [id, paymentId]);
}

/* ── change requests ── */
export interface ProposalComment { id: string; proposal_id: string; author: "client" | "studio"; body: string; resolved_at: string | null; created_at: string; version: number }
export async function addComment(proposalId: string, author: "client" | "studio", body: string) {
  await getPool().query(`INSERT INTO proposal_comments (proposal_id, author, body) VALUES ($1, $2, $3)`, [proposalId, author, body]);
  if (author === "client") await getPool().query(`UPDATE proposals SET changes_requested_at = now() WHERE id = $1`, [proposalId]);
}
/** Every comment on any version of this proposal number, oldest first. */
export async function listComments(number: number): Promise<ProposalComment[]> {
  const { rows } = await getPool().query(
    `SELECT c.id, c.proposal_id, c.author, c.body, c.resolved_at, c.created_at, p.version
       FROM proposal_comments c JOIN proposals p ON p.id = c.proposal_id WHERE p.number = $1 ORDER BY c.created_at`, [number]);
  return rows;
}
export async function resolveComment(id: string, projectId: string) {
  await getPool().query(
    `UPDATE proposal_comments SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL
        AND proposal_id IN (SELECT id FROM proposals WHERE project_id = $2)`, [id, projectId]);
}

/** "Undo paid" on the advance → the proposal is open again (only if the payment was what accepted it). */
export async function unacceptByPayment(paymentId: string) {
  await getPool().query(
    `UPDATE proposals SET status = 'sent', accepted_at = NULL, accepted_via = NULL, updated_at = now()
      WHERE payment_id = $1 AND status = 'accepted' AND accepted_via = 'payment'`, [paymentId]);
}
/** The studio marks it accepted (verbal OK, or no advance on this one). */
export async function acceptByStudio(id: string, projectId: string): Promise<Proposal | null> {
  const { rows } = await getPool().query(
    `UPDATE proposals SET status = 'accepted', accepted_at = now(), accepted_via = 'studio', updated_at = now()
      WHERE id = $1 AND project_id = $2 AND status = 'sent' RETURNING id`, [id, projectId]);
  const p = rows[0] ? await getProposal(rows[0].id) : null;
  if (p) await supersedeOlderAccepted(p);
  return p;
}
export async function withdrawProposal(id: string, projectId: string) {
  await getPool().query(`UPDATE proposals SET status = 'withdrawn', updated_at = now() WHERE id = $1 AND project_id = $2 AND status = 'sent'`, [id, projectId]);
}
export async function markViewed(id: string) {
  await getPool().query(`UPDATE proposals SET viewed_at = now() WHERE id = $1 AND viewed_at IS NULL AND status IN ('sent', 'accepted')`, [id]);
}
