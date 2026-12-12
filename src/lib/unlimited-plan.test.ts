import { describe, expect, it, vi } from "vitest";
import { UNLIMITED_YEAR } from "../../supabase/functions/_shared/billing-config";
import { grantUnlimitedYear, paidUnlimitedYear, unlimitedPlanState } from "../../supabase/functions/_shared/unlimitedPlan";

const paid = { mode: "payment", payment_status: "paid", status: "complete", amount_total: 100000, currency: "usd", metadata: { plan: "unlimited_year", org_id: "org-1" } };

describe("unlimited year", () => {
  it("costs $1,000 for 365 days", () => {
    expect(UNLIMITED_YEAR.priceCents).toBe(100000);
    expect(UNLIMITED_YEAR.days).toBe(365);
  });

  it("is granted only for a completed payment of the full price", () => {
    expect(paidUnlimitedYear(paid)).toBe(true);
    expect(paidUnlimitedYear({ ...paid, payment_status: "unpaid" })).toBe(false);
    expect(paidUnlimitedYear({ ...paid, status: "open" })).toBe(false);
    expect(paidUnlimitedYear({ ...paid, mode: "subscription" })).toBe(false);
    expect(paidUnlimitedYear({ ...paid, amount_total: 500 })).toBe(false);
    expect(paidUnlimitedYear({ ...paid, currency: "eur" })).toBe(false);
    expect(paidUnlimitedYear({ ...paid, metadata: { credits: "50", org_id: "org-1" } })).toBe(false);
  });

  it("stays hidden and unsold while the database does not support it", async () => {
    const missing = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST202" } }) };
    expect(await unlimitedPlanState(missing, "org-1")).toEqual({ available: false, until: null });
    const none = { rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    expect(await unlimitedPlanState(none, "org-1")).toEqual({ available: true, until: null });
    const active = { rpc: vi.fn().mockResolvedValue({ data: "2027-12-12T00:00:00+00:00", error: null }) };
    expect(await unlimitedPlanState(active, "org-1")).toEqual({ available: true, until: "2027-12-12T00:00:00+00:00" });
  });

  it("grants by the payment reference so a repeat delivery changes nothing", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { outcome: "duplicate", ends_at: "2027-12-12T00:00:00+00:00" }, error: null });
    expect(await grantUnlimitedYear({ rpc }, "org-1", "cs_paid")).toMatchObject({ outcome: "duplicate" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("grant_unlimited_year", { p_org_id: "org-1", p_reference_id: "cs_paid" });
  });
});
