// Only prospective operator accounts can enter this series; never backfill customers.
export const ONBOARDING_START = "2026-12-11T21:09:13Z";
export const ONBOARDING_AUDIENCE = "aud_4NKoqKifHe59dWaq6rRsWXwbjpo";
export const ONBOARDING_AUTOMATION = "aut_4NKpUnXcmX26B4CM4vxvjFMxxTl";
export type OnboardingEnrollment = {
  org_id?: string; accepted_at?: string; requested_at?: string; basis?: string;
  completed_at?: string; outcome?: string;
};
export type OnboardingIdentity = {
  createdAt: string; verified: boolean; email?: string; orgId?: string;
  consent?: OnboardingEnrollment;
};
/** Server-only setup records the owner-approved automatic series, never browser metadata. */
export function businessOnboardingEnrollment(identity: OnboardingIdentity, now: string): OnboardingEnrollment | undefined {
  if (!identity.verified || !identity.email || !identity.orgId ||
    !(Date.parse(identity.createdAt) >= Date.parse(ONBOARDING_START))) return undefined;
  if (identity.consent?.org_id === identity.orgId) return identity.consent;
  if (identity.consent?.org_id) return undefined;
  return { org_id: identity.orgId, requested_at: now, basis: "account_onboarding" };
}
export function onboardingEligible(identity: OnboardingIdentity) {
  return Boolean(identity.verified && identity.email && identity.orgId &&
    Date.parse(identity.createdAt) >= Date.parse(ONBOARDING_START) &&
    identity.consent?.org_id === identity.orgId && (identity.consent?.accepted_at ||
      (identity.consent?.basis === "account_onboarding" && identity.consent?.requested_at)) &&
    !identity.consent?.completed_at);
}
export type ProviderResult = { status: number; body: any };
export type OnboardingProvider = (path: string, method: string, body?: object) => Promise<ProviderResult>;
function membershipState(contact: any) {
  if (contact?.unsubscribed === true) return "unsubscribed";
  const membership = contact?.audiences?.find((a: any) => a.id === ONBOARDING_AUDIENCE);
  if (!membership) return "missing";
  return membership.subscribed === true || membership.subscriber?.subscribed === true ? "subscribed" : "unsubscribed";
}
export async function enrollOnboarding(identity: OnboardingIdentity, suppressed: boolean, provider: OnboardingProvider) {
  if (!onboardingEligible(identity)) return "ineligible";
  if (suppressed) return "suppressed";
  // Creating is atomic and never overwrites shared contacts, memberships or opt-outs.
  // A retry after an ambiguous response hits the same workspace-unique email.
  const result = await provider("/contacts", "POST", {
    email: identity.email!.trim().toLowerCase(),
    audiences: [ONBOARDING_AUDIENCE],
    tags: ["rw-registered"],
  });
  if (result.status === 201 && result.body?.id && membershipState(result.body) === "subscribed") return "enrolled";
  if (result.status === 409) {
    const existing = result.body?.existing;
    const state = membershipState(existing);
    if (state === "unsubscribed") return "unsubscribed";
    if (state === "subscribed") return "already_enrolled";
    if (!existing?.id || existing.email?.trim().toLowerCase() !== identity.email!.trim().toLowerCase()) return "contact_review_required";
    // Unlike subscriber creation, bulk addition never resubscribes an existing
    // membership and never replaces other audiences, names, tags or custom fields.
    const added = await provider("/contacts/bulk", "POST", {
      action: "add_to_audience", ids: [existing.id], audience_id: ONBOARDING_AUDIENCE,
    });
    if (added.status !== 200 || added.body?.processed !== 1) throw new Error(`Emailit membership failed (${added.status})`);
    const checked = await provider(`/contacts/${encodeURIComponent(existing.id)}`, "GET");
    if (checked.status !== 200) throw new Error(`Emailit membership verification failed (${checked.status})`);
    if (membershipState(checked.body) === "subscribed") return "enrolled";
    if (membershipState(checked.body) === "unsubscribed") return "unsubscribed";
    throw new Error("Emailit onboarding membership is missing");
  }
  throw new Error(`Emailit enrollment failed (${result.status})`);
}