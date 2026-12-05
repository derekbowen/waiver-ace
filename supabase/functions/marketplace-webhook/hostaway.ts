// Hostaway unified webhook helpers.
//
// Hostaway does not sign webhooks and cannot send custom headers. The only
// credential it can send is the optional Login/Password pair, delivered as
// HTTP Basic auth, so the organization's webhook secret is used as the password.
// Hostaway does not publish the exact webhook body, only that it carries the
// Reservation object, so the reservation is read from every wrapper seen in use.

export const HOSTAWAY_LOGIN = "rentalwaivers";

// Only real, bookable stays create a waiver. Inquiries, owner blocks, unpaid,
// declined, expired and cancelled reservations never do.
const SENDABLE_STATUSES = new Set(["new", "modified"]);

export function readBasicAuthPassword(header: string | null): string | null {
  const match = /^basic\s+([A-Za-z0-9+/]+={0,2})$/i.exec((header || "").trim());
  if (!match) return null;
  let decoded: string;
  try {
    decoded = atob(match[1]);
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  if (colon === -1) return null;
  return decoded.slice(colon + 1) || null;
}

export function readHostawayReservation(payload: any): Record<string, any> {
  const candidate = payload?.data ?? payload?.result ?? payload?.reservation ?? payload;
  return candidate && typeof candidate === "object" && !Array.isArray(candidate) ? candidate : {};
}

function formatArrival(value: unknown): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return match ? `${Number(match[2])}/${Number(match[3])}/${match[1]}` : "";
}

export interface HostawayBooking {
  name: string;
  email: string;
  reservationId: string;
  listingId: string;
  listingTitle: string;
  bookingDate: string;
  status: string;
}

export function extractHostawayBooking(payload: any): HostawayBooking {
  const r = readHostawayReservation(payload);
  const name =
    String(r.guestName || "").trim() ||
    [r.guestFirstName, r.guestLastName].filter(Boolean).join(" ").trim();
  return {
    name,
    email: String(r.guestEmail || "").trim().toLowerCase(),
    reservationId: String(r.id ?? r.hostawayReservationId ?? r.reservationId ?? ""),
    listingId: String(r.listingMapId ?? ""),
    listingTitle: String(r.listingName || ""),
    bookingDate: formatArrival(r.arrivalDate),
    status: String(r.status || "").trim().toLowerCase(),
  };
}

export type HostawayDecision = { send: true } | { send: false; reason: string };

export function decideHostawayEvent(payload: any): HostawayDecision {
  const event = String(payload?.event || "").toLowerCase();
  const object = String(payload?.object || "").toLowerCase();
  if ((event && !event.startsWith("reservation")) || (object && object !== "reservation")) {
    return { send: false, reason: "Not a reservation event" };
  }
  const booking = extractHostawayBooking(payload);
  if (!SENDABLE_STATUSES.has(booking.status)) {
    return { send: false, reason: `Reservation status "${booking.status || "unknown"}" is not a confirmed booking` };
  }
  if (!booking.reservationId) {
    return { send: false, reason: "Reservation has no ID" };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(booking.email)) {
    return { send: false, reason: "Reservation has no guest email address" };
  }
  return { send: true };
}
