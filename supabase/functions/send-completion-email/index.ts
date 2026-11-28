import { isTrustedServiceBearer } from '../_shared/service-auth.ts';
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { buildEmail, sendEmail } from "../_shared/email-builder.ts";
import { checkRateLimit, rateLimitResponse } from "../_shared/rate-limiter.ts";
import { confirmReservationAfterSigning } from "../_shared/guesty.ts";

import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { ensureWaiverDocument } from '../_shared/waiver-document.ts';
import { z } from 'npm:zod@3.25.76';

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Rate limit by IP
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!checkRateLimit(ip, { windowMs: 60_000, maxRequests: 30 })) {
      return rateLimitResponse(corsHeaders);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const input=z.object({envelope_id:z.string().uuid(),signing_token:z.string().uuid().optional(),group_token:z.string().min(1).max(200).optional(),group_signer_name:z.string().max(255).optional(),group_signer_email:z.string().email().optional()}).parse(await req.json());
    const { envelope_id, signing_token, group_token, group_signer_name, group_signer_email } = input;

    if (!envelope_id) {
      return new Response(JSON.stringify({ error: "envelope_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Authorize: caller must present either a service-role bearer token, OR a
    // signing_token / group_token that matches the envelope. This prevents
    // anonymous attackers from triggering email + PDF generation on arbitrary
    // envelope UUIDs.
    const authHeader = req.headers.get("Authorization") || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const isServiceRole = await isTrustedServiceBearer(Deno.env.get("SUPABASE_URL") || "",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",bearer);

    const { data: envelope, error: envErr } = await supabase
      .from("envelopes")
      .select("*, template_versions(content, version, template_id)")
      .eq("id", envelope_id)
      .single();

    if (envErr || !envelope) {
      return new Response(JSON.stringify({ error: "Envelope not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!isServiceRole) {
      const tokenMatch =
        (signing_token && envelope.signing_token === signing_token) ||
        (group_token && envelope.is_group_waiver && envelope.group_token === group_token);
      if (!tokenMatch) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Only allow after the envelope has actually been signed (individual)
      // or for group waivers, which accept per-member signatures.
      if (!envelope.is_group_waiver && !["completed", "signed"].includes(envelope.status)) {
        return new Response(JSON.stringify({ error: "Envelope not completed" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }


    const { data: org } = await supabase
      .from("organizations")
      .select("*")
      .eq("id", envelope.org_id)
      .single();

    const { data: template } = await supabase
      .from("templates")
      .select("name")
      .eq("id", (envelope.template_versions as any)?.template_id)
      .single();

    let groupSignature: any = null;
    if (envelope.is_group_waiver) {
      const { data: signatures, error } = await supabase.from('group_signatures')
        .select('id, signer_name, signer_email, signed_at').eq('envelope_id',envelope_id)
        .order('signed_at',{ascending:false}).limit(100);
      if(error)throw error;
      groupSignature=(signatures || []).find(s=>s.signer_name===group_signer_name && s.signer_email===group_signer_email);
      if(!groupSignature)return new Response(JSON.stringify({error:'Recorded group signature required'}),{status:409,headers:{...corsHeaders,'Content-Type':'application/json'}});
    }
    const orgName = org?.name || "Rental Waivers";
    const templateName = template?.name || "Waiver Agreement";
    const signerName = groupSignature?.signer_name || envelope.signer_name || "Guest";
    const signerEmail = groupSignature?.signer_email || envelope.signer_email;
    const isGroup = envelope.is_group_waiver;
    const signedAt=groupSignature?.signed_at || envelope.signed_at;
    if(!signedAt)throw new Error('Signed timestamp required');
    const deliveryKey=`waiver-completed:${envelope.id}:${groupSignature?.id || 'individual'}`;
    const signedDate = new Date(signedAt).toLocaleDateString("en-US", {year:"numeric",month:"long",day:"numeric"});
    const signedDateTime = new Date(signedAt).toLocaleString("en-US",{timeZone:"UTC",timeZoneName:"short"});
    // One canonical generator. Fail closed: never report a completed receipt without its signed PDF.
    const storageKey=await ensureWaiverDocument(supabase,envelope);
    const {data:link,error:linkError}=await supabase.storage.from('waiver-pdfs').createSignedUrl(storageKey,7*24*60*60);
    if(linkError || !link)throw linkError || new Error('Signed PDF link unavailable');
    const pdfDownloadUrl=link.signedUrl;

    // --- Guesty write-back: confirm the reservation now that the waiver is signed ---
    try {
      const reservationId = ((envelope.payload as Record<string, any>) || {}).guesty_reservation_id;
      const isSigned = ["completed", "signed"].includes(envelope.status);
      if (reservationId && isSigned) {
        const { data: integration } = await supabase
          .from("marketplace_integrations")
          .select("platform, client_id, client_secret, api_base_url")
          .eq("org_id", envelope.org_id)
          .eq("platform", "guesty")
          .eq("is_active", true)
          .maybeSingle();

        if (integration) {
          const result = await confirmReservationAfterSigning(integration as any, reservationId, {
            signedAt: envelope.signed_at,
            signerName: signerName,
            pdfUrl: pdfDownloadUrl,
          });
          await supabase.from("envelope_events").insert({
            envelope_id: envelope_id,
            event_type: result.confirmed ? "guesty.reservation_confirmed" : "guesty.confirm_failed",
            metadata: { reservation_id: reservationId, error: result.error || null },
          });
        }
      }
    } catch (guestyErr) {
      console.error("Non-fatal: Guesty sync failed:", guestyErr);
    }

    const emails: Promise<any>[] = [];
    const origin = "https://rentalwaivers.com";

    // --- Host-authored custom completion message ---
    const orgAny = (org || {}) as Record<string, any>;
    const escapeHtml = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const fillTokens = (s: string) =>
      s
        .replace(/\{\{signer_name\}\}/g, signerName)
        .replace(/\{\{org_name\}\}/g, orgName)
        .replace(/\{\{document\}\}/g, templateName)
        .replace(/\{\{date\}\}/g, signedDate)
        .replace(/\{\{booking_id\}\}/g, envelope.booking_id || "");

    const customMessage = (orgAny.completion_email_message || "").trim();
    const customSubject = (orgAny.completion_email_subject || "").trim();
    const customBtnLabel = (orgAny.completion_email_button_label || "").trim();
    const customBtnUrl = (orgAny.completion_email_button_url || "").trim();

    const customSections: any[] = [];
    if (customMessage) {
      customSections.push({
        type: "callout",
        variant: "info",
        content: escapeHtml(fillTokens(customMessage)).replace(/\n/g, "<br>"),
      });
    }
    if (customBtnLabel && /^https?:\/\//i.test(customBtnUrl)) {
      customSections.push({
        type: "button",
        content: escapeHtml(fillTokens(customBtnLabel)),
        href: customBtnUrl,
      });
    }

    // Build PDF link sections
    const pdfSections = pdfDownloadUrl ? [
      {
        type: 'button' as const,
        content: 'Download Signed Waiver (PDF)',
        href: pdfDownloadUrl,
      },
      {
        type: 'small' as const,
        content: 'This download link expires in 7 days. You can also access the signed waiver from your dashboard at any time.',
      },
    ] : [];

    // 1. Confirmation to signer — with PDF download link
    if (signerEmail && signerEmail !== "group@placeholder.local") {
      const signerHtml = buildEmail({
        previewText: `Your waiver has been signed successfully — ${orgName}`,
        orgName,
        greeting: `Hi ${signerName},`,
        sections: [
          {
            type: 'callout',
            variant: 'success',
            content: 'Your waiver has been signed and recorded successfully.',
          },
          ...customSections,
          {
            type: 'text',
            content: 'Here are the details of your signed document:',
          },
          {
            type: 'table',
            rows: [
              { label: 'Document', value: templateName },
              { label: 'Signed by', value: signerName },
              { label: 'Date', value: signedDate },
              { label: 'Waiver ID', value: `<code style="font-family:monospace;font-size:12px;background:#f1f5f9;padding:2px 6px;border-radius:4px;">${envelope_id.slice(0, 8)}…</code>` },
              ...(envelope.booking_id ? [{ label: 'Booking', value: envelope.booking_id }] : []),
            ],
          },
          ...pdfSections,
          {
            type: 'small',
            content: 'Please keep this email and the attached PDF for your records. If you have questions about this waiver, contact the organization directly.',
          },
        ],
        footerText: `This confirmation was sent to ${signerEmail} because a waiver was signed on behalf of ${orgName}.`,
      });

      emails.push(
        sendEmail({
          to: signerEmail,
          subject: customSubject ? fillTokens(customSubject) : `✓ Waiver Signed — Your copy from ${orgName}`,
          html: signerHtml,
          envelopeId: envelope_id, templateName: "waiver-completed", idempotencyKey: deliveryKey+":signer", durable: true,
        })
      );
    }

    // 2. Notification to admin(s)/host — with PDF download link
    const {data:adminRoles,error:rolesError}=await supabase.from('user_roles').select('user_id').eq('org_id',envelope.org_id).eq('role','admin');
    if(rolesError)throw rolesError;
    const adminIds=(adminRoles || []).map(r=>r.user_id);
    const {data:admins,error:adminsError}=adminIds.length ? await supabase.from('profiles').select('email').eq('org_id',envelope.org_id).in('user_id',adminIds) : {data:[],error:null};
    if(adminsError)throw adminsError;
    const adminEmails = [...new Set((admins || []).map(a=>a.email).filter(Boolean))];

    if (adminEmails.length > 0) {
      const adminHtml = buildEmail({
        previewText: `${signerName} just signed a waiver — PDF copy attached`,
        orgName,
        sections: [
          {
            type: 'heading',
            content: 'New Waiver Signed',
          },
          {
            type: 'text',
            content: `<strong>${escapeHtml(signerName)}</strong>${isGroup ? " (group waiver)" : ""} just signed <strong>${templateName}</strong>${envelope.booking_id ? ` for booking <strong>${envelope.booking_id}</strong>` : ""}.`,
          },
          {
            type: 'table',
            rows: [
              { label: 'Document', value: templateName },
              { label: 'Signer', value: signerName },
              ...(signerEmail && signerEmail !== "group@placeholder.local" ? [{ label: 'Email', value: signerEmail }] : []),
              { label: 'Type', value: isGroup ? 'Group Waiver' : 'Individual' },
              { label: 'Signed at', value: signedDateTime },
              ...(envelope.booking_id ? [{ label: 'Booking', value: envelope.booking_id }] : []),
            ],
          },
          ...pdfSections,
          {
            type: 'button',
            content: 'View in Dashboard',
            href: `${origin}/envelopes/${envelope_id}`,
          },
        ],
      });

      emails.push(
        sendEmail({
          to: adminEmails,
          subject: `${isGroup ? 'Group waiver signed' : 'Waiver signed'} by ${signerName} — ${templateName}${envelope.booking_id ? ` (Booking ${envelope.booking_id})` : ""}`,
          html: adminHtml,
          envelopeId: envelope_id, templateName: "waiver-completed", idempotencyKey: deliveryKey+":admin", durable: true,
        })
      );
    }

    const results = await Promise.allSettled(emails);
    const sent = results.filter((r) => r.status === "fulfilled" && r.value?.success === true).length;
    if(sent !== results.length)throw new Error("One or more confirmation deliveries failed; retry with the same signature");

    return new Response(
      JSON.stringify({ success: true, emails_queued: sent, pdf_generated: !!pdfDownloadUrl }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error sending completion email:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: error instanceof z.ZodError ? 400 : 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
