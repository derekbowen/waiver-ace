# Security hardening, December 11 2026

Database part: approved by the owner and applied Dec 11 2026 as `drizzle/migrations/0041_security_hardening.sql` (byte-for-byte `hardening-migration.sql`). Email confirmation for new accounts was turned back on the same day (owner's choice for My Waivers).

- `hardening-migration.sql`: the change.
- `hardening-rollback.sql`: restores the routines, permissions and rules captured from the live database before the change.
- `hardening-test-results.txt`: 187 checks on a throwaway copy of the live structure with the live "no UPDATE without WHERE" rule loaded: gaps reproduced before, closed after, rollback, re-apply.
- Re-run: `scripts/copy-live-schema.sh /tmp/live-schema.sql && LIVE_RULES=1 scripts/test-security-hardening-migration.sh` (Postgres 17 with pg_safeupdate on PATH).

Not in the test: live customer data, real messages, real balances. Before approval nothing was written to the live database.
