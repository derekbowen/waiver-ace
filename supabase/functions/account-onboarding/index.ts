import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.25.76";
import { businessOnboardingEnrollment, enrollOnboarding, onboardingEligible } from "../_shared/account-onboarding.ts";

const json = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  try {
    const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "");
    if (!token) return json({ error: "Please sign in" }, 401);
    z.object({}).strict().parse(await req.json());
    const url = Deno.env.get("SUPABASE_URL")!;
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: { user }, error } = await caller.auth.getUser(token);
    if (error || !user || user.is_anonymous) return json({ error: "Please sign in" }, 401);
    const profile = await caller.from("profiles").select("org_id").eq("user_id", user.id).maybeSingle();
    if (profile.error) throw new Error("Unable to verify account");
    const identity = { createdAt: user.created_at, verified: Boolean(user.email_confirmed_at), email: user.email,
      orgId: profile.data?.org_id, consent: user.app_metadata?.rw_onboarding };
    // The first setup call may have created the business before enrollment failed.
    // Recover automatically from the verified account, not a browser opt-in flag.
    identity.consent = businessOnboardingEnrollment(identity, new Date().toISOString());
    if (!onboardingEligible(identity)) return json({ outcome: "ineligible" });
    const role = await caller.from("user_roles").select("role").eq("user_id", user.id).eq("org_id", identity.orgId).eq("role", "admin").maybeSingle();
    if (role.error || !role.data) return json({ error: "Organization administrator required" }, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if (!user.app_metadata?.rw_onboarding) {
      const pending = await admin.auth.admin.updateUserById(user.id, { app_metadata: {
        ...user.app_metadata, rw_onboarding: identity.consent,
      } });
      if (pending.error) throw new Error("Unable to record pending onboarding enrollment");
    }
    const suppression = await admin.from("suppressed_emails").select("id").eq("email", user.email!.trim().toLowerCase()).limit(1);
    if (suppression.error) throw new Error("Unable to check email preferences");
    const outcome = await enrollOnboarding(identity, Boolean(suppression.data?.length), async (path, method, body) => {
      const gateway = Deno.env.get("LOVABLE_API_KEY"), key = Deno.env.get("UDC_EMAILIT_API_KEY");
      if (!gateway || !key) throw new Error("Emailit connection is not configured");
      const response = await fetch(`https://connector-gateway.lovable.dev/udc_emailit${path}`, {
        method, headers: { Authorization: `Bearer ${gateway}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
      });
      const raw = await response.text();
      let parsed; try { parsed = JSON.parse(raw); } catch { throw new Error(`Emailit invalid response (${response.status})`); }
      return { status: response.status, body: parsed };
    });
    // Service-owned metadata makes successful, suppressed and review outcomes terminal.
    // Failed calls leave enrollment pending so the next sign-in can retry safely.
    const saved = await admin.auth.admin.updateUserById(user.id, { app_metadata: {
      ...user.app_metadata, rw_onboarding: { ...identity.consent, completed_at: new Date().toISOString(), outcome },
    } });
    if (saved.error) throw new Error("Unable to record onboarding enrollment");
    return json({ outcome });
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: "No recipient or account parameters are accepted" }, 400);
    console.error("Account onboarding failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Onboarding email enrollment is pending; your account is ready." }, 503);
  }
});