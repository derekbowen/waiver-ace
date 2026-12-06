#!/usr/bin/env bash
# Isolated proof for docs/zapier/migration-part1.sql + migration-part2.sql and rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema
# (tables, constraints, indexes, functions, triggers, row-level security, policies, grants).
# Never writes to the live database. Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && scripts/test-webhook-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-webhook-test; PORT=54331
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=150" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG1="$ROOT/docs/zapier/migration-part1.sql"; MIG2="$ROOT/docs/zapier/migration-part2.sql"; MIG3="$ROOT/docs/zapier/migration-part3.sql"
# LIVE_RULES=1 loads the live database's "no UPDATE or DELETE without WHERE" rule (safeupdate) into every API-role session.
# WITHOUT_PART3=1 leaves the correction out, to reproduce the fault it fixes.
SAFE=""; [ "${LIVE_RULES:-0}" = 1 ] && SAFE="LOAD 'safeupdate';"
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
RB="$ROOT/docs/zapier/rollback.sql"
# Stand-ins for the platform's HTTP, scheduler: they (there is deliberately no secret store - the change must not need one) only record what was asked of them.
$P <<'SQL'
CREATE SCHEMA net; CREATE TABLE net.calls (id bigserial PRIMARY KEY, url text, headers jsonb, at timestamptz DEFAULT now()); CREATE TABLE net.broken (yes boolean);
CREATE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}', body jsonb DEFAULT '{}') RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE i bigint; BEGIN IF EXISTS (SELECT 1 FROM net.broken) THEN RAISE EXCEPTION 'network down'; END IF;
INSERT INTO net.calls(url, headers) VALUES (url, headers) RETURNING id INTO i; RETURN i; END $$;
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text, active boolean NOT NULL DEFAULT true);
-- Same behaviour as the real one: fails for a timer that does not exist.
CREATE FUNCTION cron.alter_job(job_id bigint, schedule text DEFAULT NULL, command text DEFAULT NULL, database text DEFAULT NULL, username text DEFAULT NULL, active boolean DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN UPDATE cron.job j SET active = COALESCE(alter_job.active, j.active) WHERE j.jobid = alter_job.job_id; IF NOT FOUND THEN RAISE EXCEPTION 'could not find valid entry for job %', job_id; END IF; END $$;
SQL
$P -f "$SCHEMA" > $D/schema.log 2>&1 || { echo "Live schema copy failed to load:"; tail -5 $D/schema.log; exit 2; }
echo "Loaded live structure: $($Q -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r'") tables, $($Q -c "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal") triggers, $($Q -c "select count(*) from pg_policies where schemaname='public'") policies"
OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002
TVA=8a000000-0000-0000-0000-000000000001; TVB=8b000000-0000-0000-0000-000000000002
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('a1000000-0000-0000-0000-000000000001','admin-a@example.com'),('b1000000-0000-0000-0000-000000000001','admin-b@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B');
INSERT INTO profiles (user_id,org_id,email) VALUES ('a1000000-0000-0000-0000-000000000001','$OA','admin-a@example.com'),('b1000000-0000-0000-0000-000000000001','$OB','admin-b@example.com');
INSERT INTO user_roles (user_id,role,org_id) VALUES ('a1000000-0000-0000-0000-000000000001','admin','$OA'),('b1000000-0000-0000-0000-000000000001','admin','$OB');
INSERT INTO templates (id,org_id,name) VALUES ('7a000000-0000-0000-0000-000000000001','$OA','Kayak Waiver'),('7b000000-0000-0000-0000-000000000002','$OB','Waiver B');
INSERT INTO template_versions (id,template_id) VALUES ('$TVA','7a000000-0000-0000-0000-000000000001'),('$TVB','7b000000-0000-0000-0000-000000000002');
SQL
ANON="$SAFE SET ROLE anon;"; SVC="$SAFE SET ROLE service_role;"
# What happens on the live system outside the SQL files:
#  mktimers = the two timers are created with the platform scheduler (retry starts switched on), and the retry
#             timer's first run a minute later tells the database its number and tidies up.
#  tick     = what the worker does at the end of every run started by a timer.
#  runjob   = the platform fires a timer (only if it is switched on): the worker starts.
tick() { if [ "$1" = webhook-retry ]; then $P -c "$SVC SELECT webhook_set_retry_job($($Q -c "SELECT jobid FROM cron.job WHERE jobname='webhook-retry'"))" >/dev/null; fi; $P -c "$SVC SELECT webhook_settle_schedule()" >/dev/null; }
mktimers() { $P -c "INSERT INTO cron.job(jobname,schedule,command) VALUES ('webhook-watchdog','17 * * * *','POST webhook-dispatch'),('webhook-retry','* * * * *','POST webhook-dispatch') ON CONFLICT DO NOTHING"; tick webhook-retry; }
applysql() { $P -f "$MIG1"; $P -f "$MIG2"; [ "${WITHOUT_PART3:-0}" = 1 ] || $P -f "$MIG3"; }
apply() { applysql; mktimers; }
undo() { $P -f "$RB"; $P -c "DELETE FROM cron.job"; }
runjob() { [ "$($Q -c "SELECT count(*) FROM cron.job WHERE jobname='$1' AND active")" = 1 ] || return 0; $P -c "INSERT INTO net.calls(url,headers) VALUES ('timer:$1','{}')"; tick $1; }
ADMIN_A="$SAFE SET request.jwt.claim.sub='a1000000-0000-0000-0000-000000000001'; SET ROLE authenticated;"
mkenv() { $Q -F'|' -c "INSERT INTO envelopes (org_id,template_version_id,signer_email,signer_name,status,booking_id,is_group_waiver) VALUES ('${3:-$OA}','${4:-$TVA}','guest@example.com','Guest','$1','${2:-BK-1}',${5:-false}) RETURNING id, signing_token, coalesce(group_token,'')"; }
sign() { $Q -c "$ANON SELECT sign_envelope('$1','Guest Name','{\"signature\":\"x\"}'::jsonb)->>'success'"; }
events() { $Q -c "SELECT count(*) FROM webhook_events WHERE envelope_id='$1' ${2:+AND event_type='$2'}"; }
wallet() { $Q -c "SELECT credits FROM wallets WHERE org_id='${1:-$OA}'"; }
snap() { $Q -c "SELECT md5(string_agg(org_id::text||credits::text, ',' ORDER BY org_id)) || '/' || (SELECT count(*) FROM credit_transactions) FROM wallets"; }

# Baseline before the change: what one completed waiver costs today.
IFS='|' read E0 T0 _ <<<"$(mkenv sent BASE)"; W0=$(wallet); sign $T0 >/dev/null; COST_BEFORE=$(( W0 - $(wallet) ))
SNAP_BEFORE=$(snap)
apply
check "applying the change leaves every balance and the ledger alone" "$(snap)" "$SNAP_BEFORE"
check "no events invented for waivers that already existed" "$($Q -c "SELECT count(*) FROM webhook_events")" 0

echo "--- 1. Nobody listening: nothing is recorded, signing is unchanged"
IFS='|' read E1 T1 _ <<<"$(mkenv sent)"; W1=$(wallet)
check "signing works" "$(sign $T1)" true
check "…costs exactly what it cost before the change" "$(( W1 - $(wallet) ))" "$COST_BEFORE"
check "…no event stored when no one subscribed" "$(events $E1)" 0
check "…no worker start, once-a-minute retry paused; only the hourly check is running" "$($Q -c "SELECT (SELECT count(*) FROM net.calls)||'/'||(SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active)||'/'||(SELECT string_agg(jobname||' '||schedule, ',') FROM cron.job WHERE active)")" "0/0/webhook-watchdog 17 * * * *"

$P <<SQL
INSERT INTO webhook_endpoints (id,org_id,url,secret,events) VALUES
 ('e1000000-0000-0000-0000-000000000001','$OA','https://hooks.example.com/all','s1','{envelope.sent,envelope.viewed,envelope.completed,envelope.expired,envelope.canceled}'),
 ('e2000000-0000-0000-0000-000000000002','$OA','https://hooks.zapier.com/x','s2','{envelope.completed}'),
 ('e3000000-0000-0000-0000-000000000003','$OB','https://hooks.example.com/b','s3','{envelope.completed}');
SQL

echo "--- 2. Created is not sent"
IFS='|' read E2 T2 _ <<<"$(mkenv draft BK-2)"
check "creating a draft fires nothing" "$(events $E2)" 0
$P -c "UPDATE envelopes SET signer_name='Edited' WHERE id='$E2'"
check "editing a draft fires nothing" "$(events $E2)" 0
$P -c "UPDATE envelopes SET status='sent' WHERE id='$E2'"
check "sending the draft fires 'sent' once" "$(events $E2 envelope.sent)/$(events $E2)" "1/1"
$P -c "UPDATE envelopes SET status='sent', reminder_count=reminder_count+1 WHERE id='$E2'"
check "a reminder / re-save as sent does not fire again" "$(events $E2)" 1
IFS='|' read E3 T3 _ <<<"$(mkenv sent BK-3)"
check "API / Agent Access style (created already sent) fires 'sent' once" "$(events $E3 envelope.sent)" 1
check "…only the endpoint subscribed to 'sent' gets it" "$($Q -c "SELECT string_agg(right(webhook_endpoint_id::text,1), ',' ORDER BY 1) FROM webhook_deliveries WHERE envelope_id='$E3'")" 1
$Q -c "$ANON SELECT view_envelope('$T3')" >/dev/null; $Q -c "$ANON SELECT view_envelope('$T3')" >/dev/null
check "opening twice fires 'viewed' once" "$(events $E3 envelope.viewed)" 1
IFS='|' read EK TK _ <<<"$($Q -F'|' -c "INSERT INTO envelopes (org_id,template_version_id,signer_email,status) VALUES ('$OA','$TVA','kiosk@placeholder.local','sent') RETURNING id, signing_token, ''")"
check "a QR scan placeholder does not fire 'sent'" "$(events $EK)" 0

echo "--- 3. Completion: exactly one event"
W=$(wallet)
check "guest signs" "$(sign $T3)" true
check "…one 'completed' event" "$(events $E3 envelope.completed)" 1
check "…one delivery for each of the organization's two subscribed endpoints" "$($Q -c "SELECT count(*)||'/'||count(DISTINCT webhook_endpoint_id) FROM webhook_deliveries WHERE envelope_id='$E3' AND event_type='envelope.completed'")" "2/2"
check "…the other organization's endpoint gets nothing" "$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE webhook_endpoint_id='e3000000-0000-0000-0000-000000000003'")" 0
check "…signing still costs exactly what it did (billing unchanged)" "$(( W - $(wallet) ))" "$COST_BEFORE"
check "…payload carries what Zapier needs" "$($Q -c "SELECT concat_ws('|', payload->>'event', payload->>'id'=envelope_id::text, payload->>'status', payload->>'signer_name', payload->>'signer_email', payload->>'booking_id', payload->>'template_name', payload->>'signed_at' IS NOT NULL, payload->>'event_id'=id::text) FROM webhook_events WHERE envelope_id='$E3' AND event_type='envelope.completed'")" "envelope.completed|t|completed|Guest Name|guest@example.com|BK-3|Kayak Waiver|t|t"
check "signing again is refused" "$(sign $T3)" false
check "…and still one event" "$(events $E3 envelope.completed)" 1
$P -c "UPDATE envelopes SET status='completed', pdf_storage_key='x.pdf' WHERE id='$E3'"
check "later PDF finalisation does not fire again" "$(events $E3 envelope.completed)" 1
IFS='|' read E4 T4 _ <<<"$(mkenv sent BK-4)"
for i in $(seq 1 30); do sign $T4 >/dev/null 2>&1 & done; wait
check "30 simultaneous signing attempts -> one event" "$(events $E4 envelope.completed)" 1
check "…and two deliveries (one per endpoint)" "$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE envelope_id='$E4' AND event_type='envelope.completed'")" 2
IFS='|' read E5 T5 _ <<<"$(mkenv sent BK-5)"
for i in $(seq 1 30); do $Q -c "SELECT webhook_enqueue('$E5','envelope.expired','$E5:envelope.expired')" >/dev/null & done; wait
check "30 simultaneous captures of the same event -> one event, one delivery" "$(events $E5 envelope.expired)/$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE envelope_id='$E5' AND event_type='envelope.expired'")" "1/1"
$P -c "UPDATE envelopes SET status='canceled' WHERE id='$E5'"
check "canceling fires 'canceled' once" "$(events $E5 envelope.canceled)" 1
IFS='|' read EKQ TKQ _ <<<"$($Q -F'|' -c "INSERT INTO envelopes (org_id,template_version_id,signer_email,status) VALUES ('$OA','$TVA','kiosk@placeholder.local','sent') RETURNING id, signing_token, ''")"
$Q -c "$ANON SELECT sign_envelope('$TKQ','QR Guest','{\"signer_email\":\"QR@Example.com\"}'::jsonb)" >/dev/null
check "QR-sign completion fires once with the guest's own email" "$($Q -c "SELECT count(*)||'/'||max(payload->>'signer_email') FROM webhook_events WHERE envelope_id='$EKQ'")" "1/qr@example.com"

echo "--- 4. Group waivers: one event per person who signs"
IFS='|' read EG _ GT <<<"$(mkenv sent BK-G "$OA" "$TVA" true)"
gsign() { $Q -c "$ANON SELECT sign_group_waiver('$GT','$1','$2','AB','{\"signing_request_id\":\"$3\"}'::jsonb)->>'success'"; }
check "first family member signs" "$(gsign 'Ann Lee' 'Ann@Example.com' r1)" true
check "second family member signs" "$(gsign 'Bob Lee' '' r2)" true
check "the same submission retried" "$(gsign 'Ann Lee' 'Ann@Example.com' r1)" true
check "…two events, one per signer" "$(events $EG envelope.completed)" 2
check "…each names its own signer" "$($Q -c "SELECT string_agg(concat(payload->>'signer_name','/',coalesce(payload->>'signer_email','-'),'/',payload->>'waiver_id'='$EG','/',payload->>'id'<>'$EG'), ';' ORDER BY payload->>'signer_name') FROM webhook_events WHERE envelope_id='$EG' AND event_type='envelope.completed'")" "Ann Lee/ann@example.com/t/t;Bob Lee/-/t/t"

echo "--- 5. Delivery: claimed once, recorded once, retried safely"
check "signing asked the worker to start and did not touch the scheduler" "$($Q -c "SELECT (SELECT count(*)>0 FROM net.calls)||'/'||(SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active)")" "true/0"
$P -c "$SVC SELECT webhook_settle_schedule()"
check "the worker (not signing) switches on the once-a-minute retry while deliveries wait" "$($Q -c "SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active")" 1
PENDING=$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE state='pending'")
for i in $(seq 1 20); do $Q -c "$SVC SELECT delivery_id FROM webhook_claim_deliveries(50)" >> $D/claims & done; wait
check "20 workers claiming at once: every delivery handed out exactly once" "$(sort $D/claims | uniq -d | wc -l | tr -d ' ')/$(grep -c . $D/claims)" "0/$PENDING"
check "a second pass finds nothing to take while claims are held" "$($Q -c "$SVC SELECT count(*) FROM webhook_claim_deliveries(50)")" 0
D1=$(sed -n 1p $D/claims); D2=$(sed -n 2p $D/claims); D3=$(sed -n 3p $D/claims); D4=$(sed -n 4p $D/claims)
fin() { $Q -c "$SVC SELECT webhook_finish_delivery('$1',$2,$3,'$4')"; }
check "success is recorded" "$(fin $D1 1 200 ok)" delivered
check "…recording it a second time is ignored" "$(fin $D1 1 500 late)" stale
check "…and it stays delivered" "$($Q -c "SELECT state||'/'||response_status FROM webhook_deliveries WHERE id='$D1'")" "delivered/200"
check "a delivered event is never handed out again" "$($Q -c "UPDATE webhook_deliveries SET claimed_until=NULL WHERE id='$D1'; $SVC SELECT count(*) FROM webhook_claim_deliveries(50) WHERE delivery_id='$D1'")" 0
check "a server error schedules a retry" "$(fin $D2 1 500 boom)" retry
check "…one minute later, not immediately" "$($Q -c "SELECT state||'/'||(next_attempt_at > now()+interval '50 seconds')||'/'||(claimed_until IS NULL) FROM webhook_deliveries WHERE id='$D2'")" "pending/true/true"
$P -c "UPDATE webhook_deliveries SET next_attempt_at=now() WHERE id='$D2'"
check "the retry is handed out with the next attempt number" "$($Q -c "$SVC SELECT attempt FROM webhook_claim_deliveries(50) WHERE delivery_id='$D2'")" 2
check "the overtaken first attempt cannot overwrite it" "$(fin $D2 1 200 late)" stale
for a in 2 3 4 5; do fin $D2 $a 503 down >/dev/null; $P -c "UPDATE webhook_deliveries SET next_attempt_at=now() WHERE id='$D2'"; $Q -c "$SVC SELECT 1 FROM webhook_claim_deliveries(50) WHERE delivery_id='$D2'" >/dev/null; done
check "after six failed attempts it stops and is marked failed" "$(fin $D2 6 503 down)/$($Q -c "SELECT state FROM webhook_deliveries WHERE id='$D2'")" "failed/failed"
EP3=$($Q -c "SELECT webhook_endpoint_id FROM webhook_deliveries WHERE id='$D3'")
check "410 Gone (Zap deleted) stops retrying" "$(fin $D3 1 410 gone)" failed
check "…and switches that endpoint off" "$($Q -c "SELECT is_active FROM webhook_endpoints WHERE id='$EP3'")" f
$P -c "UPDATE webhook_endpoints SET is_active=true WHERE id='$EP3'"
$P -c "UPDATE webhook_deliveries SET claimed_until=now()-interval '1 second' WHERE id='$D4'"
check "a worker that died mid-send: its delivery is taken over after the lease" "$($Q -c "$SVC SELECT attempt FROM webhook_claim_deliveries(50) WHERE delivery_id='$D4'")" 2
check "…the dead worker's late result is discarded" "$(fin $D4 1 200 zombie)" stale
check "…the new owner's result counts" "$(fin $D4 2 200 ok)" delivered
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending'"; $P -c "$SVC SELECT webhook_settle_schedule()"
check "once everything is delivered the once-a-minute retry pauses itself" "$($Q -c "SELECT count(*) FILTER (WHERE jobname='webhook-retry' AND active)||'/'||count(*) FILTER (WHERE jobname='webhook-watchdog' AND active) FROM cron.job")" "0/1"

echo "--- 6. Notifications can never block signing"
$P -c "INSERT INTO net.broken VALUES (true)"
IFS='|' read E6 T6 _ <<<"$(mkenv sent BK-6)"
check "network stand-in down: guest still signs" "$(sign $T6)" true
check "…the event is still queued, and nothing has started the worker" "$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE envelope_id='$E6' AND event_type='envelope.completed' AND state='pending'")/$($Q -c "SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active")" "2/0"
$P -c "DELETE FROM net.broken"
calls() { $Q -c "SELECT count(*) FROM net.calls"; }
C=$(calls); runjob webhook-watchdog
check "the lost start is recovered by the hourly check: worker started, once-a-minute retry on" "$(( $(calls) - C ))/$($Q -c "SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active")" "1/1"
$P -c "ALTER TABLE webhook_events RENAME TO webhook_events_gone"
IFS='|' read E7 T7 _ <<<"$(mkenv sent BK-7)"; W=$(wallet)
check "event storage broken outright: guest still signs" "$(sign $T7 2>/dev/null)" true
check "…waiver is completed and charged as normal" "$($Q -c "SELECT status FROM envelopes WHERE id='$E7'")/$(( W - $(wallet) ))" "completed/$COST_BEFORE"
$P -c "ALTER TABLE webhook_events_gone RENAME TO webhook_events"

echo "--- 7. Signing never waits on the scheduler"
check "the signing-path routines contain no scheduler access and no shared lock" "$($Q -c "SELECT string_agg(proname||'='||(prosrc ~* 'cron\.|advisory|settle_schedule|queue_dispatch'), ',' ORDER BY proname) FROM pg_proc WHERE proname IN ('webhook_enqueue','webhook_on_envelope_change','webhook_on_group_signature')")" "webhook_enqueue=false,webhook_on_envelope_change=false,webhook_on_group_signature=false"
ms() { date +%s%3N; }
timed_sign() { local t0=$(ms) r; r=$($Q -c "SET statement_timeout='${2:-3s}'; $ANON SELECT sign_envelope('$1','Guest Name','{\"signature\":\"x\"}'::jsonb)->>'success'" 2>/dev/null || echo blocked); echo "$r/$(( ($(ms) - t0) < ${3:-1500} ))"; }
# (a) Another session holds the scheduler's lock and has the scheduler table locked for 6 seconds.
$Q -c "BEGIN; SELECT pg_advisory_xact_lock(7700000000000002); LOCK TABLE cron.job IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(6); COMMIT" >/dev/null 2>&1 &
sleep 1; IFS='|' read E71 T71 _ <<<"$(mkenv sent BK-71)"; J=$($Q -c "SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND granted")
check "scheduler locked by another session: guest signs straight away (under 1.5 s)" "$(timed_sign $T71)" "true/1"
check "…and the event is queued" "$(events $E71 envelope.completed)/$J" "1/1"
wait
# (b) Guest 1's signature is still being saved (transaction open 5 seconds) when guest 2 of another business signs.
IFS='|' read E72 T72 _ <<<"$(mkenv sent BK-72)"; IFS='|' read E73 T73 _ <<<"$(mkenv sent BK-73 "$OB" "$TVB")"
$Q -c "$ANON BEGIN; SELECT sign_envelope('$T72','Guest One','{\"signature\":\"x\"}'::jsonb); SELECT pg_sleep(5); COMMIT" >/dev/null 2>&1 &
sleep 1
check "a slow signature at one business does not hold up a guest at another" "$(timed_sign $T73)" "true/1"
wait
check "…both are completed, one event each" "$($Q -c "SELECT string_agg(status::text, ',') FROM envelopes WHERE id IN ('$E72','$E73')")/$(events $E72 envelope.completed)/$(events $E73 envelope.completed)" "completed,completed/1/1"
# (c) The worker tidying the schedule at the same moment does not wait either.
$Q -c "BEGIN; SELECT pg_advisory_xact_lock(7700000000000002); SELECT pg_sleep(4); COMMIT" >/dev/null 2>&1 &
sleep 1; T0=$(ms); $P -c "$SVC SELECT webhook_settle_schedule()"; check "schedule tidy-up skips instead of waiting when another session is doing it" "$(( ($(ms) - T0) < 1500 ))" 1; wait
# (d) Worst case: the event store itself is locked (for example by maintenance) for 7 seconds.
IFS='|' read E74 T74 _ <<<"$(mkenv sent BK-74)"; W=$(wallet)
$Q -c "BEGIN; LOCK TABLE webhook_events IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(7); COMMIT" >/dev/null 2>&1 &
sleep 1
check "event store locked: the signature goes through after at most 2 seconds, not 7" "$(timed_sign $T74 6s 3500)" "true/1"
check "…waiver completed and charged as normal; that one notification is skipped" "$($Q -c "SELECT status FROM envelopes WHERE id='$E74'")/$(( W - $(wallet) ))/$(events $E74 envelope.completed)" "completed/$COST_BEFORE/0"
wait

echo "--- 8. The receiver got it but its answer was lost: no second event, no second Zap run"
$P -c "CREATE TABLE test_posts (n bigserial, endpoint uuid, event_id uuid, body_md5 text); CREATE TABLE test_processed (endpoint uuid, event_id uuid, PRIMARY KEY (endpoint, event_id))"
G=e1000000-0000-0000-0000-000000000001; Z=e2000000-0000-0000-0000-000000000002
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending'"
IFS='|' read EL TL _ <<<"$(mkenv sent BK-L)"; sign $TL >/dev/null
EVL=$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$EL' AND event_type='envelope.completed'")
dlv() { $Q -c "SELECT id FROM webhook_deliveries WHERE event_id='$1' AND webhook_endpoint_id='$2'"; }
DG=$(dlv $EVL $G); DZ=$(dlv $EVL $Z)
# the worker sends: the receiver stores the post, and processes an event id only the first time it sees it
claim() { $Q -F'|' -c "$SVC SELECT delivery_id, attempt, event_id, md5(payload::text) FROM webhook_claim_deliveries(50)" >> $D/batch; }
post() { grep "^$1|" $D/batch | tail -1 | while IFS='|' read d a e m; do
  $P -c "INSERT INTO test_posts (endpoint,event_id,body_md5) VALUES ('$2','$e','$m'); INSERT INTO test_processed VALUES ('$2','$e') ON CONFLICT DO NOTHING"; echo "$a"; done; }
claim
check "ordinary receiver: first send reaches it" "$(post $DG $G)" 1
check "…its answer never arrives, so the attempt is recorded as unanswered and retried later" "$(fin $DG 1 0 'timed out')" retry
$P -c "UPDATE webhook_deliveries SET next_attempt_at=now() WHERE id='$DG'"; claim
check "…the retry is the second attempt of the same delivery" "$(post $DG $G)" 2
check "…still one event and one delivery row (no second copy was created)" "$(events $EL envelope.completed)/$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE event_id='$EVL' AND webhook_endpoint_id='$G'")" "1/1"
check "…both sends carried the same event id and a byte-identical body" "$($Q -c "SELECT count(*)||'/'||count(DISTINCT event_id)||'/'||count(DISTINCT body_md5) FROM test_posts WHERE endpoint='$G'")" "2/1/1"
check "…a receiver that checks the event id processes it once" "$($Q -c "SELECT count(*) FROM test_processed WHERE endpoint='$G'")" 1
check "…and the delivery closes once" "$(fin $DG 2 200 ok)/$($Q -c "SELECT state FROM webhook_deliveries WHERE id='$DG'")" "delivered/delivered"
confirm() { $Q -c "$SVC SELECT webhook_confirm_receipt('${3:-$OA}','${2:-$Z}','$1')"; }
check "Zapier: first send reaches it" "$(post $DZ $Z)" 1
check "…the Zapier app confirms receipt before running the Zap: first time" "$(confirm $EVL)" first
check "…that confirmation closes the delivery, although our worker never got an answer" "$($Q -c "SELECT state||'/'||(received_at IS NOT NULL)||'/'||(next_attempt_at IS NULL) FROM webhook_deliveries WHERE id='$DZ'")" "delivered/true/true"
check "…the worker's late 'no answer' report is discarded" "$(fin $DZ 1 0 'timed out')" stale
check "…so it is never sent to Zapier a second time" "$($Q -c "UPDATE webhook_deliveries SET claimed_until=NULL WHERE id='$DZ'; $SVC SELECT count(*) FROM webhook_claim_deliveries(50) WHERE delivery_id='$DZ'")" 0
check "…and if a second copy did arrive, the Zapier app is told it is a repeat and does not run" "$(confirm $EVL)" repeat
# other order: the worker gives up waiting first, then Zapier's confirmation arrives
IFS='|' read EM TM _ <<<"$(mkenv sent BK-M)"; sign $TM >/dev/null
EVM=$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$EM' AND event_type='envelope.completed'"); DM=$(dlv $EVM $Z)
claim; post $DM $Z >/dev/null
check "Zapier, other order: worker records 'no answer' and plans a retry" "$(fin $DM 1 0 'timed out')" retry
check "…then the confirmation arrives: first" "$(confirm $EVM)" first
check "…and the planned retry is cancelled" "$($Q -c "UPDATE webhook_deliveries SET next_attempt_at=now() WHERE id='$DM' AND state='pending'; $SVC SELECT count(*) FROM webhook_claim_deliveries(50) WHERE delivery_id='$DM'")/$($Q -c "SELECT state FROM webhook_deliveries WHERE id='$DM'")" "0/delivered"
# retry was already on its way before the confirmation: two copies reach Zapier
IFS='|' read EN TN _ <<<"$(mkenv sent BK-N)"; sign $TN >/dev/null
EVN=$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$EN' AND event_type='envelope.completed'")
: > $D/confirms; for i in $(seq 1 30); do confirm $EVN >> $D/confirms & done; wait
check "30 copies confirmed at the same instant: exactly one runs the Zap" "$(grep -c first $D/confirms)/$(grep -c repeat $D/confirms)" "1/29"
# the worker did get the answer but died before recording it
IFS='|' read EP TP _ <<<"$(mkenv sent BK-P)"; sign $TP >/dev/null
EVP=$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$EP' AND event_type='envelope.completed'"); DP=$(dlv $EVP $Z)
claim; post $DP $Z >/dev/null; confirm $EVP >/dev/null
check "worker died after Zapier accepted: nothing is re-sent after its claim lapses" "$($Q -c "UPDATE webhook_deliveries SET claimed_until=now()-interval '1 second' WHERE id='$DP' AND state='pending'; $SVC SELECT count(*) FROM webhook_claim_deliveries(50) WHERE delivery_id='$DP'")" 0
check "another account's key cannot confirm (or learn about) this event" "$(confirm $EVN $Z $OB)/$(confirm $EVN e3000000-0000-0000-0000-000000000003 $OB)" "unknown/unknown"
check "an event id that does not exist is reported as unknown" "$(confirm 00000000-0000-0000-0000-000000000000)" unknown

echo "--- 9. Who can touch it"
denied "a guest cannot read events" "$ANON SELECT count(*) FROM webhook_events"
denied "a signed-in customer cannot read the event store directly" "$ADMIN_A SELECT count(*) FROM webhook_events"
denied "a signed-in customer cannot claim deliveries" "$ADMIN_A SELECT * FROM webhook_claim_deliveries(5)"
denied "a guest cannot record a delivery result" "$ANON SELECT webhook_finish_delivery('$D1',1,200,'x')"
denied "a signed-in customer cannot inject an event" "$ADMIN_A SELECT webhook_enqueue('$E1','envelope.completed','fake')"
denied "a guest cannot wake the worker" "$ANON SELECT webhook_wake()"
denied "a guest cannot read the wake token" "$ANON SELECT token FROM webhook_worker_token"
denied "a signed-in customer cannot read the wake token" "$ADMIN_A SELECT token FROM webhook_worker_token"
denied "the server key cannot read the wake token either" "$SVC SELECT token FROM webhook_worker_token"
denied "a guest cannot try wake tokens" "$ANON SELECT webhook_check_wake('x')"
denied "a signed-in customer cannot try wake tokens" "$ADMIN_A SELECT webhook_check_wake('x')"
denied "a second wake token cannot exist" "INSERT INTO webhook_worker_token (only_row) VALUES (false)"
TOK=$($Q -c "SELECT token FROM webhook_worker_token")
check "the wake token is one random 64-character value" "$($Q -c "SELECT count(*)||'/'||bool_and(token ~ '^[0-9a-f]{64}\$') FROM webhook_worker_token")" "1/true"
check "the worker's check says yes to the real token and no to a wrong, empty or missing one" "$($Q -c "$SVC SELECT webhook_check_wake('$TOK')||'/'||webhook_check_wake('${TOK%??}zz')||'/'||webhook_check_wake('')||'/'||webhook_check_wake(NULL)")" "true/false/false/false"
check "every start request carried the wake token and no system key" "$($Q -c "SELECT (count(*)>0)||'/'||bool_and(headers->>'X-Webhook-Wake'='$TOK')||'/'||bool_or(headers ? 'Authorization') FROM net.calls WHERE url LIKE 'https://%'")" "true/true/false"
check "the change never mentions the platform's secret store" "$(cat "$MIG1" "$MIG2" "$MIG3" "$RB" | grep -ci 'vault\|decrypted_secret\|service_role_key' || true)" 0
check "the change creates no timers and never reads the scheduler's tables" "$(cat "$MIG1" "$MIG2" "$MIG3" "$RB" | grep -ci 'cron\.schedule\|cron\.unschedule\|cron\.job' || true)" 0
check "no file mixes scheduler access with web requests (part 1 / part 2 / undo)" "$(grep -c 'net\.http_post' "$MIG1" || true)/$(grep -c 'cron\.' "$MIG2" || true)/$(grep -c 'net\.http_post' "$RB" || true)" "0/0/0"
denied "a guest cannot tell the database which timer to control" "$ANON SELECT webhook_set_retry_job(1)"
denied "a signed-in customer cannot tell the database which timer to control" "$ADMIN_A SELECT webhook_set_retry_job(1)"
JOB=$($Q -c "SELECT jobid FROM cron.job WHERE jobname='webhook-retry'")
$P -c "$SVC SELECT webhook_set_retry_job(999999)"; $P -c "$SVC SELECT webhook_settle_schedule()" 2>/dev/null
check "a retry timer number that no longer exists does not break the worker (and is not remembered as set)" "$($Q -c "SELECT retry_job_id||'/'||coalesce(retry_active::text,'unknown') FROM webhook_worker_token")" "999999/unknown"
tick webhook-retry
check "…the timer's next run corrects the number" "$($Q -c "SELECT retry_job_id=$JOB FROM webhook_worker_token")" t
denied "a signed-in customer cannot change the schedule" "$ADMIN_A SELECT webhook_settle_schedule()"
denied "a signed-in customer cannot confirm receipt directly (only through their API key)" "$ADMIN_A SELECT webhook_confirm_receipt('$OA','$Z','$EVL')"
check "an account admin sees only their own organization's deliveries" "$($Q -c "$ADMIN_A SELECT count(*) FILTER (WHERE webhook_endpoint_id='e3000000-0000-0000-0000-000000000003') FROM webhook_deliveries")" 0

echo "--- 10. Rollback, then re-apply: waiting deliveries resume by themselves"
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending'"
IFS='|' read ER TR _ <<<"$(mkenv sent BK-R)"; sign $TR >/dev/null
IFS='|' read ES TS _ <<<"$(mkenv sent BK-S)"; sign $TS >/dev/null
R1=$(dlv "$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$ER' AND event_type='envelope.completed'")" $G)
R2=$(dlv "$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$ER' AND event_type='envelope.completed'")" $Z)
R3=$(dlv "$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$ES' AND event_type='envelope.completed'")" $G)
R4=$(dlv "$($Q -c "SELECT id FROM webhook_events WHERE envelope_id='$ES' AND event_type='envelope.completed'")" $Z)
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending' AND event_type<>'envelope.completed'"
# R1, R4: waiting, due now. R2: between retries (next try in 1 hour). R3: a worker was mid-send when the rollback happened.
$P -c "UPDATE webhook_deliveries SET attempt=2, next_attempt_at=now()+interval '1 hour' WHERE id='$R2'; UPDATE webhook_deliveries SET attempt=1, claimed_until=now()+interval '2 minutes' WHERE id='$R3'"
$P -c "$SVC SELECT webhook_settle_schedule()"
WAITING="SELECT count(*)||'/'||md5(string_agg(id::text||attempt::text||state, ',' ORDER BY id)) FROM webhook_deliveries WHERE state='pending'"
PEND_BEFORE=$($Q -c "$WAITING")
EV_BEFORE=$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events"); SNAP=$(snap)
$P -f "$RB"
check "rollback keeps the event history" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events")" "$EV_BEFORE"
check "rollback keeps the four waiting deliveries exactly as they were" "$($Q -c "$WAITING")" "$PEND_BEFORE"
check "rollback leaves balances and ledger alone" "$(snap)" "$SNAP"
check "rollback pauses the once-a-minute retry and removes both triggers" "$($Q -c "SELECT (SELECT count(*) FROM cron.job WHERE jobname='webhook-retry' AND active)||'/'||(SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'webhook_capture%')")" "0/0"
IFS='|' read E8 T8 _ <<<"$(mkenv sent BK-8)"
check "after rollback guests still sign" "$(sign $T8)" true
check "…and nothing is captured or delivered (paused)" "$(events $E8)" 0
denied "after rollback the worker's claim fails, so it sends nothing" "$SVC SELECT * FROM webhook_claim_deliveries(5)"
denied "after rollback the wake check is gone, so the worker refuses every wake" "$SVC SELECT webhook_check_wake('$TOK')"
$P -c "$SVC SELECT webhook_finish_delivery('$R3',1,200,'ok')" >/dev/null 2>&1 || true   # the mid-send worker cannot record its result
$P -c "DELETE FROM cron.job"   # the two timers are deleted with the platform scheduler
C=$(calls); EVC=$($Q -c "SELECT count(*) FROM webhook_events")
apply 2>/dev/null
check "re-apply makes a fresh wake token; the old one is refused" "$($Q -c "$SVC SELECT webhook_check_wake('$TOK')")/$($Q -c "SELECT count(*) FROM webhook_worker_token WHERE token<>'$TOK'")" "f/1"
check "re-apply keeps the history and creates no event" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events")" "$EV_BEFORE"
check "re-apply by itself (no new waiver): worker started, once-a-minute retry on, hourly check back" "$(( $(calls) - C ))/$($Q -c "SELECT string_agg(jobname, ',' ORDER BY jobname) FROM cron.job WHERE active")" "1/webhook-retry,webhook-watchdog"
check "…the worker is handed the two deliveries that were due, each once" "$($Q -c "$SVC SELECT string_agg(delivery_id::text, ',' ORDER BY delivery_id) FROM webhook_claim_deliveries(50)")" "$(printf '%s\n%s\n' $R1 $R4 | sort | paste -sd, -)"
check "…and they are delivered" "$(fin $R1 1 200 ok)/$(fin $R4 1 200 ok)" "delivered/delivered"
check "…the one between retries keeps its place (attempt 2, not restarted, not early)" "$($Q -c "SELECT attempt||'/'||state||'/'||(next_attempt_at > now()+interval '50 minutes') FROM webhook_deliveries WHERE id='$R2'")" "2/pending/true"
$P -c "UPDATE webhook_deliveries SET next_attempt_at=now() WHERE id='$R2'; UPDATE webhook_deliveries SET claimed_until=now()-interval '1 second' WHERE id='$R3'"
C=$(calls); runjob webhook-retry
check "…when its time comes the once-a-minute check starts the worker" "$(( $(calls) - C ))" 1
check "…the interrupted one is re-sent as attempt 2 with the same event id, the retry as attempt 3" "$($Q -c "$SVC SELECT string_agg(attempt::text, ',' ORDER BY attempt) FROM webhook_claim_deliveries(50)")/$($Q -c "SELECT count(DISTINCT event_id) FROM webhook_deliveries WHERE id='$R3'")" "2,3/1"
check "…both finish" "$(fin $R3 2 200 ok)/$(fin $R2 3 200 ok)" "delivered/delivered"
runjob webhook-retry
check "…and with nothing left waiting the once-a-minute retry pauses itself" "$($Q -c "SELECT string_agg(jobname, ',' ORDER BY jobname) FROM cron.job WHERE active")" "webhook-watchdog"
$P -c "UPDATE envelopes SET status='completed' WHERE id='$E3'; UPDATE envelopes SET status='sent' WHERE id='$E4'; UPDATE envelopes SET status='completed' WHERE id='$E4'" 2>/dev/null || true
check "re-apply: a waiver already announced is not announced again" "$(events $E3 envelope.completed)/$(events $E4 envelope.completed)" "1/1"
IFS='|' read E9 T9 _ <<<"$(mkenv sent BK-9)"; sign $T9 >/dev/null
check "re-apply: new completions are captured again" "$(events $E9 envelope.completed)" 1
# Re-apply while the network is down: nothing is lost, the schedule takes over.
undo; $P -c "INSERT INTO net.broken VALUES (true)"; apply 2>/dev/null
check "re-apply with the network down still succeeds and switches the retry schedule on" "$($Q -c "SELECT string_agg(jobname, ',' ORDER BY jobname) FROM cron.job WHERE active")" "webhook-retry,webhook-watchdog"
$P -c "DELETE FROM net.broken"; C=$(calls); runjob webhook-retry
check "…and the next once-a-minute check starts the worker" "$(( $(calls) - C ))" 1
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending'"
# Re-apply with nothing waiting: stays quiet.
undo; C=$(calls); EVC=$($Q -c "SELECT count(*) FROM webhook_events"); apply 2>/dev/null
check "re-apply with nothing waiting: no worker start, once-a-minute retry paused" "$(( $(calls) - C ))/$($Q -c "SELECT string_agg(jobname, ',' ORDER BY jobname) FROM cron.job WHERE active")" "0/webhook-watchdog"
TOK2=$($Q -c "SELECT token FROM webhook_worker_token")
applysql 2>/dev/null
check "running the change a second time keeps the same wake token" "$($Q -c "SELECT token='$TOK2' FROM webhook_worker_token")" t
check "running the change a second time alters nothing" "$($Q -c "SELECT count(*) FROM webhook_events")/$($Q -c "SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'webhook_capture%'")/$($Q -c "SELECT count(*) FROM cron.job WHERE active")" "$EVC/2/1"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed"
[ "$fail" = 0 ]
