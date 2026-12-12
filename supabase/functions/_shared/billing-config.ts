/** Authoritative, verified checkout configuration. Prices are USD cents. */
export const SIGNUP_CREDITS = 100;
export const STANDARD_WAIVER_CREDITS = 1;
/** Optional one-time offer: completed waivers and e-signature requests use no credits for `days`. AI tools still do. */
export const UNLIMITED_YEAR = { id: "unlimited_year", priceCents: 100000, days: 365, label: "Unlimited waivers and e-signatures for 365 days" } as const;
/** Smallest pack auto-recharge may buy: tiny packs would recharge again almost at once. */
export const AUTO_RECHARGE_MIN_CENTS = 2000;
export const CREDIT_PACKAGES = [
  { id: "pkg_50", credits: 50, priceCents: 500, label: "Try it out" },
  { id: "pkg_100", credits: 100, priceCents: 1000, label: "" },
  { id: "pkg_200", credits: 200, priceCents: 2000, label: "Great for casual hosts" },
  { id: "pkg_550", credits: 550, priceCents: 5000, label: "" },
  { id: "pkg_1250", credits: 1250, priceCents: 10000, label: "The Sweet Spot", popular: true },
  { id: "pkg_3500", credits: 3500, priceCents: 25000, label: "" },
  { id: "pkg_8000", credits: 8000, priceCents: 50000, label: "For power hosts" },
] as const;

export const CHECKOUT_PACKAGES: Record<string, { credits: number; price: number; label: string }> =
  Object.fromEntries(CREDIT_PACKAGES.map((p) => [p.id, {
    credits: p.credits, price: p.priceCents, label: `${p.credits.toLocaleString("en-US")} Credits`,
  }]));

export function creditUnitPrice(priceCents: number, credits: number): string {
  const cents = priceCents / credits;
  return `${Number(cents.toFixed(2))}¢`;
}