/** "Project details" forms — DB side (db/migrations/014-forms.sql). Rules: lib/forms-core.ts. */
import { getPool } from "./db";
import { cleanFields, type Answers, type FormField, type FormTemplate, type ProjectForm } from "./forms-core";

const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const TCOLS = `id, name, COALESCE(intro, '') AS intro, fields, archived, updated_at`;
const FCOLS = `id, project_id, template_id, title, COALESCE(intro, '') AS intro, fields, answers, status, sent_at, saved_at, submitted_at`;

/* ── templates ── */
export async function listTemplates(includeArchived = false): Promise<FormTemplate[]> {
  const { rows } = await getPool().query(`SELECT ${TCOLS} FROM form_templates ${includeArchived ? "" : "WHERE NOT archived"} ORDER BY archived, name`);
  return rows;
}
export async function getTemplate(id: string): Promise<FormTemplate | null> {
  if (!isId(id)) return null;
  const { rows } = await getPool().query(`SELECT ${TCOLS} FROM form_templates WHERE id = $1`, [id]);
  return rows[0] ?? null;
}
export async function saveTemplate(id: string | null, t: { name: string; intro: string; fields: FormField[] }): Promise<string> {
  const fields = JSON.stringify(cleanFields(t.fields));
  if (id && isId(id)) {
    await getPool().query(`UPDATE form_templates SET name = $2, intro = $3, fields = $4, updated_at = now() WHERE id = $1`, [id, t.name, t.intro, fields]);
    return id;
  }
  const { rows } = await getPool().query(`INSERT INTO form_templates (name, intro, fields) VALUES ($1, $2, $3) RETURNING id`, [t.name, t.intro, fields]);
  return rows[0].id;
}
export async function setTemplateArchived(id: string, archived: boolean) {
  await getPool().query(`UPDATE form_templates SET archived = $2, updated_at = now() WHERE id = $1`, [id, archived]);
}

/* ── forms sent to a project ── */
export async function listProjectForms(projectId: string): Promise<ProjectForm[]> {
  const { rows } = await getPool().query(`SELECT ${FCOLS} FROM project_forms WHERE project_id = $1 ORDER BY sent_at DESC`, [projectId]);
  return rows;
}
export async function getProjectForm(id: string): Promise<ProjectForm | null> {
  if (!isId(id)) return null;
  const { rows } = await getPool().query(`SELECT ${FCOLS} FROM project_forms WHERE id = $1`, [id]);
  return rows[0] ?? null;
}
export async function createProjectForm(projectId: string, f: { title: string; intro: string; fields: FormField[]; templateId: string | null }): Promise<ProjectForm> {
  const { rows } = await getPool().query(
    `INSERT INTO project_forms (project_id, template_id, title, intro, fields) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [projectId, f.templateId && isId(f.templateId) ? f.templateId : null, f.title, f.intro, JSON.stringify(cleanFields(f.fields))]);
  return (await getProjectForm(rows[0].id))!;
}
/** Save answers (merging over what's there). Only while open. */
export async function saveAnswers(id: string, answers: Answers, submit: boolean): Promise<boolean> {
  const r = await getPool().query(
    `UPDATE project_forms SET answers = answers || $2::jsonb, saved_at = now(),
            status = CASE WHEN $3 THEN 'submitted' ELSE status END, submitted_at = CASE WHEN $3 THEN now() ELSE submitted_at END
      WHERE id = $1 AND status = 'open'`, [id, JSON.stringify(answers), submit]);
  return (r.rowCount ?? 0) > 0;
}
export async function reopenForm(id: string, projectId: string) {
  await getPool().query(`UPDATE project_forms SET status = 'open', submitted_at = NULL WHERE id = $1 AND project_id = $2`, [id, projectId]);
}
export async function deleteProjectForm(id: string, projectId: string) {
  await getPool().query(`DELETE FROM project_forms WHERE id = $1 AND project_id = $2`, [id, projectId]);
}
export async function countForms(projectId: string): Promise<number> {
  const { rows } = await getPool().query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM project_forms WHERE project_id = $1`, [projectId]);
  return rows[0]?.n ?? 0;
}
