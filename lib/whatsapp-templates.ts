/**
 * The WhatsApp utility templates — pure (the settings page shows them). Create each in WhatsApp Manager with this exact
 * body, category Utility, footer "NextBiz Studio", and a "Visit website" button with the dynamic URL
 * https://nextbizstudio.com/portal/{{1}}. Variables only ever carry a name, a project title or an amount, so Meta
 * keeps them as Utility (open-ended text gets pushed to Marketing).
 */
/** The utility messages. params after the first name, in template order. */
export type WaKind = "update" | "proposal" | "paymentDue" | "paymentReceived";
export const WA_TEMPLATES: Record<WaKind, { name: string; label: string; body: string; sample: string[] }> = {
  update: { name: "nbs_project_update", label: "Project update", sample: ["Asha", "Mellowmoon online store"],
    body: "Hi {{1}}, there's a new update on your project {{2}} with NextBiz Studio. Please open your client portal to see it." },
  proposal: { name: "nbs_proposal_ready", label: "Proposal ready", sample: ["Asha", "Mellowmoon online store", "₹30,000"],
    body: "Hi {{1}}, your proposal for {{2}} from NextBiz Studio is ready. The total is {{3}}. Please review it in your client portal." },
  paymentDue: { name: "nbs_payment_due", label: "Payment due", sample: ["Asha", "₹15,000", "Mellowmoon online store"],
    body: "Hi {{1}}, a payment of {{2}} is due for your project {{3}} with NextBiz Studio. You can pay by UPI, card or netbanking in your client portal." },
  paymentReceived: { name: "nbs_payment_received", label: "Payment received", sample: ["Asha", "₹15,000", "Mellowmoon online store"],
    body: "Hi {{1}}, we have received your payment of {{2}} for your project {{3}}. Thank you! Your receipt is in your client portal." },
};
export const WA_KINDS = Object.keys(WA_TEMPLATES) as WaKind[];

