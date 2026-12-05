# Database addition for booking connections — corrected scripts and test results

**Nothing has been applied to the live database.** No live change is made by anything described here.

## What changed since the last version

**1. The overtaken-worker case is now enforced by the database.**
Every claim or takeover hands out a new ownership number. Two new server-only routines do all the writing:

- *Create-and-link*: inserts the waiver and links it to the booking in one transaction, under the booking's lock, and only if the caller holds the current ownership number. If the booking already has a live waiver it returns that one. The handler no longer inserts waivers directly at all.
- *Record result*: accepted only from the current owner. An overtaken worker's result is discarded.

**2. Tests now run against a copy of the actual live structure**: all 57 tables, 65 functions, 18 triggers and 94 access policies, plus the live table and function permissions and the live rule that new tables are open to everyone unless explicitly closed. No customer rows are copied. That last rule exposed a real gap in my first script: it would have left the new tables writable by default on the live database. The script now closes them explicitly, and the test fails if those lines are removed.

**3. Rollback wording corrected.** Rolling back leaves booking processing paused: the deployed handler can only create a waiver through these routines, so without them it refuses every booking and creates nothing (tested). The earlier unguarded handler must not be restored.

**4. Re-apply is one executable script.** The migration file itself is re-runnable and restores the kept history. Tested: apply → rollback → apply again → apply again.

## Results: 72 of 72 database checks, 25 of 25 handler checks

**Worker A is overtaken, then resumes (your case)**
- A claims and stalls past two minutes; B takes over with a newer ownership number.
- A resumes and tries to create: refused, nothing inserted. B creates the waiver. A tries again: still refused.
- A tries to record a failure over B's in-progress work: discarded. B records the send. A tries to overwrite B's finished result: discarded. The result stays B's.
- A and B both calling create at the same instant, 30 times each: 1 waiver; all 30 of A's calls refused.
- A created the waiver and then stalled: B is told to re-send that same waiver; A's late "sent" is discarded.
- 40 simultaneous create calls by the legitimate owner: 1 waiver inserted.

**Simultaneous notices**: 60 at once → 1 waiver, 1 booking record. Other organizations and other providers are separate.

**Crash recovery**: after claiming → later repeat takes over, one waiver. After creating → repeat re-sends the same waiver. Because create and link are one transaction, a waiver can never exist without its booking link (checked).

**Existing rules untouched**: the live trigger still zeroes the creation charge; wallet balances are identical before and after; a waiver for another organization's template is refused.

**Permissions**: customers and visitors cannot call any of the three routines, cannot add, edit or delete booking or status records, and cannot read provider keys. Administrators read only their own organization's records; staff read none. Administrators can still save their own connection and cannot touch another organization's.

**Rollback and re-apply**: waivers, connections and wallets unchanged; history preserved and unreadable by customers; after rollback the handler's claim and create both fail, so nothing is created; after re-apply the history is back, an already-sent reservation is still a duplicate, and permissions are closed again. Running the script twice changes nothing.

## Limits of this evidence
- The copy reproduces the application's own tables, functions, triggers, policies and permissions. The platform's built-in sign-in and extension pieces are minimal stand-ins.
- Email checks use a stand-in sender. Real inbox delivery remains UNVERIFIED.
- No real booking system has sent a real booking.

## Exact migration (also the re-apply script)

```sql
-- Booking connections: durable duplicate protection, truthful status, server-only provider secrets.
-- Additive only. No existing column, row, policy, price or balance is changed.
-- Re-runnable: this same file is the re-apply script after a rollback, and keeps archived history.
-- Verified live 2026-12-05: marketplace_integrations has 2 rows (2 organizations, both sharetribe)
-- and NO unique index on (org_id, platform), so the unique index below cannot fail.

-- 0. After a rollback the booking history was kept under another name. Bring it back first.
DO $$ BEGIN
  IF to_regclass('public.integration_bookings') IS NULL
     AND to_regclass('public.integration_bookings_archive') IS NOT NULL THEN
    ALTER TABLE public.integration_bookings_archive RENAME TO integration_bookings;
    COMMENT ON TABLE public.integration_bookings IS NULL;
  END IF;
END $$;

-- 1. One connection per organization per platform.
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_integrations_org_platform_key
  ON public.marketplace_integrations (org_id, platform);
CREATE INDEX IF NOT EXISTS marketplace_integrations_webhook_secret_idx
  ON public.marketplace_integrations (webhook_secret);

-- 2. One row per organization + platform + reservation. The unique key is the duplicate guard.
--    "attempts" is the ownership number: only the worker holding the current number may write.
CREATE TABLE IF NOT EXISTS public.integration_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  integration_id uuid REFERENCES public.marketplace_integrations(id) ON DELETE SET NULL,
  platform text NOT NULL,
  reservation_id text NOT NULL,
  envelope_id uuid REFERENCES public.envelopes(id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'claimed'
    CHECK (state IN ('claimed', 'sent', 'send_failed', 'failed')),
  attempts integer NOT NULL DEFAULT 1,
  last_error text,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT integration_bookings_reservation_key UNIQUE (org_id, platform, reservation_id)
);
CREATE INDEX IF NOT EXISTS integration_bookings_integration_idx ON public.integration_bookings (integration_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS integration_bookings_envelope_idx ON public.integration_bookings (envelope_id);
-- The live database grants full access on new tables by default; remove it explicitly.
REVOKE ALL ON public.integration_bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.integration_bookings TO authenticated;
GRANT ALL ON public.integration_bookings TO service_role;
ALTER TABLE public.integration_bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view own org integration bookings" ON public.integration_bookings;
CREATE POLICY "Admins can view own org integration bookings" ON public.integration_bookings
  FOR SELECT TO authenticated
  USING (org_id = public.get_user_org_id(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));

-- 3. What the server has actually observed for each connection. Server-written only,
--    so an operator cannot mark their own connection "verified".
CREATE TABLE IF NOT EXISTS public.integration_status (
  integration_id uuid PRIMARY KEY REFERENCES public.marketplace_integrations(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  setup_checked_at timestamptz,      -- built-in sample passed the setup check (no email, no booking change)
  auth_verified_at timestamptz,      -- a real delivery arrived with valid credentials
  last_event_at timestamptz,         -- any authenticated delivery, including ignored ones
  last_booking_at timestamptz,       -- a confirmed booking was received
  last_success_at timestamptz,       -- a waiver request email was accepted for sending
  last_error text,
  last_error_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integration_status_org_idx ON public.integration_status (org_id);
-- The live database grants full access on new tables by default; remove it explicitly.
REVOKE ALL ON public.integration_status FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.integration_status TO authenticated;
GRANT ALL ON public.integration_status TO service_role;
ALTER TABLE public.integration_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view own org integration status" ON public.integration_status;
CREATE POLICY "Admins can view own org integration status" ON public.integration_status
  FOR SELECT TO authenticated
  USING (org_id = public.get_user_org_id(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));

-- 4. Provider credentials and signing secrets. No policy and no grant to signed-in users:
--    only server code can read or write them. They never reach the browser.
CREATE TABLE IF NOT EXISTS public.integration_secrets (
  integration_id uuid PRIMARY KEY REFERENCES public.marketplace_integrations(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  credentials jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integration_secrets_org_idx ON public.integration_secrets (org_id);
REVOKE ALL ON public.integration_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.integration_secrets TO service_role;
ALTER TABLE public.integration_secrets ENABLE ROW LEVEL SECURITY;

-- 5. Atomic claim. Exactly one concurrent caller gets 'create'. Every claim or takeover returns a
--    new ownership number; a worker that was overtaken holds an old number and can write nothing.
DROP FUNCTION IF EXISTS public.claim_integration_booking(uuid, uuid, text, text);
CREATE FUNCTION public.claim_integration_booking(
  p_integration_id uuid, p_org_id uuid, p_platform text, p_reservation_id text
) RETURNS TABLE (booking_id uuid, action text, envelope_id uuid, attempt integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v public.integration_bookings%ROWTYPE;
  v_live boolean;
BEGIN
  INSERT INTO public.integration_bookings (org_id, integration_id, platform, reservation_id)
  VALUES (p_org_id, p_integration_id, p_platform, p_reservation_id)
  ON CONFLICT ON CONSTRAINT integration_bookings_reservation_key DO NOTHING
  RETURNING * INTO v;
  IF FOUND THEN
    RETURN QUERY SELECT v.id, 'create'::text, NULL::uuid, v.attempts; RETURN;
  END IF;

  SELECT * INTO v FROM public.integration_bookings b
   WHERE b.org_id = p_org_id AND b.platform = p_platform AND b.reservation_id = p_reservation_id
   FOR UPDATE;

  IF v.state = 'sent' THEN
    RETURN QUERY SELECT v.id, 'duplicate'::text, v.envelope_id, v.attempts; RETURN;
  END IF;
  -- Another worker holds a fresh claim: do nothing, the provider retries later.
  IF v.state = 'claimed' AND v.claimed_at > now() - interval '2 minutes' THEN
    RETURN QUERY SELECT v.id, 'in_progress'::text, v.envelope_id, v.attempts; RETURN;
  END IF;

  -- Take over. The previous holder's ownership number is now out of date.
  SELECT EXISTS (SELECT 1 FROM public.envelopes e WHERE e.id = v.envelope_id
                   AND e.status::text NOT IN ('canceled', 'expired')) INTO v_live;
  UPDATE public.integration_bookings b
     SET state = 'claimed', claimed_at = now(), attempts = b.attempts + 1,
         integration_id = p_integration_id, updated_at = now()
   WHERE b.id = v.id;
  RETURN QUERY SELECT v.id, CASE WHEN v_live THEN 'resend' ELSE 'create' END,
                      CASE WHEN v_live THEN v.envelope_id END, v.attempts + 1;
END $$;
REVOKE ALL ON FUNCTION public.claim_integration_booking(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_integration_booking(uuid, uuid, text, text) TO service_role;

-- 6. Create the waiver and link it to the booking in ONE transaction, under the booking's row lock,
--    and only for the worker that holds the current ownership number. This is the only way the
--    booking handler creates a waiver, so a booking can never have two live waivers and an
--    overtaken worker cannot insert one.
CREATE OR REPLACE FUNCTION public.create_integration_waiver(
  p_booking_id uuid, p_attempt integer, p_template_version_id uuid,
  p_signer_email text, p_signer_name text, p_listing_id text, p_host_id text, p_customer_id text,
  p_credits_charged integer, p_payload jsonb
) RETURNS TABLE (outcome text, envelope_id uuid, signing_token uuid, status text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  b public.integration_bookings%ROWTYPE;
  e public.envelopes%ROWTYPE;
BEGIN
  SELECT * INTO b FROM public.integration_bookings x WHERE x.id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.state <> 'claimed' OR b.attempts <> p_attempt THEN
    RETURN QUERY SELECT 'stale'::text, NULL::uuid, NULL::uuid, NULL::text; RETURN;
  END IF;

  IF b.envelope_id IS NOT NULL THEN
    SELECT * INTO e FROM public.envelopes x
     WHERE x.id = b.envelope_id AND x.status::text NOT IN ('canceled', 'expired');
    IF FOUND THEN
      RETURN QUERY SELECT 'existing'::text, e.id, e.signing_token, e.status::text; RETURN;
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.template_versions tv JOIN public.templates t ON t.id = tv.template_id
                  WHERE tv.id = p_template_version_id AND t.org_id = b.org_id) THEN
    RAISE EXCEPTION 'Waiver template does not belong to this organization';
  END IF;

  INSERT INTO public.envelopes (org_id, template_version_id, signer_email, signer_name, booking_id,
                                listing_id, host_id, customer_id, status, credits_charged, payload)
  VALUES (b.org_id, p_template_version_id, p_signer_email, p_signer_name, b.reservation_id,
          p_listing_id, p_host_id, p_customer_id, 'sent', p_credits_charged,
          coalesce(p_payload, '{}'::jsonb)
            || jsonb_build_object('integration_booking_id', b.id, 'integration_platform', b.platform))
  RETURNING * INTO e;

  UPDATE public.integration_bookings x SET envelope_id = e.id, updated_at = now() WHERE x.id = b.id;
  RETURN QUERY SELECT 'created'::text, e.id, e.signing_token, e.status::text;
END $$;
REVOKE ALL ON FUNCTION public.create_integration_waiver(uuid, integer, uuid, text, text, text, text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_integration_waiver(uuid, integer, uuid, text, text, text, text, text, integer, jsonb) TO service_role;

-- 7. Record the result, only for the worker that holds the current ownership number.
--    An overtaken worker's result is discarded (returns false) and cannot overwrite the new one.
CREATE OR REPLACE FUNCTION public.finish_integration_booking(
  p_booking_id uuid, p_attempt integer, p_state text, p_error text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_state NOT IN ('sent', 'send_failed', 'failed') THEN
    RAISE EXCEPTION 'Unknown booking state %', p_state;
  END IF;
  UPDATE public.integration_bookings b
     SET state = p_state, last_error = left(p_error, 500), updated_at = now(),
         sent_at = CASE WHEN p_state = 'sent' THEN now() ELSE b.sent_at END
   WHERE b.id = p_booking_id AND b.attempts = p_attempt AND b.state = 'claimed';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.finish_integration_booking(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_integration_booking(uuid, integer, text, text) TO service_role;
```

## Exact rollback

```sql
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
```

## Full database test output

```text
Loaded live structure: 57 tables, 18 triggers, 94 policies
--- 1. Simultaneous notices for one organization + provider + reservation
PASS  60 simultaneous notices -> waivers created (= 1)
PASS  60 simultaneous notices -> booking records (= 1)
PASS  a later repeat is recognised as a duplicate (= duplicate)
PASS  same reservation number in another organization is separate (= create)
PASS  same reservation number on another provider is separate (= create)
PASS  40 simultaneous create calls by the current owner -> waivers inserted (= 1)
PASS  …one 'created', the rest handed the same waiver (=  1 created; 39 existing;)
PASS  live trigger still zeroes the creation charge (billing rule unchanged) (= 0/1)
--- 2. Crash recovery
PASS  crash right after claiming: an immediate repeat waits (= in_progress)
PASS  crash right after claiming: a later repeat takes over (= create/2)
PASS  …and creates exactly one waiver, one booking record (= 1/1)
PASS  crash after creating the waiver: repeat only re-sends (= resend)
PASS  …a create call by the new owner returns the existing waiver (= existing)
PASS  …so the reservation still has exactly one waiver (= 1)
PASS  failed email: repeat re-sends the same waiver (= resend)
PASS  after a successful send: repeat does nothing (= duplicate)
PASS  no waiver can exist without its booking link (= 0)
--- 3. Worker A is overtaken after the two-minute timeout, then resumes
PASS  B takes over with a newer ownership number (= create/1->2)
PASS  A resumes and tries to create: refused (= stale)
PASS  …nothing was inserted by A (= 0)
PASS  B creates the waiver (= created)
PASS  A tries again after B created: still refused (= stale)
PASS  A tries to record a failure over B's work: discarded (= f)
PASS  …B's claim is untouched (= claimed)
PASS  B records the send (= t)
PASS  A tries to overwrite B's finished result: discarded (= f)
PASS  …result is still B's (= sent/-)
PASS  one waiver for the reservation (= 1)
PASS  A and B creating at the same instant -> waivers inserted (= 1)
PASS  …every A call refused, B created once (=  30 A:stale; 1 B:created; 29 B:existing;)
PASS  A created then stalled: B is told to re-send that waiver (= resend)
PASS  A resumes and records 'sent' with its old number: discarded (= f)
PASS  B records its own result (= t)
PASS  one waiver for the reservation (= 1)
PASS  a waiver for another organization's template is refused (= 1)
PASS  wallet balances untouched by all of the above (= a0000000-0000-0000-0000-000000000001:100,b0000000-0000-0000-0000-000000000002:100)
--- 4. Who can do what (live roles, grants and policies)
PASS  signed-in customer cannot claim a booking (denied)
PASS  signed-in customer cannot create a waiver through the routine (denied)
PASS  signed-in customer cannot record a booking result (denied)
PASS  visitor cannot claim a booking (denied)
PASS  visitor cannot create a waiver through the routine (denied)
PASS  visitor cannot record a booking result (denied)
PASS  customer cannot add a booking record (denied)
PASS  customer cannot edit a booking record (denied)
PASS  customer cannot delete booking records (denied)
PASS  customer cannot write status (denied)
PASS  customer cannot add status (denied)
PASS  customer cannot read provider secrets (denied)
PASS  visitor cannot read booking records (denied)
PASS  visitor cannot read status (denied)
PASS  admin sees only their organization's status (= x)
PASS  admin sees no other organization's booking records (= 0)
PASS  admin sees their own booking records (= true)
PASS  non-admin staff see no booking records (= 0)
PASS  non-admin staff see no status (= 0)
PASS  admin can still save their own connection (existing live policy) (= ok)
PASS  admin cannot touch another organization's connection (= 0)
PASS  second connection for the same organization + platform is refused (denied)
--- 5. Rollback, then re-apply with the same script
PASS  waivers unchanged by rollback (= 12:cb4994e3a5707bdc825381bf1e689005)
PASS  booking history preserved by rollback (= 10:4ffd86f4b9bec2aed35f58ada6c4881d)
PASS  connections unchanged by rollback (= 2)
PASS  wallets unchanged by rollback (= a0000000-0000-0000-0000-000000000001:100,b0000000-0000-0000-0000-000000000002:100)
PASS  customer cannot read the preserved history (denied)
PASS  after rollback the handler's claim fails, so it creates nothing (processing stays paused) (denied)
PASS  after rollback the handler cannot create a waiver through the routine (denied)
PASS  re-apply: history restored intact (= 10:4ffd86f4b9bec2aed35f58ada6c4881d)
PASS  re-apply: the kept copy is gone (renamed back, not duplicated) (= t)
PASS  re-apply: an already-sent reservation is still a duplicate (= duplicate)
PASS  re-apply: waivers still unchanged (= 12:cb4994e3a5707bdc825381bf1e689005)
PASS  re-apply: customers still cannot write booking records (= 1)
PASS  re-apply: admin reads own records again (= true)
PASS  running the migration a second time changes nothing (= 10:4ffd86f4b9bec2aed35f58ada6c4881d)
RESULT: 72 passed, 0 failed
```
