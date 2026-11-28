ALTER TABLE public.organizations ALTER COLUMN retention_years SET DEFAULT 7;
CREATE TABLE public.waiver_document_versions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), envelope_id uuid NOT NULL REFERENCES public.envelopes(id), org_id uuid NOT NULL REFERENCES public.organizations(id), evidence_hash text NOT NULL, storage_key text NOT NULL UNIQUE, pdf_hash text NOT NULL, file_size bigint NOT NULL, page_count integer NOT NULL, signed_at timestamptz, reconstructed_at timestamptz NOT NULL DEFAULT now(), previous_storage_key text, reason text NOT NULL, UNIQUE(envelope_id,evidence_hash));
GRANT SELECT ON public.waiver_document_versions TO authenticated;
GRANT ALL ON public.waiver_document_versions TO service_role;
ALTER TABLE public.waiver_document_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_document_versions ON public.waiver_document_versions FOR SELECT TO authenticated USING (org_id=public.get_user_org_id(auth.uid()));
CREATE OR REPLACE FUNCTION public.finalize_waiver_document(p_envelope_id uuid,p_evidence_hash text,p_storage_key text,p_pdf_hash text,p_file_size bigint,p_page_count integer,p_expected_updated_at timestamptz,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.envelopes; BEGIN
SELECT * INTO e FROM public.envelopes WHERE id=p_envelope_id FOR UPDATE;
IF e.id IS NULL OR (e.signed_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.group_signatures WHERE envelope_id=e.id)) THEN RAISE EXCEPTION 'Signed evidence required'; END IF;
IF p_storage_key NOT LIKE 'waivers/'||e.org_id||'/'||e.id||'/versions/%' THEN RAISE EXCEPTION 'Invalid document path'; END IF;
INSERT INTO public.waiver_document_versions(envelope_id,org_id,evidence_hash,storage_key,pdf_hash,file_size,page_count,signed_at,previous_storage_key,reason) VALUES(e.id,e.org_id,p_evidence_hash,p_storage_key,p_pdf_hash,p_file_size,p_page_count,e.signed_at,e.pdf_storage_key,p_reason) ON CONFLICT(envelope_id,evidence_hash) DO NOTHING;
IF e.updated_at=p_expected_updated_at THEN UPDATE public.envelopes SET pdf_storage_key=p_storage_key,pdf_hash=p_pdf_hash WHERE id=e.id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.finalize_waiver_document(uuid,text,text,text,bigint,integer,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_waiver_document(uuid,text,text,text,bigint,integer,timestamptz,text) TO service_role;
CREATE UNIQUE INDEX credit_legacy_allocation_reference_unique ON public.credit_transactions(reference_id) WHERE type='legacy_signup_allocation';