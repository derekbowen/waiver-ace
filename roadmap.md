# Roadmap

## CRM Emailit isolation addendum
- [ ] Raw-body HMAC, event-ID deduplication and durable atomic relevant-event processing; ignore unrelated shared-workspace events without retaining contents.
- [ ] Verified outbound sender/message ownership and inbound recipient/conversation routing; unique replies on inbound.rentalwaivers.com, administrator inbox alerts, no inbound AI.
- [ ] Owner-only email budgets, emergency suspension, delivery/reputation/webhook health and API analytics; isolated provider resources and campaign approval.
- [ ] Deploy and verify CRM endpoints, regression tests and signed-in inbox controls; provide webhook, secrets, inbound DNS and Muse handoff. Inbound and campaigns stay disabled pending configuration/approval.

## Native CRM and autonomous acquisition
- [x] Implemented atomic expiring limits: visitor 10/minute, IP 50/hour, Muse key 120/minute, bulk max 100; daily/monthly AI reservations, kill switches and monitoring. Live sequential database assertions passed with test fixtures rolled back.
- [x] Implemented owner-only CRM, pipeline, contacts, tasks, notes, search, pagination and export; end-to-end verification blocked on unavailable CRM functions.
- [x] Implemented scoped Muse research API, key management, idempotency, OpenAPI and connection guide; activation remains off.
- [x] Implemented persistent opt-in sales chat and human inbox; activation remains off and end-to-end verification is blocked on unavailable CRM functions.
- [x] Verified Emailit contact access and documented capabilities; implemented consent-only sync and signed webhook handling; no marketing sends performed.
- [x] Prepared disabled lifecycle drafts/previews, prospective verified registration linking, Stripe-verified revenue sync, cost report and 25 passing focused tests; five CRM functions passed server type validation.
- [x] Checked live paid checkout evidence and unchanged shared package configuration; no prices or balances changed. Full catalog/fulfillment audit not claimed.
- [x] Wrote implementation/readiness report; release decision is NOT READY.
- [ ] Restore availability of crm-admin, crm-api, crm-chat, crm-emailit and crm-emailit-webhook: all returned 404 despite source being saved; blocked on Cloud deployment availability.
- [ ] Authenticated CRM CRUD, human takeover, Muse scope/idempotency, consent rejection, webhook delivery and concurrent HTTP load tests: blocked on unavailable functions. No load-test throughput or cash cost claimed.
- [ ] Configure Emailit webhook signing secret and verify actual deliveries after function availability; no production campaigns until explicit approval.
- [ ] Public AI/Muse activation and lifecycle campaign execution: require successful live verification, measured cost/load report and explicit release approval.

## Approved reliability repairs
- [x] All 268 historical reconstructions passed across 770 pages: original SHA-256 manifests, complete agreement extraction, exact snapshots/signatures, version hashes and separate dates; final audit 282 signed PDFs / 803 pages, no missing signed files.
- [x] Restored hourly prospective reminders with atomic identities, max three at 24-hour spacing; managed auth and concurrent QA expiration delivery verified, no historical replay.
- [ ] Incident evidence preserved; database history deletion and daily three-day cleanup remain separate pending actions until owner confirms backup availability (owner reaffirmed deferral).
- [x] Diagnose missing-queue historical failures; managed wake-on-enqueue receipts, bounded retries and persistent identities; two fresh QA receipts accepted once each; no backlog replay.
- [x] Canonical Unicode multipage PDFs, immutable versions, three identified missing PDFs plus one additional signed group recovered; 268 truncated and five uncertain legacy originals retained with replacements; real account download verified.
- [x] Evidence-supported atomic ledger-only reconciliation: wallets unchanged at 249 and 242; ledgers match; prices preserved.
- [x] New organization retention default corrected to seven years; existing commitments unchanged; public retention claims reconciled; no legal-document deletion.
- [x] 22 focused tests and three canonical PDF tests passed; live concurrent standard/group signing, duplicate receipt identity and organization isolation verified; readiness report delivered without publishing.
- [x] Reminder scheduling active only for waivers created after 2026-11-28 02:14:47.756899 UTC; first real 24-hour reminder and first scheduled hourly invocation have not elapsed during testing.
- [x] Owner confirmed both recent individual/group QA receipts arrived in the inbox; record this in final readiness.
- [x] 32 focused tests plus six PDF/preservation tests passed; provider outage, 429, and logging-failure test doubles passed, not a forced production-provider outage.
- [ ] Previously missing original object for one recovered waiver cannot be recovered without a backup; complete reconstructed signed PDF is verified and available.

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
