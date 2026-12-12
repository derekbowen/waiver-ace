-- Restore the currently observed access; this reintroduces the selected vulnerability.
GRANT EXECUTE ON FUNCTION public.bump_rate_limit(text, text) TO PUBLIC, anon, authenticated, service_role;
