"use server";

import { revalidatePath } from "next/cache";
import { FILE_MAX_BYTES, addFile, addMessage, currentClient, getProject } from "@/lib/portal";
import { getProjectForm, saveAnswers } from "@/lib/forms";
import { answerProblems, answersFrom, type Answers } from "@/lib/forms-core";
import { notifyStudio } from "@/lib/portal-notify";

export type FillState = { error?: string; ok?: string; problems?: Record<string, string>; at?: number } | null;

/** Save (draft) or submit a "Project details" form. Uploaded files go to the project's Files. */
export async function saveFormAnswersAction(_prev: FillState, fd: FormData): Promise<FillState> {
  const c = await currentClient();
  if (!c) return { error: "Your session ended. Log in again — your answers on this page are still here." };
  const f = await getProjectForm(String(fd.get("id") ?? ""));
  const p = f ? await getProject(f.project_id) : null;
  if (!f || !p || p.client_id !== c.id) return { error: "Form not found." };
  if (f.status !== "open") return { error: "This form was already sent. Message the studio if something needs changing." };
  const submit = fd.get("intent") === "submit";

  const answers: Answers = answersFrom(f.fields, (k) => String(fd.get(k) ?? "").trim(), (k) => fd.getAll(k).map(String));
  for (const q of f.fields.filter((x) => x.type === "file")) {
    const keep = fd.getAll(`keep_${q.id}`).map(String).filter((id) => (Array.isArray(f.answers[q.id]) ? (f.answers[q.id] as string[]) : []).includes(id));
    const added: string[] = [];
    for (const file of fd.getAll(`f_${q.id}`)) {
      if (!(file instanceof File) || file.size === 0) continue;
      if (file.size > FILE_MAX_BYTES) return { error: `“${file.name}” is bigger than 7 MB. Share big files as a Google Drive link instead.` };
      const row = await addFile(p.id, { name: file.name || "file", mime: file.type || "application/octet-stream", data: Buffer.from(await file.arrayBuffer()), by: "client" });
      added.push(row.id);
    }
    answers[q.id] = [...keep, ...added];
  }

  const problems = answerProblems(f.fields, answers, submit);
  const blocking = Object.fromEntries(Object.entries(problems).filter(([, m]) => submit || m !== "Please answer this."));
  if (Object.keys(blocking).length) {
    // keep what they typed (minus invalid values) so nothing is lost, then point at what's missing
    const ok = Object.fromEntries(Object.entries(answers).filter(([k]) => !blocking[k] || blocking[k] === "Please answer this."));
    await saveAnswers(f.id, ok, false);
    revalidatePath(`/portal/forms/${f.id}`);
    return { error: submit ? "A few answers need a look before you send it." : "Some answers need a look. The rest is saved.", problems: blocking, at: Date.now() };
  }
  await saveAnswers(f.id, answers, submit);
  if (submit) {
    await addMessage(p.id, "client", `I've filled in “${f.title}”.`, null).catch(() => {});
    await notifyStudio(c, p, "form", `“${f.title}” is filled in.`).catch(() => {});
  }
  revalidatePath(`/portal/forms/${f.id}`);
  revalidatePath(`/portal/p/${p.id}`);
  return { ok: submit ? "Sent to the studio. Thank you!" : "Saved. You can come back and finish any time.", at: Date.now() };
}
