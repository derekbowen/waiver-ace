import { describe, expect, it } from "vitest";
import { render } from "./prerender";
import { applyHomeNoscript, applyPage } from "../scripts/prerender-html";

const SHELL = `<html><head><title>Home</title><meta name="description" content="home"><link rel="canonical" href="https://www.rentalwaivers.com/" /><meta property="og:url" content="https://www.rentalwaivers.com/" /></head><body><div id="root"></div></body></html>`;

describe("first-load HTML for public pages", () => {
  it.each([
    "/p/rental-liability-waiver",
    "/waivers/bounce-house-rental-waivers",
    "/waiver-templates/boat-rental-waiver-template",
    "/waiver-templates/hot-tub-waiver-template",
    "/waiver-templates",
  ])("%s declares its own head, one main heading and a signup link", (route) => {
    const { html, head } = render(route);
    expect(head?.canonicalPath).toBe(route);
    expect(head?.title).toBeTruthy();
    expect(head?.description).toBeTruthy();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('href="/signup"');
  });

  it("gives the homepage file its heading, text and signup link without touching the app root", () => {
    const out = applyHomeNoscript(SHELL, render("/").html);
    expect(out).toContain('<div id="root"></div><noscript>');
    const text = out.slice(out.indexOf("<noscript>"));
    expect(text.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(text).toContain('href="/signup"');
    expect(text).not.toContain("<script");
  });

  it("help articles declare their own head", () => {
    const { head } = render("/docs/quickstart");
    expect(head?.canonicalPath).toBe("/docs/quickstart");
    expect(head?.title).toContain("Quickstart Guide");
  });

  it("writes the page's own title, description and canonical into the shell", () => {
    const out = applyPage(SHELL, { title: "Boat & Kayak", description: "From $20 for 200", canonicalPath: "/x" }, "<h1>$1 test</h1>");
    expect(out).toContain("<title>Boat &amp; Kayak</title>");
    expect(out).toContain('content="From $20 for 200"');
    expect(out).toContain('<link rel="canonical" href="https://www.rentalwaivers.com/x"');
    expect(out).toContain('og:url" content="https://www.rentalwaivers.com/x"');
    expect(out).toContain('<div id="root"><h1>$1 test</h1></div>');
    expect(out).not.toContain("noindex");
  });
});
