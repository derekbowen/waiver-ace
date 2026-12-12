import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { z } from "npm:zod@3.25.76";
import { businessOnboardingEnrollment } from "../_shared/account-onboarding.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const anonClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace("Bearer ", "");
    const { data: authData } = await anonClient.auth.getUser(token);
    const user = authData.user;
    if (!user || user.is_anonymous) throw new Error("Not authenticated");

    const { name, retention_years, referral_code, platform } = z.object({
      name: z.string().trim().min(1).max(255), retention_years: z.number().int().min(1).max(99).optional(),
      referral_code: z.string().max(100).optional(), platform: z.string().max(30).optional(),
      // Accepted for older published clients; owner-approved onboarding is automatic.
      onboarding_email_opt_in: z.boolean().optional(),
    }).strict().parse(await req.json());
    if (!name?.trim()) throw new Error("Organization name is required");

    const normalizedPlatform = platform === "ios" ? "ios" : platform === "android" ? "android" : "web";


    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Check user doesn't already have an org
    const { data: profile } = await adminClient
      .from("profiles")
      .select("org_id")
      .eq("user_id", user.id)
      .single();

    // Profile lock, account creation, role, wallet and once-only welcome grant
    // share one database transaction. Retries return the existing account.
    const { data: org, error: orgErr } = await adminClient.rpc("initialize_billing_account", {
      p_user_id: user.id,
      p_name: name.trim(),
      p_retention_years: retention_years ?? 7,
    });
    if (orgErr) throw orgErr;
    if (!org?.id) throw new Error("Organization initialization failed");
    // Owner-approved: E-Signatures is on for every business. Existing rows are
    // left alone so a business deliberately switched off stays off on retry.
    const esign = await adminClient.from("esign_settings")
      .upsert({ org_id: org.id, enabled: true }, { onConflict: "org_id", ignoreDuplicates: true });
    if (esign.error) console.error("E-Signatures switch not set for new account");
    let onboardingOutcome = "ineligible";
    // Re-read service-owned enrollment so retries never reset completed state.
    // Verify the operator's role with their session before writing any preference.
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const role = await caller.from("user_roles").select("role").eq("user_id", user.id).eq("org_id", org.id).eq("role", "admin").maybeSingle();
    if (!role.error && role.data) {
      const fresh = await adminClient.auth.admin.getUserById(user.id);
      const current = fresh.data?.user;
      const enrollment = current && businessOnboardingEnrollment({ createdAt: current.created_at,
        verified: Boolean(current.email_confirmed_at), email: current.email, orgId: org.id,
        consent: current.app_metadata?.rw_onboarding }, new Date().toISOString());
      if (enrollment?.completed_at) onboardingOutcome = enrollment.outcome ?? "already_enrolled";
      else if (current && enrollment) {
        onboardingOutcome = "pending";
        const saved = await adminClient.auth.admin.updateUserById(user.id, { app_metadata: {
          ...current.app_metadata, rw_onboarding: enrollment,
        } });
        if (!saved.error) {
          try {
            const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/account-onboarding`, {
              method: "POST", headers: { "Content-Type": "application/json", Authorization: authHeader,
                apikey: Deno.env.get("SUPABASE_ANON_KEY")! }, body: "{}",
            });
            if (!response.ok) console.error("Account onboarding is pending", response.status);
            else onboardingOutcome = (await response.json()).outcome ?? "pending";
          } catch { console.error("Account onboarding is pending"); }
        } else console.error("Unable to save onboarding enrollment");
      }
    }
    if (profile?.org_id) {
      return new Response(JSON.stringify({ org, onboarding_outcome: onboardingOutcome }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200,
      });
    }

    // Track referral if a referral_code was provided
    if (referral_code?.trim()) {
      try {
        const code = referral_code.trim().toUpperCase();
        // Find the referrer by their referral code
        const { data: referrerProfile } = await adminClient
          .from("profiles")
          .select("org_id, referral_code")
          .eq("referral_code", code)
          .single();

        if (referrerProfile?.org_id && referrerProfile.org_id !== org.id) {
          await adminClient.from("referrals").insert({
            referrer_org_id: referrerProfile.org_id,
            referred_org_id: org.id,
            referred_email: user.email || "",
            referral_code: code,
            status: "pending",
          });
          console.log(`Referral tracked: ${code} -> org ${org.id}`);
        }
      } catch (refErr) {
        console.error("Non-fatal: Failed to track referral:", refErr);
      }
    }

    // Send welcome email
    try {
      const welcomeUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-welcome-email`;
      await fetch(welcomeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
        },
        body: JSON.stringify({
          email: user.email,
          full_name: user.user_metadata?.full_name || "",
          org_name: name.trim(),
        }),
      });
    } catch (welcomeErr) {
      console.error("Failed to send welcome email:", welcomeErr);
    }

    return new Response(JSON.stringify({ org, onboarding_outcome: onboardingOutcome }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
