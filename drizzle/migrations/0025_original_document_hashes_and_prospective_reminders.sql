CREATE TABLE public.waiver_original_documents (envelope_id uuid NOT NULL REFERENCES public.envelopes(id), org_id uuid NOT NULL REFERENCES public.organizations(id), storage_key text NOT NULL, observed_sha256 text NOT NULL CHECK(observed_sha256 ~ '^[0-9a-f]{64}$'), recorded_sha256 text, file_size bigint NOT NULL, observed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(envelope_id,storage_key));
GRANT SELECT ON public.waiver_original_documents TO authenticated;
GRANT SELECT,INSERT ON public.waiver_original_documents TO service_role;
ALTER TABLE public.waiver_original_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY original_documents_admin_read ON public.waiver_original_documents FOR SELECT TO authenticated USING (org_id=public.get_user_org_id(auth.uid()) AND public.has_role(auth.uid(),'admin'));
CREATE TABLE public.waiver_reminder_policy (id integer PRIMARY KEY CHECK(id=1), activated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.waiver_reminder_policy TO service_role;
ALTER TABLE public.waiver_reminder_policy ENABLE ROW LEVEL SECURITY;
INSERT INTO public.waiver_reminder_policy(id) VALUES(1);
CREATE TABLE public.waiver_lifecycle_dispatches (message_id text PRIMARY KEY, envelope_id uuid NOT NULL REFERENCES public.envelopes(id), kind text NOT NULL CHECK(kind IN ('reminder','expired')), ordinal integer NOT NULL, queued_at timestamptz NOT NULL DEFAULT now(), UNIQUE(envelope_id,kind,ordinal));
GRANT SELECT,INSERT ON public.waiver_lifecycle_dispatches TO service_role;
ALTER TABLE public.waiver_lifecycle_dispatches ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.enqueue_waiver_lifecycle_email(p_envelope_id uuid,p_kind text,p_expected_count integer,p_message_id text,p_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.envelopes; boundary timestamptz; n integer; BEGIN
IF p_kind NOT IN ('reminder','expired') OR p_expected_count IS NULL THEN RAISE EXCEPTION 'Invalid lifecycle request'; END IF;
SELECT activated_at INTO boundary FROM public.waiver_reminder_policy WHERE id=1;
SELECT * INTO e FROM public.envelopes WHERE id=p_envelope_id FOR UPDATE;
IF e.id IS NULL OR e.created_at<boundary OR e.status NOT IN ('sent','viewed') OR e.is_group_waiver OR e.signed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.group_signatures WHERE envelope_id=e.id) THEN RETURN false; END IF;
IF lower(trim(p_payload->>'to'))<>lower(trim(e.signer_email)) OR p_payload->>'message_id' IS DISTINCT FROM p_message_id OR p_payload->>'idempotency_key' IS DISTINCT FROM p_message_id OR p_payload->>'envelope_id' IS DISTINCT FROM e.id::text THEN RAISE EXCEPTION 'Invalid lifecycle identity'; END IF;
IF p_kind='reminder' THEN
 IF e.reminder_count<>p_expected_count OR e.reminder_count>=3 OR e.created_at>now()-interval '24 hours' OR (e.expires_at IS NOT NULL AND e.expires_at<=now()) OR EXISTS(SELECT 1 FROM public.waiver_lifecycle_dispatches WHERE envelope_id=e.id AND kind='reminder' AND queued_at>now()-interval '24 hours') OR EXISTS(SELECT 1 FROM public.envelope_events WHERE envelope_id=e.id AND event_type IN ('envelope.reminder_sent','reminder.sent') AND created_at>now()-interval '24 hours') THEN RETURN false; END IF;
ELSE
 IF e.expires_at IS NULL OR e.expires_at>now() THEN RETURN false; END IF;
END IF;
INSERT INTO public.waiver_lifecycle_dispatches(message_id,envelope_id,kind,ordinal) VALUES(p_message_id,e.id,p_kind,CASE WHEN p_kind='expired' THEN 0 ELSE p_expected_count+1 END) ON CONFLICT DO NOTHING; GET DIAGNOSTICS n=ROW_COUNT; IF n=0 THEN RETURN false; END IF;
IF p_kind='reminder' THEN UPDATE public.envelopes SET reminder_count=reminder_count+1 WHERE id=e.id;
ELSE UPDATE public.envelopes SET status='expired' WHERE id=e.id; END IF;
INSERT INTO public.envelope_events(envelope_id,event_type,metadata) VALUES(e.id,CASE WHEN p_kind='reminder' THEN 'envelope.reminder_queued' ELSE 'envelope.expired' END,jsonb_build_object('source','prospective-lifecycle','message_id',p_message_id));
PERFORM public.enqueue_email('transactional_emails',p_payload); RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_waiver_lifecycle_email(uuid,text,integer,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_waiver_lifecycle_email(uuid,text,integer,text,jsonb) TO service_role;