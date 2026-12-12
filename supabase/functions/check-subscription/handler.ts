interface SubscriptionState { subscribed: boolean; renews_at: string | null; subscription_id: string | null }
export interface SubscriptionDeps {
  cors: Record<string, string>;
  user(token: string): Promise<{ id: string; email_confirmed_at?: string | null } | null>;
  organization(userId: string, token: string): Promise<string | null>;
  customer(orgId: string): Promise<string | null>;
  subscription(customerId: string): Promise<SubscriptionState>;
  save(orgId: string, state: SubscriptionState): Promise<void>;
}
/** Billing is organization-owned, never located using a caller's email address. */
export function subscriptionHandler(deps: SubscriptionDeps) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status,
    headers: { ...deps.cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: deps.cors });
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    try {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
      const user = token ? await deps.user(token) : null;
      if (!user) return json({ error: 'Please sign in again.' }, 401);
      if (!user.email_confirmed_at) return json({ error: 'Confirm your email before opening billing.' }, 403);
      const orgId = await deps.organization(user.id, token);
      if (!orgId) return json({ error: 'Only an account administrator can open billing.' }, 403);
      const customerId = await deps.customer(orgId);
      // No saved billing account means no subscription; do not search Stripe or overwrite a wallet.
      if (!customerId) return json({ subscribed: false, renews_at: null });
      const state = await deps.subscription(customerId);
      await deps.save(orgId, state);
      return json({ subscribed: state.subscribed, renews_at: state.renews_at });
    } catch {
      console.error('check-subscription failed');
      return json({ error: 'We could not check your billing right now.' }, 500);
    }
  };
}
