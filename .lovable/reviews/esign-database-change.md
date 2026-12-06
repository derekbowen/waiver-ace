# E-Signatures — database change for your approval

Approved by the owner and applied Dec 6, 2026 as `0038_esign_requests.sql`. Private PDF storage is installed and draft creation is enabled only for the owner's organization. Sending remains disabled. See `docs/esign/release-check.md` for live verification.

## What it adds (nothing existing is changed)

- A per-account on/off switch for E-Signatures (off for everyone until switched on — yours first).
- Storage for signature requests, their recipients (up to 3), the fields placed on the document, private signing links, an activity trail and an email-sent register.
- The rules for money, enforced inside the database:
  - **Sending** needs 5 credits available and **holds** them (they leave the spendable balance, so they can't be spent on anything else).
  - **Everyone signed** → the 5 held credits are kept. No second deduction.
  - **Declined, voided or expired** → the 5 credits are returned, exactly once.
  - Drafts are free. A balance can never go below zero from sending.
- Limits against abuse: 25 unfinished drafts, 50 open requests, 20 sends per hour and 100 per day, per account.
- Once sent, the document, recipients and field positions are locked. A completed file can never be replaced.
- Staff can only *read* their own account's requests. Signing links are never readable by any signed-in user.

No existing balance, price, ledger row, waiver, or waiver charge is touched. Existing waiver pricing stays 1 credit; standalone document upload stays 2 credits.

## One judgement call to know about

"Held" credits are taken out of the balance at send and shown in the credit history as *held* (returned later if the request doesn't complete). I chose this over a separate "reserved" counter because every existing charge (waivers, QR signs, AI tools) already checks the one balance — so held credits are automatically unspendable everywhere without rewriting any existing billing.

## Evidence

- Exact change: `docs/esign/migration.sql` · Undo: `docs/esign/rollback.sql` · Results: `docs/esign/test-results.txt`
- **111 of 111 checks passed** on a throwaway copy of the real database structure (61 tables, 18 triggers, 96 access rules, no customer data). Highlights:
  - 30 simultaneous sends of one request → credits held once.
  - Two requests racing for the last 5 credits → one sent, balance 0, never negative; existing QR charge then correctly refuses.
  - Last signature submitted 20 times at once → completed once, charged once.
  - 15 declines + 15 voids at once → 5 credits returned once.
  - Expired requests return credits once; a second sweep returns nothing.
  - Another account cannot read, overwrite, void or attach documents to a request; visitors and staff cannot call the money routines directly.
  - Deleting an account that has open requests still works.
- Undo: step 1 switches the feature off instantly and deletes nothing (open requests can still finish, so no credit is stranded). Removing the tables is refused while any credits are held. The credit history is kept so a hold or return can never repeat if the change is applied again — tested by removing and re-applying.

## Also needed with approval (not created yet)

- A private file area for uploaded PDFs with no direct browser access.
- Switching E-Signatures on for your account only.

## Not in this change

Recipient signing page, the final signed PDF + certificate, the six emails and delivery/bounce status, API and webhook events, and public marketing pages. Sending stays switched off until those are built and tested.
