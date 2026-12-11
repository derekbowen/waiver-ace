import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { buildEmail, escapeHtml, sendEmail } from "../_shared/email-builder.ts";
import { calculateCreditCost, orgIsBranded } from "../_shared/credit-cost.ts";
import { readBasicAuthPassword } from "./hostaway.ts";
import { getProvider, type Booking, type Provider } from "./providers.ts";
import { processBooking, type FlowDeps, type Waiver } from "./flow.ts";
import { timingSafeEqual, verifySvix, verifyUplisting, verifyTimestampSignature } from "./signatures.ts";
import { connectGuesty, connectUplisting, guestyReservation, type GuestyCredentials } from "./provider-api.ts";
import { SCHEDULING, SIGNATURE_HEADER } from "./scheduling.ts";
import { previewAllowed, requestEmail, SCHEDULING_ACTIONS, schedulingAdmin, schedulingNotice, signingSecret, type FlowExtra, type Host } from "./scheduling-server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-api-key",
};

// Default liability waiver content used when auto-generating a template
const DEFAULT_LIABILITY_WAIVER = `WAIVER AND RELEASE OF LIABILITY

This Waiver and Release of Liability ("Agreement") is entered into by the Guest identified below in connection with the booking described herein.

Guest (Responsible Party): {{customer_name}}
Guest Email: {{customer_email}}
Booking ID: {{booking_id}}
Listing: {{listing_title}}
Date of Use: {{date}}
State: {{state}}

ACKNOWLEDGMENT OF RISKS
The Guest acknowledges that use of the rented property, facilities, and any related amenities involves inherent risks including but not limited to: physical injury, property damage, drowning, slips and falls, equipment malfunction, and other hazards. These risks exist regardless of the care and precautions taken by the Host or property owner.

ASSUMPTION OF RISK
The Guest voluntarily assumes full responsibility for any risks of loss, property damage, or personal injury — including death — that may be sustained during the booking period. The Guest assumes responsibility for all members of their party, including minors.

RELEASE AND WAIVER
The Guest hereby releases, waives, discharges, and covenants not to sue the Host, the property owner, the booking platform, and their respective agents, employees, and affiliates from any and all liability, claims, demands, and causes of action arising out of or related to any loss, damage, or injury sustained during the booking period, except in cases of gross negligence or willful misconduct.

INDEMNIFICATION
The Guest agrees to indemnify, defend, and hold harmless the Host, property owner, and booking platform from any claims, damages, losses, or expenses (including attorney fees) arising from the Guest's use of the property or violation of this Agreement.

MEDICAL ACKNOWLEDGMENT
The Guest confirms they have no medical conditions that would make participation unsafe, or if such conditions exist, the Guest assumes all additional risk.

GOVERNING LAW
This Agreement shall be governed by the laws of the State of {{state}}.

By signing below, I acknowledge that I have read and understand this waiver and voluntarily agree to its terms.`;

// Generate branded waiver request email using shared builder
function generateWaiverEmailHtml({
  customerName,
  signingUrl,
  listingTitle,
  bookingDate,
  orgName,
}: {
  customerName: string;
  signingUrl: string;
  listingTitle?: string;
  bookingDate?: string;
  orgName: string;
}): string {
  const displayName = customerName || "there";
  const listing = listingTitle || "your upcoming booking";
  const dateText = bookingDate ? ` on <strong>${escapeHtml(bookingDate)}</strong>` : "";

  return buildEmail({
    previewText: `Sign your waiver for ${listing}`,
    orgName,
    greeting: `Hi ${displayName},`,
    sections: [
      { type: "text", content: `Before your booking for <strong>${escapeHtml(listing)}</strong>${dateText}, we need you to sign a quick liability waiver. It only takes a minute.` },
      { type: "button", content: "Sign My Waiver", href: signingUrl },
      { type: "small", content: "Takes less than 60 seconds" },
      { type: "divider" },
      { type: "small", content: `If the button doesn't work, copy this link: <a href="${escapeHtml(signingUrl)}" style="color:#3b82f6;word-break:break-all;">${escapeHtml(signingUrl)}</a>` },
    ],
  });
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", ...extra } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FUNCTION_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/marketplace-webhook`;
const SITE = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const raw = await req.text();
    let body: any = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { return json({ error: "Body must be JSON" }, 400); }

    const url = new URL(req.url);
    const authorization = req.headers.get("authorization") || "";
    const adminAction = typeof body?.action === "string" && ["setup_check", "connect", "disconnect", "scheduling_access", ...SCHEDULING_ACTIONS].includes(body.action);
    if (adminAction && /^bearer\s/i.test(authorization)) return await handleAdminAction(supabase, authorization, body);

    const apiKey = req.headers.get("x-api-key");
    if (apiKey && body.action === "check") return await handleStatusCheck(supabase, apiKey, body);

    // ── Booking notice: find the connection and prove the sender ──
    const auth = await authenticate(supabase, req, url, raw);
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    const { integration, provider } = auth;
    // TidyCal and Calendly have their own rules for cancellations and moved bookings.
    if (SCHEDULING.has(integration.platform)) return await schedulingNotice(host(supabase), integration, body);
    const now = new Date().toISOString();
    const note = (patch: Record<string, unknown>) => noteStatus(supabase, integration, { last_event_at: now, auth_verified_at: now, ...patch });

    if (!integration.is_active) {
      await note({});
      // 200 so the booking system does not switch its webhook off while the connection is paused.
      return json({ skipped: true, reason: "This connection is paused" });
    }

    const decision = provider.decide(body, { event: url.searchParams.get("event") || undefined });
    if (decision.send === false) {
      await note(decision.code === "missing_email" ? { last_error: decision.reason, last_error_at: now } : {});
      return json({ skipped: true, code: decision.code, reason: decision.reason });
    }
    const booking = decision.booking;

    // Guesty sends IDs only: read the guest's name and email (read-only) before going further.
    if (booking.lookupId) {
      const creds = await loadCredentials(supabase, integration.id);
      try {
        const guest = await guestyReservation(creds as GuestyCredentials, booking.lookupId, (c) => saveCredentials(supabase, integration, c));
        booking.name = guest.name; booking.email = guest.email; booking.listingTitle = guest.listingTitle;
      } catch (e) {
        await note({ last_error: (e as Error).message, last_error_at: now });
        return json({ error: (e as Error).message, retry: true }, 502);
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(booking.email)) {
        const reason = "The booking has no guest email address. Send this guest a signing link from Waivers → New waiver.";
        await note({ last_error: reason, last_error_at: now });
        return json({ skipped: true, code: "missing_email", reason });
      }
    }

    const result = await processBooking(flowDeps(supabase, integration, booking), booking);
    await note({
      last_booking_at: now,
      ...(result.outcome === "sent" ? { last_success_at: now, last_error: null, last_error_at: null } : {}),
      ...(result.outcome === "failed" ? { last_error: String(result.body.error || "Failed"), last_error_at: now } : {}),
    });
    return json(result.body, result.status, result.status === 503 ? { "Retry-After": "120" } : {});
  } catch (err: any) {
    console.error("Webhook error:", err?.message);
    return json({ error: "Internal error" }, 500);
  }
});

// ──────────────────────────────────────────────
// Authentication of booking notices
// ──────────────────────────────────────────────
type AuthResult =
  | { ok: true; integration: any; provider: Provider }
  | { ok: false; status: number; error: string };

async function authenticate(supabase: any, req: Request, url: URL, raw: string): Promise<AuthResult> {
  const denied: AuthResult = { ok: false, status: 401, error: "Invalid webhook credentials" };
  const connectionId = url.searchParams.get("connection");

  // Providers that sign each delivery, or cannot send a header, name their connection in the URL.
  if (connectionId) {
    if (!UUID.test(connectionId)) return denied;
    const { data: integration } = await supabase.from("marketplace_integrations")
      .select("*, organizations(name)").eq("id", connectionId).maybeSingle();
    if (integration && SCHEDULING.has(integration.platform)) {
      // Signed deliveries only: "t=<time>,v1=<signature>" over the exact bytes received, at most five minutes old.
      const ok = await verifyTimestampSignature({ secret: await signingSecret(host(supabase), integration.id),
        header: req.headers.get(SIGNATURE_HEADER[integration.platform]), body: raw });
      return ok ? { ok: true, integration, provider: SIGNED_ONLY } : denied;
    }
    const provider = integration && getProvider(integration.platform);
    if (!integration || !provider) return denied;
    if (provider.auth === "url_key") {
      const key = url.searchParams.get("key") || "";
      return integration.webhook_secret && timingSafeEqual(key, integration.webhook_secret) ? { ok: true, integration, provider } : denied;
    }
    const creds = await loadCredentials(supabase, integration.id);
    if (provider.auth === "svix") {
      const ok = await verifySvix({ secret: String(creds.signing_secret || ""), id: req.headers.get("svix-id"),
        timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature"), body: raw });
      return ok ? { ok: true, integration, provider } : denied;
    }
    if (provider.auth === "uplisting_hmac") {
      const secret = String((creds.hook_secrets || {})[url.searchParams.get("event") || ""] || "");
      const ok = await verifyUplisting({ secret, timestamp: req.headers.get("x-uplisting-timestamp"),
        signature: req.headers.get("x-uplisting-signature"), body: raw });
      return ok ? { ok: true, integration, provider } : denied;
    }
    return denied;
  }

  // Shared-secret connections: Hostaway sends it as the Basic password, custom senders as a header.
  const header = req.headers.get("x-webhook-secret");
  const basic = readBasicAuthPassword(req.headers.get("authorization"));
  const secret = header || basic;
  if (!secret) return { ok: false, status: 400, error: "Missing webhook credentials" };
  const { data: rows } = await supabase.from("marketplace_integrations")
    .select("*, organizations(name)").eq("webhook_secret", secret).limit(2);
  if (!rows || rows.length !== 1) return denied;
  const integration = rows[0];
  const provider = getProvider(integration.platform);
  // A signed or URL-keyed provider can never be reached with the plain secret.
  if (!provider || (provider.auth !== "basic" && provider.auth !== "header")) return denied;
  if (provider.auth === "basic" && !basic) return denied;
  return { ok: true, integration, provider };
}

/** Placeholder for connections whose notices are handled by scheduling.ts; it never decides anything itself. */
const SIGNED_ONLY: Provider = { auth: "header", sample: { payload: {} },
  decide: () => ({ send: false, code: "unsupported", reason: "Handled by the scheduling connection" }) };
const host = (supabase: any): Host => ({
  supabase, json, functionUrl: FUNCTION_URL, loadCredentials, saveCredentials, noteStatus, flowDeps,
  disconnect: (integration) => disconnectConnection(supabase, integration),
});

async function loadCredentials(supabase: any, integrationId: string): Promise<Record<string, any>> {
  const { data } = await supabase.from("integration_secrets").select("credentials").eq("integration_id", integrationId).maybeSingle();
  return (data?.credentials as Record<string, any>) || {};
}
async function saveCredentials(supabase: any, integration: any, credentials: Record<string, any>) {
  const { error } = await supabase.from("integration_secrets").upsert(
    { integration_id: integration.id, org_id: integration.org_id, credentials, updated_at: new Date().toISOString() },
    { onConflict: "integration_id" });
  if (error) throw new Error("Credentials could not be stored");
}
async function noteStatus(supabase: any, integration: any, patch: Record<string, unknown>) {
  const { error } = await supabase.from("integration_status").upsert(
    { integration_id: integration.id, org_id: integration.org_id, updated_at: new Date().toISOString(), ...patch },
    { onConflict: "integration_id" });
  if (error) console.error("Status write failed:", error.message);
}

// ──────────────────────────────────────────────
// Waiver creation and sending, behind the duplicate guard
// ──────────────────────────────────────────────
async function resolveTemplateVersion(supabase: any, integration: any): Promise<string> {
  if (!integration.default_template_id) return await getOrCreateDefaultTemplate(supabase, integration.org_id);
  const { data: template } = await supabase.from("templates").select("id, is_active")
    .eq("id", integration.default_template_id).eq("org_id", integration.org_id).maybeSingle();
  if (!template) throw new Error("The selected waiver no longer exists. Choose another waiver for this connection.");
  if (!template.is_active) throw new Error("The selected waiver is turned off. Choose an active waiver for this connection.");
  const { data: version } = await supabase.from("template_versions").select("id")
    .eq("template_id", template.id).eq("is_current", true).maybeSingle();
  if (!version) throw new Error("The selected waiver has no published version.");
  return version.id;
}

function flowDeps(supabase: any, integration: any, booking: Booking, extra?: FlowExtra): FlowDeps {
  const orgId = integration.org_id;
  const orgName = integration.organizations?.name || "Rental Waivers";
  return {
    async claim(reservationId) {
      const { data, error } = await supabase.rpc("claim_integration_booking", {
        p_integration_id: integration.id, p_org_id: orgId, p_platform: integration.platform, p_reservation_id: reservationId,
      });
      if (error || !data?.[0]) throw new Error("Booking could not be claimed");
      return data[0];
    },
    async loadWaiver(envelopeId) {
      const { data } = await supabase.from("envelopes").select("id, signing_token, status")
        .eq("id", envelopeId).eq("org_id", orgId).maybeSingle();
      return data && !["canceled", "expired"].includes(data.status) ? (data as Waiver) : null;
    },
    async createWaiver(claim, b) {
      const templateVersionId = await resolveTemplateVersion(supabase, integration);
      const { data: templateRow } = await supabase.from("template_versions")
        .select("template_id, templates!inner(require_photo, require_video)").eq("id", templateVersionId).single();
      const features = (templateRow as any)?.templates || {};
      const { data: orgRow } = await supabase.from("organizations").select("logo_url, brand_color, brand_font").eq("id", orgId).single();
      const cost = calculateCreditCost({ requirePhoto: !!features.require_photo, requireVideo: !!features.require_video, isBranded: orgIsBranded(orgRow || {}) });

      // The only place a booking creates a waiver: the database inserts it and links it to the
      // booking in one transaction, and refuses a worker that no longer owns the booking.
      const { data, error } = await supabase.rpc("create_integration_waiver", {
        p_booking_id: claim.booking_id, p_attempt: claim.attempt, p_template_version_id: templateVersionId,
        p_signer_email: b.email, p_signer_name: b.name || null, p_listing_id: b.listingId || null,
        p_host_id: b.hostId || null, p_customer_id: b.customerId || null, p_credits_charged: cost.total,
        p_payload: {
          customer_name: b.name || "", customer_email: b.email, booking_id: b.reservationId,
          listing_title: b.listingTitle || "", date: b.bookingDate || new Date().toLocaleDateString("en-US"), state: b.state || "",
          ...(extra?.payload || {}),
        },
      });
      const row = data?.[0];
      if (error || !row) throw new Error("Waiver could not be created");
      if (row.outcome === "stale") return null;
      const envelope: Waiver = { id: row.envelope_id, signing_token: row.signing_token, status: row.status };
      if (row.outcome === "existing") return envelope;

      // Existing billing rule, unchanged: creation requests a deduction, completion triggers own the charge.
      const { data: credit, error: creditErr } = await supabase.rpc("deduct_credit", {
        p_org_id: orgId, p_reference_id: envelope.id, p_type: "waiver_deduction", p_amount: cost.total, p_notes: cost.breakdown,
      });
      if (creditErr || !credit?.[0]?.success) {
        await supabase.from("envelopes").update({ status: "canceled" }).eq("id", envelope.id);
        throw new Error(credit?.[0]?.error_message || "Insufficient credits");
      }
      await supabase.from("envelope_events").insert({ envelope_id: envelope.id, event_type: "envelope.sent",
        metadata: { source: "marketplace_webhook", platform: integration.platform } });
      if (credit[0].needs_recharge) {
        fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/auto-recharge`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({ org_id: orgId }),
        }).catch((e) => console.error("Auto-recharge trigger failed:", e?.message));
      }
      return envelope;
    },
    async sendRequest(waiver, b) {
      let signingUrl = `${SITE}/sign/${waiver.signing_token}`;
      if (extra?.group) {
        // Repeatable: a retry after a crash finds the waiver already marked as a group waiver and reuses its link.
        await supabase.from("envelopes").update({ is_group_waiver: true })
          .eq("id", waiver.id).eq("org_id", orgId).eq("is_group_waiver", false).in("status", ["sent", "viewed"]);
        const { data: group } = await supabase.from("envelopes").select("group_token").eq("id", waiver.id).eq("org_id", orgId).maybeSingle();
        if (!group?.group_token) return { success: false, error: "The group signing link could not be created" };
        signingUrl = `${SITE}/waiver/${group.group_token}`;
      }
      const scheduled = extra ? requestEmail({ name: b.name || "", url: signingUrl, title: b.listingTitle || "", when: extra.when, orgName, group: extra.group }) : null;
      const result = await sendEmail({
        to: b.email,
        subject: scheduled?.subject || `Sign your waiver for ${b.listingTitle || "your booking"}`,
        html: scheduled?.html || generateWaiverEmailHtml({ customerName: b.name || "", signingUrl, listingTitle: b.listingTitle, bookingDate: b.bookingDate, orgName }),
        templateName: "marketplace-waiver-request",
        envelopeId: waiver.id,
        // One identity per waiver: a retry after a successful send delivers nothing.
        idempotencyKey: `marketplace-waiver-request:${waiver.id}`,
      });
      return { success: result.success, error: result.error };
    },
    async mark(claim, state, error) {
      const { error: rpcError } = await supabase.rpc("finish_integration_booking", {
        p_booking_id: claim.booking_id, p_attempt: claim.attempt, p_state: state, p_error: error || null,
      });
      if (rpcError) console.error("Booking result was not recorded:", rpcError.message);
    },
  };
}

// ──────────────────────────────────────────────
// Administrator actions: setup check, connect, disconnect
// ──────────────────────────────────────────────
async function handleAdminAction(supabase: any, authorization: string, body: any): Promise<Response> {
  const token = authorization.replace(/^bearer\s+/i, "");
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  const user = userData?.user;
  if (userErr || !user) return json({ error: "Sign in again to continue" }, 401);
  // Lets the settings screen show TidyCal and Calendly only to accounts that may use them while they are in testing.
  if (body.action === "scheduling_access") return json({ allowed: await previewAllowed(supabase, user.id) });
  if (!UUID.test(String(body.integration_id || ""))) return json({ error: "integration_id is required" }, 400);

  const { data: profile } = await supabase.from("profiles").select("org_id").eq("user_id", user.id).maybeSingle();
  const { data: role } = profile?.org_id
    ? await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("org_id", profile.org_id).eq("role", "admin").maybeSingle()
    : { data: null };
  if (!profile?.org_id || !role) return json({ error: "Only an account administrator can manage connections" }, 403);

  // Scoped to the caller's organization: another organization's connection is simply not found.
  const { data: integration } = await supabase.from("marketplace_integrations").select("*")
    .eq("id", body.integration_id).eq("org_id", profile.org_id).maybeSingle();
  if (integration && SCHEDULING.has(integration.platform)) return await schedulingAdmin(host(supabase), integration, body, user.id);
  const provider = integration && getProvider(integration.platform);
  if (!integration || !provider || SCHEDULING_ACTIONS.includes(body.action)) return json({ error: "Connection not found" }, 404);

  if (body.action === "disconnect") return await disconnectConnection(supabase, integration);

  if (body.action === "connect") {
    const input = body.credentials || {};
    const hookUrl = `${FUNCTION_URL}?connection=${integration.id}`;
    try {
      if (integration.platform === "guesty") {
        const creds: GuestyCredentials = { client_id: String(input.client_id || "").trim(), client_secret: String(input.client_secret || "").trim() };
        if (!creds.client_id || !creds.client_secret) return json({ error: "Enter the Guesty Client ID and Client Secret" }, 400);
        const save = (c: GuestyCredentials) => saveCredentials(supabase, integration, c);
        const connected = await connectGuesty(creds, hookUrl, save);
        await save({ ...creds, ...connected });
      } else if (integration.platform === "uplisting") {
        const apiKey = String(input.api_key || "").trim();
        if (!apiKey) return json({ error: "Enter the Uplisting API key" }, 400);
        const connected = await connectUplisting(apiKey, (event) => `${hookUrl}&event=${event}`);
        await saveCredentials(supabase, integration, { api_key: apiKey, ...connected });
      } else {
        return json({ error: "This connection is set up in the booking system, not here" }, 400);
      }
    } catch (e) {
      const message = (e as Error).message;
      await noteStatus(supabase, integration, { last_error: message, last_error_at: new Date().toISOString() });
      return json({ error: message }, 502);
    }
    await noteStatus(supabase, integration, { last_error: null, last_error_at: null });
    return json({ connected: true });
  }

  // setup_check: runs the provider's documented sample through the same adapter and checks the
  // saved settings. It creates no waiver, sends no email, charges nothing and contacts no provider.
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  const decision = provider.decide(provider.sample.payload, { event: provider.sample.event });
  checks.push({ name: "Sample booking is read correctly", ok: decision.send === true,
    detail: decision.send === true ? "Guest, booking number and arrival date were read from the sample." : decision.reason });
  try {
    await (integration.default_template_id ? resolveTemplateVersion(supabase, integration) : Promise.resolve(""));
    checks.push({ name: "Waiver to send", ok: true, detail: integration.default_template_id ? "The selected waiver is active." : "The standard liability waiver will be used." });
  } catch (e) {
    checks.push({ name: "Waiver to send", ok: false, detail: (e as Error).message });
  }
  if (provider.auth === "svix" || provider.auth === "uplisting_hmac") {
    const creds = await loadCredentials(supabase, integration.id);
    const ready = provider.auth === "svix" ? !!creds.signing_secret : Object.keys(creds.hook_secrets || {}).length > 0;
    checks.push({ name: "Provider keys", ok: ready, detail: ready ? "Keys are stored and the booking notices were registered." : "Enter your API keys and press Connect." });
  }
  const passed = checks.every((c) => c.ok);
  if (passed) await noteStatus(supabase, integration, { setup_checked_at: new Date().toISOString() });
  return json({ passed, checks, note: "This checks your settings only. It does not prove the booking system is sending bookings." });
}

/** Stops a connection: its address stops working and every stored key is deleted. */
async function disconnectConnection(supabase: any, integration: any): Promise<Response> {
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { error } = await supabase.from("marketplace_integrations")
    .update({ is_active: false, webhook_secret: fresh, client_id: null, client_secret: null }).eq("id", integration.id);
  if (error) return json({ error: "The connection could not be disconnected" }, 500);
  await supabase.from("integration_secrets").delete().eq("integration_id", integration.id);
  await supabase.from("integration_status").delete().eq("integration_id", integration.id);
  return json({ disconnected: true });
}

async function handleStatusCheck(supabase: any, apiKey: string, body: any): Promise<Response> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKey));
  const keyHash = Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const { data: keyData } = await supabase.from("api_keys").select("org_id").eq("key_hash", keyHash).eq("is_active", true).single();
  if (!keyData) return json({ error: "Invalid API key" }, 401);
  let query = supabase.from("envelopes")
    .select("id, status, signer_email, signer_name, booking_id, listing_id, signed_at, created_at").eq("org_id", keyData.org_id);
  if (body.booking_id) query = query.eq("booking_id", body.booking_id);
  if (body.customer_email) query = query.eq("signer_email", body.customer_email);
  const { data: envelopes } = await query.order("created_at", { ascending: false });
  return json({ valid: !!envelopes?.some((e: any) => e.status === "completed" || e.status === "signed"), envelopes: envelopes || [] });
}

async function getOrCreateDefaultTemplate(
  supabase: any,
  orgId: string
): Promise<string> {
  // Check if a "Default Liability Waiver" already exists
  const { data: existing } = await supabase
    .from("templates")
    .select("id")
    .eq("org_id", orgId)
    .eq("name", "Auto-Generated Liability Waiver")
    .limit(1);

  let templateId: string;

  if (existing && existing.length > 0) {
    templateId = existing[0].id;
  } else {
    // Create template
    const { data: tmpl, error: tmplErr } = await supabase
      .from("templates")
      .insert({
        org_id: orgId,
        name: "Auto-Generated Liability Waiver",
        description:
          "Automatically created for marketplace bookings. Customize this template in your dashboard.",
        is_active: true,
      })
      .select()
      .single();

    if (tmplErr) throw tmplErr;
    templateId = tmpl.id;
  }

  // Get or create current version
  const { data: ver } = await supabase
    .from("template_versions")
    .select("id")
    .eq("template_id", templateId)
    .eq("is_current", true)
    .single();

  if (ver) return ver.id;

  // Create version 1
  const { data: newVer, error: verErr } = await supabase
    .from("template_versions")
    .insert({
      template_id: templateId,
      version: 1,
      content: { body: DEFAULT_LIABILITY_WAIVER },
      variables: [
        "customer_name",
        "customer_email",
        "booking_id",
        "listing_title",
        "date",
        "state",
      ],
      is_current: true,
    })
    .select()
    .single();

  if (verErr) throw verErr;
  return newVer.id;
}
