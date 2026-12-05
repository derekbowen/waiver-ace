-- AI waiver builder: records each AI generation so the first one per account is free exactly once,
-- later ones cost credits exactly once, and a failed generation always gets its credits back.
-- Safe to run again: nothing here drops or rewrites existing rows.

CREATE TABLE IF NOT EXISTS public.ai_waiver_generations (
  id uuid PRIMARY KEY,                       -- request id chosen by the browser; a retry reuses it
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  is_free boolean NOT NULL,
  credits_charged integer NOT NULL,
  status text NOT NULL DEFAULT 'started',
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT ai_waiver_generations_status_check CHECK (status IN ('started','completed','failed')),
  CONSTRAINT ai_waiver_generations_charge_check CHECK ((is_free AND credits_charged = 0) OR (NOT is_free AND credits_charged > 0))
);

REVOKE ALL ON public.ai_waiver_generations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_waiver_generations TO service_role;
ALTER TABLE public.ai_waiver_generations ENABLE ROW LEVEL SECURITY;  -- no policies: server-only

-- One free generation per account. A failed free attempt gives the free slot back.
CREATE UNIQUE INDEX IF NOT EXISTS ai_waiver_free_once ON public.ai_waiver_generations (org_id) WHERE is_free AND status <> 'failed';
CREATE INDEX IF NOT EXISTS ai_waiver_generations_org_created ON public.ai_waiver_generations (org_id, created_at DESC);
-- One charge and at most one refund per request, enforced by the ledger itself.
CREATE UNIQUE INDEX IF NOT EXISTS credit_ai_waiver_charge_unique ON public.credit_transactions (reference_id) WHERE type = 'ai_waiver_generation';
CREATE UNIQUE INDEX IF NOT EXISTS credit_ai_waiver_refund_unique ON public.credit_transactions (reference_id) WHERE type = 'ai_waiver_refund';

CREATE OR REPLACE FUNCTION public.begin_ai_waiver_generation(p_request_id uuid, p_org_id uuid, p_user_id uuid, p_cost integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_wallet public.wallets%ROWTYPE;
  v_row public.ai_waiver_generations%ROWTYPE;
  v_stale record;
  v_balance integer;
BEGIN
  IF p_request_id IS NULL OR p_cost IS NULL OR p_cost < 1 THEN RAISE EXCEPTION 'invalid request'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN
    RETURN jsonb_build_object('outcome', 'forbidden');
  END IF;
  -- The wallet row is the per-account lock: every step below runs one at a time per account.
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  v_balance := v_wallet.credits;

  -- A generation that never reported back is treated as failed and its credits returned.
  FOR v_stale IN SELECT g.id, g.credits_charged FROM public.ai_waiver_generations g
                 WHERE g.org_id = p_org_id AND g.status = 'started' AND g.created_at < now() - interval '10 minutes' LOOP
    UPDATE public.ai_waiver_generations SET status = 'failed', finished_at = now() WHERE id = v_stale.id;
    IF v_stale.credits_charged > 0 THEN
      v_balance := v_balance + v_stale.credits_charged;
      UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
      INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
      VALUES (p_org_id, 'ai_waiver_refund', v_stale.credits_charged, v_balance, v_stale.id::text, 'AI waiver did not finish - credits returned');
    END IF;
  END LOOP;

  SELECT * INTO v_row FROM public.ai_waiver_generations WHERE id = p_request_id;
  IF FOUND THEN
    IF v_row.org_id <> p_org_id THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
    RETURN jsonb_build_object('outcome', 'duplicate', 'status', v_row.status, 'is_free', v_row.is_free,
      'credits_charged', v_row.credits_charged, 'result', v_row.result, 'new_balance', v_balance);
  END IF;

  IF (SELECT count(*) FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.created_at > now() - interval '1 hour') >= 10
     OR (SELECT count(*) FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.created_at > now() - interval '1 day') >= 30 THEN
    RETURN jsonb_build_object('outcome', 'rate_limited', 'new_balance', v_balance);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.is_free AND g.status <> 'failed') THEN
    INSERT INTO public.ai_waiver_generations (id, org_id, user_id, is_free, credits_charged) VALUES (p_request_id, p_org_id, p_user_id, true, 0);
    RETURN jsonb_build_object('outcome', 'started', 'is_free', true, 'credits_charged', 0, 'new_balance', v_balance);
  END IF;

  IF v_balance < p_cost THEN
    RETURN jsonb_build_object('outcome', 'insufficient_credits', 'new_balance', v_balance);
  END IF;
  v_balance := v_balance - p_cost;
  UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
  VALUES (p_org_id, 'ai_waiver_generation', -p_cost, v_balance, p_request_id::text, 'AI-generated waiver template');
  INSERT INTO public.ai_waiver_generations (id, org_id, user_id, is_free, credits_charged) VALUES (p_request_id, p_org_id, p_user_id, false, p_cost);
  RETURN jsonb_build_object('outcome', 'started', 'is_free', false, 'credits_charged', p_cost, 'new_balance', v_balance);
END; $$;

CREATE OR REPLACE FUNCTION public.finish_ai_waiver_generation(p_request_id uuid, p_success boolean, p_result jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid;
  v_wallet public.wallets%ROWTYPE;
  v_row public.ai_waiver_generations%ROWTYPE;
  v_balance integer;
BEGIN
  SELECT org_id INTO v_org FROM public.ai_waiver_generations WHERE id = p_request_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = v_org FOR UPDATE;   -- same lock order as begin
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_row FROM public.ai_waiver_generations WHERE id = p_request_id FOR UPDATE;
  IF v_row.status <> 'started' THEN RETURN jsonb_build_object('outcome', 'already_' || v_row.status); END IF;

  IF p_success THEN
    UPDATE public.ai_waiver_generations SET status = 'completed', result = p_result, finished_at = now() WHERE id = p_request_id;
    RETURN jsonb_build_object('outcome', 'completed', 'new_balance', v_wallet.credits);
  END IF;

  UPDATE public.ai_waiver_generations SET status = 'failed', finished_at = now() WHERE id = p_request_id;
  v_balance := v_wallet.credits;
  IF v_row.credits_charged > 0 THEN
    v_balance := v_balance + v_row.credits_charged;
    UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
    INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
    VALUES (v_org, 'ai_waiver_refund', v_row.credits_charged, v_balance, p_request_id::text, 'AI waiver could not be generated - credits returned');
  END IF;
  RETURN jsonb_build_object('outcome', 'failed', 'refunded', v_row.credits_charged, 'new_balance', v_balance);
END; $$;

REVOKE ALL ON FUNCTION public.begin_ai_waiver_generation(uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_ai_waiver_generation(uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_ai_waiver_generation(uuid, uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_ai_waiver_generation(uuid, boolean, jsonb) TO service_role;
