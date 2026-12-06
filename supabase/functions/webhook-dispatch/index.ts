// Delivers queued waiver notifications (webhooks and Zapier subscriptions).
// Woken by the database when an event is queued, and by two platform-managed schedules: an hourly check and a
// once-a-minute retry that this worker pauses when nothing is waiting and resumes when something is.
// Signing never touches the scheduler.
// Service-only: each delivery is claimed exclusively in the database and its result is fenced by attempt number.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { isTrustedServiceBearer } from "../_shared/service-auth.ts";
import { isSafeWebhookUrl } from "../_shared/webhook-url.ts";
import { type Claimed, deliver } from "./deliver.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const admin = createClient(URL_, KEY, { auth: { persistSession: false } });
  // Accepted callers: the database's own wake token (checked inside the database, which answers only yes or no),
  // the platform's scheduler, or a trusted server credential.
  const wake = req.headers.get("x-webhook-wake");
  let allowed = false, scheduled = false;
  if (wake) {
    const { data, error } = await admin.rpc("webhook_check_wake", { p_token: wake });
    allowed = !error && data === true;
  }
  if (!allowed && authenticateCronRequest(req) === null) allowed = scheduled = true;
  if (!allowed) {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim() || req.headers.get("apikey") || undefined;
    allowed = await isTrustedServiceBearer(URL_, KEY, token);
  }
  if (!allowed) return respond({ error: "Unauthorized" }, 401);

  // The once-a-minute retry schedule carries its own number, so the database knows which schedule to pause and resume.
  if (scheduled) {
    const body = await req.json().catch(() => null);
    const job = body && typeof body === "object" ? (body as Record<string, unknown>).retry_job_id : undefined;
    if (typeof job === "number" && Number.isSafeInteger(job) && job > 0) {
      const { error } = await admin.rpc("webhook_set_retry_job", { p_job: job });
      if (error) console.error("could not record the retry schedule:", error.message);
    }
  }

  const started = Date.now();
  const tally: Record<string, number> = {};
  // Work in small batches until nothing is due or the time budget is used; the safety-net schedule picks up the rest.
  while (Date.now() - started < 40_000) {
    const { data, error } = await admin.rpc("webhook_claim_deliveries", { p_limit: 10 });
    if (error) {
      console.error("claim failed:", error.message);
      return respond({ error: "claim_failed", detail: error.message }, 503);
    }
    const rows = (data ?? []) as Claimed[];
    if (!rows.length) break;
    await Promise.all(rows.map(async (row) => {
      const out = await deliver(row, { fetch, isSafe: isSafeWebhookUrl });
      // Recording the result is retried: an unrecorded success would be sent again when the claim lapses.
      let result: unknown, finishErr: { message: string } | null = null;
      for (let i = 0; i < 3; i++) {
        ({ data: result, error: finishErr } = await admin.rpc("webhook_finish_delivery", {
          p_delivery_id: row.delivery_id, p_attempt: row.attempt, p_status: out.status, p_body: out.body, p_permanent: out.permanent,
        }));
        if (!finishErr) break;
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
      if (finishErr) console.error("finish failed:", row.delivery_id, finishErr.message);
      const key = finishErr ? "unrecorded" : String(result);
      tally[key] = (tally[key] ?? 0) + 1;
      if (key !== "delivered") console.warn("delivery", row.delivery_id, "attempt", row.attempt, "->", key, out.status, out.body.slice(0, 200));
    }));
  }
  const { error: settleErr } = await admin.rpc("webhook_settle_schedule");
  if (settleErr) console.error("schedule tidy-up failed:", settleErr.message);
  return respond({ ok: true, ...tally });
});
