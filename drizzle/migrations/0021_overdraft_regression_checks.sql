DO $$
DECLARE v_org uuid; v_template uuid; v_version uuid; v_token uuid; v_balance integer;
BEGIN
 BEGIN
  INSERT INTO public.organizations(name) VALUES('QA overdraft rollback fixture') RETURNING id INTO v_org;
  INSERT INTO public.templates(org_id,name) VALUES(v_org,'QA Standard') RETURNING id INTO v_template;
  INSERT INTO public.template_versions(template_id,version,content,is_current) VALUES(v_template,1,'{"body":"QA waiver"}',true) RETURNING id INTO v_version;
  UPDATE public.wallets SET credits=0 WHERE org_id=v_org;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status) VALUES(v_org,v_version,'qa@example.invalid','sent') RETURNING signing_token INTO v_token;
  PERFORM public.sign_envelope(v_token,'QA Overdraft','{}');
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>-1 THEN RAISE EXCEPTION 'Existing overdraft allowance must be preserved'; END IF;
  UPDATE public.wallets SET credits=-10 WHERE org_id=v_org;
  INSERT INTO public.envelopes(org_id,template_version_id,signer_email,status) VALUES(v_org,v_version,'qa@example.invalid','sent') RETURNING signing_token INTO v_token;
  BEGIN
   PERFORM public.sign_envelope(v_token,'QA Paused','{}');
   RAISE EXCEPTION 'Signing at -10 was not blocked';
  EXCEPTION WHEN OTHERS THEN
   IF SQLERRM NOT LIKE 'Waiver collection paused.%' THEN RAISE; END IF;
  END;
  SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_org;
  IF v_balance<>-10 THEN RAISE EXCEPTION 'Blocked signing changed balance'; END IF;
  RAISE EXCEPTION USING MESSAGE='qa_overdraft_rollback_success',ERRCODE='P0002';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN
  IF SQLERRM<>'qa_overdraft_rollback_success' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'PASS: preserved overdraft and paused boundary; fixtures rolled back.';
END; $$;
