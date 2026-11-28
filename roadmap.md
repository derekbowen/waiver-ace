# Roadmap

## Approved reliability repairs
- [ ] Incident evidence preserved; database history deletion and daily three-day cleanup remain separate pending actions until owner confirms backup availability (owner reaffirmed deferral).
- [x] Diagnose missing-queue historical failures; managed wake-on-enqueue receipts, bounded retries and persistent identities; two fresh QA receipts accepted once each; no backlog replay.
- [x] Canonical Unicode multipage PDFs, immutable versions, three identified missing PDFs plus one additional signed group recovered; 268 truncated and five uncertain legacy originals retained with replacements; real account download verified.
- [x] Evidence-supported atomic ledger-only reconciliation: wallets unchanged at 249 and 242; ledgers match; prices preserved.
- [x] New organization retention default corrected to seven years; existing commitments unchanged; public retention claims reconciled; no legal-document deletion.
- [x] 22 focused tests and three canonical PDF tests passed; live concurrent standard/group signing, duplicate receipt identity and organization isolation verified; readiness report delivered without publishing.
- [ ] Reminder scheduling remains inactive; reactivation needs a safe prospective boundary so historical unsigned waivers are not emailed.
- [ ] Inbox arrival and production retry fault injection remain unverified; provider acceptance is confirmed, not inbox delivery.

## Production pricing consistency repair
- [x] Audit signup, paid packages, waiver deductions, emails, translations, SEO, and iOS purchase restrictions.
- [x] Centralize verified pricing; enforce exactly-once signup/purchases and completion-only standard deductions.
- [x] Preserve existing balances/history/promos, package prices, routes, overdraft, and premium costs.
- [x] Verify live transactional rules, Stripe configuration, 19 tests, real mobile completion and simulated iOS balance-only access; deliver production report.
- [x] Final nine billing/payment tests passed again; report includes the complete modified-file inventory.
- [ ] Publish updated website and managed agent endpoint — requires owner publishing.
- [ ] Verify genuine Stripe signed delivery and a new confirmed onboarding/opt-in recharge flow — requires a valid delivery and real payment/account test, not performed with customer charges.

## Customer family signing request
- [x] Use Parent/Guardian Legal Name on signing forms that allow minors.
- [x] Require separate first and last names for every added child, retaining multiple children in one signature.
- [x] Verified real individual/mobile and group signatures: incomplete names blocked, two complete children saved together with legacy combined names; ten tests passed. Test template archived.
- [ ] Customer account email change: verified change request accepted; info@insideoutplayclub.com is pending on the existing storybookyyj@gmail.com account. Blocked only on customer completing emailed confirmation; account and credits remain unchanged.

## Purchase credit recovery
- [x] Fix ambiguous credit grants in payment processing, purchase recovery, and automatic recharge.
- [x] Four purchase-credit tests passed; deployed fixes, replayed the customer's already-credited payment without duplicates, and checked signed-in Verify Purchase. No new paid purchase or automatic charge was made.

## Driver license capture
- [x] Add optional consent-based license-image uploads to individual and group golf cart signing; clear license data between group guests.
- [x] Store images privately and allow only same-organization admins to retrieve signed attachments; no license images in PDFs or emails.
- [x] Verified mobile upload, signed attachment, admin retrieval, PDF/document workflow, and denied public downloads/signed-out retrieval/late uploads; seven validation tests passed.
- [x] Include license images in account-deletion cleanup. Group signing and account deletion not exercised end-to-end.

## Golf cart template
- [x] Add configurable golf cart agreement to the existing template library.
- [x] Capture each driver's verification and safety acknowledgment using existing signatures.
- [x] Include driver details in existing PDFs; verified template creation, QR link access, mobile signing, PDF download, and account document retrieval.
- [x] Optional license copies remain staff-only through existing private document upload; no public license-image collection added.
- [x] Archived test-only templates and QR signs, preserving the signed test document. Physical camera scanning, group signing, and optional license upload were not exercised.

## Done
- Published email fix (htmlToText + retries) → www.rentalwaivers.com
- Added missing completion_email_* columns to organizations in Test (parity fix)
- E2E test: created + signed test waiver, completion email with kayak lock code (1987) sent to signer and host — both status "sent" in email_send_log
- Answered lease-agreement keyword question: not implementing (wrong audience)

## Open
- [x] QR Code Kiosk Signing System: unique per-waiver QR codes (5 credits one-time), printable sign, guest email capture on kiosk signing, /qr-code-waivers explainer page
- Publish so the kayak customer can print his QR signs
- Confirm arrival in a real inbox on the live site: user should send one real waiver from www.rentalwaivers.com (Live backend is read-only from my tools) and check their inbox.
- [x] Drafted copy-paste reply for customer (QR code, minors section, waiver copies)
