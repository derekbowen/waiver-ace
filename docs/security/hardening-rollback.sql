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

-- 8. Wallet: the browser may write any wallet column again.
REVOKE UPDATE (auto_recharge_enabled, auto_recharge_threshold, auto_recharge_package) ON public.wallets FROM authenticated;
GRANT UPDATE ON public.wallets TO anon, authenticated;

-- 9. Signed-waiver evidence: the guard is removed.
DROP TRIGGER IF EXISTS guard_envelope_evidence ON public.envelopes;
DROP FUNCTION IF EXISTS public.guard_envelope_evidence();

-- 10. Structure report: open to everyone again.
GRANT EXECUTE ON FUNCTION public.schema_fingerprint() TO PUBLIC, anon, authenticated, service_role;

-- 11. Cancelled waivers: the signing link returns the full waiver again.
CREATE OR REPLACE FUNCTION public.get_envelope_by_token(p_token text, p_ip_address text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
  v_caller_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_signer_email text;
  v_envelope_id  uuid;
  v_status text;
  v_source text;
  v_count integer;
  v_token uuid;
BEGIN
  BEGIN
    v_token := p_token::uuid;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;

  IF p_ip_address IS NOT NULL AND p_ip_address <> '' THEN
    v_count := public.bump_rate_limit('ip_token_loads', p_ip_address);
    IF v_count > 30 THEN
      INSERT INTO public.envelope_access_log
        (signing_token, ip_address, user_agent, caller_email, outcome)
      VALUES (v_token, p_ip_address, p_user_agent, NULLIF(v_caller_email, ''), 'rate_limited');
      RETURN jsonb_build_object('error', 'rate_limited',
        'message', 'Too many requests. Please wait a minute and try again.');
    END IF;
  END IF;

  SELECT e.id, e.signer_email, e.status::text, COALESCE(e.payload->>'source', '')
    INTO v_envelope_id, v_signer_email, v_status, v_source
  FROM public.envelopes e
  WHERE e.signing_token = v_token;

  IF v_envelope_id IS NULL THEN
    INSERT INTO public.envelope_access_log
      (signing_token, ip_address, user_agent, caller_email, outcome)
    VALUES (v_token, p_ip_address, p_user_agent, NULLIF(v_caller_email, ''), 'not_found');
    RETURN NULL;
  END IF;

  -- Skip email-match for kiosk-originated envelopes (placeholder signer email,
  -- meant to be filled in by the in-person guest after they tap "Start Signing").
  IF v_caller_email <> ''
     AND lower(v_signer_email) <> v_caller_email
     AND v_status NOT IN ('completed', 'signed', 'canceled', 'expired')
     AND v_source <> 'kiosk'
     AND v_signer_email <> 'kiosk@placeholder.local'
  THEN
    INSERT INTO public.envelope_access_log
      (envelope_id, signing_token, ip_address, user_agent, caller_email, outcome)
    VALUES (v_envelope_id, v_token, p_ip_address, p_user_agent, v_caller_email, 'email_mismatch');
    RETURN jsonb_build_object('error', 'email_mismatch',
      'message', 'This waiver was sent to a different email address. Sign in with the address it was sent to.');
  END IF;

  SELECT jsonb_build_object(
    'id', e.id,
    'status', e.status,
    'signer_name', e.signer_name,
    'signer_email', e.signer_email,
    'signing_token', e.signing_token,
    'payload', e.payload,
    'is_group_waiver', e.is_group_waiver,
    'group_token', e.group_token,
    'template_version_id', e.template_version_id,
    'template_content', tv.content,
    'template_variables', tv.variables,
    'require_photo', COALESCE(t.require_photo, false), 'allow_minors', COALESCE(t.allow_minors, true)
  ) INTO result
  FROM public.envelopes e
  JOIN public.template_versions tv ON tv.id = e.template_version_id
  JOIN public.templates t          ON t.id = tv.template_id
  WHERE e.signing_token = v_token;

  INSERT INTO public.envelope_access_log
    (envelope_id, signing_token, ip_address, user_agent, caller_email, outcome)
  VALUES (v_envelope_id, v_token, p_ip_address, p_user_agent, NULLIF(v_caller_email, ''), 'allowed');

  RETURN result;
END;
$function$
;
