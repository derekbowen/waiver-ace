-- Only this application's server may directly change shared signing counters.
-- Existing SECURITY DEFINER signing routines can still call the helper as their owner.
REVOKE EXECUTE ON FUNCTION public.bump_rate_limit(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_rate_limit(text, text) TO service_role;
