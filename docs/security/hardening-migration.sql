-- Security hardening, December 11 2026. Proposed: NOT applied until the owner approves.
-- Changes no balance, price, package, ledger row or waiver. Every UPDATE names its rows with WHERE.

-- 1. Adding credits. The typed routine added any amount to any organization for any caller, signed in or not.
--    Server code grants purchases through add_credits_internal, so nothing in the app calls this one from a browser.
REVOKE ALL ON FUNCTION public.add_credits(uuid, integer, text, public.credit_transaction_type, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_credits(uuid, integer, text, public.credit_transaction_type, text) TO service_role;

--    The manual-grant routine let any account administrator add credits to their own organization.
--    It now answers only to the platform owner allowlist (the same list that protects the CRM).
CREATE OR REPLACE FUNCTION public.add_credits(p_org_id uuid, p_amount integer, p_reference_id text, p_type text, p_notes text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  new_balance integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_crm_admin() THEN
    RAISE EXCEPTION 'permission denied';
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
$function$;
REVOKE ALL ON FUNCTION public.add_credits(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_credits(uuid, integer, text, text, text) TO authenticated, service_role;

-- 2. Spending credits. A caller who was not signed in skipped the membership check and could drain any wallet.
--    Now: a signed-in caller must belong to the organization; a caller with no identity must be this app's own
--    server (service credential) or the database itself (triggers, scheduled jobs). Also: a paid tool can no
--    longer push a small positive balance below zero. One-credit charges behave exactly as before.
CREATE OR REPLACE FUNCTION public.deduct_credit(p_org_id uuid, p_reference_id text DEFAULT NULL::text, p_type public.credit_transaction_type DEFAULT 'waiver_deduction'::public.credit_transaction_type, p_amount integer DEFAULT 1, p_notes text DEFAULT NULL::text)
 RETURNS TABLE(success boolean, new_balance integer, needs_recharge boolean, error_message text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_wallet public.wallets%ROWTYPE; v_new integer; v_amount integer;
BEGIN
 IF auth.uid() IS NULL THEN
  IF coalesce(auth.role(),'service_role') <> 'service_role' THEN RETURN QUERY SELECT false,0,false,'Sign in to use credits'::text; RETURN; END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=auth.uid() AND org_id=p_org_id) THEN RETURN QUERY SELECT false,0,false,'Not a member of this organization'::text; RETURN; END IF;
 SELECT * INTO v_wallet FROM public.wallets WHERE org_id=p_org_id FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT false,0,false,'No wallet found for organization'::text; RETURN; END IF;
 -- Compatibility: every existing creation entry point may still request a deduction. Completion triggers alone own waiver billing.
 IF p_type='waiver_deduction' AND EXISTS(SELECT 1 FROM public.envelopes WHERE id::text=p_reference_id AND org_id=p_org_id) THEN RETURN QUERY SELECT true,v_wallet.credits,false,NULL::text; RETURN; END IF;
 IF v_wallet.credits<=0 THEN RETURN QUERY SELECT false,v_wallet.credits,false,'Waiver collection paused. Add credits to continue.'::text; RETURN; END IF;
 v_amount:=greatest(p_amount,1);
 IF v_wallet.credits<v_amount THEN RETURN QUERY SELECT false,v_wallet.credits,false,format('Not enough credits. This needs %s and you have %s.',v_amount,v_wallet.credits); RETURN; END IF;
 v_new:=v_wallet.credits-v_amount;
 UPDATE public.wallets SET credits=v_new,updated_at=now() WHERE id=v_wallet.id;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(p_org_id,p_type,-v_amount,v_new,p_reference_id,p_notes);
 RETURN QUERY SELECT true,v_new,(v_wallet.auto_recharge_enabled AND v_new<=v_wallet.auto_recharge_threshold),NULL::text;
END; $function$;
REVOKE ALL ON FUNCTION public.deduct_credit(uuid, text, public.credit_transaction_type, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_credit(uuid, text, public.credit_transaction_type, integer, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.deduct_credit(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_credit(uuid, text, text) TO authenticated, service_role;

-- 3. Automatic reimbursements. The routine took any user id from any caller. Only the server function calls it.
REVOKE ALL ON FUNCTION public.process_credit_dispute_atomic(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_credit_dispute_atomic(uuid, text, text, integer) TO service_role;

-- 4. Check-in. An account with no organization passed the organization comparison and could check in,
--    and read the guest details of, any organization's pass.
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
  IF v_org IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  SELECT * INTO v_pass FROM public.check_in_passes
  WHERE upper(pass_code) = upper(trim(p_code));

  IF v_pass.id IS NULL OR v_pass.org_id IS DISTINCT FROM v_org THEN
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
$function$;
REVOKE ALL ON FUNCTION public.verify_check_in_pass(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_check_in_pass(text) TO authenticated, service_role;

-- 5. Organization lookup. Anyone could ask which organization another account belongs to.
--    It now answers only about the caller's own account, or to this app's server and the database itself.
--    Every access rule calls it with the caller's own id, so those rules behave exactly as before.
CREATE OR REPLACE FUNCTION public.get_user_org_id(_user_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT org_id FROM public.profiles
  WHERE user_id = _user_id
    AND (_user_id = auth.uid() OR coalesce(auth.role(), 'service_role') = 'service_role')
  LIMIT 1
$function$;

-- 6. Stored-file size. A negative size lowered the recorded storage use. No existing row is negative.
ALTER TABLE public.documents ADD CONSTRAINT documents_file_size_nonnegative CHECK (file_size >= 0);

-- 7. Agent keys. Any member could create a full-access key or raise a key to full access.
--    Full access (send waivers, create templates, spend credits) now needs an administrator.
ALTER POLICY "Org members can create agent keys" ON public.agent_keys
  WITH CHECK ((org_id = get_user_org_id(auth.uid())) AND (created_by = auth.uid())
              AND (access = 'read' OR has_role(auth.uid(), 'admin'::app_role)));
ALTER POLICY "Org members can update their agent keys" ON public.agent_keys
  USING (org_id = get_user_org_id(auth.uid()))
  WITH CHECK ((org_id = get_user_org_id(auth.uid()))
              AND (access = 'read' OR has_role(auth.uid(), 'admin'::app_role)));
