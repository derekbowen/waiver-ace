# RentalWaivers CRM implementation and release-readiness report

## Latest status — 2026-11-29 Emailit addendum

The earlier function-availability blocker below has been resolved: all five CRM services are deployed and reachable. The later email isolation implementation passed 38 focused tests, live rolled-back database checks, six-copy concurrent signed webhook deduplication and authenticated owner email-control verification. Production incoming mail still awaits inbound DNS and a verified provider callback/secret match; sending remains suspended with zero budgets. See `emailit-production-handoff.md` for current requirements, scope limits, provider-key risks and release blockers. The historical phase-one evidence below is retained, not a statement that endpoints are still unavailable.

Date: 2026-11-29 UTC. **Release decision: NOT READY. Nothing was published or publicly activated.**

## Delivered in code and database

- Platform-owner-only CRM, separate from rental-business administrators: contacts, pipeline, notes, tasks, search, pagination, export and audit activity.
- Persistent visitor sessions, consent-based contact capture, human takeover and conversation retention/deletion controls.
- Hashed expiring scoped Muse keys; prospect-only projections, evidence, deduplication, idempotency, assigned tasks and documentation. No credit-changing, customer administration or marketing-send access.
- Atomic indexed traffic windows: 10 visitor requests/minute, 50 IP requests/hour, 120 Muse requests/key/minute, bulk maximum 100. Service checks return 429 with `Retry-After`; anonymous/unauthorized requests cannot invoke AI. Expired traffic records are removed by hourly database cleanup.
- Daily/monthly AI-credit reservations serialized against settings locks; public AI/Muse switches default off. Reservations are conservative and actual usage is tracked separately. Limits use Gateway credits, **not customer waiver credits or verified US dollars**.
- Emailit was connected and a read-only contact API check returned 200. Server-only approved documented-opt-in contact sync, suppression checks and timestamp/HMAC webhook validation were implemented. Existing transactional waiver emails were not changed.
- Disabled lifecycle drafts and consent-aware eligibility preview for onboarding, no-waiver registrations, depletion, low balance, inactivity and first/repeat purchase. This is preparation, not a production autonomous email sender.
- Prospective verified-account linking and read-only Stripe-verified purchase synchronization. Registration/payment stages are not editable through Muse. Source reporting is linked-record attribution, not a proven causal or full multi-touch attribution model.

## Verified

- Four focused test files: **25 tests passed** (CRM policy 13, purchase-credit compatibility 5, billing configuration 4, license validation 3).
- All five CRM functions passed Deno server type validation. Preview compilation reported build OK.
- Live database migration assertions accepted exactly 10 of 11 visitor-limit attempts, 50 of 51 IP-limit attempts and 120 of 121 Muse-limit attempts. Expired-row removal and denial of public limiter/budget execution passed. Test fixtures rolled back.
- These were **sequential database assertions, not concurrent HTTP load tests**. No throughput, peak concurrency or latency claims are made.
- Live inspection found inherited anonymous grants on the newly created CRM relations despite RLS; these grants were explicitly revoked. Research-key and rate/idempotency tables are not exposed to authenticated browser access.
- Live Stripe returned historical completed paid checkout evidence. Current application packages still use the shared billing configuration. No package prices, balances, wallet rules, subscriptions or iOS restrictions were changed. This does not claim a complete Stripe catalog/fulfillment audit.

## Processing-cost estimate

No new paid infrastructure was introduced. Each visitor request uses up to two atomic counter calls; each Muse request one. At 10,000 visitor requests that is up to 20,000 limiter operations, excluding session/message reads and writes. Hourly indexed expiration removes old counter windows. An open conversation polls every 15 seconds, approximately 240 requests/hour while it stays open; monitoring should measure this overhead before activation.

The configured model's observed standard rates were 0.00004 Gateway credits/input token and 0.0002/output token. A reservation for 2,000 UTF-8 input bytes and a 512-token output cap is at most **0.1824 Gateway credits** under the conservative byte estimate; 1,000 such requests reserve 182.4 credits. Actual input token counts are usually lower, but cost is not guaranteed from this illustration, model pricing can change, and existing conversation history adds input.

**Incremental database dollars and dollars per AI conversation are unverified.** The shared $50/month Lovable subscription has no owner-approved RentalWaivers allocation. A prior $0.30 infrastructure-credit assumption is illustrative only and is not a verified cash conversion. Measure database timing, usage charges and actual model usage before a dollar budget is approved. No customer waiver credits fund CRM AI.

## Blocking live verification

All five new CRM endpoints returned **404 / function not found** after their source was saved: crm-admin, crm-api, crm-chat, crm-emailit and crm-emailit-webhook. Authenticated browser testing reached the CRM screen but data calls failed. This is a Cloud function-availability blocker, not proof that the flows work. It was reported through the platform feedback tool; no claim of production deployment is made.

After availability is restored, verify authenticated CRM CRUD and isolation, real visitor persistence/lead capture, human takeover, Muse key/scope/idempotency/100-record behavior, concurrent 429 limits and `Retry-After`, concurrent daily/monthly reservations, measured load and cost, Emailit consent rejection and a signed webhook. Configure the provider webhook and its signing secret only after the endpoint is reachable.

Public AI, Muse activation, production campaign sending and autonomous lifecycle execution remain off. Full human-email delivery, advanced semantic question/objection analytics and a running autonomous campaign worker are **not claimed complete**; delivery requires separate approved activation and verified consent. No historical campaigns were sent.

Unrelated prior pending items remain unchanged: database-history deletion awaits backup confirmation; an unavailable original document awaits backup recovery; the customer login-email change awaits their confirmation; website publication and genuine new payment-delivery testing require separate approval/input.

## Handoff

- `docs/crm/openapi.json` and `/crm-openapi.json`: versioned Muse API specification.
- `docs/crm/muse-guide.md` and `/crm-muse-guide.md`: connection and scope guide.
- `docs/crm/atomic-limit-regression.sql`: reproducible database assertions with rolled-back fixtures.
- `roadmap.md`: implemented work and explicit release blockers.

The website remains unpublished; keep activation off until the live verification and load/cost report pass.