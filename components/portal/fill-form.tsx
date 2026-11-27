"use client";

import { useActionState, useRef } from "react";
import { saveFormAnswersAction, type FillState } from "@/app/portal/form-actions";
import type { Answers, FormField } from "@/lib/forms-core";

/** The client fills in a "Project details" form. Save as draft any time; Send checks required answers. */
export function FillForm({ id, fields, answers, files, locked }: { id: string; fields: FormField[]; answers: Answers; files: Record<string, string>; locked: boolean }) {
  const [state, act, busy] = useActionState<FillState, FormData>(saveFormAnswersAction, null);
  const bad = state?.problems ?? {};
  const intent = useRef<HTMLInputElement>(null); // which button was pressed (the submitter's value isn't sent with form actions)
  const str = (k: string) => (typeof answers[k] === "string" ? (answers[k] as string) : "");
  const arr = (k: string) => (Array.isArray(answers[k]) ? (answers[k] as string[]) : []);
  return (
    <form action={act} className="ca-card ca-form pf">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="intent" ref={intent} defaultValue="save" />
      <fieldset disabled={locked || busy} style={{ border: 0, padding: 0, margin: 0, display: "contents" }}>
        {fields.map((f) => {
          const name = `f_${f.id}`;
          return (
            <div key={f.id} className="pf-q" id={`q-${f.id}`}>
              <b>{f.label}{f.required && <em> *</em>}</b>
              {f.help && <small>{f.help}</small>}
              {f.type === "textarea" ? <textarea className="ca-in" name={name} rows={4} defaultValue={str(f.id)} aria-label={f.label} />
                : f.type === "choice" ? <div className="pf-opts">{f.options.map((o) => <label key={o} className="ca-check"><input type="radio" name={name} value={o} defaultChecked={str(f.id) === o} /> {o}</label>)}</div>
                : f.type === "multi" ? <div className="pf-opts">{f.options.map((o) => <label key={o} className="ca-check"><input type="checkbox" name={name} value={o} defaultChecked={arr(f.id).includes(o)} /> {o}</label>)}</div>
                : f.type === "file" ? (
                  <>
                    {arr(f.id).length > 0 && <div className="pf-files">{arr(f.id).map((fid) => <label key={fid} className="ca-check"><input type="checkbox" name={`keep_${f.id}`} value={fid} defaultChecked /> {files[fid] ?? "file"}</label>)}</div>}
                    <input className="ca-in" type="file" name={name} multiple aria-label={f.label} />
                  </>
                )
                : <input className="ca-in" name={name} aria-label={f.label} defaultValue={str(f.id)}
                    type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "date" ? "date" : f.type === "color" ? "text" : "text"}
                    inputMode={f.type === "phone" ? "tel" : f.type === "link" ? "url" : undefined}
                    placeholder={f.type === "link" ? "https://" : f.type === "color" ? "e.g. deep green, #1A6B3C" : undefined} />}
              {bad[f.id] && <p className="ca-err" role="alert">{bad[f.id]}</p>}
            </div>
          );
        })}
      </fieldset>
      {state?.error && <p className="ca-err" role="alert">{state.error}</p>}
      {state?.ok && <p className="ca-ok" role="status">{state.ok}</p>}
      {!locked && (
        <div className="pf-bar">
          <button className="ca-btn" type="submit" disabled={busy} onClick={() => { if (intent.current) intent.current.value = "save"; }}>{busy ? "Saving…" : "Save and finish later"}</button>
          <button className="ca-btn pri" type="submit" disabled={busy} onClick={() => { if (intent.current) intent.current.value = "submit"; }}>Send to the studio</button>
          <small className="ca-sub">Files: up to 7 MB each, a few at a time.</small>
        </div>
      )}
    </form>
  );
}
