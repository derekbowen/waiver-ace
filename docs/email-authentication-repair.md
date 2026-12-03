# Scoped email authentication repair — December 3, 2026

## Changes
- Signup now retains a “Check your email” screen showing the submitted address, inbox/spam instructions, a change-email option, a 60-second resend cooldown and persistent resend feedback. Unconfirmed password sign-in uses the same screen.
- All six existing managed authentication templates use text branding instead of the broken legacy image. Signup copy no longer claims that an account is only created after confirmation. Action URLs and tokens are unchanged.
- Recovery events are captured early by the existing authentication provider. A token-free, one-hour UI marker binds recovery to the same user/session across refresh. The reset screen validates the user with the authentication server. Ordinary signed-in sessions and arbitrary URL flags do not open the form. Password submission remains password-only on this recovery page; the authentication server enforces the final permission.
- No DNS, sender configuration, verification settings, customer identities, balances, prices or campaigns were changed.

## Verification
- Reproduced the refresh problem: the new stripped-hash recovery regression failed before the repair and passed after it.
- 28 tests passed across Login, ResetPassword, password-recovery, public-signup-and-pricing, signup-attribution and funnel-tracking tests.
- Desktop and 375px browser checks passed for signup confirmation, disabled resend, email correction and signed-out reset rejection; no page errors observed.
- Simulated provider recovery passed through SDK initialization, recovery event, page refresh, password update and dashboard navigation. No live account was created or changed, and no customer was sent a test email.
- Email domain setup reports active and queue healthy. Three recent signup log entries were API-accepted. These are not proof of inbox placement. Two earlier permanently failed emails were reported by the health check; no historical messages were replayed.
- Received-message SPF/DKIM/DMARC headers and controlled Yahoo/Outlook inbox access were unavailable. The delivery issue therefore remains unverified, not declared resolved.

## Deployment
- **Deployed:** the existing authentication email handler and all six repaired templates.
- **Awaiting publication:** website confirmation and password-reset changes.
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