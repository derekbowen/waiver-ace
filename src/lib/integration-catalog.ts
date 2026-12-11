// Single source of truth for booking-system connections.
// The settings screen, the public /integrations pages, their first-load HTML and the sitemap
// all read this file, so a page cannot promise something the product does not do.
// Sources for every provider fact: docs/integrations/evidence.md
import { CREDIT_PACKAGES, SIGNUP_CREDITS, STANDARD_WAIVER_CREDITS } from "../../supabase/functions/_shared/billing-config";

export type IntegrationStatus = "direct" | "middleware" | "unavailable";
/** How the settings screen sets a connection up. */
export type SetupKind = "basic_auth" | "secret_header" | "url_key" | "guesty_keys" | "uplisting_key";

export interface IntegrationEntry {
  slug: string;
  name: string;
  /** Value stored for the connection; null when there is nothing to save for this platform. */
  platformKey: string | null;
  setup: SetupKind | null;
  status: IntegrationStatus;
  category: string;
  audience: string;
  /** Short label shown on cards. */
  method: string;
  /** Sentence fragments used inside longer copy. */
  methodPhrase: string;
  triggerPhrase: string;
  summary: string;
  authentication: string;
  requirements: string[];
  setupSteps: string[];
  fields: string[];
  triggers: string[];
  ignored: string[];
  limitations: string[];
  troubleshooting: { problem: string; fix: string }[];
  faqs: { question: string; answer: string }[];
  /** Why a direct connection does not exist, for middleware and unavailable platforms. */
  blocker?: string;
  docs: { label: string; url: string }[];
  /** Whether the older platform × industry and platform × state pages exist for this slug. */
  matrix: boolean;
}

const entry = CREDIT_PACKAGES.reduce((a, b) => (b.priceCents < a.priceCents ? b : a));
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;
/** Pricing sentence built from the billing configuration. Never hardcode prices in integration copy. */
export const INTEGRATION_PRICING_LINE =
  `Connections cost nothing extra. New accounts start with ${SIGNUP_CREDITS} free waiver credits, a completed waiver uses ` +
  `${STANDARD_WAIVER_CREDITS} credit, and credit packs start at ${dollars(entry.priceCents)} for ${entry.credits} credits. There is no monthly fee.`;
export const INTEGRATION_PRICING_SHORT =
  `${SIGNUP_CREDITS} free waiver credits to start, then credit packs from ${dollars(entry.priceCents)}. No monthly fee.`;

export const STATUS_LABEL: Record<IntegrationStatus, string> = {
  direct: "Direct connection",
  middleware: "Connects through Zapier, Make or your own code",
  unavailable: "Not available yet",
};

const NOT_LIVE_TESTED = (name: string) =>
  `This connection is tested against ${name}'s published format. It has not yet been confirmed with a live ${name} account, so check that your first real booking produces a waiver.`;
const NO_EMAIL =
  "A waiver request is sent by email, so a booking that arrives without a guest email address cannot be sent automatically. The connection shows the reason, and you can send that guest a signing link from your dashboard or use a QR code at check-in. Bookings from channels that hide the guest's address, such as Airbnb, are often affected.";
const ONE_PER_BOOKING =
  "One waiver request per booking. A later change to the same booking does not send a second request, and a cancellation does not withdraw a waiver that was already sent.";
const NO_WRITEBACK =
  "Nothing is written back to the booking system: no tags, notes, status changes or door-code changes. Signed status is shown in your RentalWaivers dashboard.";
const MANUAL_OPTIONS =
  "Create a reusable signing link or a printable QR code for each waiver and add the link to the confirmation message your booking system already sends. Guests sign on their phone; you see who has signed in your dashboard.";
const CUSTOM_FIELDS = ["Guest name", "Guest email", "Booking number", "Listing or unit name", "Listing ID", "Booking or arrival date", "State"];
const WEBHOOKS_BY_ZAPIER = { label: "Webhooks by Zapier", url: "https://help.zapier.com/hc/en-us/articles/8496326446989-Send-webhooks-in-Zap-workflows" };
const MAKE_HTTP = { label: "Make HTTP app", url: "https://apps.make.com/http" };

function viaZapier(o: {
  slug: string; name: string; category: string; audience: string; zapTrigger: string; zapUrl: string;
  blocker: string; extraLimit?: string; docs: { label: string; url: string }[];
}): IntegrationEntry {
  return {
    slug: o.slug, name: o.name, platformKey: "custom", setup: "secret_header", status: "middleware", matrix: true,
    category: o.category, audience: o.audience,
    method: "Through Zapier",
    methodPhrase: `a Zapier workflow you build, which passes each ${o.name} booking to RentalWaivers`,
    triggerPhrase: `your Zap passes on a new ${o.name} booking that includes the guest's email`,
    summary: `There is no direct ${o.name} connection. ${o.name} bookings reach RentalWaivers through a Zapier workflow that you build: ${o.name}'s "${o.zapTrigger}" trigger, followed by a Webhooks by Zapier step that posts the booking to your RentalWaivers Custom connection.`,
    authentication: "Your Zap sends your connection's secret in an x-webhook-secret header. Requests without the correct secret are rejected.",
    blocker: o.blocker,
    requirements: [
      `A ${o.name} account that can use ${o.name}'s Zapier app`,
      "A Zapier plan that includes Webhooks by Zapier (Zapier's documentation is inconsistent on whether the free plan includes it, so plan for a paid one)",
      "A RentalWaivers administrator account with the Custom connection turned on",
    ],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations, choose Custom, pick the waiver to send and save. Copy the webhook URL and secret.",
      `In Zapier, create a Zap that starts with ${o.name}'s "${o.zapTrigger}" trigger.`,
      "Add a Webhooks by Zapier action, choose POST with a JSON payload, and paste the webhook URL.",
      "Add a header named x-webhook-secret with your secret.",
      `Map ${o.name}'s fields to customer_name, customer_email, booking_id, listing_title and booking_date.`,
      "Add a Zapier filter so only confirmed bookings continue, then turn the Zap on.",
    ],
    fields: CUSTOM_FIELDS,
    triggers: ["Whatever your Zap passes on. Add a filter for confirmed bookings."],
    ignored: ["Requests whose status field contains cancelled, declined, inquiry, pending, expired or request", "Requests without a valid guest email"],
    limitations: [
      `RentalWaivers has not built or tested a direct ${o.name} connection, and does not publish its own Zapier or Make app. The Zap is yours to build and maintain.`,
      ...(o.extraLimit ? [o.extraLimit] : []),
      NO_EMAIL, ONE_PER_BOOKING, NO_WRITEBACK,
    ],
    troubleshooting: [
      { problem: "The Zap step fails with 401", fix: "The x-webhook-secret header is missing or does not match the secret shown for your Custom connection." },
      { problem: "The Zap runs but no waiver is sent", fix: "Open the Custom connection in Settings → Integrations and read the last error. A missing guest email is the usual cause." },
      { problem: "Guests get a waiver for bookings that were never confirmed", fix: "Add a Zapier filter on the booking status before the webhook step." },
    ],
    faqs: [
      { question: `Is there a native ${o.name} integration?`, answer: `No. ${o.blocker} Until that changes, ${o.name} bookings reach RentalWaivers through Zapier or Make, or you can add a signing link to your ${o.name} messages.` },
      { question: "Do I have to use Zapier?", answer: `No. Any tool that can send an HTTPS POST with a custom header works, including Make and your own code. Or skip automation: ${MANUAL_OPTIONS}` },
      { question: "What does it cost?", answer: `${INTEGRATION_PRICING_LINE} Zapier and ${o.name} charge separately for their own plans.` },
    ],
    docs: [...o.docs, { label: `${o.name} on Zapier`, url: o.zapUrl }, WEBHOOKS_BY_ZAPIER],
  };
}

function unavailable(o: {
  slug: string; name: string; category: string; audience: string; blocker: string; needs: string; docs: { label: string; url: string }[];
}): IntegrationEntry {
  return {
    slug: o.slug, name: o.name, platformKey: null, setup: null, status: "unavailable", matrix: true,
    category: o.category, audience: o.audience,
    method: "Not available yet",
    methodPhrase: `no automatic connection today; ${o.name} operators use a signing link or QR code`,
    triggerPhrase: `you share your signing link with a ${o.name} guest`,
    summary: `RentalWaivers does not have a ${o.name} connection today. ${o.blocker} You can still collect waivers from ${o.name} guests with a signing link or QR code.`,
    authentication: "Not applicable: there is no connection to authenticate.",
    blocker: o.blocker,
    requirements: [o.needs],
    setupSteps: [
      "In RentalWaivers, create or pick the waiver you want guests to sign.",
      "Create a reusable signing link or a printable QR code for it.",
      `Add the link to the confirmation or pre-arrival message ${o.name} already sends, or post the QR code at check-in.`,
      "Watch your dashboard for who has signed before arrival.",
    ],
    fields: ["None automatically. Guests type their own name and email when they sign."],
    triggers: ["None. Nothing is sent automatically from a booking."],
    ignored: [],
    limitations: [
      `No booking data is read from ${o.name}, so waivers are not matched to reservations automatically.`,
      "Guests enter their own details, so check names against your arrivals list.",
      "No custom middleware for this platform has been built or tested by RentalWaivers.",
    ],
    troubleshooting: [
      { problem: "Guests are not signing before arrival", fix: `Put the signing link in the first message ${o.name} sends after booking, and again in the pre-arrival reminder.` },
      { problem: "I need waivers matched to reservation numbers", fix: "That needs a real connection. Text us with your platform and booking volume so we can prioritise it." },
    ],
    faqs: [
      { question: `Does RentalWaivers integrate with ${o.name}?`, answer: `Not today. ${o.blocker}` },
      { question: `How do ${o.name} operators collect waivers now?`, answer: MANUAL_OPTIONS },
      { question: "What would make a connection possible?", answer: o.needs },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: o.docs,
  };
}

export const INTEGRATIONS: IntegrationEntry[] = [
  {
    slug: "hostaway", name: "Hostaway", platformKey: "hostaway", setup: "basic_auth", status: "direct", matrix: true,
    category: "Short-term rental management and channel manager",
    audience: "short-term rental managers who run their reservations in Hostaway",
    method: "Hostaway unified webhook",
    methodPhrase: "a Hostaway unified webhook secured with a login and password",
    triggerPhrase: "Hostaway reports a new or modified reservation that includes the guest's email",
    summary: "Hostaway sends each reservation to RentalWaivers through a unified webhook. Confirmed reservations with a guest email get a waiver request by email, with the guest's name, listing and arrival date filled in.",
    authentication: "HTTP Basic authentication. Hostaway does not sign its webhooks, so RentalWaivers gives you a login and a password to enter in Hostaway and rejects any request without them.",
    requirements: ["A Hostaway account with access to Settings → Integrations → Unified webhooks", "A RentalWaivers administrator account", "Guest email addresses present on the reservation in Hostaway"],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations and choose Hostaway.",
      "Pick the waiver to send and save. A webhook URL, login and password appear.",
      "In Hostaway, open Settings → Integrations → Unified webhooks and add a webhook.",
      "Paste the URL, login and password, and enable the webhook.",
      "Run the setup check in RentalWaivers, then make sure your next real booking produces a waiver.",
    ],
    fields: ["Guest name", "Guest email", "Hostaway reservation ID", "Listing ID", "Listing name, when Hostaway includes it", "Arrival date"],
    triggers: ["Reservation created or updated with status new or modified"],
    ignored: ["Inquiries", "Cancelled, declined and expired reservations", "Owner stays", "Pending, unconfirmed and awaiting-payment reservations", "Guest message events"],
    limitations: [
      NO_EMAIL, ONE_PER_BOOKING, NO_WRITEBACK,
      "Hostaway does not publish the exact webhook body, only the reservation fields, so the adapter reads the reservation from the wrappers seen in use.",
      NOT_LIVE_TESTED("Hostaway"),
    ],
    troubleshooting: [
      { problem: "Hostaway shows the webhook failing with 401", fix: "The login or password in Hostaway does not match. Copy both again from Settings → Integrations." },
      { problem: "A booking arrived but no waiver was sent", fix: "Open the Hostaway connection and read the last error. The reservation was probably not confirmed yet, or had no guest email." },
      { problem: "Hostaway disabled the webhook", fix: "Hostaway turns a webhook off after five days of failures. Fix the cause shown in RentalWaivers, then enable it again in Hostaway." },
    ],
    faqs: [
      { question: "Do I need a Hostaway API key?", answer: "No. The connection uses Hostaway's unified webhook with a login and password that RentalWaivers generates. RentalWaivers never signs in to your Hostaway account." },
      { question: "Will this change my Hostaway reservations?", answer: "No. RentalWaivers only receives reservation data. It does not change status, add notes or tags, or affect door codes." },
      { question: "What about Airbnb bookings?", answer: NO_EMAIL },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [{ label: "Hostaway API reference", url: "https://api.hostaway.com/documentation" }, { label: "Using Hostaway webhooks", url: "https://support.hostaway.com/hc/en-us/articles/360009022653-Using-Hostaway-Webhooks" }],
  },
  {
    slug: "guesty", name: "Guesty", platformKey: "guesty", setup: "guesty_keys", status: "direct", matrix: true,
    category: "Vacation rental property management platform",
    audience: "professional short-term rental managers with Guesty Open API access",
    method: "Guesty Open API webhook",
    methodPhrase: "a signed Guesty Open API webhook, plus a read-only lookup of the guest's name and email",
    triggerPhrase: "Guesty reports a reservation with status confirmed",
    summary: "You enter your Guesty Open API keys once. RentalWaivers subscribes to Guesty's reservation events, checks the signature on every delivery, reads the guest's name and email for confirmed reservations, and emails the waiver request.",
    authentication: "Signed deliveries. Guesty signs each webhook (svix-id, svix-timestamp and svix-signature headers, HMAC-SHA256). RentalWaivers verifies the signature and rejects anything unsigned, altered or more than five minutes old. Your API keys are stored on the server and never shown again.",
    requirements: ["A Guesty account with Open API access", "An Open API Client ID and Client Secret", "A RentalWaivers administrator account"],
    setupSteps: [
      "In Guesty, create Open API credentials and copy the Client ID and Client Secret.",
      "In RentalWaivers, open Settings → Integrations and choose Guesty.",
      "Pick the waiver to send and save.",
      "Enter the Client ID and Client Secret and press Connect. RentalWaivers registers the reservation webhook in your Guesty account.",
      "Run the setup check, then make sure your next confirmed reservation produces a waiver.",
    ],
    fields: ["Guest name", "Guest email", "Guesty reservation ID", "Unit ID", "Listing name", "Check-in date"],
    triggers: ["reservation.created.v2 with status confirmed", "reservation.updated.v2 with status confirmed"],
    ignored: ["Inquiries", "Reserved, awaiting-payment, declined, expired, closed and canceled reservations", "Older reservation.new and reservation.updated event versions"],
    limitations: [
      "Guesty's reservation event carries IDs only, so RentalWaivers makes one read-only request to Guesty for the guest's name and email.",
      NO_EMAIL, ONE_PER_BOOKING, NO_WRITEBACK,
      "Earlier versions held a Guesty reservation as unconfirmed until the waiver was signed. That behaviour has been removed: RentalWaivers no longer changes a Guesty reservation before or after signing.",
      NOT_LIVE_TESTED("Guesty"),
    ],
    troubleshooting: [
      { problem: "Connect fails", fix: "Guesty did not accept the keys, or your account lacks Open API access. Create new credentials in Guesty and try again." },
      { problem: "Connected, but no waivers are sent", fix: "Only confirmed reservations send. Read the last error on the Guesty connection for the exact reason." },
      { problem: "I rotated my Guesty keys", fix: "Enter the new Client ID and Client Secret and press Connect again." },
    ],
    faqs: [
      { question: "Why does RentalWaivers need my Guesty API keys?", answer: "Guesty webhooks can only be registered through its API, and the reservation event does not include the guest's name or email. The keys are used to subscribe to reservation events and to read those two details. They are not used to change anything." },
      { question: "Does RentalWaivers add tags or notes in Guesty, or hold reservations?", answer: "No. Nothing is written back to Guesty. An earlier version changed reservation status; that has been removed." },
      { question: "Can I hold door codes until the waiver is signed?", answer: "Not through this connection. RentalWaivers does not send signed status to Guesty, so it cannot drive a Guesty automation." },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [{ label: "Guesty webhooks", url: "https://open-api-docs.guesty.com/docs/webhooks" }, { label: "Guesty reservation webhook payloads", url: "https://open-api-docs.guesty.com/docs/webhooks-reservations" }, { label: "Svix signature verification", url: "https://docs.svix.com/receiving/verifying-payloads/how-manual" }],
  },
  {
    slug: "uplisting", name: "Uplisting", platformKey: "uplisting", setup: "uplisting_key", status: "direct", matrix: true,
    category: "Short-term rental management software",
    audience: "hosts and small management companies using Uplisting",
    method: "Uplisting API webhook",
    methodPhrase: "signed Uplisting booking webhooks that RentalWaivers registers with your API key",
    triggerPhrase: "Uplisting reports a confirmed booking that includes the guest's email",
    summary: "You enter your Uplisting API key once. RentalWaivers registers booking webhooks in your Uplisting account, verifies the signature on every delivery, and emails a waiver request for each confirmed booking.",
    authentication: "Signed deliveries. Uplisting signs each webhook (X-Uplisting-Signature, HMAC-SHA256 over the timestamp and body). RentalWaivers verifies it with the secret Uplisting issues at registration. Your API key is stored on the server and never shown again.",
    requirements: ["An Uplisting account with API access (Connect → API)", "Your Uplisting API key", "A RentalWaivers administrator account"],
    setupSteps: [
      "In Uplisting, open Connect → API and copy your API key.",
      "In RentalWaivers, open Settings → Integrations and choose Uplisting.",
      "Pick the waiver to send and save.",
      "Enter the API key and press Connect. RentalWaivers registers the booking webhooks for you.",
      "Run the setup check, then make sure your next confirmed booking produces a waiver.",
    ],
    fields: ["Guest name", "Guest email", "Uplisting booking ID", "Property name", "Property ID", "Check-in date"],
    triggers: ["booking_created with status confirmed, needs_check_in or checked_in", "booking_updated with the same statuses"],
    ignored: ["Pending bookings", "booking_cancelled and booking_removed events", "Checked-out bookings"],
    limitations: [
      NO_EMAIL + " Uplisting documents the guest email as optional.", ONE_PER_BOOKING, NO_WRITEBACK,
      "Uplisting expects a reply within five seconds. If sending takes longer, Uplisting retries and the retry completes the same waiver without creating another.",
      NOT_LIVE_TESTED("Uplisting"),
    ],
    troubleshooting: [
      { problem: "Connect fails", fix: "Uplisting did not accept the API key. Copy it again from Connect → API." },
      { problem: "Deliveries are rejected with 401", fix: "The signing secret no longer matches. Press Connect again to register fresh webhooks." },
      { problem: "A pending booking did not send", fix: "That is intended. The waiver is sent when Uplisting reports the booking as confirmed." },
    ],
    faqs: [
      { question: "Is this an official Uplisting partner integration?", answer: "No. It uses the API access Uplisting gives each customer for their own account. Uplisting requires a partner agreement for integrations offered to its other customers, so treat this as your own connection, set up with your own key." },
      { question: "Does it change my Uplisting bookings?", answer: "No. RentalWaivers registers webhooks and receives bookings. It does not edit bookings." },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [{ label: "Uplisting API and partner access", url: "https://support.uplisting.io/en/article/api-partner-integration-1abjp1s/" }],
  },
  {
    slug: "smoobu", name: "Smoobu", platformKey: "smoobu", setup: "url_key", status: "direct", matrix: true,
    category: "Channel manager and property management system",
    audience: "independent hosts and small operators using Smoobu",
    method: "Smoobu webhook",
    methodPhrase: "a Smoobu webhook that carries a private key in its address",
    triggerPhrase: "Smoobu reports a new or updated reservation that includes the guest's email",
    summary: "Smoobu sends each reservation to a private webhook address that RentalWaivers gives you. New and updated guest reservations with an email get a waiver request.",
    authentication: "Private webhook address. Smoobu does not document any signature or login for webhook deliveries, so the only available protection is a long private key inside the address. Treat the address like a password; disconnecting issues a new one.",
    requirements: ["A paid Smoobu main account (API keys are not available on trials or team logins)", "Access to Smoobu's API settings", "A RentalWaivers administrator account"],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations and choose Smoobu.",
      "Pick the waiver to send and save. A private webhook address appears.",
      "In Smoobu, open the API settings (Advanced → API Keys) and paste the address as the webhook URL.",
      "Run the setup check, then make sure your next real reservation produces a waiver.",
    ],
    fields: ["Guest name", "Guest email", "Smoobu booking ID", "Apartment name", "Apartment ID", "Arrival date"],
    triggers: ["newReservation", "updateReservation"],
    ignored: ["cancelReservation and deleteReservation", "Blocked dates (is-blocked-booking)"],
    limitations: [
      "Smoobu does not document a confirmed or tentative status on the webhook, so every new guest reservation sends a waiver request.",
      "A private address is weaker than a signed delivery. Anyone who obtains it could submit a booking, which would email a waiver request to the address they supply.",
      NO_EMAIL, ONE_PER_BOOKING, NO_WRITEBACK,
      "Confirmed with a live Smoobu account on 11 December 2026: a test reservation produced a waiver request carrying the guest's name, booking number and arrival date. The other connections are still tested against their published formats only.",
    ],
    troubleshooting: [
      { problem: "Nothing arrives", fix: "Check that the whole address, including everything after the question mark, was pasted into Smoobu." },
      { problem: "The address may have been shared", fix: "Disconnect Smoobu in RentalWaivers and set it up again to get a new address, then update Smoobu." },
    ],
    faqs: [
      { question: "Do I need to give RentalWaivers my Smoobu API key?", answer: "No. Smoobu sends reservations to your private address. RentalWaivers does not sign in to Smoobu." },
      { question: "Is there a Zapier route instead?", answer: "No official Smoobu Zapier or Make app with a booking trigger was found, so the webhook is the supported route." },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [{ label: "Smoobu API reference", url: "https://docs.smoobu.com/" }, { label: "Smoobu API keys and webhooks", url: "https://support.smoobu.com/hc/en-us/articles/360003170740-Use-the-Smoobu-API-get-an-API-key-set-up-webhooks-and-sign-your-requests" }],
  },
  {
    slug: "sharetribe", name: "Sharetribe", platformKey: "sharetribe", setup: "secret_header", status: "middleware", matrix: false,
    category: "Marketplace platform",
    audience: "marketplace operators running rentals or bookings on Sharetribe",
    method: "Your script or Zapier",
    methodPhrase: "a small script or Zapier workflow you run, which reads Sharetribe's events and posts accepted bookings",
    triggerPhrase: "your script or workflow posts an accepted booking",
    summary: "Sharetribe does not push bookings to outside services. Its documented route is to poll the Integration API events feed (or use Zapier, which does the polling). Your script or Zap posts each accepted booking to your RentalWaivers Sharetribe connection, which emails the waiver request.",
    authentication: "Shared secret. Your script sends your connection's secret in an x-webhook-secret header. This is not a Sharetribe signature: Sharetribe has no outbound webhooks to sign.",
    blocker: "Sharetribe has no outbound webhooks; events are read by polling its Integration API.",
    requirements: ["A Sharetribe marketplace with Integration API access, or Sharetribe's Zapier app", "Somewhere to run a small script, or a Zapier plan with Webhooks by Zapier", "A RentalWaivers administrator account"],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations and choose Sharetribe.",
      "Pick the waiver to send and save. Copy the webhook URL and secret.",
      "In your script or Zap, watch Sharetribe's booking or transaction events and continue only for accepted bookings.",
      "POST the booking as JSON to the webhook URL with the x-webhook-secret header.",
      "Run the setup check, then confirm a test booking on your own marketplace produces a waiver.",
    ],
    fields: [...CUSTOM_FIELDS, "Provider (host) ID", "Customer ID"],
    triggers: ["Whatever your script or Zap posts. Filter for accepted bookings."],
    ignored: ["Requests whose status field contains cancelled, declined, inquiry, pending, expired or request", "Requests without a valid guest email"],
    limitations: [
      "RentalWaivers does not poll Sharetribe for you. The script or Zap is yours to build and run.",
      "The connection also accepts a forwarded Integration API transaction resource with its included customer and listing.",
      NO_EMAIL, ONE_PER_BOOKING,
      "Nothing is written back to Sharetribe. To check whether a booking's waiver is signed, call the status check described in the API guide.",
    ],
    troubleshooting: [
      { problem: "Requests are rejected with 401", fix: "The x-webhook-secret header is missing or does not match the secret shown for the Sharetribe connection." },
      { problem: "Duplicate posts from my polling script", fix: "Safe. A booking number that already has a waiver is recognised and not sent again." },
    ],
    faqs: [
      { question: "Does Sharetribe send webhooks?", answer: "No. Sharetribe's documented way to react to bookings is to poll the Integration API events endpoint and keep track of the last event you processed. Zapier's Sharetribe app polls the same way." },
      { question: "Can my marketplace check that a waiver is signed before a booking starts?", answer: "Yes. With a RentalWaivers API key, your server can ask whether a booking number or guest email has a signed waiver. See the API guide." },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [{ label: "Sharetribe events", url: "https://www.sharetribe.com/docs/references/events/" }, { label: "Reacting to Sharetribe events", url: "https://www.sharetribe.com/docs/how-to/events/reacting-to-events/" }, { label: "Sharetribe Integration API", url: "https://www.sharetribe.com/api-reference/integration.html" }],
  },
  viaZapier({
    slug: "lodgify", name: "Lodgify", category: "Vacation rental website builder and booking system",
    audience: "owners and small managers taking direct bookings through Lodgify",
    zapTrigger: "New Booked Booking", zapUrl: "https://zapier.com/apps/lodgify/integrations",
    blocker: "Lodgify's public reference did not expose a booking webhook format or its authentication that could be verified, so a direct connection has not been built.",
    docs: [{ label: "Lodgify webhook objects", url: "https://docs.lodgify.com/reference/webhook-objects" }],
  }),
  viaZapier({
    slug: "ownerrez", name: "OwnerRez", category: "Vacation rental management and channel management",
    audience: "owners and managers who run bookings in OwnerRez",
    zapTrigger: "Booking Created", zapUrl: "https://zapier.com/apps/ownerrez/integrations",
    blocker: "OwnerRez webhooks are only available to an OAuth app that OwnerRez has onboarded through its partner team. RentalWaivers does not have that approval yet.",
    extraLimit: "OwnerRez's Booking Created trigger also fires for blocked-off time, so filter those out in your Zap.",
    docs: [{ label: "OwnerRez webhooks", url: "https://www.ownerrez.com/support/articles/api-webhooks" }, { label: "OwnerRez OAuth apps", url: "https://www.ownerrez.com/support/articles/api-oauth-app" }],
  }),
  viaZapier({
    slug: "hospitable", name: "Hospitable", category: "Short-term rental automation and messaging",
    audience: "hosts who automate guest messaging in Hospitable",
    zapTrigger: "Reservation Updated or Created", zapUrl: "https://zapier.com/apps/hospitable/integrations",
    blocker: "Hospitable's webhooks have no documented signature or login, and the public reference for the reservation format could not be verified, so a direct connection has not been built.",
    extraLimit: "The Hospitable trigger fires on updates as well as new reservations. That is safe: a booking number that already has a waiver is not sent again.",
    docs: [{ label: "Hospitable webhooks", url: "https://help.hospitable.com/en/articles/10008203-webhooks-for-reservations-properties-messages-and-reviews" }],
  }),
  unavailable({
    slug: "escapia", name: "Escapia", category: "Vacation rental management software",
    audience: "established vacation rental managers on Escapia",
    blocker: "Escapia's APIs are open to approved partners only, and no reservation webhook is publicly documented.",
    needs: "Acceptance into Escapia's partner programme and credentials issued by Escapia.",
    docs: [{ label: "Escapia: become a partner", url: "https://www.escapia.com/integrations/become-a-partner/" }],
  }),
  unavailable({
    slug: "streamline", name: "Streamline", category: "Vacation rental and property management software",
    audience: "vacation rental management companies on Streamline",
    blocker: "Streamline limits API access to approved partners with their own partner account; a vendor cannot use a customer's account.",
    needs: "An approved Streamline partner account for RentalWaivers.",
    docs: [{ label: "Streamline partner application", url: "https://www.streamlinevrs.com/partner-application/" }],
  }),
  unavailable({
    slug: "track", name: "TRACK", category: "Hospitality property management system",
    audience: "resort and vacation rental operators on TRACK",
    blocker: "TRACK states that it has no webhooks. Reservations can only be read by repeatedly polling its API with a server key, which RentalWaivers has not built.",
    needs: "A scheduled reader for TRACK's reservations API, using a server API key from your TRACK account. This is possible but not built.",
    docs: [{ label: "TRACK: webhooks", url: "https://developer.trackhs.com/docs/does-track-have-any-webhooks-that-push-data-out-to-channels" }, { label: "TRACK server API keys", url: "https://developer.trackhs.com/docs/server-api-keys" }],
  }),
  {
    slug: "zapier-make", name: "Zapier and Make", platformKey: "custom", setup: "secret_header", status: "middleware", matrix: false,
    category: "No-code automation",
    audience: "operators whose booking tool has a Zapier or Make trigger",
    method: "Webhook step",
    methodPhrase: "a Webhooks by Zapier step or a Make HTTP module that posts each booking",
    triggerPhrase: "your workflow posts a booking that includes the guest's email",
    summary: "RentalWaivers does not publish a Zapier or Make app. Instead, add a generic webhook step to your workflow (Webhooks by Zapier, or Make's HTTP module) that posts each booking to your RentalWaivers Custom connection.",
    authentication: "Shared secret. The workflow sends your connection's secret in an x-webhook-secret header.",
    requirements: ["A Zapier plan that includes Webhooks by Zapier, or a Make account with the HTTP app", "A trigger in Zapier or Make for your booking tool", "A RentalWaivers administrator account"],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations, choose Custom, pick the waiver and save. Copy the webhook URL and secret.",
      "Start your workflow with your booking tool's new-booking trigger.",
      "Zapier: add Webhooks by Zapier → POST, payload type JSON. Make: add HTTP → Make a request, method POST, body type JSON.",
      "Set the URL to the webhook URL and add the header x-webhook-secret with your secret.",
      "Send customer_name, customer_email, booking_id, listing_title and booking_date. Add status if your tool provides it.",
      "Filter for confirmed bookings, test with your own email address, then switch the workflow on.",
    ],
    fields: CUSTOM_FIELDS,
    triggers: ["Whatever your workflow posts"],
    ignored: ["Requests whose status field contains cancelled, declined, inquiry, pending, expired or request", "Requests without a valid guest email"],
    limitations: [
      "There is no RentalWaivers app in the Zapier or Make directories. You use their generic webhook tools.",
      "Booking-tool apps in Make are mostly community-built; check who maintains the one you use.",
      NO_EMAIL, ONE_PER_BOOKING, NO_WRITEBACK,
    ],
    troubleshooting: [
      { problem: "401 from the webhook step", fix: "The header name must be exactly x-webhook-secret and the value must match your secret." },
      { problem: "400: body must be JSON", fix: "Set the payload or body type to JSON, not form data." },
      { problem: "The same guest got two requests", fix: "Send booking_id. Without it, RentalWaivers can only match on email, date and listing." },
    ],
    faqs: [
      { question: "Is there a RentalWaivers Zapier app?", answer: "No. Use Webhooks by Zapier or Make's HTTP module with the Custom connection." },
      { question: "Which booking tools have a Zapier trigger?", answer: "Zapier lists reservation triggers for Hostaway, Guesty, Lodgify, OwnerRez, Hospitable and Uplisting. No official Zapier trigger was found for Smoobu, Escapia, Streamline or TRACK." },
      { question: "What does it cost?", answer: `${INTEGRATION_PRICING_LINE} Zapier and Make charge separately.` },
    ],
    docs: [WEBHOOKS_BY_ZAPIER, MAKE_HTTP],
  },
  {
    slug: "api", name: "Custom API and webhooks", platformKey: "custom", setup: "secret_header", status: "middleware", matrix: false,
    category: "Developer connection",
    audience: "teams with their own booking software or a developer",
    method: "HTTPS POST",
    methodPhrase: "one HTTPS request from your own software for each booking",
    triggerPhrase: "your software posts a booking that includes the guest's email",
    summary: "Send one JSON request per booking from your own software. RentalWaivers creates the waiver from the template you chose and emails the signing link. A second request lets your software check whether a booking's waiver is signed.",
    authentication: "Booking requests carry your connection's secret in an x-webhook-secret header. Status checks carry a RentalWaivers API key in an x-api-key header. Send both only from a server, never from a browser.",
    requirements: ["A server that can send HTTPS requests", "A RentalWaivers administrator account", "An API key from Settings → API Keys, for status checks only"],
    setupSteps: [
      "In RentalWaivers, open Settings → Integrations, choose Custom, pick the waiver and save. Copy the webhook URL and secret.",
      "When a booking is confirmed, POST JSON to the webhook URL with the header x-webhook-secret.",
      "Include customer_email (required) and customer_name, booking_id, listing_id, listing_title, booking_date, state and status (optional).",
      "Treat 200 and 201 as done. Retry on 502 and 503: the same booking number never creates a second waiver.",
      "To check a booking, POST {\"action\":\"check\",\"booking_id\":\"…\"} with the header x-api-key.",
    ],
    fields: [...CUSTOM_FIELDS, "Host ID", "Customer ID", "Status"],
    triggers: ["Each request your software sends"],
    ignored: ["Requests whose status field contains cancelled, declined, inquiry, pending, expired or request", "Requests without a valid guest email"],
    limitations: [
      "The request secret is a shared secret, not a per-request signature.",
      "Without booking_id, the guest email, date and listing together identify the booking.",
      NO_EMAIL, ONE_PER_BOOKING,
      "Signed-waiver notifications to your server are configured separately under Settings → Webhooks.",
    ],
    troubleshooting: [
      { problem: "401 Invalid webhook credentials", fix: "The x-webhook-secret value does not match, or the connection was disconnected and has a new secret." },
      { problem: "503 with Retry-After", fix: "The same booking is already being processed. Retry after the stated delay." },
      { problem: "502 with email_sent false", fix: "The waiver exists but the email was not accepted. Retry the same request; the same waiver is sent." },
    ],
    faqs: [
      { question: "Is the endpoint safe to retry?", answer: "Yes. Each organization, connection type and booking number is recorded once. A repeat of a finished booking returns the existing waiver without sending again." },
      { question: "Can I get notified when a waiver is signed?", answer: "Yes, with outbound webhooks under Settings → Webhooks, or by calling the status check." },
      { question: "What does it cost?", answer: INTEGRATION_PRICING_LINE },
    ],
    docs: [],
  },
];

export const getIntegration = (slug: string) => INTEGRATIONS.find((i) => i.slug === slug);
/** Connections an organization can save: one entry per stored platform value. */
export const CONNECTABLE = [
  ...INTEGRATIONS.filter((i) => i.status === "direct"),
  getIntegration("sharetribe")!,
  { ...getIntegration("api")!, name: "Custom", method: "Zapier, Make or your own code" },
];
export const integrationPath = (slug: string) => `/integrations/${slug}`;
export const integrationTitle = (i: IntegrationEntry) =>
  i.status === "unavailable" ? `${i.name} Waivers: What Works Today | RentalWaivers`
  : i.status === "direct" ? `${i.name} Waiver Integration: Setup, Fields and Limits | RentalWaivers`
  : i.slug === "api" ? "Waiver API and Webhooks for Booking Software | RentalWaivers"
  : i.slug === "zapier-make" ? "Send Waivers from Zapier or Make with a Webhook Step | RentalWaivers"
  : `${i.name} Waivers Through Zapier or Your Own Code | RentalWaivers`;
export const integrationH1 = (i: IntegrationEntry) =>
  i.status === "unavailable" ? `Collecting Waivers from ${i.name} Guests`
  : i.status === "direct" ? `${i.name} Waiver Integration`
  : i.slug === "api" ? "Waiver API and Webhooks"
  : i.slug === "zapier-make" ? "Send Waivers from Zapier or Make"
  : `${i.name} Waivers Through Zapier or Your Own Code`;
export const integrationDescription = (i: IntegrationEntry) => {
  const text = i.status === "unavailable"
    ? `RentalWaivers has no ${i.name} connection today. See why, and how ${i.name} operators collect signed waivers with a signing link or QR code.`
    : i.status === "direct"
    ? `How the ${i.name} connection works: ${i.method.toLowerCase()}, what triggers a waiver email, which fields are filled in, and its limits.`
    : `${i.summary.split(". ")[0]}. Setup steps, fields and limits.`;
  return text.length > 158 ? `${text.slice(0, 155).replace(/\s+\S*$/, "")}…` : text;
};
export const HUB = {
  path: "/integrations",
  title: "Booking System Integrations for Waivers | RentalWaivers",
  description: "Which booking systems connect to RentalWaivers, how each one actually connects, and which are not available yet. Hostaway, Guesty, Uplisting, Smoobu and more.",
  h1: "Booking System Integrations",
  intro: "Send a waiver request by email when a booking is confirmed. Each platform below is labelled with how it really connects: directly, through Zapier, Make or your own code, or not yet.",
};
