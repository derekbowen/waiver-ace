// TidyCal and Calendly: reading their booking notices and deciding what happens to the waiver.
// Pure rules only. Storage, email and provider calls are injected, so every rule is tested without a database.
// Sources: https://tidycal.com/developer/docs/ and https://developer.calendly.com/docs/webhooks/overview
import type { FlowResult } from "./flow.ts";

export const SCHEDULING = new Set(["tidycal", "calendly"]);
export const SIGNATURE_HEADER: Record<string, string> = { tidycal: "tidycal-signature", calendly: "calendly-webhook-signature" };
export const REMIND_CHOICES = [0, 2, 24, 48, 72];

export interface Rule { enabled: boolean; template_id: string | null; mode: "individual" | "group"; remind_hours: number }
export interface BookingType { id: string; name: string; url?: string; approval?: boolean }
/** Stored per connection in the service-only secrets table. `sealed` holds the encrypted token and signing secret. */
export interface SchedulingConfig {
  sealed?: string;
  account?: { name: string; email: string };
  owner?: { user: string; organization: string };
  webhook?: { id: string };
  types?: BookingType[];
  rules?: Record<string, Rule>;
  connected_at?: string;
}

export type SchedulingEvent =
  | { kind: "test" }
  | { kind: "ignored"; reason: string }
  | {
    kind: "confirmed" | "rescheduled" | "cancelled";
    /** The provider's booking reference: TidyCal booking id, Calendly invitee id. */
    ref: string;
    /** Calendly only: the invitee this booking replaced when it was moved. */
    previousRef?: string;
    /** Calendly only: this cancellation is half of a move, so the waiver carries over. */
    movedOn?: boolean;
    /** TidyCal only: created but not approved yet. */
    awaitingApproval?: boolean;
    /** Calendly only: where the live record can be read. */
    uri?: string;
    typeId: string; typeName: string; name: string; email: string; start: string; timezone: string;
  };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const last = (uri: unknown) => str(uri).split("/").filter(Boolean).pop() || "";
const iso = (v: unknown) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? new Date(t).toISOString() : ""; };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const validEmail = (v: string) => EMAIL.test(v);

const TIDYCAL_BOOKING = new Set(["booking.created", "booking.approved", "booking.cancelled", "booking.rescheduled"]);
export function readTidycal(body: any): SchedulingEvent {
  const type = str(body?.type);
  if (type === "webhook.test") return { kind: "test" };
  if (!TIDYCAL_BOOKING.has(type)) return { kind: "ignored", reason: `TidyCal event "${type || "unknown"}" does not affect a waiver` };
  const d = body?.data || {};
  const ref = str(d.id);
  if (!ref) return { kind: "ignored", reason: "The booking has no ID" };
  const base = {
    ref, typeId: str(d.booking_type_id ?? d.booking_type?.id), typeName: str(d.booking_type?.title),
    name: str(d.contact?.name), email: str(d.contact?.email).toLowerCase(), start: iso(d.starts_at), timezone: str(d.timezone),
  };
  // Deliveries can arrive out of order, so a cancelled booking is cancelled whatever the event says.
  if (type === "booking.cancelled" || d.cancelled_at) return { kind: "cancelled", ...base };
  if (type === "booking.rescheduled") return { kind: "rescheduled", ...base };
  return { kind: "confirmed", ...base, awaitingApproval: type === "booking.created" && !d.approved_at };
}

export function readCalendly(body: any): SchedulingEvent {
  const event = str(body?.event);
  if (event !== "invitee.created" && event !== "invitee.canceled") {
    return { kind: "ignored", reason: `Calendly event "${event || "unknown"}" does not affect a waiver` };
  }
  const p = body?.payload || {};
  const ref = last(p.uri);
  if (!ref) return { kind: "ignored", reason: "The booking has no ID" };
  const se = p.scheduled_event || {};
  const base = {
    ref, uri: str(p.uri), typeId: last(se.event_type), typeName: str(se.name),
    name: str(p.name) || [p.first_name, p.last_name].map(str).filter(Boolean).join(" "),
    email: str(p.email).toLowerCase(), start: iso(se.start_time), timezone: str(p.timezone),
  };
  if (event === "invitee.canceled" || str(p.status) === "canceled") return { kind: "cancelled", ...base, movedOn: p.rescheduled === true };
  return { kind: "confirmed", ...base, previousRef: last(p.old_invitee) || undefined };
}

export const readEvent = (platform: string, body: any): SchedulingEvent =>
  platform === "tidycal" ? readTidycal(body) : readCalendly(body);

/** "Dec 15, 2026, 9:00 AM MST", in the booker's time zone when the provider gave one. */
export function formatWhen(start: string, timezone: string): string {
  if (!start) return "";
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try { return new Intl.DateTimeFormat("en-US", { ...options, timeZone: timezone || "UTC" }).format(new Date(start)); }
  catch { return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(start)); }
}

/** When the pre-session reminder is due, or null when none is wanted or the moment has already passed. */
export function remindAt(start: string, hours: number, nowMs: number): string | null {
  const begins = Date.parse(start);
  if (!hours || !Number.isFinite(begins)) return null;
  const due = begins - hours * 3_600_000;
  return due > nowMs ? new Date(due).toISOString() : null;
}

/** Keeps only rules for booking types that exist, with waivers the organization owns. */
export function cleanRules(input: unknown, types: BookingType[], ownTemplates: Set<string>): Record<string, Rule> {
  const rules: Record<string, Rule> = {};
  const given = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  for (const type of types) {
    const r = given[type.id];
    if (!r || typeof r !== "object") continue;
    const template = str(r.template_id);
    rules[type.id] = {
      enabled: r.enabled === true,
      template_id: template && ownTemplates.has(template) ? template : null,
      mode: r.mode === "group" ? "group" : "individual",
      remind_hours: REMIND_CHOICES.includes(Number(r.remind_hours)) ? Number(r.remind_hours) : 0,
    };
  }
  return rules;
}

// ── Credential sealing: AES-256-GCM with a key derived from a server-only secret ──
const enc = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function aesKey(secret: string) {
  if (!secret || secret.length < 32) throw new Error("Credential encryption is not configured");
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function seal(value: Record<string, string>, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(JSON.stringify(value)));
  return `v1.${b64(iv)}.${b64(new Uint8Array(data))}`;
}
export async function unseal(sealed: string | undefined, secret: string): Promise<Record<string, string>> {
  const [version, iv, data] = String(sealed || "").split(".");
  if (version !== "v1" || !iv || !data) throw new Error("Stored credentials cannot be read. Connect again.");
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(secret), unb64(data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { throw new Error("Stored credentials cannot be read. Connect again."); }
}

// ── What a notice does to the waiver ──
export interface WaiverRef { id: string; status: string; signatures: number; remind_hours: number; delivered?: boolean }
export interface Schedule { ref: string; when: string; start: string; remind_at: string | null }
export interface SchedulingStore {
  /** The waiver currently tied to this booking reference in this organization, if any. */
  find(ref: string): Promise<WaiverRef | null>;
  /** Withdraws an unsigned waiver. Signed records are never touched. */
  cancel(waiver: WaiverRef): Promise<void>;
  /** Points the waiver at the booking's new reference and time. */
  move(waiver: WaiverRef, schedule: Schedule, signed: boolean): Promise<void>;
  /** Asks the provider whether the booking is still on. null when it cannot be read. */
  stillActive(ev: SchedulingEvent): Promise<boolean | null>;
  send(ev: SchedulingEvent & { kind: "confirmed" }, rule: Rule, schedule: Schedule): Promise<FlowResult>;
  log(waiverId: string, type: string, metadata: Record<string, unknown>): Promise<void>;
}
export interface Outcome {
  status: number; body: Record<string, unknown>;
  outcome: "sent" | "duplicate" | "skipped" | "cancelled" | "rescheduled" | "failed" | "busy" | "test";
  /** Shown to the administrator as the connection's last problem. */
  problem?: string;
}

const OPEN = new Set(["sent", "viewed", "draft"]);
const GONE = new Set(["canceled", "expired"]);
const skipped = (reason: string, problem?: string): Outcome => ({ status: 200, outcome: "skipped", body: { skipped: true, reason }, problem });
export const NO_EMAIL = "The booking has no email address for the person who booked, so no waiver could be sent. Send them a signing link from Waivers → New waiver.";

export async function handleEvent(ev: SchedulingEvent, config: SchedulingConfig, store: SchedulingStore, nowMs: number): Promise<Outcome> {
  if (ev.kind === "test") return { status: 200, outcome: "test", body: { test: true } };
  if (ev.kind === "ignored") return skipped(ev.reason);
  const rule = config.rules?.[ev.typeId];
  const scheduleFor = (hours: number, signed = false): Schedule => ({
    ref: ev.ref, when: formatWhen(ev.start, ev.timezone), start: ev.start, remind_at: signed ? null : remindAt(ev.start, hours, nowMs),
  });
  const moveTo = async (waiver: WaiverRef, from: string): Promise<Outcome> => {
    // A signed waiver stays exactly as signed; an unsigned group waiver keeps its wording once someone has signed it.
    const signed = !OPEN.has(waiver.status) || waiver.signatures > 0;
    await store.move(waiver, scheduleFor(waiver.remind_hours, !OPEN.has(waiver.status)), signed);
    await store.log(waiver.id, "booking.rescheduled", { booking_reference: ev.ref, previous_reference: from, new_start: ev.start });
    return { status: 200, outcome: "rescheduled", body: { rescheduled: true, envelope_id: waiver.id, new_waiver: false } };
  };

  if (ev.kind === "cancelled") {
    if (ev.movedOn) return skipped("The booking was moved to a new time, so its waiver carries over");
    const waiver = await store.find(ev.ref);
    if (!waiver || GONE.has(waiver.status)) return skipped("No open waiver exists for this booking");
    if (!OPEN.has(waiver.status) || waiver.signatures > 0) {
      await store.log(waiver.id, "booking.cancelled", { booking_reference: ev.ref, waiver_kept: true });
      return { status: 200, outcome: "cancelled", body: { cancelled: false, envelope_id: waiver.id, reason: "The waiver was already signed and stays on file" } };
    }
    await store.cancel(waiver);
    await store.log(waiver.id, "booking.cancelled", { booking_reference: ev.ref, waiver_kept: false });
    return { status: 200, outcome: "cancelled", body: { cancelled: true, envelope_id: waiver.id } };
  }

  const existing = await store.find(ev.ref);
  if (ev.kind === "rescheduled" && existing && !GONE.has(existing.status)) return await moveTo(existing, ev.ref);
  if (existing && !GONE.has(existing.status) && existing.delivered !== false) {
    return { status: 200, outcome: "duplicate", body: { duplicate: true, envelope_id: existing.id, message: "A waiver was already sent for this booking" } };
  }
  if (ev.kind === "confirmed" && ev.previousRef) {
    const previous = await store.find(ev.previousRef);
    if (previous && !GONE.has(previous.status)) return await moveTo(previous, ev.previousRef);
  }

  if (!rule?.enabled) return skipped(`"${ev.typeName || "This booking type"}" is not set to send a waiver`);
  if (ev.kind === "confirmed" && ev.awaitingApproval && config.types?.find((t) => t.id === ev.typeId)?.approval) {
    return skipped("The booking is waiting for approval. The waiver is sent when it is approved.");
  }
  if (!validEmail(ev.email)) return skipped(NO_EMAIL, NO_EMAIL);
  // A late or repeated notice must not send a waiver for a booking that has since been cancelled.
  const active = await store.stillActive(ev);
  if (active === false) return skipped("The booking is no longer active");
  if (active === null) return { status: 502, outcome: "failed", body: { error: "The booking could not be verified with the scheduling provider", retry: true } };
  return await store.send({ ...ev, kind: "confirmed" }, rule, scheduleFor(rule.remind_hours));
}
