CREATE OR REPLACE FUNCTION public.charge_completed_waiver(p_envelope_id uuid,p_signature_id uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_env public.envelopes%ROWTYPE; v_balance integer; v_cost integer; v_ref text;
BEGIN
 SELECT * INTO v_env FROM public.envelopes WHERE id=p_envelope_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Waiver not found'; END IF;
 v_ref:=CASE WHEN p_signature_id IS NULL THEN p_envelope_id::text ELSE 'group_signature_'||p_signature_id END;
 SELECT credits INTO v_balance FROM public.wallets WHERE org_id=v_env.org_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Wallet not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=v_ref AND credits_delta<0) THEN RETURN; END IF;
 IF v_env.completion_credit_cost IS NULL AND EXISTS(SELECT 1 FROM public.credit_transactions WHERE org_id=v_env.org_id AND reference_id=p_envelope_id::text AND credits_delta<0)
 AND (p_signature_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.group_signatures WHERE envelope_id=p_envelope_id AND id<>p_signature_id)) THEN RETURN; END IF;
 v_cost:=coalesce(v_env.completion_credit_cost,greatest(v_env.credits_charged,1));
 IF v_balance<=-10 THEN RAISE EXCEPTION 'Waiver collection paused. Ask the account administrator to review the credit balance.'; END IF;
 UPDATE public.wallets SET credits=credits-v_cost,updated_at=now() WHERE org_id=v_env.org_id RETURNING credits INTO v_balance;
 INSERT INTO public.credit_transactions(org_id,type,credits_delta,balance_after,reference_id,notes) VALUES(v_env.org_id,'waiver_deduction',-v_cost,v_balance,v_ref,'Completed waiver: base 1 credit plus existing premium features');
 UPDATE public.envelopes SET credits_charged=credits_charged+v_cost WHERE id=p_envelope_id;
END; $$;
REVOKE ALL ON FUNCTION public.charge_completed_waiver(uuid,uuid) FROM PUBLIC,anon,authenticated;
