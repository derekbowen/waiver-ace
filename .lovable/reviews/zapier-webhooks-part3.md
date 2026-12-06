# "Waiver Completed" — small correction for your approval (part 3)

## Where things stand
Revision 4 is live and delivering. On your own account I created a test waiver and canceled it:

| Check (live) | Result |
|---|---|
| "Sent" notification | Delivered in about 4 seconds, HTTP 200, signature valid |
| Canceling twice | Exactly one "canceled" notification |
| Receiver refuses the first try | Re-sent automatically about 2 minutes later, same event ID, HTTP 200 |
| Repeat protection (Zapier's "do I already have this?") | first → "first", second → "repeat" |
| Your credits / credit history | 141 before and after / 569 rows before and after |

Everything used for the test (key, two subscriptions, receiver) has been removed. The canceled test waiver `3fcb75a4…` remains in your list.

## The fault I found
The once-a-minute retry is supposed to pause itself when nothing is waiting. It did not. The live database refuses any "update" that doesn't say *which* row, when it comes from the server connection. One line in part 1 updates its single settings row without saying so. My isolated copy did not have that rule switched on, so the tests passed. That gap was mine.

Effect: no notification was lost or duplicated; the retry timer simply kept running every minute with nothing to do. I have paused it by hand. While it is paused, a first delivery is still instant; only a *retry* after a failure waits for the hourly check.

## The correction (exact SQL: `docs/zapier/migration-part3.sql`)
Replaces one routine, `webhook_settle_schedule`, identical to the approved one except for three words:

```sql
-- before
UPDATE public.webhook_worker_token SET retry_active = v_pending;
-- after
UPDATE public.webhook_worker_token SET retry_active = v_pending WHERE only_row;
```

No table, trigger, balance, waiver or other routine is touched. Undo: `docs/zapier/rollback-part3.sql` (puts the previous version back).

## Proof (`docs/zapier/test-results-part3.txt`)
The isolated copy now runs the live database's real rule.
- Without the correction: **128 passed, 7 failed** — the same fault as live.
- With the correction: **135 passed, 0 failed**.
I also scanned every routine in the live structure for the same pattern.

## After approval
Apply part 3, switch the retry timer back on, and confirm on your account that it pauses itself within a minute.

## Still needs you
A real signature has not been tested live. Once the Zapier app (version 1.2.0) is uploaded and a Zap is on, sign one waiver and confirm the Zap ran once.
