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
