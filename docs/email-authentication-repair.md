# Scoped email authentication repair — December 3, 2026

## Changes
- Signup now retains a “Check your email” screen showing the submitted address, inbox/spam instructions, a change-email option, a 60-second resend cooldown and persistent resend feedback. Unconfirmed password sign-in uses the same screen.
- All six existing managed authentication templates use text branding instead of the broken legacy image. Signup copy no longer claims that an account is only created after confirmation. Action URLs and tokens are unchanged.
- Google and Apple buttons now remain available on both signup confirmation and unconfirmed-password-login panels, using the unchanged OAuth handlers and redirect URLs.
- Recovery events are captured by a startup subscription before React imports and mounts. A token-free, one-hour UI marker binds recovery to the same user/session across refresh. Explicit callback errors in either query or fragment override the marker, close the form, clear stale recovery state and prevent password updates without signing out the existing account. The screen also handles failed links opened in the same tab without a full reload. User identity is checked with the authentication server before showing the form and again before submission. Ordinary signed-in sessions and arbitrary URL flags do not open the form; the authentication server remains the final authority.
- No DNS, sender configuration, verification settings, customer identities, balances, prices or campaigns were changed.

## Verification
- Reproduced the refresh problem: the new stripped-hash recovery regression failed before the repair and passed after it.
- 35 focused tests passed across Login, ResetPassword, password-recovery, password-recovery-sdk, public-signup-and-pricing, signup-attribution and funnel-tracking tests. The installed SDK regression uses a simulated provider, captures recovery before React mounts, reloads the recovery state module and reinitializes the SDK to prove persistence without in-memory state.
- Desktop and 375px browser checks passed for signup confirmation, disabled resend, email correction and signed-out reset rejection; no page errors observed.
- Simulated provider recovery passed through SDK initialization, recovery event, page refresh, failed query/fragment rejection over a still-signed-in recovery account, a fresh recovery link, password update and dashboard navigation. Desktop and 375px confirmation panels retained Google and Apple options after both signup and unconfirmed password login. No live account was created or changed, and no customer was sent a test email.
- Email domain setup reports active and queue healthy. Three recent signup log entries were API-accepted. These are not proof of inbox placement. Two earlier permanently failed emails were reported by the health check; no historical messages were replayed.
- Received-message SPF/DKIM/DMARC headers and controlled Yahoo/Outlook inbox access were unavailable. The delivery issue therefore remains unverified, not declared resolved.

## Deployment
- **Deployed:** the existing authentication email handler and all six repaired templates.
- **Published and verified:** scoped website patch `7b2fa0b`. Production `/signup` returned HTTP 200 on desktop and 375px mobile; simulated signup showed both Google and Apple actions on the confirmation panel, and failed recovery links showed rejection without the password form. Zero page errors observed. No real registration, customer update or email send was performed by these production checks.
- **Rollback:** previous website source retained in commit `470ec7baa614d3c49023f9c3fe7b3a2f116b06d2`; no prior versions were overwritten or removed. Email templates and their verification URLs were unchanged by this follow-up patch.
- **Blocked on owner test:** genuine inbox delivery, email-link verification, subsequent password login and password recovery. No new paid service is required.

## Phone test after publication
1. Open a private browser tab at https://www.rentalwaivers.com/signup. Use a new Yahoo or Outlook address you control, not a customer's email.
2. Create the account. Confirm the page retains your address and the resend countdown. Check both inbox and spam/junk; note delivery delay and placement. The email should display Rental Waivers text branding with no broken logo.
3. Open the confirmation link. Complete business setup and confirm that the dashboard shows the existing 100-credit welcome allocation.
4. Sign out and visit https://www.rentalwaivers.com/login. Sign in using that email and password; confirm dashboard access.
5. Sign out, visit https://www.rentalwaivers.com/forgot-password, and request a reset for the same test address. Open the received link, refresh the reset page, and confirm the new-password form remains available.
6. Save a new password, sign out and sign back in using it. Record any error wording and which step failed.
7. If delivery fails, share the received message's authentication results (SPF/DKIM/DMARC and delivery timestamps) if available, not its confirmation link, reset link, password or tokens. Without a received message, inbox filtering cannot be established from an API success log.

## Modified files
- src/pages/Login.tsx and Login.test.tsx
- src/pages/ResetPassword.tsx and ResetPassword.test.tsx
- src/contexts/AuthContext.tsx
- src/lib/password-recovery.ts and password-recovery.test.ts
- supabase/functions/_shared/email-templates/{signup,recovery,magic-link,invite,reauthentication,email-change}.tsx
- AGENTS.md, roadmap.md and this report