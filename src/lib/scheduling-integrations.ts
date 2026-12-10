// TidyCal and Calendly connections, shown only in Settings → Integrations while they are in testing.
// They join src/lib/integration-catalog.ts (and so the public pages and sitemap) only after a real
// booking has been tested end to end, so marketing cannot promise them early.
export interface SchedulingDef {
  key: "tidycal" | "calendly";
  name: string;
  /** What the provider calls a bookable service. */
  typeWord: string;
  tokenHelp: string;
  tokenUrl: string;
  summary: string;
  setup: string[];
  events: string[];
  notes: string[];
  docsUrl: string;
}

const SHARED_NOTES = [
  "One waiver per booking. Repeated or late notices never send a second one, and credits are used only when a waiver is signed.",
  "Individual: the person who booked gets their own signing link. Group: they get one link to share, and each person attending signs separately (one credit per signer).",
  "If a booking is cancelled, an unsigned waiver is withdrawn. A waiver that is already signed stays on file.",
  "If a booking is moved, the same waiver follows it to the new time. Nobody is asked to sign twice.",
  "Unsigned individual waivers also get your normal daily reminders. The reminder you pick here is one extra message timed before the session.",
  "Nothing is changed in your scheduling account. Your access token is stored encrypted and is never shown again.",
];

export const SCHEDULING_INTEGRATIONS: SchedulingDef[] = [
  {
    key: "tidycal", name: "TidyCal", typeWord: "booking type",
    tokenHelp: "In TidyCal, open Integrations → Advanced → Manage API keys → Personal tokens and create a token.",
    tokenUrl: "https://tidycal.com/integrations/advanced",
    summary: "Send a waiver automatically when a TidyCal booking is confirmed.",
    setup: [
      "In TidyCal, open Integrations → Advanced → Manage API keys → Personal tokens. Create a token and copy it.",
      "Paste the token here and press Connect. RentalWaivers registers the booking notices in your TidyCal account for you; there is no address to copy.",
      "Your TidyCal booking types appear below. Turn on each one that needs a waiver.",
      "For each one, choose the waiver, who signs (individual or group) and whether to send a reminder before the session. Save.",
      "Press Test connection. TidyCal sends a signed test notice, and “Signed notice received” shows the time it arrived.",
      "Make a real test booking with your own email address and check that the waiver arrives and the booking appears under Recent bookings.",
    ],
    events: [
      "booking.created: sends the waiver (bookings that need approval wait for booking.approved)",
      "booking.approved: sends the waiver for a booking that needed approval",
      "booking.rescheduled: moves the waiver to the new time",
      "booking.cancelled: withdraws an unsigned waiver",
    ],
    notes: [...SHARED_NOTES, "TidyCal allows 10 webhooks per account. If Connect is refused, remove an unused one in TidyCal."],
    docsUrl: "https://tidycal.com/developer/docs/",
  },
  {
    key: "calendly", name: "Calendly", typeWord: "event type",
    tokenHelp: "In Calendly, open Integrations & apps → API and webhooks and generate a personal access token.",
    tokenUrl: "https://calendly.com/integrations/api_webhooks",
    summary: "Send a waiver automatically when someone books a Calendly event.",
    setup: [
      "In Calendly, open Integrations & apps → API and webhooks. Generate a personal access token and copy it.",
      "Paste the token here and press Connect. RentalWaivers creates the webhook subscription in your Calendly account for you; there is no address to copy.",
      "Your active Calendly event types appear below. Turn on each one that needs a waiver.",
      "For each one, choose the waiver, who signs (individual or group) and whether to send a reminder before the session. Save.",
      "Press Test connection to confirm Calendly still accepts the token and the subscription is active.",
      "Make a real test booking with your own email address and check that the waiver arrives and the booking appears under Recent bookings.",
    ],
    events: [
      "invitee.created: sends the waiver to the person who booked",
      "invitee.canceled: withdraws an unsigned waiver",
      "A reschedule arrives from Calendly as a cancellation plus a new booking; the same waiver is carried over",
    ],
    notes: [...SHARED_NOTES,
      "Only the event types of the Calendly user who connected are covered.",
      "Calendly switches a subscription off after 24 hours of failed deliveries. If that happens, disconnect and connect again."],
    docsUrl: "https://developer.calendly.com/docs/webhooks/overview",
  },
];

/** A worked example shown in the setup guide. */
export const SCHEDULING_EXAMPLE =
  "Example: a yoga and wellness studio that runs corporate sessions turns on “Corporate yoga session”, picks its wellness waiver, " +
  "chooses Group so the organiser gets one link for every employee attending, and sets a reminder 24 hours before. " +
  "Its one-to-one “Private session” uses Individual, so the client who booked signs their own waiver.";

export interface SchedulingRule { enabled: boolean; template_id: string | null; mode: "individual" | "group"; remind_hours: number }
export const DEFAULT_RULE: SchedulingRule = { enabled: false, template_id: null, mode: "individual", remind_hours: 24 };

export const remindLabel = (hours: number) => (hours ? `${hours} hours before the session` : "No extra reminder");

/** Plain-language waiver status for the booking list. */
export function bookingStatus(b: { waiver_status: string; mode: string; signed_count: number }): { label: string; done: boolean } {
  if (b.waiver_status === "canceled") return { label: "Withdrawn (booking cancelled)", done: false };
  if (b.waiver_status === "expired") return { label: "Expired", done: false };
  if (b.mode === "group") return { label: `${b.signed_count} signed`, done: b.signed_count > 0 };
  if (b.waiver_status === "completed" || b.waiver_status === "signed") return { label: "Signed", done: true };
  return { label: b.waiver_status === "viewed" ? "Opened, not signed" : "Waiting for signature", done: false };
}
