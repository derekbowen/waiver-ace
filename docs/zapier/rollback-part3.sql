-- Undo for migration-part3.sql only: puts the retry on/off switch back exactly as part 1 created it.
-- (With that version the once-a-minute retry is never paused automatically. Delivery itself is unaffected.)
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
    UPDATE public.webhook_worker_token SET retry_active = v_pending;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'webhook_settle_schedule failed: %', SQLERRM;
END $fn$;
