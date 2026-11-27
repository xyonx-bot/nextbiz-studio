import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio, getClient, getProject, listFiles } from "@/lib/portal";
import { getProjectForm } from "@/lib/forms";
import { progress } from "@/lib/forms-core";
import { fmtDate } from "@/lib/proposals-core";
import { AdminShell } from "@/components/admin/shell";
import { FormAnswers } from "@/components/forms/answers";
import { formOpAction } from "../../../../../form-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Form answers — Studio Desk | NextBiz Studio" };

const SENT: Record<string, [string, boolean]> = {
  ok: ["Sent. The client got an email with a button to the form.", true],
  off: ["Sent without an email. It's in their portal's Forms tab.", true],
  failed: ["Sent, but the email didn't go out. It's in their portal; use “Get a login link” on the client page to share it.", false],
};

export default async function FormAnswersPage({ params, searchParams }: { params: Promise<{ id: string; pid: string; fid: string }>; searchParams: Promise<{ sent?: string }> }) {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const { id, pid, fid } = await params;
  const [c, p, f] = await Promise.all([getClient(id), getProject(pid), getProjectForm(fid)]);
  if (!c || !p || !f || p.client_id !== c.id || f.project_id !== p.id) notFound();
  const [leads, unread, files] = await Promise.all([countLeads(), countUnreadForStudio(), listFiles(p.id)]);
  const names = Object.fromEntries(files.map((x) => [x.id, x.name]));
  const pr = progress(f.fields, f.answers);
  const sent = SENT[(await searchParams).sent ?? ""];
  const hidden = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb={`Clients · ${c.name} · ${p.title}`} title={f.title}
      acts={<Link className="back" href={`/admin/clients/${c.id}/p/${p.id}`}>← {p.title}</Link>}>
      <div className="content ca-narrow">
        {sent && <p className={sent[1] ? "ca-ok" : "ca-err"} role="status">{sent[0]}</p>}
        <section className="ca-card">
          <div className="pe-status">
            <span className={`ca-tag ${f.status === "submitted" ? "ok" : ""}`}>{f.status === "submitted" ? `Submitted ${fmtDate(f.submitted_at)}` : "Waiting for the client"}</span>
            <small className="ca-sub">{pr.done} of {pr.total} answered · sent {fmtDate(f.sent_at)}{f.saved_at && f.status === "open" ? ` · last saved ${fmtDate(f.saved_at)}` : ""}</small>
          </div>
          <div className="ca-row">
            {f.status === "submitted" && <form action={formOpAction}>{hidden("id", f.id)}{hidden("op", "reopen")}<button className="ca-btn" type="submit" title="Let the client edit their answers again">Reopen for the client</button></form>}
            <form action={formOpAction}>{hidden("id", f.id)}{hidden("op", "delete")}<button className="ca-x" type="submit">Delete form</button></form>
          </div>
        </section>
        <section className="ca-card"><FormAnswers fields={f.fields} answers={f.answers} files={names} /></section>
      </div>
    </AdminShell>
  );
}
