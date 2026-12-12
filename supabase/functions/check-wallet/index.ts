import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { unlimitedPlanState } from "../_shared/unlimitedPlan.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }
    const user = userData.user;

    const { data: profile } = await supabaseClient
      .from("profiles")
      .select("org_id")
      .eq("user_id", user.id)
      .single();

    if (!profile?.org_id) {
      return new Response(JSON.stringify({
        credits: 0,
        status: "no_org",
        auto_recharge_enabled: false,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const { data: wallet } = await supabaseClient
      .from("wallets")
      .select("credits, auto_recharge_enabled, auto_recharge_threshold, auto_recharge_package")
      .eq("org_id", profile.org_id)
      .single();

    if (!wallet) {
      return new Response(JSON.stringify({
        credits: 0,
        status: "no_wallet",
        auto_recharge_enabled: false,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // Completion-trigger billing now owns deductions. Refreshing the wallet
    // invokes existing opted-in auto-recharge at its configured threshold.
    if (wallet.auto_recharge_enabled && wallet.credits <= wallet.auto_recharge_threshold) {
      try {
        const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/auto-recharge`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({ org_id: profile.org_id }),
        });
        if (response.ok) {
          const { data: refreshed } = await supabaseClient.from("wallets").select("credits").eq("org_id", profile.org_id).single();
          if (refreshed) wallet.credits = refreshed.credits;
        }
      } catch (error) { console.error("Auto-recharge refresh failed", error); }
    }

    const balance = wallet.credits;
    let status: string;
    if (balance > 10) status = "healthy";
    else if (balance >= 1) status = "low";
    else if (balance > -10) status = "overdraft";
    else status = "paused";

    // Send low-credit alert email when balance drops to threshold levels
    if (status === "low" || status === "overdraft") {
      try {
        const emailUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-credits-email`;
        await fetch(emailUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            type: "credits_low",
            org_id: profile.org_id,
            new_balance: balance,
          }),
        });
      } catch (emailErr) {
        console.error("Non-fatal: Failed to send low-credits email:", emailErr);
      }
    }

    // Notify the customer about any bonus credits granted by our team.
    // Claim rows atomically (set notified_at) so each grant emails only once.
    try {
      const { data: grants } = await supabaseClient
        .from("credit_transactions")
        .update({ notified_at: new Date().toISOString() })
        .eq("org_id", profile.org_id)
        .in("type", ["admin_grant", "bonus"])
        .is("notified_at", null)
        .gt("credits_delta", 0)
        .select("id, credits_delta, notes");
      if (grants && grants.length > 0 && user.email) {
        const total = grants.reduce((s: number, g: any) => s + (g.credits_delta || 0), 0);
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-transactional-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            templateName: "bonus-credits",
            recipientEmail: user.email,
            idempotencyKey: `bonus-${grants.map((g: any) => g.id).sort().join("-")}`,
            templateData: { creditsAdded: total, newBalance: balance, note: grants[0]?.notes || "" },
          }),
        });
      }
    } catch (bonusErr) {
      console.error("Non-fatal: bonus credits email failed:", bonusErr);
    }

    const plan = await unlimitedPlanState(supabaseClient, profile.org_id);

    return new Response(JSON.stringify({
      credits: balance,
      status,
      unlimited_available: plan.available,
      unlimited_until: plan.until,
      auto_recharge_enabled: wallet.auto_recharge_enabled,
      auto_recharge_threshold: wallet.auto_recharge_threshold,
      auto_recharge_package: wallet.auto_recharge_package,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("check-wallet error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
