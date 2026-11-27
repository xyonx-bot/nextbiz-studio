"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAuthenticated } from "@/lib/auth";
import { getClient, getProject } from "@/lib/portal";
import { deleteProjectForm, getProjectForm, getTemplate, reopenForm, saveTemplate, setTemplateArchived } from "@/lib/forms";
import { cleanFields } from "@/lib/forms-core";
import { sendForm } from "@/lib/form-flow";

async function guard() { if (!(await isAuthenticated())) redirect("/admin/login"); }
const s = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const fieldsOf = (fd: FormData) => { try { return cleanFields(JSON.parse(String(fd.get("fields") ?? "[]"))); } catch { return []; } };

export type FormsState = { error?: string; ok?: string; at?: number } | null;

export async function saveTemplateAction(_prev: FormsState, fd: FormData): Promise<FormsState> {
  await guard();
  const name = s(fd, "name", 120), fields = fieldsOf(fd);
  if (!name) return { error: "Name the template." };
  if (fields.length === 0) return { error: "Add at least one question (choice questions need options)." };
  const id = await saveTemplate(s(fd, "id", 40) || null, { name, intro: s(fd, "intro", 2000), fields });
  revalidatePath("/admin/clients/forms");
  if (!s(fd, "id", 40)) redirect(`/admin/clients/forms/${id}?saved=1`);
  return { ok: "Saved.", at: Date.now() };
}

export async function archiveTemplateAction(fd: FormData) {
  await guard();
  const t = await getTemplate(s(fd, "id", 40));
  if (t) await setTemplateArchived(t.id, !t.archived);
  revalidatePath("/admin/clients/forms");
  redirect("/admin/clients/forms");
}

/** Send a form (from a template, edited for this client) to a project. */
export async function sendFormAction(_prev: FormsState, fd: FormData): Promise<FormsState> {
  await guard();
  const p = await getProject(s(fd, "project", 40));
  const c = p ? await getClient(p.client_id) : null;
  if (!p || !c) return { error: "Project not found." };
  const title = s(fd, "title", 160), fields = fieldsOf(fd);
  if (!title) return { error: "Give the form a title." };
  if (fields.length === 0) return { error: "Add at least one question." };
  const { form, mail } = await sendForm(p, c, { title, intro: s(fd, "intro", 2000), fields, templateId: s(fd, "template", 40) || null }, fd.get("notify") === "on");
  revalidatePath(`/admin/clients/${c.id}/p/${p.id}`);
  redirect(`/admin/clients/${c.id}/p/${p.id}/forms/${form.id}?sent=${mail ? (mail.ok ? "ok" : "failed") : "off"}`);
}

export async function formOpAction(fd: FormData) {
  await guard();
  const f = await getProjectForm(s(fd, "id", 40));
  const p = f ? await getProject(f.project_id) : null;
  if (!f || !p) return;
  const base = `/admin/clients/${p.client_id}/p/${p.id}`;
  const op = s(fd, "op", 20);
  if (op === "reopen") await reopenForm(f.id, p.id);
  if (op === "delete") { await deleteProjectForm(f.id, p.id); revalidatePath(base); redirect(base); }
  revalidatePath(`${base}/forms/${f.id}`);
}
