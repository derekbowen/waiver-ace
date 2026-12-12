-- Rollback for docs/billing/unlimited-year-migration.sql.
-- Refused while any organization still has paid time left: removing the plan would start charging a customer who
-- paid for a year. Refund them and end their plan first
--   (UPDATE public.unlimited_plan_purchases SET starts_at = least(starts_at, now()), ends_at = now()
--    WHERE org_id = '<organization>' AND ends_at > now();)
-- then run this file.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.unlimited_plan_purchases WHERE ends_at > now()) THEN
    RAISE EXCEPTION 'rollback refused: % organization(s) still have a paid unlimited year',
      (SELECT count(DISTINCT org_id) FROM public.unlimited_plan_purchases WHERE ends_at > now());
  END IF;
END $$;

-- Charging goes back to exactly what it was. The one extra line kept in charge_completed_waiver is the check that a
-- waiver already recorded as covered is never charged afterwards.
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
 IF v_balance<=-10 THEN RAISE EXCEPTION 'Waiver collection paused. Ask the account administrator to review the credit balance.'; END IF;
 UPDATE public.wallets SET credits=credits-v_cost,updated_at=now() WHERE org_id=v_env.org_id RETURNING credits INTO v_balance;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(v_env.org_id,'waiver_deduction',-v_cost,v_balance,v_ref,'Completed waiver: base 1 credit plus existing premium features');
 UPDATE public.envelopes SET credits_charged=credits_charged+v_cost WHERE id=p_envelope_id;
END; $function$;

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
  IF v_wallet.credits < p_cost THEN RETURN jsonb_build_object('outcome', 'insufficient_credits', 'new_balance', v_wallet.credits); END IF;

  v_balance := v_wallet.credits - p_cost;
  UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
  VALUES (p_org_id, 'esign_hold', -p_cost, v_balance, p_request_id::text, 'E-signature request sent - held until everyone signs; returned if declined, voided or expired');
  UPDATE public.esign_requests SET status = 'sent', sent_at = now(), expires_at = now() + make_interval(days => expires_in_days),
         credits_held = p_cost, updated_at = now() WHERE id = p_request_id;
  INSERT INTO public.esign_recipient_tokens (recipient_id, request_id) SELECT id, p_request_id FROM public.esign_recipients WHERE request_id = p_request_id;
  UPDATE public.esign_recipients SET status = 'sent' WHERE request_id = p_request_id AND (v_req.signing_order = 'parallel' OR sign_order = 1);
  INSERT INTO public.esign_events (request_id, org_id, event_type, metadata)
  VALUES (p_request_id, p_org_id, 'sent', jsonb_build_object('by', p_user_id, 'credits_held', p_cost, 'document_sha256', v_req.source_sha256, 'signing_order', v_req.signing_order));
  RETURN jsonb_build_object('outcome', 'sent', 'new_balance', v_balance, 'notify', (
    SELECT jsonb_agg(jsonb_build_object('recipient_id', r.id, 'name', r.name, 'email', r.email, 'token', t.token) ORDER BY r.sign_order)
    FROM public.esign_recipients r JOIN public.esign_recipient_tokens t ON t.recipient_id = r.id WHERE r.request_id = p_request_id AND r.status = 'sent'));
END; $function$;

-- With these two gone, the app hides the offer and checkout refuses to sell it.
DROP FUNCTION IF EXISTS public.grant_unlimited_year(uuid, text, integer);
DROP FUNCTION IF EXISTS public.unlimited_plan_until(uuid);
-- KEPT on purpose: the unlimited_plan_purchases table, every 'unlimited_covered' ledger row and its unique index.
-- They are the history that stops a payment being granted twice or a covered waiver being charged if the change is
-- applied again (re-apply = run docs/billing/unlimited-year-migration.sql again).
