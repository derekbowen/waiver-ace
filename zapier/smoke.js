// Runs the Zapier app's own code against the live Rental Waivers API. Sends no email and creates no waiver.
// Usage: RW_API_KEY=wf_... node smoke.js
const zapier = require('zapier-platform-core');
const App = require('./index');
const appTester = zapier.createAppTester(App);
const authData = { api_key: process.env.RW_API_KEY };
const ok = (label, detail) => console.log(`PASS  ${label}${detail ? ` (${detail})` : ''}`);

(async () => {
  const me = await appTester(App.authentication.test, { authData });
  if (!me.organization) throw new Error('connection test returned no account');
  ok('connection test', `account "${me.organization}", ${me.credits_remaining} credits`);

  try {
    await appTester(App.authentication.test, { authData: { api_key: 'rwa_not_a_regular_key' } });
    throw new Error('an agent-style key was accepted');
  } catch (e) {
    if (!/wf_/.test(e.message)) throw e;
    ok('wrong key type is refused with a clear message');
  }

  const templates = await appTester(App.triggers.template.operation.perform, { authData, meta: {} });
  if (!templates.length || !templates[0].id || !templates[0].name) throw new Error('template dropdown is empty');
  ok('template dropdown', `${templates.length} active template(s), first: ${templates[0].name}`);

  const samples = await appTester(App.triggers.waiver_completed.operation.performList, { authData, inputData: {} });
  if (!samples.length) throw new Error('no sample completions');
  for (let i = 1; i < samples.length; i++) if (samples[i - 1].signed_at < samples[i].signed_at) throw new Error('not newest signature first');
  ok('Waiver Completed sample data', `${samples.length} rows, newest signature first: ${samples[0].signed_at}`);

  const sent = await appTester(App.triggers.waiver_sent.operation.perform, { authData, inputData: {} });
  if (sent.some((w) => w.status === 'draft')) throw new Error('a draft was returned as sent');
  if (new Set(sent.map((w) => w.id)).size !== sent.length) throw new Error('duplicate ids');
  ok('New Waiver Sent polling', `${sent.length} waivers, 0 drafts, ids unique`);

  const sub = await appTester(App.triggers.waiver_completed.operation.performSubscribe, {
    authData, targetUrl: 'https://hooks.zapier.com/hooks/standard/000/rw-smoke', inputData: {},
  });
  if (!sub.id) throw new Error('no subscription id');
  ok('subscribe (Zap switched on)', `subscription ${sub.id}`);
  const unsub = await appTester(App.triggers.waiver_completed.operation.performUnsubscribe, { authData, subscribeData: sub });
  if (unsub.removed !== 1) throw new Error('unsubscribe removed ' + unsub.removed);
  ok('unsubscribe (Zap switched off)', 'removed 1');

  const payload = { event: 'envelope.completed', id: 'x', template_id: 't1' };
  const hit = await appTester(App.triggers.waiver_completed.operation.perform, { authData, cleanedRequest: payload, inputData: {} });
  const filtered = await appTester(App.triggers.waiver_completed.operation.perform, { authData, cleanedRequest: payload, inputData: { template_id: 't2' } });
  if (hit.length !== 1 || filtered.length !== 0) throw new Error('hook perform filter');
  ok('incoming notification becomes exactly one Zap run; other templates are filtered out');

  const found = await appTester(App.searches.find_waiver.operation.perform, { authData, inputData: { waiver_id: samples[0].waiver_id } });
  const missing = await appTester(App.searches.find_waiver.operation.perform, { authData, inputData: { waiver_id: '00000000-0000-0000-0000-000000000000' } });
  if (found.length !== 1 || missing.length !== 0) throw new Error('find waiver');
  ok('Find Waiver', 'found 1, unknown id returns nothing');
  console.log('RESULT: all checks passed');
})().catch((e) => { console.error('FAIL ', e.message); process.exit(1); });
