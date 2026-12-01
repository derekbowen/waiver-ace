/**
 * Keeps campaign tags and referral codes from the first marketing click until
 * the account exists. localStorage is used because email confirmation opens a
 * new tab and Google/Apple sign-in leaves the site, which both lose
 * sessionStorage or the original URL.
 */
export const ATTRIBUTION_KEY = "rw_attribution";
export const CAMPAIGN_FIELDS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid", "msclkid",
] as const;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export type Attribution = Partial<Record<(typeof CAMPAIGN_FIELDS)[number], string>> & {
  ref?: string;
  landing_path?: string;
  captured_at?: number;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

export function readAttribution(store: Store = localStorage, now = Date.now()): Attribution {
  return safe(() => {
    const raw = store.getItem(ATTRIBUTION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Attribution;
    if (!parsed || typeof parsed !== "object") return {};
    if (parsed.captured_at != null && now - parsed.captured_at > MAX_AGE_MS) return {};
    return parsed;
  }, {});
}

/**
 * Merge the current URL into stored attribution. A URL carrying campaign tags
 * replaces the earlier campaign as a set (last tagged click wins); a URL
 * without them never erases what is stored.
 */
export function mergeAttribution(current: Attribution, search: string, path: string, now = Date.now()): Attribution {
  const params = new URLSearchParams(search);
  const next: Attribution = { ...current };
  const tagged = CAMPAIGN_FIELDS.filter((f) => params.get(f));
  if (tagged.length) {
    for (const f of CAMPAIGN_FIELDS) delete next[f];
    for (const f of tagged) next[f] = params.get(f)!.slice(0, 255);
    next.captured_at = now;
  }
  const ref = params.get("ref")?.trim();
  if (ref) {
    next.ref = ref.toUpperCase().slice(0, 64);
    next.captured_at = now;
  }
  if (!next.landing_path && (tagged.length || ref)) next.landing_path = path.slice(0, 500);
  return next;
}

/** Call on every navigation. */
export function captureAttribution(search = window.location.search, path = window.location.pathname) {
  safe(() => {
    const before = readAttribution();
    const after = mergeAttribution(before, search, path);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(after));
    }
    // Organization setup reads this key.
    if (after.ref) sessionStorage.setItem("referral_code", after.ref);
  }, undefined);
}

/** Referral code for account setup, surviving a new tab or an OAuth round trip. */
export function getReferralCode(): string | undefined {
  return safe(() => sessionStorage.getItem("referral_code") || readAttribution().ref || undefined, undefined);
}

/** Campaign fields only, for analytics events and account metadata. */
export function campaignFields(a: Attribution = readAttribution()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of CAMPAIGN_FIELDS) if (a[f]) out[f] = a[f]!;
  if (a.ref) out.referral_code = a.ref;
  if (a.landing_path) out.landing_path = a.landing_path;
  return out;
}

/** True when the location should show the registration form. */
export function isSignupLocation(pathname: string, search: string): boolean {
  if (pathname === "/signup") return true;
  return new URLSearchParams(search).get("mode") === "signup";
}
