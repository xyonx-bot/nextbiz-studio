/**
 * Client portal emails (+ WhatsApp) and studio pings. Every send is logged (email_log / whatsapp_log).
 * Nothing here throws: a failed email never blocks the action that caused it.
 *
 * Channels: email is the default and carries the full message. WhatsApp (a paid, approved template with a portal button)
 * goes out for the KEY moments when the client's channel is WhatsApp/both, and for everything when they have no email.
 */
import { sendMail, type Mail, type MailResult } from "./mail";
import { sendWaNotify, waOn, type WaKind } from "./whatsapp";
import { renderEmail } from "./email-templates";
import { issueLoginLink, markInvited, siteUrl, type Client, type Project, STAGES } from "./portal";
import { docKind, fmtMoney, proposalNo, type Proposal, type ProposalSettings } from "./proposals-core";
import type { ProjectForm } from "./forms-core";

const first = (name: string) => name.trim().split(/\s+/)[0] || "there";

/** WhatsApp side of a message: which fixed template, its variables after the first name, where the portal button lands.
 *  key = worth paying for even when they have email. */
type Wa = { kind: WaKind; params: string[]; next: string; key: boolean };

/** Send by the client's channel. Returns ok when at least one channel delivered. */
async function deliver(c: Client, m: Omit<Mail, "to" | "clientId">, wa?: Wa): Promise<MailResult> {
  const useWa = Boolean(wa && c.phone_e164 && (c.channel !== "email" || !c.email) && (wa.key || !c.email) && (await waOn().catch(() => false)));
  const useEmail = Boolean(c.email) && (c.channel !== "whatsapp" || !useWa);
  let res: MailResult = { ok: false, skipped: true, error: "This client has no email, and WhatsApp isn't available for them" };
  if (useEmail) res = await sendMail({ ...m, to: c.email!, clientId: c.id }).catch((e) => ({ ok: false as const, error: (e as Error).message }));
  if (useWa && wa) {
    const token = await issueLoginLink(c.id, 24 * 7);
    const w = await sendWaNotify(c.id, c.phone_e164!, wa.kind, first(c.name), wa.params, `l/${token}?next=${encodeURIComponent(wa.next)}`).catch((e) => ({ ok: false as const, error: (e as Error).message }));
    if (!res.ok && w.ok) res = { ok: true, id: w.id };
    else if (!useEmail && !w.ok) res = { ok: false, error: `WhatsApp: ${w.error}` };
  }
  return res;
}

async function mail(c: Client, kind: "portal_code" | "portal_invite" | "portal_notify", subject: string, heading: string, body: string, cta?: { label: string; url: string }, wa?: Wa) {
  const r = renderEmail("studio", { subject, heading, body, ctaLabel: cta?.label, ctaUrl: cta?.url });
  return deliver(c, { subject: r.subject, html: r.html, text: r.text, kind, theme: "studio" }, wa);
}

export async function sendLoginCode(c: Client, code: string) {
  if (!c.email) return { ok: false as const, skipped: true, error: "No email" };
  return mail(c, "portal_code", `Your NextBiz login code: ${code}`, `Your code: ${code}`,
    `Hi ${first(c.name)},\n\nUse this code to log in to your NextBiz client portal: ${code}\n\nIt works for 15 minutes. If you didn't ask for it, you can ignore this email.`);
}

export async function sendInvite(c: Client, linkToken: string, projectTitle?: string) {
  const site = await siteUrl();
  return mail(c, "portal_invite", "Your NextBiz client portal is ready", `Welcome, ${first(c.name)}`,
    `Your client portal is ready${projectTitle ? ` for “${projectTitle}”` : ""}. It's where you can follow your project, message the person doing the work, and find every file we share.\n\nThe button below logs you straight in (it works once, for 7 days). After that, log in any time at ${site}/portal with ${c.email ? "this email address" : "your WhatsApp number"}. We'll send you a 6-digit code, no password needed.`,
    { label: "Open my portal", url: `${site}/portal/l/${linkToken}` },
    { kind: "update", params: [projectTitle ?? c.business ?? c.name], next: "/portal", key: true });
}

export async function notifyClient(c: Client, p: Project, what: "update" | "message" | "stage" | "request" | "file" | "payment" | "receipt", detail: string, amount?: string) {
  if (!c.portal_enabled) return;
  const site = await siteUrl();
  const tab = what === "message" ? "messages" : what === "file" ? "files" : what === "payment" || what === "receipt" ? "payments" : "overview";
  const lines: Record<typeof what, [string, string]> = {
    update: [`New update on ${p.title}`, `There's a new update on your project:\n\n${detail.slice(0, 600)}`],
    message: [`New message about ${p.title}`, `You have a new message from the studio:\n\n${detail.slice(0, 600)}`],
    stage: [`${p.title} moved to ${STAGES.find((s) => s.id === detail)?.label ?? detail}`, `Your project just moved to the ${STAGES.find((s) => s.id === detail)?.label ?? detail} stage.`],
    request: [`We need something for ${p.title}`, `To keep things moving we need: ${detail}`],
    file: [`New file on ${p.title}`, `We shared a new file with you: ${detail}`],
    payment: [`Payment request for ${p.title}`, `${detail}\n\nYou can pay by UPI, card or netbanking from the Payments tab in your portal.`],
    receipt: [`Payment received, thank you`, `${detail}\n\nYour receipt is in the Payments tab of your portal.`],
  };
  const [subject, body] = lines[what];
  const key = what === "payment" || what === "receipt" || what === "request";
  const wa: Wa = what === "payment" && amount ? { kind: "paymentDue", params: [amount, p.title], next: `/portal/p/${p.id}?tab=${tab}`, key }
    : what === "receipt" && amount ? { kind: "paymentReceived", params: [amount, p.title], next: `/portal/p/${p.id}?tab=${tab}`, key }
      : { kind: "update", params: [p.title], next: `/portal/p/${p.id}?tab=${tab}`, key };
  await mail(c, "portal_notify", subject, subject, `Hi ${first(c.name)},\n\n${body}`, { label: "Open my portal", url: `${site}/portal/p/${p.id}?tab=${tab}` }, wa);
}

/** Tell the studio (Slack + the owner's inbox) that a client wrote or uploaded something. */
type StudioPing = "message" | "file" | "payment" | "accepted" | "changes" | "form";
const PING: Record<StudioPing, [string, string, string]> = { // verb, emoji, email subject words
  message: ["sent a message", "", "new message"], file: ["uploaded a file", "", "new file"], payment: ["paid", "💰 ", "payment received"],
  accepted: ["accepted the proposal", "✅ ", "proposal accepted"], changes: ["asked for changes to the proposal", "✏️ ", "changes requested"],
  form: ["filled in a form", "📋 ", "form submitted"],
};
export async function notifyStudio(c: Client, p: Project, what: StudioPing, detail: string) {
  const site = await siteUrl();
  const [verb, emoji, words] = PING[what];
  const path = what === "accepted" || what === "changes" ? `/admin/clients/${c.id}/p/${p.id}/proposal` : `/admin/clients/${c.id}/p/${p.id}`;
  const text = `${emoji}*${c.name}${c.business ? ` (${c.business})` : ""}* ${verb} on *${p.title}*\n> ${detail.slice(0, 400)}\n${site}${path}`;
  const hook = process.env.SLACK_WEBHOOK_URL;
  if (hook) await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => {});
  const to = process.env.LEAD_ALERT_TO;
  if (to) {
    const r = renderEmail("plain", { subject: `${c.name}: ${words} on ${p.title}`, body: `${detail.slice(0, 1500)}\n\nOpen it: ${site}${path}` });
    await sendMail({ to, subject: r.subject, html: r.html, text: r.text, kind: "portal_alert", clientId: c.id, theme: "plain" }).catch(() => {});
  }
}

/** Fill {first_name} {name} {project} {business} in admin-written text. */
export const fillClientVars = (t: string, c: Client, projectTitle: string) =>
  t.replace(/\{first_name\}/g, first(c.name)).replace(/\{name\}/g, c.name.trim())
    .replace(/\{project\}/g, projectTitle ? `“${projectTitle}”` : "your project").replace(/\{business\}/g, c.business ?? c.name.trim());

/** A fresh one-time portal link (7 days) that lands on `next` after logging in. */
async function portalLink(c: Client, next?: string) {
  const site = await siteUrl();
  const token = await issueLoginLink(c.id, 24 * 7);
  await markInvited(c.id);
  return `${site}/portal/l/${token}${next ? `?next=${encodeURIComponent(next)}` : ""}`;
}

/** Sent automatically when someone becomes a client: thank you + "your proposal is coming". Text: Clients → Onboarding settings. */
export async function sendWelcome(c: Client, p: Project, w: ProposalSettings["welcome"], withPortal: boolean) {
  const url = withPortal && c.portal_enabled ? await portalLink(c) : undefined;
  const r = renderEmail("studio", {
    subject: fillClientVars(w.subject, c, p.title), heading: fillClientVars(w.heading, c, p.title), body: fillClientVars(w.body, c, p.title),
    ...(url ? { ctaLabel: "Open my client portal", ctaUrl: url } : {}),
  });
  return deliver(c, { subject: r.subject, html: r.html, text: r.text, kind: "portal_welcome", theme: "studio" },
    { kind: "update", params: [p.title], next: "/portal", key: true });
}

/** The proposal email: summary + PDF + one button that logs in and opens the proposal (quick: with the pay button; review: accept / ask for changes). */
export async function sendProposalMail(c: Client, p: Project, pr: Proposal, pdf: { filename: string; data: Buffer } | null) {
  const url = c.portal_enabled ? await portalLink(c, `/portal/p/${p.id}?tab=proposal`) : undefined;
  const no = proposalNo(pr.number);
  const adv = pr.advance_amount > 0;
  const updated = pr.version > 1;
  const revised = Number(pr.prior_paid) > 0;
  const review = pr.mode === "review" || revised;
  const subject = revised ? `Revised agreement for ${pr.title} (${no} v${pr.version})`
    : updated ? `Updated proposal for ${pr.title} (${no} v${pr.version})` : `Your proposal from NextBiz Studio: ${pr.title}`;
  const body = [
    `Hi ${first(c.name)},`,
    revised ? `We've updated your agreement for “${pr.title}” as discussed. Please review the changes and accept the new version.`
      : updated ? `Here's the updated proposal for “${pr.title}”, with the changes we discussed. It replaces the earlier version.` : `As promised, here's your proposal for “${pr.title}”.`,
    pr.change_note.trim() && updated ? `What changed: ${pr.change_note.trim()}` : "",
    [`Total: ${fmtMoney(pr.total, pr.currency)}`, revised ? `Already paid: ${fmtMoney(pr.prior_paid, pr.currency)}` : "",
      adv ? `${revised ? "Due on acceptance" : `Advance to start (${pr.advance_pct}%)`}: ${fmtMoney(pr.advance_amount, pr.currency)}` : ""].filter(Boolean).join("\n"),
    `It lists everything we'll deliver, what's not included, the timeline and the terms.${pdf ? " The PDF is attached too." : ""}`,
    review
      ? `Please review it in your client portal. When you're happy, press Accept there${adv ? ` and we'll send the ${revised ? "payment" : "advance"} request` : ""}. If anything needs changing, use Ask for changes and tell us what to adjust.`
      : adv ? `When you're happy with it, pay the advance from the button below (UPI, card or netbanking). Paying the advance confirms you accept the proposal, and we'll get started.`
        : `When you're happy with it, just reply to confirm and we'll get started.`,
    `Questions? Reply to this email or message us on WhatsApp at +91 98836 08843.`,
  ].filter(Boolean).join("\n\n");
  const r = renderEmail("studio", { subject, heading: revised ? "Your revised agreement" : updated ? "Your updated proposal" : "Your proposal is ready", body,
    ...(url ? { ctaLabel: review ? "Review & accept" : adv ? "View proposal & pay advance" : "View proposal", ctaUrl: url } : {}) });
  return deliver(c, { subject: r.subject, html: r.html, text: r.text, kind: "proposal", theme: "studio",
    ...(pdf ? { attachments: [{ filename: pdf.filename, content: pdf.data.toString("base64") }] } : {}) },
    { kind: "proposal", params: [pr.title, fmtMoney(pr.total, pr.currency)], next: `/portal/p/${p.id}?tab=proposal`, key: true });
}

/** After the client accepts online: thank you + the agreement PDF + the advance to pay (if any). */
export async function sendAcceptedMail(c: Client, p: Project, pr: Proposal, pay: { amount: number; currency: string } | null, pdf: { filename: string; data: Buffer } | null) {
  const url = c.portal_enabled ? await portalLink(c, `/portal/p/${p.id}?tab=${pay ? "payments" : "proposal"}`) : undefined;
  const body = [
    `Hi ${first(c.name)},`,
    `Thank you for accepting ${proposalNo(pr.number)} for “${pr.title}”. It's now your ${docKind("accepted")}${pdf ? ", and a copy is attached" : ""}.`,
    pay ? `To get started, please pay ${fmtMoney(pay.amount, pay.currency)} from the button below (UPI, card or netbanking).` : `We'll be in touch shortly about the next steps.`,
    `Questions? Reply to this email or message us on WhatsApp at +91 98836 08843.`,
  ].join("\n\n");
  const r = renderEmail("studio", { subject: `Agreement confirmed: ${pr.title}`, heading: "You're all set", body,
    ...(url ? { ctaLabel: pay ? `Pay ${fmtMoney(pay.amount, pay.currency)}` : "Open my portal", ctaUrl: url } : {}) });
  return deliver(c, { subject: r.subject, html: r.html, text: r.text, kind: "proposal", theme: "studio",
    ...(pdf ? { attachments: [{ filename: pdf.filename, content: pdf.data.toString("base64") }] } : {}) },
    pay ? { kind: "paymentDue", params: [fmtMoney(pay.amount, pay.currency), p.title], next: `/portal/p/${p.id}?tab=payments`, key: true }
      : { kind: "update", params: [p.title], next: `/portal/p/${p.id}?tab=proposal`, key: true });
}

/** "We need a few details" — one button that logs in and opens the form. */
export async function sendFormMail(c: Client, p: Project, form: ProjectForm) {
  const url = c.portal_enabled ? await portalLink(c, `/portal/forms/${form.id}`) : undefined;
  const body = [
    `Hi ${first(c.name)},`,
    `To get started on “${p.title}”, we need a few details from you: ${form.title}.`,
    `It takes about 10 minutes. You can save it and finish later, and upload your logo, photos or files right in the form.`,
    `Questions? Reply to this email or message us on WhatsApp at +91 98836 08843.`,
  ].join("\n\n");
  const r = renderEmail("studio", { subject: `A few details for ${p.title}`, heading: "Tell us about your project", body,
    ...(url ? { ctaLabel: "Fill in the form", ctaUrl: url } : {}) });
  return deliver(c, { subject: r.subject, html: r.html, text: r.text, kind: "form", theme: "studio" },
    { kind: "update", params: [p.title], next: `/portal/forms/${form.id}`, key: true });
}
