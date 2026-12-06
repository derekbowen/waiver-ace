# Instant "Waiver Completed" — revision 3 for your approval

**Not applied.** The live database is unchanged.

## Why there is a revision 3

You approved revision 2 and I tried to apply it exactly as written. The platform refused it before anything ran: revision 2 started the delivery worker using a stored system key, and changes written by me are not allowed to read stored keys. Nothing was applied — I checked afterwards: no new table, routine, trigger or column exists.

## The one thing that changed

Only step 3, "start the delivery worker". Everything else is word-for-word revision 2.

- **Before (revision 2):** the database called the worker using the stored system key.
- **Now (revision 3):** the database makes its own random wake token when the change is applied and sends that instead. The worker asks the database "is this the token?" and gets only yes or no.
- The token lives in a table nobody can read: not a guest, not a signed-in customer, not even the server key. It is never written into a file or a log, and I never see it.
- The token can do one thing only: start the worker, which delivers whatever is already waiting. It cannot read waivers, change credits or send anything new.
- Undo removes the token, so the worker refuses every wake while the change is undone. Re-applying makes a fresh token and resumes waiting deliveries, as in revision 2.
- The worker still also accepts a trusted server credential, as it does today.

## Evidence for revision 3

- **129 of 129 database checks passed** on a throwaway copy of today's real structure (68 tables, no customer data): the 116 from revision 2 plus 13 new ones for the token (nobody can read it or try guesses, real token accepted, wrong/empty/missing refused, every start request carries it and no system key, undo disables it, re-apply renews it, running twice keeps it, the change never touches the secret store).
- The test copy has **no secret store at all**, so the change is proven not to need one.
- 6 delivery-worker checks passed.
- Exact change: `docs/zapier/migration.sql` · Undo: `docs/zapier/rollback.sql` · Results: `docs/zapier/test-results.txt`

## Still not proven until it is live

- The worker's token check has not run against the live system (it needs the change applied). Right after applying I will complete one waiver on your own account from the dashboard, the API and Agent Access and confirm exactly one event each.
- Real delivery into Zapier is proven only by your own test: Zapier sends a waiver → you sign → one run.

---

# Carried over unchanged from revision 2

## What changed since the version you paused

### 1. Signing no longer coordinates with the scheduler

The earlier version, while a guest's signature was being saved, took a system-wide lock and switched a scheduled job on. I tested that version properly this time: a slow signature at one business **did** hold up a guest at a different business. That is fixed.

Now, while a guest signs, the change does only this: store the event, queue the notification, and leave a "start the delivery worker" note that is sent after the signature is saved. It never reads, writes or locks the scheduler. The delivery worker (separate from signing) switches the once-a-minute retry on while something is waiting and off when the queue is empty.

One extra guard: if the event store itself is ever locked by something else, signing waits at most 2 seconds and then goes through without that one notification. Without the guard the guest would wait as long as the lock lasts. This is a judgement call — tell me if you would rather signing wait.

### 2. Waiting notifications resume by themselves after undo / re-apply

Applying the change (first time, or again after an undo) now ends by restoring the schedule and starting the worker. Anything that was waiting is delivered without a new waiver having to be signed. A notification that was between retries keeps its place; one that was mid-send when the undo happened is sent again with the same event ID.

### 3. A backstop that does not depend on signing

Because signing no longer touches the scheduler, something else must catch a lost "start the worker" note. That is one permanent hourly check: **24 light lookups a day**. The once-a-minute retry still exists only while something is waiting (up to 1,440 a day during a receiver outage, zero otherwise).

### 4. Receiver accepted, but its answer was lost

No system can know whether a receiver got a message when the answer never arrives, so the notification has to be sent again. What matters is that the second copy does no harm:

- It is the **same event**: same event ID, byte-identical content, same signature. No second event or second queue entry is ever created.
- **Zapier does not remove repeats on instant triggers** (Zapier's own help page says so). So the Zapier app (now version 1.2.0) confirms each notification with Rental Waivers before running the Zap. The first confirmation runs the Zap and closes the delivery on our side, so in most cases the second copy is never sent at all. If a second copy does arrive, Zapier is told "repeat" and nothing runs.
- If the confirmation cannot be made (our API unreachable), the Zap runs rather than being dropped. So a double run needs two failures at once: a lost answer **and** a failed confirmation.
- Other receivers (plain webhooks) get the event ID in the `X-Webhook-Id` and `Idempotency-Key` headers and are expected to ignore an ID they have already processed.

## Unchanged from before

One event per waiver status, enforced by the database; one event per person on group waivers; drafts never fire; six delivery attempts (1 min, 5 min, 30 min, 2 h, 6 h); a deleted Zap switches its connection off; nothing is callable from a browser; no wallet, ledger, price or existing routine is read or changed. Events are stored only when someone is listening at that moment. Waivers signed while the change is rolled back are not announced afterwards.

## Evidence

- Exact change: `docs/zapier/migration.sql` · Undo: `docs/zapier/rollback.sql` · Results: `docs/zapier/test-results.txt` · Re-runnable: `scripts/test-webhook-migration.sh`
- **116 of 116 database checks passed** on a throwaway copy of the real structure (no customer data), using the real signing routines. New checks:
  - Scheduler locked by another session → the guest signs in under 1.5 seconds and the event is queued.
  - A signature held open for 5 seconds at one business → a guest at another business signs immediately. *(The previous version fails this check: "blocked".)*
  - Event store locked for 7 seconds → the signature goes through within the 2-second limit, completed and charged as normal.
  - Undo with four notifications waiting (two due, one between retries, one mid-send) → all four kept exactly; re-apply with **no new waiver** → worker started, the two due ones handed out once and delivered, the retry keeps its attempt number and time, the interrupted one is re-sent as attempt 2 with the same event ID, and the once-a-minute schedule removes itself when done.
  - Re-apply with the network down → still succeeds; the next once-a-minute check starts the worker. Re-apply with nothing waiting → stays quiet.
  - A lost "start the worker" note → recovered by the hourly check.
  - Lost answer, ordinary receiver → two sends, one event ID, identical content, processed once, delivery closed once.
  - Lost answer, Zapier → confirmation closes the delivery; the worker's late "no answer" is discarded; never sent a second time. In the other order, the planned retry is cancelled. 30 copies confirmed at the same instant → exactly one runs.
  - Another account's key cannot confirm or learn about an event.
- 6 delivery-worker checks and 7 Zapier-app checks passed (both include the lost-answer case).

## Not proven yet

- The scheduler, HTTP sender and secret store are stand-ins in the test copy. Real delivery to Zapier is proven only by the live test after approval.
- The confirmation step has not been called with a real key, because it needs this change applied. Until then the Zapier app simply runs the Zap.
- The Zapier app must be re-uploaded as version 1.2.0 for the repeat protection to apply.

## After approval

1. Apply the change exactly as written here.
2. I create a test connection on your account, complete one waiver from the dashboard, the API and Agent Access, and confirm exactly one event each.
3. You run the real flow: Zapier sends a waiver → you sign → Zapier shows one run.
