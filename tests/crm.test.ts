import { describe, expect, it } from "vitest";
import { crmLead } from "@/lib/crm";

describe("crmLead", () => {
  it("sends the lead with its budget", () => {
    expect(crmLead({ name: "Asha", phone: "+91 90000 00001", email: null, service: "Online store", budget: "Up to ₹10k", message: "I sell sarees" }, { note: "Contact form" })).toEqual({
      source: "website", source_note: "Contact form", name: "Asha", phone: "+91 90000 00001", email: "", service: "Online store", message: "I sell sarees\nBudget: Up to ₹10k",
    });
  });
  it("tells the team not to call self-service people", () => {
    expect(crmLead({ name: "Ravi", email: "r@example.test", message: "A new website" }, { note: "Contact form", noCalls: true }).message).toMatch(/do NOT call/);
  });
});
