DO $$
DECLARE s public.crm_email_settings; c uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); a text; result jsonb; eid text:='qa-'||gen_random_uuid(); mid text:='em_qa'||replace(gen_random_uuid()::text,'-',''); i integer; accepted integer:=0;
BEGIN
 BEGIN
  SELECT * INTO s FROM public.crm_email_settings WHERE id=1;
  IF NOT s.suspended OR s.inbound_enabled OR s.daily_budget<>0 OR s.monthly_budget<>0 THEN RAISE EXCEPTION 'Default email activation must remain disabled'; END IF;
  IF public.crm_reserve_email(eid,1,'outbound') THEN RAISE EXCEPTION 'Suspension must prevent email reservations'; END IF;
  INSERT INTO public.crm_records(id,business_name,email) VALUES(r,'CRM email QA fixture','qa@example.invalid');
  INSERT INTO public.crm_conversations(id,session_hash,record_id,expires_at) VALUES(c,eid,r,now()+interval '1 day');
  a:=public.crm_issue_reply_route(c);
  IF a NOT SIMILAR TO 'reply-[a-f0-9]{48}@inbound.rentalwaivers.com' OR public.crm_issue_reply_route(c)<>a THEN RAISE EXCEPTION 'Reply routes must be opaque and stable'; END IF;
  UPDATE public.crm_email_settings SET suspended=false,inbound_enabled=true,dns_verified_at=now(),webhook_verified_at=now(),webhook_configured_at=now(),daily_budget=1000000,monthly_budget=10000000 WHERE id=1;
  result:=public.crm_ingest_email_event(eid,'email.received',mid,'guest@gmail.com',a,'QA subject','QA plain text');
  IF NOT (result->>'processed')::boolean THEN RAISE EXCEPTION 'Incoming reply not processed'; END IF;
  result:=public.crm_ingest_email_event(eid,'email.received',mid,'guest@gmail.com',a,'QA subject','QA plain text');
  IF NOT (result->>'duplicate')::boolean OR (SELECT count(*) FROM public.crm_notifications WHERE event_key='email.reply:'||mid)<>1 THEN RAISE EXCEPTION 'Incoming idempotency failed'; END IF;
  IF (SELECT control FROM public.crm_conversations WHERE id=c)<>'human' THEN RAISE EXCEPTION 'Incoming reply must stay under human control'; END IF;
  result:=public.crm_ingest_email_event(eid||'-prnm','email.delivered','em_prnm','team@poolrentalnearme.com','qa@example.invalid');
  IF NOT (result->>'ignored')::boolean OR EXISTS(SELECT 1 FROM public.crm_email_events WHERE id=eid||'-prnm') THEN RAISE EXCEPTION 'Unrelated PRNM data retained'; END IF;
  IF has_function_privilege('authenticated','public.crm_ingest_email_event(text,text,text,text,text,text,text,text)','EXECUTE') OR has_table_privilege('anon','public.crm_email_messages','SELECT') THEN RAISE EXCEPTION 'Email access leak'; END IF;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='Rollback successful email test fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $$;
