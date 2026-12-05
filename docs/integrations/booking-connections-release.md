# Approved booking guard deployment — December 5, 2026

## Applied

- Owner explicitly approved the reviewed migration and guarded booking-handler deployment.
- Migration: `drizzle/migrations/0036_guard_booking_connections.sql`.
- `cmp` confirmed the applied file exactly matches `docs/integrations/booking-connections-migration.sql`, including its reusable archive-restoration logic.
- Deployed `marketplace-webhook`; submitted source SHA-256: `19eb3fc3f44795d03f660974f926946356fe5d3aaceafba983117597a3beefd5`.

## Checks completed

- **72/72 database checks** re-run against an isolated structure-only copy of the live database after application: 60 public tables, 68 functions, 18 triggers and 96 policies. No customer data was copied. Platform authentication/extension stand-ins retain the limits described in the original review.
- **25/25 handler/provider tests** passed, including the stalled-worker takeover, stale creation rejection, stale-result rejection and unavailable-guard fail-closed case.
- **18/18 integration-screen/catalog tests** passed, including independent provider saves and error handling.
- Live invalid Hostaway Basic credentials, custom shared secret and signed connection identifier each returned **401**. An unauthenticated setup action returned **400** without proceeding.
- Live booking/status tables have RLS enabled, no anonymous reads and no authenticated inserts. Provider secrets have neither anonymous nor authenticated read access.
- Before/after: **2 existing connections, 428 waivers**. Wallet balance fingerprint remained `daad56c671fcd333148431f33ae4242d`; no customer accounts, bookings, balances or messages were changed for testing.

## Reproduce tests

```sh
scripts/copy-live-schema.sh /tmp/live-schema.sql
nix shell nixpkgs#postgresql_16 -c bash scripts/test-booking-migration.sh
deno test --allow-env --allow-read supabase/functions/marketplace-webhook/flow_test.ts supabase/functions/marketplace-webhook/providers_test.ts supabase/functions/marketplace-webhook/hostaway_test.ts
bunx vitest run src/test/integrations.test.tsx --maxWorkers=2
```

## Remaining limits

No real booking-system reservation or real inbox delivery was exercised. Unauthorized live requests are not proof of successful authorized delivery. A controlled test requires an approved provider test account and inbox, not Frank's or another customer's bookings. The website was not published by this approval; public page release and live route verification remain pending.

Rollback and reapply remain the reviewed scripts. Rollback preserves booking history and keeps processing paused; never restore the old unguarded handler.