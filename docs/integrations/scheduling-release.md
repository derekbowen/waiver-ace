# TidyCal and Calendly: implementation and release gate

## Current state

Both are **in testing**, owner-visible only; activation is explicitly blocked for both. Neither is advertised as available in the public catalog or sitemap. No scheduling accounts exist for live tests (owner answer, Dec 10, 2026). No customer bookings, balances or messages were used for tests.

- Settings cards: connection state, booking-type selection, per-type waiver, individual/group signing, pre-session reminder selection, test connection, recent bookings and completion counts, troubleshooting, pause/disconnect.
- TidyCal: per-organization personal token sealed with AES-256-GCM in the existing service-only integration_secrets table. Signed webhook registration, test notice and the four requested booking events are implemented.
- Calendly: adapters for invitee.created and invitee.canceled are implemented and tested with fixtures. Customer sign-in is **not configured**, because no App User Connector client is configured. Direct personal-token connection is blocked, not a fallback. Configure the Calendly App User Connector client with offline access and webhook permissions, then wire provider calls through the user-scoped connector before enabling Connect.
- Bookings reuse marketplace-webhook/flow.ts and the existing atomic claim/create/finish routines. Completion triggers retain billing ownership; no new price, credit deduction or billing routine.
- One pre-session reminder is prepared for the existing hourly maintenance job (not manually deployed); exact-to-the-minute delivery is not promised. Timing tests are pure; real reminder delivery remains unverified.
- Email acceptance is not proof of inbox arrival. Existing provider email identities prevent repeated successful invitations; failed invitations re-enter the original claim-fenced flow.

## Setup: TidyCal

1. Create a TidyCal account and an active booking type for a test session.
2. Open Integrations → Advanced → Manage API keys → Personal tokens in TidyCal.
3. After lifecycle safeguards are approved, implemented and activation is opened for testing, as the Rental Waivers platform owner open Settings → Integrations → Scheduling tools → TidyCal. Paste the token into the password input, never chat.
4. Connect. This verifies /me, registers one webhook for all four events and reads booking types.
5. Turn on a booking type, choose an existing active waiver, select Individual or Group, and select an extra reminder (none, 2, 24, 48 or 72 hours). Save.
6. Test connection. TidyCal queues webhook.test; separately check that a signed notice was received. A settings check is not an end-to-end booking test.
7. Complete the release checklist below before opening this integration to other accounts.

## Setup: Calendly

1. Create a Calendly account and a developer OAuth application at https://developer.calendly.com/console/apps.
2. Configure an App User Connector client in workspace App User Connectors settings; allow offline access. The provider callback is https://connector-gateway.lovable.dev/api/v1/app-users/oauth2/callback.
3. Link the client and implement authenticated customer consent and server-only encrypted connection storage. Request least-privilege user, event-type, invitee and webhook scopes supported by the provider.
4. Register both events in one user-scoped subscription with a signing key. Verify the raw body with Calendly-Webhook-Signature.
5. Connect button must remain blocked until the above is complete and validated. Follow the same booking test checklist as TidyCal.

## Initial use case: Michelle’s Exhale Denver

This is a proposed configuration, **not a change to Michelle’s account**:

- Corporate yoga/wellness session: select Michelle’s reviewed wellness waiver; Group signing. The corporate organizer receives a link to share with every employee; each attendee signs independently. Use a 24-hour pre-session reminder.
- Private wellness session: same reviewed waiver or an appropriate existing template; Individual signing for the client who booked.
- Other booking types: off until Michelle chooses which require a waiver.

No attendee count is inferred, no legal text is invented, and “3 signed” does not mean every employee has signed. The integration does not write completion back to the scheduler.

## Required before availability

- Real token/consent, selected event types, signed notice received from each provider.
- Confirmed booking → one correct waiver → invitation accepted and verified in the test inbox.
- Individual and group signatures → stored signed PDF and actual completion-only credit charge, with repeated delivery causing no extra waiver/charge.
- Cancel before creation, after send, during concurrent signing; preserve signed evidence.
- Reschedule in both delivery orders and out-of-order repeated moves. Carry the same waiver; do not regress event time or resurrect a cancelled booking.
- Confirm an unsigned group waiver cannot be withdrawn or have its legal text changed while an attendee signs concurrently. Existing read-then-update handling is not a transactional guarantee; an approved database routine may be needed.
- Pre-session reminder after reschedule; no messages after cancellation/completion; retries and simultaneous workers tested with the actual email service. Respect existing notice limits and spacing; this integration-specific reminder is not yet backed by a lifecycle dispatch transaction.
- Booking list, delivery logs, account isolation, reconnect/disconnect and provider outages.
- Review expiry policy for booking-created waivers (no event-bound link expiry is configured yet).

Do not remove the testing gate until these checks pass. Synthetic adapters and UI checks do not substitute for real-provider testing.

## Official sources

- https://tidycal.com/developer/docs/ (read Dec 10, 2026)
- https://developer.calendly.com/docs/webhooks/overview (read Dec 10, 2026)
- https://developer.calendly.com/docs/webhooks/handling-reschedules
