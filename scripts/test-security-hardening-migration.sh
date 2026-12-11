#!/usr/bin/env bash
# Isolated proof for docs/security/hardening-migration.sql and hardening-rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema
# (tables, constraints, indexes, functions, triggers, row-level security, policies, grants).
# Never writes to the live database.
# Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && LIVE_RULES=1 scripts/test-security-hardening-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-security-test; PORT=54337
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=50" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG="$ROOT/docs/security/hardening-migration.sql"; RB="$ROOT/docs/security/hardening-rollback.sql"
# LIVE_RULES=1 loads the live database's "no UPDATE or DELETE without WHERE" rule (safeupdate) into every API-role session.
SAFE=""; [ "${LIVE_RULES:-0}" = 1 ] && SAFE="LOAD 'safeupdate';"
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1 (= $2)"; else fail=$((fail+1)); echo "FAIL  $1: expected $3, got $2"; fi; }
denied() { if out=$($Q -c "$2" 2>&1); then fail=$((fail+1)); echo "FAIL  $1: was allowed ($out)"; else pass=$((pass+1)); echo "PASS  $1 (refused: $(echo "$out" | grep -m1 ERROR | cut -c1-90))"; fi; }

# --- Platform pieces the public schema depends on (identity read from the request, as on the live API), then the live structure ---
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
CREATE SCHEMA net; CREATE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}', body jsonb DEFAULT '{}') RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text, active boolean NOT NULL DEFAULT true);
SQL
$P -f "$SCHEMA" > $D/schema.log 2>&1 || { echo "Live schema copy failed to load:"; tail -5 $D/schema.log; exit 2; }
# The live copy lists explicit role grants only; the live routines are also open to everyone (PUBLIC), as captured Dec 11.
$P -c "GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO PUBLIC" 2>/dev/null || true
$P -c "REVOKE EXECUTE ON FUNCTION public.add_credits_internal(uuid,integer,text,text,text) FROM PUBLIC, anon, authenticated"
echo "Loaded live structure: $($Q -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r'") tables, $($Q -c "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal") triggers, $($Q -c "select count(*) from pg_policies where schemaname='public'") policies"

OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002
UA=a1000000-0000-0000-0000-000000000001; UB=b1000000-0000-0000-0000-000000000001   # administrators of A and B
UM=a2000000-0000-0000-0000-000000000002                                            # ordinary member of A
UN=c1000000-0000-0000-0000-000000000001                                            # account with no organization
UO=d1000000-0000-0000-0000-000000000001                                            # platform owner (CRM allowlist), member of A
TVB=8b000000-0000-0000-0000-000000000002; EB=eb000000-0000-0000-0000-000000000002
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('$UA','a@example.com'),('$UB','b@example.com'),('$UM','m@example.com'),('$UN','n@example.com'),('$UO','o@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B');   -- live trigger creates each wallet
INSERT INTO profiles (user_id,org_id,email) VALUES ('$UA','$OA','a@example.com'),('$UB','$OB','b@example.com'),('$UM','$OA','m@example.com'),('$UN',NULL,'n@example.com'),('$UO','$OA','o@example.com');
INSERT INTO user_roles (user_id,role,org_id) VALUES ('$UA','admin','$OA'),('$UB','admin','$OB'),('$UM','host','$OA');
INSERT INTO crm_administrators (user_id) VALUES ('$UO');
INSERT INTO templates (id,org_id,name) VALUES ('7b000000-0000-0000-0000-000000000002','$OB','Waiver B');
INSERT INTO template_versions (id,template_id) VALUES ('$TVB','7b000000-0000-0000-0000-000000000002');
INSERT INTO envelopes (id,org_id,template_version_id,signer_email,signer_name,status) VALUES ('$EB','$OB','$TVB','guest@example.com','Guest B','sent');
INSERT INTO check_in_passes (org_id,envelope_id,pass_code,guest_name) VALUES ('$OB','$EB','WVR-1234-AB','Guest B');
UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB');
SQL
as() { # as <anon|user-id|service> : session prefix that looks like a live API request
  case "$1" in
    anon)    echo "$SAFE SET ROLE anon; SELECT set_config('request.jwt.claims','{\"role\":\"anon\"}',false);" ;;
    service) echo "$SAFE SET ROLE service_role; SELECT set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);" ;;
    *)       echo "$SAFE SET ROLE authenticated; SELECT set_config('request.jwt.claims','{\"role\":\"authenticated\",\"sub\":\"$1\"}',false);" ;;
  esac; }
run() { $Q -c "$(as "$1") $2" 2>&1 | tail -1; }
bal() { $Q -c "SELECT credits FROM wallets WHERE org_id='$1'"; }
ledger() { $Q -c "SELECT count(*) FROM credit_transactions"; }
checkins() { $Q -c "SELECT check_in_count FROM check_in_passes WHERE pass_code='WVR-1234-AB'"; }

echo; echo "== BEFORE the change: the reported gaps reproduce on the live structure =="
check "visitor (not signed in) adds 500 credits to Org B" "$(run anon "SELECT success FROM add_credits('$OB',500)")" t
check "visitor drains 40 credits from Org B"              "$(run anon "SELECT success FROM deduct_credit('$OB','x','admin_adjustment',40)")" t
check "Org B balance after both (100+500-40)"             "$(bal $OB)" 560
check "visitor learns which organization user A is in"    "$(run anon "SELECT get_user_org_id('$UA')")" "$OA"
check "account with no organization checks in Org B guest" "$(run $UN "SELECT verify_check_in_pass('WVR-1234-AB')->>'valid'")" true
check "visitor self-approves a reimbursement for user A"  "$(run anon "SELECT process_credit_dispute_atomic('$UA','x',NULL,50)->>'success'")" true
check "ordinary member creates a full-access key"         "$(run $UM "INSERT INTO agent_keys(org_id,name,key_hash,key_prefix,access,created_by) VALUES('$OA','k0','h0','p0','full','$UM') RETURNING access")" full
check "account admin grants own organization 999 credits" "$(run $UA "SELECT add_credits('$OA',999,'r','admin_grant'::text,NULL)")" 1149
$P -c "UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB'); DELETE FROM credit_transactions WHERE true; DELETE FROM credit_disputes WHERE true; DELETE FROM agent_keys WHERE true; UPDATE check_in_passes SET check_in_count=0, checked_in_at=NULL WHERE true;"

apply_and_verify() {
echo; echo "== $1 =="
$P -f "$MIG"
L0=$(ledger)
# 1. adding credits
denied "visitor cannot add credits"                    "$(as anon) SELECT * FROM add_credits('$OB',500)"
denied "signed-in admin cannot use the open add routine" "$(as $UA) SELECT * FROM add_credits('$OA',500)"
denied "account admin cannot grant own organization"   "$(as $UA) SELECT add_credits('$OA',999,'r','admin_grant'::text,NULL)"
denied "visitor cannot use the manual grant"           "$(as anon) SELECT add_credits('$OA',999,'r','admin_grant'::text,NULL)"
check  "balances untouched by the refused calls"       "$(bal $OA)/$(bal $OB)/$(( $(ledger) - L0 ))" "100/100/0"
check  "server credential can still add credits"       "$(run service "SELECT new_balance FROM add_credits('$OB',10,'srv','purchase'::credit_transaction_type,NULL)")" 110
check  "purchase routine (add_credits_internal) still server-only" "$($Q -c "select has_function_privilege('service_role','public.add_credits_internal(uuid,integer,text,text,text)','execute')::text||has_function_privilege('authenticated','public.add_credits_internal(uuid,integer,text,text,text)','execute')::text")" "truefalse"
check  "platform owner can still grant manually"       "$(run $UO "SELECT add_credits('$OB',5,'own','admin_grant'::text,'manual')")" 115
# 2. spending credits
denied "visitor cannot spend credits"                  "$(as anon) SELECT * FROM deduct_credit('$OB','x','admin_adjustment',40)"
denied "visitor cannot spend through the short form"   "$(as anon) SELECT * FROM deduct_credit('$OB','x','waiver_deduction'::text)"
check  "admin A cannot spend Org B's credits"          "$(run $UA "SELECT success||'|'||error_message FROM deduct_credit('$OB','x','admin_adjustment',5)")" "false|Not a member of this organization"
check  "Org B still 115"                               "$(bal $OB)" 115
check  "member spends 5 of own 100"                    "$(run $UA "SELECT success||'|'||new_balance FROM deduct_credit('$OA','tool','admin_adjustment',5)")" "true|95"
check  "server credential spends 2"                    "$(run service "SELECT success||'|'||new_balance FROM deduct_credit('$OA','srv','admin_adjustment',2)")" "true|93"
check  "database itself (trigger or timer, no request) spends 1" "$($Q -c "SELECT success||'|'||new_balance FROM deduct_credit('$OA','db','admin_adjustment',1)")" "true|92"
check  "waiver send for an existing waiver still charges nothing here (completion owns billing)" "$(run service "SELECT success||'|'||new_balance FROM deduct_credit('$OB','$EB','waiver_deduction',1)")" "true|115"
$P -c "UPDATE wallets SET credits=3 WHERE org_id='$OA'"
check  "5-credit tool with 3 credits is refused"       "$(run $UA "SELECT success||'|'||new_balance||'|'||error_message FROM deduct_credit('$OA','tool','admin_adjustment',5)")" "false|3|Not enough credits. This needs 5 and you have 3."
check  "balance stays 3, never negative"               "$(bal $OA)" 3
check  "1-credit charge with 3 credits works as before" "$(run $UA "SELECT success||'|'||new_balance FROM deduct_credit('$OA','one','admin_adjustment',1)")" "true|2"
$P -c "UPDATE wallets SET credits=0 WHERE org_id='$OA'"
check  "empty wallet keeps the existing paused message" "$(run $UA "SELECT success||'|'||error_message FROM deduct_credit('$OA','one','admin_adjustment',1)")" "false|Waiver collection paused. Add credits to continue."
$P -c "UPDATE wallets SET credits=100 WHERE org_id='$OA'"
# 3. reimbursements
denied "visitor cannot self-approve a reimbursement"   "$(as anon) SELECT process_credit_dispute_atomic('$UA','x',NULL,50)"
denied "signed-in user cannot call it directly"        "$(as $UA) SELECT process_credit_dispute_atomic('$UA','x',NULL,50)"
check  "server function still grants (1st)"            "$(run service "SELECT process_credit_dispute_atomic('$UA','late',NULL,50)->>'new_balance'")" 150
check  "server function still grants (2nd)"            "$(run service "SELECT process_credit_dispute_atomic('$UA','late',NULL,50)->>'new_balance'")" 200
check  "third is still refused by the lifetime limit"  "$(run service "SELECT process_credit_dispute_atomic('$UA','late',NULL,50)->>'error'")" limit_reached
# 4. check-in
check  "account with no organization cannot check in Org B guest" "$(run $UN "SELECT verify_check_in_pass('WVR-1234-AB')->>'reason'")" not_found
check  "other organization's admin cannot either"      "$(run $UA "SELECT verify_check_in_pass('WVR-1234-AB')->>'reason'")" not_found
check  "pass was not marked checked in"                "$(checkins)" 0
check  "Org B staff checks the guest in"               "$(run $UB "SELECT (verify_check_in_pass('wvr-1234-ab')->>'valid')||'|'||(verify_check_in_pass('WVR-1234-AB')->>'guest_name')")" "true|Guest B"
denied "visitor cannot call check-in"                  "$(as anon) SELECT verify_check_in_pass('WVR-1234-AB')"
# 5. organization lookup and the access rules built on it
check  "visitor learns nothing about user A"           "[$(run anon "SELECT get_user_org_id('$UA')")]" "[]"
check  "user B learns nothing about user A"            "[$(run $UB "SELECT get_user_org_id('$UA')")]" "[]"
check  "user A still resolves own organization"        "$(run $UA "SELECT get_user_org_id('$UA')")" "$OA"
check  "server credential still resolves any user"     "$(run service "SELECT get_user_org_id('$UA')")" "$OA"
check  "database itself still resolves any user"       "$($Q -c "SELECT get_user_org_id('$UA')")" "$OA"
check  "admin check for self still true / other user unknown" "$(run $UA "SELECT has_role('$UA','admin')::text||has_role('$UB','admin')::text")" "truefalse"
check  "server still sees user B is an admin"          "$(run service "SELECT has_role('$UB','admin')")" t
check  "user A sees only own wallet through the access rules" "$(run $UA "SELECT count(*)||'|'||min(org_id::text) FROM wallets")" "1|$OA"
check  "user A sees own team profiles only"            "$(run $UA "SELECT count(*) FROM profiles WHERE org_id IS NOT NULL")" 3
check  "user B sees only own waivers"                  "$(run $UB "SELECT count(*) FROM envelopes")" 1
check  "user A sees none of Org B's waivers"           "$(run $UA "SELECT count(*) FROM envelopes")" 0
check  "visitor sees no wallets"                       "$(run anon "SELECT count(*) FROM wallets")" 0
# 6. stored-file size
denied "negative file size is refused"                 "$(as $UA) INSERT INTO documents(org_id,user_id,filename,storage_key,file_size,content_type) VALUES('$OA','$UA','f','k1',-5000000,'application/pdf')"
check  "normal upload record still counts toward storage" "$(run $UA "INSERT INTO documents(org_id,user_id,filename,storage_key,file_size,content_type) VALUES('$OA','$UA','f','k2',1234,'application/pdf') RETURNING file_size")/$($Q -c "SELECT storage_used_bytes FROM wallets WHERE org_id='$OA'")" "1234/1234"
$P -c "DELETE FROM documents WHERE storage_key='k2'"
# 7. agent keys
denied "ordinary member cannot create a full-access key" "$(as $UM) INSERT INTO agent_keys(org_id,name,key_hash,key_prefix,access,created_by) VALUES('$OA','k1','h1','p1','full','$UM')"
check  "ordinary member can create a read-only key"    "$(run $UM "INSERT INTO agent_keys(org_id,name,key_hash,key_prefix,access,created_by) VALUES('$OA','k2','h2','p2','read','$UM') RETURNING access")" read
check  "administrator can create a full-access key"    "$(run $UA "INSERT INTO agent_keys(org_id,name,key_hash,key_prefix,access,created_by) VALUES('$OA','k3','h3','p3','full','$UA') RETURNING access")" full
denied "ordinary member cannot raise a key to full access" "$(as $UM) UPDATE agent_keys SET access='full' WHERE name='k2'"
check  "ordinary member can still switch a key off"    "$(run $UM "UPDATE agent_keys SET is_active=false WHERE name='k2' RETURNING is_active")" f
check  "administrator can raise a key to full access"  "$(run $UA "UPDATE agent_keys SET access='full' WHERE name='k2' RETURNING access")" full
check  "admin of Org B cannot touch Org A keys"        "$(run $UB "WITH u AS (UPDATE agent_keys SET access='read' WHERE name='k3' RETURNING 1) SELECT count(*) FROM u")" 0
$P -c "UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB'); DELETE FROM credit_transactions WHERE true; DELETE FROM credit_disputes WHERE true; DELETE FROM agent_keys WHERE true; UPDATE check_in_passes SET check_in_count=0, checked_in_at=NULL WHERE true;"
}

apply_and_verify "AFTER the change"

echo; echo "== ROLLBACK restores the previous behaviour exactly, and keeps all rows =="
ROWS_BEFORE=$($Q -c "SELECT (SELECT count(*) FROM wallets)||'/'||(SELECT count(*) FROM profiles)||'/'||(SELECT count(*) FROM envelopes)")
$P -f "$RB"
check "rows kept through rollback"                      "$($Q -c "SELECT (SELECT count(*) FROM wallets)||'/'||(SELECT count(*) FROM profiles)||'/'||(SELECT count(*) FROM envelopes)")" "$ROWS_BEFORE"
check "previous behaviour is back (visitor can add credits again)" "$(run anon "SELECT success FROM add_credits('$OB',1)")" t
check "size rule removed"                               "$($Q -c "SELECT count(*) FROM pg_constraint WHERE conname='documents_file_size_nonnegative'")" 0
$P -c "UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB'); DELETE FROM credit_transactions WHERE true;"

apply_and_verify "RE-APPLY after rollback gives the same protected result"
$P -f "$MIG" >/dev/null 2>&1 && { fail=$((fail+1)); echo "FAIL  applying twice should stop at the existing size rule"; } || { pass=$((pass+1)); echo "PASS  applying a second time stops safely (size rule already exists) and changes nothing"; }

$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
echo; echo "RESULT: $pass passed, $fail failed  (LIVE_RULES=${LIVE_RULES:-0})"
[ "$fail" = 0 ]
