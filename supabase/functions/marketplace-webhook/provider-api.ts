// Outbound calls to a provider, made only when an administrator presses Connect
// or when a Guesty booking needs its guest's name and email. Never changes a booking.
const GUESTY_BASE = "https://open-api.guesty.com/v1";
const GUESTY_TOKEN_URL = "https://open-api.guesty.com/oauth2/token";
const UPLISTING_HOOKS = "https://connect.uplisting.io/hooks";
export const GUESTY_EVENTS = ["reservation.created.v2", "reservation.updated.v2"];
export const UPLISTING_EVENTS = ["booking_created", "booking_updated", "booking_cancelled"];

type Fetch = typeof fetch;
export interface GuestyCredentials {
  client_id: string; client_secret: string; signing_secret?: string;
  access_token?: string; access_token_expires_at?: number;
}

/** Guesty limits how many tokens a key may request per day, so the token is stored and reused. */
export async function guestyToken(c: GuestyCredentials, save: (c: GuestyCredentials) => Promise<void>, f: Fetch = fetch): Promise<string> {
  if (c.access_token && (c.access_token_expires_at || 0) > Date.now() + 5 * 60_000) return c.access_token;
  const res = await f(GUESTY_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "open-api", client_id: c.client_id, client_secret: c.client_secret }),
  });
  if (!res.ok) throw new Error(`Guesty did not accept these API keys (${res.status})`);
  const json = await res.json();
  c.access_token = String(json.access_token || "");
  c.access_token_expires_at = Date.now() + Number(json.expires_in || 86400) * 1000;
  if (!c.access_token) throw new Error("Guesty did not return an access token");
  await save(c);
  return c.access_token;
}

async function guestyCall(token: string, path: string, init: RequestInit, f: Fetch): Promise<any> {
  const res = await f(`${GUESTY_BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Guesty ${init.method || "GET"} ${path.split("?")[0]} failed (${res.status})`);
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

function findString(value: unknown, test: (s: string, key: string) => boolean, key = ""): string | null {
  if (typeof value === "string") return test(value, key) ? value : null;
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const hit = findString(v, test, k);
      if (hit) return hit;
    }
  }
  return null;
}

/** Subscribes the endpoint to reservation events and reads the account's webhook signing secret. */
export async function connectGuesty(c: GuestyCredentials, url: string, save: (c: GuestyCredentials) => Promise<void>, f: Fetch = fetch) {
  const token = await guestyToken(c, save, f);
  const hook = await guestyCall(token, "/webhooks", { method: "POST", body: JSON.stringify({ url, events: GUESTY_EVENTS }) }, f);
  const secret = findString(await guestyCall(token, "/webhooks-v2/secret", {}, f), (s) => s.startsWith("whsec_"));
  if (!secret) throw new Error("Guesty did not return a webhook signing secret");
  return { signing_secret: secret, webhook_id: String(hook?._id || hook?.id || "") };
}

/** Reads guest name, email and listing name for one reservation. Read-only. */
export async function guestyReservation(c: GuestyCredentials, reservationId: string, save: (c: GuestyCredentials) => Promise<void>, f: Fetch = fetch) {
  const token = await guestyToken(c, save, f);
  const fields = encodeURIComponent("guest.fullName guest.firstName guest.lastName guest.email listing.title listing.nickname status");
  const r = await guestyCall(token, `/reservations/${encodeURIComponent(reservationId)}?fields=${fields}`, {}, f);
  const g = r?.guest || {};
  return {
    name: String(g.fullName || [g.firstName, g.lastName].filter(Boolean).join(" ") || "").trim(),
    email: String(g.email || "").trim().toLowerCase(),
    listingTitle: String(r?.listing?.title || r?.listing?.nickname || ""),
  };
}

/** Registers one Uplisting hook per event. Each registration returns the secret used to sign that hook. */
export async function connectUplisting(apiKey: string, urlFor: (event: string) => string, f: Fetch = fetch) {
  const hook_secrets: Record<string, string> = {};
  for (const event of UPLISTING_EVENTS) {
    const res = await f(UPLISTING_HOOKS, {
      method: "POST",
      headers: { Authorization: `Basic ${btoa(apiKey)}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ target_url: urlFor(event), event }),
    });
    if (!res.ok) throw new Error(`Uplisting did not accept this API key (${res.status})`);
    const secret = findString(await res.json().catch(() => ({})), (_s, key) => key === "secret");
    if (!secret) throw new Error("Uplisting did not return a signing secret for the hook");
    hook_secrets[event] = secret;
  }
  return { hook_secrets };
}
