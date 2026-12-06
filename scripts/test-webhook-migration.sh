#!/usr/bin/env bash
# Isolated proof for docs/zapier/migration.sql and rollback.sql.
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
MIG="$ROOT/docs/zapier/migration.sql"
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
# Stand-ins for the platform's HTTP, scheduler and secret store: they only record what was asked of them.
$P <<'SQL'
CREATE SCHEMA net; CREATE TABLE net.calls (id bigserial PRIMARY KEY, url text, at timestamptz DEFAULT now()); CREATE TABLE net.broken (yes boolean);
CREATE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}', body jsonb DEFAULT '{}') RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE i bigint; BEGIN IF EXISTS (SELECT 1 FROM net.broken) THEN RAISE EXCEPTION 'network down'; END IF;
INSERT INTO net.calls(url) VALUES (url) RETURNING id INTO i; RETURN i; END $$;
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job(jobname,schedule,command) VALUES (n,s,c) ON CONFLICT (jobname) DO UPDATE SET schedule=excluded.schedule RETURNING jobid $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname=n RETURNING true $$;
CREATE SCHEMA vault; CREATE VIEW vault.decrypted_secrets AS SELECT 'email_queue_service_role_key'::text AS name, 'test-key'::text AS decrypted_secret;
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
ANON="SET ROLE anon;"; SVC="SET ROLE service_role;"
ADMIN_A="SET request.jwt.claim.sub='a1000000-0000-0000-0000-000000000001'; SET ROLE authenticated;"
mkenv() { $Q -F'|' -c "INSERT INTO envelopes (org_id,template_version_id,signer_email,signer_name,status,booking_id,is_group_waiver) VALUES ('${3:-$OA}','${4:-$TVA}','guest@example.com','Guest','$1','${2:-BK-1}',${5:-false}) RETURNING id, signing_token, coalesce(group_token,'')"; }
sign() { $Q -c "$ANON SELECT sign_envelope('$1','Guest Name','{\"signature\":\"x\"}'::jsonb)->>'success'"; }
events() { $Q -c "SELECT count(*) FROM webhook_events WHERE envelope_id='$1' ${2:+AND event_type='$2'}"; }
wallet() { $Q -c "SELECT credits FROM wallets WHERE org_id='${1:-$OA}'"; }
snap() { $Q -c "SELECT md5(string_agg(org_id::text||credits::text, ',' ORDER BY org_id)) || '/' || (SELECT count(*) FROM credit_transactions) FROM wallets"; }

# Baseline before the change: what one completed waiver costs today.
IFS='|' read E0 T0 _ <<<"$(mkenv sent BASE)"; W0=$(wallet); sign $T0 >/dev/null; COST_BEFORE=$(( W0 - $(wallet) ))
SNAP_BEFORE=$(snap)
$P -f "$MIG"
check "applying the change leaves every balance and the ledger alone" "$(snap)" "$SNAP_BEFORE"
check "no events invented for waivers that already existed" "$($Q -c "SELECT count(*) FROM webhook_events")" 0

echo "--- 1. Nobody listening: nothing is recorded, signing is unchanged"
IFS='|' read E1 T1 _ <<<"$(mkenv sent)"; W1=$(wallet)
check "signing works" "$(sign $T1)" true
check "…costs exactly what it cost before the change" "$(( W1 - $(wallet) ))" "$COST_BEFORE"
check "…no event stored when no one subscribed" "$(events $E1)" 0
check "…no worker wake-up, no retry schedule" "$($Q -c "SELECT (SELECT count(*) FROM net.calls)||'/'||(SELECT count(*) FROM cron.job)")" "0/0"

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
check "the worker was woken and the safety-net schedule is armed" "$($Q -c "SELECT (SELECT count(*)>0 FROM net.calls)||'/'||(SELECT count(*) FROM cron.job WHERE jobname='webhook-retry')")" "true/1"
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
$P -c "UPDATE webhook_deliveries SET state='delivered' WHERE state='pending'"; $P -c "SELECT webhook_queue_dispatch()"
check "once everything is delivered the safety-net schedule removes itself" "$($Q -c "SELECT count(*) FROM cron.job")" 0

echo "--- 6. Notifications can never block signing"
$P -c "INSERT INTO net.broken VALUES (true)"
IFS='|' read E6 T6 _ <<<"$(mkenv sent BK-6)"
check "network stand-in down: guest still signs" "$(sign $T6)" true
check "…the event is still queued for the safety net to deliver" "$($Q -c "SELECT count(*) FROM webhook_deliveries WHERE envelope_id='$E6' AND event_type='envelope.completed' AND state='pending'")/$($Q -c "SELECT count(*) FROM cron.job")" "2/1"
$P -c "DELETE FROM net.broken"
$P -c "ALTER TABLE webhook_events RENAME TO webhook_events_gone"
IFS='|' read E7 T7 _ <<<"$(mkenv sent BK-7)"; W=$(wallet)
check "event storage broken outright: guest still signs" "$(sign $T7 2>/dev/null)" true
check "…waiver is completed and charged as normal" "$($Q -c "SELECT status FROM envelopes WHERE id='$E7'")/$(( W - $(wallet) ))" "completed/$COST_BEFORE"
$P -c "ALTER TABLE webhook_events_gone RENAME TO webhook_events"

echo "--- 7. Who can touch it"
denied "a guest cannot read events" "$ANON SELECT count(*) FROM webhook_events"
denied "a signed-in customer cannot read the event store directly" "$ADMIN_A SELECT count(*) FROM webhook_events"
denied "a signed-in customer cannot claim deliveries" "$ADMIN_A SELECT * FROM webhook_claim_deliveries(5)"
denied "a guest cannot record a delivery result" "$ANON SELECT webhook_finish_delivery('$D1',1,200,'x')"
denied "a signed-in customer cannot inject an event" "$ADMIN_A SELECT webhook_enqueue('$E1','envelope.completed','fake')"
denied "a guest cannot wake the worker" "$ANON SELECT webhook_wake()"
check "an account admin sees only their own organization's deliveries" "$($Q -c "$ADMIN_A SELECT count(*) FILTER (WHERE webhook_endpoint_id='e3000000-0000-0000-0000-000000000003') FROM webhook_deliveries")" 0

echo "--- 8. Rollback and re-apply"
EV_BEFORE=$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events"); SNAP=$(snap)
$P -f "$RB"
check "rollback keeps the event history" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events")" "$EV_BEFORE"
check "rollback leaves balances and ledger alone" "$(snap)" "$SNAP"
check "rollback removes the schedule and both triggers" "$($Q -c "SELECT (SELECT count(*) FROM cron.job)||'/'||(SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'webhook_capture%')")" "0/0"
IFS='|' read E8 T8 _ <<<"$(mkenv sent BK-8)"
check "after rollback guests still sign" "$(sign $T8)" true
check "…and nothing is captured or delivered (paused)" "$(events $E8)" 0
denied "after rollback the worker's claim fails, so it sends nothing" "$SVC SELECT * FROM webhook_claim_deliveries(5)"
$P -f "$MIG" 2>/dev/null
check "re-apply keeps the history" "$($Q -c "SELECT count(*)||'/'||md5(string_agg(dedupe_key, ',' ORDER BY dedupe_key)) FROM webhook_events")" "$EV_BEFORE"
$P -c "UPDATE envelopes SET status='completed' WHERE id='$E3'; UPDATE envelopes SET status='sent' WHERE id='$E4'; UPDATE envelopes SET status='completed' WHERE id='$E4'" 2>/dev/null || true
check "re-apply: a waiver already announced is not announced again" "$(events $E3 envelope.completed)/$(events $E4 envelope.completed)" "1/1"
IFS='|' read E9 T9 _ <<<"$(mkenv sent BK-9)"; sign $T9 >/dev/null
check "re-apply: new completions are captured again" "$(events $E9 envelope.completed)" 1
$P -f "$MIG" 2>/dev/null
check "running the change a second time alters nothing" "$($Q -c "SELECT count(*) FROM webhook_events")/$($Q -c "SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'webhook_capture%'")" "$(( ${EV_BEFORE%%/*} + 2 ))/2"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed"
[ "$fail" = 0 ]
