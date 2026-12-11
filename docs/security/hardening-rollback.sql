-- Rollback for hardening-migration.sql: restores the exact routines, permissions and rules captured from the
-- live database on December 11 2026 before the change. It removes no data and no history.
-- Note: this deliberately reopens the gaps the migration closes; re-apply with hardening-migration.sql.
CREATE OR REPLACE FUNCTION public.add_credits(p_org_id uuid, p_amount integer, p_reference_id text, p_type text, p_notes text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  new_balance integer;
BEGIN
  -- Only admins can call this function
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  -- Admin can only grant credits to their own org
  IF p_org_id != public.get_user_org_id(auth.uid()) THEN
    RAISE EXCEPTION 'permission denied: wrong org';
  END IF;

  UPDATE public.wallets
  SET credits = credits + p_amount, updated_at = now()
  WHERE org_id = p_org_id
  RETURNING credits INTO new_balance;

  IF NOT FOUND THEN
    INSERT INTO public.wallets (org_id, credits)
    VALUES (p_org_id, p_amount)
    RETURNING credits INTO new_balance;
  END IF;

  INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
  VALUES (p_org_id, p_type, p_amount, new_balance, p_reference_id, p_notes);

  RETURN new_balance;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.deduct_credit(p_org_id uuid, p_reference_id text DEFAULT NULL::text, p_type credit_transaction_type DEFAULT 'waiver_deduction'::credit_transaction_type, p_amount integer DEFAULT 1, p_notes text DEFAULT NULL::text)
 RETURNS TABLE(success boolean, new_balance integer, needs_recharge boolean, error_message text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_wallet public.wallets%ROWTYPE; v_new integer; v_amount integer;
BEGIN
 IF auth.uid() IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=auth.uid() AND org_id=p_org_id) THEN RETURN QUERY SELECT false,0,false,'Not a member of this organization'::text; RETURN; END IF;
 SELECT * INTO v_wallet FROM public.wallets WHERE org_id=p_org_id FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT false,0,false,'No wallet found for organization'::text; RETURN; END IF;
 -- Compatibility: every existing creation entry point may still request a deduction. Completion triggers alone own waiver billing.
 IF p_type='waiver_deduction' AND EXISTS(SELECT 1 FROM public.envelopes WHERE id::text=p_reference_id AND org_id=p_org_id) THEN RETURN QUERY SELECT true,v_wallet.credits,false,NULL::text; RETURN; END IF;
 IF v_wallet.credits<=0 THEN RETURN QUERY SELECT false,v_wallet.credits,false,'Waiver collection paused. Add credits to continue.'::text; RETURN; END IF;
 v_amount:=greatest(p_amount,1); v_new:=v_wallet.credits-v_amount;
 UPDATE public.wallets SET credits=v_new,updated_at=now() WHERE id=v_wallet.id;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(p_org_id,p_type,-v_amount,v_new,p_reference_id,p_notes);
 RETURN QUERY SELECT true,v_new,(v_wallet.auto_recharge_enabled AND v_new<=v_wallet.auto_recharge_threshold),NULL::text;
END; $function$
;
CREATE OR REPLACE FUNCTION public.verify_check_in_pass(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pass public.check_in_passes%ROWTYPE;
  v_org uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'unauthorized');
  END IF;

  v_org := public.get_user_org_id(auth.uid());

  SELECT * INTO v_pass FROM public.check_in_passes
  WHERE upper(pass_code) = upper(trim(p_code));

  IF v_pass.id IS NULL OR v_pass.org_id <> v_org THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  IF v_pass.valid_until IS NOT NULL AND v_pass.valid_until < now() THEN
    RETURN jsonb_build_object(
      'valid', false, 'reason', 'expired',
      'guest_name', v_pass.guest_name,
      'valid_until', v_pass.valid_until
    );
  END IF;

  UPDATE public.check_in_passes
  SET checked_in_at = now(), check_in_count = check_in_count + 1
  WHERE id = v_pass.id
  RETURNING * INTO v_pass;

  RETURN jsonb_build_object(
    'valid', true,
    'pass_code', v_pass.pass_code,
    'guest_name', v_pass.guest_name,
    'covered_names', to_jsonb(v_pass.covered_names),
    'activity_name', v_pass.activity_name,
    'valid_until', v_pass.valid_until,
    'envelope_id', v_pass.envelope_id,
    'check_in_count', v_pass.check_in_count
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_user_org_id(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT org_id FROM public.profiles WHERE user_id = _user_id LIMIT 1
$function$
;
GRANT EXECUTE ON FUNCTION public.add_credits(uuid, integer, text, public.credit_transaction_type, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_credits(uuid, integer, text, text, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deduct_credit(uuid, text, public.credit_transaction_type, integer, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.deduct_credit(uuid, text, text) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_credit_dispute_atomic(uuid, text, text, integer) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.verify_check_in_pass(text) TO PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.documents DROP CONSTRAINT IF EXISTS documents_file_size_nonnegative;
ALTER POLICY "Org members can create agent keys" ON public.agent_keys
  WITH CHECK ((org_id = get_user_org_id(auth.uid())) AND (created_by = auth.uid()));
ALTER POLICY "Org members can update their agent keys" ON public.agent_keys
  USING (org_id = get_user_org_id(auth.uid()))
  WITH CHECK (org_id = get_user_org_id(auth.uid()));
