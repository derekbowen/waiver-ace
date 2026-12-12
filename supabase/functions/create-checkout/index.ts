import { CHECKOUT_PACKAGES, UNLIMITED_YEAR } from "../_shared/billing-config.ts";
import { unlimitedPlanState } from "../_shared/unlimitedPlan.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Credit packages matching src/lib/credit-packages.ts
const PACKAGES = CHECKOUT_PACKAGES;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const token = authHeader.replace("Bearer ", "");
    const { data } = await supabaseClient.auth.getUser(token);
    const user = data.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");

    const { packageId, setupAutoRecharge, plan } = await req.json();
    const isStoragePlan = plan === "storage";
    if (isStoragePlan) {
      return new Response(JSON.stringify({ error: "Waiver storage and PDF access are free. No storage subscription is required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const isUnlimitedYear = plan === UNLIMITED_YEAR.id;
    if (!isUnlimitedYear && !packageId) throw new Error("packageId is required");

    const pkg = isUnlimitedYear
      ? { credits: 0, price: UNLIMITED_YEAR.priceCents, label: UNLIMITED_YEAR.label }
      : PACKAGES[packageId];
    if (!pkg) throw new Error(`Invalid package: ${packageId}`);


    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", { apiVersion: "2025-08-27.basil" });

    // Get org_id for metadata
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const { data: profile } = await adminClient
      .from("profiles")
      .select("org_id")
      .eq("user_id", user.id)
      .single();

    if (!profile?.org_id) throw new Error("No organization found for user");

    // Never take payment for the unlimited year unless the database can honour it.
    if (isUnlimitedYear && !(await unlimitedPlanState(adminClient, profile.org_id)).available) {
      return new Response(JSON.stringify({ error: "The unlimited year is not available yet." }), {
        status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The Stripe customer belongs to the organization's wallet. It is never looked up by the
    // caller's email: an address is not proof of who owns a Stripe customer record.
    const readCustomer = async () => {
      const { data: wallet } = await adminClient
        .from("wallets")
        .select("stripe_customer_id")
        .eq("org_id", profile.org_id)
        .maybeSingle();
      return wallet?.stripe_customer_id as string | null | undefined;
    };
    let customerId = await readCustomer();
    if (!customerId) {
      const created = await stripe.customers.create({ email: user.email, metadata: { org_id: profile.org_id } });
      await adminClient
        .from("wallets")
        .update({ stripe_customer_id: created.id })
        .eq("org_id", profile.org_id)
        .is("stripe_customer_id", null);
      // A parallel request may have saved one first; the saved one wins.
      customerId = (await readCustomer()) || created.id;
    }

    // Hardcoded production origin — never trust the caller-supplied Origin header
    // for post-payment redirect URLs (open-redirect / phishing prevention).
    const origin = Deno.env.get("SITE_URL") || "https://rentalwaivers.com";

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
          customer: customerId,
          line_items: [{
            price_data: {
              currency: "usd",
              product_data: { name: pkg.label },
              unit_amount: pkg.price,
            },
            quantity: 1,
          }],
          mode: "payment",
          metadata: isUnlimitedYear
            ? { plan: UNLIMITED_YEAR.id, org_id: profile.org_id }
            : { package_id: packageId, org_id: profile.org_id, credits: String(pkg.credits) },
          success_url: `${origin}/dashboard?checkout=success`,
          cancel_url: `${origin}/pricing?checkout=canceled`,
        };

    // If setting up auto-recharge, collect payment method for future use
    if (setupAutoRecharge && !isUnlimitedYear) {
      sessionParams.payment_intent_data = {
        setup_future_usage: "off_session",
      };
    }


    const session = await stripe.checkout.sessions.create(sessionParams);

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("create-checkout error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
