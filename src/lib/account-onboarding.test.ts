import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { businessOnboardingEnrollment, enrollOnboarding, ONBOARDING_AUDIENCE, onboardingEligible } from "../../supabase/functions/_shared/account-onboarding";

const identity = { createdAt: "2026-12-12T00:00:00Z", verified: true, email: "Operator@business.test", orgId: "org-1",
  consent: { org_id: "org-1", accepted_at: "2026-12-12T01:00:00Z" } };
describe("account onboarding", () => {
  it("automatically prepares the series for new verified business owners without a checkbox", () => {
    const consent = businessOnboardingEnrollment({ ...identity, consent: undefined }, "2026-12-12T01:00:00Z");
    expect(consent).toEqual({ org_id: "org-1", requested_at: "2026-12-12T01:00:00Z", basis: "account_onboarding" });
    expect(onboardingEligible({ ...identity, consent })).toBe(true);
  });
  it("never prepares automatic enrollment for old, unverified or nonbusiness accounts", () => {
    for (const change of [{ createdAt: "2026-12-01T00:00:00Z" }, { verified: false }, { orgId: undefined }, { email: undefined }]) {
      expect(businessOnboardingEnrollment({ ...identity, ...change }, "2026-12-12T01:00:00Z")).toBeUndefined();
    }
  });
  it("preserves successful and suppressed enrollment on setup retries", () => {
    for (const outcome of ["enrolled", "suppressed", "unsubscribed"]) {
      const consent = { ...identity.consent, completed_at: "2026-12-12T01:00:00Z", outcome };
      expect(businessOnboardingEnrollment({ ...identity, consent }, "2026-12-12T02:00:00Z")).toEqual(consent);
      expect(onboardingEligible({ ...identity, consent })).toBe(false);
    }
  });
  it("sends ten connected emails on the defined days and ends without adding a newsletter", () => {
    const config = JSON.parse(readFileSync("docs/crm/registered-user-onboarding.json", "utf8"));
    const steps = new Map<string, any>(config.steps.map((step: any) => [step.key, step]));
    const days: number[] = []; const seen = new Set<string>(); let key = "joined", elapsed = 0;
    while (key !== "done") {
      expect(seen.has(key)).toBe(false); seen.add(key);
      const step = steps.get(key);
      if (step.action === "wait") elapsed += step.config.seconds;
      if (step.action === "send_email") { days.push(elapsed / 86400); expect(step.config.email_type).toBe("marketing"); }
      const edges = config.connections.filter((edge: any) => edge.from === key);
      expect(edges).toHaveLength(1); key = edges[0].to;
    }
    expect(days).toEqual([0, 4, 11, 25, 39, 53, 60, 67, 74, 81]);
    expect(config.steps.some((step: any) => step.action === "add_to_audience")).toBe(false);
    expect(config.settings.exit_on_audience_removal).toBe(true);
  });
  it("requires a verified address, a business and explicit service-owned consent", () => {
    expect(onboardingEligible(identity)).toBe(true);
    for (const change of [{ verified: false }, { email: undefined }, { orgId: undefined }, { consent: undefined },
      { consent: { org_id: "other", accepted_at: "now" } }]) expect(onboardingEligible({ ...identity, ...change })).toBe(false);
  });
  it("never backfills old accounts or restarts completed enrollments", () => {
    expect(onboardingEligible({ ...identity, createdAt: "2026-12-01T00:00:00Z" })).toBe(false);
    expect(onboardingEligible({ ...identity, consent: { ...identity.consent, completed_at: "now" } })).toBe(false);
  });
  it("does not contact Emailit for ineligible or suppressed addresses", async () => {
    const provider = vi.fn();
    expect(await enrollOnboarding({ ...identity, verified: false }, false, provider)).toBe("ineligible");
    expect(await enrollOnboarding(identity, true, provider)).toBe("suppressed");
    expect(provider).not.toHaveBeenCalled();
  });
  it("creates only the registered-user membership, without overwriting shared contact fields", async () => {
    const provider = vi.fn().mockResolvedValue({ status: 201, body: { id: "con_new", audiences: [{ id: ONBOARDING_AUDIENCE, subscribed: true }] } });
    expect(await enrollOnboarding(identity, false, provider)).toBe("enrolled");
    expect(provider).toHaveBeenCalledExactlyOnceWith("/contacts", "POST", {
      email: "operator@business.test", audiences: [ONBOARDING_AUDIENCE], tags: ["rw-registered"],
    });
  });
  it("treats a repeat creation as already enrolled without a second membership write", async () => {
    const provider = vi.fn().mockResolvedValue({ status: 409, body: { existing: {
      unsubscribed: false, audiences: [{ id: ONBOARDING_AUDIENCE, subscribed: true }],
    } } });
    expect(await enrollOnboarding(identity, false, provider)).toBe("already_enrolled");
    expect(provider).toHaveBeenCalledTimes(1);
  });
  it("never resubscribes opted-out people or rewrites other workspace contacts", async () => {
    const optedOut = vi.fn().mockResolvedValue({ status: 409, body: { existing: { unsubscribed: true } } });
    expect(await enrollOnboarding(identity, false, optedOut)).toBe("unsubscribed");
    const shared = vi.fn().mockResolvedValue({ status: 409, body: { existing: { audiences: [{ id: "prnm" }] } } });
    expect(await enrollOnboarding(identity, false, shared)).toBe("contact_review_required");
    expect(shared).toHaveBeenCalledTimes(1);
  });
  it("leaves provider failures retryable rather than claiming a signup was sent", async () => {
    await expect(enrollOnboarding(identity, false, vi.fn().mockResolvedValue({ status: 503, body: {} }))).rejects.toThrow("503");
  });
  it("does not call a contact creation success enrollment when the audience was skipped", async () => {
    await expect(enrollOnboarding(identity, false, vi.fn().mockResolvedValue({ status: 201, body: { id: "con_new", audiences: [] } }))).rejects.toThrow();
  });
  it("adds only the onboarding membership for an existing verified contact without overwriting other lists", async () => {
    const provider = vi.fn()
      .mockResolvedValueOnce({ status: 409, body: { existing: { id: "con_existing", email: "operator@business.test", unsubscribed: false, audiences: [{ id: "prnm", subscribed: true }] } } })
      .mockResolvedValueOnce({ status: 200, body: { processed: 1 } })
      .mockResolvedValueOnce({ status: 200, body: { audiences: [{ id: "prnm", subscribed: true }, { id: ONBOARDING_AUDIENCE, subscriber: { subscribed: true } }] } });
    expect(await enrollOnboarding(identity, false, provider)).toBe("enrolled");
    expect(provider).toHaveBeenNthCalledWith(2, "/contacts/bulk", "POST", { action: "add_to_audience", ids: ["con_existing"], audience_id: ONBOARDING_AUDIENCE });
    expect(provider).toHaveBeenNthCalledWith(3, "/contacts/con_existing", "GET");
  });
  it("does not resubscribe an existing onboarding opt-out", async () => {
    const provider = vi.fn().mockResolvedValue({ status: 409, body: { existing: { id: "con_existing", email: "operator@business.test", audiences: [{ id: ONBOARDING_AUDIENCE, subscribed: false }] } } });
    expect(await enrollOnboarding(identity, false, provider)).toBe("unsubscribed");
    expect(provider).toHaveBeenCalledTimes(1);
  });
});