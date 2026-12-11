# Registered-user onboarding

Emailit automation RW-02 is running with ten connected email steps, verified Dec 11, 2026. Its configuration is recorded in registered-user-onboarding.json. The existing six emails are followed by four existing RentalWaivers educational templates: QR codes, smoother check-in, signatures before delivery and reviewing rental agreements. Emails are scheduled on days 0, 4, 11, 25, 39, 53, 60, 67, 74 and 81 from enrollment. No automatic long-term newsletter transfer or unimplemented lifecycle-tag branching remains. Sending is marketing-type, with unsubscribe handling; tracking is disabled.

## App enrollment

New operators may choose the optional, unchecked ten-email-series checkbox during initial business setup in Settings. Only verified accounts created on or after the prospective boundary in _shared/account-onboarding.ts are eligible. setup-org records consent and organization identity in service-owned auth app_metadata, then calls account-onboarding as the signed-in operator. That function verifies the authenticated identity, its organization and its administrator role, checks local suppression, and creates the Emailit contact with only the Registered Users audience. The browser cannot supply a recipient or an organization. A pending enrollment is retried on a later profile load/sign-in; successful and terminal outcomes are stored in service-owned metadata.

Provider contact creation is workspace-unique and atomic. Duplicate creation with an already subscribed Registered Users membership records already_enrolled. Contacts already present elsewhere in the shared workspace, including newsletter-only contacts, are not rewritten, resubscribed, or automatically linked: they receive contact_review_required and need owner review in Emailit. Globally unsubscribed or locally suppressed addresses are never enrolled. No PRNM resources or CRM emergency/budget settings were changed. Existing welcome messages and waiver receipts are unchanged.

## Checks

- Eight Vitest tests passed: required verified identity and consent, prospective boundary, suppression, isolated contact creation, repeated creation, shared/opted-out contact protection, retryable failures, ten-email graph/timing and unsubscribe-aware configuration.
- The deployed function returns 401 signed out, 200/ineligible for the existing owner account and 400 for recipient injection; no emails were sent by these checks.
- Owner Settings was checked on desktop and 375px with a read-only mocked no-organization profile; checkbox starts unchecked and can be selected/cleared, no overflow or page errors. No account was created or saved.
- Emailit reported running after activation, zero subscribers in Registered Users before activation, and zero run/email counters after the checks.
- Latest app check: build OK.

## Pending

The updated checkbox/retry behavior needs website publishing. Actual registration, email confirmation, opted-in business setup, successful first enrollment and inbox delivery have not been exercised end to end. The schedule and four extra-template choices are implementation choices; all message text comes from the owner's existing Emailit templates.
