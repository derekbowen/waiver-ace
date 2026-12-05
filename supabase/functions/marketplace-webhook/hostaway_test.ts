import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { decideHostawayEvent, extractHostawayBooking, readBasicAuthPassword } from "./hostaway.ts";

const reservation = {
  id: 40160,
  listingMapId: 40270,
  listingName: "Lake House",
  guestName: "Andrew Peterson",
  guestEmail: "Mail@Test.com",
  arrivalDate: "2026-12-27",
  status: "new",
};

Deno.test("a new Hostaway reservation sends a waiver with the guest's details", () => {
  const payload = { object: "reservation", event: "reservation.created", data: reservation };
  assertEquals(decideHostawayEvent(payload), { send: true });
  assertEquals(extractHostawayBooking(payload), {
    name: "Andrew Peterson",
    email: "mail@test.com",
    reservationId: "40160",
    listingId: "40270",
    listingTitle: "Lake House",
    bookingDate: "12/27/2026",
    status: "new",
  });
});

Deno.test("a reservation sent without a wrapper is still read", () => {
  assertEquals(decideHostawayEvent(reservation), { send: true });
  assertEquals(extractHostawayBooking(reservation).reservationId, "40160");
});

Deno.test("inquiries, cancellations and owner stays never send a waiver", () => {
  for (const status of ["inquiry", "cancelled", "ownerStay", "pending", "awaitingPayment", "declined", "expired", ""]) {
    assertEquals(decideHostawayEvent({ data: { ...reservation, status } }).send, false, status);
  }
});

Deno.test("guest messages and reservations without an email never send a waiver", () => {
  assertEquals(decideHostawayEvent({ event: "message.received", data: reservation }).send, false);
  assertEquals(decideHostawayEvent({ data: { ...reservation, guestEmail: "" } }).send, false);
  assertEquals(decideHostawayEvent({}).send, false);
});

Deno.test("the webhook password is read from Basic auth only", () => {
  assertEquals(readBasicAuthPassword(`Basic ${btoa("rentalwaivers:abc123")}`), "abc123");
  assertEquals(readBasicAuthPassword("Bearer abc123"), null);
  assertEquals(readBasicAuthPassword(`Basic ${btoa("rentalwaivers:")}`), null);
  assertEquals(readBasicAuthPassword(null), null);
});
