import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: {} } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/hooks/useNoindex", () => ({ useNoindex: () => {} }));
vi.mock("@/assets/logo.png", () => ({ default: "logo.png" }));

import Login from "@/pages/Login";
import { PricingSection } from "@/components/marketing/PricingSection";
import { FounderSection } from "@/components/marketing/FounderSection";
import { CREDIT_PACKAGES, SIGNUP_CREDITS } from "../../supabase/functions/_shared/billing-config";

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<><Login /><Where /></>} />
        <Route path="/signup" element={<><Login /><Where /></>} />
      </Routes>
    </MemoryRouter>
  );

describe("signup page", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it("/signup opens the registration form with the free credits offer", () => {
    renderAt("/signup");
    expect(screen.getByRole("heading", { name: "Create your free account" })).toBeInTheDocument();
    expect(screen.getByText(`${SIGNUP_CREDITS} free waiver credits included. No credit card required.`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
  });
  it("/login still opens sign-in for returning customers", () => {
    renderAt("/login");
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });
  it("an old referral link opens registration and keeps the code and campaign tags", async () => {
    renderAt("/login?ref=abc123&utm_source=emailit&utm_campaign=playgrounds");
    await waitFor(() => expect(screen.getByRole("heading", { name: "Create your free account" })).toBeInTheDocument());
    expect(screen.getByTestId("where").textContent).toBe("/signup?ref=abc123&utm_source=emailit&utm_campaign=playgrounds");
    expect(sessionStorage.getItem("referral_code")).toBe("ABC123");
    expect(JSON.parse(localStorage.getItem("rw_attribution")!)).toMatchObject({ ref: "ABC123", utm_source: "emailit", utm_campaign: "playgrounds" });
  });
});

describe("homepage pricing", () => {
  it("leads with the free credits, then lists paid packages from the billing configuration, smallest first", () => {
    render(<MemoryRouter><PricingSection /></MemoryRouter>);
    const free = screen.getByTestId("free-offer-card");
    const paid = screen.getByTestId("paid-packages");
    expect(within(free).getByText(`${SIGNUP_CREDITS} free credits`)).toBeInTheDocument();
    expect(free.compareDocumentPosition(paid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(free).getByRole("link", { name: "Start free" })).toHaveAttribute("href", "/signup");
    const rows = within(paid).getAllByRole("listitem");
    const sorted = [...CREDIT_PACKAGES].sort((a, b) => a.priceCents - b.priceCents);
    expect(rows).toHaveLength(sorted.length);
    rows.forEach((row, i) => {
      expect(row).toHaveTextContent(`${sorted[i].credits.toLocaleString()} credits`);
      expect(row).toHaveTextContent(`$${sorted[i].priceCents / 100}`);
    });
    expect(rows[0]).toHaveTextContent("Entry package");
    expect(rows[0]).toHaveTextContent("$20");
    expect(rows[0]).toHaveTextContent("200 credits");
  });
});

describe("founder section", () => {
  it("shows the approved copy, a text-message link and the signup button", () => {
    render(<MemoryRouter><FounderSection /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Built by a rental industry operator, for rental industry operators." })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Derek Bowen, founder of Rental Waivers" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "(909) 272-8096" })).toHaveAttribute("href", "sms:+19092728096");
    expect(screen.getByRole("link", { name: /Start Free — 100 Waiver Credits/ })).toHaveAttribute("href", "/signup");
  });
});

describe("public registration buttons", () => {
  it("only sign-in, sign-out and protected-page redirects still point at /login", () => {
    const allowed = new Set([
      "src/components/Footer.tsx", "src/components/CrmRoute.tsx", "src/App.tsx", "src/components/DashboardLayout.tsx",
      "src/components/ProtectedRoute.tsx", "src/components/marketing/SiteNav.tsx", "src/pages/ForgotPassword.tsx",
      "src/pages/Login.tsx", "src/pages/OAuthConsent.tsx", "src/pages/Pricing.tsx", "src/pages/MobileAppEntry.tsx",
      "src/lib/utility-page-heads.ts", // Metadata for the real sign-in page is not a registration link.
    ]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|json)$/.test(name) && !/\.test\./.test(name) && !allowed.has(p) && /["'`/]\/?login\b/.test(readFileSync(p, "utf8").replace(/\/\/.*$/gm, ""))) {
          if (/["'`]\/login|\.com\/login/.test(readFileSync(p, "utf8"))) offenders.push(p);
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
    // In the files that keep a sign-in link, the registration buttons use /signup.
    expect(readFileSync("src/components/marketing/SiteNav.tsx", "utf8").match(/to="\/signup"/g)).toHaveLength(2);
    expect(readFileSync("src/components/Footer.tsx", "utf8")).toContain('<Link to="/signup"');
  });
});
