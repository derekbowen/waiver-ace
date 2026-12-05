import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { processBooking, type Claim, type FlowDeps, type Waiver } from "./flow.ts";
import { PROVIDERS } from "./providers.ts";
import type { Booking } from "./providers.ts";

// In-memory stand-in with the same rules as claim_integration_booking (proved separately
// against real Postgres by scripts/test-booking-migration.sh).
function world() {
  const bookings = new Map<string, { id: string; state: string; envelope_id: string | null; claimedAt: number; attempts: number }>();
  const waivers = new Map<string, Waiver>();
  const delivered: string[] = [];           // emails that actually left
  const sentKeys = new Set<string>();       // provider-side idempotency
  let now = 0, seq = 0;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const byId = (id: string) => [...bookings.values()].find((b) => b.id === id)!;
  const live = (id: string | null) => { const x = id ? waivers.get(id) : undefined; return x && !["canceled", "expired"].includes(x.status) ? x : null; };
  const w = {
    bookings, waivers, delivered, failSend: false, crashAfterCreate: false, crashAfterSend: false, claimDown: false,
    advance(ms: number) { now += ms; },
    deps(scope: string): FlowDeps {
      return {
        async claim(reservationId): Promise<Claim> {
          if (w.claimDown) throw new Error("Booking could not be claimed");
          const key = `${scope}|${reservationId}`;
          const row = bookings.get(key);          // check-and-insert with no await in between = atomic here
          if (!row) { const id = `b${++seq}`; bookings.set(key, { id, state: "claimed", envelope_id: null, claimedAt: now, attempts: 1 }); await tick(); return { booking_id: id, action: "create", envelope_id: null, attempt: 1 }; }
          if (row.state === "sent") return { booking_id: row.id, action: "duplicate", envelope_id: row.envelope_id, attempt: row.attempts };
          if (row.state === "claimed" && now - row.claimedAt < 120_000) return { booking_id: row.id, action: "in_progress", envelope_id: row.envelope_id, attempt: row.attempts };
          const existing = live(row.envelope_id);
          row.state = "claimed"; row.claimedAt = now; row.attempts += 1;
          return { booking_id: row.id, action: existing ? "resend" : "create", envelope_id: existing ? existing.id : null, attempt: row.attempts };
        },
        async loadWaiver(id) { await tick(); return live(id); },
        async createWaiver(claim) {
          await tick();
          const row = byId(claim.booking_id);    // from here to the link: no await = one transaction
          if (row.state !== "claimed" || row.attempts !== claim.attempt) return null;
          const existing = live(row.envelope_id);
          if (existing) return existing;
          const waiver = { id: `w${++seq}`, signing_token: `t${seq}`, status: "sent" };
          waivers.set(waiver.id, waiver); row.envelope_id = waiver.id;
          if (w.crashAfterCreate) { w.crashAfterCreate = false; throw new Crash(); }
          return waiver;
        },
        async sendRequest(waiver) {
          await tick();
          if (w.failSend) return { success: false, error: "provider down" };
          const key = `marketplace-waiver-request:${waiver.id}`;
          if (!sentKeys.has(key)) { sentKeys.add(key); delivered.push(waiver.id); }
          if (w.crashAfterSend) { w.crashAfterSend = false; throw new Crash(); }
          return { success: true };
        },
        async mark(claim, state) { const row = byId(claim.booking_id); if (row.attempts === claim.attempt && row.state === "claimed") row.state = state; },
      };
    },
  };
  return w;
}
// A crash is a worker that dies: nothing after it runs, including the failure bookkeeping.
class Crash extends Error {}
async function run(deps: FlowDeps, booking: Booking) {
  const dying: FlowDeps = { ...deps, mark: async (c, state, error) => { if (state === "sent") await deps.mark(c, state, error); else throw new Crash(); } };
  try { return await processBooking(dying, booking); } catch (e) { if (e instanceof Crash) return null; throw e; }
}
const booking: Booking = { reservationId: "R-1", name: "Guest", email: "guest@example.com" };

Deno.test("simultaneous notices for one booking create one waiver and send one email, on every provider", async () => {
  for (const platform of Object.keys(PROVIDERS)) {
    const w = world();
    const results = await Promise.all(Array.from({ length: 25 }, () => processBooking(w.deps(`org1|${platform}`), booking)));
    assertEquals(w.waivers.size, 1, platform);
    assertEquals(w.delivered.length, 1, platform);
    assertEquals(results.filter((r) => r.status === 201).length, 1, platform);
    assertEquals(results.filter((r) => r.status === 503).length, 24, platform);
    // The provider's retry of a 503 finds the finished booking.
    assertEquals((await processBooking(w.deps(`org1|${platform}`), booking)).body.duplicate, true, platform);
    assertEquals(w.delivered.length, 1, platform);
  }
});

Deno.test("a booking update after a successful send does not send again", async () => {
  const w = world();
  assertEquals((await processBooking(w.deps("org1|hostaway"), booking)).status, 201);
  for (let i = 0; i < 3; i++) assertEquals((await processBooking(w.deps("org1|hostaway"), booking)).status, 200);
  assertEquals([w.waivers.size, w.delivered.length], [1, 1]);
});

Deno.test("the same reservation number in another organization or provider is a separate booking", async () => {
  const w = world();
  await processBooking(w.deps("org1|hostaway"), booking);
  await processBooking(w.deps("org2|hostaway"), booking);
  await processBooking(w.deps("org1|smoobu"), booking);
  assertEquals([w.waivers.size, w.delivered.length], [3, 3]);
});

Deno.test("a failed email is reported as failed, and the retry re-sends the same waiver", async () => {
  const w = world();
  w.failSend = true;
  const first = await processBooking(w.deps("org1|hostaway"), booking);
  assertEquals([first.status, first.body.email_sent, w.delivered.length], [502, false, 0]);
  assertEquals([...w.bookings.values()][0].state, "send_failed");
  w.failSend = false;
  const retry = await processBooking(w.deps("org1|hostaway"), booking);
  assertEquals([retry.status, retry.body.email_sent, w.waivers.size, w.delivered.length], [200, true, 1, 1]);
});

Deno.test("crash right after claiming: retried later, one waiver", async () => {
  const w = world();
  await w.deps("org1|hostaway").claim("R-1");                  // worker died holding the claim
  assertEquals((await processBooking(w.deps("org1|hostaway"), booking)).status, 503);
  w.advance(121_000);
  assertEquals((await processBooking(w.deps("org1|hostaway"), booking)).status, 201);
  assertEquals([w.waivers.size, w.delivered.length], [1, 1]);
});

Deno.test("crash right after the waiver was created and linked: retry re-sends it, no second waiver", async () => {
  const w = world();
  w.crashAfterCreate = true;
  assertEquals(await run(w.deps("org1|hostaway"), booking), null);
  assertEquals([w.waivers.size, w.delivered.length], [1, 0]);
  w.advance(121_000);
  const retry = await processBooking(w.deps("org1|hostaway"), booking);
  assertEquals([retry.status, w.waivers.size, w.delivered.length], [200, 1, 1]);
});

Deno.test("crash after the email left but before it was recorded: retry does not deliver a second email", async () => {
  const w = world();
  w.crashAfterSend = true;
  assertEquals(await run(w.deps("org1|hostaway"), booking), null);
  assertEquals(w.delivered.length, 1);
  w.advance(121_000);
  const retry = await processBooking(w.deps("org1|hostaway"), booking);
  assertEquals([retry.status, w.waivers.size, w.delivered.length], [200, 1, 1]);
  assertEquals([...w.bookings.values()][0].state, "sent");
});

Deno.test("a waiver the guest already signed is never re-sent", async () => {
  const w = world();
  w.failSend = true;
  await processBooking(w.deps("org1|hostaway"), booking);
  w.failSend = false;
  [...w.waivers.values()][0].status = "completed";
  const retry = await processBooking(w.deps("org1|hostaway"), booking);
  assertEquals([retry.status, w.delivered.length], [200, 0]);
});

Deno.test("worker A stalls past the timeout, B takes over, A resumes: one waiver, one email, B's result stands", async () => {
  const w = world();
  const A = w.deps("org1|hostaway"), B = w.deps("org1|hostaway");
  const claimA = await A.claim("R-1");
  w.advance(121_000);
  // B runs the whole flow while A is still stalled.
  const b = await processBooking(B, booking);
  assertEquals([b.status, w.waivers.size, w.delivered.length], [201, 1, 1]);
  // A wakes up holding its old ownership number.
  assertEquals(await A.createWaiver(claimA, booking), null);
  await A.mark(claimA, "failed", "late");
  await A.mark(claimA, "send_failed", "late");
  assertEquals([w.waivers.size, w.delivered.length, [...w.bookings.values()][0].state], [1, 1, "sent"]);

  // Same again, but A resumes in the middle of B's work.
  const v = world();
  const A2 = v.deps("org1|hostaway");
  const stalled: FlowDeps = { ...A2, claim: async (id) => { const c = await A2.claim(id); v.advance(121_000); await new Promise((r) => setTimeout(r, 5)); return c; } };
  const [ra, rb] = await Promise.all([processBooking(stalled, booking), (async () => { await new Promise((r) => setTimeout(r, 1)); return processBooking(v.deps("org1|hostaway"), booking); })()]);
  assertEquals([ra.status, rb.status].sort(), [201, 503]);
  assertEquals([v.waivers.size, v.delivered.length, [...v.bookings.values()][0].state], [1, 1, "sent"]);
});

Deno.test("if the duplicate guard is unavailable, no waiver is created and no email is sent", async () => {
  const w = world();
  w.claimDown = true;
  let failed = false;
  try { await processBooking(w.deps("org1|hostaway"), booking); } catch { failed = true; }
  assertEquals([failed, w.waivers.size, w.delivered.length], [true, 0, 0]);
});

Deno.test("the handler has one waiver-creation path, behind the guard, and never changes a provider booking", async () => {
  const read = (f: string) => Deno.readTextFile(new URL(f, import.meta.url));
  const index = await read("./index.ts");
  // No direct insert at all: waivers are created only by the database routine.
  assertEquals(index.split('from("envelopes").insert').length - 1, 0);
  assertEquals(index.split('rpc("create_integration_waiver"').length - 1, 1);
  assertEquals(index.split('from("integration_bookings")').length - 1, 0);
  assertEquals(index.split("processBooking(").length - 1, 1);
  assertEquals(index.split("sendEmail(").length - 1, 1);
  assertEquals(index.includes("idempotencyKey: `marketplace-waiver-request:${waiver.id}`"), true);
  assertEquals(index.indexOf("claim_integration_booking") > 0, true);
  // Outbound provider calls: token, subscribe, read. No PUT, PATCH or DELETE anywhere.
  const api = await read("./provider-api.ts");
  assertEquals(/method:\s*"(PUT|PATCH|DELETE)"/.test(api + index), false);
  assertEquals(/status:\s*"(reserved|confirmed)"/.test(api), false);
  const completion = await read("../send-completion-email/index.ts");
  assertEquals(/guesty/i.test(completion), false);
});
