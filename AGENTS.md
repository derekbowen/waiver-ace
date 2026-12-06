# Architecture rules

- Business logo uploads use organization-admin-scoped private storage and a read-only function serving only the currently saved logo, because public buckets are disabled and guest branding requires stable image URLs.

- CRM is platform-owner scoped through its separate protected administrator allowlist, not tenant-admin roles, because rental operators must never see other customers or acquisition records.
- Muse uses hashed, expiring, scoped research keys and an explicit prospect-only projection; it has no customer, waiver, credit-changing or email-sending access.
- CRM traffic counters and AI spend reservations are atomic database operations, with indexed hourly expiration cleanup; all public activation and marketing sending remain gated independently.
- Native CRM owns consent and contacts; Emailit handles approved opt-in delivery through a server-only connector, independently of existing transactional waiver receipts.
- Cloud AI declarations live in the functions' shared directory with a function-local import map, so deployments do not depend on browser-only generated files.
- CRM registration linking uses verified account emails, and conversation deletion removes derived activity metadata, preventing unverified attribution and residual chat data.
- Shared Emailit events are raw-byte authenticated, ownership-filtered and transactionally claimed by event ID before side effects; unrelated payloads never enter CRM storage.
- Reply routes bind opaque addresses to active contact-linked conversations; inbound mail stays human-controlled and does not invoke AI or automatic replies.
- CRM email resources are explicitly registered and isolation-reviewed; independent suspension, atomic message budgets and snapshot-bound campaign approvals prevent shared-workspace sending bypasses.

- Individual and group signing share child-name fields and validation; serialize separate names alongside the existing combined name to preserve PDF/email compatibility without changing stored historical signatures.

- Server-side purchase grants use the shared purchase-credit helper and the uniquely named add_credits_internal routine; overloaded add_credits cannot be resolved by the JSON RPC API.
- Shared server billing configuration is the source for checkout, auto-recharge, and public package displays; database signup policy is covered by live transactional regression tests to prevent configuration drift.
- Database completion triggers own waiver credit deductions across every creation channel; legacy creation RPCs defer waiver charges and preserve one-time premium-tool charges, preventing unsigned billing and double charging.
- Account creation is service-only and initialization locks the profile in one transaction, purchase references are unique with wallet locks, and group signing carries a stable per-submission request ID; retries must not multiply accounts, credits, or signatures.

- Golf cart agreements use the existing template body and signature_data JSON, with a shared driver form; no new application tables are needed.
- License images use a dedicated private bucket with no client access policies; a token-validated function handles uploads and checks same-organization admin membership and signed attachment references before issuing 60-second download links. License images never enter PDFs or completion emails.
- Each additional golf cart driver signs separately through existing signing workflows; staff verifies licenses and authorization, because a signature is not identity verification.
- Waiver acknowledgments are independent template presets identifying the original waiver by title, revision and reference; no automatic two-document sequencing or linking is implied.
- Auto-recharge uses the latest deduction as its Stripe idempotency key and is checked during wallet refresh; concurrent workers cannot double-charge one balance-depletion cycle.
- Signed PDF creation uses one shared Unicode multipage renderer and immutable evidence-addressed storage versions; transactional finalization records reconstruction separately and ordinary downloads only authorize existing files, so concurrent requests cannot overwrite signed evidence.
- Completion email identities derive from the recorded signature and recipient; group email matching trims and lowercases both sides to match database normalization. Provider idempotency plus persistent sent logs prevent repeated requests from redelivering, while failures must not be counted as successful confirmations.
- Completion receipts are atomically queued once per identity using the managed wake-on-enqueue worker; retry schedules must disarm after drain, so idle operations never require permanent polling.
- Reliability maintenance is service-only across organizations and otherwise same-organization-admin scoped; explicit waiver IDs are required for reconstruction to prevent accidental bulk replacement.
- Original PDFs have immutable, separately observed hash manifests; integrity audits compare complete extracted legal text and embedded snapshots, so a canonical producer label alone is never proof of completeness.
- Automatic lifecycle notices use a stored prospective boundary and atomic per-waiver queue identities; hourly checks and 24-hour spacing prevent historical replay and duplicate reminders.
- The indoor playground page's text lives in src/lib/indoor-playground-content.ts and a Vite plugin bakes it into that route's first-load HTML; edit content there so visitors and crawlers see the same page.
- /signup and /login render the same page and the URL decides the form; public registration buttons link to /signup so cold visitors never land on sign-in.
- Campaign tags and referral codes persist in localStorage via src/lib/signup-attribution.ts, because email confirmation and OAuth lose the URL and sessionStorage.
- Public contact details and founder name come from src/lib/support-contact.ts; the support line is text-only.
- Password recovery is observed by a startup subscription before React imports, bound to the same session/user for one hour and validated through getUser; explicit callback errors override remembered state without signing out, and only SDK recovery events grant UI state because URL flags and ordinary sessions are not reset authorization.
- Hostaway bookings authenticate with the organization's webhook secret as the HTTP Basic password, because Hostaway neither signs webhooks nor sends custom headers; ignored events return 200 so Hostaway does not disable the webhook.
- src/lib/integration-catalog.ts is the single source for booking-system capabilities; the settings screen, public integration pages, their first-load HTML and the sitemap read it, so marketing cannot promise an unbuilt feature.
- Every booking notice goes through marketplace-webhook/flow.ts; waivers are created only by the create_integration_waiver database routine and results recorded only by finish_integration_booking, both fenced by the claim's ownership number, so retries, concurrent deliveries and overtaken workers cannot duplicate a waiver.
- Each provider authenticates with its documented scheme in marketplace-webhook (Basic, Svix signature, Uplisting HMAC, URL key, shared header); provider keys live in the service-only integration_secrets table and nothing is ever written back to a provider.
- Integration settings load and save one marketplace_integrations row per platform by id, never by upsert or limit(1), so one provider's save cannot overwrite another's.
- AI waiver generations are claimed, charged and refunded only by the begin/finish_ai_waiver_generation database routines keyed by a browser request id; the ai-waiver-builder function hides the feature when they are absent, so a retry, double-click or failed draft can never cost credits twice.
- E-signature requests change state only through the esign_* database routines; credits are held at send (esign_hold) and returned once (esign_release), so existing charges are untouched and retries cannot repeat.
- E-signature field boxes are fractions of the displayed page from top-left; supabase/functions/esign/policy.ts holds its price and limits.
- The standard API and Agent Access send signing invitations only by calling send-signing-email with an explicit service Authorization header and the organization they verified; neither talks to an email provider itself, and the API accepts only templates and waivers owned by the key's organization.
- Server code awaits every database write, including usage timestamps: an un-awaited query builder never runs.
