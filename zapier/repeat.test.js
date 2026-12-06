// Waiver Completed: what the Zap does when the same notification reaches Zapier twice. No network; run with `npm test`.
const App = require('./index');
const perform = App.triggers.waiver_completed.operation.perform;
const waiver = { event: 'envelope.completed', event_id: 'ev-1', id: 'w1', template_id: 't1' };
const bundle = { cleanedRequest: waiver, inputData: {}, subscribeData: { id: 'hook-1' } };
const zWith = (answer) => {
  const calls = [];
  return { calls, console: { log() {} }, request: async (req) => { calls.push(req); if (answer instanceof Error) throw answer; return answer; } };
};
let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`}`);
};
(async () => {
  let z = zWith({ status: 200, data: { status: 'first', first: true } });
  check('first copy of an event runs the Zap once', (await perform(z, bundle)).length, 1);
  check('…after confirming receipt for this subscription and event', [z.calls[0].url.endsWith('/hooks/hook-1/receipts'), z.calls[0].method, z.calls[0].body], [true, 'POST', { event_id: 'ev-1' }]);
  z = zWith({ status: 200, data: { status: 'repeat', first: false } });
  check('second copy of the same event (answer was lost, sent again) runs nothing', (await perform(z, bundle)).length, 0);
  z = zWith(new Error('network down'));
  check('confirmation unreachable: the Zap still runs (never silently dropped)', (await perform(z, bundle)).length, 1);
  z = zWith({ status: 503, data: { error: 'Receipt confirmation is not available' } });
  check('confirmation not available yet: the Zap still runs', (await perform(z, bundle)).length, 1);
  z = zWith({ status: 200, data: { status: 'unknown', first: true } });
  check('event Rental Waivers does not recognise (for example a test send): the Zap still runs', (await perform(z, bundle)).length, 1);
  z = zWith({ status: 200, data: { status: 'repeat' } });
  check('a waiver for another template is filtered out without confirming', [(await perform(z, { ...bundle, inputData: { template_id: 't2' } })).length, z.calls.length], [0, 0]);
  console.log(`RESULT: ${failed ? failed + ' failed' : 'all checks passed'}`);
  process.exit(failed ? 1 : 0);
})();
