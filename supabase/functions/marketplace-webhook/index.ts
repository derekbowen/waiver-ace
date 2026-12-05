import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { buildEmail, sendEmail } from "../_shared/email-builder.ts";
import { calculateCreditCost, orgIsBranded } from "../_shared/credit-cost.ts";
import { holdReservationForWaiver, hasGuestyCredentials } from "../_shared/guesty.ts";
import { decideHostawayEvent, extractHostawayBooking, readBasicAuthPassword } from "./hostaway.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-sharetribe-webhook-signature, x-webhook-secret",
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
  const dateText = bookingDate ? ` on <strong>${bookingDate}</strong>` : "";

  return buildEmail({
    previewText: `Sign your waiver for ${listing}`,
    orgName,
    greeting: `Hi ${displayName},`,
    sections: [
      { type: "text", content: `Before your booking for <strong>${listing}</strong>${dateText}, we need you to sign a quick liability waiver. It only takes a minute.` },
      { type: "button", content: "Sign My Waiver", href: signingUrl },
      { type: "small", content: "Takes less than 60 seconds" },
      { type: "divider" },
      { type: "small", content: `If the button doesn't work, copy this link: <a href="${signingUrl}" style="color:#3b82f6;word-break:break-all;">${signingUrl}</a>` },
    ],
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  try {
    const body = await req.json().catch(() => ({}));
    // Hostaway cannot send custom headers; it sends the secret as the Basic auth password.
    const webhookSecret =
      req.headers.get("x-webhook-secret") || readBasicAuthPassword(req.headers.get("authorization"));

    // ──────────────────────────────────────────────
    // Route 1: ShareTribe / marketplace webhook
    // Triggered when a booking is made on the marketplace
    // ──────────────────────────────────────────────
    if (webhookSecret) {
      // Look up integration by webhook secret
      const { data: integration, error: intErr } = await supabase
        .from("marketplace_integrations")
        .select("*, organizations(name)")
        .eq("webhook_secret", webhookSecret)
        .eq("is_active", true)
        .single();

      if (intErr || !integration) {
        return new Response(
          JSON.stringify({ error: "Invalid webhook secret" }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const orgId = integration.org_id;
      const orgName = (integration as any).organizations?.name || "Rental Waivers";

      // Extract customer info from the webhook payload
      // Supports ShareTribe, Guesty and a generic format
      const customer = extractCustomerInfo(body, integration.platform);

      // Guesty: only act on confirmed bookings — ignore inquiries,
      // cancellations, declines and other lifecycle noise.
      if (integration.platform === "guesty") {
        const reservation = body?.reservation || body?.data?.reservation || body;
        const status = String(reservation?.status || "").toLowerCase();
        const event = String(body?.event || body?.eventType || "").toLowerCase();
        const confirmed = status === "confirmed" || status === "reserved";

        if (event.includes("cancel") || !confirmed) {
          return new Response(
            JSON.stringify({ skipped: true, reason: `Reservation status "${status || "unknown"}" is not confirmed` }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      // Hostaway: only confirmed stays with a guest email create a waiver. Everything
      // else is acknowledged with 200, because Hostaway emails the operator and
      // eventually disables the webhook when deliveries keep failing.
      if (integration.platform === "hostaway") {
        const decision = decideHostawayEvent(body);
        if (decision.send === false) {
          return new Response(
            JSON.stringify({ skipped: true, reason: decision.reason }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      if (!customer.email) {
        return new Response(
          JSON.stringify({ error: "No customer email found in webhook payload" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }


      // Get or auto-create the default template for this org
      let templateVersionId: string;

      if (integration.default_template_id) {
        // Use configured template
        const { data: ver } = await supabase
          .from("template_versions")
          .select("id")
          .eq("template_id", integration.default_template_id)
          .eq("is_current", true)
          .single();

        if (!ver) {
          return new Response(
            JSON.stringify({ error: "Default template has no active version" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        templateVersionId = ver.id;
      } else {
        // Auto-create a generic liability waiver template
        templateVersionId = await getOrCreateDefaultTemplate(supabase, orgId);
      }

      // Check for duplicate (same email + booking_id)
      if (customer.bookingId) {
        const { data: existing } = await supabase
          .from("envelopes")
          .select("id, signing_token, status")
          .eq("org_id", orgId)
          .eq("signer_email", customer.email)
          .eq("booking_id", customer.bookingId)
          .not("status", "in", '("canceled","expired")')
          .limit(1);

        if (existing && existing.length > 0) {
          const baseUrl = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";
          return new Response(
            JSON.stringify({
              message: "Waiver already exists for this booking",
              envelope_id: existing[0].id,
              status: existing[0].status,
              signing_url: `${baseUrl}/sign/${existing[0].signing_token}`,
            }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }

      // Look up template features for credit cost calculation
      const { data: templateRow } = await supabase
        .from("template_versions")
        .select("template_id, templates!inner(require_photo, require_video)")
        .eq("id", templateVersionId)
        .single();

      const tmplFeatures = (templateRow as any)?.templates || {};

      // Check org branding
      const { data: orgRow } = await supabase
        .from("organizations")
        .select("logo_url, brand_color, brand_font")
        .eq("id", orgId)
        .single();

      const creditCost = calculateCreditCost({
        requirePhoto: tmplFeatures.require_photo || false,
        requireVideo: tmplFeatures.require_video || false,
        isBranded: orgIsBranded(orgRow || {}),
      });

      // Create the envelope
      const { data: envelope, error: envErr } = await supabase
        .from("envelopes")
        .insert({
          org_id: orgId,
          template_version_id: templateVersionId,
          signer_email: customer.email,
          signer_name: customer.name || null,
          booking_id: customer.bookingId || null,
          listing_id: customer.listingId || null,
          host_id: customer.hostId || null,
          customer_id: customer.customerId || null,
          status: "sent",
          credits_charged: creditCost.total,
          payload: {
            customer_name: customer.name || "",
            customer_email: customer.email,
            booking_id: customer.bookingId || "",
            listing_title: customer.listingTitle || "",
            date: customer.bookingDate || new Date().toLocaleDateString(),
            state: customer.state || "",
            ...(customer.reservationId
              ? { [integration.platform === "hostaway" ? "hostaway_reservation_id" : "guesty_reservation_id"]: customer.reservationId }
              : {}),
          },
        })
        .select()
        .single();

      if (envErr) throw envErr;

      // Deduct variable credit amount from wallet
      const { data: creditResult, error: creditErr } = await supabase.rpc("deduct_credit", {
        p_org_id: orgId,
        p_reference_id: envelope.id,
        p_type: "waiver_deduction",
        p_amount: creditCost.total,
        p_notes: creditCost.breakdown,
      });

      if (creditErr || !creditResult?.[0]?.success) {
        // Credit deduction failed — cancel the envelope
        await supabase.from("envelopes").update({ status: "canceled" }).eq("id", envelope.id);
        const credit = creditResult?.[0];
        return new Response(
          JSON.stringify({
            error: credit?.error_message || "Insufficient credits",
            credits_remaining: credit?.new_balance ?? 0,
          }),
          // Hostaway retries a 429, which would create a new canceled waiver each time.
          { status: integration.platform === "hostaway" ? 200 : 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const credit = creditResult[0];

      // Log event
      await supabase.from("envelope_events").insert({
        envelope_id: envelope.id,
        event_type: "envelope.sent",
        metadata: { source: "marketplace_webhook", platform: integration.platform },
      });

      const baseUrl = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";
      const signingUrl = `${baseUrl}/sign/${envelope.signing_token}`;

      // Send the email through the shared sender (retries + delivery logging)
      let emailSent = false;
      try {
        const result = await sendEmail({
          to: customer.email,
          subject: `Sign your waiver for ${customer.listingTitle || "your booking"}`,
          html: generateWaiverEmailHtml({
            customerName: customer.name || "",
            signingUrl,
            listingTitle: customer.listingTitle,
            bookingDate: customer.bookingDate,
            orgName,
          }),
          templateName: "marketplace-waiver-request",
          envelopeId: envelope.id,
        });
        emailSent = result.success;
        if (!result.success) {
          console.error("Email send failed:", result.error);
        }
      } catch (emailErr) {
        console.error("Email error:", emailErr);
      }

      // Guesty: hold the reservation as unconfirmed until the waiver is signed.
      let guestyHold: { held: boolean; error?: string } | null = null;
      if (integration.platform === "guesty" && customer.reservationId) {
        if (hasGuestyCredentials(integration as any)) {
          guestyHold = await holdReservationForWaiver(
            integration as any,
            customer.reservationId,
            signingUrl
          );
        } else {
          guestyHold = { held: false, error: "Guesty API credentials not configured" };
        }
        await supabase.from("envelope_events").insert({
          envelope_id: envelope.id,
          event_type: guestyHold.held ? "guesty.reservation_held" : "guesty.hold_failed",
          metadata: {
            reservation_id: customer.reservationId,
            error: guestyHold.error || null,
          },
        });
      }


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

      return new Response(
        JSON.stringify({
          success: true,
          envelope_id: envelope.id,
          signing_url: signingUrl,
          email_sent: emailSent,
          credits_remaining: credit?.new_balance,
          ...(guestyHold ? { guesty_reservation_held: guestyHold.held, guesty_error: guestyHold.error || null } : {}),
        }),
        { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ──────────────────────────────────────────────
    // Route 2: Check waiver status (for marketplace)
    // GET-like check via POST with booking_id or customer_email
    // ──────────────────────────────────────────────
    const apiKey = req.headers.get("x-api-key");
    if (apiKey && body.action === "check") {
      const enc = new TextEncoder();
      const hashBuffer = await crypto.subtle.digest("SHA-256", enc.encode(apiKey));
      const keyHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
      const { data: keyData } = await supabase
        .from("api_keys")
        .select("org_id")
        .eq("key_hash", keyHash)
        .eq("is_active", true)
        .single();

      if (!keyData) {
        return new Response(
          JSON.stringify({ error: "Invalid API key" }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      let query = supabase
        .from("envelopes")
        .select("id, status, signer_email, signer_name, booking_id, listing_id, signed_at, created_at")
        .eq("org_id", keyData.org_id);

      if (body.booking_id) query = query.eq("booking_id", body.booking_id);
      if (body.customer_email) query = query.eq("signer_email", body.customer_email);

      const { data: envelopes } = await query.order("created_at", { ascending: false });

      const isValid = envelopes?.some(
        (e: any) => e.status === "completed" || e.status === "signed"
      );

      return new Response(
        JSON.stringify({
          valid: !!isValid,
          envelopes: envelopes || [],
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Missing x-webhook-secret or x-api-key header" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error("Webhook error:", err);
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

interface CustomerInfo {
  name?: string;
  email: string;
  bookingId?: string;
  listingId?: string;
  listingTitle?: string;
  hostId?: string;
  customerId?: string;
  bookingDate?: string;
  state?: string;
  reservationId?: string;
}

function extractCustomerInfo(payload: any, platform: string): CustomerInfo {
  // ShareTribe Flex webhook format
  if (platform === "sharetribe" && payload.resource) {
    const tx = payload.resource;
    const customer = tx.relationships?.customer?.data || {};
    const listing = tx.relationships?.listing?.data || {};
    const included = payload.included || [];

    // Find customer profile in included
    const customerProfile = included.find(
      (i: any) => i.type === "user" && i.id === customer.id
    );
    const listingData = included.find(
      (i: any) => i.type === "listing" && i.id === listing.id
    );

    return {
      name: customerProfile?.attributes?.profile?.displayName ||
        `${customerProfile?.attributes?.profile?.firstName || ""} ${customerProfile?.attributes?.profile?.lastName || ""}`.trim(),
      email: customerProfile?.attributes?.email || "",
      bookingId: tx.id?.uuid || tx.id,
      listingId: listing.id?.uuid || listing.id,
      listingTitle: listingData?.attributes?.title || "",
      hostId: tx.relationships?.provider?.data?.id?.uuid || "",
      customerId: customer.id?.uuid || customer.id,
      bookingDate: tx.attributes?.start
        ? new Date(tx.attributes.start).toLocaleDateString()
        : undefined,
      state: listingData?.attributes?.publicData?.state || "",
    };
  }

  // Guesty reservation webhook format
  if (platform === "guesty") {
    const r = payload?.reservation || payload?.data?.reservation || payload || {};
    const guest = r.guest || r.guestDetails || {};
    const listing = r.listing || {};
    const name =
      guest.fullName ||
      [guest.firstName, guest.lastName].filter(Boolean).join(" ").trim() ||
      r.guestName ||
      "";
    const email =
      guest.email ||
      (Array.isArray(guest.emails) ? guest.emails[0] : "") ||
      r.guestEmail ||
      "";
    const checkIn = r.checkIn || r.checkInDateLocalized || r.startDate;

    return {
      name,
      email,
      bookingId: r.confirmationCode || r._id || r.id || "",
      reservationId: r._id || r.id || "",
      listingId: r.listingId || listing._id || "",
      listingTitle: listing.nickname || listing.title || r.listingName || "",
      hostId: r.accountId || "",
      customerId: guest._id || guest.id || "",
      bookingDate: checkIn ? new Date(checkIn).toLocaleDateString() : "",
      state:
        listing.address?.state ||
        listing.address?.city ||
        r.listingAddress?.state ||
        "",
    };
  }

  // Hostaway unified webhook format
  if (platform === "hostaway") {
    const booking = extractHostawayBooking(payload);
    return {
      name: booking.name,
      email: booking.email,
      bookingId: booking.reservationId,
      reservationId: booking.reservationId,
      listingId: booking.listingId,
      listingTitle: booking.listingTitle,
      bookingDate: booking.bookingDate,
    };
  }

  // Generic / direct API format

  return {
    name: payload.customer_name || payload.name || "",
    email: payload.customer_email || payload.email || "",
    bookingId: payload.booking_id || "",
    listingId: payload.listing_id || "",
    listingTitle: payload.listing_title || payload.listing_name || "",
    hostId: payload.host_id || "",
    customerId: payload.customer_id || "",
    bookingDate: payload.booking_date || payload.date || "",
    state: payload.state || "",
  };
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
