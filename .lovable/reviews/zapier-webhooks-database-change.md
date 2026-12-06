# Instant "Waiver Completed" for Zapier and webhooks — database change for your approval

Not applied yet. Everything else for Zapier is already live and tested; this is the one piece that touches the signing path, so it waits for your yes.

## What it adds (no existing table row, balance, price or routine is changed)

- **A record of each waiver event, kept once.** When a waiver is sent, opened, completed, expired or canceled, and your account has a Zapier connection or webhook listening for it, one event is stored. The database itself refuses a second copy of the same event, so retries, double-clicks and simultaneous requests cannot produce two.
- **Group waivers:** one completed event per person who signs.
- **Drafts never fire.** A QR-code scan that hasn't been signed doesn't fire "sent" either.
- **Reliable delivery.** Each event is handed to exactly one delivery worker at a time. If your receiver is down it is retried after 1 minute, 5 minutes, 30 minutes, 2 hours and 6 hours, then marked failed. If Zapier answers "this Zap is gone", that connection is switched off.
- **A once-a-minute safety check that exists only while something is waiting** and removes itself when the queue is empty, so nothing runs when idle. That is up to 1,440 light checks a day only during an outage of your receiver; zero otherwise.
- **Signing can never be blocked by this.** If any part of the notification step fails, the guest's signature, the PDF and the credit charge go through exactly as today.

Billing is untouched: no wallet, ledger or pricing routine is read or written.

## One judgement call to know about

Events are only stored when someone is listening at that moment. Switching on a Zap later will not replay older waivers (Zapier's own "sample data" shows recent ones instead). This keeps the table small and avoids surprise floods of old events.

## Evidence

- Exact change: `docs/zapier/migration.sql` · Undo: `docs/zapier/rollback.sql` · Results: `docs/zapier/test-results.txt` · Re-runnable test: `scripts/test-webhook-migration.sh`
- **72 of 72 checks passed** on a throwaway copy of the real database structure (68 tables, 22 triggers, 101 access rules, no customer data), using the real signing routines. Highlights:
  - 30 simultaneous signing attempts on one waiver → one completed event, one delivery per connection.
  - 30 simultaneous captures of the same event → one event.
  - Creating or editing a draft → nothing; sending it → one "sent".
  - Signing costs exactly the same before and after the change; applying it leaves every balance and the ledger identical.
  - 20 delivery workers at once → each delivery handed out exactly once; a late or duplicate result is ignored; a worker that dies mid-send is taken over safely.
  - Network down, or the event store broken outright → the guest still signs and is charged normally.
  - Guests and signed-in customers cannot read events, inject events or call the delivery routines; an admin sees only their own account's deliveries.
  - Another account's connection receives nothing.
- Undo stops capture and delivery immediately, keeps the event history, and leaves waiting deliveries paused. Re-applying is the same file, run again; a waiver already announced is not announced again (tested), and running it twice changes nothing (tested).
- Stand-ins used in the test copy: the platform's HTTP sender, scheduler and secret store only record what they were asked to do. Real outbound delivery to Zapier is therefore not covered by these 72 checks; it is covered by 5 delivery-worker checks and will be proven by the live end-to-end test after approval.

## What happens right after approval

1. Apply the change (the delivery worker is already deployed and refuses anyone but the system: 401 confirmed).
2. I create a test connection on your account, complete a waiver from each origin (dashboard, API, Agent Access) and confirm exactly one event each.
3. You run the real flow: Zapier sends a waiver → you sign → Zapier shows one run.
