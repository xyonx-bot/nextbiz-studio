/** Phone numbers — pure. Stored as E.164 digits without the "+" (e.g. 919876543210), the form WhatsApp's API wants. */

/** "98765 43210", "+91-98765-43210", "09876543210" → "919876543210". Other countries need the + and country code. Null if it can't be a number. */
export function normPhone(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const plus = s.startsWith("+") || s.startsWith("00");
  let d = s.replace(/\D/g, "");
  if (s.startsWith("00")) d = d.slice(2);
  if (!plus) {
    d = d.replace(/^0+/, "");
    if (d.length === 10 && /^[6-9]/.test(d)) return `91${d}`;   // Indian mobile
    if (d.length === 12 && d.startsWith("91") && /^[6-9]/.test(d.slice(2))) return d;
    return null;
  }
  return d.length >= 8 && d.length <= 15 && !d.startsWith("0") ? d : null;
}

/** "919876543210" → "+91 98765 43210" */
export function fmtPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  return e164.startsWith("91") && e164.length === 12 ? `+91 ${e164.slice(2, 7)} ${e164.slice(7)}` : `+${e164}`;
}

export const looksLikeEmail = (v: string) => v.includes("@");
