REVOKE ALL ON public.crm_administrators,public.crm_records,public.crm_conversations,public.crm_messages,public.crm_activities,public.crm_tasks,public.crm_settings,public.crm_api_keys,public.crm_rate_limits,public.crm_ai_usage,public.crm_requests,public.crm_campaigns,public.crm_payment_events,public.crm_notifications,public.crm_email_events FROM anon,PUBLIC;
REVOKE ALL ON public.crm_api_keys,public.crm_rate_limits,public.crm_requests FROM authenticated;
CREATE FUNCTION public.crm_workflow_preview(p_page integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM (SELECT r.id,r.business_name,r.stage,r.marketing_consent,w.credits,CASE WHEN r.marketing_consent<>'opted_in' OR EXISTS(SELECT 1 FROM public.suppressed_emails e WHERE lower(e.email)=lower(r.email)) THEN 'ineligible_consent_or_suppression' WHEN w.credits<=0 THEN 'Free credit depletion' WHEN w.credits<=10 THEN 'Low credit balance' WHEN r.last_activity_at<now()-interval '30 days' THEN 'Inactive customer' WHEN NOT EXISTS(SELECT 1 FROM public.envelopes e WHERE e.org_id=r.org_id) THEN 'Registered with no waiver' WHEN r.stage='paying_customer' THEN 'First purchase' WHEN r.stage='repeat_customer' THEN 'Repeat purchase' ELSE 'New account onboarding' END AS proposed_workflow,true AS dry_run FROM public.crm_records r LEFT JOIN public.wallets w ON w.org_id=r.org_id WHERE r.org_id IS NOT NULL ORDER BY r.created_at LIMIT 25 OFFSET greatest(0,p_page)*25) t $$;
REVOKE ALL ON FUNCTION public.crm_workflow_preview(integer) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.crm_workflow_preview(integer) TO service_role;
CREATE FUNCTION public.crm_delete_conversation_metadata() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN DELETE FROM public.crm_activities WHERE conversation_id=OLD.id; RETURN OLD; END $$;
REVOKE ALL ON FUNCTION public.crm_delete_conversation_metadata() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER crm_conversation_metadata_cleanup BEFORE DELETE ON public.crm_conversations FOR EACH ROW EXECUTE FUNCTION public.crm_delete_conversation_metadata();
CREATE FUNCTION public.crm_link_verified_customer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE e text; r uuid; o text; BEGIN
 IF NEW.org_id IS NULL THEN RETURN NEW; END IF;
 SELECT lower(email) INTO e FROM auth.users WHERE id=NEW.user_id AND email_confirmed_at IS NOT NULL AND coalesce(is_anonymous,false)=false;
 IF e IS NULL THEN RETURN NEW; END IF;
 SELECT name INTO o FROM public.organizations WHERE id=NEW.org_id;
 SELECT id INTO r FROM public.crm_records WHERE org_id=NEW.org_id OR lower(email)=e ORDER BY org_id NULLS LAST LIMIT 1;
 IF r IS NULL THEN INSERT INTO public.crm_records(business_name,email,contact_name,org_id,account_user_id,stage,source) VALUES(coalesce(o,''),e,NEW.full_name,NEW.org_id,NEW.user_id,'registered',coalesce(NEW.signup_source_path,'registration')) RETURNING id INTO r;
 ELSE UPDATE public.crm_records SET org_id=NEW.org_id,account_user_id=NEW.user_id,last_activity_at=now(),stage=CASE WHEN stage IN('paying_customer','repeat_customer') THEN stage ELSE 'registered' END WHERE id=r AND (org_id IS NULL OR org_id=NEW.org_id); END IF;
 INSERT INTO public.crm_activities(record_id,kind,event_key) VALUES(r,'customer.registered','registration:'||NEW.org_id) ON CONFLICT(event_key) DO NOTHING;
 RETURN NEW;
 EXCEPTION WHEN OTHERS THEN RAISE LOG 'CRM registration linking deferred'; RETURN NEW;
 END $$;
REVOKE ALL ON FUNCTION public.crm_link_verified_customer() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER crm_verified_registration AFTER INSERT OR UPDATE OF org_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.crm_link_verified_customer();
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