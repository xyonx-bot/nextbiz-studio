"use client";

import { useActionState } from "react";
import { saveTemplateAction, sendFormAction, type FormsState } from "@/app/admin/clients/form-actions";
import { FormBuilder } from "@/components/admin/form-builder";
import type { FormField } from "@/lib/forms-core";

const Msg = ({ s }: { s: FormsState }) => (s?.error ? <p className="ca-err" role="alert">{s.error}</p> : s?.ok ? <p className="ca-ok" role="status">{s.ok}</p> : null);

export function TemplateForm({ id, name, intro, fields }: { id: string | null; name: string; intro: string; fields: FormField[] }) {
  const [state, act, busy] = useActionState<FormsState, FormData>(saveTemplateAction, null);
  return (
    <form action={act} className="ca-card ca-form">
      {id && <input type="hidden" name="id" value={id} />}
      <label className="ca-f"><span>Template name</span><input name="name" defaultValue={name} required placeholder="e.g. Website or online store" /></label>
      <label className="ca-f"><span>Intro <small>shown at the top of the form</small></span><textarea name="intro" rows={2} defaultValue={intro} /></label>
      <FormBuilder initial={fields} />
      <Msg s={state} />
      <div className="ca-row"><button className="ca-btn pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Save template"}</button></div>
    </form>
  );
}

export function SendFormForm({ projectId, templateId, title, intro, fields, email }: { projectId: string; templateId: string | null; title: string; intro: string; fields: FormField[]; email: string }) {
  const [state, act, busy] = useActionState<FormsState, FormData>(sendFormAction, null);
  return (
    <form action={act} className="ca-card ca-form">
      <input type="hidden" name="project" value={projectId} />
      {templateId && <input type="hidden" name="template" value={templateId} />}
      <label className="ca-f"><span>Form title</span><input name="title" defaultValue={title} required /></label>
      <label className="ca-f"><span>Intro</span><textarea name="intro" rows={2} defaultValue={intro} /></label>
      <FormBuilder initial={fields} />
      <label className="ca-check"><input type="checkbox" name="notify" defaultChecked /> Email the client ({email})</label>
      <Msg s={state} />
      <div className="ca-row"><button className="ca-btn pri" type="submit" disabled={busy}>{busy ? "Sending…" : "Send form"}</button></div>
      <p className="ca-sub">Changes here only apply to this client. The template stays as it is.</p>
    </form>
  );
}
