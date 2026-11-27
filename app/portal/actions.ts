"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  FILE_MAX_BYTES, addClientContact, addFile, addLink, addMessage, checkPassword, currentClient, endClientSession, getClientByLogin, getProject,
  issueLoginCode, setClientPassword, startClientSession, verifyLoginCode, verifyPasswordLogin,
} from "@/lib/portal";
import { notifyStudio, sendLoginCode } from "@/lib/portal-notify";
import { fmtPhone, looksLikeEmail, normPhone } from "@/lib/phone";
import { sendWaLoginCode, waOn } from "@/lib/whatsapp";

export type LoginState = { step: "email" | "code"; email?: string; error?: string; note?: string; via?: "email" | "whatsapp" } | null;

/* simple per-process limiter: 10 login tries per IP per 10 minutes */
const hits = new Map<string, number[]>();
async function limited(scope: string): Promise<boolean> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const key = `${scope}:${ip}`, now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 600_000);
  list.push(now); hits.set(key, list);
  return list.length > 10;
}
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 160;

/**
 * Step 1: email or WhatsApp number → a 6-digit code (email: free; WhatsApp: paid, so capped per client/day and per month).
 * Answers the same whether or not they're a client, so the form never reveals who is one.
 */
export async function requestCodeAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const login = String(fd.get("email") ?? "").trim();
  const isEmail = looksLikeEmail(login);
  const e164 = isEmail ? null : normPhone(login);
  if (isEmail ? !validEmail(login) : !e164) return { step: "email", email: login, error: isEmail ? "That email doesn't look right." : "That number doesn't look right. Indian numbers: 10 digits. Others: start with + and the country code." };
  if (await limited("code")) return { step: "email", email: login, error: "Too many tries. Wait a few minutes, or ask the studio for a login link." };
  if (!isEmail && !(await waOn())) return { step: "email", email: login, error: "Login by WhatsApp isn't available right now. Use your email, or ask us for a login link." };
  const c = await getClientByLogin(login);
  if (c && c.portal_enabled) {
    const code = await issueLoginCode(c.id);
    if (code && isEmail) await sendLoginCode(c, code);
    if (code && !isEmail) {
      const r = await sendWaLoginCode(c.id, e164!, code);
      if (!r.ok && "limit" in r) return { step: "email", email: login, error: `You've asked for a lot of codes today.${c.email ? " Use your email instead," : ""} Try again tomorrow, or ask us for a login link.` };
    }
  }
  const shown = isEmail ? login : fmtPhone(e164);
  return { step: "code", email: login, via: isEmail ? "email" : "whatsapp", note: `If ${shown} has a portal, a 6-digit code is on its way${isEmail ? "" : " on WhatsApp"}. It works for 15 minutes.` };
}

/** Step 2: the code. */
export async function verifyCodeAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const email = String(fd.get("email") ?? "").trim();
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  if (await limited("verify")) return { step: "code", email, error: "Too many tries. Wait a few minutes, or ask the studio for a login link." };
  const c = await verifyLoginCode(email, code);
  if (!c) return { step: "code", email, error: "That code didn't work. Check it, or send a new one." };
  await startClientSession(c.id);
  redirect("/portal");
}

export async function passwordLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const email = String(fd.get("email") ?? "").trim();
  const pw = String(fd.get("password") ?? "");
  if (await limited("pw")) return { step: "email", email, error: "Too many tries. Wait a few minutes, or use a code." };
  const c = email && pw ? await verifyPasswordLogin(email, pw) : null;
  if (!c) return { step: "email", email, error: "That login or password didn't match. You can log in with a code instead." };
  await startClientSession(c.id);
  redirect("/portal");
}

export async function logoutClientAction() {
  await endClientSession();
  redirect("/portal/login");
}

export type PwState = { ok?: boolean; error?: string } | null;
export async function setPasswordAction(_prev: PwState, fd: FormData): Promise<PwState> {
  const c = await currentClient();
  if (!c) redirect("/portal/login");
  const pw = String(fd.get("password") ?? ""), again = String(fd.get("again") ?? ""), old = String(fd.get("current") ?? "");
  if (fd.get("remove") === "1") { await setClientPassword(c.id, null); revalidatePath("/portal/account"); return { ok: true }; }
  if (pw.length < 8) return { error: "Use at least 8 characters." };
  if (pw !== again) return { error: "The two passwords don't match." };
  if (c.has_password) {
    const full = await getClientByLogin(c.email ?? c.phone_e164 ?? "");
    if (!full?.password_hash || !(await checkPassword(old, full.password_hash))) return { error: "Your current password isn't right." };
  }
  await setClientPassword(c.id, pw);
  revalidatePath("/portal/account");
  return { ok: true };
}

/** The client's own project, or null — every write checks ownership through this. */
async function ownProject(projectId: string) {
  const c = await currentClient();
  if (!c) redirect("/portal/login");
  const p = await getProject(projectId);
  return p && p.client_id === c.id ? { c, p } : null;
}

async function fileFrom(fd: FormData, key = "file"): Promise<{ name: string; mime: string; data: Buffer } | "too-big" | null> {
  const f = fd.get(key);
  if (!(f instanceof File) || f.size === 0) return null;
  if (f.size > FILE_MAX_BYTES) return "too-big";
  return { name: f.name || "file", mime: f.type || "application/octet-stream", data: Buffer.from(await f.arrayBuffer()) };
}

export type PostState = { ok?: boolean; error?: string; at?: number } | null;

export async function sendMessageAction(_prev: PostState, fd: FormData): Promise<PostState> {
  const own = await ownProject(String(fd.get("project") ?? ""));
  if (!own) return { error: "That project isn't available." };
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  const file = await fileFrom(fd);
  if (file === "too-big") return { error: "That file is over 7 MB. Share a link to it instead (Google Drive, Dropbox…)." };
  if (!body && !file) return { error: "Write a message or attach a file." };
  const saved = file ? await addFile(own.p.id, { ...file, by: "client" }) : null;
  await addMessage(own.p.id, "client", body || `Sent a file: ${saved!.name}`, saved?.id ?? null);
  await notifyStudio(own.c, own.p, "message", body || `File: ${saved!.name}`);
  revalidatePath(`/portal/p/${own.p.id}`);
  return { ok: true, at: Date.now() };
}

export async function uploadFileAction(_prev: PostState, fd: FormData): Promise<PostState> {
  const own = await ownProject(String(fd.get("project") ?? ""));
  if (!own) return { error: "That project isn't available." };
  const url = String(fd.get("url") ?? "").trim();
  if (url) {
    if (!/^https:\/\/\S+$/i.test(url) || url.length > 1000) return { error: "Links need to start with https://" };
    const name = String(fd.get("name") ?? "").trim() || url.replace(/^https:\/\//, "").slice(0, 60);
    await addLink(own.p.id, name, url, "client");
    await notifyStudio(own.c, own.p, "file", `Link: ${name} — ${url}`);
  } else {
    const file = await fileFrom(fd);
    if (file === "too-big") return { error: "That file is over 7 MB. Add it as a link instead." };
    if (!file) return { error: "Choose a file, or paste a link." };
    const saved = await addFile(own.p.id, { ...file, by: "client" });
    await notifyStudio(own.c, own.p, "file", saved.name);
  }
  revalidatePath(`/portal/p/${own.p.id}`);
  return { ok: true, at: Date.now() };
}

export type ContactState = { ok?: string; error?: string; at?: number } | null;
/** The client adds a missing email or WhatsApp number (never changes an existing one — the studio does that). */
export async function addContactAction(_prev: ContactState, fd: FormData): Promise<ContactState> {
  const c = await currentClient();
  if (!c) redirect("/portal/login");
  const email = String(fd.get("email") ?? "").trim(), phone = String(fd.get("phone") ?? "").trim();
  if (!email && !phone) return { error: "Add an email or a WhatsApp number." };
  if (email && (c.email || !validEmail(email))) return { error: c.email ? "You already have an email on file. Message us to change it." : "That email doesn't look right." };
  const e164 = phone ? normPhone(phone) : null;
  if (phone && (c.phone_e164 || !e164)) return { error: c.phone_e164 ? "You already have a number on file. Message us to change it." : "That number doesn't look right. Indian numbers: 10 digits. Others: start with + and the country code." };
  if (email && (await getClientByLogin(email))) return { error: "That email is already used by another account. Message us and we'll sort it out." };
  if (e164 && (await getClientByLogin(e164))) return { error: "That number is already used by another account. Message us and we'll sort it out." };
  await addClientContact(c.id, { email: email || null, e164 });
  revalidatePath("/portal", "layout");
  return { ok: "Saved. Thank you!", at: Date.now() };
}
