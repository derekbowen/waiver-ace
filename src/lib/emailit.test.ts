import { beforeEach, describe, expect, it } from "vitest";
import { signupPopupDue, isSignupEmail, showsEmailitSignup, canLoadEmailit, EMAILIT_CHOICE_KEY, isEmailitPage, saveEmailitChoice } from "./emailit";

beforeEach(() => localStorage.clear());
describe("Emailit public-page privacy boundary", () => {
  it.each(["/", "/p/rental-agreement", "/industries/fitness-class-waiver-software", "/pricing-info", "/integrations/tidycal"])("allows marketing page %s", path => {
    saveEmailitChoice("granted");
    expect(canLoadEmailit(path, false, false)).toBe(true);
  });
  it.each(["/login", "/signup", "/settings", "/dashboard", "/sign/private", "/esign/sign/private", "/waiver/private", "/waiver/qr/code", "/pass/code", "/check-in", "/my-waivers", "/embed/generator", "/free-waiver-generator", "/industries-secret", "/unknown"])("excludes sensitive or unknown page %s", path => {
    saveEmailitChoice("granted");
    expect(isEmailitPage(path)).toBe(false);
    expect(canLoadEmailit(path, false, false)).toBe(false);
  });
  it("requires a separate explicit choice, not existing ad permission", () => {
    localStorage.setItem("cookie_consent", "granted");
    expect(canLoadEmailit("/", false, false)).toBe(false);
    saveEmailitChoice("denied");
    expect(canLoadEmailit("/", false, false)).toBe(false);
    saveEmailitChoice("granted");
    expect(canLoadEmailit("/", false, false)).toBe(true);
  });
  it("honors native app and global privacy exclusions", () => {
    localStorage.setItem(EMAILIT_CHOICE_KEY, "granted");
    expect(canLoadEmailit("/", true, false)).toBe(false);
    expect(canLoadEmailit("/", false, true)).toBe(false);
  });
  it("offers the signup block only on marketing pages, never in the app or under a privacy signal", () => {
    expect(showsEmailitSignup("/", false, false)).toBe(true);
    expect(showsEmailitSignup("/blog/some-post", false, false)).toBe(true);
    expect(showsEmailitSignup("/dashboard", false, false)).toBe(false);
    expect(showsEmailitSignup("/sign/private", false, false)).toBe(false);
    expect(showsEmailitSignup("/", true, false)).toBe(false);
    expect(showsEmailitSignup("/", false, true)).toBe(false);
  });
  it("offering the block does not load Emailit before the visitor agrees", () => {
    expect(showsEmailitSignup("/", false, false)).toBe(true);
    expect(canLoadEmailit("/", false, false)).toBe(false);
  });
});

describe("email signup popup", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const base = { path: "/", native: false, privacySignal: false, signedIn: false, cookieAnswered: true, stored: null as string | null, now: 100 * DAY };
  it("appears on public marketing pages for a signed-out web visitor", () => {
    expect(signupPopupDue(base)).toBe(true);
    expect(signupPopupDue({ ...base, path: "/blog/some-post" })).toBe(true);
  });
  it.each(["/login", "/signup", "/dashboard", "/sign/private", "/waiver/qr/code", "/pass/code", "/check-in"])("never appears on %s", (path) => {
    expect(signupPopupDue({ ...base, path })).toBe(false);
  });
  it("stays away from signed-in users, the phone app and browsers sending a privacy signal", () => {
    expect(signupPopupDue({ ...base, signedIn: true })).toBe(false);
    expect(signupPopupDue({ ...base, native: true })).toBe(false);
    expect(signupPopupDue({ ...base, privacySignal: true })).toBe(false);
  });
  it("waits until the cookie notice has been answered", () => {
    expect(signupPopupDue({ ...base, cookieAnswered: false })).toBe(false);
  });
  it("rests for 30 days after being seen and never returns after a signup", () => {
    expect(signupPopupDue({ ...base, stored: String(base.now - 29 * DAY) })).toBe(false);
    expect(signupPopupDue({ ...base, stored: String(base.now - 31 * DAY) })).toBe(true);
    expect(signupPopupDue({ ...base, stored: "subscribed" })).toBe(false);
  });
  it("accepts only real-looking addresses", () => {
    expect(isSignupEmail(" owner@rentals.com ")).toBe(true);
    for (const bad of ["", "owner", "owner@", "owner@rentals", "a b@rentals.com"]) expect(isSignupEmail(bad)).toBe(false);
  });
});
