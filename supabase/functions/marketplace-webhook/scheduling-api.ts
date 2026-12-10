// Calls to TidyCal and Calendly. Made only when an administrator connects, tests or disconnects,
// and once per booking to confirm it is still on. Nothing here changes a booking.
import type { BookingType } from "./scheduling.ts";

const TIDYCAL = "https://tidycal.com/api";
const CALENDLY = "https://api.calendly.com";
export const TIDYCAL_EVENTS = ["booking.created", "booking.approved", "booking.cancelled", "booking.rescheduled"];
export const CALENDLY_EVENTS = ["invitee.created", "invitee.canceled"];
type Fetch = typeof fetch;

export interface Connected {
  account: { name: string; email: string };
  owner?: { user: string; organization: string };
  webhook: { id: string };
  signing_secret: string;
  types: BookingType[];
}

async function call(f: Fetch, url: string, token: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; json: any }> {
  const res = await f(url, { ...init, signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* non-JSON error page */ }
  return { ok: res.ok, status: res.status, json };
}
const last = (uri: unknown) => String(uri || "").split("/").filter(Boolean).pop() || "";
const refused = (name: string, status: number) => status === 401 || status === 403
  ? new Error(`${name} did not accept this token. Create a new personal access token and paste it again.`)
  : new Error(`${name} could not be reached (${status}). Try again in a minute.`);

// ── TidyCal ──
export async function tidycalTypes(token: string, f: Fetch = fetch): Promise<BookingType[]> {
  const types: BookingType[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = await call(f, `${TIDYCAL}/booking-types?page=${page}`, token);
    if (!r.ok) throw refused("TidyCal", r.status);
    const rows: any[] = Array.isArray(r.json?.data) ? r.json.data : [];
    for (const t of rows) {
      if (t?.id === undefined || types.some((x) => x.id === String(t.id))) continue;
      types.push({ id: String(t.id), name: String(t.title || `Booking type ${t.id}`), url: t.url ? String(t.url) : undefined, approval: t.approval_required === true });
    }
    // Booking types come 30 to a page; a short page is the last one.
    if (rows.length < 30) break;
  }
  return types;
}
export async function tidycalConnect(token: string, hookUrl: string, f: Fetch = fetch): Promise<Connected> {
  const me = await call(f, `${TIDYCAL}/me`, token);
  if (!me.ok) throw refused("TidyCal", me.status);
  const create = () => call(f, `${TIDYCAL}/webhooks`, token, { method: "POST",
    body: JSON.stringify({ url: hookUrl, events: TIDYCAL_EVENTS, description: "Rental Waivers: sends waivers for confirmed bookings" }) });
  let hook = await create();
  if (!hook.ok && hook.status !== 401 && hook.status !== 403) {
    // TidyCal allows one webhook per address, so an earlier registration for this connection is replaced.
    const list = await call(f, `${TIDYCAL}/webhooks`, token);
    const old = (Array.isArray(list.json?.data) ? list.json.data : []).find((w: any) => w?.url === hookUrl);
    if (old) { await call(f, `${TIDYCAL}/webhooks/${encodeURIComponent(old.id)}`, token, { method: "DELETE" }); hook = await create(); }
  }
  const data = hook.json?.data || hook.json || {};
  if (!hook.ok || !data.id || !String(data.secret || "").startsWith("whsec_")) {
    if (hook.status === 401 || hook.status === 403) throw new Error("TidyCal accepted the token but would not register booking notices. Your account may already have 10 webhooks; remove one in TidyCal and try again.");
    throw new Error(`TidyCal would not register booking notices (${hook.status}).`);
  }
  return { account: { name: String(me.json?.name || ""), email: String(me.json?.email || "") },
    webhook: { id: String(data.id) }, signing_secret: String(data.secret), types: await tidycalTypes(token, f) };
}
export const tidycalDisconnect = (token: string, id: string, f: Fetch = fetch) =>
  call(f, `${TIDYCAL}/webhooks/${encodeURIComponent(id)}`, token, { method: "DELETE" });
/** Asks TidyCal to deliver a signed test notice to this connection. */
export async function tidycalTest(token: string, id: string, f: Fetch = fetch) {
  const me = await call(f, `${TIDYCAL}/me`, token);
  if (!me.ok) return { token: false, queued: false, detail: refused("TidyCal", me.status).message };
  const t = await call(f, `${TIDYCAL}/webhooks/${encodeURIComponent(id)}/test`, token, { method: "POST" });
  return { token: true, queued: t.ok, detail: t.ok ? "" : t.status === 422 ? "TidyCal has turned this webhook off. Disconnect and connect again."
    : t.status === 404 ? "The webhook no longer exists in TidyCal. Disconnect and connect again." : `TidyCal would not send a test (${t.status}).` };
}
export async function tidycalActive(token: string, bookingId: string, f: Fetch = fetch): Promise<boolean | null> {
  const r = await call(f, `${TIDYCAL}/bookings/${encodeURIComponent(bookingId)}`, token);
  if (r.status === 404) return false;
  if (!r.ok) return null;
  const d = r.json?.data || r.json || {};
  return d.id === undefined ? null : !d.cancelled_at;
}

// ── Calendly ──
export async function calendlyTypes(token: string, user: string, f: Fetch = fetch): Promise<BookingType[]> {
  const types: BookingType[] = [];
  let url: string | null = `${CALENDLY}/event_types?user=${encodeURIComponent(user)}&active=true&count=100`;
  for (let page = 0; url && page < 5; page++) {
    const r = await call(f, url, token);
    if (!r.ok) throw refused("Calendly", r.status);
    for (const t of Array.isArray(r.json?.collection) ? r.json.collection : []) {
      const id = last(t?.uri);
      if (id && !types.some((x) => x.id === id)) types.push({ id, name: String(t.name || "Event type"), url: t.scheduling_url ? String(t.scheduling_url) : undefined });
    }
    const next = String(r.json?.pagination?.next_page || "");
    url = next.startsWith(`${CALENDLY}/`) ? next : null;
  }
  return types;
}
export async function calendlyConnect(token: string, hookUrl: string, f: Fetch = fetch): Promise<Connected> {
  const me = await call(f, `${CALENDLY}/users/me`, token);
  if (!me.ok) throw refused("Calendly", me.status);
  const user = String(me.json?.resource?.uri || ""), organization = String(me.json?.resource?.current_organization || "");
  if (!user || !organization) throw new Error("Calendly did not return your account details.");
  // Calendly signs with a key we choose; it is write-only on their side, so it is generated here and stored sealed.
  const signing_secret = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const create = () => call(f, `${CALENDLY}/webhook_subscriptions`, token, { method: "POST",
    body: JSON.stringify({ url: hookUrl, events: CALENDLY_EVENTS, organization, user, scope: "user", signing_key: signing_secret }) });
  let hook = await create();
  if (hook.status === 409) {
    const list = await call(f, `${CALENDLY}/webhook_subscriptions?organization=${encodeURIComponent(organization)}&user=${encodeURIComponent(user)}&scope=user&count=100`, token);
    const old = (Array.isArray(list.json?.collection) ? list.json.collection : []).find((w: any) => w?.callback_url === hookUrl);
    if (old?.uri && String(old.uri).startsWith(`${CALENDLY}/`)) { await call(f, String(old.uri), token, { method: "DELETE" }); hook = await create(); }
  }
  const uri = String(hook.json?.resource?.uri || "");
  if (!hook.ok || !uri.startsWith(`${CALENDLY}/`)) {
    const why = String(hook.json?.message || "").slice(0, 160);
    throw new Error(`Calendly would not register booking notices (${hook.status})${why ? `: ${why}` : "."}`);
  }
  return { account: { name: String(me.json.resource.name || ""), email: String(me.json.resource.email || "") },
    owner: { user, organization }, webhook: { id: uri }, signing_secret, types: await calendlyTypes(token, user, f) };
}
const calendlyUri = (uri: string) => (uri.startsWith(`${CALENDLY}/`) ? uri : null);
export async function calendlyDisconnect(token: string, id: string, f: Fetch = fetch) {
  const uri = calendlyUri(id);
  return uri ? await call(f, uri, token, { method: "DELETE" }) : { ok: false, status: 400, json: {} };
}
export async function calendlyTest(token: string, id: string, f: Fetch = fetch) {
  const me = await call(f, `${CALENDLY}/users/me`, token);
  if (!me.ok) return { token: false, active: false, detail: refused("Calendly", me.status).message };
  const uri = calendlyUri(id);
  const sub = uri ? await call(f, uri, token) : { ok: false, status: 404, json: {} as any };
  const state = String(sub.json?.resource?.state || "");
  return { token: true, active: sub.ok && state === "active", detail: sub.ok && state === "active" ? ""
    : sub.ok ? "Calendly has switched this subscription off after failed deliveries. Disconnect and connect again."
    : "The subscription no longer exists in Calendly. Disconnect and connect again." };
}
export async function calendlyActive(token: string, inviteeUri: string, f: Fetch = fetch): Promise<boolean | null> {
  const uri = calendlyUri(inviteeUri);
  if (!uri) return null;
  const r = await call(f, uri, token);
  if (r.status === 404) return false;
  if (!r.ok) return null;
  const status = String(r.json?.resource?.status || "");
  return status ? status === "active" : null;
}
