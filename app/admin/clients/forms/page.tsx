import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio } from "@/lib/portal";
import { listTemplates } from "@/lib/forms";
import { AdminShell } from "@/components/admin/shell";
import { archiveTemplateAction } from "../form-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forms — Studio Desk | NextBiz Studio" };

export default async function FormTemplatesPage() {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const [leads, unread, templates] = await Promise.all([countLeads(), countUnreadForStudio(), listTemplates(true)]);
  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb="Clients · Forms" title="Project details forms"
      acts={<><Link className="back" href="/admin/clients">← Clients</Link><Link className="action" href="/admin/clients/forms/new">+ New template</Link></>}>
      <div className="content">
        <section className="ca-card">
          <p className="ca-sub">Templates for collecting what you need from a client: logo, photos, colours, content, links. Send one from a client&apos;s project (you can tweak the questions for that client), or set one to go out automatically once the advance is paid in <Link href="/admin/clients/settings">Onboarding settings</Link>.</p>
          <div className="ca-tablewrap"><table className="ca-table">
            <thead><tr><th>Template</th><th>Questions</th><th /></tr></thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id} className={t.archived ? "off" : ""}>
                  <td><Link href={`/admin/clients/forms/${t.id}`}><b>{t.name}</b></Link>{t.archived && <small>Archived</small>}</td>
                  <td>{t.fields.length}</td>
                  <td><form action={archiveTemplateAction}><input type="hidden" name="id" value={t.id} /><button className="ca-x" type="submit">{t.archived ? "Restore" : "Archive"}</button></form></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      </div>
    </AdminShell>
  );
}
