import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createHandler, type RoutineResult } from "./handler.ts";
import { inspectPdf } from "./pdf.ts";
import { ESIGN_BUCKET } from "./policy.ts";
import { createSignatureService } from "./service.ts";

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
    const [setting, wallet] = await Promise.all([
      db.from("esign_settings").select("enabled").eq("org_id", orgId).maybeSingle(),
      db.from("wallets").select("credits").eq("org_id", orgId).maybeSingle(),
    ]);
    // A missing table means the database change has not been approved yet: the feature stays hidden.
    return { ready: !setting.error, enabled: setting.data?.enabled === true, sending: true, credits: wallet.data?.credits ?? 0 };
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
  saveDraft: (userId, orgId, requestId, data) => rpc("esign_save_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId, p_data: data }),
  deleteDraft: (userId, orgId, requestId) => rpc("esign_delete_draft", { p_user_id: userId, p_org_id: orgId, p_request_id: requestId }),
  async list(orgId) {
    const { data, error } = await db.from("esign_requests")
      .select(`${REQUEST_COLUMNS}, esign_recipients(id, name, email, sign_order, status, signed_at)`)
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    return data ?? [];
  },
  async get(orgId, requestId) {
    const { data, error } = await db.from("esign_requests")
      .select(`${REQUEST_COLUMNS}, source_storage_key, final_storage_key, esign_recipients(id, name, email, sign_order, status, viewed_at, signed_at, declined_at, decline_reason), esign_fields(id, recipient_id, page, type, x, y, w, h, required, label), esign_events(event_type, created_at)`)
      .eq("org_id", orgId).eq("id", requestId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { source_storage_key, final_storage_key, ...request } = data;
    let document_url: string | null = null;
    if (source_storage_key) {
      // Private bucket: the only way to the file is this 60-second link, issued to a verified member of the owning organization.
      const signed = await db.storage.from(ESIGN_BUCKET).createSignedUrl(source_storage_key, 60);
      document_url = signed.data?.signedUrl ?? null;
    }
    const final_url = final_storage_key ? await service.link(final_storage_key, 60) : null;
    const { data: dispatches, error: dispatchError } = await db.from('esign_email_dispatches').select('message_id,kind,status').eq('request_id',requestId);
    if (dispatchError) throw dispatchError;
    const ids = (dispatches ?? []).map(d=>d.message_id);
    const logs = ids.length ? await db.from('email_send_log').select('message_id,status,created_at').in('message_id',ids).order('created_at',{ascending:false}) : { data: [] };
    const emails = (dispatches ?? []).map(d=>({ kind:d.kind, status:logs.data?.find(l=>l.message_id===d.message_id)?.status ?? d.status }));
    return { request, document_url, final_url, emails };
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
