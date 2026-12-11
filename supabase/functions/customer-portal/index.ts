import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    const user = userData.user;
    if (!user) throw new Error("User not authenticated");

    // The billing account is the one recorded on this organization's own wallet when it paid.
    // An email address is never used to find it: an address alone does not prove who owns a billing account.
    const { data: profile } = await supabaseClient.from("profiles").select("org_id").eq("user_id", user.id).maybeSingle();
    const { data: adminRole } = profile?.org_id
      ? await supabaseClient.from("user_roles").select("id").eq("user_id", user.id).eq("org_id", profile.org_id).eq("role", "admin").limit(1)
      : { data: null };
    if (!profile?.org_id || !adminRole?.length) {
      return new Response(JSON.stringify({ error: "Only an account administrator can open billing." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 403,
      });
    }
    const { data: wallet } = await supabaseClient.from("wallets").select("stripe_customer_id").eq("org_id", profile.org_id).maybeSingle();
    if (!wallet?.stripe_customer_id) {
      return new Response(JSON.stringify({ error: "No billing account yet. It is created with your first purchase." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 404,
      });
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    const origin = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: wallet.stripe_customer_id,
      return_url: `${origin}/settings`,
    });

    return new Response(JSON.stringify({ url: portalSession.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("customer-portal error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
