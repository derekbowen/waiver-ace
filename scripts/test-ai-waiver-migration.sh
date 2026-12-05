#!/usr/bin/env bash
# Isolated proof for docs/ai-waiver/migration.sql and rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema
# (tables, constraints, indexes, functions, triggers, row-level security, policies, grants).
# Never writes to the live database. Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && scripts/test-ai-waiver-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-ai-waiver-test; PORT=54331
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=150" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG="$ROOT/docs/ai-waiver/migration.sql"; RB="$ROOT/docs/ai-waiver/rollback.sql"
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

OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002; OC=c0000000-0000-0000-0000-000000000003
UA=a1000000-0000-0000-0000-000000000001; UB=b1000000-0000-0000-0000-000000000001; UC=c1000000-0000-0000-0000-000000000001
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('$UA','a@example.com'),('$UB','b@example.com'),('$UC','c@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B'),('$OC','Org C');   -- live trigger creates each wallet
INSERT INTO profiles (user_id,org_id,email) VALUES ('$UA','$OA','a@example.com'),('$UB','$OB','b@example.com'),('$UC','$OC','c@example.com');
UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB'); UPDATE wallets SET credits=5 WHERE org_id='$OC';
SQL
LEDGER_BEFORE=$($Q -c "SELECT count(*) FROM credit_transactions")
$P -f "$MIG"
SVC="SET ROLE service_role;"
bal() { $Q -c "SELECT credits FROM wallets WHERE org_id='$1'"; }
begin() { $Q -c "$SVC SELECT begin_ai_waiver_generation('$1','$2','$3',20)->>'${4:-outcome}'"; }
finish() { $Q -c "$SVC SELECT finish_ai_waiver_generation('$1',$2,'{\"name\":\"x\"}')->>'${3:-outcome}'"; }
id() { printf '%08d-0000-0000-0000-000000000000' "$1"; }
ledger() { $Q -c "SELECT count(*)||'/'||coalesce(sum(credits_delta),0) FROM credit_transactions WHERE org_id='$1' AND type='$2'"; }

echo "--- 1. First generation is free, exactly once"
check "new table adds no ledger rows" "$($Q -c "SELECT count(*) FROM credit_transactions")" "$LEDGER_BEFORE"
check "first generation starts" "$(begin $(id 1) $OA $UA)" started
check "…and is free" "$($Q -c "SELECT is_free||'/'||credits_charged FROM ai_waiver_generations WHERE id='$(id 1)'")" "true/0"
check "…balance untouched" "$(bal $OA)" 100
check "finishing it records the result" "$(finish $(id 1) true)" completed
check "second generation costs 20 credits" "$(begin $(id 2) $OA $UA credits_charged)" 20
check "…balance is 80" "$(bal $OA)" 80
check "…one ledger charge of -20" "$(ledger $OA ai_waiver_generation)" "1/-20"
finish $(id 2) true >/dev/null
for i in $(seq 1 40); do $Q -c "$SVC SELECT begin_ai_waiver_generation('$(printf '%08d-0000-0000-0000-00000000000b' $i)','$OB','$UB',20)->>'is_free'" >> $D/free & done; wait
check "40 simultaneous first requests (different ids) -> free ones granted" "$(grep -c true $D/free)" 1
check "…free rows stored" "$($Q -c "SELECT count(*) FROM ai_waiver_generations WHERE org_id='$OB' AND is_free")" 1
check "…1 free + 5 paid started, the rest refused for lack of credits" "$($Q -c "SELECT count(*) FROM ai_waiver_generations WHERE org_id='$OB'")" 6
check "…wallet is exactly 100 - 5 x 20, never negative" "$(bal $OB)" 0

echo "--- 2. Retries and double-clicks never charge twice"
$P -c "UPDATE wallets SET credits=100 WHERE org_id='$OA'"
for i in $(seq 1 30); do begin $(id 3) $OA $UA >> $D/dup & done; wait
check "30 simultaneous copies of one request" "$(sort $D/dup | uniq -c | tr -s ' ' | tr '\n' ';')" " 29 duplicate; 1 started;"
check "…one charge" "$($Q -c "SELECT count(*) FROM credit_transactions WHERE reference_id='$(id 3)'")" 1
check "…balance dropped by 20 once" "$(bal $OA)" 80
check "a retry while it is running reports 'started'" "$(begin $(id 3) $OA $UA status)" started
finish $(id 3) true >/dev/null
check "a retry after it finished hands back the saved waiver" "$(begin $(id 3) $OA $UA status)/$($Q -c "$SVC SELECT begin_ai_waiver_generation('$(id 3)','$OA','$UA',20)->'result'->>'name'")" "completed/x"
check "…still one charge" "$(bal $OA)" 80
check "the ledger refuses a second charge row for one request" "$($Q -c "INSERT INTO credit_transactions(org_id,type,credits_delta,balance_after,reference_id) VALUES('$OA','ai_waiver_generation',-20,0,'$(id 3)')" 2>&1 | grep -c 'duplicate key')" 1

echo "--- 3. A failed generation never keeps credits"
begin $(id 4) $OA $UA >/dev/null
check "paid generation charged" "$(bal $OA)" 60
check "failure reported -> credits returned" "$(finish $(id 4) false refunded)" 20
check "…balance restored" "$(bal $OA)" 80
check "…one refund row of +20" "$($Q -c "SELECT count(*)||'/'||sum(credits_delta) FROM credit_transactions WHERE reference_id='$(id 4)' AND type='ai_waiver_refund'")" "1/20"
check "reporting the failure again does nothing" "$(finish $(id 4) false)" already_failed
check "a late success cannot revive a refunded request" "$(finish $(id 4) true)" already_failed
check "…balance still 80" "$(bal $OA)" 80
begin $(id 5) $OA $UA >/dev/null
for i in $(seq 1 20); do finish $(id 5) false >> $D/fin & done; wait
check "20 simultaneous failure reports -> one refund" "$(sort $D/fin | uniq -c | tr -s ' ' | tr '\n' ';')/$(bal $OA)" " 19 already_failed; 1 failed;/80"
check "a failed free attempt gives the free generation back" "$(begin $(id 6) $OC $UC is_free)/$(finish $(id 6) false)/$(begin $(id 7) $OC $UC is_free)" "true/failed/true"
finish $(id 7) true >/dev/null
check "not enough credits: refused" "$(begin $(id 8) $OC $UC)" insufficient_credits
check "…nothing charged, nothing recorded" "$(bal $OC)/$($Q -c "SELECT count(*) FROM ai_waiver_generations WHERE id='$(id 8)'")" "5/0"

echo "--- 4. A generation that never reports back"
begin $(id 9) $OA $UA >/dev/null
check "charged while running" "$(bal $OA)" 60
$P -c "UPDATE ai_waiver_generations SET created_at=now()-interval '11 minutes' WHERE id='$(id 9)'"
check "the next request on the account releases it" "$(begin $(id 10) $OA $UA)/$($Q -c "SELECT status FROM ai_waiver_generations WHERE id='$(id 9)'")" "started/failed"
check "…its 20 credits came back (80) and the new one was charged (60)" "$(bal $OA)" 60
check "…a late success from the stalled one is ignored" "$(finish $(id 9) true)" already_failed
finish $(id 10) true >/dev/null

echo "--- 5. Accounts are separate and customers cannot call this directly"
check "a user cannot generate for another account" "$(begin $(id 11) $OA $UB)" forbidden
check "another account cannot reuse a request id" "$(begin $(id 3) $OB $UB)" forbidden
denied "signed-in customers cannot call the charge routine" "SET ROLE authenticated; SELECT begin_ai_waiver_generation('$(id 12)','$OA','$UA',20)"
denied "signed-in customers cannot call the finish routine" "SET ROLE authenticated; SELECT finish_ai_waiver_generation('$(id 3)',false,NULL)"
denied "visitors cannot call the charge routine" "SET ROLE anon; SELECT begin_ai_waiver_generation('$(id 12)','$OA','$UA',20)"
denied "signed-in customers cannot read generation records" "SET ROLE authenticated; SELECT * FROM ai_waiver_generations"
denied "visitors cannot read generation records" "SET ROLE anon; SELECT * FROM ai_waiver_generations"
denied "a zero or negative price is refused" "$SVC SELECT begin_ai_waiver_generation('$(id 12)','$OA','$UA',0)"

echo "--- 6. Request limit"
$P -c "UPDATE wallets SET credits=1000 WHERE org_id='$OA'"
for i in $(seq 20 40); do begin $(id $i) $OA $UA >> $D/rate; done
check "no more than 10 generations per account per hour" "$($Q -c "SELECT count(*) FROM ai_waiver_generations WHERE org_id='$OA' AND created_at>now()-interval '1 hour'")" 10
check "…further requests are turned away" "$(tail -1 $D/rate)" rate_limited
B=$(bal $OA); begin $(id 50) $OA $UA >/dev/null
check "…and are not charged" "$(bal $OA)" "$B"

echo "--- 7. Books balance and existing billing is untouched"
check "every wallet equals its starting credits plus its AI ledger rows" "$($Q -c "SELECT count(*) FROM wallets w WHERE w.credits <> (CASE w.org_id WHEN '$OA' THEN 1000 WHEN '$OB' THEN 100 ELSE 5 END) + coalesce((SELECT sum(credits_delta) FROM credit_transactions t WHERE t.org_id=w.org_id AND t.type LIKE 'ai_waiver%' AND (w.org_id<>'$OA' OR t.created_at >= (SELECT min(created_at) FROM ai_waiver_generations WHERE id='$(id 20)'))),0)")" 0
check "no other kind of ledger row was written" "$($Q -c "SELECT count(*) FROM credit_transactions WHERE type NOT LIKE 'ai_waiver%'")" "$LEDGER_BEFORE"
check "the existing QR charge still refuses an empty wallet" "$($Q -c "$SVC SELECT success||'/'||new_balance FROM deduct_credit('$OB','qr-test','waiver_deduction',5,'QR sign')")" "false/0"
$P -c "UPDATE wallets SET credits=50 WHERE org_id='$OB'"
check "…and deducts as before when there are credits" "$($Q -c "$SVC SELECT success||'/'||new_balance FROM deduct_credit('$OB','qr-test','waiver_deduction',5,'QR sign')")" "true/45"

echo "--- 8. Switching off and back on"
ROWS=$($Q -c "SELECT count(*)||'/'||md5(string_agg(id::text||status||credits_charged, ',' ORDER BY id)) FROM ai_waiver_generations")
WAL=$($Q -c "SELECT md5(string_agg(org_id::text||credits, ',' ORDER BY org_id)) FROM wallets")
$P -f "$RB"
denied "after switching off, nothing can be charged" "$SVC SELECT begin_ai_waiver_generation('$(id 60)','$OB','$UB',20)"
check "switching off keeps every generation record" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(id::text||status||credits_charged, ',' ORDER BY id)) FROM ai_waiver_generations")" "$ROWS"
check "switching off leaves balances alone" "$($Q -c "SELECT md5(string_agg(org_id::text||credits, ',' ORDER BY org_id)) FROM wallets")" "$WAL"
$P -f "$MIG" 2>/dev/null
check "switched back on: history intact" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(id::text||status||credits_charged, ',' ORDER BY id)) FROM ai_waiver_generations")" "$ROWS"
check "switched back on: an account that used its free one is charged" "$(begin $(id 61) $OB $UB is_free)/$(bal $OB)" "false/25"
check "switched back on: an old request id is still a duplicate" "$(begin $(id 3) $OA $UA)" duplicate
$P -f "$MIG" 2>/dev/null
check "running the migration again changes nothing" "$($Q -c "SELECT count(*) FROM ai_waiver_generations")" "$(( ${ROWS%%/*} + 1 ))"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed"
[ "$fail" = 0 ]
