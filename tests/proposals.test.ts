import { describe, expect, it } from "vitest";
import {
  PROPOSAL_DEFAULTS, acceptText, advanceFor, balanceOf, cleanItems, clampPct, docKind, fmtMoney, itemsTotal, lines, mergeProposalSettings, parseMajor,
  proposalNo, sendProblem, toMajorString, type ProposalFields,
} from "@/lib/proposals-core";

const base: ProposalFields = {
  mode: "quick", change_note: "", prior_paid: 0,
  title: "Mellowmoon store", intro: "", items: [{ title: "Catalogue", detail: "", amount: null }], excluded: "", timeline: "", terms: "",
  currency: "INR", total: 2500000, advance_pct: 50, advance_amount: 1250000, balance_note: "", valid_until: null,
};

describe("proposal money", () => {
  it("parses major units into paise and rejects junk", () => {
    expect(parseMajor("25,000")).toBe(2500000);
    expect(parseMajor("₹ 1,499.50")).toBe(149950);
    expect(parseMajor("")).toBeNull();
    expect(parseMajor("-5")).toBeNull();
    expect(parseMajor("abc")).toBeNull();
    expect(toMajorString(149950)).toBe("1499.5");
    expect(toMajorString(null)).toBe("");
  });
  it("advance rounds to a whole rupee and clamps the %", () => {
    expect(advanceFor(2500000, 50)).toBe(1250000);
    expect(advanceFor(999900, 33)).toBe(330000); // ₹3,299.67 → ₹3,300
    expect(advanceFor(2500000, 150)).toBe(2500000);
    expect(clampPct("-3")).toBe(0);
    expect(clampPct("abc")).toBe(PROPOSAL_DEFAULTS.advancePct);
  });
  it("formats INR the Indian way and USD the US way", () => {
    expect(fmtMoney(15000000, "INR")).toBe("₹1,50,000");
    expect(fmtMoney(150050, "USD")).toBe("$1,500.50");
  });
  it("sums only priced lines", () => {
    expect(itemsTotal([{ title: "a", detail: "", amount: null }])).toBeNull();
    expect(itemsTotal([{ title: "a", detail: "", amount: 100 }, { title: "b", detail: "", amount: null }, { title: "c", detail: "", amount: 50 }])).toBe(150);
  });
});

describe("proposal rules", () => {
  it("numbers and names the document", () => {
    expect(proposalNo(12)).toBe("NBS-P-0012");
    expect(docKind("sent")).toBe("Proposal");
    expect(docKind("accepted")).toBe("Project Agreement");
  });
  it("cleans items: drops untitled rows, bad amounts and caps the count", () => {
    const out = cleanItems([{ title: " Logo ", detail: "x", amount: "5000" }, { title: "", amount: 1 }, { title: "B", amount: -1 }, null, "junk"]);
    expect(out).toEqual([{ title: "Logo", detail: "x", amount: 5000 }, { title: "B", detail: "", amount: null }]);
    expect(cleanItems(Array.from({ length: 60 }, (_, i) => ({ title: `f${i}` })))).toHaveLength(40);
    expect(cleanItems("nope")).toEqual([]);
  });
  it("won't send without a title, items, a total, or with an advance above the total", () => {
    expect(sendProblem(base)).toBeNull();
    expect(sendProblem({ ...base, title: " " })).toMatch(/title/);
    expect(sendProblem({ ...base, items: [] })).toMatch(/feature/);
    expect(sendProblem({ ...base, total: 0 })).toMatch(/total/);
    expect(sendProblem({ ...base, advance_amount: 3000000 })).toMatch(/more than the total/);
    expect(sendProblem({ ...base, advance_amount: 0 })).toMatch(/advance/);
    expect(sendProblem({ ...base, advance_pct: 0, advance_amount: 0 })).toBeNull();
  });
  it("revised agreements count what's already paid", () => {
    expect(balanceOf({ total: 3000000, advance_amount: 500000, prior_paid: 1500000 })).toBe(1000000);
    expect(sendProblem({ ...base, prior_paid: 1250000, advance_pct: 50, advance_amount: 0 })).toBeNull();
    expect(sendProblem({ ...base, prior_paid: 2000000, advance_amount: 600000 })).toMatch(/already paid/);
    expect(acceptText({ ...base, status: "sent", accepted_at: null, accepted_via: null, accepted_name: null, prior_paid: 100 })).toMatch(/revised agreement/);
    expect(acceptText({ ...base, mode: "review", status: "sent", accepted_at: null, accepted_via: null, accepted_name: null })).toMatch(/Accept online/);
    expect(acceptText({ ...base, status: "accepted", accepted_at: "2026-11-27T10:00:00Z", accepted_via: "click", accepted_name: "Asha Rao" })).toMatch(/online by Asha Rao/);
  });
  it("settings fall back to defaults for missing or bad values", () => {
    const s = mergeProposalSettings({ advancePct: 30, validityDays: -4 as number, terms: "  ", welcome: { enabled: false } as never });
    expect(s.advancePct).toBe(30);
    expect(s.validityDays).toBe(PROPOSAL_DEFAULTS.validityDays);
    expect(s.terms).toBe(PROPOSAL_DEFAULTS.terms);
    expect(s.welcome.enabled).toBe(false);
    expect(s.welcome.subject).toBe(PROPOSAL_DEFAULTS.welcome.subject);
    expect(lines("a\n\n  b \r\nc")).toEqual(["a", "b", "c"]);
  });
});

describe("proposal PDF", () => {
  it("renders a real PDF with the ₹ font", async () => {
    const { proposalPdf, pdfName } = await import("@/lib/proposal-pdf");
    const p = {
      ...base, id: "00000000-0000-0000-0000-000000000001", project_id: "x", number: 7, version: 2, status: "sent" as const, mode: "quick" as const,
      intro: "A store for handmade candles.", excluded: PROPOSAL_DEFAULTS.excluded, terms: PROPOSAL_DEFAULTS.terms, timeline: "About 3 weeks.",
      items: [{ title: "Catalogue (50 products)", detail: "Photos, prices, variants", amount: 1500000 }, { title: "UPI checkout", detail: "", amount: null }],
      changes_requested_at: null, payment_id: null, sent_at: new Date().toISOString(), viewed_at: null, accepted_at: null, accepted_via: null, accepted_name: null,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const buf = await proposalPdf(p, { clientName: "Asha Rao", business: "Mellowmoon", projectTitle: "Store" });
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buf.length).toBeGreaterThan(10_000);
    expect(pdfName(p)).toBe("Proposal-NBS-P-0007-v2.pdf");
    if (process.env.PDF_OUT) (await import("node:fs")).writeFileSync(process.env.PDF_OUT, buf);
  }, 30_000);
});
