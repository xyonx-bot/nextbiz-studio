import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isAuthenticated } from "@/lib/auth";
import { countLeads } from "@/lib/db";
import { countUnreadForStudio } from "@/lib/portal";
import { getTemplate } from "@/lib/forms";
import { AdminShell } from "@/components/admin/shell";
import { TemplateForm } from "@/components/admin/form-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Form template — Studio Desk | NextBiz Studio" };

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ tid: string }>; searchParams: Promise<{ saved?: string }> }) {
  if (!(await isAuthenticated())) redirect("/admin/login");
  const { tid } = await params;
  const t = tid === "new" ? null : await getTemplate(tid);
  if (tid !== "new" && !t) notFound();
  const [leads, unread] = await Promise.all([countLeads(), countUnreadForStudio()]);
  return (
    <AdminShell leadCount={leads} current="clients" clientUnread={unread} crumb="Clients · Forms" title={t ? t.name : "New template"}
      acts={<Link className="back" href="/admin/clients/forms">← Forms</Link>}>
      <div className="content ca-narrow">
        {(await searchParams).saved && <p className="ca-ok" role="status">Saved.</p>}
        <TemplateForm id={t?.id ?? null} name={t?.name ?? ""} intro={t?.intro ?? ""} fields={t?.fields ?? []} />
      </div>
    </AdminShell>
  );
}
