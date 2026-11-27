import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { currentClient, getClient, getProject } from "@/lib/portal";
import { getProposal, markViewed } from "@/lib/proposals";
import { proposalPdf, pdfName } from "@/lib/proposal-pdf";

export const dynamic = "force-dynamic";

/** The proposal / agreement as a PDF — for the studio (any version, drafts too) or the client it belongs to (sent versions only). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pr = await getProposal(id);
  if (!pr) return new NextResponse("Not found", { status: 404 });
  const p = await getProject(pr.project_id);
  if (!p) return new NextResponse("Not found", { status: 404 });
  const admin = await isAuthenticated();
  if (!admin) {
    const me = await currentClient();
    if (!me || me.id !== p.client_id || pr.status === "draft" || pr.status === "withdrawn") return new NextResponse("Not found", { status: 404 });
    await markViewed(pr.id).catch(() => {});
  }
  const c = await getClient(p.client_id);
  const pdf = await proposalPdf(pr, { clientName: c?.name ?? "", business: c?.business ?? null, projectTitle: p.title });
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdfName(pr)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
