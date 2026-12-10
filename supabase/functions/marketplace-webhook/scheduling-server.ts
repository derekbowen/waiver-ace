// TidyCal and Calendly, wired to storage: the signed booking notices and the administrator actions.
// index.ts authenticates the request and hands over; the rules live in scheduling.ts.
import { buildEmail } from "../_shared/email-builder.ts";
import { processBooking, type FlowDeps } from "./flow.ts";
import type { Booking } from "./providers.ts";
import {
  cleanRules, handleEvent, readEvent, REMIND_CHOICES, seal, unseal,
  type Rule, type Schedule, type SchedulingConfig, type SchedulingEvent, type SchedulingStore,
} from "./scheduling.ts";
import {
  calendlyActive, calendlyConnect, calendlyDisconnect, calendlyTest, calendlyTypes,
  tidycalActive, tidycalConnect, tidycalDisconnect, tidycalTest, tidycalTypes,
} from "./scheduling-api.ts";

export interface FlowExtra { payload: Record<string, unknown>; group: boolean; when: string }
export interface Host {
  supabase: any;
  json: (body: unknown, status?: number, extra?: Record<string, string>) => Response;
  functionUrl: string;
  loadCredentials: (supabase: any, integrationId: string) => Promise<Record<string, any>>;
  saveCredentials: (supabase: any, integration: any, credentials: Record<string, any>) => Promise<void>;
  noteStatus: (supabase: any, integration: any, patch: Record<string, unknown>) => Promise<void>;
  flowDeps: (supabase: any, integration: any, booking: Booking, extra: FlowExtra) => FlowDeps;
  disconnect: (integration: any) => Promise<Response>;
}

const NAME: Record<string, string> = { tidycal: "TidyCal", calendly: "Calendly" };
const sealKey = () => Deno.env.get("INTEGRATION_ENCRYPTION_KEY") || "";
const OPEN = ["sent", "viewed", "draft"];

/** The signing secret for a connection, or "" when it is not connected. Used before a notice is trusted. */
export async function signingSecret(host: Host, integrationId: string): Promise<string> {
  const config = (await host.loadCredentials(host.supabase, integrationId)) as SchedulingConfig;
  if (!config.sealed) return "";
  try { return (await unseal(config.sealed, sealKey())).signing_secret || ""; } catch { return ""; }
}

function store(host: Host, integration: any, config: SchedulingConfig): SchedulingStore {
  const { supabase } = host;
  const platform = integration.platform as string;
  const token = async () => (await unseal(config.sealed, sealKey())).token || "";
  const readPayload = async (id: string) =>
    ((await supabase.from("envelopes").select("payload").eq("id", id).eq("org_id", integration.org_id).maybeSingle()).data?.payload || {}) as Record<string, unknown>;
  return {
    async find(ref) {
      const { data, error } = await supabase.from("envelopes").select("id, status, payload")
        .eq("org_id", integration.org_id).eq("payload->>integration_platform", platform).eq("payload->>booking_ref", ref)
        .order("created_at", { ascending: false }).limit(1);
      if (error) throw new Error("Bookings could not be read");
      const row = data?.[0];
      if (!row) return null;
      const { count } = await supabase.from("group_signatures").select("id", { count: "exact", head: true }).eq("envelope_id", row.id);
      const { data: delivery, error: deliveryError } = await supabase.from("integration_bookings").select("state")
        .eq("org_id", integration.org_id).eq("platform", platform).eq("envelope_id", row.id).maybeSingle();
      if (deliveryError) throw new Error("The booking delivery status could not be read");
      return { id: row.id, status: row.status, signatures: count || 0, remind_hours: Number(row.payload?.remind_hours) || 0,
        delivered: delivery?.state === "sent" };
    },
    async cancel(waiver) {
      // Only an unsigned waiver is withdrawn; the status filter makes a concurrent signature win.
      const { error } = await supabase.from("envelopes").update({ status: "canceled" })
        .eq("id", waiver.id).eq("org_id", integration.org_id).in("status", OPEN);
      if (error) throw new Error("The waiver could not be withdrawn");
    },
    async move(waiver, schedule: Schedule, signed) {
      const payload = await readPayload(waiver.id);
      const next = { ...payload, booking_ref: schedule.ref, event_start: schedule.start, remind_at: schedule.remind_at,
        ...(signed ? {} : { date: schedule.when || payload.date }) };
      const { error } = await supabase.from("envelopes").update({ payload: next }).eq("id", waiver.id).eq("org_id", integration.org_id);
      if (error) throw new Error("The booking's new time could not be saved");
    },
    async stillActive(ev) {
      if (ev.kind !== "confirmed" && ev.kind !== "rescheduled") return null;
      try {
        return platform === "tidycal" ? await tidycalActive(await token(), ev.ref) : await calendlyActive(await token(), ev.uri || "");
      } catch { return null; }
    },
    async send(ev, rule: Rule, schedule) {
      const booking: Booking = { reservationId: ev.ref, name: ev.name, email: ev.email, listingId: ev.typeId,
        listingTitle: ev.typeName, bookingDate: schedule.when };
      const extra: FlowExtra = { group: rule.mode === "group", when: schedule.when, payload: {
        booking_ref: ev.ref, booking_type_id: ev.typeId, event_start: schedule.start, remind_at: schedule.remind_at,
        remind_hours: rule.remind_hours, signing_mode: rule.mode,
      } };
      return await processBooking(host.flowDeps(supabase, { ...integration, default_template_id: rule.template_id }, booking, extra), booking);
    },
    async log(waiverId, type, metadata) {
      const { error } = await supabase.from("envelope_events").insert({ envelope_id: waiverId, event_type: type,
        metadata: { source: "scheduling_integration", platform, ...metadata } });
      if (error) console.error("Booking event was not recorded:", error.message);
    },
  };
}

/** A notice whose signature has already been verified. */
export async function schedulingNotice(host: Host, integration: any, body: any): Promise<Response> {
  const now = new Date().toISOString();
  const note = (patch: Record<string, unknown>) =>
    host.noteStatus(host.supabase, integration, { last_event_at: now, auth_verified_at: now, ...patch });
  const ev: SchedulingEvent = readEvent(integration.platform, body);
  if (ev.kind === "test") { await note({ setup_checked_at: now }); return host.json({ test: true }); }
  if (!integration.is_active) { await note({}); return host.json({ skipped: true, reason: "This connection is paused" }); }

  const config = (await host.loadCredentials(host.supabase, integration.id)) as SchedulingConfig;
  let result;
  try {
    result = await handleEvent(ev, config, store(host, integration, config), Date.now());
  } catch (e) {
    const message = (e as Error).message || "The booking could not be processed";
    await note({ last_error: message, last_error_at: now });
    // Not a success: the provider retries, and every step above is safe to repeat.
    return host.json({ error: message, retry: true }, 502);
  }
  await note({
    ...(ev.kind !== "ignored" ? { last_booking_at: now } : {}),
    ...(result.outcome === "sent" ? { last_success_at: now, last_error: null, last_error_at: null } : {}),
    ...(result.outcome === "failed" ? { last_error: String(result.body.error || "Failed"), last_error_at: now } : {}),
    ...(result.problem ? { last_error: result.problem, last_error_at: now } : {}),
  });
  return host.json(result.body, result.status, result.status === 503 ? { "Retry-After": "120" } : {});
}

/** The request a guest receives. Group bookings get one link to share with everyone attending. */
export function requestEmail(o: { name: string; url: string; title: string; when: string; orgName: string; group: boolean }) {
  const title = o.title || "your upcoming booking";
  const date = o.when ? ` on <strong>${o.when}</strong>` : "";
  return {
    subject: o.group ? `Waiver for everyone attending ${title}` : `Sign your waiver for ${title}`,
    html: buildEmail({
      previewText: o.group ? `Share this waiver with everyone attending ${title}` : `Sign your waiver for ${title}`,
      orgName: o.orgName, greeting: `Hi ${o.name || "there"},`,
      sections: [
        { type: "text", content: o.group
          ? `Your booking for <strong>${title}</strong>${date} needs a signed waiver from each person attending. Share the link below with your group. Each person signs on their own phone in about a minute.`
          : `Before your booking for <strong>${title}</strong>${date}, we need you to sign a quick liability waiver. It only takes a minute.` },
        { type: "button", content: o.group ? "Open the Group Waiver" : "Sign My Waiver", href: o.url },
        { type: "divider" },
        { type: "small", content: `If the button doesn't work, copy this link: <a href="${o.url}" style="color:#3b82f6;word-break:break-all;">${o.url}</a>` },
      ],
    }),
  };
}

// ── Administrator actions ──
export const SCHEDULING_ACTIONS = ["scheduling_state", "scheduling_save", "scheduling_test", "scheduling_refresh"];
/** While a connection is in testing, only the platform owner may use it. */
export async function previewAllowed(supabase: any, userId: string): Promise<boolean> {
  const { data } = await supabase.from("crm_administrators").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

async function state(host: Host, integration: any, config: SchedulingConfig) {
  const { supabase } = host;
  const platform = integration.platform as string;
  const [{ data: status }, { data: waivers }, { data: problems }] = await Promise.all([
    supabase.from("integration_status").select("*").eq("integration_id", integration.id).maybeSingle(),
    supabase.from("envelopes").select("id, status, signer_name, signer_email, is_group_waiver, signed_at, created_at, payload")
      .eq("org_id", integration.org_id).eq("payload->>integration_platform", platform).order("created_at", { ascending: false }).limit(50),
    supabase.from("integration_bookings").select("reservation_id, state, last_error, updated_at")
      .eq("org_id", integration.org_id).eq("platform", platform).in("state", ["failed", "send_failed"]).order("updated_at", { ascending: false }).limit(20),
  ]);
  const groupIds = (waivers || []).filter((w: any) => w.is_group_waiver).map((w: any) => w.id);
  const counts: Record<string, number> = {};
  if (groupIds.length) {
    const { data: signatures } = await supabase.from("group_signatures").select("envelope_id").in("envelope_id", groupIds);
    for (const s of signatures || []) counts[s.envelope_id] = (counts[s.envelope_id] || 0) + 1;
  }
  return {
    connected: !!config.sealed, account: config.account || null, connected_at: config.connected_at || null,
    types: config.types || [], rules: config.rules || {}, remind_choices: REMIND_CHOICES, is_active: integration.is_active,
    status: status || null,
    bookings: (waivers || []).map((w: any) => ({
      envelope_id: w.id, reference: String(w.payload?.booking_ref || w.payload?.booking_id || ""),
      booking_type: String(w.payload?.listing_title || ""), session: String(w.payload?.date || ""),
      session_start: w.payload?.event_start || null, reminder_due: w.payload?.remind_at || null,
      guest_name: w.signer_name || "", guest_email: w.signer_email, mode: w.is_group_waiver ? "group" : "individual",
      waiver_status: w.status, signed_count: w.is_group_waiver ? counts[w.id] || 0 : (w.signed_at ? 1 : 0),
      signed_at: w.signed_at, sent_at: w.created_at,
    })),
    problems: (problems || []).map((p: any) => ({ reference: p.reservation_id, error: p.last_error || "The waiver could not be sent", at: p.updated_at,
      retry: "The booking system retries automatically; the same waiver is sent, never a second one." })),
  };
}

export async function schedulingAdmin(host: Host, integration: any, body: any, userId: string): Promise<Response> {
  const { supabase, json } = host;
  const platform = integration.platform as string;
  const name = NAME[platform];
  if (!(await previewAllowed(supabase, userId))) {
    return json({ error: `${name} is still in testing and is not available on your account yet.` }, 403);
  }
  let config = (await host.loadCredentials(supabase, integration.id)) as SchedulingConfig;
  const hookUrl = `${host.functionUrl}?connection=${integration.id}`;
  const now = new Date().toISOString();

  if (body.action === "connect") {
    // Preparation only until concurrent cancellation/reminder safeguards and real-account tests are complete.
    if (platform === "tidycal") return json({ error: "TidyCal is still in preparation. Live booking tests and lifecycle safeguards are required before connections can be activated." }, 409);
    if (platform === "calendly") return json({ error: "Calendly customer sign-in is not configured. This integration is not available yet." }, 409);
    const token = String(body.credentials?.token || "").trim();
    if (token.length < 20 || token.length > 4000 || /\s/.test(token)) return json({ error: `Paste your ${name} personal access token` }, 400);
    if (!sealKey()) return json({ error: "Credential encryption is not configured" }, 500);
    try {
      const c = platform === "tidycal" ? await tidycalConnect(token, hookUrl) : await calendlyConnect(token, hookUrl);
      // The token and signing secret are stored encrypted and are never sent back to the browser.
      config = { sealed: await seal({ token, signing_secret: c.signing_secret }, sealKey()), account: c.account, owner: c.owner,
        webhook: c.webhook, types: c.types, rules: cleanRules(config.rules, c.types, await ownTemplates(supabase, integration.org_id)), connected_at: now };
      await host.saveCredentials(supabase, integration, config);
    } catch (e) {
      const message = (e as Error).message;
      await host.noteStatus(supabase, integration, { last_error: message, last_error_at: now });
      return json({ error: message }, 502);
    }
    await host.noteStatus(supabase, integration, { last_error: null, last_error_at: null });
    return json({ connected: true, ...(await state(host, integration, config)) });
  }

  if (body.action === "disconnect") {
    // Best effort: the booking notices are removed at the provider, then the stored keys are deleted either way.
    if (config.sealed && config.webhook?.id) {
      try {
        const { token } = await unseal(config.sealed, sealKey());
        await (platform === "tidycal" ? tidycalDisconnect(token, config.webhook.id) : calendlyDisconnect(token, config.webhook.id));
      } catch (e) { console.error("Provider webhook was not removed:", (e as Error).message); }
    }
    return await host.disconnect(integration);
  }

  if (body.action === "scheduling_state") return json(await state(host, integration, config));
  if (!config.sealed) return json({ error: `Connect ${name} first` }, 409);

  if (body.action === "scheduling_save") {
    const rules = cleanRules(body.rules, config.types || [], await ownTemplates(supabase, integration.org_id));
    config = { ...config, rules };
    await host.saveCredentials(supabase, integration, config);
    return json({ saved: true, ...(await state(host, integration, config)) });
  }

  let token = "";
  try { token = (await unseal(config.sealed, sealKey())).token || ""; } catch (e) { return json({ error: (e as Error).message }, 409); }

  if (body.action === "scheduling_refresh") {
    try {
      const types = platform === "tidycal" ? await tidycalTypes(token) : await calendlyTypes(token, config.owner?.user || "");
      config = { ...config, types, rules: cleanRules(config.rules, types, await ownTemplates(supabase, integration.org_id)) };
      await host.saveCredentials(supabase, integration, config);
    } catch (e) { return json({ error: (e as Error).message }, 502); }
    return json({ refreshed: true, ...(await state(host, integration, config)) });
  }

  // scheduling_test: checks the stored token and the registered booking notices. Sends no waiver and uses no credits.
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  let waitForSigned = false;
  try {
    if (platform === "tidycal") {
      const t = await tidycalTest(token, config.webhook?.id || "");
      checks.push({ name: "Access token", ok: t.token, detail: t.token ? "TidyCal accepted the stored token." : t.detail });
      if (t.token) checks.push({ name: "Signed test notice", ok: t.queued, detail: t.queued
        ? "TidyCal was asked to send a signed test notice. It arrives within a few seconds and shows below as “Signed notice received”." : t.detail });
      waitForSigned = t.queued;
    } else {
      const t = await calendlyTest(token, config.webhook?.id || "");
      checks.push({ name: "Access token", ok: t.token, detail: t.token ? "Calendly accepted the stored token." : t.detail });
      if (t.token) checks.push({ name: "Booking notices", ok: t.active, detail: t.active
        ? "The subscription is active in Calendly. Calendly cannot send a test notice on request; a real booking is the proof." : t.detail });
    }
  } catch (e) { checks.push({ name: "Connection", ok: false, detail: (e as Error).message }); }
  const enabled = Object.values(config.rules || {}).filter((r) => r.enabled).length;
  checks.push({ name: "Booking types", ok: enabled > 0, detail: enabled > 0
    ? `${enabled} booking type${enabled === 1 ? "" : "s"} will send a waiver.` : "No booking type is set to send a waiver yet. Turn one on and save." });
  return json({ passed: checks.every((c) => c.ok), checks, wait_for_signed_notice: waitForSigned, requested_at: now });
}

async function ownTemplates(supabase: any, orgId: string): Promise<Set<string>> {
  const { data } = await supabase.from("templates").select("id").eq("org_id", orgId).eq("is_active", true);
  return new Set((data || []).map((t: any) => t.id as string));
}

