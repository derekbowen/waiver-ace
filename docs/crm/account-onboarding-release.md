# Registered-user onboarding

Emailit automation RW-02 is running with ten connected email steps, verified Dec 11, 2026. Its configuration is recorded in registered-user-onboarding.json. The existing six emails are followed by four existing RentalWaivers educational templates: QR codes, smoother check-in, signatures before delivery and reviewing rental agreements. Emails are scheduled on days 0, 4, 11, 25, 39, 53, 60, 67, 74 and 81 from enrollment. No automatic long-term newsletter transfer or unimplemented lifecycle-tag branching remains. Sending is marketing-type, with unsubscribe handling; tracking is disabled.

## App enrollment

The owner chose automatic enrollment on December 12, 2026. New business owners see a getting-started-series notice during initial business setup in Settings, not an optional checkbox. Only verified accounts created on or after the prospective boundary in _shared/account-onboarding.ts are eligible. setup-org records the automatic enrollment basis and organization identity in service-owned auth app_metadata, then calls account-onboarding as the signed-in operator. That function verifies the authenticated identity, its organization and its administrator role, checks local suppression, and creates the Emailit contact with only the Registered Users audience. The browser cannot supply a recipient or an organization. Enrollment retries on a later profile load/sign-in even if the initial setup failed before recording metadata; successful and terminal outcomes remain preserved on setup retries.

Provider contact creation is workspace-unique and atomic, and success requires the Registered Users membership to be present. Duplicate creation with an already subscribed Registered Users membership records already_enrolled. For an existing contact whose email matches the verified operator, Emailit's bulk add-to-audience operation adds only the Registered Users membership and preserves existing memberships, opt-outs, contact fields and tags. A subsequent read verifies that enrollment succeeded. Subscriber creation is deliberately not used for retries because Emailit documents that it resubscribes opted-out memberships. Globally unsubscribed, onboarding-unsubscribed or locally suppressed addresses are not enrolled. No PRNM audience, CRM emergency control or message budget setting was changed. Existing welcome messages and waiver receipts are unchanged.

## Checks

- Fourteen enrollment tests and twelve signup/confirmation regressions passed (26 total): automatic preparation, prospective boundary, verified business identity, preserved terminal outcomes, suppression, isolated contact creation, skipped-audience failures, existing-contact membership-only addition, opted-out protection, retryable failures and ten-email graph/timing.
- The deployed function returns 401 signed out, 200/ineligible for the existing owner account and 400 for recipient injection; no emails were sent by these checks.
- Owner Settings was checked on desktop and 375px with a read-only mocked no-organization profile; the automatic-series notice is visible with no checkbox, overflow or page errors. No owner account was changed.
- Emailit reported running after activation, zero subscribers in Registered Users before activation, and zero run/email counters after the checks.
- Latest app check: build OK.

## Pending

The automatic-enrollment functions are deployed; the updated notice/retry behavior needs website publishing. A real public signup was created at the owner-approved catch-all alias rentalwaivers-onboarding-test-20261212@poolrentalnearme.com and showed the required confirmation screen with no session. Completing business setup, first enrollment and inbox delivery await the owner opening that confirmation link. Do not auto-confirm the test account. The schedule and four extra-template choices are implementation choices; all message text comes from the owner's existing Emailit templates.
