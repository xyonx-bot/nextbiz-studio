import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentClient, getProject, listFiles, listProjects, unreadFor } from "@/lib/portal";
import { listPayments } from "@/lib/payments";
import { getProjectForm, listProjectForms } from "@/lib/forms";
import { clientProposal } from "@/lib/proposals";
import { PortalShell } from "@/components/portal/shell";
import { FillForm } from "@/components/portal/fill-form";

export const dynamic = "force-dynamic";

export default async function FillFormPage({ params }: { params: Promise<{ fid: string }> }) {
  const c = await currentClient();
  if (!c) redirect("/portal/login");
  const f = await getProjectForm((await params).fid);
  const p = f ? await getProject(f.project_id) : null;
  if (!f || !p || p.client_id !== c.id) notFound();
  const [projects, forms, files, unread, payments, proposal] = await Promise.all([
    listProjects(c.id), listProjectForms(p.id), listFiles(p.id), unreadFor(p.id, "client"), listPayments(p.id), clientProposal(p.id),
  ]);
  const names = Object.fromEntries(files.map((x) => [x.id, x.name]));
  const locked = f.status !== "open";
  return (
    <PortalShell client={c} projects={projects} project={p} current="forms" crumb={`Portal / ${p.title}`} title={f.title}
      proposalLabel={proposal ? (proposal.status === "accepted" ? "Agreement" : "Proposal") : null}
      formsOpen={forms.filter((x) => x.status === "open").length}
      counts={{ unread, due: payments.filter((x) => x.status === "requested").length }}
      acts={<Link className="ca-btn" href={`/portal/p/${p.id}?tab=forms`}>All forms</Link>}>
      <div className="content pui-content">
        {f.intro && <p className="pui-note">{f.intro}</p>}
        {locked && <p className="ca-ok" role="status">You sent this form to the studio. Need to change something? Message us and we&apos;ll reopen it.</p>}
        <FillForm id={f.id} fields={f.fields} answers={f.answers} files={names} locked={locked} />
      </div>
    </PortalShell>
  );
}
