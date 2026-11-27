/** Sending a "Project details" form: the form row, a chat line, and the email with a button straight to it. Never throws on email. */
import { addMessage, type Client, type Project } from "./portal";
import { countForms, createProjectForm, getTemplate } from "./forms";
import { sendFormMail } from "./portal-notify";
import { getProposalSettings } from "./proposals";
import type { FormField, ProjectForm } from "./forms-core";

export async function sendForm(p: Project, c: Client, f: { title: string; intro: string; fields: FormField[]; templateId: string | null }, notify: boolean) {
  const form = await createProjectForm(p.id, f);
  await addMessage(p.id, "studio", `We need a few details from you: “${form.title}”. You'll find it in the Forms tab, and you can save it and finish later.`, null).catch(() => {});
  const mail = notify ? await sendFormMail(c, p, form) : null;
  return { form, mail };
}

/** After the advance is paid (or acceptance with no advance): send the default form once, if one is set in Onboarding settings. */
export async function autoSendForm(p: Project, c: Client): Promise<ProjectForm | null> {
  try {
    const s = await getProposalSettings();
    if (!s.autoFormTemplateId || (await countForms(p.id)) > 0) return null;
    const t = await getTemplate(s.autoFormTemplateId);
    if (!t || t.archived) return null;
    return (await sendForm(p, c, { title: t.name, intro: t.intro, fields: t.fields, templateId: t.id }, true)).form;
  } catch (e) {
    console.error("[forms] auto-send failed:", (e as Error).message);
    return null;
  }
}
