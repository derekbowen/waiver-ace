import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createHandler, type BeginResult, type Deps } from "./handler.ts";
import { AI_WAIVER_COST, assembleDraft, type DraftInput } from "./draft.ts";

const body = (words = 12) => Array.from({ length: words }, () => "Participants accept this term.").join(" ");
const goodRaw = (extra: { kind: string; heading: string; body: string }[] = []) => ({
  template_name: "Kayak Rental Liability Waiver",
  sections: [
    { kind: "assumption_of_risk", heading: "1. Assumption of Risk", body: body() },
    { kind: "release", heading: "Release", body: body() },
    { kind: "minors_and_guardian", heading: "Minors", body: `I am the parent or guardian of {{minor_names}}. ${body()}` },
    { kind: "photo_media_consent", heading: "Photos", body: body() },
    { kind: "governing_law", heading: "Governing Law", body: `Florida law applies. This waiver is guaranteed to be legally enforceable. ${body()} Signed by {{signer_ssn}}.` },
    ...extra,
  ],
});
const input: DraftInput = {
  businessName: "Bay Kayaks", businessType: "Kayak rental", state: "Florida", activities: "",
  options: { minors: true, equipment: true, photoConsent: true, weather: false, medical: true },
};

function setup(over: Partial<Deps> = {}, begin: BeginResult = { outcome: "started", is_free: true, credits_charged: 0, new_balance: 100 }) {
  const calls = { begin: 0, draft: 0, finish: [] as boolean[] };
  const deps: Deps = {
    cors: {},
    getUserId: async (t) => (t === "good" ? "user-1" : null),
    getOrg: async () => ({ id: "org-1", name: "Bay Kayaks" }),
    status: async () => ({ ready: true, freeAvailable: true, credits: 100 }),
    begin: async () => { calls.begin++; return begin; },
    finish: async (_id, ok) => { calls.finish.push(ok); },
    draft: async () => { calls.draft++; return goodRaw(); },
    ...over,
  };
  const send = (payload: unknown, token = "good") =>
    createHandler(deps)(new Request("http://x", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(payload) }));
  return { calls, send };
}
const generate = {
  action: "generate", request_id: "6f1c1f0e-5a51-4c56-9b62-0d7f6f1f6a11", business_name: "Bay Kayaks", business_type: "Kayak rental",
  state: "Florida", options: { minors: true, equipment: true, photo_consent: true, weather: false, medical: true },
};

Deno.test("every AI waiver after the first costs 20 credits", () => assertEquals(AI_WAIVER_COST, 20));

Deno.test("signed-out callers are refused before the wallet or the model is touched", async () => {
  const { calls, send } = setup();
  assertEquals((await send(generate, "")).status, 401);
  assertEquals((await send(generate, "bad")).status, 401);
  assertEquals([calls.begin, calls.draft], [0, 0]);
});

Deno.test("an account without an organization is refused", async () => {
  const { calls, send } = setup({ getOrg: async () => null });
  assertEquals((await send(generate)).status, 403);
  assertEquals(calls.begin, 0);
});

Deno.test("stays off, charging nothing, until the credit-safety routines exist", async () => {
  const { calls, send } = setup({ status: async () => ({ ready: false, freeAvailable: false, credits: 100 }) });
  assertEquals((await (await send({ action: "status" })).json()).ready, false);
  assertEquals((await send(generate)).status, 503);
  assertEquals([calls.begin, calls.draft], [0, 0]);
});

Deno.test("the first generation is reported as free", async () => {
  const { calls, send } = setup();
  const res = await send(generate);
  const data = await res.json();
  assertEquals([res.status, data.free, data.charged], [200, true, 0]);
  assertEquals(calls.finish, [true]);
});

Deno.test("a later generation is reported as 20 credits", async () => {
  const { send } = setup({}, { outcome: "started", is_free: false, credits_charged: 20, new_balance: 80 });
  const data = await (await send(generate)).json();
  assertEquals([data.free, data.charged, data.new_balance], [false, 20, 80]);
});

Deno.test("a failed generation is reported back for refund and never retried automatically", async () => {
  const { calls, send } = setup({ draft: async () => { calls.draft++; throw new Error("model down"); } }, { outcome: "started", is_free: false, credits_charged: 20 });
  const res = await send(generate);
  assertEquals([res.status, (await res.json()).code], [502, "generation_failed"]);
  assertEquals([calls.draft, calls.finish], [1, [false]]);
});

Deno.test("an unusable draft counts as a failure", async () => {
  const { calls, send } = setup({ draft: async () => ({ template_name: "x", sections: [] }) });
  assertEquals((await send(generate)).status, 502);
  assertEquals(calls.finish, [false]);
});

Deno.test("a repeated request returns the saved waiver without generating again", async () => {
  const saved = assembleDraft(goodRaw(), input);
  const { calls, send } = setup({}, { outcome: "duplicate", status: "completed", is_free: false, credits_charged: 20, result: saved });
  const data = await (await send(generate)).json();
  assertEquals([data.repeated, data.draft.name, calls.draft, calls.finish.length], [true, saved.name, 0, 0]);
});

Deno.test("a double-click while the first is running does not start a second", async () => {
  const { calls, send } = setup({}, { outcome: "duplicate", status: "started" });
  assertEquals((await send(generate)).status, 409);
  assertEquals(calls.draft, 0);
});

Deno.test("not enough credits and too many requests are refused without generating", async () => {
  const low = setup({}, { outcome: "insufficient_credits", new_balance: 5 });
  assertEquals((await low.send(generate)).status, 402);
  const many = setup({}, { outcome: "rate_limited" });
  assertEquals((await many.send(generate)).status, 429);
  assertEquals([low.calls.draft, many.calls.draft], [0, 0]);
});

Deno.test("missing answers are rejected", async () => {
  const { calls, send } = setup();
  assertEquals((await send({ ...generate, business_type: " " })).status, 400);
  assertEquals((await send({ ...generate, request_id: "nope" })).status, 400);
  assertEquals(calls.begin, 0);
});

Deno.test("the draft is built as numbered sections with a guardian section and signing acknowledgment", () => {
  const d = assembleDraft(goodRaw(), input);
  assert(d.body.includes("1. ASSUMPTION OF RISK"));
  assert(d.body.includes("{{minor_names}}"));
  assert(d.body.includes("Participant: {{customer_name}}"));
  assert(/6\. ACKNOWLEDGMENT AND SIGNATURE/.test(d.body));
  assertEquals(d.allow_minors, true);
});

Deno.test("enforceability promises and unknown blanks are removed", () => {
  const d = assembleDraft(goodRaw(), input);
  assert(!/guaranteed|legally enforceable/i.test(d.body));
  assert(!d.body.includes("signer_ssn"));
});

Deno.test("adults-only and no-photo choices remove those sections and turn minors off", () => {
  const d = assembleDraft(goodRaw(), { ...input, options: { ...input.options, minors: false, photoConsent: false } });
  assertEquals(d.sections.map((s) => s.kind), ["assumption_of_risk", "release", "governing_law"]);
  assertEquals(d.allow_minors, false);
});

Deno.test("a draft without a release, or without the guardian section when minors take part, is rejected", () => {
  const raw = goodRaw();
  let threw = 0;
  try { assembleDraft({ ...raw, sections: raw.sections.filter((s) => s.kind !== "release") }, input); } catch { threw++; }
  try { assembleDraft({ ...raw, sections: raw.sections.filter((s) => s.kind !== "minors_and_guardian") }, input); } catch { threw++; }
  assertEquals(threw, 2);
});
