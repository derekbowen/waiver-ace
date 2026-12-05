// The single path every booking system goes through after its notice is authenticated.
// Storage and email are injected so the duplicate and retry rules can be tested without a database.
import type { Booking } from "./providers.ts";

export type ClaimAction = "create" | "resend" | "duplicate" | "in_progress";
/** attempt is the ownership number: every write is accepted only from the worker holding the current one. */
export interface Claim { booking_id: string; action: ClaimAction; envelope_id: string | null; attempt: number }
export interface Waiver { id: string; signing_token: string; status: string }

export interface FlowDeps {
  /** Atomic, durable claim of organization + platform + reservation. */
  claim(reservationId: string): Promise<Claim>;
  loadWaiver(envelopeId: string): Promise<Waiver | null>;
  /**
   * Creates the waiver and links it to the booking in one database transaction, only for the
   * current owner. Returns the booking's existing waiver if it has one, or null when this
   * worker has been overtaken.
   */
  createWaiver(claim: Claim, booking: Booking): Promise<Waiver | null>;
  /** Must be idempotent per waiver: a repeat after a successful send delivers nothing. */
  sendRequest(waiver: Waiver, booking: Booking): Promise<{ success: boolean; error?: string }>;
  /** Recorded only for the current owner; an overtaken worker's result is discarded. */
  mark(claim: Claim, state: "sent" | "send_failed" | "failed", error?: string): Promise<void>;
}

export interface FlowResult { status: number; body: Record<string, unknown>; outcome: "sent" | "duplicate" | "busy" | "failed" }

const SIGNED = new Set(["signed", "completed"]);

export async function processBooking(deps: FlowDeps, booking: Booking): Promise<FlowResult> {
  const claim = await deps.claim(booking.reservationId);

  if (claim.action === "duplicate") {
    return { status: 200, outcome: "duplicate", body: { duplicate: true, envelope_id: claim.envelope_id,
      message: "A waiver was already sent for this booking" } };
  }
  if (claim.action === "in_progress") {
    // Another request is handling this booking. Asking for a retry lets it recover if that request dies.
    return { status: 503, outcome: "busy", body: { retry: true, message: "This booking is already being processed" } };
  }

  const busy: FlowResult = { status: 503, outcome: "busy", body: { retry: true, message: "This booking is already being processed" } };
  let waiver: Waiver | null = null;
  try {
    if (claim.action === "resend" && claim.envelope_id) waiver = await deps.loadWaiver(claim.envelope_id);
    if (!waiver) {
      waiver = await deps.createWaiver(claim, booking);
      // Overtaken by a newer worker while we were stalled: stop without creating or sending anything.
      if (!waiver) return busy;
    }
  } catch (e) {
    const error = (e as Error).message || "Waiver could not be created";
    await deps.mark(claim, "failed", error);
    return { status: 500, outcome: "failed", body: { error } };
  }

  // The guest already signed (for example from a manually shared link): nothing left to send.
  if (SIGNED.has(waiver.status)) {
    await deps.mark(claim, "sent");
    return { status: 200, outcome: "duplicate", body: { duplicate: true, envelope_id: waiver.id } };
  }

  let sent: { success: boolean; error?: string };
  try {
    sent = await deps.sendRequest(waiver, booking);
  } catch (e) {
    sent = { success: false, error: (e as Error).message };
  }
  if (!sent.success) {
    const error = sent.error || "Email could not be sent";
    await deps.mark(claim, "send_failed", error);
    // Not reported as success: the provider retries and the same waiver is sent again.
    return { status: 502, outcome: "failed", body: { error, envelope_id: waiver.id, email_sent: false, retry: true } };
  }
  await deps.mark(claim, "sent");
  return { status: claim.action === "create" ? 201 : 200, outcome: "sent",
    body: { success: true, envelope_id: waiver.id, email_sent: true } };
}
