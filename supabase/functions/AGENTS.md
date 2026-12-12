# Calls between functions

- The service client's functions.invoke sends the current-format service key only in `apikey`, with no Authorization header. A function called by another function verifies the caller with `_shared/service-auth.ts`, reading Authorization or, when absent, `apikey`; callers of user-only functions pass an explicit Authorization header and the organization they already verified.

- The standard API and Agent Access send signing invitations only by calling send-signing-email with an explicit service Authorization header and the organization they verified; neither talks to an email provider itself, and the API accepts only templates and waivers owned by the key's organization.
- Server code awaits every database write, including usage timestamps: an un-awaited query builder never runs.
- Waiver webhook events are captured only by database triggers (docs/zapier/migration-part2.sql) and delivered only by webhook-dispatch through webhook_claim_deliveries / webhook_finish_delivery; no function posts to a customer endpoint itself, so one event can never be sent by two code paths.
- Webhook capture on the signing path only inserts and requests a wake; the retry timer is a platform-managed schedule that only webhook_settle_schedule (called by the worker) pauses and resumes, because a shared lock there serialized unrelated guests' signatures.
- Receivers that cannot deduplicate (Zapier instant triggers) confirm each event through POST /hooks/:id/receipts (webhook_confirm_receipt) before acting, and fail open; retries always resend the stored event unchanged.
- Zapier subscriptions are ordinary webhook_endpoints rows created and removed through waiverflow-api /hooks; src/lib/webhook-events.ts, HOOK_EVENTS and the trigger's status list must stay identical (src/test/webhook-events.test.ts enforces it).
- API lists, single lookups and webhook payloads share one waiver shape (shapeWaiver / webhook_enqueue); the Zapier project in zapier/ relies on it.
- Every UPDATE and DELETE inside a database routine names its rows with WHERE, even on one-row tables: the live API connection loads safeupdate and rejects the statement otherwise. Isolated migration tests run with LIVE_RULES=1 (real safeupdate from nix postgresql_17.withPackages pg_safeupdate) so this fails before approval, not after.
- Emails: buildEmail escapes the plain-text fields (preview, organization name, greeting, footer, button label, table cells); section `content` is HTML, so callers wrap every interpolated value in escapeHtml from _shared/email-builder.ts. Why: organization, guest and booking text is typed by outsiders.
- send-transactional-email accepts this app's server credential only, never a signed-in user. Why: a user session must not pick recipients or probe the do-not-email list.
- Server logs carry no email addresses, tokens or signing links; log the template or event name and an error message only.
- Billing portal and checkout sessions use the Stripe customer saved on the organization's wallet and require an administrator, never a lookup by email. Why: sign-up does not prove ownership of an address.
- A function that acts for a signed-in user on waivers, credits, keys or account deletion checks the administrator role in user_roles for that organization, not just membership.

- Account onboarding uses service-owned auth metadata for automatic new-business enrollment and completion, restricted to prospective verified organization administrators. Emailit contact creation or bulk membership addition preserves shared-contact fields, other audiences and opt-outs; never use subscriber creation to retry, because it resubscribes opted-out memberships. Pending enrollment retries on sign-in, independently of CRM suspension and waiver receipts.

- setup-org turns the E-Signatures switch on for each new organization with an insert that ignores existing rows, so a retry never re-enables an organization that was switched off.

- The unlimited year is sold only when the unlimited_plan_until database routine exists (unlimitedPlanState in _shared/unlimitedPlan.ts); it is granted only by grant_unlimited_year, keyed by the Stripe session, from the webhook or verify-purchase. Covered waivers and e-signature sends write a zero-credit 'unlimited_covered' ledger row instead of charging. Why: a payment must never be taken for a plan the database cannot honour, or granted twice.
- Packs cheaper than AUTO_RECHARGE_MIN_CENTS are never auto-recharge choices. Why: a tiny pack leaves the balance under the threshold and recharges again on the next waiver.

- Account draft PDF reads use the authenticated esign document action with current organization and request checks, never reusable storage URLs, so removed members cannot make new reads.
- Subscription checks use a confirmed organization administrator and only the wallet’s saved billing customer, so an email address never grants billing access.
