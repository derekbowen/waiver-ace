import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

// In-memory stand-in for the backend. Frontend tests never call the live one.
type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  rows: [] as Row[], status: [] as Row[], statusError: false, loadError: false, saveError: "", writes: [] as Row[], calls: [] as Row[],
}));
vi.mock("@/integrations/supabase/client", () => {
  const filter = (rows: Row[], eqs: [string, any][]) => rows.filter((r) => eqs.every(([k, v]) => r[k] === v));
  const from = (table: string) => {
    const eqs: [string, any][] = [];
    let op: "select" | "update" | "insert" = "select";
    let values: Row = {};
    const run = async () => {
      if (table === "templates") return { data: [{ id: "t1", name: "Kayak Waiver" }], error: null };
      if (table === "integration_status") return db.statusError ? { data: null, error: { message: "relation does not exist" } } : { data: filter(db.status, eqs), error: null };
      if (op === "select") return db.loadError ? { data: null, error: { message: "network" } } : { data: filter(db.rows, eqs).map((r) => ({ ...r })), error: null };
      if (db.saveError) return { error: { message: db.saveError } };
      db.writes.push({ op, values, eqs: [...eqs] });
      if (op === "update") filter(db.rows, eqs).forEach((r) => Object.assign(r, values));
      else db.rows.push({ id: `new-${db.rows.length}`, webhook_secret: `secret-${values.platform}`, ...values });
      return { error: null };
    };
    const q: any = {
      select: () => q, order: () => q,
      eq: (k: string, v: any) => { eqs.push([k, v]); return q; },
      update: (v: Row) => { op = "update"; values = v; return q; },
      insert: (v: Row) => { op = "insert"; values = v; return q; },
      then: (ok: any, bad: any) => run().then(ok, bad),
    };
    return q;
  };
  return { supabase: { from, functions: { invoke: async (_n: string, o: any) => { db.calls.push(o.body); return { data: { passed: true, checks: [{ name: "Sample booking is read correctly", ok: true, detail: "ok" }] }, error: null }; } } } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ profile: { org_id: "org-1" }, roles: ["admin"] }) }));
vi.mock("@/components/DashboardLayout", () => ({ DashboardLayout: ({ children }: any) => <div>{children}</div> }));

import MarketplaceIntegration from "@/pages/MarketplaceIntegration";
import { CONNECTABLE, HUB, INTEGRATIONS, INTEGRATION_PRICING_LINE, integrationDescription, integrationTitle } from "@/lib/integration-catalog";
import { INTEGRATION_HTML_PATHS, integrationHtml } from "@/lib/integration-html";
import { integrationPlatforms } from "@/lib/integration-pages";
import { platformHow, platformStateFaq, platformStateIntro } from "@/lib/integration-matrix";
import { stateWaiverLawPages } from "@/lib/state-waiver-laws";
import { PROVIDERS } from "../../supabase/functions/marketplace-webhook/providers";
import { CREDIT_PACKAGES, SIGNUP_CREDITS } from "../../supabase/functions/_shared/billing-config";

const HOSTAWAY = { id: "h1", org_id: "org-1", platform: "hostaway", default_template_id: "t1", is_active: true, webhook_secret: "HOSTAWAY-PASSWORD" };
const LEGACY = { id: "o1", org_id: "org-1", platform: "other", default_template_id: null, is_active: false, webhook_secret: "CUSTOM-SECRET" };
const OTHER_ORG = { id: "x1", org_id: "org-2", platform: "hostaway", default_template_id: null, is_active: true, webhook_secret: "OTHER-ORG-SECRET" };

function open(url = "/settings/integrations") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}><MarketplaceIntegration /></MemoryRouter>
    </QueryClientProvider>,
  );
}
const pick = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
const ready = () => screen.findByRole("heading", { name: "Integrations" });

beforeEach(() => {
  Object.assign(db, { rows: [{ ...HOSTAWAY }, { ...LEGACY }, { ...OTHER_ORG }], status: [], statusError: false, loadError: false, saveError: "", writes: [], calls: [] });
});

describe("integration settings: each booking system is independent", () => {
  it("loads every saved connection and shows each one's own state", async () => {
    open(); await ready();
    expect(screen.getByTestId("state-hostaway")).toHaveTextContent("Turned on");
    expect(screen.getByTestId("state-custom")).toHaveTextContent("Paused");      // a legacy "other" connection is kept
    expect(screen.getByTestId("state-guesty")).toHaveTextContent("Not set up");
    expect(screen.getByTestId("state-smoobu")).toHaveTextContent("Not set up");
  });

  it("shows only the selected system's credentials, never another system's or another organization's", async () => {
    open(); await ready();
    expect(screen.getByLabelText("Password")).toHaveValue("HOSTAWAY-PASSWORD");
    expect(screen.queryByDisplayValue("CUSTOM-SECRET")).toBeNull();
    await pick("Custom");
    expect(screen.getByLabelText("Webhook Secret")).toHaveValue("CUSTOM-SECRET");
    expect(screen.queryByDisplayValue("HOSTAWAY-PASSWORD")).toBeNull();
    expect(screen.queryByLabelText("Login")).toBeNull();
    await pick("Guesty");                                                        // not set up: no details at all
    expect(screen.queryByLabelText("Webhook URL")).toBeNull();
    expect(screen.queryByDisplayValue(/SECRET|PASSWORD/)).toBeNull();
    expect(document.body.textContent).not.toContain("OTHER-ORG-SECRET");
  });

  it("saving one system writes only that system's record", async () => {
    open(); await ready();
    await fireEvent.click(screen.getByRole("switch", { name: "Turned on" }));
    await fireEvent.click(screen.getByRole("button", { name: "Save Hostaway" }));
    await waitFor(() => expect(db.writes).toHaveLength(1));
    expect(db.writes[0]).toMatchObject({ op: "update", values: { is_active: false, default_template_id: "t1" } });
    expect(db.writes[0].eqs).toEqual([["id", "h1"], ["org_id", "org-1"]]);
    expect(db.writes[0].values).not.toHaveProperty("platform");                  // a record never changes platform
    expect(db.rows.find((r) => r.id === "o1")).toEqual(LEGACY);
    expect(db.rows.find((r) => r.id === "x1")).toEqual(OTHER_ORG);
    await waitFor(() => expect(screen.getByTestId("state-hostaway")).toHaveTextContent("Paused"));
  });

  it("setting up a new system adds a record and leaves the existing ones untouched", async () => {
    open(); await ready();
    await pick("Smoobu");
    await fireEvent.click(screen.getByRole("button", { name: "Set up Smoobu" }));
    await waitFor(() => expect(db.writes).toHaveLength(1));
    expect(db.writes[0]).toMatchObject({ op: "insert", values: { org_id: "org-1", platform: "smoobu" } });
    expect(db.rows.find((r) => r.id === "h1")).toEqual(HOSTAWAY);
    expect(db.rows.find((r) => r.id === "o1")).toEqual(LEGACY);
    const address = await screen.findByLabelText("Private webhook address");
    expect((address as HTMLInputElement).value).toContain("key=secret-smoobu");
    expect((address as HTMLInputElement).value).not.toContain("HOSTAWAY-PASSWORD");
  });

  it("unsaved edits stay with their own system when switching, and are not applied to another", async () => {
    open(); await ready();
    await fireEvent.click(screen.getByRole("switch", { name: "Turned on" }));    // Hostaway: on -> off, unsaved
    expect(screen.getByTestId("state-hostaway")).toHaveTextContent("Unsaved changes");
    await pick("Custom");
    expect(screen.getByRole("switch", { name: "Turned on" })).not.toBeChecked(); // Custom's own saved value
    expect(screen.getByTestId("state-custom")).toHaveTextContent("Paused");
    await pick("Hostaway");
    expect(screen.getByRole("switch", { name: "Turned on" })).not.toBeChecked(); // the edit is still there
    expect(db.writes).toHaveLength(0);
  });

  it("a failed save says so, keeps the edit, and changes nothing", async () => {
    db.saveError = "permission denied";
    open(); await ready();
    await fireEvent.click(screen.getByRole("switch", { name: "Turned on" }));
    await fireEvent.click(screen.getByRole("button", { name: "Save Hostaway" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not saved: permission denied");
    expect(screen.getByRole("switch", { name: "Turned on" })).not.toBeChecked();
    expect(db.rows.find((r) => r.id === "h1")).toEqual(HOSTAWAY);
    expect(screen.getByTestId("state-hostaway")).toHaveTextContent("Unsaved changes");
  });

  it("a failed load shows an error instead of an empty form that could overwrite a connection", async () => {
    db.loadError = true;
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.queryByRole("button", { name: /^Set up|^Save/ })).toBeNull();
    db.loadError = false;
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Save Hostaway" })).toBeInTheDocument();
  });

  it("saved, turned on, sign-in verified and booking flow verified are reported separately", async () => {
    open(); await ready();
    const list = () => within(screen.getByTestId("status-list"));
    await waitFor(() => expect(list().getByText(/No delivery from Hostaway has arrived/)).toBeInTheDocument());
    expect(list().getByText(/No booking has produced a waiver request/)).toBeInTheDocument();
    expect(list().getByText("Not run")).toBeInTheDocument();
  });

  it("the setup check is described as a settings check, and a pass does not mark the flow verified", async () => {
    open(); await ready();
    await fireEvent.click(screen.getByRole("button", { name: "Run setup check" }));
    expect(await screen.findByRole("list", { name: "Setup check results" })).toHaveTextContent("Sample booking is read correctly");
    expect(db.calls).toEqual([{ action: "scheduling_access" }, { action: "setup_check", integration_id: "h1" }]);
    expect(screen.getByText(/sends no email, uses no credits, changes no booking/)).toBeInTheDocument();
    expect(within(screen.getByTestId("status-list")).getByText(/No booking has produced a waiver request/)).toBeInTheDocument();
  });

  it("when server status cannot be read, it says so rather than showing a verified state", async () => {
    db.statusError = true;
    open(); await ready();
    await waitFor(() => expect(within(screen.getByTestId("status-list")).getByText(/Not available yet/)).toBeInTheDocument());
    expect(screen.queryByText(/^Yes, a real delivery/)).toBeNull();
  });

  it("real deliveries recorded by the server are shown for that connection only", async () => {
    db.status = [{ integration_id: "h1", org_id: "org-1", auth_verified_at: "2026-12-01T10:00:00Z", last_success_at: null, last_error: "The booking has no guest email address.", last_error_at: "2026-12-01T10:00:00Z" }];
    open(); await ready();
    await waitFor(() => expect(within(screen.getByTestId("status-list")).getByText(/^Yes, a real delivery arrived/)).toBeInTheDocument());
    expect(within(screen.getByTestId("status-list")).getByText(/no guest email address/)).toBeInTheDocument();
    await pick("Custom");
    expect(within(screen.getByTestId("status-list")).getByText(/No delivery from Custom has arrived/)).toBeInTheDocument();
  });
});

describe("capability catalog: pages cannot promise what the product does not do", () => {
  const text = JSON.stringify(INTEGRATIONS) + JSON.stringify(HUB);

  it("every connection the settings screen offers has a server adapter, and nothing else does", () => {
    const offered = CONNECTABLE.map((c) => c.platformKey).sort();
    expect(offered).toEqual(Object.keys(PROVIDERS).filter((k) => k !== "other").sort());
    for (const i of INTEGRATIONS.filter((x) => x.status === "direct")) expect(PROVIDERS[i.platformKey!], i.slug).toBeDefined();
    for (const i of INTEGRATIONS.filter((x) => x.status === "unavailable")) expect(i.platformKey, i.slug).toBeNull();
    for (const slug of ["lodgify", "ownerrez", "hospitable"]) expect(INTEGRATIONS.find((x) => x.slug === slug)!.status).toBe("middleware");
  });

  it("covers every advertised platform plus Sharetribe, Zapier/Make and the API", () => {
    expect(INTEGRATIONS.map((i) => i.slug).sort()).toEqual(
      ["api", "escapia", "guesty", "hospitable", "hostaway", "lodgify", "ownerrez", "sharetribe", "smoobu", "streamline", "track", "uplisting", "zapier-make"]);
  });

  it("prices and free credits come from the billing configuration, with no hardcoded rate", () => {
    const entry = [...CREDIT_PACKAGES].sort((a, b) => a.priceCents - b.priceCents)[0];
    expect(INTEGRATION_PRICING_LINE).toContain(`${SIGNUP_CREDITS} free waiver credits`);
    expect(INTEGRATION_PRICING_LINE).toContain(`$${entry.priceCents / 100} for ${entry.credits} credits`);
    const matrix = integrationPlatforms.map((p) => platformHow(p) + JSON.stringify(platformStateFaq(p, stateWaiverLawPages[0])) + platformStateIntro(p, stateWaiverLawPages[0])).join(" ");
    for (const source of [text, matrix]) expect(source).not.toMatch(/6\.25|¢|\$18|\$260/);
  });

  it("makes none of the removed claims", () => {
    const pages = INTEGRATION_HTML_PATHS.map((p) => integrationHtml('<title></title><div id="root"></div>', p)).join(" ");
    for (const banned of [/tamper-proof/i, /guarantee/i, /legally binding/i, /state-(aware|compliant|appropriate)/i, /Waiver (pending|signed)" tag/i, /automatic(ally)? (language|translat)/i, /no guest arrives unsigned/i, /protects you/i]) {
      expect(pages).not.toMatch(banned);
    }
    // Writeback, tags and door codes appear only as things that do NOT happen.
    for (const i of INTEGRATIONS.filter((x) => x.status === "direct")) expect(i.limitations.join(" ")).toMatch(/Nothing is written back/);
    for (const p of integrationPlatforms) expect(platformStateIntro(p, stateWaiverLawPages[0])).toMatch(/does not adapt the wording/);
  });

  it("unavailable platforms never describe an automatic connection", () => {
    for (const p of integrationPlatforms.filter((x) => x.status === "unavailable")) {
      expect(platformHow(p)).toMatch(/no .* connection today/);
      expect(platformHow(p)).not.toMatch(/connects through|is emailed a signing link/);
    }
  });

  it("each page has its own title, description, canonical, one H1 and matching structured data in the first-load HTML", () => {
    const shell = readFileSync("index.html", "utf8").replace(/<div id="root">[\s\S]*?<\/div>/, '<div id="root"></div>');
    const titles = new Set<string>(), descriptions = new Set<string>();
    for (const path of INTEGRATION_HTML_PATHS) {
      const html = integrationHtml(shell, path)!;
      const title = /<title>(.*?)<\/title>/.exec(html)![1];
      const description = /<meta name="description" content="([^"]*)"/.exec(html)![1];
      titles.add(title); descriptions.add(description);
      expect(title.length, path).toBeLessThanOrEqual(70);
      expect(description.length, path).toBeLessThanOrEqual(160);
      expect(html).toContain(`<link rel="canonical" href="https://www.rentalwaivers.com${path}"`);
      expect(html.match(/<h1>/g), path).toHaveLength(1);
      expect(html).not.toMatch(/name="robots" content="[^"]*noindex/);
      const ld = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
      const faq = ld.find((x) => x["@type"] === "FAQPage");
      for (const q of faq.mainEntity) expect(html, path).toContain(`<h3>${q.name.replace(/&/g, "&amp;")}</h3>`);   // structured data matches visible text
      expect(ld.find((x) => x["@type"] === "BreadcrumbList").itemListElement.at(-1).item).toBe(`https://www.rentalwaivers.com${path}`);
    }
    expect(titles.size).toBe(INTEGRATION_HTML_PATHS.length);
    expect(descriptions.size).toBe(INTEGRATION_HTML_PATHS.length);
    for (const i of INTEGRATIONS) { expect(integrationTitle(i)).toBeTruthy(); expect(integrationDescription(i)).toBeTruthy(); }
  });

  it("the sitemap lists the hub and every platform and guide page exactly once", () => {
    const sitemap = readFileSync("public/sitemap-integrations.xml", "utf8");
    for (const path of INTEGRATION_HTML_PATHS) expect(sitemap.split(`<loc>https://www.rentalwaivers.com${path}</loc>`).length - 1, path).toBe(1);
  });
});
