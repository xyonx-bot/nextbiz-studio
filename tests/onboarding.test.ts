import { describe, expect, it } from "vitest";
import { fmtPhone, looksLikeEmail, normPhone } from "@/lib/phone";
import { answerProblems, answersFrom, cleanFields, progress, type FormField } from "@/lib/forms-core";
import { WA_DEFAULTS, WA_KINDS, WA_TEMPLATES, mergeWa } from "@/lib/whatsapp";

describe("phone numbers", () => {
  it("normalises Indian mobiles however they're typed", () => {
    for (const v of ["9876543210", "98765 43210", "+91 98765 43210", "+91-98765-43210", "09876543210", "919876543210", "0091 98765 43210"]) {
      expect(normPhone(v), v).toBe("919876543210");
    }
  });
  it("needs + for other countries and rejects junk", () => {
    expect(normPhone("+1 415 555 0100")).toBe("14155550100");
    expect(normPhone("4155550100")).toBeNull();
    expect(normPhone("12345")).toBeNull();
    expect(normPhone("1234567890")).toBeNull(); // Indian mobiles start 6-9
    expect(normPhone("")).toBeNull();
    expect(fmtPhone("919876543210")).toBe("+91 98765 43210");
    expect(looksLikeEmail("a@b.co")).toBe(true);
  });
});

describe("form builder", () => {
  it("cleans fields: labels required, unique ids, choices need options", () => {
    const out = cleanFields([
      { label: "Your logo", type: "file" }, { label: "Your logo", type: "file" }, { label: "", type: "text" },
      { label: "Pages", type: "multi", options: ["Home", "Home", " About "] }, { label: "Pick", type: "choice", options: [] }, { label: "x", type: "evil" },
    ]);
    expect(out.map((f) => f.id)).toEqual(["your-logo", "your-logo-2", "pages", "x"]);
    expect(out[2].options).toEqual(["Home", "About"]);
    expect(out[3].type).toBe("text");
  });
  const fields: FormField[] = cleanFields([
    { id: "name", label: "Name", type: "text", required: true }, { id: "mail", label: "Email", type: "email" },
    { id: "site", label: "Site", type: "link" }, { id: "dom", label: "Domain?", type: "choice", options: ["Yes", "No"], required: true },
    { id: "pages", label: "Pages", type: "multi", options: ["Home", "About"] }, { id: "logo", label: "Logo", type: "file" },
  ]);
  it("drafts skip required; submitting checks required and formats", () => {
    expect(answerProblems(fields, {}, false)).toEqual({});
    expect(Object.keys(answerProblems(fields, {}, true)).sort()).toEqual(["dom", "name"]);
    const bad = answerProblems(fields, { name: "A", dom: "Maybe", mail: "nope", site: "not a link", pages: ["Home", "Shop"] }, true);
    expect(Object.keys(bad).sort()).toEqual(["dom", "mail", "pages", "site"]);
    expect(answerProblems(fields, { name: "A", dom: "Yes", mail: "a@b.co", site: "mellowmoon.in", pages: ["Home"] }, true)).toEqual({});
  });
  it("reads answers from a form and counts progress", () => {
    const fd = new Map<string, string[]>([["f_name", ["Asha"]], ["f_pages", ["Home", "About"]], ["f_dom", ["Yes"]]]);
    const a = answersFrom(fields, (k) => fd.get(k)?.[0] ?? "", (k) => fd.get(k) ?? []);
    expect(a).toEqual({ name: "Asha", mail: "", site: "", dom: "Yes", pages: ["Home", "About"] });
    expect(progress(fields, a)).toEqual({ done: 3, total: 6 });
  });
});

describe("WhatsApp settings", () => {
  it("are off by default and reject bad template names / limits", () => {
    expect(mergeWa(null)).toEqual(WA_DEFAULTS);
    const m = mergeWa({ enabled: true, otpTemplate: "Bad Name!", otpPerClientPerDay: 999, language: "en_US" });
    expect(m.enabled).toBe(true);
    expect(m.otpTemplate).toBe(WA_DEFAULTS.otpTemplate);
    expect(m.otpPerClientPerDay).toBe(WA_DEFAULTS.otpPerClientPerDay);
    expect(m.language).toBe("en_US");
    expect(mergeWa({ templates: { update: "my_update", proposal: "Bad!" } as never }).templates).toEqual({ ...WA_DEFAULTS.templates, update: "my_update" });
  });
  it("utility templates follow Meta's rules: numbered variables matching the samples, none at the start or end", () => {
    for (const k of WA_KINDS) {
      const t = WA_TEMPLATES[k];
      const vars = [...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
      expect(vars, k).toEqual(vars.map((_, i) => i + 1));
      expect(t.sample.length, k).toBe(vars.length);
      expect(t.body.trim().startsWith("{{"), k).toBe(false);
      expect(/\{\{\d+\}\}[.!]?$/.test(t.body.trim()), k).toBe(false);
      expect(t.name).toMatch(/^[a-z0-9_]+$/);
    }
  });
});
