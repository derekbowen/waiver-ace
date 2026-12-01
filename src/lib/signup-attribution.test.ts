import { describe, expect, it } from "vitest";
import { campaignFields, isSignupLocation, mergeAttribution, readAttribution, ATTRIBUTION_KEY } from "./signup-attribution";

describe("signup attribution", () => {
  it("keeps UTM tags and the referral code from the landing URL", () => {
    const a = mergeAttribution({}, "?utm_source=emailit&utm_medium=email&utm_campaign=playgrounds&ref=abc123", "/industries", 1000);
    expect(a).toMatchObject({ utm_source: "emailit", utm_medium: "email", utm_campaign: "playgrounds", ref: "ABC123", landing_path: "/industries" });
  });
  it("does not erase stored attribution on later pages without tags, such as an OAuth return to /", () => {
    const first = mergeAttribution({}, "?utm_source=emailit&ref=abc123", "/", 1000);
    expect(mergeAttribution(first, "", "/signup", 2000)).toEqual(first);
    expect(mergeAttribution(first, "?next=/dashboard", "/login", 3000)).toEqual(first);
  });
  it("replaces the campaign as a set when a new tagged click arrives, keeping the referral code", () => {
    const first = mergeAttribution({}, "?utm_source=emailit&utm_campaign=old&ref=abc123", "/", 1000);
    const next = mergeAttribution(first, "?utm_source=google", "/pricing-info", 2000);
    expect(next.utm_source).toBe("google");
    expect(next.utm_campaign).toBeUndefined();
    expect(next.ref).toBe("ABC123");
  });
  it("reports campaign fields with the referral code for analytics and account metadata", () => {
    expect(campaignFields({ utm_source: "emailit", ref: "ABC123", captured_at: 1 })).toEqual({ utm_source: "emailit", referral_code: "ABC123" });
  });
  it("drops attribution older than 90 days", () => {
    const store = new Map<string, string>([[ATTRIBUTION_KEY, JSON.stringify({ utm_source: "x", captured_at: 0 })]]);
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: () => {}, removeItem: () => {} };
    expect(readAttribution(s, 91 * 86400000)).toEqual({});
    expect(readAttribution(s, 89 * 86400000).utm_source).toBe("x");
  });
  it("opens the registration form on /signup and the older ?mode=signup link, and sign-in on /login", () => {
    expect(isSignupLocation("/signup", "")).toBe(true);
    expect(isSignupLocation("/login", "?mode=signup&next=/dashboard")).toBe(true);
    expect(isSignupLocation("/login", "")).toBe(false);
  });
});
