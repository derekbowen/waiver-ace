-- Unlimited year: $1,000 buys 365 days in which completed waivers and e-signature requests use no credits.
-- AI tools and every other credit charge are unchanged. Existing balances are never touched.
-- Safe to run more than once. Writes no ledger rows and changes no balance when applied.

-- 1. Purchase history. One row per paid Stripe reference; the primary key is what stops a payment being granted twice.
CREATE TABLE IF NOT EXISTS public.unlimited_plan_purchases (
  reference_id text PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT unlimited_plan_period CHECK (ends_at >= starts_at)
);
CREATE INDEX IF NOT EXISTS unlimited_plan_org_idx ON public.unlimited_plan_purchases (org_id, ends_at);
ALTER TABLE public.unlimited_plan_purchases ENABLE ROW LEVEL SECURITY;      -- no policies: only server code reads or writes it
REVOKE ALL ON public.unlimited_plan_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unlimited_plan_purchases TO service_role;

-- 2. A waiver or request covered by the plan is recorded once, with zero credits.
CREATE UNIQUE INDEX IF NOT EXISTS credit_unlimited_covered_unique ON public.credit_transactions (reference_id) WHERE type = 'unlimited_covered';

-- 3. When the organization's plan ends (NULL when it has none right now).
CREATE OR REPLACE FUNCTION public.unlimited_plan_until(p_org_id uuid)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT max(ends_at) FROM public.unlimited_plan_purchases
  WHERE org_id = p_org_id AND ends_at > now()
    AND EXISTS (SELECT 1 FROM public.unlimited_plan_purchases a WHERE a.org_id = p_org_id AND a.starts_at <= now() AND a.ends_at > now())
$function$;
REVOKE ALL ON FUNCTION public.unlimited_plan_until(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unlimited_plan_until(uuid) TO service_role;

-- 4. Grant one paid year. Buying again before it ends adds the new year after the current one.
CREATE OR REPLACE FUNCTION public.grant_unlimited_year(p_org_id uuid, p_reference_id text, p_days integer DEFAULT 365)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_start timestamptz; v_end timestamptz; v_existing public.unlimited_plan_purchases%ROWTYPE;
BEGIN
  IF p_reference_id IS NULL OR btrim(p_reference_id) = '' OR p_days IS NULL OR p_days < 1 OR p_days > 366 THEN RAISE EXCEPTION 'invalid grant'; END IF;
  PERFORM 1 FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;      -- same per-organization lock as every charge
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_existing FROM public.unlimited_plan_purchases WHERE reference_id = p_reference_id;
  IF FOUND THEN
    IF v_existing.org_id <> p_org_id THEN RETURN jsonb_build_object('outcome', 'reference_used'); END IF;
    RETURN jsonb_build_object('outcome', 'duplicate', 'ends_at', v_existing.ends_at);
  END IF;
  SELECT greatest(coalesce(max(ends_at), now()), now()) INTO v_start FROM public.unlimited_plan_purchases WHERE org_id = p_org_id;
  v_end := v_start + make_interval(days => p_days);
  INSERT INTO public.unlimited_plan_purchases (reference_id, org_id, starts_at, ends_at) VALUES (p_reference_id, p_org_id, v_start, v_end)
  ON CONFLICT (reference_id) DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'duplicate'); END IF;
  RETURN jsonb_build_object('outcome', 'granted', 'starts_at', v_start, 'ends_at', v_end);
END; $function$;
REVOKE ALL ON FUNCTION public.grant_unlimited_year(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_unlimited_year(uuid, text, integer) TO service_role;

-- 5. Completed waivers: the existing routine, plus the two marked additions (covered-once check, plan check).
CREATE OR REPLACE FUNCTION public.charge_completed_waiver(p_envelope_id uuid, p_signature_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_env public.envelopes%ROWTYPE; v_balance integer; v_cost integer; v_ref text;
BEGIN
 SELECT * INTO v_env FROM public.envelopes WHERE id=p_envelope_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Waiver not found'; END IF;
 v_ref:=CASE WHEN p_signature_id IS NULL THEN p_envelope_id::text ELSE 'group_signature_'||p_signature_id END;
 SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_env.org_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wallet not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=v_ref AND credits_delta<0) THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=v_ref AND type='unlimited_covered') THEN RETURN; END IF;
 IF v_env.completion_credit_cost IS NULL AND EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=p_envelope_id::text AND credits_delta<0)
 AND (p_signature_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.group_signatures WHERE envelope_id=p_envelope_id AND id<>p_signature_id)) THEN RETURN; END IF;
 v_cost:=coalesce(v_env.completion_credit_cost,greatest(v_env.credits_charged,1));
 -- Unlimited year: a completed waiver costs nothing and the balance is left alone. One zero-credit ledger row per
 -- waiver (unique by reference) records that it was covered, so it can never be charged later.
 IF public.unlimited_plan_until(v_env.org_id) IS NOT NULL THEN
  INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(v_env.org_id,'unlimited_covered',0,v_balance,v_ref,'Completed waiver covered by the unlimited year');
  RETURN;
 END IF;
 IF v_balance<=-10 THEN RAISE EXCEPTION 'Waiver collection paused. Ask the account administrator to review the credit balance.'; END IF;
 UPDATE public.wallets SET credits=credits-v_cost,updated_at=now() WHERE org_id=v_env.org_id RETURNING credits INTO v_balance;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(v_env.org_id,'waiver_deduction',-v_cost,v_balance,v_ref,'Completed waiver: base 1 credit plus existing premium features');
 UPDATE public.envelopes SET credits_charged=credits_charged+v_cost WHERE id=p_envelope_id;
END; $function$;

-- 6. Sending an e-signature request: the existing routine, except that nothing is held while the plan is active.
CREATE OR REPLACE FUNCTION public.esign_send(p_user_id uuid, p_org_id uuid, p_request_id uuid, p_cost integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_wallet public.wallets%ROWTYPE;
  v_req public.esign_requests%ROWTYPE;
  v_count integer;
  v_balance integer;
  v_unlimited boolean;
  v_held integer;
BEGIN
  IF p_cost IS NULL OR p_cost < 1 THEN RAISE EXCEPTION 'invalid cost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.esign_settings WHERE org_id = p_org_id AND enabled) THEN RETURN jsonb_build_object('outcome', 'disabled'); END IF;
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id AND org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  -- Sent twice (retry or double-click): report what already happened, never a second hold or second set of emails.
  IF v_req.status <> 'draft' THEN RETURN jsonb_build_object('outcome', 'duplicate', 'status', v_req.status, 'new_balance', v_wallet.credits); END IF;

  IF v_req.source_storage_key IS NULL OR v_req.page_count IS NULL THEN RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'document'); END IF;
  SELECT count(*) INTO v_count FROM public.esign_recipients WHERE request_id = p_request_id;
  IF v_count < 1 OR v_count > 3 THEN RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'recipients'); END IF;
  IF EXISTS (SELECT 1 FROM public.esign_recipients r WHERE r.request_id = p_request_id
             AND NOT EXISTS (SELECT 1 FROM public.esign_fields f WHERE f.recipient_id = r.id AND f.type = 'signature' AND f.required)) THEN
    RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'signature_fields');
  END IF;
  IF (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND status IN ('sent','partially_signed')) >= 50 THEN
    RETURN jsonb_build_object('outcome', 'outstanding_limit');
  END IF;
  IF (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND sent_at > now() - interval '1 hour') >= 20
     OR (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND sent_at > now() - interval '1 day') >= 100 THEN
    RETURN jsonb_build_object('outcome', 'rate_limited');
  END IF;
  v_unlimited := public.unlimited_plan_until(p_org_id) IS NOT NULL;
  IF NOT v_unlimited AND v_wallet.credits < p_cost THEN RETURN jsonb_build_object('outcome', 'insufficient_credits', 'new_balance', v_wallet.credits); END IF;

  IF v_unlimited THEN
    -- Unlimited year: nothing is held, so nothing is charged on completion or returned on close.
    v_balance := v_wallet.credits; v_held := 0;
    INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
    VALUES (p_org_id, 'unlimited_covered', 0, v_balance, p_request_id::text, 'E-signature request covered by the unlimited year');
  ELSE
    v_held := p_cost;
    v_balance := v_wallet.credits - p_cost;
    UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
    INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
    VALUES (p_org_id, 'esign_hold', -p_cost, v_balance, p_request_id::text, 'E-signature request sent - held until everyone signs; returned if declined, voided or expired');
  END IF;
  UPDATE public.esign_requests SET status = 'sent', sent_at = now(), expires_at = now() + make_interval(days => expires_in_days),
         credits_held = v_held, updated_at = now() WHERE id = p_request_id;
  INSERT INTO public.esign_recipient_tokens (recipient_id, request_id) SELECT id, p_request_id FROM public.esign_recipients WHERE request_id = p_request_id;
  UPDATE public.esign_recipients SET status = 'sent' WHERE request_id = p_request_id AND (v_req.signing_order = 'parallel' OR sign_order = 1);
  INSERT INTO public.esign_events (request_id, org_id, event_type, metadata)
  VALUES (p_request_id, p_org_id, 'sent', jsonb_build_object('by', p_user_id, 'credits_held', v_held, 'unlimited_year', v_unlimited, 'document_sha256', v_req.source_sha256, 'signing_order', v_req.signing_order));
  RETURN jsonb_build_object('outcome', 'sent', 'new_balance', v_balance, 'notify', (
    SELECT jsonb_agg(jsonb_build_object('recipient_id', r.id, 'name', r.name, 'email', r.email, 'token', t.token) ORDER BY r.sign_order)
    FROM public.esign_recipients r JOIN public.esign_recipient_tokens t ON t.recipient_id = r.id WHERE r.request_id = p_request_id AND r.status = 'sent'));
END; $function$;
