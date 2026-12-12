import { UNLIMITED_YEAR } from "./billing-config.ts";

type PlanSession = {
  mode: string | null;
  payment_status: string;
  status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  metadata: Record<string, string> | null;
};

type Rpc = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };

/** True only for a fully paid checkout of the unlimited year at its exact price. */
export function paidUnlimitedYear(session: PlanSession): boolean {
  if (session.metadata?.plan !== UNLIMITED_YEAR.id) return false;
  if (session.mode !== "payment" || session.payment_status !== "paid") return false;
  if (session.status != null && session.status !== "complete") return false;
  return session.amount_total === UNLIMITED_YEAR.priceCents && (session.currency ?? "").toLowerCase() === "usd";
}

/**
 * Whether the plan exists in the database yet, and when this organization's plan ends.
 * A missing routine means the database change is not applied: the offer stays hidden and unsold.
 */
export async function unlimitedPlanState(db: Rpc, orgId: string): Promise<{ available: boolean; until: string | null }> {
  const { data, error } = await db.rpc("unlimited_plan_until", { p_org_id: orgId });
  if (error) return { available: false, until: null };
  return { available: true, until: typeof data === "string" ? data : null };
}

/** Once per Stripe reference; repeats report "duplicate" and change nothing. */
export async function grantUnlimitedYear(db: Rpc, orgId: string, referenceId: string) {
  const { data, error } = await db.rpc("grant_unlimited_year", { p_org_id: orgId, p_reference_id: referenceId });
  const result = (data ?? {}) as { outcome?: string; ends_at?: string };
  return { error, outcome: result.outcome ?? null, endsAt: result.ends_at ?? null };
}
