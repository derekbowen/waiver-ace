ALTER TABLE public.crm_tasks ADD COLUMN assigned_key_id uuid REFERENCES public.crm_api_keys(id);
CREATE INDEX crm_task_agent ON public.crm_tasks(assigned_key_id,status);
CREATE FUNCTION public.crm_consumed_credits(p_org uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(-sum(credits_delta),0)::bigint FROM public.credit_transactions WHERE org_id=p_org AND credits_delta<0 $$;
REVOKE ALL ON FUNCTION public.crm_consumed_credits(uuid) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.crm_consumed_credits(uuid) TO service_role;
CREATE FUNCTION public.crm_overview(p_from timestamptz,p_to timestamptz) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT jsonb_build_object(
 'conversations',(SELECT count(*) FROM public.crm_conversations WHERE created_at BETWEEN p_from AND p_to),
 'unique_visitors',(SELECT count(DISTINCT session_hash) FROM public.crm_conversations WHERE created_at BETWEEN p_from AND p_to),
 'leads',(SELECT count(*) FROM public.crm_records WHERE created_at BETWEEN p_from AND p_to),
 'qualified',(SELECT count(*) FROM public.crm_records WHERE qualification_score>=60 AND created_at BETWEEN p_from AND p_to),
 'registered',(SELECT count(*) FROM public.crm_records WHERE org_id IS NOT NULL AND created_at BETWEEN p_from AND p_to),
 'paying',(SELECT count(DISTINCT org_id) FROM public.crm_payment_events WHERE paid_at BETWEEN p_from AND p_to),
 'revenue_cents',(SELECT coalesce(sum(amount_cents),0) FROM public.crm_payment_events WHERE currency='usd' AND paid_at BETWEEN p_from AND p_to),
 'ai_reserved_credits',(SELECT coalesce(sum(coalesce(actual_credits,reserved_credits)),0) FROM public.crm_ai_usage WHERE created_at BETWEEN p_from AND p_to),
 'ai_requests',(SELECT count(*) FROM public.crm_ai_usage WHERE created_at BETWEEN p_from AND p_to),
 'pipeline',(SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM (SELECT stage,count(*) AS count FROM public.crm_records GROUP BY stage) t),
 'sources',(SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM (SELECT r.source,count(DISTINCT r.id) AS leads,count(DISTINCT r.id) FILTER(WHERE r.org_id IS NOT NULL) AS registrations,coalesce(sum(p.amount_cents) FILTER(WHERE p.currency='usd'),0) AS revenue_cents FROM public.crm_records r LEFT JOIN public.crm_payment_events p ON p.record_id=r.id AND p.paid_at BETWEEN p_from AND p_to WHERE r.created_at BETWEEN p_from AND p_to GROUP BY r.source) t),
 'landing_pages',(SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM (SELECT c.origin_path,count(*) AS conversations,count(*) FILTER(WHERE c.account_user_id IS NOT NULL) AS registrations FROM public.crm_conversations c WHERE c.created_at BETWEEN p_from AND p_to GROUP BY c.origin_path) t),
 'alerts',(SELECT count(*) FROM public.crm_notifications WHERE resolved=false),
 'rate_records',(SELECT count(*) FROM public.crm_rate_limits),
 'rejected_windows',(SELECT count(*) FROM public.crm_rate_limits WHERE (scope='visitor' AND count>(SELECT visitor_per_minute FROM public.crm_settings WHERE id=1)) OR (scope='chat_ip' AND count>(SELECT ip_per_hour FROM public.crm_settings WHERE id=1)) OR (scope='muse' AND count>(SELECT muse_per_minute FROM public.crm_settings WHERE id=1)))
) $$;
REVOKE ALL ON FUNCTION public.crm_overview(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.crm_overview(timestamptz,timestamptz) TO service_role;
CREATE FUNCTION public.crm_record_customer_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r uuid; BEGIN
 SELECT id INTO r FROM public.crm_records WHERE org_id=NEW.org_id;
 IF r IS NOT NULL THEN
  UPDATE public.crm_records SET last_activity_at=now(),stage=CASE WHEN NEW.type='purchase' THEN CASE WHEN (SELECT count(*) FROM public.credit_transactions WHERE org_id=NEW.org_id AND type='purchase')>=2 THEN 'repeat_customer' ELSE 'paying_customer' END ELSE stage END WHERE id=r;
  INSERT INTO public.crm_activities(record_id,kind,event_key,metadata) VALUES(r,'customer.credit_activity','credit:'||NEW.id,jsonb_build_object('transaction_id',NEW.id,'type',NEW.type,'credits_delta',NEW.credits_delta)) ON CONFLICT(event_key) DO NOTHING;
 END IF; RETURN NEW;
 EXCEPTION WHEN OTHERS THEN RAISE LOG 'CRM event recording deferred'; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.crm_record_customer_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER crm_purchase_activity AFTER INSERT ON public.credit_transactions FOR EACH ROW EXECUTE FUNCTION public.crm_record_customer_event();
