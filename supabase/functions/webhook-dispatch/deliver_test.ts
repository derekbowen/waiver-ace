import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { type Claimed, deliver } from "./deliver.ts";

const row: Claimed = {
  delivery_id: "d1", attempt: 2, url: "https://hooks.example.com/x", secret: "whsec_test", endpoint_active: true,
  event_id: "ev-1", event_type: "envelope.completed", payload: { event: "envelope.completed", id: "w1" },
};
const safe = () => Promise.resolve(true);

Deno.test("sends the stored payload once, signed, with a stable event id", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const out = await deliver(row, { isSafe: safe, fetch: ((url: string, init: RequestInit) => { calls.push({ url, init }); return Promise.resolve(new Response("ok", { status: 200 })); }) as typeof fetch });
  assertEquals(out, { status: 200, body: "ok", permanent: false });
  assertEquals(calls.length, 1);
  assertEquals(calls[0].init.body, JSON.stringify(row.payload));
  const h = calls[0].init.headers as Record<string, string>;
  assertEquals(h["X-Webhook-Id"], "ev-1");
  assertEquals(h["X-Webhook-Event"], "envelope.completed");
  // HMAC-SHA256 of the exact body with the endpoint's secret
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec_test"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(JSON.stringify(row.payload))))).map((b) => b.toString(16).padStart(2, "0")).join("");
  assertEquals(h["X-Webhook-Signature"], `sha256=${sig}`);
});

Deno.test("a receiver error is reported for retry, not treated as permanent", async () => {
  const out = await deliver(row, { isSafe: safe, fetch: (() => Promise.resolve(new Response("down", { status: 503 }))) as typeof fetch });
  assertEquals(out, { status: 503, body: "down", permanent: false });
});

Deno.test("a network failure is retried", async () => {
  const out = await deliver(row, { isSafe: safe, fetch: (() => Promise.reject(new Error("connection reset"))) as typeof fetch });
  assertEquals(out, { status: 0, body: "connection reset", permanent: false });
});

Deno.test("a private or non-https address is never contacted", async () => {
  let called = false;
  const out = await deliver(row, { isSafe: () => Promise.resolve(false), fetch: (() => { called = true; return Promise.resolve(new Response("")); }) as typeof fetch });
  assertEquals([called, out.permanent, out.status], [false, true, 0]);
});

Deno.test("a switched-off endpoint is never contacted", async () => {
  let called = false;
  const out = await deliver({ ...row, endpoint_active: false }, { isSafe: safe, fetch: (() => { called = true; return Promise.resolve(new Response("")); }) as typeof fetch });
  assertEquals([called, out.permanent], [false, true]);
});

Deno.test("receiver accepted but the answer was lost: the retry is the same event, so it is processed once", async () => {
  const received: Array<{ id: string; key: string; body: string; sig: string; attempt: string }> = [];
  const processed = new Set<string>(); // a receiver that remembers event ids
  let call = 0;
  const lossy = ((_url: string, init: RequestInit) => {
    const h = init.headers as Record<string, string>;
    received.push({ id: h["X-Webhook-Id"], key: h["Idempotency-Key"], body: String(init.body), sig: h["X-Webhook-Signature"], attempt: h["X-Webhook-Attempt"] });
    processed.add(h["X-Webhook-Id"]);
    return ++call === 1 ? Promise.reject(new Error("timed out")) : Promise.resolve(new Response("ok", { status: 200 }));
  }) as typeof fetch;
  const first = await deliver({ ...row, attempt: 1 }, { isSafe: safe, fetch: lossy });
  assertEquals(first, { status: 0, body: "timed out", permanent: false }); // reported as unanswered, never as delivered
  const second = await deliver({ ...row, attempt: 2 }, { isSafe: safe, fetch: lossy });
  assertEquals(second.status, 200);
  assertEquals(received.length, 2);
  assertEquals([received[0].id, received[0].key, received[0].body, received[0].sig], [received[1].id, received[1].key, received[1].body, received[1].sig]);
  assertEquals([received[0].attempt, received[1].attempt], ["1", "2"]);
  assertEquals(processed.size, 1);
});
