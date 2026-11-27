"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAuthenticated } from "@/lib/auth";
import { addMessage, getClient, getProject } from "@/lib/portal";
import { WA_KINDS, mergeWa, saveWaSettings, type WaKind } from "@/lib/whatsapp";
import { cancelPayment, getPayment, setProjectValue } from "@/lib/payments";
import { afterAccepted, pdfFor, requestAdvance } from "@/lib/proposal-flow";
import { sendProposalMail } from "@/lib/portal-notify";
import {
  acceptByStudio, createDraft, currentProposal, deleteDraft, draftDefaults, getProposal, getProposalSettings, markSent,
  openSentVersions, resolveComment, reviseProposal, saveDraft, saveProposalSettings, withdrawProposal,
} from "@/lib/proposals";
import {
  advanceFor, cleanItems, clampPct, docKind, fmtMoney, mergeProposalSettings, parseMajor, proposalNo, sendProblem,
  type ProposalFields,
} from "@/lib/proposals-core";

async function guard() { if (!(await isAuthenticated())) redirect("/admin/login"); }
const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export type ProposalState = { error?: string; ok?: string; at?: number } | null;

async function ctx(projectId: string) {
  await guard();
  const p = await getProject(projectId);
  if (!p) throw new Error("Project not found");
  const c = await getClient(p.client_id);
  if (!c) throw new Error("Client not found");
  return { p, c, base: `/admin/clients/${c.id}/p/${p.id}` };
}

/** Read the editor's fields. Amounts come in as major units ("15000"); items as JSON. */
function fieldsFrom(fd: FormData): ProposalFields {
  let items: unknown = [];
  try { items = JSON.parse(String(fd.get("items") ?? "[]")); } catch { /* bad JSON → no items */ }
  const total = parseMajor(s(fd, "total", 20)) ?? 0;
  const pct = clampPct(s(fd, "advance_pct", 4) || "0");
  const adv = s(fd, "advance_amount", 20);
  return {
    mode: s(fd, "mode", 10) === "review" ? "review" : "quick",
    change_note: s(fd, "change_note", 1000),
    prior_paid: 0, // set by the system on revised agreements, never from the form
    title: s(fd, "title", 160),
    intro: s(fd, "intro", 3000),
    items: cleanItems(items),
    excluded: s(fd, "excluded", 3000),
    timeline: s(fd, "timeline", 1000),
    terms: s(fd, "terms", 8000),
    currency: s(fd, "currency", 3) === "USD" ? "USD" : "INR",
    total,
    advance_pct: pct,
    advance_amount: adv ? (parseMajor(adv) ?? 0) : advanceFor(total, pct),
    balance_note: s(fd, "balance_note", 500),
    valid_until: day(s(fd, "valid_until", 10)),
  };
}

/** Start a proposal for a project (prefilled from settings + the planner plan). */
export async function createProposalAction(fd: FormData) {
  const { p, base } = await ctx(s(fd, "project", 40));
  const existing = await currentProposal(p.id);
  if (existing?.status === "draft") redirect(`${base}/proposal`);
  if (existing && existing.status === "sent") redirect(`${base}/proposal`);
  await createDraft(p.id, await draftDefaults(p, await getProposalSettings()));
  redirect(`${base}/proposal`);
}

export async function saveProposalAction(_prev: ProposalState, fd: FormData): Promise<ProposalState> {
  const { base } = await ctx(s(fd, "project", 40));
  const id = s(fd, "id", 40);
  const ok = await saveDraft(id, fieldsFrom(fd));
  revalidatePath(`${base}/proposal`);
  return ok ? { ok: "Draft saved.", at: Date.now() } : { error: "This version was already sent, so it can't be edited. Use Revise to make a new version." };
}

/**
 * Save + send. Quick mode: the advance request goes out now (paying it accepts).
 * Review mode / revised agreement: nothing to pay yet — the client accepts online first.
 * Then: project value, chat line, and the email with the PDF and a button that logs in and opens it.
 */
export async function sendProposalAction(_prev: ProposalState, fd: FormData): Promise<ProposalState> {
  const { p, c, base } = await ctx(s(fd, "project", 40));
  const id = s(fd, "id", 40);
  const before = await getProposal(id);
  if (!before || before.project_id !== p.id || before.status !== "draft") return { error: "This version was already sent." };
  const f = { ...fieldsFrom(fd), prior_paid: Number(before.prior_paid) };
  if (f.prior_paid > 0) f.mode = "review";
  const problem = sendProblem(f);
  if (problem) return { error: problem };
  if (!(await saveDraft(id, f))) return { error: "This version was already sent." };
  const draft = (await getProposal(id))!;

  // a newer version replaces the older one: its unpaid advance goes away
  for (const old of await openSentVersions(draft)) {
    const pay = old.payment_id ? await getPayment(old.payment_id) : null;
    if (pay?.status === "requested") await cancelPayment(pay.id, p.id);
  }

  const pay = draft.mode === "quick" ? await requestAdvance(draft, p) : null;
  if (!(await markSent(id, pay?.id ?? null))) {
    if (pay) await cancelPayment(pay.id, p.id);
    return { error: "This version was already sent." };
  }
  if (draft.mode === "quick") await setProjectValue(p.id, draft.total, draft.currency);
  const sent = (await getProposal(id))!;
  const no = `${proposalNo(sent.number)}${sent.version > 1 ? ` v${sent.version}` : ""}`;
  await addMessage(p.id, "studio", sent.prior_paid > 0
    ? `Revised agreement ${no} is ready: ${fmtMoney(sent.total, sent.currency)} in total. Please review it in the Proposal tab and accept it there.`
    : `${docKind("sent")} ${no} is ready: ${fmtMoney(sent.total, sent.currency)} in total${sent.advance_amount > 0 ? `, ${fmtMoney(sent.advance_amount, sent.currency)} advance to start` : ""}. ${sent.mode === "review" ? "Please review it in the Proposal tab, then accept it or ask for changes there." : "You can read and download it in the Proposal tab."}`, null).catch(() => {});

  let mail = "off";
  if (fd.get("email") === "on") {
    const pdf = fd.get("attach") === "on" ? await pdfFor(sent, c, p) : null;
    const r = await sendProposalMail(c, p, sent, pdf);
    mail = r.ok ? (pdf ? "pdf" : "ok") : "failed";
  }
  revalidatePath(base);
  // the editor goes away once it's sent, so say how it went on the page itself
  redirect(`${base}/proposal?sent=${mail}`);
}

/** A sent or accepted proposal → a new draft version to edit (accepted → a revised agreement). */
export async function reviseProposalAction(fd: FormData) {
  const { base } = await ctx(s(fd, "project", 40));
  await reviseProposal(s(fd, "id", 40));
  redirect(`${base}/proposal`);
}

export async function proposalOpAction(fd: FormData) {
  const { p, base } = await ctx(s(fd, "project", 40));
  const id = s(fd, "id", 40), op = s(fd, "op", 20);
  const pr = await getProposal(id);
  if (!pr || pr.project_id !== p.id) return;
  if (op === "delete") { await deleteDraft(id, p.id); revalidatePath(base); redirect(base); }
  if (op === "accept") {
    const done = await acceptByStudio(id, p.id);
    if (done) await afterAccepted(done, p, (await getClient(p.client_id))!, "studio");
  }
  if (op === "resolve") await resolveComment(s(fd, "comment", 40), p.id);
  if (op === "withdraw") {
    await withdrawProposal(id, p.id);
    const pay = pr.payment_id ? await getPayment(pr.payment_id) : null;
    if (pay?.status === "requested") await cancelPayment(pay.id, p.id);
  }
  revalidatePath(base);
  revalidatePath(`${base}/proposal`);
}

/* ── Clients → Onboarding settings ── */
export async function saveOnboardingSettingsAction(_prev: ProposalState, fd: FormData): Promise<ProposalState> {
  await guard();
  const cur = await getProposalSettings();
  const days = Number(s(fd, "validityDays", 4));
  await saveProposalSettings(mergeProposalSettings({
    defaultMode: s(fd, "defaultMode", 10) === "review" ? "review" : "quick",
    autoFormTemplateId: s(fd, "autoFormTemplateId", 40) || null,
    advancePct: clampPct(s(fd, "advancePct", 4) || cur.advancePct),
    validityDays: Number.isInteger(days) ? days : cur.validityDays,
    balanceNote: s(fd, "balanceNote", 500),
    excluded: s(fd, "excluded", 3000),
    terms: s(fd, "terms", 8000),
    welcome: { enabled: fd.get("welcomeEnabled") === "on", subject: s(fd, "welcomeSubject", 200), heading: s(fd, "welcomeHeading", 200), body: s(fd, "welcomeBody", 5000) },
  }));
  await saveWaSettings(mergeWa({
    enabled: fd.get("waEnabled") === "on", otpTemplate: s(fd, "waOtpTemplate", 60),
    templates: Object.fromEntries(WA_KINDS.map((k) => [k, s(fd, `waTpl_${k}`, 60)])) as Record<WaKind, string>, language: s(fd, "waLanguage", 10),
    otpPerClientPerDay: Number(s(fd, "waOtpDay", 4)), otpPerMonth: Number(s(fd, "waOtpMonth", 7)), notifyPerMonth: Number(s(fd, "waNotifyMonth", 7)),
  }));
  revalidatePath("/admin/clients/settings");
  return { ok: "Saved.", at: Date.now() };
}
