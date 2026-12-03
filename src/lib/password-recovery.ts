import type { Session } from "@supabase/supabase-js";

const STORAGE_KEY = "rw_password_recovery";
const MAX_AGE_MS = 60 * 60 * 1000;
type RecoveryGrant = { sessionId: string; userId: string; expiresAt: number };
let memoryGrant: RecoveryGrant | null = null;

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