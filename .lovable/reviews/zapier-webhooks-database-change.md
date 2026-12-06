# Instant "Waiver Completed" — revision 4 for your approval

**Not applied.** The live database is unchanged. I checked after each refusal: no new table, routine, trigger or column exists.

## What happened to revisions 2 and 3

You approved both and I submitted each exactly as written. The platform refused each one before anything ran:

1. **Revision 2** — it started the delivery worker with a stored system key. Changes I write may not read stored keys.
2. **Revision 3** — it created its own timers (the hourly check and the once-a-minute retry) inside the change. Timers that call the delivery worker must be created with the platform's own scheduler, and a change may not read the scheduler's tables.

I should have checked these platform rules before asking you the first time. For revision 4 I did: both parts and the undo pass the same checks that refused the earlier versions. That is strong evidence, not a guarantee — if the platform still refuses, nothing is applied and I will tell you.

## What is different in revision 4

What the change does for a guest, for Zapier and for your credits is the same as revision 2. Only the timer plumbing changed:

- **The change creates no timers.** After it is applied I create two with the platform scheduler:
  - an **hourly check** (24 runs a day), the backstop if a "start the worker" request is lost;
  - a **once-a-minute retry**, which is **paused whenever nothing is waiting** and switched on only while a notification is waiting to be retried (up to 1,440 runs a day during a receiver outage, zero otherwise).
- **The worker pauses and resumes the retry**, never signing. This is the same rule as before; only the mechanism changed from "create/remove the timer" to "pause/resume the timer".
- **The change is two files** applied one after the other, because the platform does not allow scheduler access and web requests in the same file. Part 1 is the private settings and the pause/resume routine; part 2 is everything else.
- **The wake token from revision 3 is kept** (random, made by the database, readable by nobody, can only start the worker).
- **Undo** pauses the retry, removes the triggers and routines, keeps the event history and waiting notifications, and then I delete the two timers. Re-applying both parts starts whatever is due by itself; I then create the two timers again and the retry picks up the rest.

One honest difference from before: the hourly check and the retry now start the worker directly, even when there is nothing to do, instead of first looking in the database. An empty run does one quick lookup and stops.

## Evidence for revision 4

- **135 of 135 database checks passed** on a throwaway copy of today's real structure (68 tables, no customer data). All earlier checks still pass (signing never waits on the scheduler; a slow signature at one business does not hold up another; event store locked → signature goes through in 2 seconds; undo with four notifications waiting → all four resume without a new waiver; lost answer → one event, processed once; wake token readable by nobody). New checks:
  - the change creates no timers and never reads the scheduler's tables;
  - no file mixes scheduler access with web requests;
  - guests and signed-in customers cannot tell the database which timer to control;
  - a timer number that no longer exists does not break the worker, and the next run corrects it;
  - undo pauses the retry; with nothing waiting the retry pauses itself; with something waiting it switches on.
- 6 delivery-worker checks passed; the worker code type-checks.
- Exact change: `docs/zapier/migration-part1.sql`, then `docs/zapier/migration-part2.sql` · Undo: `docs/zapier/rollback.sql` · Results: `docs/zapier/test-results.txt`

## Not proven until it is live

- Whether the database is allowed to pause and resume a timer the platform created. If it is not, nothing breaks, but the once-a-minute retry would stay on all the time. I will check this straight after applying and tell you the result before leaving it running.
- The worker accepting the wake token and the platform's timers (needs the change applied).
- Real delivery into Zapier: your own test — Zapier sends a waiver → you sign → one run.

## After approval, in this order

1. Update the delivery worker.
2. Apply part 1, then part 2, exactly as written.
3. Create the two timers with the platform scheduler.
4. Check balances and the ledger are unchanged and the retry pauses itself.
5. On your account only: complete one waiver from the dashboard, the API and Agent Access against a test receiver I control, and confirm exactly one event each. No customer account is touched.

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
