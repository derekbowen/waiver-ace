// One adapter per booking system. Each reads only fields the provider documents
// (sources: docs/integrations/evidence.md). Nothing here sends email or changes a booking.
import { decideHostawayEvent, extractHostawayBooking } from "./hostaway.ts";

export type AuthMode = "basic" | "header" | "svix" | "uplisting_hmac" | "url_key";

export interface Booking {
  reservationId: string;
  name: string;
  email: string;
  listingId?: string;
  listingTitle?: string;
  bookingDate?: string;
  hostId?: string;
  customerId?: string;
  state?: string;
  /** Set when guest details must be fetched from the provider before sending. */
  lookupId?: string;
}
export type SkipCode = "ignored" | "missing_email" | "unsupported";
export type Decision = { send: true; booking: Booking } | { send: false; code: SkipCode; reason: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (v: unknown) => EMAIL.test(String(v || "").trim());
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const skip = (reason: string, code: SkipCode = "ignored"): Decision => ({ send: false, code, reason });
const NO_EMAIL =
  "The booking has no guest email address. Send this guest a signing link from Waivers → New waiver.";

function usDate(value: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(value));
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : "";
}

function hostaway(payload: any): Decision {
  const d = decideHostawayEvent(payload);
  if (d.send === false) return skip(d.reason === "Reservation has no guest email address" ? NO_EMAIL : d.reason,
    d.reason === "Reservation has no guest email address" ? "missing_email" : "ignored");
  const b = extractHostawayBooking(payload);
  return { send: true, booking: { reservationId: b.reservationId, name: b.name, email: b.email,
    listingId: b.listingId, listingTitle: b.listingTitle, bookingDate: b.bookingDate } };
}

// Guesty v2 reservation events carry IDs and status only; guest name and email are fetched afterwards.
const GUESTY_EVENTS = new Set(["reservation.created.v2", "reservation.updated.v2"]);
function guesty(payload: any): Decision {
  const event = str(payload?.event);
  if (!GUESTY_EVENTS.has(event)) return skip(`Guesty event "${event || "unknown"}" is not a reservation event`, "unsupported");
  const d = payload?.data || {};
  const status = str(d.status).toLowerCase();
  if (status !== "confirmed") return skip(`Reservation status "${status || "unknown"}" is not a confirmed booking`);
  const id = str(d.reservationId);
  if (!id) return skip("Reservation has no ID");
  return { send: true, booking: { reservationId: id, lookupId: id, name: "", email: "",
    listingId: str(d.unitId || d.unitTypeId), bookingDate: usDate(d.checkIn) } };
}

// Uplisting posts the booking flat, without an event name, so the event is carried in the hook URL.
const UPLISTING_CONFIRMED = new Set(["confirmed", "needs_check_in", "checked_in"]);
function uplisting(payload: any, ctx: { event?: string }): Decision {
  const event = str(ctx.event);
  if (event !== "booking_created" && event !== "booking_updated") {
    return skip(`Uplisting event "${event || "unknown"}" does not send a waiver`);
  }
  const status = str(payload?.status).toLowerCase();
  if (!UPLISTING_CONFIRMED.has(status)) return skip(`Booking status "${status || "unknown"}" is not a confirmed booking`);
  const id = str(payload?.id);
  if (!id) return skip("Booking has no ID");
  if (!isEmail(payload?.guest_email)) return skip(NO_EMAIL, "missing_email");
  return { send: true, booking: { reservationId: id, name: str(payload.guest_name),
    email: str(payload.guest_email).toLowerCase(), listingId: str(payload.property_id),
    listingTitle: str(payload.property_name), bookingDate: usDate(payload.check_in) } };
}

function smoobu(payload: any): Decision {
  const action = str(payload?.action);
  if (action !== "newReservation" && action !== "updateReservation") {
    return skip(`Smoobu action "${action || "unknown"}" does not send a waiver`);
  }
  const d = payload?.data || {};
  if (d["is-blocked-booking"] === true) return skip("Blocked dates are not guest bookings");
  const id = str(d.id);
  if (!id) return skip("Booking has no ID");
  if (!isEmail(d.email)) return skip(NO_EMAIL, "missing_email");
  return { send: true, booking: { reservationId: id,
    name: str(d["guest-name"]) || [d.firstname, d.lastname].filter(Boolean).join(" ").trim(),
    email: str(d.email).toLowerCase(), listingId: str(d.apartment?.id), listingTitle: str(d.apartment?.name),
    bookingDate: usDate(d.arrival) } };
}

// Your own server, Zapier, Make or a Sharetribe script posts this documented JSON shape.
const NOT_BOOKED = /cancel|declin|inquir|enquir|pending|expired|request/;
function custom(payload: any): Decision {
  const status = str(payload?.status || payload?.booking_status).toLowerCase();
  if (status && NOT_BOOKED.test(status)) return skip(`Booking status "${status}" is not a confirmed booking`);
  const email = str(payload?.customer_email || payload?.email).toLowerCase();
  if (!isEmail(email)) return skip(NO_EMAIL, "missing_email");
  const date = str(payload?.booking_date || payload?.date);
  const listingId = str(payload?.listing_id);
  // Without a booking number, the same guest + date + listing counts as one booking.
  const reservationId = str(payload?.booking_id) || `${email}|${date}|${listingId}`;
  return { send: true, booking: { reservationId, name: str(payload?.customer_name || payload?.name), email,
    listingId, listingTitle: str(payload?.listing_title || payload?.listing_name), bookingDate: date,
    hostId: str(payload?.host_id), customerId: str(payload?.customer_id), state: str(payload?.state) } };
}

// A Sharetribe script may forward the Integration API transaction resource unchanged.
function sharetribe(payload: any): Decision {
  if (!payload?.resource) return custom(payload);
  const tx = payload.resource;
  const included: any[] = payload.included || [];
  const customerRef = tx.relationships?.customer?.data || {};
  const listingRef = tx.relationships?.listing?.data || {};
  const same = (a: any, b: any) => str(a?.uuid || a) === str(b?.uuid || b);
  const customer = included.find((i) => i.type === "user" && same(i.id, customerRef.id));
  const listing = included.find((i) => i.type === "listing" && same(i.id, listingRef.id));
  const profile = customer?.attributes?.profile || {};
  return custom({
    customer_name: profile.displayName || [profile.firstName, profile.lastName].filter(Boolean).join(" "),
    customer_email: customer?.attributes?.email,
    booking_id: tx.id?.uuid || tx.id,
    listing_id: listingRef.id?.uuid || listingRef.id,
    listing_title: listing?.attributes?.title,
    host_id: tx.relationships?.provider?.data?.id?.uuid,
    customer_id: customerRef.id?.uuid || customerRef.id,
    booking_date: tx.attributes?.start ? new Date(tx.attributes.start).toLocaleDateString("en-US") : "",
    state: listing?.attributes?.publicData?.state,
    status: payload.status,
  });
}

export interface Provider {
  auth: AuthMode;
  decide: (payload: any, ctx: { event?: string }) => Decision;
  /** A sample in the provider's documented shape, used by the setup check. Never sent anywhere. */
  sample: { payload: any; event?: string };
}

export const PROVIDERS: Record<string, Provider> = {
  hostaway: { auth: "basic", decide: hostaway, sample: { payload: { object: "reservation", event: "reservation.created",
    data: { id: 40160, listingMapId: 40270, listingName: "Sample Listing", guestName: "Sample Guest",
      guestEmail: "sample.guest@example.com", arrivalDate: "2030-01-15", status: "new" } } } },
  guesty: { auth: "svix", decide: guesty, sample: { payload: { event: "reservation.created.v2",
    data: { reservationId: "6a96ae8ea07eac3dcadf0aab", confirmationCode: "GY-pCCSraYC", guestId: "68b455b9e7d0e5d47378ac4b",
      unitId: "66054019764cbb000f37c450", checkIn: "2030-01-15T15:00:00.000Z", status: "confirmed" },
    meta: { eventId: "b708e831-d9fc-44d5-b94a-3ff72a0ef815" } } } },
  uplisting: { auth: "uplisting_hmac", decide: uplisting, sample: { event: "booking_created", payload: {
    id: 9001, guest_name: "Sample Guest", guest_email: "sample.guest@example.com", property_name: "Sample Listing",
    property_id: 77, check_in: "2030-01-15", status: "confirmed" } } },
  smoobu: { auth: "url_key", decide: smoobu, sample: { payload: { action: "newReservation", user: 7, data: {
    id: 292, arrival: "2030-01-15", apartment: { id: 38, name: "Sample Listing" }, "guest-name": "Sample Guest",
    firstname: "Sample", lastname: "Guest", email: "sample.guest@example.com", "is-blocked-booking": false } } } },
  sharetribe: { auth: "header", decide: sharetribe, sample: { payload: { customer_name: "Sample Guest",
    customer_email: "sample.guest@example.com", booking_id: "tx-1001", listing_title: "Sample Listing", booking_date: "2030-01-15" } } },
  custom: { auth: "header", decide: custom, sample: { payload: { customer_name: "Sample Guest",
    customer_email: "sample.guest@example.com", booking_id: "bk-1001", listing_title: "Sample Listing", booking_date: "2030-01-15" } } },
};
// Connections saved before the catalog existed used "other" for a custom connection.
PROVIDERS.other = PROVIDERS.custom;

export const getProvider = (platform: string): Provider | undefined => PROVIDERS[platform];
