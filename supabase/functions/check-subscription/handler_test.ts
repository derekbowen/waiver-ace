import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { subscriptionHandler, type SubscriptionDeps } from './handler.ts';
const post = (token = 'good') => new Request('http://local/check-subscription', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' });
function setup(over: Partial<SubscriptionDeps> = {}) {
  const calls = { customers: [] as string[], subscriptions: [] as string[], saved: [] as string[] };
  const handler = subscriptionHandler({ cors: {}, user: async t => t === 'good' ? { id: 'user-a', email_confirmed_at: '2026-12-12' } : null,
    organization: async () => 'org-a', customer: async org => { calls.customers.push(org); return 'cus_owned'; },
    subscription: async id => { calls.subscriptions.push(id); return { subscribed: true, renews_at: null, subscription_id: 'sub_owned' }; },
    save: async org => { calls.saved.push(org); }, ...over });
  return { handler, calls };
}
Deno.test('signed-out callers cannot query billing', async () => {
  const { handler, calls } = setup(); assertEquals((await handler(post('bad'))).status, 401); assertEquals(calls.customers, []);
});
Deno.test('unconfirmed emails cannot query another customer', async () => {
  const { handler, calls } = setup({ user: async () => ({ id: 'user-a' }) });
  assertEquals((await handler(post())).status, 403); assertEquals(calls.subscriptions, []);
});
Deno.test('non-admin or removed members cannot query billing', async () => {
  const { handler, calls } = setup({ organization: async () => null });
  assertEquals((await handler(post())).status, 403); assertEquals(calls.customers, []);
});
Deno.test('billing queries only the customer saved on the authorized organization', async () => {
  const { handler, calls } = setup(); const result = await handler(post());
  assertEquals(result.status, 200); assertEquals(await result.json(), { subscribed: true, renews_at: null });
  assertEquals(calls, { customers: ['org-a'], subscriptions: ['cus_owned'], saved: ['org-a'] });
});
Deno.test('no saved customer never falls back to an email lookup or changes a wallet', async () => {
  const { handler, calls } = setup({ customer: async () => null });
  assertEquals(await (await handler(post())).json(), { subscribed: false, renews_at: null });
  assertEquals(calls.subscriptions, []); assertEquals(calls.saved, []);
});
Deno.test('billing errors fail closed without exposing provider details', async () => {
  const { handler, calls } = setup({ customer: async () => { throw new Error('private database detail'); } });
  const result = await handler(post()); assertEquals(result.status, 500);
  assertEquals(await result.json(), { error: 'We could not check your billing right now.' }); assertEquals(calls.subscriptions, []);
});
