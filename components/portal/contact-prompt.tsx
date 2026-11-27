"use client";

import { useActionState } from "react";
import { addContactAction, type ContactState } from "@/app/portal/actions";

/**
 * Asks for what's missing: phone-only clients for an email (agreement copies, invoices, receipts — and free login codes);
 * email-only clients for a WhatsApp number (optional, for the important updates).
 */
export function ContactPrompt({ need }: { need: "email" | "phone" }) {
  const [state, act, busy] = useActionState<ContactState, FormData>(addContactAction, null);
  if (state?.ok) return <p className="ca-ok" role="status">{state.ok}</p>;
  return (
    <form action={act} className={`ca-card ca-form pui-contact${need === "email" ? " pui-hot" : ""}`}>
      <h2>{need === "email" ? "Add your email" : "Add your WhatsApp number (optional)"}</h2>
      <p className="ca-sub">{need === "email"
        ? "We send your agreement, invoices and payment receipts by email, and email login codes are instant."
        : "We'll message you on WhatsApp only for the important things: your proposal, payments and when we need something from you."}</p>
      <div className="ca-row">
        {need === "email"
          ? <input className="ca-in" name="email" type="email" required placeholder="you@business.com" aria-label="Your email" autoComplete="email" />
          : <input className="ca-in" name="phone" type="tel" required placeholder="98765 43210" aria-label="Your WhatsApp number" autoComplete="tel" />}
        <button className="ca-btn pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
      {state?.error && <p className="ca-err" role="alert">{state.error}</p>}
    </form>
  );
}
