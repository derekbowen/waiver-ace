import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { calculateCreditCost, orgIsBranded } from "../_shared/credit-cost.ts";
import { isSafeWebhookUrl } from "../_shared/webhook-url.ts";
import { handleSignatureApi } from "./esign-api.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key, idempotency-key",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Persistent rate limiter for kiosk_create, backed by the envelope_rate_limits
// table (1-minute fixed window via the bump_rate_limit RPC). This survives
// Deno isolate restarts and works across parallel workers — unlike the
// previous in-memory Map.
const KIOSK_PER_IP_LIMIT = 10;       // max kiosk_create calls per IP per minute
const KIOSK_PER_TEMPLATE_LIMIT = 30; // max kiosk_create calls per template per minute

async function checkKioskRateLimit(
  supabase: any,
  scope: string,
  key: string,
  limit: number
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("bump_rate_limit", {
      p_scope: scope,
      p_key: key,
    });
    if (error) {
      console.error("bump_rate_limit error:", error);
      // Fail-closed if we cannot record the attempt
      return true;
    }
    return typeof data === "number" && data > limit;
  } catch (e) {
    console.error("bump_rate_limit threw:", e);
    return true;
  }
}


const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Events a webhook or Zapier subscription may listen for. Drafts never produce an event.
const HOOK_EVENTS = ["envelope.sent", "envelope.viewed", "envelope.completed", "envelope.expired", "envelope.canceled"];
const MAX_HOOKS_PER_ORG = 20;

const WAIVER_FIELDS =
  "id, status, signer_email, signer_name, booking_id, listing_id, is_group_waiver, signed_at, created_at, template_versions!inner(template_id, templates(name))";

// One shape everywhere: lists, single lookups and webhook payloads carry the same fields.
function shapeWaiver(e: any) {
  return {
    id: e.id,
    waiver_id: e.id,
    status: e.status,
    signer_name: e.signer_name ?? null,
    signer_email: e.signer_email ?? null,
    booking_id: e.booking_id ?? null,
    listing_id: e.listing_id ?? null,
    template_id: e.template_versions?.template_id ?? null,
    template_name: e.template_versions?.templates?.name ?? null,
    is_group_waiver: Boolean(e.is_group_waiver),
    created_at: e.created_at,
    signed_at: e.signed_at ?? null,
  };
}

const isoOrNull = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // Handle kiosk actions (no API key required - public facing). Calls carrying an API key are never kiosk calls,
  // and skipping them here keeps a large PDF upload from being read twice.
  // A key is accepted in x-api-key or as "Authorization: Bearer wf_...", which is what most agents and HTTP tools send.
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const apiKey = req.headers.get("x-api-key")?.trim() || (bearer.startsWith("wf_") ? bearer : null);
  if (req.method === "POST" && !apiKey) {
    try {
      const bodyClone = req.clone();
      const body = await bodyClone.json();

      // A QR sign carries a unique code. Resolve it to the template it was
      // printed for, so every physical sign maps to exactly one waiver.
      let qrRecord: any = null;
      if (typeof body.qr_code === "string" && body.qr_code.length > 0) {
        const { data: qr } = await supabase
          .from("qr_codes")
          .select("id, template_id, org_id, is_active, label, location_note, scan_count")
          .eq("code", body.qr_code)
          .maybeSingle();
        if (!qr || !qr.is_active) {
          return new Response(JSON.stringify({ error: "This QR code is no longer active." }), {
            status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        qrRecord = qr;
        body.template_id = qr.template_id;
      }

      if (body.action === "kiosk_info" && body.template_id) {
        const { data: template } = await supabase
          .from("templates")
          .select("id, name, org_id, is_active")
          .eq("id", body.template_id)
          .eq("is_active", true)
          .single();


        if (!template) {
          return new Response(JSON.stringify({ error: "Template not found" }), {
            status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: org } = await supabase
          .from("organizations")
          .select("name")
          .eq("id", template.org_id)
          .single();

        if (qrRecord) {
          await supabase
            .from("qr_codes")
            .update({ scan_count: (qrRecord.scan_count ?? 0) + 1, last_scanned_at: new Date().toISOString() })
            .eq("id", qrRecord.id);
        }

        return new Response(JSON.stringify({
          template_name: template.name,
          org_name: org?.name || "",
          qr_label: qrRecord?.label || null,
          location_note: qrRecord?.location_note || null,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (body.action === "kiosk_create" && body.template_id) {
        // Persistent rate limit: by IP AND by template_id. The per-template
        // limit closes the IP-rotation bypass that could drain org credits.
        const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        const ipLimited = await checkKioskRateLimit(
          supabase, "kiosk_create_ip", clientIp, KIOSK_PER_IP_LIMIT
        );
        const tplLimited = await checkKioskRateLimit(
          supabase, "kiosk_create_template", String(body.template_id), KIOSK_PER_TEMPLATE_LIMIT
        );
        if (ipLimited || tplLimited) {
          return new Response(JSON.stringify({ error: "Too many requests. Please try again later." }), {
            status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: template } = await supabase
          .from("templates")
          .select("id, org_id, is_active, require_photo, require_video")
          .eq("id", body.template_id)
          .eq("is_active", true)
          .single();

        if (!template) {
          return new Response(JSON.stringify({ error: "Template not found" }), {
            status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const { data: version } = await supabase
          .from("template_versions")
          .select("id")
          .eq("template_id", template.id)
          .eq("is_current", true)
          .single();

        if (!version) {
          return new Response(JSON.stringify({ error: "No active version" }), {
            status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Calculate variable credit cost
        const { data: kioskOrg } = await supabase
          .from("organizations")
          .select("logo_url, brand_color, brand_font")
          .eq("id", template.org_id)
          .single();

        const kioskCost = calculateCreditCost({
          requirePhoto: template.require_photo,
          requireVideo: template.require_video,
          isBranded: orgIsBranded(kioskOrg || {}),
        });

        // Create envelope first (so we have a real ID for credit deduction reference)
        const { data: envelope, error } = await supabase
          .from("envelopes")
          .insert({
            org_id: template.org_id,
            template_version_id: version.id,
            signer_email: "kiosk@placeholder.local",
            signer_name: "Kiosk Guest",
            status: "sent",
            credits_charged: kioskCost.total,
            payload: {
              source: "kiosk",
              qr_code_id: qrRecord?.id ?? null,
              qr_label: qrRecord?.label ?? null,
              qr_location: qrRecord?.location_note ?? null,
            },
          })
          .select("id, signing_token")
          .single();

        if (error) throw error;

        // Deduct variable credit amount using actual envelope ID
        const { data: creditResult } = await supabase.rpc("deduct_credit", {
          p_org_id: template.org_id,
          p_reference_id: envelope.id,
          p_type: "waiver_deduction",
          p_amount: kioskCost.total,
          p_notes: kioskCost.breakdown,
        });

        if (!creditResult?.[0]?.success) {
          // Cancel the envelope if credit deduction fails
          await supabase.from("envelopes").update({ status: "canceled" }).eq("id", envelope.id);
          return new Response(JSON.stringify({ error: "Organization has no credits remaining" }), {
            status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        await supabase.from("envelope_events").insert({
          envelope_id: envelope.id,
          event_type: "envelope.sent",
          metadata: { source: "kiosk" },
        });

        return new Response(JSON.stringify({ signing_token: envelope.signing_token }), {
          status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } catch (kioskErr) {
      // Not a kiosk request, fall through to API key validation
    }
  }

  const url = new URL(req.url);
  const path = url.pathname.replace("/waiverflow-api", "");

  // Validate API key
  if (!apiKey) {
    return new Response(JSON.stringify({ error: "Missing API key. Send your wf_ key in the x-api-key header." }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const enc = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", enc.encode(apiKey));
  const keyHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
  const { data: keyData } = await supabase
    .from("api_keys")
    .select("id, org_id, created_by, is_active")
    .eq("key_hash", keyHash)
    .eq("is_active", true)
    .single();

  if (!keyData) {
    return new Response(JSON.stringify({ error: apiKey.startsWith("rwa_") ? "This is an Agent Access key. The API needs a regular key that starts with wf_ (Settings → API Keys)." : "Invalid API key" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const orgId = keyData.org_id;

  // Update last_used_at
  await supabase.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("key_hash", keyHash);

  try {
    // Signature requests on uploaded PDFs (upload, recipients, fields, send, status, download, cancel)
    if (/^\/signature-(requests|templates)(\/|$)/.test(path)) {
      return await handleSignatureApi(req, path, url, { id: keyData.id, org_id: orgId, created_by: keyData.created_by }, corsHeaders);
    }

    // POST /envelopes - Create envelope
    if (req.method === "POST" && (path === "/envelopes" || path === "/envelopes/")) {
      const body = await req.json();
      const { template_id, signer_email, signer_name, booking_id, listing_id, host_id, customer_id, payload, send_email = true } = body;

      if (!template_id || !signer_email) {
        return new Response(JSON.stringify({ error: "template_id and signer_email are required" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // The template must belong to the key's own organization.
      const { data: template } = await supabase
        .from("templates")
        .select("name, require_photo, require_video")
        .eq("id", template_id)
        .eq("org_id", orgId)
        .maybeSingle();

      if (!template) {
        return new Response(JSON.stringify({ error: "Template not found" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Get current template version
      const { data: version } = await supabase
        .from("template_versions")
        .select("id, template_id")
        .eq("template_id", template_id)
        .eq("is_current", true)
        .single();

      if (!version) {
        return new Response(JSON.stringify({ error: "No active template version found" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Get organization name and branding
      const { data: org } = await supabase
        .from("organizations")
        .select("name, logo_url, brand_color, brand_font")
        .eq("id", orgId)
        .single();

      // Calculate variable credit cost
      const apiCost = calculateCreditCost({
        requirePhoto: template?.require_photo,
        requireVideo: template?.require_video,
        isBranded: orgIsBranded(org || {}),
      });

      const { data: envelope, error } = await supabase
        .from("envelopes")
        .insert({
          org_id: orgId,
          template_version_id: version.id,
          signer_email,
          signer_name: signer_name || null,
          booking_id: booking_id || null,
          listing_id: listing_id || null,
          host_id: host_id || null,
          customer_id: customer_id || null,
          status: "sent",
          credits_charged: apiCost.total,
          payload: payload || {},
        })
        .select()
        .single();

      if (error) throw error;

      // Deduct variable credit amount from wallet
      const { data: creditResult, error: creditErr } = await supabase.rpc("deduct_credit", {
        p_org_id: orgId,
        p_reference_id: envelope.id,
        p_type: "waiver_deduction",
        p_amount: apiCost.total,
        p_notes: apiCost.breakdown,
      });

      if (creditErr || !creditResult?.[0]?.success) {
        // Credit deduction failed — cancel the envelope to avoid untracked usage
        await supabase.from("envelopes").update({ status: "canceled" }).eq("id", envelope.id);
        const credit = creditResult?.[0];
        return new Response(JSON.stringify({
          error: credit?.error_message || "Insufficient credits. Purchase more to continue.",
          credits_remaining: credit?.new_balance ?? 0,
        }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const credit = creditResult[0];

      // Log event
      await supabase.from("envelope_events").insert({
        envelope_id: envelope.id,
        event_type: "envelope.sent",
        metadata: { source: "api" },
      });

      // Hardcoded production origin — never trust caller Origin header for signer email links.
      const baseUrl = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";
      const signingUrl = `${baseUrl}/sign/${envelope.signing_token}`;

      // Send the invitation through the shared signing-email sender (same sender,
      // template, send log and per-waiver cap as the dashboard and Agent Access).
      let emailSent = false;
      let emailError: string | null = null;
      if (send_email) {
        try {
          const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
          const emailResponse = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-signing-email`, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${serviceKey}`,
              "apikey": serviceKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ envelope_id: envelope.id, org_id: orgId }),
          });
          const emailData = await emailResponse.json().catch(() => ({}));
          emailSent = emailResponse.ok && emailData?.success === true;
          if (!emailSent) {
            emailError = String(emailData?.details || emailData?.error || `Email sender returned ${emailResponse.status}`);
            console.error("Signing email not sent:", emailResponse.status, emailError);
          }
        } catch (emailError_) {
          emailError = "Email sender unreachable";
          console.error("Error sending email:", emailError_);
        }
      }

      // The "sent" notification is captured by the database when the waiver row is created.

      // Trigger auto-recharge if needed
      if (credit?.needs_recharge) {
        try {
          const autoRechargeUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/auto-recharge`;
          fetch(autoRechargeUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({ org_id: orgId }),
          }).catch(err => console.error("Auto-recharge trigger failed:", err));
        } catch (e) {
          console.error("Auto-recharge trigger error:", e);
        }
      }

      return new Response(JSON.stringify({
        id: envelope.id,
        status: envelope.status,
        signing_url: signingUrl,
        signing_token: envelope.signing_token,
        created_at: envelope.created_at,
        email_sent: emailSent,
        ...(emailError ? { email_error: emailError } : {}),
        credits_remaining: credit?.new_balance,
      }), {
        status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // GET /me - who this key belongs to (used by Zapier to test and label the connection)
    if (req.method === "GET" && (path === "/me" || path === "/me/")) {
      const [{ data: org }, { data: wallet }] = await Promise.all([
        supabase.from("organizations").select("name").eq("id", orgId).maybeSingle(),
        supabase.from("wallets").select("credits").eq("org_id", orgId).maybeSingle(),
      ]);
      return json({ organization: org?.name ?? null, credits_remaining: Number(wallet?.credits ?? 0) });
    }

    // POST /hooks - subscribe a URL to one or more events (Zapier calls this when a Zap is switched on)
    if (req.method === "POST" && (path === "/hooks" || path === "/hooks/")) {
      const body = await req.json().catch(() => ({}));
      const targetUrl = String(body.target_url ?? body.hookUrl ?? body.url ?? "").trim();
      const events: string[] = Array.isArray(body.events) ? body.events.map(String) : body.event ? [String(body.event)] : [];
      if (!targetUrl || targetUrl.length > 2000) return json({ error: "target_url is required" }, 400);
      if (!events.length || events.some((e) => !HOOK_EVENTS.includes(e))) {
        return json({ error: `event must be one of: ${HOOK_EVENTS.join(", ")}` }, 400);
      }
      if (!(await isSafeWebhookUrl(targetUrl))) return json({ error: "target_url must be a public https address" }, 400);
      const { count } = await supabase.from("webhook_endpoints").select("id", { count: "exact", head: true }).eq("org_id", orgId);
      if ((count ?? 0) >= MAX_HOOKS_PER_ORG) return json({ error: `Limit of ${MAX_HOOKS_PER_ORG} subscriptions reached` }, 409);
      const secret = `whsec_${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
      const { data: hook, error } = await supabase
        .from("webhook_endpoints")
        .insert({ org_id: orgId, url: targetUrl, secret, events: [...new Set(events)] })
        .select("id, url, events, created_at")
        .single();
      if (error) throw error;
      return json({ id: hook.id, target_url: hook.url, events: hook.events, secret, created_at: hook.created_at }, 201);
    }

    // DELETE /hooks/:id - unsubscribe (Zapier calls this when a Zap is switched off). Safe to repeat.
    if (req.method === "DELETE" && path.match(/^\/hooks\/[0-9a-f-]{36}$/i)) {
      const { data: removed, error } = await supabase
        .from("webhook_endpoints").delete().eq("id", path.split("/")[2]).eq("org_id", orgId).select("id");
      if (error) throw error;
      return json({ success: true, removed: removed?.length ?? 0 });
    }

    // POST /hooks/:id/receipts - the receiver confirms it has an event (the Zapier app calls this before running a Zap).
    // first=true: run it. first=false with status "repeat": this subscription already had it, skip it.
    if (req.method === "POST" && path.match(/^\/hooks\/[0-9a-f-]{36}\/receipts\/?$/i)) {
      const body = await req.json().catch(() => ({}));
      const eventId = String(body.event_id ?? "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId)) return json({ error: "event_id is required" }, 400);
      const { data: status, error } = await supabase.rpc("webhook_confirm_receipt", {
        p_org_id: orgId, p_endpoint_id: path.split("/")[2], p_event_id: eventId,
      });
      if (error) return json({ error: "Receipt confirmation is not available" }, 503);
      return json({ status, first: status !== "repeat" });
    }

    // GET /hooks - list this account's subscriptions
    if (req.method === "GET" && (path === "/hooks" || path === "/hooks/")) {
      const { data, error } = await supabase
        .from("webhook_endpoints").select("id, url, events, is_active, created_at").eq("org_id", orgId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return json((data ?? []).map((h: any) => ({ id: h.id, target_url: h.url, events: h.events, is_active: h.is_active, created_at: h.created_at })));
    }

    // GET /completions - every completed signature, newest signature first: individual waivers plus
    // each person who signed a group waiver. Same fields as the "envelope.completed" notification.
    if (req.method === "GET" && (path === "/completions" || path === "/completions/")) {
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || url.searchParams.get("page_size") || "25")));
      const since = isoOrNull(url.searchParams.get("since"));
      const templateId = url.searchParams.get("template_id");
      let single = supabase.from("envelopes").select(WAIVER_FIELDS)
        .eq("org_id", orgId).eq("status", "completed").eq("is_group_waiver", false)
        .not("signed_at", "is", null).order("signed_at", { ascending: false }).limit(limit);
      if (since) single = single.gt("signed_at", since);
      if (templateId) single = single.eq("template_versions.template_id", templateId);
      let group = supabase.from("group_signatures")
        .select("id, signer_name, signer_email, signed_at, envelopes!inner(id, org_id, booking_id, listing_id, created_at, template_versions(template_id, templates(name)))")
        .eq("envelopes.org_id", orgId).order("signed_at", { ascending: false }).limit(limit);
      if (since) group = group.gt("signed_at", since);
      const [a, b] = await Promise.all([single, group]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      const rows = [
        ...(a.data ?? []).map(shapeWaiver),
        ...(b.data ?? []).map((g: any) => ({
          ...shapeWaiver({ ...g.envelopes, status: "completed", is_group_waiver: true }),
          id: g.id, signer_name: g.signer_name ?? null, signer_email: g.signer_email ?? null, signed_at: g.signed_at,
        })).filter((r: any) => !templateId || r.template_id === templateId),
      ].sort((x: any, y: any) => Date.parse(y.signed_at) - Date.parse(x.signed_at)).slice(0, limit);
      return json(url.searchParams.get("format") === "array" ? rows : { data: rows });
    }

    // GET /envelopes/:id - Get one waiver
    if (req.method === "GET" && path.match(/^\/envelopes\/[^/]+$/)) {
      const { data: envelope, error } = await supabase
        .from("envelopes").select(WAIVER_FIELDS).eq("id", path.split("/")[2]).eq("org_id", orgId).maybeSingle();
      if (error || !envelope) return json({ error: "Envelope not found" }, 404);
      return json(shapeWaiver(envelope));
    }

    // POST /envelopes/:id/cancel - Cancel envelope
    if (req.method === "POST" && path.match(/^\/envelopes\/[^/]+\/cancel$/)) {
      const envelopeId = path.split("/")[2];
      const { data: canceled, error } = await supabase
        .from("envelopes")
        .update({ status: "canceled" })
        .eq("id", envelopeId)
        .eq("org_id", orgId)
        .select("id");

      if (error) throw error;
      if (!canceled?.length) {
        return new Response(JSON.stringify({ error: "Envelope not found" }), {
          status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await supabase.from("envelope_events").insert({
        envelope_id: envelopeId,
        event_type: "envelope.canceled",
        metadata: { source: "api" },
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // GET /envelopes - List waivers.
    //   status=<status>      one status only
    //   sent=true            everything that was actually sent (drafts are left out)
    //   order_by=signed_at   newest signature first (default: newest created first)
    //   signed_after / created_after=<ISO time>, template_id=<id>, format=array
    if (req.method === "GET" && (path === "/envelopes" || path === "/envelopes/")) {
      const page = Math.max(1, parseInt(url.searchParams.get("page") || "1"));
      const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get("page_size") || "20")));
      const from = (page - 1) * pageSize;
      const status = url.searchParams.get("status");
      const bySigned = url.searchParams.get("order_by") === "signed_at";
      const signedAfter = isoOrNull(url.searchParams.get("signed_after"));
      const createdAfter = isoOrNull(url.searchParams.get("created_after"));
      const templateId = url.searchParams.get("template_id");

      let query = supabase.from("envelopes").select(WAIVER_FIELDS, { count: "exact" }).eq("org_id", orgId);
      if (status) query = query.eq("status", status);
      if (url.searchParams.get("sent") === "true") query = query.neq("status", "draft");
      if (signedAfter) query = query.gt("signed_at", signedAfter);
      if (createdAfter) query = query.gt("created_at", createdAfter);
      if (templateId) query = query.eq("template_versions.template_id", templateId);
      query = bySigned
        ? query.not("signed_at", "is", null).order("signed_at", { ascending: false })
        : query.order("created_at", { ascending: false });

      const { data, count, error } = await query.range(from, from + pageSize - 1);
      if (error) throw error;
      const rows = (data || []).map(shapeWaiver);
      if (url.searchParams.get("format") === "array") return json(rows);
      return json({ data: rows, total: count || 0, page, page_size: pageSize, total_pages: Math.ceil((count || 0) / pageSize) });
    }

    // GET /templates - List templates (active=true for templates that can be sent; format=array)
    if (req.method === "GET" && (path === "/templates" || path === "/templates/")) {
      const page = Math.max(1, parseInt(url.searchParams.get("page") || "1"));
      const pageSize = Math.min(100, Math.max(1, parseInt(url.searchParams.get("page_size") || "20")));
      const from = (page - 1) * pageSize;
      let query = supabase.from("templates")
        .select("id, name, description, is_active, created_at", { count: "exact" })
        .eq("org_id", orgId).order("created_at", { ascending: false });
      if (url.searchParams.get("active") === "true") query = query.eq("is_active", true);
      const { data: templates, count, error } = await query.range(from, from + pageSize - 1);
      if (error) throw error;
      if (url.searchParams.get("format") === "array") return json(templates || []);
      return json({ data: templates || [], total: count || 0, page, page_size: pageSize, total_pages: Math.ceil((count || 0) / pageSize) });
    }

    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err: any) {
    console.error("waiverflow-api error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
