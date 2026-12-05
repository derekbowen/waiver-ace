-- Rollback for booking-connections-migration.sql.
-- Deletes no waiver, template, organization, wallet or connection row.
-- The booking history is KEPT (renamed, not dropped): it is the only record of which
-- reservations already received a waiver, so dropping it would allow duplicates later.
--
-- BOOKING PROCESSING STAYS PAUSED AFTER THIS SCRIPT, BY DESIGN.
-- The deployed booking handler creates a waiver only through the routines removed below. Without
-- them it refuses every booking notice with an error and creates nothing, and booking systems keep
-- retrying. Leave it that way. Do NOT restore the earlier handler: it has no duplicate guard.
-- Resume only by re-running booking-connections-migration.sql (it restores the kept history),
-- or by deploying another handler that has been shown to be duplicate-safe.

DROP FUNCTION IF EXISTS public.finish_integration_booking(uuid, integer, text, text);
DROP FUNCTION IF EXISTS public.create_integration_waiver(uuid, integer, uuid, text, text, text, text, text, integer, jsonb);
DROP FUNCTION IF EXISTS public.claim_integration_booking(uuid, uuid, text, text);

DROP POLICY IF EXISTS "Admins can view own org integration bookings" ON public.integration_bookings;
REVOKE ALL ON public.integration_bookings FROM authenticated;
ALTER TABLE public.integration_bookings RENAME TO integration_bookings_archive;
COMMENT ON TABLE public.integration_bookings_archive IS
  'Preserved booking history from the removed duplicate guard. Re-running the migration restores it.';

DROP TABLE IF EXISTS public.integration_status;   -- derived readouts only; rebuilt from new deliveries
DROP TABLE IF EXISTS public.integration_secrets;  -- provider keys; customers press Connect again
DROP INDEX IF EXISTS public.marketplace_integrations_webhook_secret_idx;
DROP INDEX IF EXISTS public.marketplace_integrations_org_platform_key;
