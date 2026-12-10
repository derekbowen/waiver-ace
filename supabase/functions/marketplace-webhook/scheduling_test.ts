import { assert, assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { verifyTimestampSignature } from "./signatures.ts";
import {
  cleanRules, handleEvent, readCalendly, readTidycal, remindAt, seal, unseal,
  type Rule, type SchedulingConfig, type SchedulingEvent, type SchedulingStore, type WaiverRef,
} from "./scheduling.ts";
import { calendlyConnect, tidycalConnect } from "./scheduling-api.ts";

const NOW = Date.parse("2026-12-10T12:00:00Z");
async function sign(secret: string, t: number, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return `t=${t},v1=${Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

Deno.test("signature: accepts the documented scheme, refuses altered, stale, unsigned and wrong-key deliveries", async () => {
  const body = '{"type":"booking.created","data":{"id":101,"name":"Zoë"}}', secret = "whsec_test_secret";
  const header = await sign(secret, 1000, body);
  assert(await verifyTimestampSignature({ secret, header, body, nowSeconds: 1100 }));
  assert(!(await verifyTimestampSignature({ secret, header, body: body + " ", nowSeconds: 1100 })));
  assert(!(await verifyTimestampSignature({ secret, header, body, nowSeconds: 1000 + 301 })));
  assert(!(await verifyTimestampSignature({ secret: "whsec_other", header, body, nowSeconds: 1100 })));
  assert(!(await verifyTimestampSignature({ secret, header: null, body, nowSeconds: 1100 })));
  assert(!(await verifyTimestampSignature({ secret: "", header, body, nowSeconds: 1100 })));
  assert(!(await verifyTimestampSignature({ secret, header: "t=1000,v1=", body, nowSeconds: 1100 })));
});

Deno.test("credentials are sealed: unreadable without the key, and never stored as plain text", async () => {
  const key = "k".repeat(64);
  const sealed = await seal({ token: "secret-token-value", signing_secret: "whsec_abc" }, key);
  assert(!sealed.includes("secret-token-value") && !sealed.includes("whsec_abc"));
  assertEquals((await unseal(sealed, key)).token, "secret-token-value");
  let failed = false;
  try { await unseal(sealed, "x".repeat(64)); } catch { failed = true; }
  assert(failed);
});

const tidy = (type: string, data: Record<string, unknown> = {}) => ({ id: "evt", type, created_at: "2026-12-10T12:00:00+00:00", data: {
  id: 101, booking_type_id: 7, starts_at: "2026-12-15T16:00:00.000000Z", timezone: "America/Denver",
  booking_type: { id: 7, title: "Corporate Yoga Session" }, contact: { name: "Ada Lovelace", email: "Ada@Example.com" },
  approved_at: null, cancelled_at: null, ...data } });
const cal = (event: string, payload: Record<string, unknown> = {}) => ({ event, created_at: "2026-12-10T12:00:00Z", payload: {
  uri: "https://api.calendly.com/scheduled_events/EV1/invitees/INV1", name: "Ada Lovelace", email: "ada@example.com", status: "active",
  timezone: "America/Denver", rescheduled: false, old_invitee: null,
  scheduled_event: { uri: "https://api.calendly.com/scheduled_events/EV1", name: "Corporate Yoga Session",
    start_time: "2026-12-15T16:00:00.000000Z", event_type: "https://api.calendly.com/event_types/ET7" }, ...payload } });

Deno.test("TidyCal and Calendly notices are read from their documented shapes", () => {
  const a = readTidycal(tidy("booking.created")) as any;
  assertEquals([a.kind, a.ref, a.typeId, a.email, a.awaitingApproval], ["confirmed", "101", "7", "ada@example.com", true]);
  assertEquals((readTidycal(tidy("booking.approved", { approved_at: "x" })) as any).awaitingApproval, false);
  assertEquals(readTidycal(tidy("booking.cancelled", { cancelled_at: "x" })).kind, "cancelled");
  assertEquals(readTidycal(tidy("booking.created", { cancelled_at: "x" })).kind, "cancelled"); // late retry of a cancelled booking
  assertEquals(readTidycal(tidy("booking.rescheduled")).kind, "rescheduled");
  assertEquals(readTidycal({ type: "webhook.test", data: {} }).kind, "test");
  assertEquals(readTidycal({ type: "payment.completed", data: { id: 9 } }).kind, "ignored");
  const c = readCalendly(cal("invitee.created")) as any;
  assertEquals([c.kind, c.ref, c.typeId, c.previousRef], ["confirmed", "INV1", "ET7", undefined]);
  const moved = readCalendly(cal("invitee.canceled", { status: "canceled", rescheduled: true })) as any;
  assertEquals([moved.kind, moved.movedOn], ["cancelled", true]);
  assertEquals(readCalendly({ event: "routing_form_submission.created", payload: {} }).kind, "ignored");
});

// In-memory stand-in for the store, with the same duplicate guard the database gives send().
function world(rules: Record<string, Rule>, types: { id: string; name: string; approval?: boolean }[] = [{ id: "7", name: "Corporate Yoga Session", approval: false }]) {
  const waivers = new Map<string, WaiverRef & { ref: string; date: string; remind_at: string | null; group: boolean }>();
  const emails: string[] = [], log: string[] = [];
  let seq = 0;
  // deno-lint-ignore no-explicit-any
  const w: any = {
    waivers, emails, log, active: true as boolean | null, config: { rules, types } as SchedulingConfig,
    store: {
      async find(ref: string) { return [...waivers.values()].find((x) => x.ref === ref) || null; },
      async cancel(x: WaiverRef) { const row = waivers.get(x.id)!; if (["sent", "viewed"].includes(row.status)) row.status = "canceled"; },
      async move(x: WaiverRef, s: any, signed: boolean) { const row = waivers.get(x.id)!; row.ref = s.ref; row.remind_at = s.remind_at; if (!signed) row.date = s.when; },
      async stillActive() { return w.active; },
      async send(ev: any, rule: Rule, s: any) {
        const id = `w${++seq}`;
        waivers.set(id, { id, status: "sent", signatures: 0, remind_hours: rule.remind_hours, ref: ev.ref, date: s.when, remind_at: s.remind_at, group: rule.mode === "group" });
        emails.push(ev.email);
        return { status: 201, outcome: "sent", body: { success: true, envelope_id: id } };
      },
      async log(_id: string, type: string) { log.push(type); },
    } as SchedulingStore,
    run: (ev: SchedulingEvent) => handleEvent(ev, w.config, w.store, NOW),
  };
  return w;
}
const ON: Rule = { enabled: true, template_id: "t1", mode: "individual", remind_hours: 24 };

Deno.test("a confirmed booking sends one waiver; repeats and later updates send nothing more", async () => {
  const w = world({ "7": ON });
  assertEquals((await w.run(readTidycal(tidy("booking.created")))).outcome, "sent");
  assertEquals((await w.run(readTidycal(tidy("booking.created")))).outcome, "duplicate");
  assertEquals((await w.run(readTidycal(tidy("booking.approved", { approved_at: "x" })))).outcome, "duplicate");
  assertEquals(w.emails.length, 1);
  assertEquals([...w.waivers.values()][0].remind_at, "2026-12-14T16:00:00.000Z");
});

Deno.test("booking types without a rule, or switched off, send nothing", async () => {
  assertEquals((await world({}).run(readTidycal(tidy("booking.created")))).outcome, "skipped");
  const off = world({ "7": { ...ON, enabled: false } });
  assertEquals((await off.run(readCalendly(cal("invitee.created")))).outcome, "skipped");
  assertEquals(off.emails.length, 0);
});

Deno.test("TidyCal: a booking waiting for approval sends on approval, not before", async () => {
  const w = world({ "7": ON }, [{ id: "7", name: "Corporate Yoga Session", approval: true }]);
  assertEquals((await w.run(readTidycal(tidy("booking.created")))).outcome, "skipped");
  assertEquals((await w.run(readTidycal(tidy("booking.approved", { approved_at: "x" })))).outcome, "sent");
  assertEquals(w.emails.length, 1);
});

Deno.test("cancelling withdraws an unsigned waiver, keeps a signed one, and a late confirmation cannot revive it", async () => {
  const w = world({ "7": ON });
  await w.run(readTidycal(tidy("booking.created")));
  assertEquals((await w.run(readTidycal(tidy("booking.cancelled", { cancelled_at: "x" })))).body.cancelled, true);
  assertEquals([...w.waivers.values()][0].status, "canceled");
  w.active = false; // the provider now reports the booking as cancelled
  assertEquals((await w.run(readTidycal(tidy("booking.created")))).outcome, "skipped");
  w.active = null;  // provider unreachable: still no second waiver for a booking we already withdrew
  assertEquals((await w.run(readTidycal(tidy("booking.created")))).outcome, "failed");
  assertEquals(w.emails.length, 1);

  const s = world({ ET7: ON }, [{ id: "ET7", name: "Corporate Yoga Session" }]);
  await s.run(readCalendly(cal("invitee.created")));
  [...s.waivers.values()][0].status = "completed";
  const r = await s.run(readCalendly(cal("invitee.canceled", { status: "canceled" })));
  assertEquals([r.body.cancelled, [...s.waivers.values()][0].status], [false, "completed"]);
});

Deno.test("a cancellation with no waiver, or for a booking never confirmed, changes nothing", async () => {
  const w = world({ "7": ON });
  assertEquals((await w.run(readTidycal(tidy("booking.cancelled", { cancelled_at: "x" })))).outcome, "skipped");
  assertEquals(w.waivers.size, 0);
});

Deno.test("TidyCal reschedule keeps the same waiver and moves its date and reminder", async () => {
  const w = world({ "7": ON });
  await w.run(readTidycal(tidy("booking.created")));
  const r = await w.run(readTidycal(tidy("booking.rescheduled", { starts_at: "2026-12-20T16:00:00.000000Z" })));
  assertEquals([r.outcome, r.body.new_waiver, w.waivers.size, w.emails.length], ["rescheduled", false, 1, 1]);
  assertEquals([...w.waivers.values()][0].remind_at, "2026-12-19T16:00:00.000Z");
});

Deno.test("Calendly reschedule (cancel + new invitee) carries the waiver over, in either order, with retries", async () => {
  const moved = cal("invitee.created", { uri: "https://api.calendly.com/scheduled_events/EV2/invitees/INV2",
    old_invitee: "https://api.calendly.com/scheduled_events/EV1/invitees/INV1",
    scheduled_event: { name: "Corporate Yoga Session", start_time: "2026-12-20T16:00:00Z", event_type: "https://api.calendly.com/event_types/ET7" } });
  const gone = cal("invitee.canceled", { status: "canceled", rescheduled: true });
  for (const order of [[gone, moved], [moved, gone]]) {
    const w = world({ ET7: ON }, [{ id: "ET7", name: "Corporate Yoga Session" }]);
    await w.run(readCalendly(cal("invitee.created")));
    for (const notice of order) await w.run(readCalendly(notice));
    assertEquals((await w.run(readCalendly(moved))).outcome, "duplicate"); // retry of the new booking
    const only = [...w.waivers.values()];
    assertEquals([only.length, only[0].status, only[0].ref, w.emails.length], [1, "sent", "INV2", 1]);
    // A real cancellation of the moved booking still withdraws that one waiver.
    await w.run(readCalendly({ ...moved, event: "invitee.canceled", payload: { ...moved.payload, status: "canceled", rescheduled: false } }));
    assertEquals(only[0].status, "canceled");
  }
});

Deno.test("a signed waiver survives a reschedule unchanged; a booking without an email is reported", async () => {
  const w = world({ "7": ON });
  await w.run(readTidycal(tidy("booking.created")));
  const row = [...w.waivers.values()][0]; row.status = "completed"; const before = row.date;
  await w.run(readTidycal(tidy("booking.rescheduled", { starts_at: "2026-12-20T16:00:00.000000Z" })));
  assertEquals([row.status, row.date, row.remind_at], ["completed", before, null]);
  const n = await world({ "7": ON }).run(readTidycal(tidy("booking.created", { contact: { name: "No Email", email: "" } })));
  assert(n.outcome === "skipped" && !!n.problem);
});

Deno.test("reminder timing and rule clean-up", () => {
  assertEquals(remindAt("2026-12-15T16:00:00Z", 24, NOW), "2026-12-14T16:00:00.000Z");
  assertEquals(remindAt("2026-12-10T13:00:00Z", 24, NOW), null); // already inside the window: the request itself just went out
  assertEquals(remindAt("2026-12-15T16:00:00Z", 0, NOW), null);
  const rules = cleanRules({ "7": { enabled: true, template_id: "someone-elses", mode: "group", remind_hours: 5 }, "99": { enabled: true } },
    [{ id: "7", name: "Yoga" }], new Set(["t1"]));
  assertEquals(rules, { "7": { enabled: true, template_id: null, mode: "group", remind_hours: 0 } });
});

Deno.test("connecting registers exactly the supported events and keeps the signing secret", async () => {
  const calls: { url: string; method: string; body: any }[] = [];
  const fake = (routes: Record<string, unknown>) => (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(String(init.body)) : null });
    const key = `${init.method || "GET"} ${url.split("?")[0]}`;
    return new Response(JSON.stringify(routes[key] ?? {}), { status: key in routes ? (init.method === "POST" ? 201 : 200) : 404 });
  }) as typeof fetch;
  const t = await tidycalConnect("tok", "https://x/hook?connection=1", fake({
    "GET https://tidycal.com/api/me": { name: "Michelle", email: "m@example.com" },
    "POST https://tidycal.com/api/webhooks": { data: { id: 12, secret: "whsec_abc" } },
    "GET https://tidycal.com/api/booking-types": { data: [{ id: 7, title: "Corporate Yoga Session", approval_required: true }] },
  }));
  assertEquals([t.webhook.id, t.signing_secret, t.types[0]], ["12", "whsec_abc", { id: "7", name: "Corporate Yoga Session", url: undefined, approval: true }]);
  assertEquals(calls.find((c) => c.method === "POST")!.body.events, ["booking.created", "booking.approved", "booking.cancelled", "booking.rescheduled"]);

  calls.length = 0;
  const c = await calendlyConnect("tok", "https://x/hook?connection=2", fake({
    "GET https://api.calendly.com/users/me": { resource: { uri: "https://api.calendly.com/users/U1", current_organization: "https://api.calendly.com/organizations/O1", name: "Michelle", email: "m@example.com" } },
    "POST https://api.calendly.com/webhook_subscriptions": { resource: { uri: "https://api.calendly.com/webhook_subscriptions/S1" } },
    "GET https://api.calendly.com/event_types": { collection: [{ uri: "https://api.calendly.com/event_types/ET7", name: "Corporate Yoga Session" }], pagination: {} },
  }));
  const post = calls.find((x) => x.method === "POST")!.body;
  assertEquals([post.events, post.scope, post.signing_key === c.signing_secret, c.signing_secret.length], [["invitee.created", "invitee.canceled"], "user", true, 64]);
  assertEquals(c.types[0].id, "ET7");
});

Deno.test("a booking verification outage asks for a retry and does not send or charge", async () => {
  const w = world({ "7": ON });
  w.active = null;
  const result = await w.run(readTidycal(tidy("booking.created")));
  assertEquals(result.status, 502);
  assertEquals(result.body.retry, true);
  assertEquals(w.emails.length, 0);
});

Deno.test("a failed invitation retries through the original duplicate guard instead of being reported as delivered", async () => {
  const w = world({ "7": ON });
  await w.run(readTidycal(tidy("booking.created")));
  const waiver = [...w.waivers.values()][0];
  waiver.delivered = false;
  w.store.send = async () => ({status:200,outcome:"sent",body:{envelope_id:waiver.id,email_sent:true}});
  const result = await w.run(readTidycal(tidy("booking.created")));
  assertEquals(result.outcome, "sent");
  assertEquals(result.body.envelope_id, waiver.id);
  assertEquals(w.waivers.size, 1);
});
