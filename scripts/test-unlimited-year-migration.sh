#!/usr/bin/env bash
# Isolated proof for docs/billing/unlimited-year-migration.sql and unlimited-year-rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema.
# Never writes to the live database. Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && LIVE_RULES=1 scripts/test-unlimited-year-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-unlimited-test; PORT=54335
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=150" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG="$ROOT/docs/billing/unlimited-year-migration.sql"; RB="$ROOT/docs/billing/unlimited-year-rollback.sql"
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1 (= $2)"; else fail=$((fail+1)); echo "FAIL  $1: expected $3, got $2"; fi; }
denied() { if out=$($Q -c "$2" 2>&1); then fail=$((fail+1)); echo "FAIL  $1: was allowed ($out)"; else pass=$((pass+1)); echo "PASS  $1 (denied)"; fi; }

$P <<'SQL'
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb, created_at timestamptz DEFAULT now());
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'role', '') $$;
GRANT USAGE ON SCHEMA auth, extensions, public TO anon, authenticated, service_role;
ALTER DATABASE postgres SET search_path = public, extensions;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
SQL
$P -f "$SCHEMA" > $D/schema.log 2>&1 || { echo "Live schema copy failed to load:"; tail -5 $D/schema.log; exit 2; }
echo "Loaded live structure: $($Q -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r'") tables, $($Q -c "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal") triggers, $($Q -c "select count(*) from pg_policies where schemaname='public'") policies"

OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002; OC=c0000000-0000-0000-0000-000000000003
UA=a1000000-0000-0000-0000-000000000001; UB=b1000000-0000-0000-0000-000000000001; UC=c1000000-0000-0000-0000-000000000001
TVA=7a100000-0000-0000-0000-000000000001; TVB=7b100000-0000-0000-0000-000000000002; TVC=7c100000-0000-0000-0000-000000000003
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('$UA','a@example.com'),('$UB','b@example.com'),('$UC','c@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B'),('$OC','Org C');   -- live trigger creates each wallet
INSERT INTO profiles (user_id,org_id,email) VALUES ('$UA','$OA','a@example.com'),('$UB','$OB','b@example.com'),('$UC','$OC','c@example.com');
INSERT INTO templates (id,org_id,name) VALUES ('7a000000-0000-0000-0000-000000000001','$OA','Waiver A'),('7b000000-0000-0000-0000-000000000002','$OB','Waiver B'),('7c000000-0000-0000-0000-000000000003','$OC','Waiver C');
INSERT INTO template_versions (id,template_id) VALUES ('$TVA','7a000000-0000-0000-0000-000000000001'),('$TVB','7b000000-0000-0000-0000-000000000002'),('$TVC','7c000000-0000-0000-0000-000000000003');
INSERT INTO esign_settings (org_id, enabled) VALUES ('$OA',true),('$OB',true),('$OC',true);
DELETE FROM credit_transactions WHERE true;
UPDATE wallets SET credits=100 WHERE true;
CREATE FUNCTION t_data(p_req uuid, p_org uuid) RETURNS jsonb LANGUAGE sql AS \$\$
  SELECT jsonb_build_object('title', 'Rental agreement', 'signing_order', 'parallel',
    'source', jsonb_build_object('storage_key', p_org::text || '/' || p_req::text || '/source.pdf', 'sha256', repeat('a', 64), 'size', 1000, 'pages', '[{"width":612,"height":792,"rotation":0}]'::jsonb),
    'recipients', jsonb_build_array(jsonb_build_object('id', md5(p_req::text || 1)::uuid, 'name', 'Signer', 'email', 'signer@example.com')),
    'fields', jsonb_build_array(jsonb_build_object('id', md5(p_req::text || 'sig')::uuid, 'recipient_id', md5(p_req::text || 1)::uuid, 'page', 1, 'type', 'signature', 'x', 0.1, 'y', 0.1, 'w', 0.3, 'h', 0.05, 'required', true))) \$\$;
SQL
# LIVE_RULES=1 loads the live database's "no UPDATE or DELETE without WHERE" rule (safeupdate) into every API-role session.
SAFE=""; [ "${LIVE_RULES:-0}" = 1 ] && SAFE="LOAD 'safeupdate';"
SVC="$SAFE SET ROLE service_role; SET request.jwt.claims='{\"role\":\"service_role\"}';"
USR() { echo "$SAFE SET ROLE authenticated; SET request.jwt.claims='{\"role\":\"authenticated\",\"sub\":\"$1\"}';"; }
id() { printf '%08d-0000-0000-0000-000000000000' "$1"; }
bal() { $Q -c "SELECT credits FROM wallets WHERE org_id='$1'"; }
ledger() { $Q -c "SELECT count(*)||'/'||coalesce(sum(credits_delta),0) FROM credit_transactions WHERE org_id='$1' AND type='$2'"; }
# a guest signs an individual waiver: mkwaiver <id> <org> <template version>, then complete <id>
mkwaiver() { $P -c "INSERT INTO envelopes (id,org_id,template_version_id,signer_email,signer_name,status,is_group_waiver) VALUES ('$1','$2','$3','guest@example.com','Guest','sent',${4:-false})"; }
complete() { $Q -c "$SVC UPDATE envelopes SET status='signed', signed_at=now() WHERE id='$1'" >/dev/null; }
groupsign() { $Q -c "$SVC INSERT INTO group_signatures (id, envelope_id, signer_name) VALUES ('$2','$1','Group guest')" >/dev/null; }
draft() { $Q -c "$SVC SELECT esign_save_draft('$3','$2','$1', t_data('$1','$2'))->>'outcome'"; }
send()  { $Q -c "$SVC SELECT esign_send('$3','$2','$1',5)->>'${4:-outcome}'"; }
esign() { $Q -c "$SVC SELECT esign_recipient_sign((SELECT token FROM esign_recipient_tokens WHERE request_id='$1'), jsonb_build_object(md5('$1'||'sig')::uuid::text, '{\"kind\":\"typed\",\"text\":\"Signer\"}'::jsonb), 'I agree to sign electronically', '203.0.113.9', 'test-agent')->>'outcome'"; }
status() { $Q -c "SELECT status||'/'||credits_held||'/'||credits_charged FROM esign_requests WHERE id='$1'"; }
grant() { $Q -c "$SVC SELECT grant_unlimited_year('$1','$2')->>'${3:-outcome}'"; }
until_days() { $Q -c "$SVC SELECT coalesce(round(extract(epoch from unlimited_plan_until('$1') - now())/86400)::text, 'none')"; }

echo "--- 0. Before the change: today's charging (baseline)"
mkwaiver $(id 1) $OA $TVA; complete $(id 1)
check "a completed waiver costs 1 credit today" "$(bal $OA)/$(ledger $OA waiver_deduction)" "99/1/-1"
draft $(id 500) $OA $UA >/dev/null
check "sending an e-signature request holds 5 credits today" "$(send $(id 500) $OA $UA)/$(bal $OA)" "sent/94"

echo "--- 1. Applying the change"
LEDGER_BEFORE=$($Q -c "SELECT count(*) FROM credit_transactions"); WAL=$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")
$P -f "$MIG"
check "applying writes no ledger rows" "$($Q -c "SELECT count(*) FROM credit_transactions")" "$LEDGER_BEFORE"
check "applying leaves every balance alone" "$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")" "$WAL"
check "nobody has a plan after applying" "$($Q -c "SELECT count(*) FROM unlimited_plan_purchases")/$(until_days $OA)" "0/none"
$P -f "$MIG"
check "applying a second time changes nothing" "$($Q -c "SELECT count(*) FROM credit_transactions")/$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")" "$LEDGER_BEFORE/$WAL"

echo "--- 2. Without a plan, charging is exactly as before"
mkwaiver $(id 2) $OA $TVA; complete $(id 2)
check "a completed waiver still costs 1 credit" "$(bal $OA)/$(ledger $OA waiver_deduction)" "93/2/-2"
mkwaiver $(id 3) $OA $TVA true; groupsign $(id 3) $(id 31); groupsign $(id 3) $(id 32)
check "each group signer still costs 1 credit" "$(bal $OA)" "91"
draft $(id 501) $OA $UA >/dev/null
check "an e-signature request still holds 5 credits" "$(send $(id 501) $OA $UA)/$(bal $OA)/$(status $(id 501))" "sent/86/sent/5/0"
check "…and is still charged when signed" "$(esign $(id 501))/$(bal $OA)/$(status $(id 501))" "completed/86/completed/0/5"
$P -c "UPDATE wallets SET credits=3 WHERE org_id='$OC'"; draft $(id 502) $OC $UC >/dev/null
check "too few credits still blocks sending" "$(send $(id 502) $OC $UC)/$(bal $OC)" "insufficient_credits/3"
check "no covered rows were written for anyone" "$($Q -c "SELECT count(*) FROM credit_transactions WHERE type='unlimited_covered'")" 0

echo "--- 3. Only the server can grant a year, once per payment"
denied "a visitor cannot grant a plan" "SET ROLE anon; SELECT grant_unlimited_year('$OB','cs_x')"
denied "a signed-in account cannot grant itself a plan" "$(USR $UB) SELECT grant_unlimited_year('$OB','cs_x')"
denied "a signed-in account cannot write the purchase history" "$(USR $UB) INSERT INTO unlimited_plan_purchases VALUES ('cs_x','$OB',now(),now()+interval '365 days')"
denied "a signed-in account cannot read the purchase history" "$(USR $UB) SELECT * FROM unlimited_plan_purchases"
denied "a visitor cannot read the purchase history" "SET ROLE anon; SELECT * FROM unlimited_plan_purchases"
check "a paid year is granted" "$(grant $OB cs_paid_1)/$(until_days $OB)" "granted/365"
check "the same payment again grants nothing more" "$(grant $OB cs_paid_1)/$(until_days $OB)/$($Q -c "SELECT count(*) FROM unlimited_plan_purchases")" "duplicate/365/1"
check "one payment cannot be used for a second organization" "$(grant $OC cs_paid_1)/$(until_days $OC)" "reference_used/none"
for i in $(seq 1 30); do grant $OC cs_paid_race >> $D/race & done; wait
check "30 simultaneous deliveries of one payment grant one year" "$(grep -c '^granted$' $D/race)/$($Q -c "SELECT count(*) FROM unlimited_plan_purchases WHERE org_id='$OC'")/$(until_days $OC)" "1/1/365"
check "buying a second year early adds it after the first" "$(grant $OB cs_paid_2)/$(until_days $OB)" "granted/730"
check "granting changes no balance" "$(bal $OB)/$(bal $OC)" "100/3"

echo "--- 4. With a plan: waivers are free"
mkwaiver $(id 10) $OB $TVB; complete $(id 10)
check "a completed waiver uses no credits" "$(bal $OB)/$(ledger $OB waiver_deduction)" "100/0/0"
check "…and is recorded once as covered" "$(ledger $OB unlimited_covered)" "1/0"
$P -c "SELECT charge_completed_waiver('$(id 10)')"
check "charging the same waiver again records nothing more" "$(bal $OB)/$(ledger $OB unlimited_covered)" "100/1/0"
mkwaiver $(id 11) $OB $TVB true; groupsign $(id 11) $(id 111); groupsign $(id 11) $(id 112); groupsign $(id 11) $(id 113)
check "three group signers use no credits" "$(bal $OB)/$(ledger $OB unlimited_covered)" "100/4/0"
$P -c "UPDATE organizations SET brand_color='#112233' WHERE id='$OB'"; mkwaiver $(id 12) $OB $TVB; complete $(id 12)
check "a branded waiver (normally 2 credits) is free too" "$(bal $OB)/$($Q -c "SELECT completion_credit_cost FROM envelopes WHERE id='$(id 12)'")" "100/2"
$P -c "UPDATE wallets SET credits=-10 WHERE org_id='$OC'"; mkwaiver $(id 13) $OC $TVC; complete $(id 13)
check "an account at the overdraft limit can collect waivers again" "$($Q -c "SELECT status FROM envelopes WHERE id='$(id 13)'")/$(bal $OC)" "signed/-10"
for i in $(seq 20 49); do mkwaiver $(id $i) $OB $TVB; done
for i in $(seq 20 49); do complete $(id $i) & done; wait
check "30 waivers signed at the same moment: still no charge, one record each" "$(bal $OB)/$(ledger $OB unlimited_covered)" "100/35/0"

echo "--- 5. With a plan: e-signature requests are free"
$P -c "UPDATE wallets SET credits=0 WHERE org_id='$OC'"; draft $(id 510) $OC $UC >/dev/null
check "sending works with zero credits and holds nothing" "$(send $(id 510) $OC $UC)/$(bal $OC)/$(status $(id 510))" "sent/0/sent/0/0"
check "…recorded once as covered, with no hold" "$(ledger $OC unlimited_covered)/$(ledger $OC esign_hold)" "2/0/0/0"
check "sending it again is recognised as a repeat" "$(send $(id 510) $OC $UC)/$(ledger $OC unlimited_covered)" "duplicate/2/0"
check "signing completes it at no charge" "$(esign $(id 510))/$(bal $OC)/$(status $(id 510))" "completed/0/completed/0/0"
draft $(id 511) $OC $UC >/dev/null; send $(id 511) $OC $UC >/dev/null
check "cancelling a covered request returns nothing (nothing was held)" "$($Q -c "$SVC SELECT esign_void('$UC','$OC','$(id 511)','mistake')->>'outcome'")/$(bal $OC)/$(ledger $OC esign_release)" "voided/0/0/0"
draft $(id 512) $OB $UB >/dev/null
for i in $(seq 1 30); do send $(id 512) $OB $UB >> $D/send512 & done; wait
check "30 simultaneous sends: sent once, balance untouched" "$(grep -c '^sent$' $D/send512)/$(bal $OB)" "1/100"
check "a request sent BEFORE the plan keeps its 5-credit hold and is returned in full if cancelled" "$($Q -c "$SVC SELECT esign_void('$UA','$OA','$(id 500)','mistake')->>'outcome'")/$(bal $OA)" "voided/91"

echo "--- 6. Other accounts and other charges are untouched"
mkwaiver $(id 60) $OA $TVA; complete $(id 60)
check "an account without a plan still pays while others have one" "$(bal $OA)" "90"
check "AI tools and other credit charges still cost credits on a plan" "$($Q -c "$SVC SELECT success||'/'||new_balance FROM deduct_credit('$OB','scan-1','waiver_deduction',10,'Contract scan')")" "true/90"
check "bought credits are still added normally on a plan" "$($Q -c "$SVC SELECT add_credits_internal('$OB',200,'cs_credits_1','purchase','Purchased 200 credits')")" "290"

echo "--- 7. When the year ends, normal charging resumes"
$P -c "UPDATE unlimited_plan_purchases SET starts_at = now() - interval '366 days', ends_at = now() - interval '1 day' WHERE org_id='$OC'; UPDATE wallets SET credits=50 WHERE org_id='$OC'"
check "the plan shows as ended" "$(until_days $OC)" "none"
mkwaiver $(id 70) $OC $TVC; complete $(id 70)
check "the next waiver costs 1 credit again" "$(bal $OC)/$(ledger $OC waiver_deduction)" "49/1/-1"
$P -c "SELECT charge_completed_waiver('$(id 13)')"
check "a waiver covered during the plan is never charged afterwards" "$(bal $OC)" "49"
draft $(id 513) $OC $UC >/dev/null
check "the next e-signature request holds 5 credits again" "$(send $(id 513) $OC $UC)/$(bal $OC)" "sent/44"

echo "--- 8. Undo and re-apply"
if $P -f "$RB" >/dev/null 2>&1; then fail=$((fail+1)); echo "FAIL  undo ran while a customer still had paid time"; else pass=$((pass+1)); echo "PASS  undo is refused while any account still has a paid year"; fi
mkwaiver $(id 80) $OB $TVB; complete $(id 80)
check "…and that account is still covered after the refused undo" "$(bal $OB)" "290"
$P -c "UPDATE unlimited_plan_purchases SET starts_at = least(starts_at, now()), ends_at = now() WHERE ends_at > now()"
HIST=$($Q -c "SELECT (SELECT count(*) FROM unlimited_plan_purchases)||'/'||(SELECT count(*) FROM credit_transactions WHERE type='unlimited_covered')")
WAL=$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")
$P -f "$RB"
check "after plans are ended, undo succeeds and removes the two routines" "$($Q -c "SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('grant_unlimited_year','unlimited_plan_until')")" 0
check "…history is kept and no balance moved" "$($Q -c "SELECT (SELECT count(*) FROM unlimited_plan_purchases)||'/'||(SELECT count(*) FROM credit_transactions WHERE type='unlimited_covered')")/$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")" "$HIST/$WAL"
mkwaiver $(id 81) $OB $TVB; complete $(id 81)
check "…waivers charge as before (2 credits here: this account is branded)" "$(bal $OB)" "288"
$P -c "SELECT charge_completed_waiver('$(id 10)')"
check "…a waiver covered earlier is still never charged" "$(bal $OB)" "288"
draft $(id 514) $OB $UB >/dev/null
check "…e-signature requests hold 5 credits as before" "$(send $(id 514) $OB $UB)/$(bal $OB)" "sent/283"
$P -f "$MIG"
check "re-applied: a payment already granted cannot be granted again" "$(grant $OB cs_paid_1)/$(until_days $OB)" "duplicate/none"
check "re-applied: a new payment grants a fresh year" "$(grant $OB cs_paid_3)/$(until_days $OB)" "granted/365"
mkwaiver $(id 82) $OB $TVB; complete $(id 82)
check "re-applied: waivers are free again for that account" "$(bal $OB)" "283"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed  (LIVE_RULES=${LIVE_RULES:-0})"
[ "$fail" = 0 ]
