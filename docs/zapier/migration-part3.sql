-- Instant waiver notifications - PART 3: correction to the retry on/off switch from part 1.
-- Apply after part 1 and part 2 (and after them on any re-apply). Safe to run more than once.
-- Replaces ONE routine. Touches no table, wallet, ledger, waiver, trigger or other routine.
--
-- Why: the live database refuses any UPDATE that has no WHERE clause when it comes from the server's API
-- connection. Part 1's switch ended with such an UPDATE on its one-row settings table, so the switch failed
-- (harmlessly, with a logged warning) and the once-a-minute retry was never paused when idle.
-- The only change is "WHERE only_row" on that UPDATE. Everything else is identical to part 1.
CREATE OR REPLACE FUNCTION public.webhook_settle_schedule() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_job bigint; v_was boolean; v_pending boolean;
BEGIN
  IF NOT pg_catalog.pg_try_advisory_xact_lock(7700000000000002) THEN RETURN; END IF;
  SELECT retry_job_id, retry_active INTO v_job, v_was FROM public.webhook_worker_token;
  IF v_job IS NULL THEN RETURN; END IF;                  -- timer not created yet
  v_pending := EXISTS (SELECT 1 FROM public.webhook_deliveries WHERE state = 'pending');
  IF v_was IS DISTINCT FROM v_pending THEN
    PERFORM cron.alter_job(v_job, active := v_pending);
    UPDATE public.webhook_worker_token SET retry_active = v_pending WHERE only_row;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'webhook_settle_schedule failed: %', SQLERRM;
END $fn$;

REVOKE ALL ON FUNCTION public.webhook_settle_schedule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.webhook_settle_schedule() TO service_role;
