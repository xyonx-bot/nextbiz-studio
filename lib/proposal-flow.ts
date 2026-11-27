/**
 * What happens around a proposal — shared by the admin (send, mark accepted) and the portal (accept, ask for changes).
 * Emails and pings never throw: a failed email never undoes the action.
 */
import { addMessage, STAGES, type Client, type Project } from "./portal";
import { createPayment, setProjectValue, type Payment } from "./payments";
import { announceRequest } from "./payment-events";
import { notifyStudio, sendAcceptedMail } from "./portal-notify";
import { setProposalPayment } from "./proposals";
import { docKind, fmtMoney, proposalNo, type Proposal } from "./proposals-core";
import { proposalPdf, pdfName } from "./proposal-pdf";
import { autoSendForm } from "./form-flow";

const label = (pr: Proposal) => `${proposalNo(pr.number)}${pr.version > 1 ? ` v${pr.version}` : ""}`;

/** An unpaid advance holds Design while the project hasn't reached it yet. */
const holdStage = (p: Project) => (STAGES.findIndex((x) => x.id === p.stage) < STAGES.findIndex((x) => x.id === "design") ? "design" : null);

/** The payment request for a proposal's advance (or the amount due on a revised agreement). */
export async function requestAdvance(pr: Proposal, p: Project): Promise<Payment | null> {
  if (!(Number(pr.advance_amount) > 0)) return null;
  const revised = Number(pr.prior_paid) > 0;
  const pay = await createPayment({
    projectId: p.id,
    label: revised ? `Payment for the revised agreement · ${label(pr)}` : `Advance (${pr.advance_pct}%) · ${label(pr)}`,
    amount: Number(pr.advance_amount), currency: pr.currency, blocksStage: revised ? null : holdStage(p),
    note: pr.mode === "quick" ? `Advance for proposal ${proposalNo(pr.number)}. Paying it confirms you accept the proposal and its terms.` : `For ${docKind("accepted").toLowerCase()} ${label(pr)}.`,
  });
  await announceRequest(pay, false); // chat line; the proposal / acceptance email covers the email
  return pay;
}

export async function pdfFor(pr: Proposal, c: Client, p: Project) {
  try { return { filename: pdfName(pr), data: await proposalPdf(pr, { clientName: c.name, business: c.business, projectTitle: p.title }) }; }
  catch (e) { console.error("[proposal] pdf failed:", (e as Error).message); return null; }
}

/**
 * After acceptance by the client online or by the studio: chat line, project value,
 * the advance request (review mode — quick mode asked for it at send), studio ping and the client's confirmation email.
 */
export async function afterAccepted(pr: Proposal, p: Project, c: Client, by: "client" | "studio") {
  await addMessage(p.id, "studio", `${label(pr)} is accepted — it's now your ${docKind("accepted")}. You'll find it in the Agreement tab.`, null).catch(() => {});
  await setProjectValue(p.id, Number(pr.total), pr.currency).catch(() => {});
  let pay: Payment | null = null;
  if (!pr.payment_id) {
    pay = await requestAdvance(pr, p).catch(() => null);
    if (pay) await setProposalPayment(pr.id, pay.id).catch(() => {});
  }
  // nothing to pay (no advance, or already paid): the details form can go out now
  if (!pay && !pr.payment_id) await autoSendForm(p, c);
  if (by === "client") {
    await notifyStudio(c, p, "accepted", `${label(pr)} · ${fmtMoney(Number(pr.total), pr.currency)}${pr.accepted_name ? ` · accepted by ${pr.accepted_name}` : ""}`).catch(() => {});
    const accepted = { ...pr, status: "accepted" as const };
    await sendAcceptedMail(c, p, accepted, pay, await pdfFor(accepted, c, p)).catch(() => {});
  }
  return pay;
}
