-- E-Signatures: signature requests on uploaded PDFs for up to three named recipients.
-- 5 credits are HELD when a request is sent (taken out of the spendable balance, so every existing
-- spending path sees the lower balance), KEPT when every recipient has signed, and RETURNED exactly once
-- if the request is declined, voided or expires. Nothing here changes existing tables' rows, prices or balances.
-- Safe to run again.

CREATE TABLE IF NOT EXISTS public.esign_settings (
  org_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,          -- per-organization switch; off for everyone until set
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.esign_requests (
  id uuid PRIMARY KEY,                             -- chosen by the browser; a retry reuses it
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  signing_order text NOT NULL DEFAULT 'parallel',
  message text,
  expires_in_days integer NOT NULL DEFAULT 14,
  source_storage_key text,
  source_sha256 text,
  source_size bigint,
  page_count integer,
  pages jsonb,                                     -- [{width,height,rotation}] per page, in PDF points
  credits_held integer NOT NULL DEFAULT 0,
  credits_charged integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  expires_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  close_reason text,
  final_storage_key text,
  final_sha256 text,
  final_size bigint,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT esign_requests_status_check CHECK (status IN ('draft','sent','partially_signed','completed','declined','expired','voided')),
  CONSTRAINT esign_requests_order_check CHECK (signing_order IN ('parallel','sequential')),
  CONSTRAINT esign_requests_title_check CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT esign_requests_message_check CHECK (message IS NULL OR char_length(message) <= 2000),
  CONSTRAINT esign_requests_expiry_check CHECK (expires_in_days BETWEEN 1 AND 90),
  CONSTRAINT esign_requests_credits_check CHECK (credits_held >= 0 AND credits_charged >= 0 AND NOT (credits_held > 0 AND credits_charged > 0)),
  CONSTRAINT esign_requests_pages_check CHECK (page_count IS NULL OR page_count BETWEEN 1 AND 200)
);
CREATE INDEX IF NOT EXISTS esign_requests_org_status ON public.esign_requests (org_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS esign_requests_open_expiry ON public.esign_requests (expires_at) WHERE status IN ('sent','partially_signed');

CREATE TABLE IF NOT EXISTS public.esign_recipients (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.esign_requests(id) ON DELETE CASCADE,
  org_id uuid NOT NULL,                            -- copied from the request; removed together with it
  name text NOT NULL,
  email text NOT NULL,
  sign_order integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  consent_text text,
  viewed_at timestamptz,
  signed_at timestamptz,
  declined_at timestamptz,
  decline_reason text,
  ip_address text,
  user_agent text,
  CONSTRAINT esign_recipients_status_check CHECK (status IN ('pending','sent','viewed','signed','declined')),
  CONSTRAINT esign_recipients_order_check CHECK (sign_order BETWEEN 1 AND 3),
  CONSTRAINT esign_recipients_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT esign_recipients_email_check CHECK (email = lower(btrim(email)) AND char_length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  CONSTRAINT esign_recipients_order_unique UNIQUE (request_id, sign_order),
  CONSTRAINT esign_recipients_email_unique UNIQUE (request_id, email)
);

-- Signing links live apart from the rows staff can read, so no signed-in user can ever read a recipient's link.
CREATE TABLE IF NOT EXISTS public.esign_recipient_tokens (
  recipient_id uuid PRIMARY KEY REFERENCES public.esign_recipients(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.esign_requests(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.esign_fields (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.esign_requests(id) ON DELETE CASCADE,
  org_id uuid NOT NULL,                            -- copied from the request; removed together with it
  recipient_id uuid NOT NULL REFERENCES public.esign_recipients(id) ON DELETE CASCADE,
  page integer NOT NULL,
  type text NOT NULL,
  -- Position as fractions of the page as displayed (rotation applied), measured from its top-left corner:
  -- independent of screen size, zoom and resolution.
  x double precision NOT NULL,
  y double precision NOT NULL,
  w double precision NOT NULL,
  h double precision NOT NULL,
  required boolean NOT NULL DEFAULT true,
  label text,
  value jsonb,
  CONSTRAINT esign_fields_type_check CHECK (type IN ('signature','initials','date_signed','full_name','text','checkbox')),
  CONSTRAINT esign_fields_box_check CHECK (page >= 1 AND x >= 0 AND y >= 0 AND w > 0 AND h > 0 AND x + w <= 1.0001 AND y + h <= 1.0001),
  CONSTRAINT esign_fields_label_check CHECK (label IS NULL OR char_length(label) <= 80)
);
CREATE INDEX IF NOT EXISTS esign_fields_request ON public.esign_fields (request_id);
CREATE INDEX IF NOT EXISTS esign_fields_recipient ON public.esign_fields (recipient_id);

CREATE TABLE IF NOT EXISTS public.esign_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.esign_requests(id) ON DELETE CASCADE,
  org_id uuid NOT NULL,                            -- copied from the request; removed together with it
  recipient_id uuid,
  event_type text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS esign_events_request ON public.esign_events (request_id, created_at);

-- One email per (request, recipient, kind, occurrence): a retried send can never deliver twice.
CREATE TABLE IF NOT EXISTS public.esign_email_dispatches (
  message_id text PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES public.esign_requests(id) ON DELETE CASCADE,
  recipient_id uuid,
  kind text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS esign_email_dispatches_request ON public.esign_email_dispatches (request_id);

-- Access: staff may only READ their own organization's requests; every write goes through the routines below.
REVOKE ALL ON public.esign_settings, public.esign_requests, public.esign_recipients, public.esign_recipient_tokens,
  public.esign_fields, public.esign_events, public.esign_email_dispatches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.esign_settings, public.esign_requests, public.esign_recipients, public.esign_fields, public.esign_events TO authenticated;
GRANT ALL ON public.esign_settings, public.esign_requests, public.esign_recipients, public.esign_recipient_tokens,
  public.esign_fields, public.esign_events, public.esign_email_dispatches TO service_role;
ALTER TABLE public.esign_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.esign_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.esign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.esign_recipient_tokens ENABLE ROW LEVEL SECURITY;   -- no policies: server-only
ALTER TABLE public.esign_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.esign_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.esign_email_dispatches ENABLE ROW LEVEL SECURITY;   -- no policies: server-only

DROP POLICY IF EXISTS "Members read own e-signature switch" ON public.esign_settings;
CREATE POLICY "Members read own e-signature switch" ON public.esign_settings FOR SELECT TO authenticated USING (org_id = public.get_user_org_id(auth.uid()));
DROP POLICY IF EXISTS "Members read own signature requests" ON public.esign_requests;
CREATE POLICY "Members read own signature requests" ON public.esign_requests FOR SELECT TO authenticated USING (org_id = public.get_user_org_id(auth.uid()));
DROP POLICY IF EXISTS "Members read own request recipients" ON public.esign_recipients;
CREATE POLICY "Members read own request recipients" ON public.esign_recipients FOR SELECT TO authenticated USING (org_id = public.get_user_org_id(auth.uid()));
DROP POLICY IF EXISTS "Members read own request fields" ON public.esign_fields;
CREATE POLICY "Members read own request fields" ON public.esign_fields FOR SELECT TO authenticated USING (org_id = public.get_user_org_id(auth.uid()));
DROP POLICY IF EXISTS "Members read own request activity" ON public.esign_events;
CREATE POLICY "Members read own request activity" ON public.esign_events FOR SELECT TO authenticated USING (org_id = public.get_user_org_id(auth.uid()));

-- One hold and at most one return per request, enforced by the ledger itself.
CREATE UNIQUE INDEX IF NOT EXISTS credit_esign_hold_unique ON public.credit_transactions (reference_id) WHERE type = 'esign_hold';
CREATE UNIQUE INDEX IF NOT EXISTS credit_esign_release_unique ON public.credit_transactions (reference_id) WHERE type = 'esign_release';

-- Once a request leaves draft, its document, recipients and field layout cannot change; activity records never change.
CREATE OR REPLACE FUNCTION public.esign_guard_locked() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME = 'esign_events' THEN RAISE EXCEPTION 'e-signature activity records cannot be changed'; END IF;
  IF TG_TABLE_NAME = 'esign_requests' THEN
    IF OLD.status <> 'draft' AND (NEW.source_storage_key IS DISTINCT FROM OLD.source_storage_key OR NEW.source_sha256 IS DISTINCT FROM OLD.source_sha256
        OR NEW.pages IS DISTINCT FROM OLD.pages OR NEW.page_count IS DISTINCT FROM OLD.page_count OR NEW.org_id <> OLD.org_id
        OR NEW.signing_order <> OLD.signing_order) THEN
      RAISE EXCEPTION 'a sent signature request cannot be changed';
    END IF;
    IF OLD.final_storage_key IS NOT NULL AND (NEW.final_storage_key IS DISTINCT FROM OLD.final_storage_key OR NEW.final_sha256 IS DISTINCT FROM OLD.final_sha256) THEN
      RAISE EXCEPTION 'a completed document cannot be replaced';
    END IF;
    IF OLD.status IN ('completed','declined','expired','voided') AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'a finished signature request cannot be reopened';
    END IF;
    RETURN NEW;
  END IF;
  SELECT status INTO v_status FROM public.esign_requests WHERE id = COALESCE(NEW.request_id, OLD.request_id);
  IF v_status IS NULL OR v_status = 'draft' THEN RETURN COALESCE(NEW, OLD); END IF;   -- NULL: the whole request is being removed
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'a sent signature request cannot be changed'; END IF;
  IF TG_TABLE_NAME = 'esign_recipients' THEN
    IF NEW.name <> OLD.name OR NEW.email <> OLD.email OR NEW.sign_order <> OLD.sign_order OR NEW.request_id <> OLD.request_id
       OR (OLD.status = 'signed' AND (NEW.status <> 'signed' OR NEW.signed_at IS DISTINCT FROM OLD.signed_at OR NEW.consent_text IS DISTINCT FROM OLD.consent_text)) THEN
      RAISE EXCEPTION 'a sent signature request cannot be changed';
    END IF;
  ELSIF NEW.recipient_id <> OLD.recipient_id OR NEW.request_id <> OLD.request_id OR NEW.page <> OLD.page OR NEW.type <> OLD.type
       OR NEW.x <> OLD.x OR NEW.y <> OLD.y OR NEW.w <> OLD.w OR NEW.h <> OLD.h OR NEW.required <> OLD.required
       OR (v_status NOT IN ('sent','partially_signed') AND NEW.value IS DISTINCT FROM OLD.value) THEN
    RAISE EXCEPTION 'a sent signature request cannot be changed';
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS esign_requests_guard ON public.esign_requests;
CREATE TRIGGER esign_requests_guard BEFORE UPDATE ON public.esign_requests FOR EACH ROW EXECUTE FUNCTION public.esign_guard_locked();
DROP TRIGGER IF EXISTS esign_recipients_guard ON public.esign_recipients;
CREATE TRIGGER esign_recipients_guard BEFORE INSERT OR UPDATE OR DELETE ON public.esign_recipients FOR EACH ROW EXECUTE FUNCTION public.esign_guard_locked();
DROP TRIGGER IF EXISTS esign_fields_guard ON public.esign_fields;
CREATE TRIGGER esign_fields_guard BEFORE INSERT OR UPDATE OR DELETE ON public.esign_fields FOR EACH ROW EXECUTE FUNCTION public.esign_guard_locked();
DROP TRIGGER IF EXISTS esign_events_guard ON public.esign_events;
CREATE TRIGGER esign_events_guard BEFORE UPDATE ON public.esign_events FOR EACH ROW EXECUTE FUNCTION public.esign_guard_locked();

-- Saves a draft (free). When recipients are included, they and the fields replace what was stored.
CREATE OR REPLACE FUNCTION public.esign_save_draft(p_user_id uuid, p_org_id uuid, p_request_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_req public.esign_requests%ROWTYPE;
  v_src jsonb := p_data->'source';
  v_recipients jsonb := COALESCE(p_data->'recipients', '[]'::jsonb);
  v_fields jsonb := COALESCE(p_data->'fields', '[]'::jsonb);
  v_pages integer;
BEGIN
  IF p_request_id IS NULL OR p_data IS NULL THEN RETURN jsonb_build_object('outcome', 'invalid', 'reason', 'missing'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.esign_settings WHERE org_id = p_org_id AND enabled) THEN RETURN jsonb_build_object('outcome', 'disabled'); END IF;
  PERFORM 1 FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;      -- per-organization lock, always taken first
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id FOR UPDATE;
  IF FOUND THEN
    IF v_req.org_id <> p_org_id THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
    IF v_req.status <> 'draft' THEN RETURN jsonb_build_object('outcome', 'locked', 'status', v_req.status); END IF;
  ELSIF (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND status = 'draft') >= 25 THEN
    RETURN jsonb_build_object('outcome', 'draft_limit');
  END IF;
  IF jsonb_typeof(v_recipients) <> 'array' OR jsonb_typeof(v_fields) <> 'array' THEN RETURN jsonb_build_object('outcome', 'invalid', 'reason', 'shape'); END IF;
  IF jsonb_array_length(v_recipients) > 3 THEN RETURN jsonb_build_object('outcome', 'invalid', 'reason', 'too_many_recipients'); END IF;
  IF jsonb_array_length(v_fields) > 200 THEN RETURN jsonb_build_object('outcome', 'invalid', 'reason', 'too_many_fields'); END IF;
  -- A document can only be attached from this organization's own folder for this request.
  IF v_src IS NOT NULL AND jsonb_typeof(v_src) = 'object' AND left(v_src->>'storage_key', 74) <> p_org_id::text || '/' || p_request_id::text || '/' THEN
    RETURN jsonb_build_object('outcome', 'invalid', 'reason', 'source');
  END IF;
  BEGIN
    IF v_req.id IS NULL THEN
      INSERT INTO public.esign_requests (id, org_id, created_by, title) VALUES (p_request_id, p_org_id, p_user_id, COALESCE(NULLIF(btrim(p_data->>'title'), ''), 'Untitled document'));
    END IF;
    UPDATE public.esign_requests SET
      title = COALESCE(NULLIF(btrim(p_data->>'title'), ''), title),
      signing_order = COALESCE(p_data->>'signing_order', signing_order),
      message = CASE WHEN p_data ? 'message' THEN NULLIF(btrim(p_data->>'message'), '') ELSE message END,
      expires_in_days = COALESCE((p_data->>'expires_in_days')::integer, expires_in_days),
      source_storage_key = CASE WHEN jsonb_typeof(v_src) = 'object' THEN v_src->>'storage_key' ELSE source_storage_key END,
      source_sha256 = CASE WHEN jsonb_typeof(v_src) = 'object' THEN v_src->>'sha256' ELSE source_sha256 END,
      source_size = CASE WHEN jsonb_typeof(v_src) = 'object' THEN (v_src->>'size')::bigint ELSE source_size END,
      page_count = CASE WHEN jsonb_typeof(v_src) = 'object' THEN jsonb_array_length(v_src->'pages') ELSE page_count END,
      pages = CASE WHEN jsonb_typeof(v_src) = 'object' THEN v_src->'pages' ELSE pages END,
      updated_at = now()
    WHERE id = p_request_id RETURNING page_count INTO v_pages;
    IF NOT (p_data ? 'recipients') THEN                                       -- e.g. only the document or title changed
      DELETE FROM public.esign_fields WHERE request_id = p_request_id AND page > COALESCE(v_pages, 0);
      RETURN jsonb_build_object('outcome', 'saved');
    END IF;
    DELETE FROM public.esign_recipients WHERE request_id = p_request_id;     -- fields go with them
    INSERT INTO public.esign_recipients (id, request_id, org_id, name, email, sign_order)
    SELECT (r.value->>'id')::uuid, p_request_id, p_org_id, btrim(r.value->>'name'), lower(btrim(r.value->>'email')), r.ordinality::integer
    FROM jsonb_array_elements(v_recipients) WITH ORDINALITY r;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_fields) f WHERE (f->>'page')::integer > COALESCE(v_pages, 0)) THEN
      RAISE check_violation USING MESSAGE = 'field on a page the document does not have';
    END IF;
    INSERT INTO public.esign_fields (id, request_id, org_id, recipient_id, page, type, x, y, w, h, required, label)
    SELECT (f->>'id')::uuid, p_request_id, p_org_id, r.id, (f->>'page')::integer, f->>'type',
           (f->>'x')::double precision, (f->>'y')::double precision, (f->>'w')::double precision, (f->>'h')::double precision,
           COALESCE((f->>'required')::boolean, true), NULLIF(btrim(f->>'label'), '')
    FROM jsonb_array_elements(v_fields) f
    LEFT JOIN public.esign_recipients r ON r.request_id = p_request_id AND r.id::text = f->>'recipient_id';   -- unknown recipient -> NOT NULL violation
  EXCEPTION WHEN check_violation OR unique_violation OR not_null_violation OR foreign_key_violation
              OR invalid_text_representation OR numeric_value_out_of_range OR invalid_parameter_value THEN
    RETURN jsonb_build_object('outcome', 'invalid', 'reason', SQLERRM);
  END;
  RETURN jsonb_build_object('outcome', 'saved');
END; $$;

CREATE OR REPLACE FUNCTION public.esign_delete_draft(p_user_id uuid, p_org_id uuid, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_req public.esign_requests%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
  PERFORM 1 FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id AND org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  IF v_req.status <> 'draft' THEN RETURN jsonb_build_object('outcome', 'locked', 'status', v_req.status); END IF;
  DELETE FROM public.esign_requests WHERE id = p_request_id;
  RETURN jsonb_build_object('outcome', 'deleted', 'storage_key', v_req.source_storage_key);
END; $$;

-- Sends a draft: holds the credits, locks the document, and issues each recipient's private link.
CREATE OR REPLACE FUNCTION public.esign_send(p_user_id uuid, p_org_id uuid, p_request_id uuid, p_cost integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_wallet public.wallets%ROWTYPE;
  v_req public.esign_requests%ROWTYPE;
  v_count integer;
  v_balance integer;
BEGIN
  IF p_cost IS NULL OR p_cost < 1 THEN RAISE EXCEPTION 'invalid cost'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.esign_settings WHERE org_id = p_org_id AND enabled) THEN RETURN jsonb_build_object('outcome', 'disabled'); END IF;
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_wallet'); END IF;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id AND org_id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  -- Sent twice (retry or double-click): report what already happened, never a second hold or second set of emails.
  IF v_req.status <> 'draft' THEN RETURN jsonb_build_object('outcome', 'duplicate', 'status', v_req.status, 'new_balance', v_wallet.credits); END IF;

  IF v_req.source_storage_key IS NULL OR v_req.page_count IS NULL THEN RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'document'); END IF;
  SELECT count(*) INTO v_count FROM public.esign_recipients WHERE request_id = p_request_id;
  IF v_count < 1 OR v_count > 3 THEN RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'recipients'); END IF;
  IF EXISTS (SELECT 1 FROM public.esign_recipients r WHERE r.request_id = p_request_id
             AND NOT EXISTS (SELECT 1 FROM public.esign_fields f WHERE f.recipient_id = r.id AND f.type = 'signature' AND f.required)) THEN
    RETURN jsonb_build_object('outcome', 'incomplete', 'reason', 'signature_fields');
  END IF;
  IF (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND status IN ('sent','partially_signed')) >= 50 THEN
    RETURN jsonb_build_object('outcome', 'outstanding_limit');
  END IF;
  IF (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND sent_at > now() - interval '1 hour') >= 20
     OR (SELECT count(*) FROM public.esign_requests WHERE org_id = p_org_id AND sent_at > now() - interval '1 day') >= 100 THEN
    RETURN jsonb_build_object('outcome', 'rate_limited');
  END IF;
  IF v_wallet.credits < p_cost THEN RETURN jsonb_build_object('outcome', 'insufficient_credits', 'new_balance', v_wallet.credits); END IF;

  v_balance := v_wallet.credits - p_cost;
  UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
  INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
  VALUES (p_org_id, 'esign_hold', -p_cost, v_balance, p_request_id::text, 'E-signature request sent - held until everyone signs; returned if declined, voided or expired');
  UPDATE public.esign_requests SET status = 'sent', sent_at = now(), expires_at = now() + make_interval(days => expires_in_days),
         credits_held = p_cost, updated_at = now() WHERE id = p_request_id;
  INSERT INTO public.esign_recipient_tokens (recipient_id, request_id) SELECT id, p_request_id FROM public.esign_recipients WHERE request_id = p_request_id;
  UPDATE public.esign_recipients SET status = 'sent' WHERE request_id = p_request_id AND (v_req.signing_order = 'parallel' OR sign_order = 1);
  INSERT INTO public.esign_events (request_id, org_id, event_type, metadata)
  VALUES (p_request_id, p_org_id, 'sent', jsonb_build_object('by', p_user_id, 'credits_held', p_cost, 'document_sha256', v_req.source_sha256, 'signing_order', v_req.signing_order));
  RETURN jsonb_build_object('outcome', 'sent', 'new_balance', v_balance, 'notify', (
    SELECT jsonb_agg(jsonb_build_object('recipient_id', r.id, 'name', r.name, 'email', r.email, 'token', t.token) ORDER BY r.sign_order)
    FROM public.esign_recipients r JOIN public.esign_recipient_tokens t ON t.recipient_id = r.id WHERE r.request_id = p_request_id AND r.status = 'sent'));
END; $$;

-- Ends an open request (declined / voided / expired) and returns the held credits exactly once.
CREATE OR REPLACE FUNCTION public.esign_close(p_request_id uuid, p_status text, p_reason text, p_recipient_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_org uuid;
  v_wallet public.wallets%ROWTYPE;
  v_req public.esign_requests%ROWTYPE;
  v_balance integer;
BEGIN
  IF p_status NOT IN ('declined','voided','expired') THEN RAISE EXCEPTION 'invalid close status'; END IF;
  SELECT org_id INTO v_org FROM public.esign_requests WHERE id = p_request_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO v_wallet FROM public.wallets WHERE org_id = v_org FOR UPDATE;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id FOR UPDATE;
  IF v_req.status NOT IN ('sent','partially_signed') THEN RETURN false; END IF;
  UPDATE public.esign_requests SET status = p_status, closed_at = now(), close_reason = left(p_reason, 500), credits_held = 0, updated_at = now() WHERE id = p_request_id;
  UPDATE public.esign_recipient_tokens SET revoked_at = now() WHERE request_id = p_request_id AND revoked_at IS NULL;
  IF v_req.credits_held > 0 AND v_wallet.id IS NOT NULL THEN
    v_balance := v_wallet.credits + v_req.credits_held;
    UPDATE public.wallets SET credits = v_balance, updated_at = now() WHERE id = v_wallet.id;
    INSERT INTO public.credit_transactions (org_id, type, credits_delta, balance_after, reference_id, notes)
    VALUES (v_org, 'esign_release', v_req.credits_held, v_balance, p_request_id::text, 'E-signature request ' || p_status || ' - held credits returned');
  END IF;
  INSERT INTO public.esign_events (request_id, org_id, recipient_id, event_type, metadata)
  VALUES (p_request_id, v_org, p_recipient_id, p_status, jsonb_build_object('reason', left(p_reason, 500), 'credits_returned', v_req.credits_held));
  RETURN true;
END; $$;

CREATE OR REPLACE FUNCTION public.esign_void(p_user_id uuid, p_org_id uuid, p_request_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'forbidden'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.esign_requests WHERE id = p_request_id AND org_id = p_org_id) THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  IF public.esign_close(p_request_id, 'voided', p_reason) THEN RETURN jsonb_build_object('outcome', 'voided'); END IF;
  SELECT status INTO v_status FROM public.esign_requests WHERE id = p_request_id;
  RETURN jsonb_build_object('outcome', 'unchanged', 'status', v_status);
END; $$;

-- Closes every open request whose deadline has passed. Returns the ids so the sender can be told.
CREATE OR REPLACE FUNCTION public.esign_expire_due(p_limit integer DEFAULT 100)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_out uuid[] := '{}';
BEGIN
  FOR v_id IN SELECT id FROM public.esign_requests WHERE status IN ('sent','partially_signed') AND expires_at < now() ORDER BY expires_at LIMIT LEAST(GREATEST(p_limit, 1), 500) LOOP
    IF public.esign_close(v_id, 'expired', 'Not completed before the deadline') THEN v_out := v_out || v_id; END IF;
  END LOOP;
  RETURN v_out;
END; $$;

-- What a recipient sees when opening their private link. Only their own fields are returned.
CREATE OR REPLACE FUNCTION public.esign_recipient_open(p_token uuid, p_ip_address text, p_user_agent text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tok public.esign_recipient_tokens%ROWTYPE;
  v_req public.esign_requests%ROWTYPE;
  v_rec public.esign_recipients%ROWTYPE;
  v_state text;
BEGIN
  SELECT * INTO v_tok FROM public.esign_recipient_tokens WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = v_tok.request_id;
  IF v_req.status IN ('sent','partially_signed') AND v_req.expires_at < now() THEN
    PERFORM public.esign_close(v_req.id, 'expired', 'Not completed before the deadline');
    SELECT * INTO v_req FROM public.esign_requests WHERE id = v_tok.request_id;
  END IF;
  SELECT * INTO v_rec FROM public.esign_recipients WHERE id = v_tok.recipient_id;
  IF v_req.status NOT IN ('sent','partially_signed','completed') THEN
    RETURN jsonb_build_object('outcome', v_req.status, 'title', v_req.title);          -- declined / voided / expired: no document
  END IF;
  IF v_rec.status = 'signed' THEN v_state := CASE WHEN v_req.status = 'completed' THEN 'completed' ELSE 'signed' END;
  ELSIF v_req.signing_order = 'sequential' AND EXISTS (SELECT 1 FROM public.esign_recipients o WHERE o.request_id = v_req.id AND o.sign_order < v_rec.sign_order AND o.status <> 'signed') THEN
    RETURN jsonb_build_object('outcome', 'waiting', 'title', v_req.title);            -- not their turn: no document yet
  ELSE v_state := 'ready';
  END IF;
  IF v_state = 'ready' AND v_rec.viewed_at IS NULL THEN
    UPDATE public.esign_recipients SET viewed_at = now(), status = 'viewed' WHERE id = v_rec.id AND viewed_at IS NULL;
    IF FOUND THEN
      INSERT INTO public.esign_events (request_id, org_id, recipient_id, event_type, ip_address, user_agent)
      VALUES (v_req.id, v_req.org_id, v_rec.id, 'viewed', left(p_ip_address, 64), left(p_user_agent, 400));
    END IF;
  END IF;
  RETURN jsonb_build_object('outcome', v_state, 'request_id', v_req.id, 'org_id', v_req.org_id, 'title', v_req.title, 'message', v_req.message,
    'org_name', (SELECT name FROM public.organizations WHERE id = v_req.org_id),
    'expires_at', v_req.expires_at, 'pages', v_req.pages, 'source_storage_key', v_req.source_storage_key,
    'final_storage_key', CASE WHEN v_req.status = 'completed' THEN v_req.final_storage_key END,
    'recipient', jsonb_build_object('id', v_rec.id, 'name', v_rec.name, 'email', v_rec.email, 'signed_at', v_rec.signed_at),
    'fields', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'page', f.page, 'type', f.type, 'x', f.x, 'y', f.y, 'w', f.w, 'h', f.h,
                 'required', f.required, 'label', f.label) ORDER BY f.page, f.y, f.x) FROM public.esign_fields f WHERE f.recipient_id = v_rec.id), '[]'::jsonb));
END; $$;

-- Records one recipient's signature. The last signature completes the request and keeps the held credits.
CREATE OR REPLACE FUNCTION public.esign_recipient_sign(p_token uuid, p_values jsonb, p_consent_text text, p_ip_address text, p_user_agent text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tok public.esign_recipient_tokens%ROWTYPE;
  v_org uuid;
  v_req public.esign_requests%ROWTYPE;
  v_rec public.esign_recipients%ROWTYPE;
  v_field public.esign_fields%ROWTYPE;
  v_val jsonb;
  v_ok boolean;
  v_missing jsonb := '[]'::jsonb;
  v_next public.esign_recipients%ROWTYPE;
BEGIN
  SELECT * INTO v_tok FROM public.esign_recipient_tokens WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  SELECT org_id INTO v_org FROM public.esign_requests WHERE id = v_tok.request_id;
  PERFORM 1 FROM public.wallets WHERE org_id = v_org FOR UPDATE;                      -- same lock order as every other routine
  SELECT * INTO v_req FROM public.esign_requests WHERE id = v_tok.request_id FOR UPDATE;
  SELECT * INTO v_rec FROM public.esign_recipients WHERE id = v_tok.recipient_id;
  IF v_rec.status = 'signed' THEN RETURN jsonb_build_object('outcome', 'already_signed', 'status', v_req.status, 'request_id', v_req.id); END IF;
  IF v_req.status IN ('sent','partially_signed') AND v_req.expires_at < now() THEN
    PERFORM public.esign_close(v_req.id, 'expired', 'Not completed before the deadline');
    RETURN jsonb_build_object('outcome', 'expired');
  END IF;
  IF v_req.status NOT IN ('sent','partially_signed') OR v_tok.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('outcome', v_req.status); END IF;
  IF v_req.signing_order = 'sequential' AND EXISTS (SELECT 1 FROM public.esign_recipients o WHERE o.request_id = v_req.id AND o.sign_order < v_rec.sign_order AND o.status <> 'signed') THEN
    RETURN jsonb_build_object('outcome', 'waiting');
  END IF;
  IF COALESCE(btrim(p_consent_text), '') = '' THEN RETURN jsonb_build_object('outcome', 'consent_required'); END IF;
  IF p_values IS NULL OR jsonb_typeof(p_values) <> 'object' OR octet_length(p_values::text) > 1500000 THEN RETURN jsonb_build_object('outcome', 'invalid'); END IF;

  FOR v_field IN SELECT * FROM public.esign_fields WHERE recipient_id = v_rec.id ORDER BY page, y, x LOOP
    v_val := p_values->(v_field.id::text);
    IF v_val IS NULL OR jsonb_typeof(v_val) = 'null' THEN v_val := NULL; END IF;
    IF v_field.type = 'date_signed' THEN
      v_val := to_jsonb(to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'));            -- always the server's date, never the signer's
      v_ok := true;
    ELSIF v_val IS NULL THEN v_ok := false;
    ELSIF v_field.type IN ('signature','initials') THEN
      v_ok := jsonb_typeof(v_val) = 'object' AND (
        (v_val->>'kind' = 'drawn' AND v_val->>'data' LIKE 'data:image/png;base64,%' AND char_length(v_val->>'data') BETWEEN 200 AND 700000)
        OR (v_val->>'kind' = 'typed' AND char_length(btrim(COALESCE(v_val->>'text', ''))) BETWEEN 1 AND 120));
      IF v_ok THEN v_val := jsonb_build_object('kind', v_val->>'kind', 'data', v_val->'data', 'text', v_val->'text'); END IF;
    ELSIF v_field.type = 'checkbox' THEN
      v_ok := jsonb_typeof(v_val) = 'boolean' AND (v_val = 'true'::jsonb OR NOT v_field.required);
    ELSE
      v_ok := jsonb_typeof(v_val) = 'string' AND char_length(btrim(v_val #>> '{}')) BETWEEN 1 AND 2000;
    END IF;
    IF NOT v_ok THEN
      IF v_field.required OR v_val IS NOT NULL THEN v_missing := v_missing || to_jsonb(v_field.id); END IF;
      v_val := NULL;
    END IF;
    IF jsonb_array_length(v_missing) = 0 THEN UPDATE public.esign_fields SET value = v_val WHERE id = v_field.id; END IF;
  END LOOP;
  IF jsonb_array_length(v_missing) > 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'ESG01', MESSAGE = 'missing_fields', DETAIL = v_missing::text;   -- undoes any partial field writes
  END IF;

  UPDATE public.esign_recipients SET status = 'signed', signed_at = now(), consent_text = left(p_consent_text, 2000),
         ip_address = left(p_ip_address, 64), user_agent = left(p_user_agent, 400) WHERE id = v_rec.id;
  INSERT INTO public.esign_events (request_id, org_id, recipient_id, event_type, metadata, ip_address, user_agent)
  VALUES (v_req.id, v_org, v_rec.id, 'recipient_signed', jsonb_build_object('name', v_rec.name, 'email', v_rec.email, 'consent', left(p_consent_text, 2000)),
          left(p_ip_address, 64), left(p_user_agent, 400));

  IF NOT EXISTS (SELECT 1 FROM public.esign_recipients WHERE request_id = v_req.id AND status <> 'signed') THEN
    UPDATE public.esign_requests SET status = 'completed', completed_at = now(), credits_charged = credits_held, credits_held = 0, updated_at = now() WHERE id = v_req.id;
    INSERT INTO public.esign_events (request_id, org_id, event_type, metadata) VALUES (v_req.id, v_org, 'completed', jsonb_build_object('credits_charged', v_req.credits_held));
    RETURN jsonb_build_object('outcome', 'completed', 'request_id', v_req.id, 'org_id', v_org);
  END IF;
  UPDATE public.esign_requests SET status = 'partially_signed', updated_at = now() WHERE id = v_req.id;
  IF v_req.signing_order = 'sequential' THEN
    UPDATE public.esign_recipients SET status = 'sent' WHERE id = (SELECT id FROM public.esign_recipients WHERE request_id = v_req.id AND status = 'pending' ORDER BY sign_order LIMIT 1)
    RETURNING * INTO v_next;
  END IF;
  RETURN jsonb_build_object('outcome', 'signed', 'request_id', v_req.id, 'org_id', v_org, 'notify', CASE WHEN v_next.id IS NULL THEN '[]'::jsonb ELSE
    jsonb_build_array(jsonb_build_object('recipient_id', v_next.id, 'name', v_next.name, 'email', v_next.email,
      'token', (SELECT token FROM public.esign_recipient_tokens WHERE recipient_id = v_next.id))) END);
EXCEPTION WHEN SQLSTATE 'ESG01' THEN
  RETURN jsonb_build_object('outcome', 'missing_fields', 'fields', v_missing);
END; $$;

CREATE OR REPLACE FUNCTION public.esign_recipient_decline(p_token uuid, p_reason text, p_ip_address text, p_user_agent text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tok public.esign_recipient_tokens%ROWTYPE;
  v_org uuid;
  v_req public.esign_requests%ROWTYPE;
  v_rec public.esign_recipients%ROWTYPE;
BEGIN
  SELECT * INTO v_tok FROM public.esign_recipient_tokens WHERE token = p_token;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  SELECT org_id INTO v_org FROM public.esign_requests WHERE id = v_tok.request_id;
  PERFORM 1 FROM public.wallets WHERE org_id = v_org FOR UPDATE;
  SELECT * INTO v_req FROM public.esign_requests WHERE id = v_tok.request_id FOR UPDATE;
  SELECT * INTO v_rec FROM public.esign_recipients WHERE id = v_tok.recipient_id;
  IF v_req.status NOT IN ('sent','partially_signed') THEN RETURN jsonb_build_object('outcome', v_req.status); END IF;
  IF v_rec.status = 'signed' THEN RETURN jsonb_build_object('outcome', 'already_signed'); END IF;
  IF v_rec.status = 'pending' THEN RETURN jsonb_build_object('outcome', 'waiting'); END IF;
  UPDATE public.esign_recipients SET status = 'declined', declined_at = now(), decline_reason = left(p_reason, 500),
         ip_address = left(p_ip_address, 64), user_agent = left(p_user_agent, 400) WHERE id = v_rec.id;
  PERFORM public.esign_close(v_req.id, 'declined', COALESCE(NULLIF(btrim(p_reason), ''), 'Declined by ' || v_rec.name), v_rec.id);
  RETURN jsonb_build_object('outcome', 'declined', 'request_id', v_req.id, 'org_id', v_org);
END; $$;

-- Attaches the finished signed PDF once. The first stored file wins; it can never be replaced.
CREATE OR REPLACE FUNCTION public.esign_finalize(p_request_id uuid, p_storage_key text, p_sha256 text, p_size bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_req public.esign_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM public.esign_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status <> 'completed' THEN RETURN jsonb_build_object('outcome', 'not_completed'); END IF;
  IF v_req.final_storage_key IS NULL THEN
    UPDATE public.esign_requests SET final_storage_key = p_storage_key, final_sha256 = p_sha256, final_size = p_size, finalized_at = now() WHERE id = p_request_id;
    INSERT INTO public.esign_events (request_id, org_id, event_type, metadata) VALUES (p_request_id, v_req.org_id, 'document_finalized', jsonb_build_object('sha256', p_sha256, 'size', p_size));
    RETURN jsonb_build_object('outcome', 'finalized', 'storage_key', p_storage_key, 'sha256', p_sha256);
  END IF;
  RETURN jsonb_build_object('outcome', 'already_finalized', 'storage_key', v_req.final_storage_key, 'sha256', v_req.final_sha256);
END; $$;

REVOKE ALL ON FUNCTION public.esign_guard_locked() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_save_draft(uuid, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_delete_draft(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_send(uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_close(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_void(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_expire_due(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_recipient_open(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_recipient_sign(uuid, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_recipient_decline(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.esign_finalize(uuid, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.esign_save_draft(uuid, uuid, uuid, jsonb), public.esign_delete_draft(uuid, uuid, uuid), public.esign_send(uuid, uuid, uuid, integer),
  public.esign_close(uuid, text, text, uuid), public.esign_void(uuid, uuid, uuid, text), public.esign_expire_due(integer),
  public.esign_recipient_open(uuid, text, text), public.esign_recipient_sign(uuid, jsonb, text, text, text),
  public.esign_recipient_decline(uuid, text, text, text), public.esign_finalize(uuid, text, text, bigint) TO service_role;
