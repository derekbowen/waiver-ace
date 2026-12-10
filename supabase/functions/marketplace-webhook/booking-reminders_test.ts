import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { bookingReminderDue } from "../_shared/booking-reminder-policy.ts";

Deno.test("a booking reminder is due only between its time and the session start, for an unsigned waiver", () => {
  const now = Date.parse("2026-12-14T16:30:00Z");
  const payload = { remind_at: "2026-12-14T16:00:00.000Z", event_start: "2026-12-15T16:00:00.000Z" };
  assertEquals(bookingReminderDue({ status: "sent", payload }, now), true);
  assertEquals(bookingReminderDue({ status: "completed", payload }, now), false);
  assertEquals(bookingReminderDue({ status: "canceled", payload }, now), false);
  assertEquals(bookingReminderDue({ status: "sent", payload }, Date.parse("2026-12-14T15:00:00Z")), false); // too early
  assertEquals(bookingReminderDue({ status: "sent", payload }, Date.parse("2026-12-15T16:00:01Z")), false); // session started
  assertEquals(bookingReminderDue({ status: "sent", payload: { remind_at: null, event_start: payload.event_start } }, now), false);
  assertEquals(bookingReminderDue({ status: "sent", payload: {} }, now), false); // ordinary waivers are untouched
});
