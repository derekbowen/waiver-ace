import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PDFDocument, degrees } from "npm:pdf-lib@1.17.1";
import { createHandler, type Deps, type RoutineResult } from "./handler.ts";
import { inspectPdf } from "./pdf.ts";
import { ESIGN_COST } from "./policy.ts";

const REQ = "11111111-1111-4111-8111-111111111111";
const R1 = "22222222-2222-4222-8222-222222222222";
const F1 = "33333333-3333-4333-8333-333333333333";

async function pdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  doc.addPage([612, 792]).setRotation(degrees(90));
  return await doc.save();
}

function setup(over: Partial<Deps> = {}, saved: RoutineResult = { outcome: "saved" }) {
  const calls = { store: [] as string[], remove: [] as string[], save: [] as Record<string, unknown>[], inspect: 0 };
  const deps: Deps = {
    cors: {},
    getUserId: async (t) => (t === "good" ? "user-1" : null),
    getOrgId: async () => "org-1",
    status: async () => ({ ready: true, enabled: true, credits: 40 }),
    send: async () => ({ outcome: "sent", status: "sent" }),
    voidRequest: async () => ({ outcome: "voided" }),
    guest: async () => ({ outcome: "not_found" }),
    inspectPdf: async (b) => { calls.inspect++; return await inspectPdf(b); },
    sha256: async () => "a".repeat(64),
    requestStatus: async () => ({ exists: false, ownedByOrg: false, status: null }),
    store: async (key) => { calls.store.push(key); },
    remove: async (key) => { calls.remove.push(key); },
    saveDraft: async (_u, _o, _r, data) => { calls.save.push(data); return saved; },
    deleteDraft: async () => ({ outcome: "deleted", storage_key: "org-1/x/source.pdf" }),
    list: async () => [],
    get: async () => null,
    document: async () => null,
    ...over,
  };
  return { handler: createHandler(deps), calls };
}
const post = (body: unknown, token = "good") =>
  new Request("http://x/esign", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
function upload(bytes: Uint8Array, name = "lease.pdf", token = "good") {
  const form = new FormData();
  form.set("request_id", REQ);
  form.set("file", new File([new Uint8Array(bytes)], name, { type: "application/pdf" }));
  return new Request("http://x/esign", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
}
const draft = { action: "save", request_id: REQ, title: "Lease", signing_order: "parallel", expires_in_days: 14,
  recipients: [{ id: R1, name: "Ann", email: "ann@example.com" }],
  fields: [{ id: F1, recipient_id: R1, page: 1, type: "signature", x: 0.1, y: 0.1, w: 0.3, h: 0.05, required: true }] };

Deno.test("a signature request costs 5 credits", () => assertEquals(ESIGN_COST, 5));

Deno.test("visitors who are not signed in are turned away before anything is read or stored", async () => {
  const { handler, calls } = setup();
  assertEquals((await handler(post({ action: "list" }, "bad"))).status, 401);
  assertEquals((await handler(upload(await pdf(), "a.pdf", "bad"))).status, 401);
  assertEquals(calls.store.length + calls.inspect, 0);
});

Deno.test("status reports the price, the balance and that sending is not switched on yet", async () => {
  const { handler } = setup();
  assertEquals(await (await handler(post({ action: "status" }))).json(), { ready: true, enabled: true, sending: false, cost: 5, credits: 40, unlimited: false });
});

Deno.test("an organization that is not switched on cannot list, save or upload", async () => {
  const { handler, calls } = setup({ status: async () => ({ ready: true, enabled: false, credits: 40 }) });
  assertEquals((await handler(post({ action: "list" }))).status, 403);
  assertEquals((await handler(post(draft))).status, 403);
  assertEquals((await handler(upload(await pdf()))).status, 403);
  assertEquals(calls.store.length + calls.save.length, 0);
});

Deno.test("before the database change exists the feature reports itself off", async () => {
  const { handler } = setup({ status: async () => ({ ready: false, enabled: false, credits: 0 }) });
  assertEquals((await (await handler(post({ action: "status" }))).json()).enabled, false);
});

Deno.test("a real PDF is stored in the organization's own folder with its page sizes and rotation", async () => {
  const { handler, calls } = setup();
  const res = await handler(upload(await pdf()));
  assertEquals(res.status, 200);
  assertEquals((await res.json()).pages, [{ width: 612, height: 792, rotation: 0 }, { width: 612, height: 792, rotation: 90 }]);
  assertEquals(calls.store, [`org-1/${REQ}/source-${"a".repeat(64)}.pdf`]);
  assertEquals((calls.save[0].source as { storage_key: string }).storage_key, `org-1/${REQ}/source-${"a".repeat(64)}.pdf`);
  assertEquals(calls.save[0].title, "lease");
});

Deno.test("a file that only claims to be a PDF is refused and never stored", async () => {
  const { handler, calls } = setup();
  const res = await handler(upload(new TextEncoder().encode("PK\u0003\u0004 this is really a zip"), "contract.pdf"));
  assertEquals([res.status, (await res.json()).code], [400, "not_pdf"]);
  assertEquals(calls.store.length, 0);
});

Deno.test("a damaged PDF is refused with a helpful message", async () => {
  const { handler, calls } = setup();
  const res = await handler(upload(new TextEncoder().encode("%PDF-1.7\nnot really a document")));
  assertEquals([res.status, (await res.json()).code], [400, "corrupt"]);
  assertEquals(calls.store.length, 0);
});

Deno.test("a password-protected PDF is refused", async () => {
  const { handler } = setup({ inspectPdf: async () => { throw Object.assign(new Error("x"), { code: "protected" }); } });
  const res = await handler(upload(await pdf()));
  assertEquals([res.status, (await res.json()).code], [400, "protected"]);
});

Deno.test("the document of a sent request cannot be replaced", async () => {
  const { handler, calls } = setup({ requestStatus: async () => ({ exists: true, ownedByOrg: true, status: "sent" }) });
  assertEquals((await handler(upload(await pdf()))).status, 409);
  assertEquals(calls.store.length, 0);
});

Deno.test("one organization cannot upload into another's request", async () => {
  const { handler, calls } = setup({ requestStatus: async () => ({ exists: true, ownedByOrg: false, status: "draft" }) });
  assertEquals((await handler(upload(await pdf()))).status, 403);
  assertEquals(calls.store.length, 0);
});

Deno.test("when the draft limit refuses a new upload the file is removed again", async () => {
  const { handler, calls } = setup({}, { outcome: "draft_limit" });
  assertEquals((await handler(upload(await pdf()))).status, 409);
  assertEquals(calls.remove, [`org-1/${REQ}/source-${"a".repeat(64)}.pdf`]);
});

Deno.test("a draft is saved with its recipients and fields", async () => {
  const { handler, calls } = setup();
  assertEquals((await handler(post(draft))).status, 200);
  assertEquals((calls.save[0].recipients as unknown[]).length, 1);
});

Deno.test("more than three recipients, or a field outside the page, never reaches the database", async () => {
  const { handler, calls } = setup();
  const four = { ...draft, recipients: [1, 2, 3, 4].map((n) => ({ id: R1.replace(/2$/, String(n)), name: "N", email: `n${n}@example.com` })) };
  assertEquals((await handler(post(four))).status, 400);
  assertEquals((await handler(post({ ...draft, fields: [{ ...draft.fields[0], x: 1.4 }] }))).status, 400);
  assertEquals((await handler(post({ ...draft, fields: [{ ...draft.fields[0], type: "stamp" }] }))).status, 400);
  assertEquals(calls.save.length, 0);
});

Deno.test("deleting a draft also removes its stored document", async () => {
  const { handler, calls } = setup();
  assertEquals((await handler(post({ action: "delete_draft", request_id: REQ }))).status, 200);
  assertEquals(calls.remove, ["org-1/x/source.pdf"]);
});

Deno.test("only a switched-on organization can send", async () => {
  let sent = 0;
  const {handler} = setup({ status:async()=>({ready:true,enabled:false,sending:true,credits:40}),send:async()=>{sent++;return {outcome:"sent"};} });
  assertEquals((await handler(post({action:"send",request_id:REQ}))).status,403);
  assertEquals(sent,0);
});
Deno.test("sending is independently disabled unless explicitly ready", async () => {
  const {handler} = setup();
  assertEquals((await handler(post({action:"send",request_id:REQ}))).status,403);
});
Deno.test("a real sender receives the sent status without guest tokens", async () => {
  const {handler} = setup({status:async()=>({ready:true,enabled:true,sending:true,credits:40})});
  assertEquals(await (await handler(post({action:"send",request_id:REQ}))).json(),{sent:true,status:"sent",email_pending:false});
});
Deno.test("a held request with pending mail does not claim that nothing was charged", async () => {
  const {handler} = setup({status:async()=>({ready:true,enabled:true,sending:true,credits:40}),send:async()=>({outcome:"duplicate",status:"sent",email_pending:true})});
  assertEquals(await (await handler(post({action:"send",request_id:REQ}))).json(),{sent:true,status:"sent",email_pending:true});
});
Deno.test("guests need their private UUID, not an account", async () => {
  const {handler} = setup({getUserId:async()=>{throw new Error("guest path must not use user auth");},guest:async()=>({outcome:"ready",fields:[]})});
  assertEquals((await handler(post({action:"recipient_open",token:REQ},""))).status,200);
  assertEquals((await handler(post({action:"recipient_open",token:"guess"},""))).status,400);
});
Deno.test("guest signing errors never look successful", async () => {
  const {handler} = setup({guest:async()=>({outcome:"consent_required"})});
  assertEquals((await handler(post({action:"recipient_sign",token:REQ,values:{},consent:false},""))).status,409);
});

Deno.test("each draft document read requires current membership, even after a successful read", async () => {
  let member = true, reads = 0;
  const { handler } = setup({ getOrgId: async () => member ? "org-1" : null,
    document: async (org, id) => { assertEquals([org, id], ["org-1", REQ]); reads++; return new Blob(["%PDF-1.7"], { type: "application/pdf" }); } });
  const allowed = await handler(post({ action: "document", request_id: REQ }));
  assertEquals(allowed.status, 200);
  assertEquals(allowed.headers.get("Cache-Control"), "private, no-store");
  assertEquals(await allowed.text(), "%PDF-1.7");
  member = false;
  assertEquals((await handler(post({ action: "document", request_id: REQ }))).status, 403);
  assertEquals(reads, 1);
});
Deno.test("signed-out and foreign-document reads cannot receive a PDF", async () => {
  let reads = 0;
  const { handler } = setup({ document: async () => { reads++; return null; } });
  assertEquals((await handler(post({ action: "document", request_id: REQ }, "bad"))).status, 401);
  assertEquals(reads, 0);
  assertEquals((await handler(post({ action: "document", request_id: REQ }))).status, 404);
});
