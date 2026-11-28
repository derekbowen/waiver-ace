CREATE UNIQUE INDEX IF NOT EXISTS credit_purchase_reference_unique ON public.credit_transactions(reference_id) WHERE type = 'purchase' AND reference_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS credit_welcome_org_unique ON public.credit_transactions(org_id) WHERE type = 'welcome_bonus';

CREATE OR REPLACE FUNCTION public.create_wallet_for_new_org() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 INSERT INTO public.wallets(org_id,credits) VALUES(NEW.id,100);
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(NEW.id,'welcome_bonus',100,100,'welcome_'||NEW.id,'Welcome bonus — 100 complimentary credits, no card required');
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS on_org_created_create_wallet ON public.organizations;

CREATE OR REPLACE FUNCTION public.initialize_billing_account(p_user_id uuid,p_name text,p_retention_years integer DEFAULT 7) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org uuid; v_result jsonb;
BEGIN
 IF length(trim(coalesce(p_name,'')))=0 THEN RAISE EXCEPTION 'Organization name is required'; END IF;
 SELECT org_id INTO v_org FROM public.profiles WHERE user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
 IF v_org IS NULL THEN
  INSERT INTO public.organizations(name,retention_years) VALUES(trim(p_name),coalesce(p_retention_years,7)) RETURNING id INTO v_org;
  UPDATE public.profiles SET org_id=v_org WHERE user_id=p_user_id;
  INSERT INTO public.user_roles(user_id,org_id,role) VALUES(p_user_id,v_org,'admin');
 END IF;
 SELECT to_jsonb(o) INTO v_result FROM public.organizations o WHERE id=v_org;
 RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.initialize_billing_account(uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_billing_account(uuid,text,integer) TO service_role;

CREATE OR REPLACE FUNCTION public.add_credits_internal(p_org_id uuid,p_amount integer,p_reference_id text,p_type text,p_notes text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_balance integer; v_existing_org uuid;
BEGIN
 IF p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'Positive credit amount required'; END IF;
 SELECT credits INTO v_balance FROM public.wallets WHERE org_id=p_org_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wallet not found'; END IF;
 IF p_type='purchase' THEN
  IF p_reference_id IS NULL OR trim(p_reference_id)='' THEN RAISE EXCEPTION 'Purchase reference required'; END IF;
  SELECT org_id INTO v_existing_org FROM public.credit_transactions WHERE type='purchase' AND reference_id=p_reference_id LIMIT 1;
  IF FOUND THEN
   IF v_existing_org<>p_org_id THEN RAISE EXCEPTION 'Purchase belongs to another billing account'; END IF;
   RETURN v_balance;
  END IF;
 ELSIF p_type='welcome_bonus' AND EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=p_org_id AND type IN ('starter_bonus','welcome_bonus')) THEN
  RETURN v_balance;
 END IF;
 UPDATE public.wallets SET credits=credits+p_amount,updated_at=now() WHERE org_id=p_org_id RETURNING credits INTO v_balance;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(p_org_id,p_type,p_amount,v_balance,p_reference_id,p_notes);
 RETURN v_balance;
END; $$;
REVOKE ALL ON FUNCTION public.add_credits_internal(uuid,integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.add_credits_internal(uuid,integer,text,text,text) TO service_role;

ALTER TABLE public.envelopes ADD COLUMN IF NOT EXISTS completion_credit_cost integer;
COMMENT ON COLUMN public.envelopes.completion_credit_cost IS 'Prospective per-signer cost snapshotted at creation; NULL denotes historical pre-completion billing.';
CREATE OR REPLACE FUNCTION public.prepare_completion_credit_cost() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_cost integer;
BEGIN
 SELECT 1+CASE WHEN t.require_photo THEN 1 ELSE 0 END+CASE WHEN t.require_video THEN 1 ELSE 0 END+CASE WHEN coalesce(o.logo_url,'')<>'' OR coalesce(o.brand_color,'')<>'' OR coalesce(o.brand_font,'')<>'' THEN 1 ELSE 0 END INTO v_cost
 FROM public.template_versions tv JOIN public.templates t ON t.id=tv.template_id JOIN public.organizations o ON o.id=NEW.org_id WHERE tv.id=NEW.template_version_id;
 NEW.completion_credit_cost:=coalesce(v_cost,1);
 NEW.credits_charged:=0;
 RETURN NEW;
END; $$;
CREATE TRIGGER prepare_completion_credit_cost BEFORE INSERT ON public.envelopes FOR EACH ROW EXECUTE FUNCTION public.prepare_completion_credit_cost();

CREATE OR REPLACE FUNCTION public.charge_completed_waiver(p_envelope_id uuid,p_signature_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_env public.envelopes%ROWTYPE; v_balance integer; v_cost integer; v_ref text;
BEGIN
 SELECT * INTO v_env FROM public.envelopes WHERE id=p_envelope_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Waiver not found'; END IF;
 v_ref:=CASE WHEN p_signature_id IS NULL THEN p_envelope_id::text ELSE 'group_signature_'||p_signature_id END;
 SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_env.org_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wallet not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=v_ref AND credits_delta<0) THEN RETURN; END IF;
 -- Older waivers were prepaid at creation. Preserve that first payment, without refunds or double-charging.
 IF v_env.completion_credit_cost IS NULL AND EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=p_envelope_id::text AND credits_delta<0)
 AND (p_signature_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.group_signatures WHERE envelope_id=p_envelope_id AND id<>p_signature_id)) THEN RETURN; END IF;
 v_cost:=coalesce(v_env.completion_credit_cost,greatest(v_env.credits_charged,1));
 IF v_balance<=0 THEN RAISE EXCEPTION 'Waiver collection paused. Ask the account administrator to review the credit balance.'; END IF;
 UPDATE public.wallets SET credits=credits-v_cost,updated_at=now() WHERE org_id=v_env.org_id RETURNING credits INTO v_balance;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(v_env.org_id,'waiver_deduction',-v_cost,v_balance,v_ref,'Completed waiver: base 1 credit plus existing premium features');
 UPDATE public.envelopes SET credits_charged=credits_charged+v_cost WHERE id=p_envelope_id;
END; $$;
REVOKE ALL ON FUNCTION public.charge_completed_waiver(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.charge_individual_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT NEW.is_group_waiver AND NEW.status IN ('signed','completed') AND OLD.status NOT IN ('signed','completed') THEN PERFORM public.charge_completed_waiver(NEW.id); END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER charge_individual_completion AFTER UPDATE OF status ON public.envelopes FOR EACH ROW EXECUTE FUNCTION public.charge_individual_completion();
CREATE OR REPLACE FUNCTION public.charge_group_completion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN PERFORM public.charge_completed_waiver(NEW.envelope_id,NEW.id); RETURN NEW; END; $$;
CREATE TRIGGER charge_group_completion AFTER INSERT ON public.group_signatures FOR EACH ROW EXECUTE FUNCTION public.charge_group_completion();

CREATE OR REPLACE FUNCTION public.deduct_credit(p_org_id uuid,p_reference_id text DEFAULT NULL,p_type public.credit_transaction_type DEFAULT 'waiver_deduction',p_amount integer DEFAULT 1,p_notes text DEFAULT NULL) RETURNS TABLE(success boolean,new_balance integer,needs_recharge boolean,error_message text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_wallet public.wallets%ROWTYPE; v_new integer; v_amount integer;
BEGIN
 IF auth.uid() IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE user_id=auth.uid() AND org_id=p_org_id) THEN RETURN QUERY SELECT false,0,false,'Not a member of this organization'::text; RETURN; END IF;
 SELECT * INTO v_wallet FROM public.wallets WHERE org_id=p_org_id FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT false,0,false,'No wallet found for organization'::text; RETURN; END IF;
 -- Compatibility: every existing creation entry point may still request a deduction. Completion triggers alone own waiver billing.
 IF p_type='waiver_deduction' AND EXISTS(SELECT 1 FROM public.envelopes WHERE id::text=p_reference_id AND org_id=p_org_id) THEN RETURN QUERY SELECT true,v_wallet.credits,false,NULL::text; RETURN; END IF;
 IF v_wallet.credits<=0 THEN RETURN QUERY SELECT false,v_wallet.credits,false,'Waiver collection paused. Add credits to continue.'::text; RETURN; END IF;
 v_amount:=greatest(p_amount,1); v_new:=v_wallet.credits-v_amount;
 UPDATE public.wallets SET credits=v_new,updated_at=now() WHERE id=v_wallet.id;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(p_org_id,p_type,-v_amount,v_new,p_reference_id,p_notes);
 RETURN QUERY SELECT true,v_new,(v_wallet.auto_recharge_enabled AND v_new<=v_wallet.auto_recharge_threshold),NULL::text;
END; $$;
CREATE OR REPLACE FUNCTION public.deduct_credit(p_org_id uuid,p_reference_id text,p_type text DEFAULT 'waiver_deduction') RETURNS TABLE(success boolean,error_message text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 RETURN QUERY SELECT d.success,d.error_message FROM public.deduct_credit(p_org_id,p_reference_id,p_type::public.credit_transaction_type,1,NULL) d;
END; $$;
REVOKE ALL ON FUNCTION public.prepare_completion_credit_cost(),public.charge_individual_completion(),public.charge_group_completion() FROM PUBLIC,anon,authenticated;