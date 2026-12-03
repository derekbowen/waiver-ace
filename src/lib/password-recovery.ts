import type { Session, SupabaseClient } from "@supabase/supabase-js";

const STORAGE_KEY = "rw_password_recovery";
const MAX_AGE_MS = 60 * 60 * 1000;
type RecoveryGrant = { sessionId: string; userId: string; expiresAt: number };
let memoryGrant: RecoveryGrant | null = null;
let failedCallback = false;

export function hasRecoveryCallbackError(search = window.location.search, hash = window.location.hash): boolean {
  return [search.replace(/^\?/, ""), hash.replace(/^#/, "")].some(value => {
    const params = new URLSearchParams(value);
    return ["error", "error_code", "error_description"].some(key => Boolean(params.get(key)));
  });
}

export function recoveryCallbackFailed(): boolean {
  return failedCallback || hasRecoveryCallbackError();
}

// Subscribe at application startup, before React mounts. Only SDK events grant UI state.
export function observePasswordRecovery(auth: Pick<SupabaseClient["auth"], "onAuthStateChange">) {
  failedCallback = hasRecoveryCallbackError();
  if (failedCallback) clearPasswordRecovery();
  return auth.onAuthStateChange((event, session) => {
    if (recoveryCallbackFailed()) {
      clearPasswordRecovery();
      return;
    }
    if (event === "PASSWORD_RECOVERY" && session) rememberPasswordRecovery(session);
    if (event === "SIGNED_OUT" || event === "USER_UPDATED") clearPasswordRecovery();
  }).data.subscription;
}

// This marker only preserves UI state; getUser and the Auth server still authorize changes.
function sessionId(session: Session): string | null {
  try {
    const payload = session.access_token.split(".")[1];
    if (!payload) return null;
    const value = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof value.session_id === "string" ? value.session_id : null;
  } catch { return null; }
}

export function clearPasswordRecovery() {
  memoryGrant = null;
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage can be unavailable. */ }
}

export function rememberPasswordRecovery(session: Session, now = Date.now()) {
  const id = sessionId(session);
  if (!id) return clearPasswordRecovery();
  memoryGrant = { sessionId: id, userId: session.user.id, expiresAt: now + MAX_AGE_MS };
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(memoryGrant)); } catch { /* Keep memory fallback. */ }
}

export function hasPasswordRecovery(session: Session | null, now = Date.now()): boolean {
  if (!session) return false;
  let grant = memoryGrant;
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (stored) grant = JSON.parse(stored);
  } catch { /* Fall back to the observed event in memory. */ }
  return Boolean(grant && grant.expiresAt > now && grant.expiresAt <= now + MAX_AGE_MS &&
    grant.userId === session.user.id && grant.sessionId === sessionId(session));
}