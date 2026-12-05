import type {} from "../_shared/ai-generated/models.d.ts";
import { streamResponse } from "@lovable.dev/ai-gateway";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createHandler, type BeginResult } from "./handler.ts";
import { buildPrompt, DRAFT_SCHEMA, INSTRUCTIONS } from "./draft.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});

const handler = createHandler({
  cors: corsHeaders,
  async getUserId(token) {
    const { data, error } = await db.auth.getUser(token);
    return error ? null : data.user?.id ?? null;
  },
  async getOrg(userId) {
    const { data } = await db.from("profiles").select("org_id, organizations(name)").eq("user_id", userId).maybeSingle();
    if (!data?.org_id) return null;
    const org = data.organizations as { name?: string } | null;
    return { id: data.org_id, name: org?.name ?? "" };
  },
  async status(orgId) {
    const [used, wallet] = await Promise.all([
      db.from("ai_waiver_generations").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("is_free", true).neq("status", "failed"),
      db.from("wallets").select("credits").eq("org_id", orgId).maybeSingle(),
    ]);
    // A missing table means the database change has not been approved yet: stay off rather than charge unsafely.
    return { ready: !used.error, freeAvailable: !used.error && (used.count ?? 0) === 0, credits: wallet.data?.credits ?? 0 };
  },
  async begin(requestId, orgId, userId, cost) {
    const { data, error } = await db.rpc("begin_ai_waiver_generation", { p_request_id: requestId, p_org_id: orgId, p_user_id: userId, p_cost: cost });
    if (error) throw error;
    return data as BeginResult;
  },
  async finish(requestId, success, result) {
    const { error } = await db.rpc("finish_ai_waiver_generation", { p_request_id: requestId, p_success: success, p_result: result });
    if (error) throw error;
  },
  async draft(input) {
    const stream = await streamResponse(
      {
        model: "openai/gpt-6-astra",
        instructions: INSTRUCTIONS,
        input: buildPrompt(input),
        reasoning: { effort: "low", summary: "auto" },
        text: { format: { type: "json_schema", name: "waiver_draft", schema: DRAFT_SCHEMA, strict: true } },
      },
      { maxRetries: 0 }, // a replayed generation could be billed twice by the model provider
    );
    let out = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") out += event.delta;
    }
    return JSON.parse(out);
  },
});

Deno.serve(async (req) => {
  try {
    return await handler(req);
  } catch (err) {
    console.error("ai-waiver-builder error", err);
    return new Response(JSON.stringify({ error: "Something went wrong. You were not charged.", code: "server_error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
