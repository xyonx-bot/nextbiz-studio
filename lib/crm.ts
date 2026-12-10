/**
 * Copy a new lead to the NextBiz CRM (crm.nextbizstudio.com), where the calling team works.
 * Same contract as lib/slack.ts: the lead is already saved here, so this is fire-and-forget,
 * never blocks the visitor and never throws. Off unless CRM_URL and CRM_KEY are set.
 */
type CrmLead = { name: string; phone?: string | null; email?: string | null; service?: string | null; budget?: string | null; message: string };

/** What the CRM stores: pure, so it can be tested. */
export function crmLead(lead: CrmLead, opts: { note: string; noCalls?: boolean }) {
  return {
    source: "website",
    source_note: opts.note,
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    service: lead.service ?? "",
    message: [opts.noCalls && "Please do NOT call: they asked for self-service by email.", lead.message, lead.budget && `Budget: ${lead.budget}`].filter(Boolean).join("\n").slice(0, 1000),
  };
}

export async function sendToCrm(lead: CrmLead, opts: { note: string; noCalls?: boolean }): Promise<void> {
  const url = (process.env.CRM_URL ?? "").replace(/\/+$/, ""), key = process.env.CRM_KEY;
  if (!url.startsWith("https://") || !key) return;
  try {
    const res = await fetch(`${url}/api/intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(crmLead(lead, opts)),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[crm] responded", res.status);
  } catch (err) {
    console.error("[crm] lead not copied (already saved here):", err instanceof Error ? err.message : err);
  }
}
