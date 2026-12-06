-- Undo for docs/zapier/migration-part1.sql + migration-part2.sql.
-- Stops capturing and delivering immediately. Keeps webhook_events and the delivery rows so that
-- re-applying can never re-send an event that was already recorded.
-- Deliveries still waiting stay paused (state 'pending'); re-applying resumes them by itself.
DROP TRIGGER IF EXISTS webhook_capture_envelope ON public.envelopes;
DROP TRIGGER IF EXISTS webhook_capture_group_signature ON public.group_signatures;
-- Pause the once-a-minute retry timer.
DO $$ DECLARE v_job bigint; BEGIN
  SELECT retry_job_id INTO v_job FROM public.webhook_worker_token;
  IF v_job IS NOT NULL THEN PERFORM cron.alter_job(v_job, active := false); END IF;
EXCEPTION WHEN OTHERS THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.webhook_on_envelope_change();
DROP FUNCTION IF EXISTS public.webhook_on_group_signature();
DROP FUNCTION IF EXISTS public.webhook_enqueue(uuid, text, text, uuid);
DROP FUNCTION IF EXISTS public.webhook_claim_deliveries(integer);
DROP FUNCTION IF EXISTS public.webhook_finish_delivery(uuid, integer, integer, text, boolean);
DROP FUNCTION IF EXISTS public.webhook_confirm_receipt(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.webhook_settle_schedule();
DROP FUNCTION IF EXISTS public.webhook_set_retry_job(bigint);
DROP FUNCTION IF EXISTS public.webhook_wake();
DROP FUNCTION IF EXISTS public.webhook_check_wake(text);
DROP TABLE IF EXISTS public.webhook_worker_token;   -- the worker then refuses every wake; re-applying makes a fresh token
-- Then: delete the two timers (webhook-retry, webhook-watchdog) with the platform scheduler. Until that is done
-- they call a worker that can no longer claim anything, so nothing is sent.
-- Re-apply: run part 1, then part 2, then part 3 (all are written to be run repeatedly), then create the two timers again.
-- Part 2 ends by starting delivery of everything that was due; the retry timer picks up the rest.
