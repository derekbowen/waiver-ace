# Send for Signature — Dec 6, 2026

## Enabled scope

- Only the previously enabled owner organization. No organization settings or customer accounts were changed.
- Existing approved `esign_*` routines remain the only state/credit writers. No application SQL, wallet policy, package pricing, or standard waiver billing change.
- Five credits held when sending; kept on completion and released once on decline, void, or expiry. Drafts and downloads remain free.

## Sending and completion

- Guest-only private links at `/esign/sign/:token`; no guest account required. The server only returns that recipient's fields. Staff never receive recipient signing tokens.
- Full-document review gate, typed/drawn signatures and initials, server-recorded signing date, name/text/check boxes, explicit electronic consent, and decline.
- Sequential recipients are invited only when their turn starts. Parallel recipients receive separate links.
- The PDF renderer verifies the immutable source hash, preserves every original page and form appearance, normalizes rotation/crop coordinates, adds field values and a readable completion certificate, and embeds exact signature evidence. Unsupported images/text fail before signature commitment.
- Signed PDF storage is hash-addressed and never overwritten; the database records the winning final file once.
- Completion emails go to the signers, request creator, and same-organization admins, deduplicated by normalized email. Emails contain a private seven-day download link, **not an attachment**.
- Existing managed app-email queue, unsubscribe footer, suppression, provider idempotency and retry worker remain intact. Signature notices are service-only.
- Email dispatch claims are atomic. Crashes/failed enqueue attempts remain retryable under the same identity; email acceptance is not labeled as delivered.
- Separate managed `esign-expiry-and-recovery` job every five minutes handles deadlines, missing final PDFs, and unfinished dispatches. Function code lives in `_shared/esign` so independent deployments include its dependencies.

## Verification

- Existing isolated actual-schema test: **111 passed**, no customer writes.
- Server/PDF/email test doubles: **34 passed**, including concurrent receipt deduplication, immutable finalization, source integrity, four rotations, Unicode names, sequential invitations, failure reporting, and disabled/foreign organization rejection.
- Frontend rules: **14 passed**.
- Extracted signed QA PDF: all four original legal-text paragraphs, four Unicode signatures, consent, authoritative signing timestamp and certificate present across five pages.
- Owner's real authenticated draft flow: upload a real PDF, save recipient and field, reload private PDF, verify Send enabled at five credits on desktop and 375px, delete only created QA draft. No Send click, email, or charge. Original owner draft retained; owner balance unchanged at 173 credits; signature ledger rows remain zero.
- Guest browser flow: full review gate, Unicode name, consent, submit and download view passed on desktop and 375px **with simulated responses**, not a live signature or inbox test.
- Live `esign` status confirms `ready/enabled/sending=true`, price five, owner balance unchanged. Unauthenticated guessed token returns 404.
- Website build passes. Published to the existing production website; the live private guest route serves the new signing page, rejects an invalid token, and sets `noindex,nofollow,noarchive`. Signed-in production sending and actual inbox placement are not claimed.

## Not verified / handoff

- **No real guest email or signature was created.** The owner has been asked which inbox is authorized for a clearly labeled delivery test. Inbox placement must be confirmed by that person; provider acceptance alone is not proof.
- Full-size 25 MB server memory behavior remains a Phase 2 check.
- Signing reminders, Documents-library selection, public API/webhooks and new marketing pages remain outside this send-enablement request.

## Immediate rollback

- Set `sending: false` in `esign/index.ts` status and redeploy `esign`, then publish the matching site if needed. Existing guest signing and recovery must remain running so already-held credits and signed evidence are preserved.
- Do not drop tables, delete evidence, replay dispatch identities, or disable the project's app-email infrastructure.