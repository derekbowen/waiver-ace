-- Billing accounts must use initialize_billing_account through setup-org.
-- Its profile lock and existing-account check prevent duplicate signup grants.
REVOKE INSERT ON public.organizations FROM authenticated, anon;
GRANT INSERT ON public.organizations TO service_role;
