import { beforeEach, describe, expect, it } from "vitest";
import { showsEmailitSignup, canLoadEmailit, EMAILIT_CHOICE_KEY, isEmailitPage, saveEmailitChoice } from "./emailit";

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