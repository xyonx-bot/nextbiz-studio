"use client";

import { useState } from "react";
import { FIELD_TYPES, hasOptions, type FieldType, type FormField } from "@/lib/forms-core";

type Row = { id: string; label: string; type: FieldType; help: string; required: boolean; options: string };
const toRow = (f: FormField): Row => ({ id: f.id, label: f.label, type: f.type, help: f.help, required: f.required, options: f.options.join("\n") });
const blank = (): Row => ({ id: "", label: "", type: "text", help: "", required: false, options: "" });

/** Question list editor. Writes the cleaned list to a hidden "fields" input (JSON) for the surrounding form. */
export function FormBuilder({ initial }: { initial: FormField[] }) {
  const [rows, setRows] = useState<Row[]>(initial.length ? initial.map(toRow) : [blank()]);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => setRows((r) => { const n = [...r]; const j = i + d; if (j < 0 || j >= n.length) return r; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const json = JSON.stringify(rows.filter((r) => r.label.trim()).map((r) => ({ ...r, options: r.options.split("\n").map((x) => x.trim()).filter(Boolean) })));
  return (
    <div className="ca-f fb">
      <span>Questions</span>
      <input type="hidden" name="fields" value={json} />
      {rows.map((r, i) => (
        <div key={i} className="pe-item">
          <div className="ca-row">
            <input className="ca-in" aria-label={`Question ${i + 1}`} placeholder="Question, e.g. Your logo" value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
            <select className="ca-in fb-type" aria-label={`Answer type for question ${i + 1}`} value={r.type} onChange={(e) => set(i, { type: e.target.value as FieldType })}>
              {FIELD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <input className="ca-in" aria-label={`Help text for question ${i + 1}`} placeholder="Help text (optional)" value={r.help} onChange={(e) => set(i, { help: e.target.value })} />
          {hasOptions(r.type) && <textarea className="ca-in" rows={3} aria-label={`Options for question ${i + 1}`} placeholder={"Options, one per line"} value={r.options} onChange={(e) => set(i, { options: e.target.value })} />}
          <div className="ca-row">
            <label className="ca-check"><input type="checkbox" checked={r.required} onChange={(e) => set(i, { required: e.target.checked })} /> Required</label>
            <button type="button" className="ca-x" onClick={() => move(i, -1)} disabled={i === 0}>↑ Up</button>
            <button type="button" className="ca-x" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>↓ Down</button>
            <button type="button" className="ca-x" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [blank()]))}>Remove</button>
          </div>
        </div>
      ))}
      <div className="ca-row"><button type="button" className="ca-btn" onClick={() => setRows((r) => [...r, blank()])}>+ Add question</button></div>
      <small>Never ask for passwords here. File uploads take up to 7 MB per file; for more, add a “Link” question for a Google Drive folder.</small>
    </div>
  );
}
