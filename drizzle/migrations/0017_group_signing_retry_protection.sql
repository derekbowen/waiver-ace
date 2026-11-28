CREATE UNIQUE INDEX IF NOT EXISTS group_signature_request_unique ON public.group_signatures(envelope_id,(signature_data->>'signing_request_id')) WHERE signature_data->>'signing_request_id' IS NOT NULL;
DO $$
DECLARE v_definition text;
BEGIN
 SELECT pg_get_functiondef('public.sign_group_waiver(text,text,text,text,jsonb,text,text)'::regprocedure) INTO v_definition;
 IF position('signing_request_id' IN v_definition)=0 THEN
  v_definition:=replace(v_definition,'  INSERT INTO public.group_signatures (', E'  IF NULLIF(p_signature_data->>''signing_request_id'','''') IS NOT NULL THEN\n    SELECT id INTO v_signature_id FROM public.group_signatures\n    WHERE envelope_id=v_envelope_id AND signature_data->>''signing_request_id''=p_signature_data->>''signing_request_id'';\n    IF FOUND THEN\n      RETURN jsonb_build_object(''success'',true,''envelope_id'',v_envelope_id,''signature_id'',v_signature_id);\n    END IF;\n  END IF;\n\n  INSERT INTO public.group_signatures (');
  EXECUTE v_definition;
 END IF;
END; $$;