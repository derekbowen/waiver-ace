import { AUTO_RECHARGE_MIN_CENTS, CREDIT_PACKAGES as VERIFIED_PACKAGES, SIGNUP_CREDITS, UNLIMITED_YEAR, creditUnitPrice } from "../../supabase/functions/_shared/billing-config";

/** Free credits every new account receives. */
export { SIGNUP_CREDITS };
export interface CreditPackage {
  id: string;
  credits: number;
  price: number;
  perWaiver: string;
  label: string;
  popular?: boolean;
  /** Whether auto-recharge may buy this pack. */
  autoRecharge: boolean;
}

export const CREDIT_PACKAGES: CreditPackage[] = VERIFIED_PACKAGES.map((p) => ({
  id: p.id, credits: p.credits, price: p.priceCents / 100,
  perWaiver: creditUnitPrice(p.priceCents, p.credits), label: p.label,
  popular: "popular" in p ? p.popular : false,
  autoRecharge: p.priceCents >= AUTO_RECHARGE_MIN_CENTS,
}));

/** Optional one-time offer shown to signed-in accounts once the backend supports it. */
export const UNLIMITED_YEAR_OFFER = { id: UNLIMITED_YEAR.id, price: UNLIMITED_YEAR.priceCents / 100, days: UNLIMITED_YEAR.days };

/** Smallest paid package: what a customer pays first after the free credits. */
export const ENTRY_PACKAGE = CREDIT_PACKAGES.reduce((a, b) => (b.price < a.price ? b : a));
/** Lowest per-waiver price across all packages, for "from X" wording. */
export const LOWEST_UNIT_PRICE = CREDIT_PACKAGES.reduce((a, b) => (b.price / b.credits < a.price / a.credits ? b : a)).perWaiver;

export type PackageId = (typeof CREDIT_PACKAGES)[number]["id"];

export type CreditStatus = "healthy" | "low" | "overdraft" | "paused";

export function getCreditStatus(balance: number): CreditStatus {
  if (balance > 10) return "healthy";
  if (balance >= 1) return "low";
  if (balance > -10) return "overdraft";
  return "paused";
}

export function getPackageById(id: string) {
  return CREDIT_PACKAGES.find((p) => p.id === id);
}

export function getCreditsForPackage(id: string): number {
  return getPackageById(id)?.credits ?? 0;
}
