# E-Signatures approved database release — Dec 6, 2026

- Owner explicitly approved the database change and owner-only switch.
- Applied `drizzle/migrations/0038_esign_requests.sql`: SQL matches `docs/esign/migration.sql` exactly after normalizing the trailing newline. Reviewed SQL SHA-256: `301673d9f18d992106859016870de748b2a914b0ee7d6a8df7757b393efe163f`.
- Live verification: seven new tables, all RLS enabled; five organization-scoped authenticated read policies. No authenticated writes or anonymous reads. Recipient tokens and email dispatches are server-only. All eleven routines reject authenticated/anonymous direct calls; service role has execution permission.
- Created `esign-documents`: private, PDF only, 25 MB limit. No browser access policies added. Verified owner-only short-lived document retrieval through the deployed function.
- Deployed `esign`, source SHA-256 `a187b35e562f4acd983d5021859a4a4aca9b6a326cf3d26108c9cb9ba2916403`.
- Enabled only the verified owner's organization used for the previous AI generation check. Exactly one enabled account. Sending remains hard-disabled in the handler.
- Real owner-session UI flow against the live service: uploaded a QA-only PDF, saved a recipient and required signature field, reloaded the draft and its private PDF, then deleted the draft through the list. Checked desktop and 375px layouts; no runtime errors. No real guest email or charge.
- Before/after live totals: 54 wallets, 12,411 credits, 558 ledger rows. No E-Signatures ledger entries. No requests or storage objects left after cleanup.
- Existing isolated database evidence: 111 checks passed in `test-results.txt`; not re-run against live customer data. Frontend rule checks: 14 passed. Server handler suite: 15 passed after updating the test's Blob input for current Deno typed arrays. Final preview build: OK.
- Website not published in this approval step. Recipient signing, final PDF/certificate, email delivery and sending remain later build work; this is draft-only, not a complete E-Signatures launch.
- Rollback remains `docs/esign/rollback.sql`; immediate disable preserves requests and credit history. Do not remove tables with held credits.