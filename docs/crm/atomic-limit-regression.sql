DO $$
DECLARE x jsonb; i integer; accepted integer:=0; u uuid:=gen_random_uuid();
BEGIN
 BEGIN
  IF (SELECT visitor_per_minute FROM public.crm_settings WHERE id=1)<>10 THEN RAISE EXCEPTION 'Visitor limit must start at 10'; END IF;
  IF (SELECT ip_per_hour FROM public.crm_settings WHERE id=1)<>50 THEN RAISE EXCEPTION 'IP limit must start at 50'; END IF;
  IF (SELECT muse_per_minute FROM public.crm_settings WHERE id=1)<>120 THEN RAISE EXCEPTION 'Muse limit must start at 120'; END IF;
  IF (SELECT bulk_limit FROM public.crm_settings WHERE id=1)<>100 THEN RAISE EXCEPTION 'Bulk limit must start at 100'; END IF;
  FOR i IN 1..11 LOOP x:=public.crm_take_limit('regression_visitor',u::text,10,3600); IF (x->>'allowed')::boolean THEN accepted:=accepted+1; END IF; END LOOP;
  IF accepted<>10 OR (x->>'retry_after')::integer<1 THEN RAISE EXCEPTION 'Visitor enforcement failed'; END IF;
  accepted:=0;
  FOR i IN 1..51 LOOP x:=public.crm_take_limit('regression_ip',u::text,50,3600); IF (x->>'allowed')::boolean THEN accepted:=accepted+1; END IF; END LOOP;
  IF accepted<>50 THEN RAISE EXCEPTION 'IP enforcement failed'; END IF;
  accepted:=0;
  FOR i IN 1..121 LOOP x:=public.crm_take_limit('regression_muse',u::text,120,3600); IF (x->>'allowed')::boolean THEN accepted:=accepted+1; END IF; END LOOP;
  IF accepted<>120 THEN RAISE EXCEPTION 'Muse enforcement failed'; END IF;
  IF has_function_privilege('anon','public.crm_take_limit(text,text,integer,integer)','EXECUTE') OR has_function_privilege('authenticated','public.crm_reserve_ai(uuid,uuid,numeric)','EXECUTE') THEN RAISE EXCEPTION 'Public limiter/budget privilege leak'; END IF;
  IF has_table_privilege('anon','public.crm_records','SELECT') OR has_table_privilege('authenticated','public.crm_api_keys','SELECT') THEN RAISE EXCEPTION 'Private CRM privilege leak'; END IF;
  INSERT INTO public.crm_rate_limits(scope,key_hash,window_start,expires_at,count) VALUES('test_expired',u::text,now()-interval '2 days',now()-interval '1 day',1);
  PERFORM public.crm_cleanup_expired();
  IF EXISTS(SELECT 1 FROM public.crm_rate_limits WHERE scope='test_expired' AND key_hash=u::text) THEN RAISE EXCEPTION 'Expiration failed'; END IF;
  RAISE SQLSTATE 'ZX001' USING MESSAGE='Rollback successful test fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $$;
