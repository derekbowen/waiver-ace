// Only prospective operator accounts can enter this series; never backfill customers.
export const ONBOARDING_START = "2026-12-11T21:09:13Z";
export const ONBOARDING_AUDIENCE = "aud_4NKoqKifHe59dWaq6rRsWXwbjpo";
export const ONBOARDING_AUTOMATION = "aut_4NKpUnXcmX26B4CM4vxvjFMxxTl";
export type OnboardingIdentity = {
  createdAt: string; verified: boolean; email?: string; orgId?: string;
  consent?: { org_id?: string; accepted_at?: string; completed_at?: string; outcome?: string };
};
export function onboardingEligible(identity: OnboardingIdentity) {
  return Boolean(identity.verified && identity.email && identity.orgId &&
    Date.parse(identity.createdAt) >= Date.parse(ONBOARDING_START) &&
    identity.consent?.org_id === identity.orgId && identity.consent?.accepted_at &&
    !identity.consent?.completed_at);
}
export type ProviderResult = { status: number; body: any };
export type OnboardingProvider = (path: string, method: string, body: object) => Promise<ProviderResult>;
export async function enrollOnboarding(identity: OnboardingIdentity, suppressed: boolean, provider: OnboardingProvider) {
  if (!onboardingEligible(identity)) return "ineligible";
  if (suppressed) return "suppressed";
  // Creating is atomic and never overwrites shared contacts, memberships or opt-outs.
  // A retry after an ambiguous response hits the same workspace-unique email.
  const result = await provider("/contacts", "POST", {
    email: identity.email!.trim().toLowerCase(),
    audiences: [ONBOARDING_AUDIENCE],
    tags: ["rw-registered", "rw-onboarding-opt-in"],
  });
  if (result.status === 201 && result.body?.id) return "enrolled";
  if (result.status === 409) {
    const existing = result.body?.existing;
    if (existing?.unsubscribed === true) return "unsubscribed";
    const membership = existing?.audiences?.find((a: any) => a.id === ONBOARDING_AUDIENCE);
    if (membership && (membership.subscribed === true || membership.subscriber?.subscribed === true)) return "already_enrolled";
    // Shared PRNM or previously opted-out contacts require human ownership review.
    return "contact_review_required";
  }
  throw new Error(`Emailit enrollment failed (${result.status})`);
}