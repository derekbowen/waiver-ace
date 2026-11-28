-- Live regression suite. All fixture rows and credits roll back in the inner block.
DO $$
DECLARE
  v_org uuid; v_template uuid; v_version uuid; v_waiver uuid; v_token uuid;
  v_group uuid; v_balance integer; v_count integer; v_result jsonb; v_first jsonb;
BEGIN
 BEGIN
  INSERT INTO public.organizations(name) VALUES('QA pricing rollback fixture') RETURNING id INTO v_org;
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>100 THEN RAISE EXCEPTION 'Signup must grant exactly 100, got %',v_balance; END IF;
  PERFORM public.add_credits_internal(v_org,100,'welcome_'||v_org,'welcome_bonus','retry');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>100 THEN RAISE EXCEPTION 'Signup retry multiplied credits'; END IF;
  SELECT count(*) INTO v_count FROM public.credit_transactions WHERE org_id=v_org AND type='welcome_bonus';
  IF v_count<>1 THEN RAISE EXCEPTION 'Signup ledger must contain one grant'; END IF;

  INSERT INTO public.templates(org_id,name) VALUES(v_org,'QA Standard') RETURNING id INTO v_template;
  INSERT INTO public.template_versions(template_id,version,content,is_current) VALUES(v_template,1,'{"body":"QA liability waiver"}',true) RETURNING id INTO v_version;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status,credits_charged) VALUES(v_org,v_version,'qa@example.invalid','draft',1) RETURNING id,signing_token INTO v_waiver,v_token;
  PERFORM public.deduct_credit(v_org,v_waiver::text,'waiver_deduction'::public.credit_transaction_type,1,'legacy draft call');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>100 THEN RAISE EXCEPTION 'Draft must not consume credits'; END IF;
  UPDATE public.envelopes SET status='sent' WHERE id=v_waiver;
  PERFORM public.deduct_credit(v_org,v_waiver::text,'waiver_deduction'::public.credit_transaction_type,1,'legacy send call');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>100 THEN RAISE EXCEPTION 'Unsigned waiver must not consume credits'; END IF;
  v_result:=public.sign_envelope(v_token,'QA Guest','{"agreed_to_electronic_signing":true}');
  IF v_result->>'success'<>'true' THEN RAISE EXCEPTION 'Signature failed: %',v_result; END IF;
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>99 THEN RAISE EXCEPTION 'Completed standard waiver must consume one credit'; END IF;
  PERFORM public.sign_envelope(v_token,'QA Guest','{"agreed_to_electronic_signing":true}');
  PERFORM public.deduct_credit(v_org,v_waiver::text,'waiver_deduction'::public.credit_transaction_type,1,'late legacy call');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>99 THEN RAISE EXCEPTION 'Signature retry must not consume another credit'; END IF;

  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status,is_group_waiver,group_token) VALUES(v_org,v_version,'qa@example.invalid','sent',true,'qa-group-'||v_org) RETURNING id INTO v_group;
  v_first:=public.sign_group_waiver('qa-group-'||v_org,'QA One','one@example.invalid','QO','{"signing_request_id":"qa-one"}');
  v_result:=public.sign_group_waiver('qa-group-'||v_org,'QA One','one@example.invalid','QO','{"signing_request_id":"qa-one"}');
  IF v_result->>'signature_id' IS DISTINCT FROM v_first->>'signature_id' THEN RAISE EXCEPTION 'Group retry must return original signature'; END IF;
  PERFORM public.sign_group_waiver('qa-group-'||v_org,'QA Two','two@example.invalid','QT','{"signing_request_id":"qa-two"}');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>97 THEN RAISE EXCEPTION 'Two group guests must consume exactly two credits'; END IF;
  SELECT count(*) INTO v_count FROM public.group_signatures WHERE envelope_id=v_group;
  IF v_count<>2 THEN RAISE EXCEPTION 'Group retry must not create an extra signature'; END IF;

  PERFORM public.add_credits_internal(v_org,1250,'cs_qa_once','purchase','QA purchased pack');
  PERFORM public.add_credits_internal(v_org,1250,'cs_qa_once','purchase','QA replay');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>1347 THEN RAISE EXCEPTION 'Purchased 1250 pack must be granted exactly once'; END IF;
  SELECT count(*) INTO v_count FROM public.credit_transactions WHERE reference_id='cs_qa_once' AND type='purchase';
  IF v_count<>1 THEN RAISE EXCEPTION 'Purchase ledger must contain exactly one grant'; END IF;

  UPDATE public.templates SET require_photo=true,require_video=true WHERE id=v_template;
  UPDATE public.organizations SET brand_color='QA branding' WHERE id=v_org;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status) VALUES(v_org,v_version,'qa@example.invalid','sent') RETURNING id INTO v_waiver;
  UPDATE public.envelopes SET status='completed' WHERE id=v_waiver;
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>1343 THEN RAISE EXCEPTION 'All three premium features must retain one-credit surcharges'; END IF;

  -- Existing historical balances remain unchanged by login-style welcome retry.
  UPDATE public.wallets SET credits=777 WHERE org_id=v_org;
  PERFORM public.add_credits_internal(v_org,100,'another-welcome-retry','welcome_bonus','repeat login');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>777 THEN RAISE EXCEPTION 'Existing balance changed on repeat welcome'; END IF;
  -- Preserve the existing overdraft boundary; do not reset negative balances.
  UPDATE public.templates SET require_photo=false,require_video=false WHERE id=v_template;
  UPDATE public.organizations SET brand_color=NULL WHERE id=v_org;
  UPDATE public.wallets SET credits=0 WHERE org_id=v_org;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status) VALUES(v_org,v_version,'qa@example.invalid','sent') RETURNING id,signing_token INTO v_waiver,v_token;
  PERFORM public.sign_envelope(v_token,'QA Overdraft','{}');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>-1 THEN RAISE EXCEPTION 'Existing overdraft allowance must be preserved'; END IF;
  UPDATE public.wallets SET credits=-10 WHERE org_id=v_org;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status) VALUES(v_org,v_version,'qa@example.invalid','sent') RETURNING id,signing_token INTO v_waiver,v_token;
  BEGIN
    PERFORM public.sign_envelope(v_token,'QA Paused','{}');
    RAISE EXCEPTION 'Signing at the existing -10 limit was not blocked';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Waiver collection paused.%' THEN RAISE; END IF;
  END;
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>-10 THEN RAISE EXCEPTION 'Blocked signing changed balance'; END IF;
  RAISE EXCEPTION USING MESSAGE='qa_pricing_rollback_success',ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM<>'qa_pricing_rollback_success' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'PASS: 100 signup, one bonus, free draft/send, one completion credit, signing retry, group retry, distinct guests, 1250 purchase replay, premium charges, existing balance protection. Fixtures rolled back.';
END; $$;