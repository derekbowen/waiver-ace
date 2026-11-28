CREATE TABLE public.completion_email_dispatches(message_id text PRIMARY KEY, envelope_id uuid NOT NULL REFERENCES public.envelopes(id), created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.completion_email_dispatches TO service_role;
ALTER TABLE public.completion_email_dispatches ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.enqueue_completion_email(p_message_id text,p_envelope_id uuid,p_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE n integer; BEGIN
IF NOT EXISTS(SELECT 1 FROM public.envelopes e WHERE e.id=p_envelope_id AND (e.signed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.group_signatures g WHERE g.envelope_id=e.id))) THEN RAISE EXCEPTION 'Signed evidence required'; END IF;
INSERT INTO public.completion_email_dispatches(message_id,envelope_id) VALUES(p_message_id,p_envelope_id) ON CONFLICT DO NOTHING; GET DIAGNOSTICS n=ROW_COUNT;
IF n=0 THEN RETURN false; END IF;
PERFORM public.enqueue_email('transactional_emails',p_payload); RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_completion_email(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_completion_email(text,uuid,jsonb) TO service_role;