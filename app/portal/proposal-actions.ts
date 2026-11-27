"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addMessage, currentClient, getProject, hashToken } from "@/lib/portal";
import { acceptByClient, addComment, getProposal } from "@/lib/proposals";
import { afterAccepted } from "@/lib/proposal-flow";
import { notifyStudio } from "@/lib/portal-notify";
import { proposalNo } from "@/lib/proposals-core";

export type ProposalFormState = { error?: string; ok?: string; at?: number } | null;
const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

/** The signed-in client's own sent proposal, or null. */
async function mine(id: string) {
  const c = await currentClient();
  if (!c) return null;
  const pr = await getProposal(id);
  if (!pr || pr.status !== "sent") return null;
  const p = await getProject(pr.project_id);
  if (!p || p.client_id !== c.id) return null;
  return { c, pr, p };
}

/** Review mode: the client types their name and ticks the box. Saves who, when and a hashed IP. */
export async function acceptProposalAction(_prev: ProposalFormState, fd: FormData): Promise<ProposalFormState> {
  const ctx = await mine(s(fd, "id", 40));
  if (!ctx) return { error: "This proposal can't be accepted any more. Refresh the page." };
  const name = s(fd, "name", 120);
  if (name.length < 2) return { error: "Type your full name to accept." };
  if (fd.get("agree") !== "on") return { error: "Tick the box to confirm you accept the proposal and its terms." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "").split(",")[0].trim();
  const done = await acceptByClient(ctx.pr.id, name, ip ? hashToken(`ip:${ip}`) : null);
  if (!done) return { error: "This proposal can't be accepted any more. Refresh the page." };
  await afterAccepted(done, ctx.p, ctx.c, "client");
  revalidatePath(`/portal/p/${ctx.p.id}`);
  redirect(`/portal/p/${ctx.p.id}?tab=proposal&accepted=1`); // the accept form goes away once it's accepted
}

/** Review mode: "Ask for changes" — lands on the proposal (admin), in the chat, and pings the studio. */
export async function requestChangesAction(_prev: ProposalFormState, fd: FormData): Promise<ProposalFormState> {
  const ctx = await mine(s(fd, "id", 40));
  if (!ctx) return { error: "This proposal can't be changed any more. Refresh the page." };
  const body = s(fd, "body", 3000);
  if (body.length < 3) return { error: "Tell us what you'd like to change." };
  await addComment(ctx.pr.id, "client", body);
  await addMessage(ctx.p.id, "client", `Changes requested on ${proposalNo(ctx.pr.number)}: ${body}`, null).catch(() => {});
  await notifyStudio(ctx.c, ctx.p, "changes", body).catch(() => {});
  revalidatePath(`/portal/p/${ctx.p.id}`);
  return { ok: "Sent. We'll update the proposal and let you know.", at: Date.now() };
}
