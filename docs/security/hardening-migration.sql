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

-- 8. Wallet. An account administrator could write any column of their own wallet from the browser,
--    including the credit balance. The browser only ever changes the three auto-recharge settings,
--    so those are the only columns it may write now. Balances change only through the credit routines.
REVOKE UPDATE ON public.wallets FROM anon, authenticated;
GRANT UPDATE (auto_recharge_enabled, auto_recharge_threshold, auto_recharge_package) ON public.wallets TO authenticated;

-- 9. Signed-waiver evidence. An account administrator could mark a waiver signed or completed, or edit its
--    signature, signing time, stored PDF reference or charge, straight from the browser without anyone signing
--    (and without the completion charge). Browser sessions may still create a waiver to send, cancel one and
--    edit its other details. Signing itself runs through the signing routines and the server, which are not
--    restricted here.
CREATE OR REPLACE FUNCTION public.guard_envelope_evidence()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status::text NOT IN ('draft', 'sent')
       OR NEW.signed_at IS NOT NULL OR NEW.signature_data IS NOT NULL
       OR NEW.pdf_storage_key IS NOT NULL OR NEW.pdf_hash IS NOT NULL THEN
      RAISE EXCEPTION 'A waiver can only be created unsigned' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT (NEW.status::text = 'canceled' OR (OLD.status::text = 'draft' AND NEW.status::text = 'sent')) THEN
    RAISE EXCEPTION 'A waiver''s status changes only by signing or cancelling' USING ERRCODE = '42501';
  END IF;
  IF NEW.signed_at IS DISTINCT FROM OLD.signed_at
     OR NEW.signature_data IS DISTINCT FROM OLD.signature_data
     OR NEW.pdf_storage_key IS DISTINCT FROM OLD.pdf_storage_key
     OR NEW.pdf_hash IS DISTINCT FROM OLD.pdf_hash
     OR NEW.ip_address IS DISTINCT FROM OLD.ip_address
     OR NEW.user_agent IS DISTINCT FROM OLD.user_agent
     OR NEW.credits_charged IS DISTINCT FROM OLD.credits_charged
     OR NEW.completion_credit_cost IS DISTINCT FROM OLD.completion_credit_cost THEN
    RAISE EXCEPTION 'Signing evidence and charges cannot be edited' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER guard_envelope_evidence BEFORE INSERT OR UPDATE ON public.envelopes
  FOR EACH ROW EXECUTE FUNCTION public.guard_envelope_evidence();

-- 10. Structure report. Anyone could read the database's structure and account counts.
--     Only the server's own comparison tool uses it.
REVOKE ALL ON FUNCTION public.schema_fingerprint() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schema_fingerprint() TO service_role;

-- 11. Cancelled waivers. The signing link kept returning the full waiver text, booking details and the
--     guest's name and email after cancellation. It now returns only that the waiver is cancelled,
--     which is all the signing page shows.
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

  IF v_status = 'canceled' THEN
    INSERT INTO public.envelope_access_log
      (envelope_id, signing_token, ip_address, user_agent, caller_email, outcome)
    VALUES (v_envelope_id, v_token, p_ip_address, p_user_agent, NULLIF(v_caller_email, ''), 'allowed');
    RETURN jsonb_build_object('id', v_envelope_id, 'status', 'canceled');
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
$function$;
