# Rental Waivers — Zapier reviewer notes

## Paste into Reviewer Notes

Rental Waivers is digital liability waiver and mobile check-in software for rental businesses and activity venues. Website: https://www.rentalwaivers.com.

Reviewer application account: integration-testing@zapier.com. Its organization is named **Zapier Review**. Enter the current reviewer password separately in Zapier's secure Test Account password field; it is deliberately not included in these notes.

Authentication uses a regular Rental Waivers API key beginning with `wf_`, created in Settings → API Keys inside the reviewer account. Agent Access keys beginning with `rwa_` are not supported by this integration. A successful connection test returns the organization name. Confirm it is **Zapier Review**, not **Jed**. Enter the key only in Zapier's secure connection window, never in reviewer notes.

### Test the integration

1. **Send Waiver:** select an active waiver template from the dropdown and use an inbox you control as Signer Email. Set an optional booking reference such as `ZAPIER-REVIEW-1`. This sends an invitation and returns the waiver ID and signing URL. Sending a standard waiver does not itself deduct a waiver credit.
2. **Find Waiver:** map the ID returned by Send Waiver into Waiver ID. It retrieves that same waiver's status.
3. **New Waiver Sent:** use the reviewer connection and send a fresh waiver. The polling trigger returns sent waivers, not drafts. A new account with no sent waivers can have no samples despite valid authentication.
4. **Waiver Completed:** enable the instant-trigger Zap before signing a fresh waiver through its signing URL. Complete the waiver in a private browser window to avoid a different signed-in account interfering. Group waivers trigger separately for each signer.

Use only reviewer-owned data and approved test inboxes. Do not create a loop that repeatedly sends waivers in response to its own output. Keep review Zaps on as required during review, without touching unrelated customer Zaps.

### ID-field warning explanation

`booking_id` is the customer's external reservation or order reference, not a Rental Waivers resource. Rental Waivers cannot provide a dropdown of another booking system's records. Users map this optional value from their booking trigger or enter it directly.

`waiver_id` in Find Waiver is mapped from Send Waiver, New Waiver Sent, or Waiver Completed. It identifies the exact waiver to retrieve and can also be entered directly. If the validator flags its lack of a dropdown, this is the intended mapping workflow.

### PDF e-signature API boundary

The separate PDF Signature Requests REST API supports upload, recipients, field positioning, send, signer links, status, signed PDF, audit record, cancellation, reminders and templates. It uses the same regular `wf_` API-key authentication. These PDF operations are **not** additional actions or triggers in the current Zapier integration. PDF e-signatures remain account-gated; their availability on Zapier Review has not been verified. Do not present standard-waiver Zapier test results as PDF e-signature tests.

## Setup checklist — not part of the reviewer notes

- Open the existing Rental Waivers integration in the Zapier developer account; do not create a duplicate integration.
- Sign into Rental Waivers as the reviewer, create a fresh API key, and paste it directly into Zapier's new connection window. Replace any key previously exposed in chat.
- Test authentication and confirm **Zapier Review**. If the label is unhelpful, verify the connection's test response before selecting it; do not guess which numbered connection is the reviewer.
- The authentication connection-label expression is `{{organization}}`.
- Select the verified reviewer connection in each relevant Zap step, rather than Jed. Test before enabling a sending Zap.
- In integration Settings, upload the attached 512×512 RGBA PNG and save.
- Paste the reviewer notes above into Test Account / Reviewer Notes; enter the current password separately and securely.
- Re-run validation. Domain-matching administrators and three distinct users with live Zaps are separate publishing requirements and are not satisfied by an icon or notes upload.

Prepared December 10, 2026. Connection creation, icon upload and reviewer-note submission have not been performed: authenticated Zapier developer access is unavailable in this environment.