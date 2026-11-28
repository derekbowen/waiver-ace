import { CREDIT_PACKAGES as VERIFIED_PACKAGES, creditUnitPrice } from "../../supabase/functions/_shared/billing-config";
export interface CreditPackage {
  id: string;
  credits: number;
  price: number;
  perWaiver: string;
  label: string;
  popular?: boolean;
}

export const CREDIT_PACKAGES: CreditPackage[] = VERIFIED_PACKAGES.map((p) => ({
  id: p.id, credits: p.credits, price: p.priceCents / 100,
  perWaiver: creditUnitPrice(p.priceCents, p.credits), label: p.label,
  popular: "popular" in p ? p.popular : false,
}));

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
