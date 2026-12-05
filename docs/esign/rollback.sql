-- Rollback for docs/esign/migration.sql.
-- Step 1 (always safe, instant): switch the feature off for everyone. Nothing is deleted; open requests can still be
-- signed, declined or expire, so every held credit is still either kept or returned exactly once.
UPDATE public.esign_settings SET enabled = false, updated_at = now();

-- Step 2 (only if the tables themselves must go): refuse while any request still holds credits, because dropping
-- the tables would strand those credits. Void or let those requests finish first, then run this block.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.esign_requests WHERE credits_held > 0) THEN
    RAISE EXCEPTION 'rollback refused: % request(s) still hold credits - void them first',
      (SELECT count(*) FROM public.esign_requests WHERE credits_held > 0);
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.esign_save_draft(uuid, uuid, uuid, jsonb), public.esign_delete_draft(uuid, uuid, uuid), public.esign_send(uuid, uuid, uuid, integer),
  public.esign_void(uuid, uuid, uuid, text), public.esign_expire_due(integer), public.esign_recipient_open(uuid, text, text),
  public.esign_recipient_sign(uuid, jsonb, text, text, text), public.esign_recipient_decline(uuid, text, text, text),
  public.esign_finalize(uuid, text, text, bigint), public.esign_close(uuid, text, text, uuid);
DROP TABLE IF EXISTS public.esign_email_dispatches, public.esign_events, public.esign_fields, public.esign_recipient_tokens,
  public.esign_recipients, public.esign_requests, public.esign_settings;
DROP FUNCTION IF EXISTS public.esign_guard_locked();
-- The two ledger indexes and every esign_hold / esign_release ledger row are KEPT on purpose: they are the
-- history that stops a hold or a return from ever being repeated if the feature is applied again
-- (re-apply = run docs/esign/migration.sql again; it is written to be run more than once).
