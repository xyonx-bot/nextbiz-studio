import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio, getClient, getProject, reachLabel } from "@/lib/portal";
import { getPayment } from "@/lib/payments";
import { currentProposal, listComments, listProposals } from "@/lib/proposals";
import { STATUS_LABEL, fmtDate, fmtMoney, proposalNo } from "@/lib/proposals-core";
import { AdminShell } from "@/components/admin/shell";
import { ProposalEditor } from "@/components/admin/proposal-editor";
import { ProposalDoc } from "@/components/proposal/doc";
import { createProposalAction, proposalOpAction, reviseProposalAction } from "../../../../proposal-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal — Studio Desk | NextBiz Studio" };

const SENT_NOTE: Record<string, string> = {
  pdf: "Sent. The client got an email with the PDF and a button to open it in their portal.",
  ok: "Sent. The client got an email with a button to open it in their portal.",
  off: "Sent without an email. It's in their portal; use “Get a login link” on the client page to share it on WhatsApp.",
  failed: "Sent, but the email didn't go out. It's in their portal; use “Get a login link” on the client page to share it on WhatsApp.",
};

export default async function AdminProposalPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ sent?: string }> }) {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const { id, pid } = await params;
  const [c, p] = await Promise.all([getClient(id), getProject(pid)]);
  if (!c || !p || p.client_id !== c.id) notFound();
  const [leads, unread, pr, all] = await Promise.all([countLeads(), countUnreadForStudio(), currentProposal(p.id), listProposals(p.id)]);
  const party = { clientName: c.name, business: c.business, projectTitle: p.title };
  const pay = pr?.payment_id ? await getPayment(pr.payment_id) : null;
  const comments = pr ? await listComments(pr.number) : [];
  const open = comments.filter((x) => x.author === "client" && !x.resolved_at);
  const hidden = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const base = `/admin/clients/${c.id}/p/${p.id}`;
  const sentNote = SENT_NOTE[(await searchParams).sent ?? ""];

  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb={`Clients · ${c.name} · ${p.title}`}
      title={pr ? `${pr.status === "accepted" ? "Agreement" : "Proposal"} ${proposalNo(pr.number)}${pr.version > 1 ? ` · v${pr.version}` : ""}` : "Proposal"}
      acts={<Link className="back" href={base}>← {p.title}</Link>}>
      <div className="content">
        {sentNote && pr?.status === "sent" && <p className={sentNote.includes("didn't") ? "ca-err" : "ca-ok"} role="status">{sentNote}</p>}
        {!pr && (
          <section className="ca-card ca-narrow">
            <h2>No proposal yet</h2>
            <p className="ca-sub">Start one: it&apos;s prefilled with your defaults{p.plan ? " and the plan they built on the website" : ""}. You can edit everything before sending.</p>
            <form action={createProposalAction}>{hidden("project", p.id)}<button className="ca-btn pri" type="submit">Start the proposal</button></form>
          </section>
        )}

        {pr && (
          <section className="ca-card">
            <div className="pe-status">
              <span className={`ca-tag ${pr.status === "accepted" ? "ok" : pr.status === "draft" ? "off" : ""}`}>{open.length && pr.status !== "accepted" ? "Changes requested" : STATUS_LABEL[pr.status]}</span>
              <span className="ca-tag">{Number(pr.prior_paid) > 0 ? "Revised agreement" : pr.mode === "review" ? "Review mode" : "Quick mode"}</span>
              {pr.sent_at && <small className="ca-sub">Sent {fmtDate(pr.sent_at)}{pr.viewed_at ? ` · opened ${fmtDate(pr.viewed_at)}` : " · not opened yet"}</small>}
              {pay && <small className="ca-sub">Advance {fmtMoney(pay.amount, pay.currency)}: {pay.status === "paid" ? "paid" : pay.status === "cancelled" ? "cancelled" : "waiting"}</small>}
            </div>
            <div className="ca-row">
              {pr.status !== "draft" && <a className="ca-btn" href={`/portal/proposals/${pr.id}/pdf`} target="_blank" rel="noreferrer">Download PDF</a>}
              {pr.status === "sent" && <>
                <form action={reviseProposalAction}>{hidden("project", p.id)}{hidden("id", pr.id)}<button className="ca-btn pri" type="submit">Revise (new version)</button></form>
                <form action={proposalOpAction}>{hidden("project", p.id)}{hidden("id", pr.id)}{hidden("op", "accept")}<button className="ca-btn" type="submit" title="They confirmed verbally or there is no advance">Mark accepted</button></form>
                <form action={proposalOpAction}>{hidden("project", p.id)}{hidden("id", pr.id)}{hidden("op", "withdraw")}<button className="ca-x" type="submit">Withdraw</button></form>
              </>}
              {pr.status === "draft" && <form action={proposalOpAction}>{hidden("project", p.id)}{hidden("id", pr.id)}{hidden("op", "delete")}<button className="ca-x" type="submit">Delete draft</button></form>}
              {pr.status === "accepted" && <>
                <form action={reviseProposalAction}>{hidden("project", p.id)}{hidden("id", pr.id)}<button className="ca-btn" type="submit" title="Change scope or price; the client accepts the new version">Revise agreement</button></form>
                <form action={createProposalAction}>{hidden("project", p.id)}<button className="ca-btn" type="submit" title="For extra work on this project">New proposal</button></form>
              </>}
            </div>
            {pr.status === "sent" && <p className="ca-sub">{pr.mode === "quick" ? "Paying the advance accepts it automatically." : "The client accepts it online in their portal; the advance request goes out then."} Revise to change anything: the client gets the new version{pr.mode === "quick" ? " and the old advance request is cancelled" : ""}.</p>}
            {comments.length > 0 && (
              <div className="pe-comments">
                <h2>Change requests {open.length ? <em>{open.length} open</em> : null}</h2>
                {comments.map((x) => (
                  <div key={x.id} className={`ca-msg${x.author === "studio" ? " me" : ""}${x.resolved_at ? " done" : ""}`}>
                    <p>{x.body}</p>
                    <small>{x.author === "client" ? c.name : "You"} · on v{x.version} · {fmtDate(x.created_at)}{x.resolved_at ? " · handled" : ""}</small>
                    {x.author === "client" && !x.resolved_at && <form action={proposalOpAction}>{hidden("project", p.id)}{hidden("id", pr.id)}{hidden("op", "resolve")}{hidden("comment", x.id)}<button className="ca-x" type="submit">Mark handled</button></form>}
                  </div>
                ))}
                {pr.status === "sent" && open.length > 0 && <p className="ca-sub">Make the changes with <b>Revise (new version)</b>, add a note on what changed, and send it. The client is notified.</p>}
              </div>
            )}
          </section>
        )}

        {pr?.status === "draft" && (
          <ProposalEditor id={pr.id} projectId={p.id} number={pr.number} version={pr.version} party={party} email={reachLabel(c)} portalOn={c.portal_enabled}
            initial={{ mode: pr.mode, change_note: pr.change_note, prior_paid: Number(pr.prior_paid), title: pr.title, intro: pr.intro, items: pr.items, excluded: pr.excluded, timeline: pr.timeline, terms: pr.terms, currency: pr.currency,
              total: Number(pr.total), advance_pct: pr.advance_pct, advance_amount: Number(pr.advance_amount), balance_note: pr.balance_note, valid_until: pr.valid_until }} />
        )}

        {pr && pr.status !== "draft" && (
          <ProposalDoc f={{ ...pr, total: Number(pr.total), advance_amount: Number(pr.advance_amount), prior_paid: Number(pr.prior_paid) }} party={party}
            meta={{ number: pr.number, version: pr.version, status: pr.status, date: pr.sent_at, accepted_at: pr.accepted_at, accepted_via: pr.accepted_via, accepted_name: pr.accepted_name }} />
        )}

        {all.length > 1 && (
          <section className="ca-card">
            <h2>History</h2>
            <div className="pe-versions">
              {all.map((v) => (
                <span key={v.id}>{proposalNo(v.number)} v{v.version} · {STATUS_LABEL[v.status]} · {fmtMoney(Number(v.total), v.currency)}{v.sent_at ? ` · sent ${fmtDate(v.sent_at)}` : ""}
                  {v.status !== "draft" && <> · <a href={`/portal/proposals/${v.id}/pdf`} target="_blank" rel="noreferrer">PDF</a></>}</span>
              ))}
            </div>
          </section>
        )}
      </div>
    </AdminShell>
  );
}
