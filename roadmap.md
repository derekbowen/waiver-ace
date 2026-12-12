# Roadmap

## Selected security fixes (Dec 12, 2026)
- [x] Fresh authenticated draft PDF reads and organization-owned subscription lookup deployed. 29 server + 16 signing tests passed; live owner PDF preview and billing check passed, signed-out requests refused. Website change needs publishing.
- [ ] Signing counter access: exact change and rollback prepared in docs/security/counter-access-*.sql; 11 isolated checks passed, including the real signing routine, rollback and reapply; owner approval required before live application.
- [ ] Three signing-email abuse findings: recipient restrictions need owner approval because external recipients are the intended feature; preserve normal signing invitations.

## E-Signatures on the test account and ready-made signing page (Dec 12, 2026)
- [x] Owner approved the E-Signatures switch for the test business "lovabkle" (rentalwaivers-onboarding-test account); switched on. Two businesses now have it: the owner's and this test one. To undo: set its esign_settings row to off.
- [x] Ready-made "Agreement signature page (1 signer)" listed under Templates for every business with E-Signatures (built in code, cannot be deleted). Wording is a drafted general page, not attorney-reviewed.
- [ ] There is no "activation approval email"; none was sent. A real send and signature from the test account has not been exercised.
- [ ] Owner-only fix for the dashboard marketing report (shows to any business admin): needs the owner's database-change approval.

## Template picker categories (Dec 11, 2026)
- [x] Added the owner's 10 categories with 5 editable starter agreements each (50) to the template picker, beside the existing rental waivers, with category filters. Each asks for business name, state, address and the deal's specifics, then opens as editable text. 4 rule tests pass; walked through signed in at desktop and 375px without saving a template.
- [ ] Wording is drafted starting-point text, not attorney-reviewed. Only one person signs each document through the waiver flow; two-sided signing stays in E-Signatures.

## Security findings (Dec 11, 2026)
- [x] Fixed in server code and deployed: email text escaping, addresses and tokens removed from logs, direct email sending limited to the app's own server, billing portal tied to the organization's saved billing account, administrator checks (refund requests, sending waivers, deleting an organization, full-access agent keys), photo files limited to the caller's organization folder, notices only for waivers really cancelled or expired, assistant prompt hardening. 47 server tests and the spreadsheet tests pass. Signed-in paths were not exercised live (no signed-in preview session).
- [x] Fixed in the app, live after publishing: spreadsheet exports show guest-typed formulas as text; full-access key option for administrators only.
- [ ] process-reminders not redeployed by hand (it also carries the unreleased booking-reminder worker); its emails get the escaping fix with its next deployment.
- [x] Database part: owner approved Dec 11; applied as drizzle/migrations/0041_security_hardening.sql, byte-identical to docs/security/hardening-migration.sql (187 isolated checks, rollback in hardening-rollback.sql). Live check: signed-out calls to spend credits, verify a pass and read the structure report are refused; wallet balance not writable from the browser; no balances or waivers changed. Signed-in paths not exercised live.
- [x] My Waivers: owner chose email confirmation; new accounts must confirm their email again (the 6 accounts created while it was off match no waivers at other businesses). A real confirmed signup was not exercised.
- [x] Second pass (Dec 11): checkout uses the wallet's saved Stripe customer, account deletion log carries no email, unused support-chat function removed.
- [ ] Owner decisions: automatic reimbursements without review; public Find My Waiver lookup by email; My Waivers trusting an unconfirmed sign-up email (email confirmation is currently off).

## Emailit website script (Dec 11, 2026)
- [x] Signup form "RentalWaivers website signup" created and live in Emailit (embed), shown above the footer on public marketing pages; an Emailit rule adds each signup to the "Rental Waivers" list and sends no email. Without the visitor's Emailit permission the block shows a "Show email signup" button instead of loading Emailit. Verified at desktop and 375px, plus one test signup from hello@rentalwaivers.com.
- [ ] Owner decisions: confirmation email (double opt-in) is off; no welcome or newsletter email is set up.
- [x] Publishing the signup block: blockers resolved Dec 11 (database fix applied, email confirmation on).
- [x] Added the supplied script on public marketing pages only after separate visitor opt-in. Private-page navigation and consent withdrawal reset the document before excluded content appears; native apps and browser privacy signals stay excluded. 22 rule tests and desktop/375px consent, loading, sign-in navigation and withdrawal checks passed. No transactional mail or CRM campaign activation changes. Website changes await publishing; Emailit's public configuration currently has no forms.

## Public pricing wording (Dec 11, 2026)
- [x] Reword remaining public promotional price mentions to “as low as 6.25¢”, including page headings, descriptions, FAQs and calls to action; preserve packages and billing.
- [x] Verified updated first-load rendering across template/industry pages and checked eight key pages at desktop/375px with no runtime errors or horizontal overflow. Existing pricing/signup checks: 10 passed. Build OK. Live-site wording still requires publishing.

## TidyCal and Calendly connections (Dec 10, 2026)
- [x] Prepared owner-only Settings cards, setup guides, booking-type/template/signing/reminder choices, booking status, signed event adapters and sealed credential storage. Marketplace handler deployed with new connections explicitly blocked; public catalog unchanged.
- [x] 41 server tests and 20 frontend tests passed. Actual signed-in owner settings verified at desktop and 375px; no account writes or messages. No database changes or new schedules.
- [ ] Live end-to-end booking/signing/email/credit tests for both providers: blocked on accounts (owner answered “Neither yet”). Both stay “In testing”, not available.
- [ ] Calendly customer OAuth consent and gateway calls: blocked on a configured Calendly App User Connector client (none exists).
- [ ] Activation also requires transactional cancellation/rescheduling/reminder safeguards and event-bound expiry review. Current fixtures do not prove these concurrency cases; live database approval requirements still apply. Release checklist: docs/integrations/scheduling-release.md.
- [ ] Pre-session reminder worker prepared, not manually deployed; verify notice spacing/limits and transactional claiming before activation. Existing hourly schedule and existing customer notices left unchanged.

## E-signature API, templates, auto-place and resend (Dec 9, 2026)
- [x] Public API for the whole signing flow on regular wf_ keys (upload, recipients, fields, send, status + signer links, signed PDF, audit record, cancel, remind, templates); keys also accepted as Authorization: Bearer. Developer docs article with cURL, JavaScript and Python.
- [x] Tested live on the owner's account with a temporary key (since removed): upload, 6 fields, send, sign through the signer link, signed PDF + certificate checked page by page, audit record, repeat-send and repeat-cancel protection, cancel returning the hold, templates. Docs' JavaScript and Python examples run as written. Emails accepted by the mail service to the owner's own address; inbox placement not checked.
- [x] Dashboard: copy signing link, resend email, "Save this as a template?" after sending, Templates list, "Auto-place all fields — 10 credits". Walk-through passed desktop and 375px.
- [ ] Per-key permission scopes: needs a database change; write SQL, rollback and isolated test evidence for owner approval first.
- [ ] Still owner-account only (per-account switch). esignature.* webhook events and Agent Access (MCP) tools not built.

## Additional pricing offers (Dec 7, 2026)
- [x] $5 (50 credits) and $10 (100 credits) packs added to checkout and public pricing (owner chose quantities Dec 12). Not offered for auto-recharge.
- [x] $1,000 unlimited year (waivers + E-Signatures, 365 days): owner approved Dec 12; applied as drizzle/migrations/0042_unlimited_year.sql, byte-identical to docs/billing/unlimited-year-migration.sql (54 isolated checks, undo in unlimited-year-rollback.sql). Before/after: 60 wallets, 17,887 credits, 612 ledger rows unchanged. Shown on account Pricing, homepage and /pricing-info.
- [ ] No real purchase of the small packs or the unlimited year has been made; first real payment should be watched.

## Public pages: own first-load HTML (Dec 6, 2026)
- [x] Also covered: 28 help articles (first heading is now the h1), two generator alias pages (canonical to /free-waiver-generator) and the homepage's heading, text and links (in noscript, because that file is the fallback for app routes). /signup and /login left as the plain shell.
- [x] Build now writes first-load HTML for 1,115 sitemap pages from the real pages (15 integration/playground pages keep their existing files; homepage stays the shell). All 1,130 checked: unique title and description, self canonical, one h1, signup link. 6 tests; priority pages verified raw, rendered and with JavaScript off on a production build. Baseline in docs/seo/first-load-html-2026-12-06.md.
- [x] Published Dec 6; 157 live pages checked (own title, self canonical, one h1, text, signup link). Search Console stored results for the five priority URLs: indexed, Google canonical = own URL, last crawled before this change (Oct 10 to Dec 4).
- [ ] Owner: run Search Console's live test / Request indexing on the priority URLs (not available to the connection); compare the 28-day numbers in docs/seo/first-load-html-2026-12-06.md about a month after Dec 6.

## Zapier publishing (Dec 6, 2026)
- [x] Live runs verified: Waiver Completed delivered once, Send Waiver ran; RGBA logo exported to Files.
- [ ] Owner: upload RGBA logo, keep live Zaps on (Send Waiver Zap on the Zapier Review account, not Jed), reviewer notes for the two ID-field warnings, 3 users + domain-matching admin for a public listing.
- [x] Dec 10: prepared a verified 512×512 RGBA icon and current reviewer notes with the review-account connection checklist.
- [ ] Dec 10 request: connect Zapier Review, upload icon, and enter reviewer notes in the existing Zapier integration. Blocked: no authenticated Zapier developer access in this environment; no connection or Zap was changed. Do not substitute Jed or reuse credentials exposed in chat.

## Owner-approved schedule history cleanup (Dec 6, 2026)
- [x] Owner approved removing completed schedule history older than seven days; fixed cutoff 2026-11-29T20:01:03Z. Managed cleanup confirmed 10,000 rows deleted; two further batches timed out with unknown deletion counts. No application records, balances or schedule definitions changed.
- [ ] Remaining eligible history cleanup blocked by managed cleanup timeouts. Database remains up, disk still 87%; physical space reclamation and lower storage charges are not verified. No retention schedule, raw managed-table SQL or disk resize applied; earlier incident-preservation deferral remains separate.

## Homepage SEO opportunity (Dec 6, 2026)
- [x] Clarify rental/hospitality title, description and opening copy; retain audiences and the 100-free-signature offer; preserve the supplied 351-impression / 7-click / 1.99%-CTR / 21.3-position baseline in docs/seo/homepage-search-result-2026-12-06.md.
- [x] Desktop/375px homepage, unique title/description/canonical and signup link verified without runtime errors; 10 existing signup/pricing tests passed. Correction ready for SEO rescan; live wording requires the next publish.

## AI waiver builder (first one free, then 20 credits)
- [x] Owner decisions saved: first AI waiver free per account, later ones 20 credits; QR sign stays 5 credits.
- [x] Database change drafted (docs/ai-waiver/migration.sql, rollback.sql); 56 isolated checks passed on a structure-only copy of the live schema.
- [x] Owner approved; applied as drizzle/migrations/0037 (identical to the reviewed SQL). Server-only access confirmed live; balances and ledger count unchanged.
- [x] Server function deployed (stays off until the database change exists); creation screens, review-before-save step, post-save QR step, dashboard prompt and tracking built. 16 server + 3 pricing tests; desktop/375px walk-through passed with simulated server responses and no saves to any account.
- [x] One real waiver generated end to end on the owner's account (free, 930 words; identical retry returned the saved draft with no charge; next shows 20 credits). No template saved. Paid 20-credit path proven on the isolated copy only.
- [x] Published; live site returns 200 and serves the new builder code. Signed-in live walk-through not run (test sign-in works on the workspace copy only, same server and database). Homepage headline left unchanged.

## Electronic-signature expansion (owner upload, Dec 5)
- [x] Dec 6 owner request: Send for Signature enabled only for the already-enabled owner organization; guest signing, immutable signed PDF/certificate, owner + recipient PDF-link emails, void/refund and recovery implemented with existing approved routines. 111 isolated database, 34 server/PDF and 14 frontend checks passed. Real owner draft upload/save/reload/Send-enabled check passed desktop/375px and QA draft removed; no emails, credits or customer data changed. Genuine inbox verification is pending the approved test inbox / owner's own send.
- [x] Read-only audit reported to the owner (reusable: private storage/uploads, per-recipient links with expiry, consent + activity records, hashed immutable PDFs, certificates, reminders, API/webhooks; missing: PDF field placement, multi-recipient order, decline, signing on uploaded PDFs, credit reservation, bounce visibility for signing mail). "Contracts" is an AI risk scanner, not a signing tool.
- [x] Owner approved the build (upload, Dec 5 23:24): /esignatures, 4-step request (PDF, up to 3 recipients, field placement, review/send), 5 credits per completed request reserved at send and released on decline/void/expiry, behind a per-organization switch, owner's organization first.
- [x] Phase 1 built behind the switch: /esignatures list (search, status filters, balance), 4-step request (PDF check + upload, up to 3 recipients with order, field placement by tap / drag / keyboard, review). 14 rule tests + 15 server tests; desktop and 375px walk-through passed with simulated server responses (signed in as the owner, nothing saved).
- [x] Database change written and proven on an isolated copy (111 checks): docs/esign/migration.sql, rollback.sql, test-results.txt; summary in .lovable/reviews/esign-database-change.md.
- [x] Owner approved Dec 6; applied as 0038_esign_requests.sql (reviewed SQL unchanged apart from trailing newline), verified all seven tables with RLS and server-only money/signing routines; created private PDF-only esign-documents storage (25 MB), deployed esign, enabled only the owner's organization. Real owner draft upload, recipient/field save, private PDF reload and UI deletion passed desktop/375px; no emails, charges or leftover test files. Sending remains disabled. See docs/esign/release-check.md; website not published in this approval step.
- [x] Send (5-credit hold) + void, recipient signing with full-document review/consent and decline, rotation-aware signed PDF + certificate, duplicate-protected invitation/completion/closure emails, sent-request details/downloads and email acceptance status. Managed 5-minute expiry/recovery job enabled; no application database migration. True delivery/bounce events are not available from the built-in mail service, so UI does not claim inbox delivery.
- [x] Published Dec 6; production private guest signing page loads and rejects invalid tokens, with noindex/noarchive protection. Real email/signature/inbox test still awaits an authorized inbox or the owner's own Send action; not claimed as verified.
- [ ] Signing reminders and any additional Phase 2 notices remain later work; current sending/completion do not depend on them.
- [ ] Then: pick a PDF from the existing Documents library, API operations + esignature.* webhook events, 25 MB upload memory check on the server, real-inbox and SPF/DKIM/DMARC checks, landing pages (/electronic-signatures, /docusign-alternative, /send-pdf-for-signature, /pay-as-you-go-electronic-signatures) only after the feature is on.

## Booking system expansion (owner upload, Dec 5 23:24)
- [x] Read-only review and phased plan delivered to the owner's Files (booking-system-review.md): reuse table, the four missing foundations (calendar/stock, per-business customer list, business time zone, Stripe Connect), recommended no-payments first version. No code, database or payment changes.
- [ ] WAITING ON OWNER: decide whether to pursue bookings after E-Signatures, and at what scope.

## Group confirmation email case repair
- [x] Reproduced uppercase-email failures (409 before PDF/email; lowercase succeeded). Normalized request/stored email matching and client submissions; actual handler exercised with isolated storage/email providers: 6 receipt tests plus 10 related regressions and 11 booking-flow tests passed. Deployed send-completion-email; no customer signatures or real messages created. Inbox placement remains unverified; client normalization awaits website publishing, but deployed server handles existing clients.

## Logo upload repair
- [x] Added secure logo file uploads and repaired existing branding fields; 8 tests plus authenticated upload/save/refresh, guest image readback and 375px checks passed. Website changes await publishing.

## Scoped email authentication repair
- [x] Restored confirmation-screen OAuth options; failed query/fragment links override remembered recovery and never sign out or update another account. Startup SDK recovery persists across refresh; 35 focused tests and desktop/375px simulated-provider browser flows passed.
- [x] Persistent signup/unconfirmed-login confirmation panel with address, 60-second resend cooldown and inline feedback; attribution preserved.
- [x] Removed dead external logo from six existing auth templates and corrected signup copy; auth-email-hook deployed. Existing sender/DNS untouched.
- [x] Reproduced stripped-hash refresh failure with a failing regression, repaired early recovery-event capture and server-validated session binding; 28 focused tests and desktop/375px browser checks passed using simulated provider responses, not a live inbox.
- [x] Published scoped confirmation/reset patch `7b2fa0b`; production HTTP 200 and desktop/375px confirmation social buttons plus failed reset rejection verified. Production signup response was simulated; no real accounts or inbox delivery tested. Previous source version retained for rollback.
- [ ] Complete controlled Yahoo/Outlook confirmation, password login and recovery test; requires an owner-controlled inbox. No customer test messages, DNS changes or balance changes.

## CRM Emailit isolation addendum
- [x] Raw-body HMAC, event-ID deduplication and durable atomic relevant-event processing; six concurrent signed QA calls created one event; PRNM events ignored without retaining contents.
- [x] Outbound sender/message ownership and inbound recipient/conversation routing; unique reply addresses, durable administrator inbox alerts and no inbound AI implemented; genuine replies await DNS/provider configuration.
- [x] Owner-only atomic email message budgets, suspension, delivery/reputation/webhook health, per-key API analytics, resource isolation review and content-bound campaign approval.
- [x] Deployed CRM services; 38 focused tests, live transactional checks and authenticated desktop/375px email controls verified. Secret saved securely; DNS and Muse handoff documented.
- [ ] Configure dedicated Emailit callback/subscriptions and confirm saved secret match; inbound MX currently missing. Production incoming delivery remains blocked on these external settings.
- [ ] Provide verified branded webhook URL: no website proxy/alias is configured; deployed function invocation address is available in Backend → Functions, not exposed in chat.
- [ ] Review/revoke external Emailit Full Access muse key if shared; requires owner provider-side decision/action. No existing provider keys revoked.
- [ ] Genuine incoming reply and recipient delivery tests, full traffic/load verification and campaign sending workflow await verified configuration and explicit activation approval.

## Native CRM and autonomous acquisition
- [x] Implemented atomic expiring limits: visitor 10/minute, IP 50/hour, Muse key 120/minute, bulk max 100; daily/monthly AI reservations, kill switches and monitoring. Live sequential database assertions passed with test fixtures rolled back.
- [x] Implemented owner-only CRM, pipeline, contacts, tasks, notes, search, pagination and export; full CRUD verification remains pending, with services now reachable.
- [x] Implemented scoped Muse research API, key management, idempotency, OpenAPI and connection guide; activation remains off.
- [x] Implemented persistent opt-in sales chat and human inbox; activation remains off and full live conversation verification remains pending.
- [x] Verified Emailit contact access and documented capabilities; implemented consent-only sync and signed webhook handling; no marketing sends performed.
- [x] Prepared disabled lifecycle drafts/previews, prospective verified registration linking, Stripe-verified revenue sync, cost report and 25 passing focused tests; five CRM functions passed server type validation.
- [x] Checked live paid checkout evidence and unchanged shared package configuration; no prices or balances changed. Full catalog/fulfillment audit not claimed.
- [x] Wrote implementation/readiness report; release decision is NOT READY.
- [x] Restored all five CRM functions; endpoints reachable and authenticated email controls verified.
- [ ] Full CRM CRUD/human takeover and scoped Muse HTTP concurrency/load tests remain unverified; services reachable but public activation paused. No full-load throughput or cash cost claimed.
- [ ] Emailit webhook secret saved and signed QA verified; genuine provider deliveries await external callback/DNS setup. No production campaigns until explicit approval.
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

## Signup, founder trust and pricing clarity (Dec 1, 2026)
- [x] Dedicated /signup page; every public registration button points to it; referral codes and campaign tags survive email confirmation and Google/Apple sign-in. Old /login?mode=signup and /login?ref= links still work.
- [x] Homepage founder section (Derek Bowen photo, supplied copy, text number, "Start Free — 100 Waiver Credits" button to /signup).
- [x] Text-only support number (909) 272-8096 in public headers and footer.
- [x] Pricing leads with 100 free credits, then the $20 entry package, read from the shared billing configuration.
- [x] Funnel events: sign_up_started, sign_up, first_template_created, first_waiver_completed, first_credit_purchase.
- [x] 76 automated tests and desktop/375px browser checks passed; live ledger shows one 100-credit welcome grant per new account, no duplicates.
- [x] Published; the same desktop and 375px checks passed on https://www.rentalwaivers.com.
- [ ] Not exercised: a real Google/Apple registration and a real confirmed email signup (would create live accounts); long-form article and FAQ text still writes prices out by hand.

## Booking integrations (Dec 5, 2026)
- [x] Hostaway connection: new reservations email the guest a waiver (login/password-protected notification, confirmed bookings only, once per booking).
- [x] One simple Integrations tab: pick booking system, pick waiver, save, paste details.
- [ ] Not exercised: a real Hostaway account sending a real booking (needs Frank's account or a Hostaway test account).
- [ ] Other booking-system marketing pages (Lodgify, OwnerRez, etc.) still describe connections that only work through the general link or Zapier.

## Booking integrations and integration pages
- [x] Owner approved the exact database addition; applied as `drizzle/migrations/0036_guard_booking_connections.sql` and verified byte-for-byte against the reviewed script. Live private-table permissions and unchanged wallet fingerprint verified.
- [x] Deployed guarded marketplace-webhook; live invalid Hostaway/custom/signed credentials rejected. Re-ran 72 isolated database checks against today's 60-table structure, 25 handler checks and 18 integration-screen tests, all passing. See `docs/integrations/booking-connections-release.md`.
- [ ] Controlled real-provider booking and inbox verification require an approved test provider account and inbox; never test on customer bookings. Website publishing/live route verification remain pending this check; this approval applied the migration and deployed the handler only.
- [x] Independent multi-provider settings screen; 11 screen tests; desktop and 375px read-only check on the owner account (no saved connection there, so saved-details screens are covered by tests only).
- [x] Adapters with documented authentication for Hostaway, Guesty, Uplisting, Smoobu, Sharetribe and custom; Lodgify, OwnerRez and Hospitable are Zapier-only; Escapia, Streamline and TRACK are unavailable. No real provider has sent a booking.
- [x] Removed both automatic Guesty booking changes; completion-email function deployed without the write-back.
- [x] Shared capability catalog, 13 platform/guide pages plus hub with first-load HTML, sitemap (+3 URLs, none removed), corrected platform × industry and × state copy.
- [ ] Real-provider verification for each built connection; needs a live account on each provider. Inbox delivery UNVERIFIED.
- [ ] Other pages still mention integrations loosely (homepage Guesty preview, Updates history, help-centre Zapier article); reviewed but left unchanged as outside the stated pages.

## Zapier integration (2026-12-06)
- [x] API: hook subscribe/unsubscribe, completions list, template dropdown, sent-vs-draft filter (deployed, live-checked)
- [x] Instant "Waiver Completed" revision 4: owner approved Dec 6 17:37; applied as drizzle 0039 (part 1) + 0040 (part 2), SQL identical to docs/zapier; webhook-dispatch + waiverflow-api deployed; timers webhook-watchdog (id 121, hourly) and webhook-retry (id 122, body {"retry_job_id":122}) created with the schedule tools. Live on the owner account only: sent delivered in ~4 s (200, signature verified), double cancel = one event, refused first try re-sent as attempt 2 with the same event id, receipts first/repeat/unknown, credits 141 and ledger 569 unchanged. Temporary key, subscriptions and receiver removed. Evidence: docs/zapier/test-results-part3.txt.
- [ ] WAITING ON OWNER: approve part 3 (docs/zapier/migration-part3.sql, review .lovable/reviews/zapier-webhooks-part3.md). Fault found live: webhook_settle_schedule's UPDATE has no WHERE, which the live API connection rejects, so the retry timer never paused itself. Reproduced on the isolated copy with the real rule (128/7 without, 135/0 with). Timer 122 is paused by hand meanwhile (first deliveries instant; retries wait for the hourly check). After approval: apply part 3, SELECT cron.alter_job(122, active := true), confirm it pauses itself within a minute.
- [ ] Not yet verified live: a real signature (envelope.completed) and group signatures - needs the owner to sign with a subscription active.
- [x] Webhooks screen matches what works (shows a notice until delivery is switched on)
- [x] Zapier CLI project in zapier/ validated and smoke-tested against the live API
- [ ] Owner runs zapier login + link + push (needs his Zapier account)
- [ ] End-to-end: Zapier sends waiver → owner signs → exactly one completion event (needs owner)

## Account onboarding emails (Dec 11, 2026)
- [x] Dec 12: automatic new-business enrollment and retry recovery deployed; unsubscribe/suppression, no old-account backfill and membership-only shared-contact addition retained. 26 tests and desktop/375px automatic-series notice checks passed.
- [ ] Dec 12: test signup created at rentalwaivers-onboarding-test-20261212@poolrentalnearme.com; confirmed and business setup completed; automatic enrollment recorded at 06:37 UTC. First-email inbox arrival remains unverified.
- [x] Expand and activate the existing Emailit registered-user series to ten emails (Emailit running; zero historical enrollments).
- [x] Connect verified new operator setup to the series with duplicate protection and no old-account backfill; account-onboarding and setup-org deployed. Owner chose automatic enrollment Dec 12, replacing the optional checkbox.
- [x] Eight retained tests passed; live unauthorized/arbitrary-recipient/old-owner checks passed; desktop/375px setup field checked without saving.
- [ ] Publish the updated automatic-series notice and metadata-independent browser retry (awaits owner publishing).

## Account menu (Dec 12, 2026)
- [x] Group daily work, signing tools and account settings; make E-Signatures discoverable on desktop and phone without changing rollout authorization.
- [x] Verified grouped menu and signing shortcut with the real test account on desktop and 375px, including menu close/focus and CRM isolation; 18 menu/onboarding tests passed.
- [ ] Enable E-Signatures for the new test organization: waits on the owner-approved live-change review; existing organization switch unchanged.

- [x] E-Signatures switched on for every business account (owner request, Dec 12 2026); new businesses get it at setup.

- [x] Add $5 (50 credits) and $10 (100 credits) packs to checkout and pricing pages.
- [ ] $1,000 unlimited year (waivers + E-Signatures free for 365 days; AI tools still use credits): code is built and stays hidden until the database change in docs/billing/unlimited-year-migration.sql is approved and applied (54 isolated tests pass). After applying: confirm the offer shows on the credits page, then add it to the public pricing pages.
