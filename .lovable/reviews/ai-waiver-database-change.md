# AI waiver builder — database change for your approval

Nothing in this file has been applied to the live database. The builder is built and stays hidden until this is approved.

## What it does, in plain terms

- Adds one new record list, **AI waiver generations**: one row each time an account asks the AI to write a waiver.
- **First AI waiver per account is free**, enforced by the database so two simultaneous requests cannot both be free.
- **Every later AI waiver costs 20 credits**, charged once per request. A retry or double-click reuses the same request and is never charged again.
- **A failed generation gives the 20 credits back** (or gives the free one back), exactly once. A generation that never reports back is released automatically after 10 minutes, the next time that account uses the builder.
- **Limit:** 10 AI waivers per account per hour, 30 per day.
- Only the server can read or write these records. Customers and visitors have no access.

## What it does not touch

- No existing table, balance, price, waiver, template or customer record is changed.
- Signed-waiver charging (1 credit), the QR sign (5 credits), uploads, purchases, the 100 signup credits and Stripe are untouched.
- It adds two new kinds of line in the credit history: "AI Waiver" (−20) and "AI Waiver Credit Returned" (+20).
- One side effect to know: the owner-only CRM "credits consumed" figure counts every deduction, so a refunded AI attempt would still show as 20 consumed there. Balances and the customer's credit history are correct.

## Test evidence

Run on an isolated, structure-only copy of the live database (60 tables, 68 functions, 18 triggers, 96 policies; no customer rows copied). The sign-in system is a stand-in, as in the earlier booking review.

```text
--- 1. First generation is free, exactly once
PASS  new table adds no ledger rows (= 3)
PASS  first generation starts (= started)
PASS  …and is free (= true/0)
PASS  …balance untouched (= 100)
PASS  finishing it records the result (= completed)
PASS  second generation costs 20 credits (= 20)
PASS  …balance is 80 (= 80)
PASS  …one ledger charge of -20 (= 1/-20)
PASS  40 simultaneous first requests (different ids) -> free ones granted (= 1)
PASS  …free rows stored (= 1)
PASS  …1 free + 5 paid started, the rest refused for lack of credits (= 6)
PASS  …wallet is exactly 100 - 5 x 20, never negative (= 0)
--- 2. Retries and double-clicks never charge twice
PASS  30 simultaneous copies of one request (=  29 duplicate; 1 started;)
PASS  …one charge (= 1)
PASS  …balance dropped by 20 once (= 80)
PASS  a retry while it is running reports 'started' (= started)
PASS  a retry after it finished hands back the saved waiver (= completed/x)
PASS  …still one charge (= 80)
PASS  the ledger refuses a second charge row for one request (= 1)
--- 3. A failed generation never keeps credits
PASS  paid generation charged (= 60)
PASS  failure reported -> credits returned (= 20)
PASS  …balance restored (= 80)
PASS  …one refund row of +20 (= 1/20)
PASS  reporting the failure again does nothing (= already_failed)
PASS  a late success cannot revive a refunded request (= already_failed)
PASS  …balance still 80 (= 80)
PASS  20 simultaneous failure reports -> one refund (=  19 already_failed; 1 failed;/80)
PASS  a failed free attempt gives the free generation back (= true/failed/true)
PASS  not enough credits: refused (= insufficient_credits)
PASS  …nothing charged, nothing recorded (= 5/0)
--- 4. A generation that never reports back
PASS  charged while running (= 60)
PASS  the next request on the account releases it (= started/failed)
PASS  …its 20 credits came back (80) and the new one was charged (60) (= 60)
PASS  …a late success from the stalled one is ignored (= already_failed)
--- 5. Accounts are separate and customers cannot call this directly
PASS  a user cannot generate for another account (= forbidden)
PASS  another account cannot reuse a request id (= forbidden)
PASS  signed-in customers cannot call the charge routine (denied)
PASS  signed-in customers cannot call the finish routine (denied)
PASS  visitors cannot call the charge routine (denied)
PASS  signed-in customers cannot read generation records (denied)
PASS  visitors cannot read generation records (denied)
PASS  a zero or negative price is refused (denied)
--- 6. Request limit
PASS  no more than 10 generations per account per hour (= 10)
PASS  …further requests are turned away (= rate_limited)
PASS  …and are not charged (= 940)
--- 7. Books balance and existing billing is untouched
PASS  every wallet equals its starting credits plus its AI ledger rows (= 0)
PASS  no other kind of ledger row was written (= 3)
PASS  the existing QR charge still refuses an empty wallet (= false/0)
PASS  …and deducts as before when there are credits (= true/45)
--- 8. Switching off and back on
PASS  after switching off, nothing can be charged (denied)
PASS  switching off keeps every generation record (= 18/72ed85964a584e4b72ee8db82560861d)
PASS  switching off leaves balances alone (= 050fe7f12ca691aab10a5c1fb62ac06a)
PASS  switched back on: history intact (= 18/72ed85964a584e4b72ee8db82560861d)
PASS  switched back on: an account that used its free one is charged (= false/25)
PASS  switched back on: an old request id is still a duplicate (= duplicate)
PASS  running the migration again changes nothing (= 19)
RESULT: 56 passed, 0 failed
```

Also passed: 16 server checks (sign-in required, free then 20 credits, failure reported for refund, repeat returns the saved waiver, stays off without this change) and 3 pricing-display checks. One real sample waiver (indoor playground, California) was generated in 23 seconds to check quality; it used no customer account.

Reproduce: `scripts/copy-live-schema.sh /tmp/live-schema.sql && nix shell nixpkgs#postgresql_16 -c bash scripts/test-ai-waiver-migration.sh`

## Exact SQL to apply (`docs/ai-waiver/migration.sql`)

```sql
-- AI waiver builder: records each AI generation so the first one per account is free exactly once,
-- later ones cost credits exactly once, and a failed generation always gets its credits back.
-- Safe to run again: nothing here drops or rewrites existing rows.

CREATE TABLE IF NOT EXISTS public.ai_waiver_generations (
  id uuid PRIMARY KEY,                       -- request id chosen by the browser; a retry reuses it
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  is_free boolean NOT NULL,
  credits_charged integer NOT NULL,
  status text NOT NULL DEFAULT 'started',
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT ai_waiver_generations_status_check CHECK (status IN ('started','completed','failed')),
  CONSTRAINT ai_waiver_generations_charge_check CHECK ((is_free AND credits_charged = 0) OR (NOT is_free AND credits_charged > 0))
);

REVOKE ALL ON public.ai_waiver_generations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_waiver_generations TO service_role;
ALTER TABLE public.ai_waiver_generations ENABLE ROW LEVEL SECURITY;  -- no policies: server-only

-- One free generation per account. A failed free attempt gives the free slot back.
CREATE UNIQUE INDEX IF NOT EXISTS ai_waiver_free_once ON public.ai_waiver_generations (org_id) WHERE is_free AND status <> 'failed';
CREATE INDEX IF NOT EXISTS ai_waiver_generations_org_created ON public.ai_waiver_generations (org_id, created_at DESC);
-- One charge and at most one refund per request, enforced by the ledger itself.
CREATE UNIQUE INDEX IF NOT EXISTS credit_ai_waiver_charge_unique ON public.credit_transactions (reference_id) WHERE type = 'ai_waiver_generation';
CREATE UNIQUE INDEX IF NOT EXISTS credit_ai_waiver_refund_unique ON public.credit_transactions (reference_id) WHERE type = 'ai_waiver_refund';

CREATE OR REPLACE FUNCTION public.begin_ai_waiver_generation(p_request_id uuid, p_org_id uuid, p_user_id uuid, p_cost integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_wallet public.wallets%ROWTYPE;
  v_row public.ai_waiver_generations%ROWTYPE;
  v_stale record;
  v_balance integer;
BEGIN
  IF p_request_id IS NULL OR p_cost IS NULL OR p_cost < 1 THEN RAISE EXCEPTION 'invalid request'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN
    RETURN jsonb_build_object('outcome', 'forbidden');
  END IF;
  -- The wallet row is the per-account lock: every step below runs one at a time per account.
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  v_balance := v_wallet.credits;

  -- A generation that never reported back is treated as failed and its credits returned.
  FOR v_stale IN SELECT g.id, g.credits_charged FROM public.ai_waiver_generations g
                 WHERE g.org_id = p_org_id AND g.status = 'started' AND g.created_at < now() - interval '10 minutes' LOOP
    UPDATE public.ai_waiver_generations SET status = 'failed', finished_at = now() WHERE id = v_stale.id;
    IF v_stale.credits_charged > 0 THEN
      v_balance := v_balance + v_stale.credits_charged;
      UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
      INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
      VALUES (p_org_id, 'ai_waiver_refund', v_stale.credits_charged, v_balance, v_stale.id::text, 'AI waiver did not finish - credits returned');
    END IF;
  END LOOP;

  SELECT * INTO v_row FROM public.ai_waiver_generations WHERE id = p_request_id;
  IF FOUND THEN
    IF v_row.org_id <> p_org_id THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
    RETURN jsonb_build_object('outcome', 'duplicate', 'status', v_row.status, 'is_free', v_row.is_free,
      'credits_charged', v_row.credits_charged, 'result', v_row.result, 'new_balance', v_balance);
  END IF;

  IF (SELECT count(*) FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.created_at > now() - interval '1 hour') >= 10
     OR (SELECT count(*) FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.created_at > now() - interval '1 day') >= 30 THEN
    RETURN jsonb_build_object('outcome', 'rate_limited', 'new_balance', v_balance);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.ai_waiver_generations g WHERE g.org_id = p_org_id AND g.is_free AND g.status <> 'failed') THEN
    INSERT INTO public.ai_waiver_generations (id, org_id, user_id, is_free, credits_charged) VALUES (p_request_id, p_org_id, p_user_id, true, 0);
    RETURN jsonb_build_object('outcome', 'started', 'is_free', true, 'credits_charged', 0, 'new_balance', v_balance);
  END IF;

  IF v_balance < p_cost THEN
    RETURN jsonb_build_object('outcome', 'insufficient_credits', 'new_balance', v_balance);
  END IF;
  v_balance := v_balance - p_cost;
  UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
  VALUES (p_org_id, 'ai_waiver_generation', -p_cost, v_balance, p_request_id::text, 'AI-generated waiver template');
  INSERT INTO public.ai_waiver_generations (id, org_id, user_id, is_free, credits_charged) VALUES (p_request_id, p_org_id, p_user_id, false, p_cost);
  RETURN jsonb_build_object('outcome', 'started', 'is_free', false, 'credits_charged', p_cost, 'new_balance', v_balance);
END; $$;

CREATE OR REPLACE FUNCTION public.finish_ai_waiver_generation(p_request_id uuid, p_success boolean, p_result jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid;
  v_wallet public.wallets%ROWTYPE;
  v_row public.ai_waiver_generations%ROWTYPE;
  v_balance integer;
BEGIN
  SELECT org_id INTO v_org FROM public.ai_waiver_generations WHERE id = p_request_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = v_org FOR UPDATE;   -- same lock order as begin
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_row FROM public.ai_waiver_generations WHERE id = p_request_id FOR UPDATE;
  IF v_row.status <> 'started' THEN RETURN jsonb_build_object('outcome', 'already_' || v_row.status); END IF;

  IF p_success THEN
    UPDATE public.ai_waiver_generations SET status = 'completed', result = p_result, finished_at = now() WHERE id = p_request_id;
    RETURN jsonb_build_object('outcome', 'completed', 'new_balance', v_wallet.credits);
  END IF;

  UPDATE public.ai_waiver_generations SET status = 'failed', finished_at = now() WHERE id = p_request_id;
  v_balance := v_wallet.credits;
  IF v_row.credits_charged > 0 THEN
    v_balance := v_balance + v_row.credits_charged;
    UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
    INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
    VALUES (v_org, 'ai_waiver_refund', v_row.credits_charged, v_balance, p_request_id::text, 'AI waiver could not be generated - credits returned');
  END IF;
  RETURN jsonb_build_object('outcome', 'failed', 'refunded', v_row.credits_charged, 'new_balance', v_balance);
END; $$;

REVOKE ALL ON FUNCTION public.begin_ai_waiver_generation(uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_ai_waiver_generation(uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_ai_waiver_generation(uuid, uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_ai_waiver_generation(uuid, boolean, jsonb) TO service_role;
```

## Undo (`docs/ai-waiver/rollback.sql`)

Switches the builder off; it hides itself and charges nothing. The generation history and credit-history lines are kept so that switching it back on cannot hand out a second free waiver or a second charge. Re-applying is the same script above (tested: section 8).

```sql
-- Switches the AI waiver builder off. The builder checks for these routines and hides itself without them.
-- The generation history and ledger rows are kept on purpose: they are what stops a second free
-- generation or a second charge if the builder is switched back on. Re-apply with migration.sql.
DROP FUNCTION IF EXISTS public.begin_ai_waiver_generation(uuid, uuid, uuid, integer);
DROP FUNCTION IF EXISTS public.finish_ai_waiver_generation(uuid, boolean, jsonb);
```
