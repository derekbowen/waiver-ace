import { describe, expect, it } from "vitest";
import { AGREEMENT_CATEGORIES, AGREEMENT_TEMPLATES, AGREEMENT_TERMS_VARIABLE, agreementContent } from "./agreement-templates";

const ALLOWED_TAGS = ["host_name", "address_redacted", "customer_name", "date", "state", "minor_names", AGREEMENT_TERMS_VARIABLE];

describe("starter agreement library", () => {
  it("offers the ten requested categories with five templates each", () => {
    expect(AGREEMENT_CATEGORIES.map((c) => c.label)).toEqual([
      "Business", "Employment", "Rentals", "Liability", "Financial", "Operations", "Sales", "Legal", "Real estate", "Events",
    ]);
    for (const c of AGREEMENT_CATEGORIES) {
      expect(AGREEMENT_TEMPLATES.filter((t) => t.category === c.id), c.label).toHaveLength(5);
    }
    expect(AGREEMENT_TEMPLATES).toHaveLength(50);
  });

  it("gives every template a unique id", () => {
    expect(new Set(AGREEMENT_TEMPLATES.map((t) => t.id)).size).toBe(AGREEMENT_TEMPLATES.length);
  });

  it("uses only fill-in tags the signing flow understands, and always carries the review notice", () => {
    for (const t of AGREEMENT_TEMPLATES) {
      const content = agreementContent(t);
      const tags = [...content.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
      expect(tags.filter((tag) => !ALLOWED_TAGS.includes(tag)), t.id).toEqual([]);
      expect(content, t.id).toContain(`{{${AGREEMENT_TERMS_VARIABLE}}}`);
      expect(content, t.id).toContain("ATTORNEY REVIEW REQUIRED");
    }
  });

  it("only asks about children in templates that turn the minors option on", () => {
    for (const t of AGREEMENT_TEMPLATES) {
      expect(agreementContent(t).includes("{{minor_names}}"), t.id).toBe(Boolean(t.minors));
    }
  });
});
