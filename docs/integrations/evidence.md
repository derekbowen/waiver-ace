# Booking integrations: evidence

Status as of 2026-12-05. "Fixture" means the provider's published format, run in automated tests. No provider has sent a real booking yet, so every "real provider" cell is UNVERIFIED. Actual inbox delivery is UNVERIFIED.

| Platform | Connection method | Authentication implemented | Built | Automated tests | Real provider | Remaining dependency |
|---|---|---|---|---|---|---|
| Hostaway | Unified webhook → handler | HTTP Basic (login + generated password); bad credentials → 401 | Yes | Fixture: mapping, ignored statuses, missing email, Basic parsing | UNVERIFIED | A Hostaway account; exact webhook wrapper is not published |
| Guesty | Open API webhook, registered by the server with the customer's keys; read-only reservation lookup for guest name/email | Svix signature (HMAC-SHA256, 5-minute window) verified against Svix's published example | Yes | Fixture: v2 events, statuses; signature accept/reject | UNVERIFIED | Guesty account with Open API access; shape of `/webhooks-v2/secret` and reservation fields to confirm live |
| Uplisting | Hooks registered by the server with the customer's API key (one per event) | `X-Uplisting-Signature` hex HMAC-SHA256 over `timestamp.body` | Yes | Fixture: events, statuses, missing email; signature accept/reject (reference from OpenSSL) | UNVERIFIED | Uplisting account; registration response shape to confirm live; partner agreement if offered broadly |
| Smoobu | Webhook URL pasted into Smoobu | Private key in the URL (Smoobu documents no delivery authentication) | Yes | Fixture: actions, blocked dates, missing email | UNVERIFIED | Paid Smoobu account; no status field documented |
| Sharetribe | Customer's script or Zapier posts to the handler (Sharetribe has no outbound webhooks) | Shared secret header `x-webhook-secret` (not a signature) | Yes (middleware) | Fixture: flat JSON and forwarded transaction resource | UNVERIFIED | Customer runs the poller or Zap |
| Custom API / Zapier / Make | HTTPS POST to the handler | Shared secret header; status check uses `x-api-key` | Yes (middleware) | Fixture: mapping, ignored statuses, booking key fallback | UNVERIFIED | None; no RentalWaivers Zapier or Make app exists |
| Lodgify | Zapier "New Booked Booking" → Custom | as Custom | Middleware only | as Custom | UNVERIFIED | Booking webhook format and authentication could not be verified from official docs |
| OwnerRez | Zapier "Booking Created" → Custom | as Custom | Middleware only | as Custom | UNVERIFIED | OwnerRez OAuth app approval (partnerhelp@ownerrez.com) |
| Hospitable | Zapier "Reservation Updated or Created" → Custom | as Custom | Middleware only | as Custom | UNVERIFIED | No documented delivery authentication; payload reference unavailable |
| Escapia | None | n/a | No | Adapter absent (tested) | n/a | Escapia partner programme approval |
| Streamline | None | n/a | No | Adapter absent (tested) | n/a | Approved Streamline partner account |
| TRACK | None | n/a | No | Adapter absent (tested) | n/a | TRACK has no webhooks; needs a scheduled API reader with a customer server key |

## Behaviour shared by every built connection
- One code path: authenticate → adapter decides → atomic claim → database create-and-link → idempotent email → fenced result.
- Confirmed bookings send; inquiries, cancellations, pending and unsupported events are acknowledged and ignored.
- Missing guest email: skipped with an actionable message recorded on the connection.
- Email failure is reported as failure (502) and the retry re-sends the same waiver.
- Nothing is written to a provider. Both former Guesty booking changes (hold before signing, confirm after signing) were removed.
- Credits: unchanged. Creation still requests a deduction; completion triggers own the charge.

## Documentation used
- Hostaway: https://api.hostaway.com/documentation · https://support.hostaway.com/hc/en-us/articles/360009022653-Using-Hostaway-Webhooks
- Guesty: https://open-api-docs.guesty.com/docs/webhooks · https://open-api-docs.guesty.com/docs/webhooks-reservations · https://docs.svix.com/receiving/verifying-payloads/how-manual
- Uplisting: https://support.uplisting.io/en/article/api-partner-integration-1abjp1s/
- Smoobu: https://docs.smoobu.com/
- Sharetribe: https://www.sharetribe.com/docs/references/events/ · https://www.sharetribe.com/api-reference/integration.html
- OwnerRez: https://www.ownerrez.com/support/articles/api-webhooks · https://www.ownerrez.com/support/articles/api-oauth-app
- Lodgify: https://docs.lodgify.com/reference/webhook-objects
- Hospitable: https://help.hospitable.com/en/articles/10008203-webhooks-for-reservations-properties-messages-and-reviews
- Escapia: https://www.escapia.com/integrations/become-a-partner/
- Streamline: https://www.streamlinevrs.com/partner-application/
- TRACK: https://developer.trackhs.com/docs/does-track-have-any-webhooks-that-push-data-out-to-channels
- Zapier / Make: https://help.zapier.com/hc/en-us/articles/8496326446989-Send-webhooks-in-Zap-workflows · https://apps.make.com/http

## Tests
- `scripts/copy-live-schema.sh` + `scripts/test-booking-migration.sh`: 72 database checks on a structure-only copy of the live schema.
- `supabase/functions/marketplace-webhook/*_test.ts`: 25 handler checks.
- `src/test/integrations.test.tsx`: 18 settings-screen and catalog checks.
