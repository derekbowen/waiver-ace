# RentalWaivers Emailit isolation — production handoff

Updated 2026-11-29 UTC. **Email suspended; incoming disabled; campaigns not activated; website not published.**

## Verified implementation

- All five CRM functions are deployed and reachable; the previous 404 blocker is resolved.
- Webhook HMAC-SHA256 is verified against exact raw bytes and a 300-second timestamp window before JSON parsing. Full provider-issued `whsec_` secret is used.
- The documented `event_id` is the deduplication key. An atomic transaction/advisory lock claims it before side effects. Relevant recording failures return retryable errors, not successful acknowledgements.
- Outbound processing requires both a stored RentalWaivers outbound provider-message ID and its exact sender/recipient. Only the verified `rentalwaivers.com` sender domain is accepted; PRNM domains and unregistered message IDs are ignored.
- Incoming routing uses `reply-<48 hex characters>@inbound.rentalwaivers.com`, stored against an active contact-linked conversation. The customer's sender domain is not used to decide ownership; sender addresses are not identity verification. Related `In-Reply-To` headers cannot map to a different stored conversation.
- Unknown addresses and unrelated PRNM events are ignored with HTTP 200 before any provider body retrieval. No unrelated subjects, addresses, IDs or bodies enter CRM storage. Only a count of intentionally ignored events is retained.
- Related incoming mail is fetched only after route/configuration checks, stored as plain text and associated with its CRM contact/conversation. Administrators receive persistent inbox alerts; the conversation switches to human control. No inbound AI calls, auto-replies, HTML rendering or attachment downloads are implemented.
- CRM email controls have atomic daily/monthly **message-count budgets**, zero by default, independent emergency suspension, delivery/bounce/complaint monitoring, webhook signature/configuration health, unread incoming inbox and per-key API analytics. Provider cash-spending budgets are not claimed.
- Campaign approval is manual and stored with a SHA-256 content fingerprint; editing campaign content/name/provider linkage invalidates approval. Approval does not execute a campaign.
- Emailit lists exposed through CRM include only registered RentalWaivers resources. Membership/automation isolation review is required before approved opt-in sync. Shared-contact conflicts require provider-side ownership review instead of overwriting PRNM contacts.

## Current setup status

| Requirement | Status |
|---|---|
| RentalWaivers sender domain | Verified by Emailit; SPF, DKIM and return path OK |
| Incoming DNS | Missing/invalid: Emailit reported `ENOTFOUND inbound.rentalwaivers.com` |
| Webhook signing secret | `EMAILIT_CRM_WEBHOOK_SECRET` saved securely |
| Signed endpoint QA | Passed; six concurrent copies created one event, invalid HMAC returned 401 |
| Provider webhook URL/subscriptions/secret match | Not verified/configured in Emailit |
| Genuine incoming reply | Not tested; requires DNS/provider configuration |
| Budgets | Daily 0; monthly 0 |
| Email operations | Suspended |
| Automated campaigns | Disabled; no sends performed |

The existing Emailit workspace has multiple Full Access keys, including one named `muse`, as reported by the owner. Our server-only credential is never exposed through Muse, browser responses or documentation. **CRM restrictions cannot revoke or constrain another existing Emailit Full Access key.** Review/revoke that key in Emailit if it was shared externally; no key was revoked here.

## Production webhook endpoint

The deployed callback is the Lovable Cloud function named **crm-emailit-webhook**. Open the project's Backend → Functions and copy that function's HTTPS invocation address into the dedicated RentalWaivers Emailit webhook. It is deployed and reachable; do not use an invented `/api/...` website address. A branded same-origin webhook alias has not been configured or verified, so no such URL is claimed.

The concrete backend invocation address is not reproduced in this document. The handoff of a branded public URL remains pending an actual configured proxy/alias; backend invocation details are available in the project's Backend view.

Configure one dedicated webhook subscribed to at least:

`email.received`, `email.accepted`, `email.delivered`, `email.attempted`, `email.bounced`, `email.failed`, `email.rejected`, `email.suppressed`, `email.complained`, `email.loaded`, `email.clicked`, `email.canceled`, `email.held`.

Do not set an all-events sender-domain filter that prevents customers' incoming replies from reaching the endpoint. Application filtering independently validates incoming recipients and outbound senders/message ownership. Optional provider payload filters are supplementary, not the security boundary.

The saved signing secret must match that dedicated provider webhook's full secret exactly. CRM → Integrations → Emailit → Check connection verifies provider callback configuration, subscription essentials and secret equality without exposing the secret. A successful local signed QA call alone cannot satisfy the separate provider-configuration gate.

## Secrets

- `EMAILIT_CRM_WEBHOOK_SECRET`: provider-issued full `whsec_` secret, already saved securely; never paste it into chat or Muse.
- Emailit connector credential and managed gateway key: already server-only through the linked connection; do not supply them to external agents.
- No additional AI or inbound secret is requested. Opaque conversation reply addresses are generated and stored internally.

## Required inbound DNS

Emailit requires the verified **rentalwaivers.com** domain with its default inbound subdomain.

| Field | Value |
|---|---|
| Type | MX |
| Name/host | inbound, or inbound.rentalwaivers.com if the DNS provider requires a full name |
| Mail server | inbound.emailitmail.com |
| Priority | 10 |
| TTL | Auto/provider default |

Add only the inbound subdomain record. **Do not alter root-domain MX records** or PRNM DNS. Remove conflicting inbound CNAME/MX entries only after verifying they are not in use. Emailit → Email API → Domains → rentalwaivers.com → DNS Setup → Check DNS must show inbound OK. DNS changes were not made by this implementation.

No separate SPF/DKIM change is needed for replying customers to reach this inbound MX; outbound SPF/DKIM already passed Emailit's verification. The subdomain must be exactly inbound.rentalwaivers.com, not inbound.notify.rentalwaivers.com.

## Costs and budget limitations

Official Emailit documentation says an API email costs 1 provider credit per recipient, an inbound receipt 1 credit, campaign delivery 2 credits per recipient and an automation run 3 credits. These are **Emailit credits, not RentalWaivers waiver credits or verified dollars**. Existing plan cash rates have not been independently audited.

Publishing the inbound MX enables Emailit to receive/charge for mail independently of the app processing switch. App budgets stop CRM processing/sending reservations but cannot prevent Emailit mailbox receipt charges, unrelated workspace sends or other Full Access keys. If unexpected provider receipt traffic occurs, use provider-side suspension/controls and review DNS; the application switch alone is not a guaranteed provider spending cap.

Incoming replies do not invoke AI. An open admin email panel polls two requests every 15 seconds (approximately 480 reads/hour while open). API usage is aggregated by key/day and removed after 90 days using the existing hourly CRM cleanup; no new paid infrastructure or more-frequent job was added.

## Verification evidence

- **38 focused tests passed**, including 13 new email isolation/signature/durability/budget tests.
- Live rolled-back database checks passed: stable unique conversation addresses, Gmail-origin replies mapped to the contact/conversation, duplicate notifications prevented, PRNM contents not stored, daily/monthly exact boundaries and suspension denial; campaign content changes invalidated approval.
- Six simultaneous signed QA webhook calls returned 200 and produced exactly **one** event. An unrelated signed PRNM outbound event and unrelated incoming event returned 200 with ignored counts, with **zero** unrelated event rows. Invalid HMAC returned 401. Temporary fixtures were removed; no email was sent.
- Authenticated owner UI: email controls loaded, budget changes persisted across reload and were restored to zero, premature activation was blocked, connected Emailit status was verified, desktop and 375px layouts had no horizontal overflow and no page errors.
- These are synthetic signed QA fixtures, not actual Emailit-originated delivery or a full high-load email benchmark. Genuine incoming handling, provider outage retry behavior and real recipient delivery remain unverified pending external configuration.

## Approval checklist

1. Configure the dedicated callback and verify the saved secret matches.
2. Add/check inbound MX and verify provider DNS status.
3. Review provider Full Access keys and RentalWaivers audience/automation dependencies.
4. Set reviewed message budgets; explicitly approve email enablement only after configuration checks pass.
5. Send one legitimate test reply to a CRM conversation's issued address; verify inbox, contact association, one alert and no AI/auto-reply.
6. Keep campaigns disabled until separate explicit owner approval and a verified sending workflow exists.

Muse handoff: `/crm-openapi.json`, `/crm-muse-guide.md`, and `docs/crm/muse-guide.md`. Muse has research/draft permissions only; no Emailit credential or direct sending endpoint is provided.