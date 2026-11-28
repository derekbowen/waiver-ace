CREATE OR REPLACE FUNCTION public.authorize_document_maintenance() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT true $$;
REVOKE ALL ON FUNCTION public.authorize_document_maintenance() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_document_maintenance() TO service_role;