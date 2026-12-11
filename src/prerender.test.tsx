import { describe, expect, it } from "vitest";
import { render } from "./prerender";
import { applyHead, applyHomeFirstPaint, applyHomeNoscript, applyPage, HOME_FIRST_PAINT_SCRIPT } from "../scripts/prerender-html";
import { UTILITY_PAGE_HEADS } from "@/lib/utility-page-heads";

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

  describe("homepage shown before the app starts", () => {
    const out = applyHomeNoscript(applyHomeFirstPaint(SHELL, render("/").html), render("/").html);
    const run = (path: string, storage: Record<string, string> = {}, native = false) => {
      document.documentElement.classList.remove("first-paint");
      document.body.innerHTML = out.slice(out.indexOf('<div id="root">'), out.indexOf("</body>"));
      localStorage.clear();
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
      window.history.replaceState(null, "", path);
      (window as { Capacitor?: unknown }).Capacitor = native ? {} : undefined;
      new Function(HOME_FIRST_PAINT_SCRIPT)();
      return document.getElementById("root")!;
    };

    it("keeps the app root empty in the file, with the page waiting beside it", () => {
      expect(out).toContain('<div id="root"></div><noscript>');
      expect(out).toContain('<template id="home-first-paint">');
      const waiting = out.slice(out.indexOf("<template"), out.indexOf("</template>"));
      expect(waiting).not.toContain("<script");
      expect(waiting).not.toMatch(/<video[^>]* src=/);
      expect(waiting).toMatch(/<video[^>]* poster=/);
    });

    it("shows the homepage to a signed-out visitor at /", () => {
      const root = run("/");
      expect(root.querySelectorAll("h1")).toHaveLength(1);
      expect(root.querySelector('a[href="/signup"]')).not.toBeNull();
    });

    it.each(["/dashboard", "/sign/abc123", "/check-in"])("leaves %s empty for the app", (path) => {
      expect(run(path).childNodes).toHaveLength(0);
    });

    it("leaves the root empty for a signed-in visitor and inside the phone app", () => {
      expect(run("/", { "sb-abc-auth-token": "{}" }).childNodes).toHaveLength(0);
      expect(run("/", {}, true).childNodes).toHaveLength(0);
    });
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

  it("sign-up and other utility screens never reuse the homepage's title, description or address", () => {
    const home = render("/").head;
    const paths = UTILITY_PAGE_HEADS.map((h) => h.canonicalPath);
    expect(paths).toEqual(expect.arrayContaining(["/signup", "/login", "/forgot-password", "/find-my-waiver"]));
    for (const key of ["title", "description", "canonicalPath"] as const) {
      const values = UTILITY_PAGE_HEADS.map((h) => h[key]);
      expect(new Set(values).size).toBe(values.length);
      if (home) expect(values).not.toContain(home[key]);
    }
    expect(UTILITY_PAGE_HEADS.filter((h) => !h.noindex).map((h) => h.canonicalPath)).toEqual(["/signup"]);
    const out = applyHead(SHELL, UTILITY_PAGE_HEADS[0]);
    expect(out).toContain('<link rel="canonical" href="https://www.rentalwaivers.com/signup"');
    expect(out).toContain('og:url" content="https://www.rentalwaivers.com/signup"');
    expect(out).toContain('<div id="root"></div>');
  });

  it("the rental agreement page answers how to create one and links to the free template", () => {
    const { html, head } = render("/p/rental-agreement");
    expect(head?.canonicalPath).toBe("/p/rental-agreement");
    expect(head?.title.length).toBeLessThanOrEqual(60);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('href="/waiver-templates/rental-agreement-template"');
    expect(html).toContain("Security Deposit");
    expect(html).not.toContain("per signature");
  });
});
