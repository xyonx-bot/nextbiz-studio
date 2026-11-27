/** Read-only answers of a "Project details" form (admin view). Pure. */
import type { FormField, Answers } from "@/lib/forms-core";

export function FormAnswers({ fields, answers, files }: { fields: FormField[]; answers: Answers; files: Record<string, string> }) {
  return (
    <dl className="fa">
      {fields.map((f) => {
        const v = answers[f.id];
        const empty = v == null || (Array.isArray(v) ? v.length === 0 : !String(v).trim());
        return (
          <div key={f.id}>
            <dt>{f.label}{f.required && <small> · required</small>}</dt>
            <dd>
              {empty ? <span className="fa-empty">No answer</span>
                : f.type === "file" ? (Array.isArray(v) ? v : [v]).map((id) => <a key={id} className="ca-file" href={`/portal/files/${id}`} target="_blank" rel="noreferrer">📄 {files[id] ?? "file"}</a>)
                : f.type === "multi" ? (v as string[]).join(" · ")
                : f.type === "link" ? <a href={/^https?:/i.test(String(v)) ? String(v) : `https://${v}`} target="_blank" rel="noreferrer">{String(v)}</a>
                : f.type === "color" ? <><span className="fa-swatch" style={{ background: String(v) }} /> {String(v)}</>
                : <span className="fa-text">{String(v)}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
