import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";
import { campaignFields } from "@/lib/signup-attribution";
import {
  trackSignUp, trackSignIn, trackSignUpStarted, trackTemplateCreated, trackFirstTemplateCreated,
  trackFirstWaiverCompleted, trackCreditPurchase, trackFirstCreditPurchase,
} from "@/lib/gtm-events";

const OAUTH_PENDING_KEY = "rw_oauth_pending";
const NEW_ACCOUNT_WINDOW_MS = 10 * 60 * 1000;
const OAUTH_PENDING_MAX_MS = 30 * 60 * 1000;
/** A "first" older than this was reached before tracking existed; never report it late. */
const MILESTONE_RECENT_MS = 14 * 24 * 60 * 60 * 1000;

export function isNewAccount(createdAt: string | undefined, now = Date.now()): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now - t >= 0 && now - t <= NEW_ACCOUNT_WINDOW_MS;
}

export function isRecentMilestone(reachedAt: string | null | undefined, now = Date.now()): boolean {
  if (!reachedAt) return false;
  const t = Date.parse(reachedAt);
  return Number.isFinite(t) && now - t <= MILESTONE_RECENT_MS;
}

/** Returns true the first time a key is claimed in this browser. */
export function claimOnce(key: string, store: Pick<Storage, "getItem" | "setItem"> = localStorage): boolean {
  try {
    if (store.getItem(key)) return false;
    store.setItem(key, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Signup initiation: the registration form was opened. Once per browser session. */
export function reportSignupStarted() {
  if (claimOnce("rw_signup_started", sessionStorage)) trackSignUpStarted(campaignFields());
}

/** Remember which button started a Google/Apple round trip. */
export function markOAuthPending(method: "google" | "apple") {
  try {
    localStorage.setItem(OAUTH_PENDING_KEY, JSON.stringify({ method, at: Date.now() }));
  } catch { /* storage unavailable */ }
}

/**
 * Runs when a session appears. Reports a finished Google/Apple round trip as a
 * registration (new account) or a sign-in, and stores campaign attribution on
 * the account once.
 */
export async function completeAuthTracking(user: User) {
  try {
    const raw = localStorage.getItem(OAUTH_PENDING_KEY);
    if (raw) {
      localStorage.removeItem(OAUTH_PENDING_KEY);
      const pending = JSON.parse(raw) as { method: string; at: number };
      if (Date.now() - pending.at <= OAUTH_PENDING_MAX_MS) {
        if (isNewAccount(user.created_at)) {
          if (claimOnce(`rw_signup_done_${user.id}`)) trackSignUp(pending.method, campaignFields());
        } else {
          trackSignIn(pending.method);
        }
      }
    }
    const fields = campaignFields();
    if (Object.keys(fields).length && !user.user_metadata?.signup_attribution && isNewAccount(user.created_at)) {
      await supabase.auth.updateUser({ data: { signup_attribution: fields } });
    }
  } catch { /* tracking must never block sign-in */ }
}

export async function reportTemplateCreated(orgId: string, templateId: string) {
  trackTemplateCreated(templateId);
  try {
    const { count } = await supabase.from("templates").select("id", { count: "exact", head: true }).eq("org_id", orgId);
    if (count === 1 && claimOnce(`rw_first_template_${orgId}`)) trackFirstTemplateCreated(templateId);
  } catch { /* non-fatal */ }
}

export async function reportFirstCompletedWaiver(orgId: string) {
  const key = `rw_first_waiver_${orgId}`;
  try {
    if (localStorage.getItem(key)) return;
    const { data } = await supabase.from("envelopes").select("id, signed_at")
      .eq("org_id", orgId).in("status", ["completed", "signed"]).not("signed_at", "is", null)
      .order("signed_at", { ascending: true }).limit(1);
    const first = data?.[0];
    if (!first) return;
    if (claimOnce(key) && isRecentMilestone(first.signed_at)) trackFirstWaiverCompleted(first.id);
  } catch { /* non-fatal */ }
}

/** Call after a confirmed return from checkout. */
export async function reportCreditPurchase() {
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data: profile } = await supabase.from("profiles").select("org_id").eq("user_id", auth.user.id).single();
    const orgId = profile?.org_id;
    if (!orgId) return;
    const { data } = await supabase.from("credit_transactions").select("id, credits_delta, created_at")
      .eq("org_id", orgId).eq("type", "purchase").order("created_at", { ascending: false }).limit(2);
    const latest = data?.[0];
    if (!latest || !claimOnce(`rw_purchase_${latest.id}`)) return;
    trackCreditPurchase(latest.id, latest.credits_delta);
    if (data!.length === 1 && isRecentMilestone(latest.created_at)) trackFirstCreditPurchase(latest.id, latest.credits_delta);
  } catch { /* non-fatal */ }
}
