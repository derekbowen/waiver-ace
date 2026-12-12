import type {} from "../_shared/ai-generated/models.d.ts";
import { streamResponse } from "@lovable.dev/ai-gateway";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createHandler, type RoutineResult } from "./handler.ts";
import { inspectPdf } from "./pdf.ts";
import { ESIGN_AUTOFILL_COST, ESIGN_BUCKET } from "./policy.ts";
import { createTemplateStore } from "../_shared/esign/templates.ts";
import { AUTOFILL_INSTRUCTIONS, AUTOFILL_MAX_SEGMENTS, AUTOFILL_SCHEMA, autofillPrompt, planFields, type Pick } from "../_shared/esign/autofill.ts";
import { createSignatureService } from "./service.ts";
import { unlimitedPlanState } from "../_shared/unlimitedPlan.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const rpc = async (name: string, args: Record<string, unknown>): Promise<RoutineResult> => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data as RoutineResult;
};
const REQUEST_COLUMNS = "id, title, status, signing_order, message, expires_in_days, page_count, pages, source_size, credits_held, credits_charged, sent_at, expires_at, completed_at, closed_at, close_reason, created_at, updated_at";
const service = createSignatureService(db);
const templates = createTemplateStore(db);
const say = (status: number, error: string, code: string) => ({ status, body: { error, code } });

/** Reads the document's text layout and places every field a signer must complete. Charged only when fields were saved. */
async function autoFields(userId: string, orgId: string, requestId: string, pages: { page: number; segments: any[] }[], credits: number) {
  const row = await service.load(requestId).catch(() => null);
  if (!row || row.org_id !== orgId) return say(404, "We couldn't find that draft.", "not_found");
  if (row.status !== "draft") return say(409, "This request has already been sent and can't be changed.", "locked");
  const people = [...row.esign_recipients].sort((a: any, b: any) => a.sign_order - b.sign_order);
  if (!people.length) return say(400, "Add your recipients first, then place the fields.", "incomplete");
  const count = pages.reduce((n, p) => n + p.segments.length, 0);
  if (count < 3) return say(422, "This PDF has no readable text (it may be a scan), so fields can't be placed automatically. Place them by hand - you were not charged.", "no_text");
  if (count > AUTOFILL_MAX_SEGMENTS) return say(413, "This document is too long to prepare automatically. Place the fields by hand - you were not charged.", "too_large");
  if (credits < ESIGN_AUTOFILL_COST) return say(402, `You need ${ESIGN_AUTOFILL_COST} credits to place the fields automatically.`, "insufficient_credits");
  // One run per draft per minute, counted atomically in the database: a double-click can never be charged twice.
  const { data: runs, error: limitError } = await db.rpc("bump_rate_limit", { p_scope: "esign_autofill", p_key: requestId });
  if (limitError) throw limitError;
  if (Number(runs) > 1) return say(429, "Fields are already being placed for this document. Give it a minute.", "busy");
  const known = pages.filter((p) => p.page <= (row.page_count ?? 0));
  let picks: Pick[] = [];
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: AUTOFILL_INSTRUCTIONS,
      input: autofillPrompt(known, people, row.title),
      reasoning: { effort: "low", summary: "auto" },
      text: { format: { type: "json_schema", name: "signing_fields", schema: AUTOFILL_SCHEMA, strict: true } },
    }, { maxRetries: 0 });
    let out = "";
    for await (const event of stream) if (event.type === "response.output_text.delta") out += event.delta;
    picks = JSON.parse(out).fields ?? [];
  } catch (err) {
    console.error("esign auto fields model failed", err instanceof Error ? err.message : "error");
    return say(502, "We couldn't prepare the fields this time. You were not charged - try again or place them by hand.", "ai_failed");
  }
  const fields = planFields(known, row.pages ?? [], picks, people.map((p: any) => p.id));
  if (!fields.length) return say(422, "We couldn't find any places to sign or fill in. Place the fields by hand - you were not charged.", "nothing_found");
  const saved = await rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId, p_data: {
    recipients: people.map((p: any) => ({ id: p.id, name: p.name, email: p.email })), fields } });
  if (saved.outcome !== "saved") return say(409, "The fields couldn't be saved to this draft. You were not charged.", saved.outcome);
  const { data: charge, error: chargeError } = await db.rpc("deduct_credit", { p_org_id: orgId, p_reference_id: `esign-autofill:${requestId}:${Date.now()}`,
    p_type: "waiver_deduction", p_amount: ESIGN_AUTOFILL_COST, p_notes: `Automatic field placement for "${row.title}"` });
  if (chargeError || !charge?.[0]?.success) console.error("esign auto fields charge failed", chargeError?.message ?? charge?.[0]?.error_message);
  return { status: 200, body: { fields, credits_charged: chargeError || !charge?.[0]?.success ? 0 : ESIGN_AUTOFILL_COST, credits: charge?.[0]?.new_balance ?? credits } };
}

const handler = createHandler({
  cors: corsHeaders,
  inspectPdf,
  send: service.send,
  voidRequest: service.voidRequest,
  guest: service.guest,
  async getUserId(token) {
    const { data, error } = await db.auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  async getOrgId(userId) {
    const { data } = await db.from("profiles").select("org_id").eq("user_id", userId).maybeSingle();
    return data?.org_id ?? null;
  },
  async status(orgId) {
    const [setting, wallet, plan] = await Promise.all([
      db.from("esign_settings").select("enabled").eq("org_id", orgId).maybeSingle(),
      db.from("wallets").select("credits").eq("org_id", orgId).maybeSingle(),
      unlimitedPlanState(db, orgId),
    ]);
    // A missing table means the database change has not been approved yet: the feature stays hidden.
    return { ready: !setting.error, enabled: setting.data?.enabled === true, sending: true, credits: wallet.data?.credits ?? 0, unlimited: plan.until !== null };
  },
  async sha256(bytes) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  },
  async requestStatus(orgId, requestId) {
    const { data, error } = await db.from("esign_requests").select("org_id, status").eq("id", requestId).maybeSingle();
    if (error) throw error;
    return { exists: !!data, ownedByOrg: data?.org_id === orgId, status: data?.status ?? null };
  },
  async store(key, bytes) {
    const { error } = await db.storage.from(ESIGN_BUCKET).upload(key, bytes, { contentType: "application/pdf", upsert: false });
    if (error && error.statusCode === '409') return;
    if (error) throw error;
  },
  async remove(key) {
    const { error } = await db.storage.from(ESIGN_BUCKET).remove([key]);
    if (error) throw error;
  },
  async more(userId, orgId, body, credits) {
    switch (body.action) {
      case "links": {
        const found = await service.recipients(orgId, body.request_id);
        return found.outcome === "ok" ? { status: 200, body: found } : say(404, "We couldn't find that waiver.", "not_found");
      }
      case "remind": {
        const result = await service.remind(orgId, body.request_id, body.recipient_id ?? null, userId);
        if (result.outcome === "not_found") return say(404, "We couldn't find that waiver.", "not_found");
        if (result.outcome !== "done") return say(409, "There is nobody left to remind on this waiver.", result.outcome);
        return { status: 200, body: result };
      }
      case "template_list": return { status: 200, body: { templates: await templates.list(orgId) } };
      case "template_delete": return (await templates.remove(orgId, body.template_id)) ? { status: 200, body: { deleted: true } } : say(404, "We couldn't find that template.", "not_found");
      case "template_save": {
        const row = await service.load(body.request_id).catch(() => null);
        if (!row || row.org_id !== orgId) return say(404, "We couldn't find that waiver.", "not_found");
        const result = await templates.save(row, body.name);
        if (result.outcome === "template_limit") return say(409, "You have 50 saved templates. Delete one before saving another.", "template_limit");
        if (result.outcome !== "saved") return say(400, "Add a PDF and recipients before saving a template.", "incomplete");
        return { status: 200, body: result };
      }
      case "template_use": {
        const made = await templates.instantiate(orgId, body.template_id, body.request_id);
        if (!made) return say(404, "We couldn't find that template.", "not_found");
        const t = made.template;
        const saved = await rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: body.request_id,
          p_data: { title: t.name, signing_order: t.signing_order, message: t.message ?? "", expires_in_days: t.expires_in_days, source: made.source } });
        if (saved.outcome !== "saved") {
          await db.storage.from(ESIGN_BUCKET).remove([made.source.storage_key]).catch(() => undefined);
          return say(saved.outcome === "draft_limit" ? 409 : 400, saved.outcome === "draft_limit" ? "You have 25 unfinished drafts. Send or delete one before starting another." : "We couldn't start a request from that template.", saved.outcome);
        }
        return { status: 200, body: { request_id: body.request_id, template: t } };
      }
      case "auto_fields": return await autoFields(userId, orgId, body.request_id, body.pages, credits);
    }
  },
  saveDraft: (userId, orgId, requestId, data) => rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId, p_data: data }),
  deleteDraft: (userId, orgId, requestId) => rpc("esign_delete_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId }),
  async list(orgId) {
    const { data, error } = await db.from("esign_requests")
      .select(`${REQUEST_COLUMNS}, esign_recipients(id, name, email, sign_order, status, signed_at)`)
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    return data ?? [];
  },
  async document(orgId, requestId) {
    const { data, error } = await db.from("esign_requests").select("source_storage_key").eq("org_id", orgId).eq("id", requestId).maybeSingle();
    if (error) throw error;
    const key = data?.source_storage_key;
    if (!key || !key.startsWith(`${orgId}/${requestId}/`)) return null;
    const file = await db.storage.from(ESIGN_BUCKET).download(key);
    if (file.error) throw file.error;
    return file.data;
  },
  async get(orgId, requestId) {
    const { data, error } = await db.from("esign_requests")
      .select(`${REQUEST_COLUMNS}, source_storage_key, final_storage_key, esign_recipients(id, name, email, sign_order, status, viewed_at, signed_at, declined_at, decline_reason), esign_fields(id, recipient_id, page, type, x, y, w, h, required, label), esign_events(event_type, created_at)`)
      .eq("org_id", orgId).eq("id", requestId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { source_storage_key, final_storage_key, ...request } = data;
    const document_available = !!source_storage_key;
    const final_url = final_storage_key ? await service.link(final_storage_key, 60) : null;
    const { data: dispatches, error: dispatchError } = await db.from('esign_email_dispatches').select('message_id,kind,status').eq('request_id',requestId);
    if (dispatchError) throw dispatchError;
    const ids = (dispatches ?? []).map(d=>d.message_id);
    const logs = ids.length ? await db.from('email_send_log').select('message_id,status,created_at').in('message_id',ids).order('created_at',{ascending:false}) : { data: [] };
    const emails = (dispatches ?? []).map(d=>({ kind:d.kind, status:logs.data?.find(l=>l.message_id===d.message_id)?.status ?? d.status }));
    return { request, document_url: null, document_available, final_url, emails };
  },
});

Deno.serve(async (req) => {
  try {
    return await handler(req);
  } catch (err) {
    console.error("esign error", err);
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "We couldn't finish this action. Refresh to check the waiver's status before retrying.", code: "server_error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
