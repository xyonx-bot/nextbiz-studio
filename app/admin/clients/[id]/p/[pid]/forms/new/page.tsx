import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio, getClient, getProject, reachLabel } from "@/lib/portal";
import { getTemplate, listTemplates } from "@/lib/forms";
import { AdminShell } from "@/components/admin/shell";
import { SendFormForm } from "@/components/admin/form-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Send a form — Studio Desk | NextBiz Studio" };

export default async function SendFormPage({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ template?: string }> }) {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const { id, pid } = await params;
  const [c, p] = await Promise.all([getClient(id), getProject(pid)]);
  if (!c || !p || p.client_id !== c.id) notFound();
  const tid = (await searchParams).template ?? "";
  const [leads, unread, templates, t] = await Promise.all([countLeads(), countUnreadForStudio(), listTemplates(), tid ? getTemplate(tid) : Promise.resolve(null)]);
  const base = `/admin/clients/${c.id}/p/${p.id}`;
  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb={`Clients · ${c.name} · ${p.title}`} title="Send a form"
      acts={<Link className="back" href={base}>← {p.title}</Link>}>
      <div className="content ca-narrow">
        <section className="ca-card">
          <h2>Start from</h2>
          <div className="ca-row">
            {templates.map((x) => <Link key={x.id} className={`ca-btn${x.id === t?.id ? " pri" : ""}`} href={`${base}/forms/new?template=${x.id}`}>{x.name}</Link>)}
            <Link className={`ca-btn${!t ? " pri" : ""}`} href={`${base}/forms/new`}>Blank</Link>
          </div>
          <p className="ca-sub">Edit templates in <Link href="/admin/clients/forms">Clients → Forms</Link>.</p>
        </section>
        <SendFormForm key={t?.id ?? "blank"} projectId={p.id} templateId={t?.id ?? null} title={t?.name ?? "Project details"} intro={t?.intro ?? ""} fields={t?.fields ?? []} email={reachLabel(c)} />
      </div>
    </AdminShell>
  );
}
