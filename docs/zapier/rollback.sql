-- Rollback for docs/zapier/migration.sql.
-- Stops capturing and delivering immediately. Keeps webhook_events and the delivery rows so that
-- re-applying migration.sql can never re-send an event that was already recorded.
-- Deliveries still waiting stay paused (state 'pending') until migration.sql is applied again.
DROP TRIGGER IF EXISTS webhook_capture_envelope ON public.envelopes;
DROP TRIGGER IF EXISTS webhook_capture_group_signature ON public.group_signatures;
DO $$ BEGIN
  PERFORM cron.unschedule('webhook-retry');
EXCEPTION WHEN OTHERS THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.webhook_on_envelope_change();
DROP FUNCTION IF EXISTS public.webhook_on_group_signature();
DROP FUNCTION IF EXISTS public.webhook_enqueue(uuid, text, text, uuid);
DROP FUNCTION IF EXISTS public.webhook_claim_deliveries(integer);
DROP FUNCTION IF EXISTS public.webhook_finish_delivery(uuid, integer, integer, text, boolean);
DROP FUNCTION IF EXISTS public.webhook_queue_dispatch();
DROP FUNCTION IF EXISTS public.webhook_arm_retry();
DROP FUNCTION IF EXISTS public.webhook_wake();
-- Re-apply: run docs/zapier/migration.sql again (it is written to be run repeatedly).
