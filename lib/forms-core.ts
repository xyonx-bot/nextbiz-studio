/**
 * "Project details" forms — pure model (admin builder, portal form, server checks). DB side: lib/forms.ts.
 */
export const FIELD_TYPES = [
  { id: "text", label: "Short answer" },
  { id: "textarea", label: "Long answer" },
  { id: "choice", label: "One choice" },
  { id: "multi", label: "Several choices" },
  { id: "file", label: "File upload" },
  { id: "link", label: "Link" },
  { id: "email", label: "Email" },
  { id: "phone", label: "Phone" },
  { id: "date", label: "Date" },
  { id: "color", label: "Colour" },
] as const;
export type FieldType = (typeof FIELD_TYPES)[number]["id"];
export const isFieldType = (v: string): v is FieldType => FIELD_TYPES.some((t) => t.id === v);
export const hasOptions = (t: FieldType) => t === "choice" || t === "multi";

export interface FormField { id: string; label: string; type: FieldType; help: string; required: boolean; options: string[] }
export type Answers = Record<string, string | string[]>;

export interface FormTemplate { id: string; name: string; intro: string; fields: FormField[]; archived: boolean; updated_at: string }
export interface ProjectForm {
  id: string; project_id: string; template_id: string | null; title: string; intro: string; fields: FormField[]; answers: Answers;
  status: "open" | "submitted"; sent_at: string; saved_at: string | null; submitted_at: string | null;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "q";

/** Clean a builder's field list: labels required, unique ids, options only where they make sense. */
export function cleanFields(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: FormField[] = [];
  for (const r of raw.slice(0, 60)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const label = String(o.label ?? "").trim().slice(0, 200);
    if (!label) continue;
    const type: FieldType = isFieldType(String(o.type)) ? (String(o.type) as FieldType) : "text";
    let id = slug(String(o.id ?? "") || label);
    for (let n = 2; seen.has(id); n++) id = `${slug(label)}-${n}`;
    seen.add(id);
    const options = hasOptions(type) && Array.isArray(o.options)
      ? [...new Set(o.options.map((x) => String(x).trim().slice(0, 120)).filter(Boolean))].slice(0, 30) : [];
    if (hasOptions(type) && options.length === 0) continue; // a choice with nothing to choose
    out.push({ id, label, type, help: String(o.help ?? "").trim().slice(0, 300), required: o.required === true, options });
  }
  return out;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Check answers on submit. Returns { fieldId: problem } (empty = fine). Drafts skip "required". */
export function answerProblems(fields: FormField[], a: Answers, submitting: boolean): Record<string, string> {
  const bad: Record<string, string> = {};
  for (const f of fields) {
    const v = a[f.id];
    const empty = v == null || (Array.isArray(v) ? v.length === 0 : !String(v).trim());
    if (empty) { if (submitting && f.required) bad[f.id] = "Please answer this."; continue; }
    const one = Array.isArray(v) ? "" : String(v).trim();
    if (f.type === "email" && !EMAIL.test(one)) bad[f.id] = "That doesn't look like an email address.";
    if (f.type === "link" && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/i.test(one)) bad[f.id] = "That doesn't look like a link.";
    if (f.type === "phone" && one.replace(/\D/g, "").length < 7) bad[f.id] = "That doesn't look like a phone number.";
    if (f.type === "choice" && !f.options.includes(one)) bad[f.id] = "Pick one of the options.";
    if (f.type === "multi" && Array.isArray(v) && v.some((x) => !f.options.includes(x))) bad[f.id] = "Pick from the options.";
  }
  return bad;
}

/** Read answers out of a submitted form (file fields are handled by the caller). */
export function answersFrom(fields: FormField[], get: (k: string) => string, getAll: (k: string) => string[]): Answers {
  const a: Answers = {};
  for (const f of fields) {
    if (f.type === "file") continue;
    if (f.type === "multi") a[f.id] = getAll(`f_${f.id}`).map((x) => x.slice(0, 120));
    else a[f.id] = get(`f_${f.id}`).slice(0, f.type === "textarea" ? 5000 : 500);
  }
  return a;
}

export const progress = (fields: FormField[], a: Answers) => {
  const done = fields.filter((f) => { const v = a[f.id]; return v != null && (Array.isArray(v) ? v.length > 0 : String(v).trim() !== ""); }).length;
  return { done, total: fields.length };
};
