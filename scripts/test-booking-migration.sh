#!/usr/bin/env bash
# Isolated proof for docs/integrations/booking-connections-migration.sql and -rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema
# (tables, constraints, indexes, functions, triggers, row-level security, policies, grants).
# Never writes to the live database. Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && scripts/test-booking-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-booking-test; PORT=54329
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=150" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG="$ROOT/docs/integrations/booking-connections-migration.sql"
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1 (= $2)"; else fail=$((fail+1)); echo "FAIL  $1: expected $3, got $2"; fi; }
denied() { if out=$($Q -c "$2" 2>&1); then fail=$((fail+1)); echo "FAIL  $1: was allowed"; else pass=$((pass+1)); echo "PASS  $1 (denied)"; fi; }

# --- Platform pieces the public schema depends on, then the live structure itself ---
$P <<'SQL'
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb, created_at timestamptz DEFAULT now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
GRANT USAGE ON SCHEMA auth, extensions, public TO anon, authenticated, service_role;
ALTER DATABASE postgres SET search_path = public, extensions;
-- Same default privileges as the live database: new tables and functions are open unless revoked.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
SQL
$P -f "$SCHEMA" > $D/schema.log 2>&1 || { echo "Live schema copy failed to load:"; tail -5 $D/schema.log; exit 2; }
echo "Loaded live structure: $($Q -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r'") tables, $($Q -c "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal") triggers, $($Q -c "select count(*) from pg_policies where schemaname='public'") policies"

OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('a1000000-0000-0000-0000-000000000001','admin-a@example.com'),('a2000000-0000-0000-0000-000000000002','staff-a@example.com'),('b1000000-0000-0000-0000-000000000001','admin-b@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B');   -- live trigger creates each wallet
INSERT INTO profiles (user_id,org_id,email) VALUES ('a1000000-0000-0000-0000-000000000001','$OA','admin-a@example.com'),('a2000000-0000-0000-0000-000000000002','$OA','staff-a@example.com'),('b1000000-0000-0000-0000-000000000001','$OB','admin-b@example.com');
INSERT INTO user_roles (user_id,role,org_id) VALUES ('a1000000-0000-0000-0000-000000000001','admin','$OA'),('a2000000-0000-0000-0000-000000000002','host','$OA'),('b1000000-0000-0000-0000-000000000001','admin','$OB');
INSERT INTO templates (id,org_id,name) VALUES ('7a000000-0000-0000-0000-000000000001','$OA','Waiver A'),('7b000000-0000-0000-0000-000000000002','$OB','Waiver B');
INSERT INTO template_versions (id,template_id) VALUES ('8a000000-0000-0000-0000-000000000001','7a000000-0000-0000-0000-000000000001'),('8b000000-0000-0000-0000-000000000002','7b000000-0000-0000-0000-000000000002');
INSERT INTO marketplace_integrations (id,org_id,platform) VALUES ('1a000000-0000-0000-0000-000000000001','$OA','hostaway'),('1b000000-0000-0000-0000-000000000002','$OB','hostaway');
INSERT INTO envelopes (org_id,template_version_id,signer_email,status) SELECT '$OA','8a000000-0000-0000-0000-000000000001','old@example.com','completed' FROM generate_series(1,5);
SQL
WALLET_BEFORE=$($Q -c "SELECT string_agg(org_id::text||':'||credits, ',' ORDER BY org_id) FROM wallets")
$P -f "$MIG"
A="'1a000000-0000-0000-0000-000000000001','$OA','hostaway'"
B="'1b000000-0000-0000-0000-000000000002','$OB','hostaway'"
SVC="SET ROLE service_role;"
TV="'8a000000-0000-0000-0000-000000000001'"
mk() { echo "create_integration_waiver('$1',$2,${3:-$TV},'guest@example.com','Guest',NULL,NULL,NULL,1,'{\"customer_name\":\"Guest\"}')"; }
claim() { $Q -F'|' -c "$SVC SELECT booking_id,action,attempt FROM claim_integration_booking($A,'$1')"; }
stale() { $P -c "UPDATE integration_bookings SET claimed_at=now()-interval '3 minutes' WHERE reservation_id='$1' AND org_id='$OA'"; }
waivers() { $Q -c "SELECT count(*) FROM envelopes WHERE booking_id='$1' AND org_id='$OA'"; }
state() { $Q -c "SELECT state FROM integration_bookings WHERE reservation_id='$1' AND org_id='$OA'"; }
# One worker = one booking notice, exactly as the handler does it: claim, create-and-link, record.
WORKER="$SVC DO \$\$ DECLARE c record; w record; BEGIN
  SELECT * INTO c FROM public.claim_integration_booking($A,'R-100');
  IF c.action='create' THEN
    SELECT * INTO w FROM public.$(mk "' || c.booking_id || '" "' || c.attempt || '" | sed "s/' || c.booking_id || '/' || 'X' || '/") LIMIT 0;
  END IF; END \$\$;"
WORKER="$SVC DO \$\$ DECLARE c record; BEGIN
  SELECT * INTO c FROM public.claim_integration_booking($A,'R-100');
  IF c.action='create' THEN
    PERFORM * FROM public.create_integration_waiver(c.booking_id,c.attempt,$TV,'guest@example.com','Guest',NULL,NULL,NULL,1,'{}');
    PERFORM pg_sleep(0.2);
    PERFORM public.finish_integration_booking(c.booking_id,c.attempt,'sent',NULL);
  END IF; END \$\$;"

echo "--- 1. Simultaneous notices for one organization + provider + reservation"
for i in $(seq 1 60); do $P -c "$WORKER" & done; wait
check "60 simultaneous notices -> waivers created" "$(waivers R-100)" 1
check "60 simultaneous notices -> booking records" "$($Q -c "SELECT count(*) FROM integration_bookings WHERE reservation_id='R-100'")" 1
check "a later repeat is recognised as a duplicate" "$(claim R-100 | cut -d'|' -f2)" duplicate
check "same reservation number in another organization is separate" "$($Q -c "$SVC SELECT action FROM claim_integration_booking($B,'R-100')")" create
check "same reservation number on another provider is separate" "$($Q -c "$SVC SELECT action FROM claim_integration_booking('1a000000-0000-0000-0000-000000000001','$OA','guesty','R-100')")" create
IFS='|' read BID _ ATT <<<"$(claim R-150)"
for i in $(seq 1 40); do $Q -c "$SVC SELECT outcome FROM $(mk $BID $ATT)" >> $D/r150 & done; wait
check "40 simultaneous create calls by the current owner -> waivers inserted" "$(waivers R-150)" 1
check "…one 'created', the rest handed the same waiver" "$(sort $D/r150 | uniq -c | tr -s ' ' | tr '\n' ';')" " 1 created; 39 existing;"
check "live trigger still zeroes the creation charge (billing rule unchanged)" "$($Q -c "SELECT credits_charged||'/'||completion_credit_cost FROM envelopes WHERE booking_id='R-150'")" "0/1"

echo "--- 2. Crash recovery"
claim R-200 >/dev/null
check "crash right after claiming: an immediate repeat waits" "$(claim R-200 | cut -d'|' -f2)" in_progress
stale R-200
IFS='|' read BID ACT ATT <<<"$(claim R-200)"
check "crash right after claiming: a later repeat takes over" "$ACT/$ATT" "create/2"
$Q -c "$SVC SELECT outcome FROM $(mk $BID $ATT)" >/dev/null
check "…and creates exactly one waiver, one booking record" "$(waivers R-200)/$($Q -c "SELECT count(*) FROM integration_bookings WHERE reservation_id='R-200' AND org_id='$OA'")" "1/1"
IFS='|' read BID _ ATT <<<"$(claim R-300)"
$Q -c "$SVC SELECT outcome FROM $(mk $BID $ATT)" >/dev/null   # waiver created and linked atomically, then the worker died
stale R-300
IFS='|' read _ ACT ATT <<<"$(claim R-300)"
check "crash after creating the waiver: repeat only re-sends" "$ACT" resend
check "…a create call by the new owner returns the existing waiver" "$($Q -c "$SVC SELECT outcome FROM $(mk $BID $ATT)")" existing
check "…so the reservation still has exactly one waiver" "$(waivers R-300)" 1
$Q -c "$SVC SELECT finish_integration_booking('$BID',$ATT,'send_failed','provider down')" >/dev/null
IFS='|' read _ ACT ATT <<<"$(claim R-300)"
check "failed email: repeat re-sends the same waiver" "$ACT" resend
$Q -c "$SVC SELECT finish_integration_booking('$BID',$ATT,'sent',NULL)" >/dev/null
check "after a successful send: repeat does nothing" "$(claim R-300 | cut -d'|' -f2)" duplicate
check "no waiver can exist without its booking link" "$($Q -c "SELECT count(*) FROM envelopes e WHERE e.payload ? 'integration_booking_id' AND NOT EXISTS (SELECT 1 FROM integration_bookings b WHERE b.envelope_id=e.id)")" 0

echo "--- 3. Worker A is overtaken after the two-minute timeout, then resumes"
# 3a. A claims, stalls before creating. B takes over and is mid-flight. A resumes first.
IFS='|' read BID _ A_ATT <<<"$(claim R-400)"; stale R-400
IFS='|' read _ ACT B_ATT <<<"$(claim R-400)"
check "B takes over with a newer ownership number" "$ACT/$A_ATT->$B_ATT" "create/1->2"
check "A resumes and tries to create: refused" "$($Q -c "$SVC SELECT outcome FROM $(mk $BID $A_ATT)")" stale
check "…nothing was inserted by A" "$(waivers R-400)" 0
check "B creates the waiver" "$($Q -c "$SVC SELECT outcome FROM $(mk $BID $B_ATT)")" created
check "A tries again after B created: still refused" "$($Q -c "$SVC SELECT outcome FROM $(mk $BID $A_ATT)")" stale
check "A tries to record a failure over B's work: discarded" "$($Q -c "$SVC SELECT finish_integration_booking('$BID',$A_ATT,'failed','A crashed')")" f
check "…B's claim is untouched" "$(state R-400)" claimed
check "B records the send" "$($Q -c "$SVC SELECT finish_integration_booking('$BID',$B_ATT,'sent',NULL)")" t
check "A tries to overwrite B's finished result: discarded" "$($Q -c "$SVC SELECT finish_integration_booking('$BID',$A_ATT,'send_failed','late')")" f
check "…result is still B's" "$(state R-400)/$($Q -c "SELECT coalesce(last_error,'-') FROM integration_bookings WHERE id='$BID'")" "sent/-"
check "one waiver for the reservation" "$(waivers R-400)" 1
# 3b. A and B race to create at the same instant, 30 times each.
IFS='|' read BID _ A_ATT <<<"$(claim R-500)"; stale R-500
IFS='|' read _ _ B_ATT <<<"$(claim R-500)"
for i in $(seq 1 30); do $Q -c "$SVC SELECT 'A:'||outcome FROM $(mk $BID $A_ATT)" >> $D/r500 & $Q -c "$SVC SELECT 'B:'||outcome FROM $(mk $BID $B_ATT)" >> $D/r500 & done; wait
check "A and B creating at the same instant -> waivers inserted" "$(waivers R-500)" 1
check "…every A call refused, B created once" "$(sort $D/r500 | uniq -c | tr -s ' ' | tr '\n' ';')" " 30 A:stale; 1 B:created; 29 B:existing;"
# 3c. A created the waiver, stalled before sending. B takes over. A resumes.
IFS='|' read BID _ A_ATT <<<"$(claim R-600)"
$Q -c "$SVC SELECT outcome FROM $(mk $BID $A_ATT)" >/dev/null; stale R-600
IFS='|' read _ ACT B_ATT <<<"$(claim R-600)"
check "A created then stalled: B is told to re-send that waiver" "$ACT" resend
check "A resumes and records 'sent' with its old number: discarded" "$($Q -c "$SVC SELECT finish_integration_booking('$BID',$A_ATT,'sent',NULL)")" f
check "B records its own result" "$($Q -c "$SVC SELECT finish_integration_booking('$BID',$B_ATT,'sent',NULL)")" t
check "one waiver for the reservation" "$(waivers R-600)" 1
check "a waiver for another organization's template is refused" "$($Q -c "$SVC SELECT outcome FROM $(mk "$($Q -c "$SVC SELECT booking_id FROM claim_integration_booking($A,'R-700')")" 1 "'8b000000-0000-0000-0000-000000000002'")" 2>&1 | grep -c 'does not belong')" 1
check "wallet balances untouched by all of the above" "$($Q -c "SELECT string_agg(org_id::text||':'||credits, ',' ORDER BY org_id) FROM wallets")" "$WALLET_BEFORE"

echo "--- 4. Who can do what (live roles, grants and policies)"
ADMIN_A="SET ROLE authenticated; SET request.jwt.claim.sub='a1000000-0000-0000-0000-000000000001';"
STAFF_A="SET ROLE authenticated; SET request.jwt.claim.sub='a2000000-0000-0000-0000-000000000002';"
$P -c "INSERT INTO integration_status (integration_id,org_id,last_error) VALUES ('1a000000-0000-0000-0000-000000000001','$OA','x'),('1b000000-0000-0000-0000-000000000002','$OB','y');
       INSERT INTO integration_secrets (integration_id,org_id,credentials) VALUES ('1a000000-0000-0000-0000-000000000001','$OA','{\"k\":\"s\"}')"
for who in "signed-in customer|$ADMIN_A" "visitor|SET ROLE anon;"; do n=${who%%|*}; r=${who#*|}
  denied "$n cannot claim a booking" "$r SELECT * FROM claim_integration_booking($A,'R-900')"
  denied "$n cannot create a waiver through the routine" "$r SELECT * FROM $(mk $BID 1)"
  denied "$n cannot record a booking result" "$r SELECT finish_integration_booking('$BID',1,'sent',NULL)"
done
denied "customer cannot add a booking record" "$ADMIN_A INSERT INTO integration_bookings (org_id,platform,reservation_id) VALUES ('$OA','hostaway','R-901')"
denied "customer cannot edit a booking record" "$ADMIN_A UPDATE integration_bookings SET state='sent'"
denied "customer cannot delete booking records" "$ADMIN_A DELETE FROM integration_bookings"
denied "customer cannot write status" "$ADMIN_A UPDATE integration_status SET auth_verified_at=now()"
denied "customer cannot add status" "$ADMIN_A INSERT INTO integration_status (integration_id,org_id) VALUES ('1a000000-0000-0000-0000-000000000001','$OA')"
denied "customer cannot read provider secrets" "$ADMIN_A SELECT * FROM integration_secrets"
denied "visitor cannot read booking records" "SET ROLE anon; SELECT * FROM integration_bookings"
denied "visitor cannot read status" "SET ROLE anon; SELECT * FROM integration_status"
check "admin sees only their organization's status" "$($Q -c "$ADMIN_A SELECT string_agg(last_error,',') FROM integration_status")" x
check "admin sees no other organization's booking records" "$($Q -c "$ADMIN_A SELECT count(*) FROM integration_bookings WHERE org_id<>'$OA'")" 0
check "admin sees their own booking records" "$($Q -c "$ADMIN_A SELECT (count(*)>0)::text FROM integration_bookings")" true
check "non-admin staff see no booking records" "$($Q -c "$STAFF_A SELECT count(*) FROM integration_bookings")" 0
check "non-admin staff see no status" "$($Q -c "$STAFF_A SELECT count(*) FROM integration_status")" 0
check "admin can still save their own connection (existing live policy)" "$($Q -c "$ADMIN_A UPDATE marketplace_integrations SET is_active=false WHERE org_id='$OA' RETURNING 'ok'")" ok
check "admin cannot touch another organization's connection" "$($Q -c "$ADMIN_A UPDATE marketplace_integrations SET is_active=false WHERE org_id='$OB' RETURNING 'ok'" | wc -l | tr -d ' ')" 0
denied "second connection for the same organization + platform is refused" "INSERT INTO marketplace_integrations (org_id,platform) VALUES ('$OA','hostaway')"

echo "--- 5. Rollback, then re-apply with the same script"
snap_env() { $Q -c "SELECT count(*)||':'||md5(string_agg(id::text||status||payload::text||coalesce(booking_id,''),',' ORDER BY id)) FROM envelopes"; }
snap_book() { $Q -c "SELECT count(*)||':'||md5(string_agg(id::text||state||attempts||coalesce(envelope_id::text,''),',' ORDER BY id)) FROM $1"; }
ENV_BEFORE=$(snap_env); BOOK_BEFORE=$(snap_book integration_bookings); CONN_BEFORE=$($Q -c "SELECT count(*) FROM marketplace_integrations")
$P -f "$ROOT/docs/integrations/booking-connections-rollback.sql"
check "waivers unchanged by rollback" "$(snap_env)" "$ENV_BEFORE"
check "booking history preserved by rollback" "$(snap_book integration_bookings_archive)" "$BOOK_BEFORE"
check "connections unchanged by rollback" "$($Q -c "SELECT count(*) FROM marketplace_integrations")" "$CONN_BEFORE"
check "wallets unchanged by rollback" "$($Q -c "SELECT string_agg(org_id::text||':'||credits, ',' ORDER BY org_id) FROM wallets")" "$WALLET_BEFORE"
denied "customer cannot read the preserved history" "$ADMIN_A SELECT * FROM integration_bookings_archive"
denied "after rollback the handler's claim fails, so it creates nothing (processing stays paused)" "$SVC SELECT * FROM claim_integration_booking($A,'R-100')"
denied "after rollback the handler cannot create a waiver through the routine" "$SVC SELECT * FROM $(mk $BID 1)"
$P -f "$MIG" 2>/dev/null     # the unmodified migration file is the re-apply script
check "re-apply: history restored intact" "$(snap_book integration_bookings)" "$BOOK_BEFORE"
check "re-apply: the kept copy is gone (renamed back, not duplicated)" "$($Q -c "SELECT to_regclass('public.integration_bookings_archive') IS NULL")" t
check "re-apply: an already-sent reservation is still a duplicate" "$(claim R-100 | cut -d'|' -f2)" duplicate
check "re-apply: waivers still unchanged" "$(snap_env)" "$ENV_BEFORE"
check "re-apply: customers still cannot write booking records" "$($Q -c "$ADMIN_A UPDATE integration_bookings SET state='sent' RETURNING 1" 2>&1 | grep -c 'permission denied')" 1
check "re-apply: admin reads own records again" "$($Q -c "$ADMIN_A SELECT (count(*)>0)::text FROM integration_bookings")" true
$P -f "$MIG" 2>/dev/null     # running it twice is harmless
check "running the migration a second time changes nothing" "$(snap_book integration_bookings)" "$BOOK_BEFORE"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed"
[ "$fail" = 0 ]
