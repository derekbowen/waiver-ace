-- Instant waiver notifications - PART 1 of 2: the delivery worker's private settings and its retry on/off switch.
-- Apply this first, then migration-part2.sql. Safe to run more than once. Touches no wallet, ledger, waiver or existing routine.
--
-- Revision 4: the platform requires timers that call the delivery worker to be created with its own scheduler,
-- not written into a database change. So this change creates NO timers. After both parts are applied, two
-- timers are created with the platform scheduler (see the review): an hourly check and a once-a-minute retry.
-- The routine below only pauses the once-a-minute retry when nothing is waiting and resumes it when something is.

-- The worker's private settings: one row. Nobody can read it - not browsers, not the API, not the server key.
--   token        = the wake token (random, generated here by the database, never written into any file or log)
--   retry_job_id = the platform scheduler's number for the once-a-minute retry (reported by the worker itself)
--   retry_active = what this database last set that timer to (unknown until it has set it once)
CREATE TABLE IF NOT EXISTS public.webhook_worker_token (
  only_row     boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  token        text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  retry_job_id bigint,
  retry_active boolean,
  created_at   timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.webhook_worker_token FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.webhook_worker_token ENABLE ROW LEVEL SECURITY;   -- no policies, no grants: definer routines only
INSERT INTO public.webhook_worker_token DEFAULT VALUES ON CONFLICT DO NOTHING;

-- The worker tells the database which timer is the once-a-minute retry (it is told by the timer itself).
CREATE OR REPLACE FUNCTION public.webhook_set_retry_job(p_job bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $fn$
  UPDATE public.webhook_worker_token SET retry_job_id = p_job, retry_active = NULL
   WHERE retry_job_id IS DISTINCT FROM p_job;
$fn$;

-- Retry on/off. Called only by the delivery worker - never by signing.
-- Never waits: if another session is already doing it, this one skips. Never raises.
-- The once-a-minute retry runs only while deliveries are waiting; otherwise it is paused.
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

REVOKE ALL ON FUNCTION public.webhook_set_retry_job(bigint), public.webhook_settle_schedule() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.webhook_set_retry_job(bigint), public.webhook_settle_schedule() TO service_role;
