import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { claimOnce, isNewAccount, isRecentMilestone } from "./funnel-tracking";

describe("funnel milestone rules", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  it("counts a Google/Apple return as a registration only for an account created in the last 10 minutes", () => {
    expect(isNewAccount("2026-12-01T11:55:00Z", now)).toBe(true);
    expect(isNewAccount("2026-12-01T11:40:00Z", now)).toBe(false);
    expect(isNewAccount(undefined, now)).toBe(false);
  });
  it("reports each milestone once", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(claimOnce("rw_first_template_org1", store)).toBe(true);
    expect(claimOnce("rw_first_template_org1", store)).toBe(false);
    expect(claimOnce("rw_first_template_org2", store)).toBe(true);
  });
  it("never reports a long-standing customer's old first waiver or purchase as new", () => {
    expect(isRecentMilestone("2026-11-25T00:00:00Z", now)).toBe(true);
    expect(isRecentMilestone("2026-06-01T00:00:00Z", now)).toBe(false);
    expect(isRecentMilestone(null, now)).toBe(false);
  });
});
