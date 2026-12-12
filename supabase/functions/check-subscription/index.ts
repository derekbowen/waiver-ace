import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

import { subscriptionHandler } from "./handler.ts";

const STORAGE_PRICE_ID = "price_1ULfUT9rOl37Kk1KVUTFPM9i";

const adminClient = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
serve(subscriptionHandler({
  cors: corsHeaders,
  async user(token) {
    const { data, error } = await adminClient.auth.getUser(token);
    return error ? null : data.user;
  },
  async organization(userId, token) {
    // Use the caller's client for membership and role checks, before privileged billing access.
    const caller = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
    });
    const { data: profile, error } = await caller.from("profiles").select("org_id").eq("user_id", userId).maybeSingle();
    if (error || !profile?.org_id) return null;
    const { data: roles, error: roleError } = await caller.from("user_roles").select("id").eq("user_id", userId).eq("org_id", profile.org_id).eq("role", "admin").limit(1);
    return !roleError && roles?.length ? profile.org_id : null;
  },
  async customer(orgId) {
    const { data, error } = await adminClient.from("wallets").select("stripe_customer_id").eq("org_id", orgId).maybeSingle();
    if (error) throw error;
    return data?.stripe_customer_id ?? null;
  },
  async subscription(customerId) {
    const key = Deno.env.get("STRIPE_SECRET_KEY");
    if (!key) throw new Error("Billing unavailable");
    const stripe = new Stripe(key, { apiVersion: "2025-08-27.basil" });
    const subs = await stripe.subscriptions.list({ customer: customerId, status: "active", price: STORAGE_PRICE_ID, limit: 1 });
    const sub = subs.data[0];
    const periodEnd = (sub as unknown as { current_period_end?: number } | undefined)?.current_period_end;
    return { subscribed: !!sub, subscription_id: sub?.id ?? null, renews_at: periodEnd ? new Date(periodEnd * 1000).toISOString() : null };
  },
  async save(orgId, state) {
    const { error } = await adminClient.from("wallets").update({ storage_subscription_active: state.subscribed,
      stripe_subscription_id: state.subscription_id, storage_plan_renews_at: state.renews_at }).eq("org_id", orgId);
    if (error) throw error;
  },
}));
