-- Instant waiver notifications (webhooks / Zapier) - PART 2 of 2: capture each waiver event once and deliver it reliably.
-- Apply migration-part1.sql first. Safe to run more than once (both parts are also the re-apply script after an undo).
-- Does not touch wallets, credit_transactions, envelopes rows, or any existing function.
--
-- Revision 4: creates no timers (see part 1). Otherwise as revisions 2 and 3:
--   * The signing path only stores the event and asks the worker to start. It takes no scheduler lock,
--     never reads or writes the scheduler, and gives up after 2 seconds if the event store itself is locked.
--   * Applying this file (first time or after an undo) starts delivery of anything still waiting.
--   * A receiver can confirm it has an event, so a lost answer does not become a second notification.

-- 1. One row per event that ever happened. dedupe_key makes "exactly one event" a database guarantee.
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  envelope_id uuid NOT NULL REFERENCES public.envelopes(id) ON DELETE CASCADE,
  event_type  text NOT NULL,
  dedupe_key  text NOT NULL UNIQUE,
  payload     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.webhook_events TO service_role;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;   -- no policies: server only
CREATE INDEX IF NOT EXISTS webhook_events_org_idx ON public.webhook_events (org_id, created_at DESC);

-- 2. The existing delivery log becomes the delivery queue: one row per endpoint per event.
ALTER TABLE public.webhook_deliveries
  ADD COLUMN IF NOT EXISTS event_id        uuid REFERENCES public.webhook_events(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS state           text NOT NULL DEFAULT 'logged',
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS claimed_until   timestamptz,
  ADD COLUMN IF NOT EXISTS received_at     timestamptz;   -- the receiver itself confirmed it has this event
ALTER TABLE public.webhook_deliveries DROP CONSTRAINT IF EXISTS webhook_deliveries_state_check;
ALTER TABLE public.webhook_deliveries ADD CONSTRAINT webhook_deliveries_state_check
  CHECK (state IN ('logged','pending','delivered','failed'));
CREATE UNIQUE INDEX IF NOT EXISTS webhook_deliveries_once_per_endpoint
  ON public.webhook_deliveries (webhook_endpoint_id, event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS webhook_deliveries_due
  ON public.webhook_deliveries (next_attempt_at) WHERE state = 'pending';

-- 3. Wake the delivery worker. Never raises.
--    The worker accepts this database's own wake token (created in part 1), kept in a table that browsers,
--    the API and the server key cannot read.
CREATE OR REPLACE FUNCTION public.webhook_wake() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  PERFORM net.http_post(
    url := 'https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/webhook-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Webhook-Wake', (SELECT token FROM public.webhook_worker_token)),
    body := '{}'::jsonb);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'webhook_wake failed: %', SQLERRM;
END $fn$;

-- The worker asks "is this the wake token?" and gets only yes or no. Server only.
CREATE OR REPLACE FUNCTION public.webhook_check_wake(p_token text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT COALESCE(p_token, '') <> ''
     AND EXISTS (SELECT 1 FROM public.webhook_worker_token t WHERE t.token = p_token);
$fn$;

-- 4. (Retry on/off lives in part 1. This file contains no scheduler access at all.)

-- 5. Record one event (if anyone is listening) and queue one delivery per listening endpoint.
--    This is the only part that runs while a guest signs: two inserts and one "start the worker" request
--    that is sent after the signature is saved. No scheduler access and no shared lock. If the event store
--    is locked by something else, it waits at most 2 seconds and then lets the signature through.
CREATE OR REPLACE FUNCTION public.webhook_enqueue(p_envelope_id uuid, p_event_type text, p_dedupe_key text, p_group_signature_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET lock_timeout TO '2s' AS $fn$
DECLARE
  v_org uuid; v_event uuid := pg_catalog.gen_random_uuid(); v_payload jsonb;
BEGIN
  SELECT org_id INTO v_org FROM public.envelopes WHERE id = p_envelope_id;
  IF v_org IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.webhook_endpoints w
       WHERE w.org_id = v_org AND w.is_active AND p_event_type = ANY (w.events)) THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
           'event', p_event_type, 'event_id', v_event, 'occurred_at', now(),
           'id', COALESCE(g.id, e.id), 'waiver_id', e.id,
           'status', CASE WHEN g.id IS NOT NULL THEN 'completed' ELSE e.status::text END,
           'signer_name',  CASE WHEN g.id IS NOT NULL THEN g.signer_name  ELSE e.signer_name  END,
           'signer_email', CASE WHEN g.id IS NOT NULL THEN g.signer_email ELSE e.signer_email END,
           'booking_id', e.booking_id, 'listing_id', e.listing_id,
           'template_id', t.id, 'template_name', t.name,
           'is_group_waiver', e.is_group_waiver,
           'created_at', e.created_at,
           'signed_at', CASE WHEN g.id IS NOT NULL THEN g.signed_at ELSE e.signed_at END)
    INTO v_payload
  FROM public.envelopes e
  JOIN public.template_versions tv ON tv.id = e.template_version_id
  JOIN public.templates t ON t.id = tv.template_id
  LEFT JOIN public.group_signatures g ON g.id = p_group_signature_id
  WHERE e.id = p_envelope_id;
  IF v_payload IS NULL THEN RETURN NULL; END IF;

  INSERT INTO public.webhook_events (id, org_id, envelope_id, event_type, dedupe_key, payload)
  VALUES (v_event, v_org, p_envelope_id, p_event_type, p_dedupe_key, v_payload)
  ON CONFLICT (dedupe_key) DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;      -- this event was already recorded

  INSERT INTO public.webhook_deliveries (webhook_endpoint_id, envelope_id, event_type, payload, attempt, event_id, state, next_attempt_at)
  SELECT w.id, p_envelope_id, p_event_type, v_payload, 0, v_event, 'pending', now()
  FROM public.webhook_endpoints w
  WHERE w.org_id = v_org AND w.is_active AND p_event_type = ANY (w.events)
  ON CONFLICT DO NOTHING;

  PERFORM public.webhook_wake();
  RETURN v_event;
END $fn$;

-- 6. Triggers. Any failure is swallowed so signing, sending and billing can never be blocked by notifications.
CREATE OR REPLACE FUNCTION public.webhook_on_envelope_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_event text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  IF NEW.status::text NOT IN ('sent','viewed','completed','expired','canceled') THEN RETURN NULL; END IF;  -- drafts never fire
  IF NEW.status::text IN ('sent','viewed') AND NEW.signer_email = 'kiosk@placeholder.local' THEN RETURN NULL; END IF;  -- QR scan, nobody was sent anything
  v_event := 'envelope.' || NEW.status::text;
  PERFORM public.webhook_enqueue(NEW.id, v_event, NEW.id::text || ':' || v_event, NULL);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'webhook capture failed (waiver unaffected): %', SQLERRM;
  RETURN NULL;
END $fn$;

CREATE OR REPLACE FUNCTION public.webhook_on_group_signature() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  PERFORM public.webhook_enqueue(NEW.envelope_id, 'envelope.completed', 'group_signature:' || NEW.id::text, NEW.id);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'webhook capture failed (signature unaffected): %', SQLERRM;
  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS webhook_capture_envelope ON public.envelopes;
CREATE TRIGGER webhook_capture_envelope AFTER INSERT OR UPDATE OF status ON public.envelopes
  FOR EACH ROW EXECUTE FUNCTION public.webhook_on_envelope_change();
DROP TRIGGER IF EXISTS webhook_capture_group_signature ON public.group_signatures;
CREATE TRIGGER webhook_capture_group_signature AFTER INSERT ON public.group_signatures
  FOR EACH ROW EXECUTE FUNCTION public.webhook_on_group_signature();

-- 7. Worker routines: claim a delivery exclusively, then record its outcome (fenced by the attempt number).
CREATE OR REPLACE FUNCTION public.webhook_claim_deliveries(p_limit integer DEFAULT 20)
RETURNS TABLE (delivery_id uuid, attempt integer, url text, secret text, endpoint_active boolean, event_id uuid, event_type text, payload jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $fn$
  WITH due AS (
    SELECT d.id FROM public.webhook_deliveries d
    WHERE d.state = 'pending' AND d.next_attempt_at <= now()
      AND (d.claimed_until IS NULL OR d.claimed_until < now())
    ORDER BY d.next_attempt_at
    LIMIT LEAST(GREATEST(p_limit, 1), 50)
    FOR UPDATE SKIP LOCKED),
  taken AS (
    UPDATE public.webhook_deliveries d
       SET attempt = d.attempt + 1, claimed_until = now() + interval '2 minutes'
      FROM due WHERE d.id = due.id
    RETURNING d.id, d.attempt, d.webhook_endpoint_id, d.event_id, d.event_type, d.payload)
  SELECT t.id, t.attempt, w.url, w.secret, w.is_active, t.event_id, t.event_type, t.payload
  FROM taken t JOIN public.webhook_endpoints w ON w.id = t.webhook_endpoint_id;
$fn$;

CREATE OR REPLACE FUNCTION public.webhook_finish_delivery(p_delivery_id uuid, p_attempt integer, p_status integer, p_body text, p_permanent boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE d public.webhook_deliveries; v_permanent boolean := COALESCE(p_permanent, false);
BEGIN
  SELECT * INTO d FROM public.webhook_deliveries WHERE id = p_delivery_id FOR UPDATE;
  IF NOT FOUND OR d.state <> 'pending' OR d.attempt <> p_attempt THEN RETURN 'stale'; END IF;

  IF p_status BETWEEN 200 AND 299 THEN
    UPDATE public.webhook_deliveries
       SET state = 'delivered', delivered_at = now(), response_status = p_status, response_body = left(p_body, 2000),
           claimed_until = NULL, next_attempt_at = NULL
     WHERE id = d.id;
    RETURN 'delivered';
  END IF;

  IF p_status = 410 THEN      -- the receiver says this subscription is gone (Zapier does this when a Zap is deleted)
    UPDATE public.webhook_endpoints SET is_active = false WHERE id = d.webhook_endpoint_id;
    v_permanent := true;
  END IF;

  IF v_permanent OR d.attempt >= 6 THEN
    UPDATE public.webhook_deliveries
       SET state = 'failed', response_status = p_status, response_body = left(p_body, 2000),
           claimed_until = NULL, next_attempt_at = NULL
     WHERE id = d.id;
    RETURN 'failed';
  END IF;

  UPDATE public.webhook_deliveries
     SET response_status = p_status, response_body = left(p_body, 2000), claimed_until = NULL,
         next_attempt_at = now() + (ARRAY[interval '1 minute', interval '5 minutes', interval '30 minutes', interval '2 hours', interval '6 hours'])[d.attempt]
   WHERE id = d.id;
  PERFORM public.webhook_settle_schedule();
  RETURN 'retry';
END $fn$;

-- 8. The receiver confirms it has an event (the Zapier app does this before running a Zap).
--    'first'  = first time this subscription has seen the event; the delivery is closed, so it is not sent again.
--    'repeat' = it already had it; the receiver skips it.   'unknown' = not this account's subscription or event.
CREATE OR REPLACE FUNCTION public.webhook_confirm_receipt(p_org_id uuid, p_endpoint_id uuid, p_event_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  UPDATE public.webhook_deliveries d
     SET received_at = now(),
         state = CASE WHEN d.state = 'pending' THEN 'delivered' ELSE d.state END,
         delivered_at = CASE WHEN d.state = 'pending' THEN now() ELSE d.delivered_at END,
         next_attempt_at = CASE WHEN d.state = 'pending' THEN NULL ELSE d.next_attempt_at END,
         claimed_until = CASE WHEN d.state = 'pending' THEN NULL ELSE d.claimed_until END
    FROM public.webhook_endpoints w
   WHERE w.id = d.webhook_endpoint_id AND w.org_id = p_org_id
     AND d.webhook_endpoint_id = p_endpoint_id AND d.event_id = p_event_id
     AND d.received_at IS NULL;
  IF FOUND THEN RETURN 'first'; END IF;
  IF EXISTS (SELECT 1 FROM public.webhook_deliveries d JOIN public.webhook_endpoints w ON w.id = d.webhook_endpoint_id
             WHERE w.org_id = p_org_id AND d.webhook_endpoint_id = p_endpoint_id AND d.event_id = p_event_id) THEN
    RETURN 'repeat';
  END IF;
  RETURN 'unknown';
END $fn$;

-- 9. Nothing here is callable from a browser.
REVOKE ALL ON FUNCTION public.webhook_wake(),
  public.webhook_enqueue(uuid, text, text, uuid), public.webhook_on_envelope_change(), public.webhook_on_group_signature(),
  public.webhook_claim_deliveries(integer), public.webhook_finish_delivery(uuid, integer, integer, text, boolean),
  public.webhook_confirm_receipt(uuid, uuid, uuid), public.webhook_check_wake(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.webhook_claim_deliveries(integer), public.webhook_finish_delivery(uuid, integer, integer, text, boolean),
  public.webhook_confirm_receipt(uuid, uuid, uuid), public.webhook_check_wake(text)
  TO service_role;

-- 10. Start, or resume after an undo: deliver whatever is already due, without needing a new event.
--     (Anything not due yet is picked up by the once-a-minute retry, which is created switched on.)
DO $do$ BEGIN
  IF EXISTS (SELECT 1 FROM public.webhook_deliveries
             WHERE state = 'pending' AND next_attempt_at <= now()
               AND (claimed_until IS NULL OR claimed_until < now())) THEN
    PERFORM public.webhook_wake();
  END IF;
END $do$;
