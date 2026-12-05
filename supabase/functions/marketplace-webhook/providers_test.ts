import { assertEquals, assert } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { PROVIDERS, getProvider } from "./providers.ts";
import { timingSafeEqual, verifySvix, verifyUplisting } from "./signatures.ts";

const decide = (platform: string, payload: any, event?: string) => getProvider(platform)!.decide(payload, { event });
const sent = (d: any) => { assertEquals(d.send, true, JSON.stringify(d)); return d.booking; };

Deno.test("every provider's documented sample maps to a sendable booking", () => {
  for (const [name, p] of Object.entries(PROVIDERS)) {
    const b = sent(p.decide(p.sample.payload, { event: p.sample.event }));
    assert(b.reservationId, `${name} reservation id`);
    if (name !== "guesty") assertEquals(b.email, "sample.guest@example.com", name);
  }
});

Deno.test("Guesty: only confirmed v2 reservation events continue, and guest details are looked up", () => {
  const data = { reservationId: "6a96", unitId: "u1", checkIn: "2026-09-16T15:00:00.000Z", status: "confirmed" };
  const b = sent(decide("guesty", { event: "reservation.created.v2", data }));
  assertEquals([b.reservationId, b.lookupId, b.bookingDate, b.email], ["6a96", "6a96", "9/16/2026", ""]);
  sent(decide("guesty", { event: "reservation.updated.v2", data }));
  for (const status of ["inquiry", "canceled", "reserved", "awaiting_payment", "declined", "expired", "closed", ""]) {
    assertEquals(decide("guesty", { event: "reservation.updated.v2", data: { ...data, status } }).send, false, status);
  }
  assertEquals((decide("guesty", { event: "reservation.new", data }) as any).code, "unsupported");
  assertEquals(decide("guesty", { event: "reservation.created.v2", data: { ...data, reservationId: "" } }).send, false);
});

Deno.test("Uplisting: created and updated confirmed bookings send; cancellations and pending never do", () => {
  const booking = { id: 9001, guest_name: "Ana Ruiz", guest_email: "Ana@Example.com", property_name: "Loft", property_id: 77, check_in: "2026-12-27", status: "confirmed" };
  assertEquals(sent(decide("uplisting", booking, "booking_created")),
    { reservationId: "9001", name: "Ana Ruiz", email: "ana@example.com", listingId: "77", listingTitle: "Loft", bookingDate: "12/27/2026" });
  sent(decide("uplisting", { ...booking, status: "needs_check_in" }, "booking_updated"));
  for (const event of ["booking_cancelled", "booking_removed", "", undefined]) {
    assertEquals(decide("uplisting", booking, event as any).send, false, String(event));
  }
  for (const status of ["pending", "cancelled", "checked_out", ""]) {
    assertEquals(decide("uplisting", { ...booking, status }, "booking_created").send, false, status);
  }
  assertEquals((decide("uplisting", { ...booking, guest_email: null }, "booking_created") as any).code, "missing_email");
});

Deno.test("Smoobu: new and updated reservations send; cancellations, deletions and blocked dates never do", () => {
  const data = { id: 292, arrival: "2019-08-11", apartment: { id: 38, name: "Apartment 1" }, "guest-name": "Steffen Hansen", email: "s@example.com", "is-blocked-booking": false };
  assertEquals(sent(decide("smoobu", { action: "newReservation", user: 7, data })),
    { reservationId: "292", name: "Steffen Hansen", email: "s@example.com", listingId: "38", listingTitle: "Apartment 1", bookingDate: "8/11/2019" });
  sent(decide("smoobu", { action: "updateReservation", data }));
  for (const action of ["cancelReservation", "deleteReservation", "", "priceElementCreated"]) {
    assertEquals(decide("smoobu", { action, data }).send, false, action);
  }
  assertEquals(decide("smoobu", { action: "newReservation", data: { ...data, "is-blocked-booking": true } }).send, false);
  assertEquals((decide("smoobu", { action: "newReservation", data: { ...data, email: "" } }) as any).code, "missing_email");
});

Deno.test("Custom, Zapier and Make: documented JSON maps; cancelled and inquiry statuses are ignored", () => {
  const body = { customer_name: "Jane Smith", customer_email: "JANE@example.com", booking_id: "bk_1", listing_id: "l1", listing_title: "Pool", booking_date: "2026-03-15", state: "Florida" };
  const b = sent(decide("custom", body));
  assertEquals([b.reservationId, b.email, b.name, b.listingTitle, b.state], ["bk_1", "jane@example.com", "Jane Smith", "Pool", "Florida"]);
  assertEquals(sent(decide("other", body)).reservationId, "bk_1");
  for (const status of ["cancelled", "canceled", "inquiry", "declined", "pending", "booking request"]) {
    assertEquals(decide("custom", { ...body, status }).send, false, status);
  }
  sent(decide("custom", { ...body, status: "confirmed" }));
  assertEquals((decide("custom", { ...body, customer_email: "not-an-email" }) as any).code, "missing_email");
  // Without a booking number the same guest, date and listing is still one booking.
  const { booking_id: _drop, ...noId } = body;
  assertEquals(sent(decide("custom", noId)).reservationId, sent(decide("custom", { ...noId, customer_name: "J. Smith" })).reservationId);
});

Deno.test("Sharetribe: a forwarded transaction resource and the flat JSON both map", () => {
  const forwarded = {
    resource: { id: { uuid: "tx-1" }, attributes: { start: "2026-07-04T00:00:00.000Z" },
      relationships: { customer: { data: { id: { uuid: "c1" } } }, listing: { data: { id: { uuid: "l1" } } }, provider: { data: { id: { uuid: "p1" } } } } },
    included: [
      { type: "user", id: { uuid: "c1" }, attributes: { email: "guest@example.com", profile: { firstName: "Sam", lastName: "Lee" } } },
      { type: "listing", id: { uuid: "l1" }, attributes: { title: "Heated Pool", publicData: { state: "CA" } } },
    ],
  };
  const b = sent(decide("sharetribe", forwarded));
  assertEquals([b.reservationId, b.email, b.name, b.listingTitle, b.hostId, b.state], ["tx-1", "guest@example.com", "Sam Lee", "Heated Pool", "p1", "CA"]);
  assertEquals(sent(decide("sharetribe", { customer_email: "a@example.com", booking_id: "tx-2" })).reservationId, "tx-2");
});

Deno.test("platforms without a built connection have no adapter", () => {
  for (const p of ["ownerrez", "lodgify", "hospitable", "escapia", "streamline", "track", "zapier", ""]) assertEquals(getProvider(p), undefined, p);
});

Deno.test("Guesty (Svix) signature: the published Svix example verifies, tampering and stale timestamps do not", async () => {
  // Example from Svix's manual verification guide.
  const base = { secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", id: "msg_p5jXN8AQM9LWM0D4loKWxJek", timestamp: "1614265330",
    signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=", body: '{"test": 2432232314}', nowSeconds: 1614265330 };
  assertEquals(await verifySvix(base), true);
  assertEquals(await verifySvix({ ...base, signature: `v1,AAAA v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=` }), true);
  assertEquals(await verifySvix({ ...base, body: '{"test": 2432232315}' }), false);
  assertEquals(await verifySvix({ ...base, secret: "whsec_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }), false);
  assertEquals(await verifySvix({ ...base, id: "msg_other" }), false);
  assertEquals(await verifySvix({ ...base, nowSeconds: 1614265330 + 301 }), false);
  assertEquals(await verifySvix({ ...base, signature: null }), false);
  assertEquals(await verifySvix({ ...base, signature: "v2,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=" }), false);
  assertEquals(await verifySvix({ ...base, secret: "" }), false);
});

Deno.test("Uplisting signature: hex HMAC-SHA256 of timestamp.body verifies, anything else does not", async () => {
  // Independent reference value computed with OpenSSL: printf '1700000000.{"id":1}' | openssl dgst -sha256 -hmac topsecret
  const base = { secret: "topsecret", timestamp: "1700000000", body: '{"id":1}', signature: "REFERENCE" };
  const reference = "2b65dcefa7f51ac7ee445bc446105a9557bbfad37a1d5ca4c2480b0b939d1691";
  assertEquals(await verifyUplisting({ ...base, signature: reference }), true);
  assertEquals(await verifyUplisting({ ...base, signature: reference.toUpperCase() }), true);
  assertEquals(await verifyUplisting({ ...base, signature: reference, body: '{"id":2}' }), false);
  assertEquals(await verifyUplisting({ ...base, signature: reference, timestamp: "1700000001" }), false);
  assertEquals(await verifyUplisting({ ...base, signature: reference, secret: "other" }), false);
  assertEquals(await verifyUplisting({ ...base, signature: null }), false);
  assertEquals(timingSafeEqual("abc", "abc"), true);
  assertEquals(timingSafeEqual("abc", "abd"), false);
  assertEquals(timingSafeEqual("abc", "abcd"), false);
});
