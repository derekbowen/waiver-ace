#!/usr/bin/env bash
# Isolated proof for docs/esign/migration.sql and rollback.sql.
# Boots a throwaway local Postgres loaded with a structure-only copy of the live public schema.
# Never writes to the live database. Usage: scripts/copy-live-schema.sh /tmp/live-schema.sql && scripts/test-esign-migration.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/live-schema.sql}"
[ -s "$SCHEMA" ] || { echo "Run scripts/copy-live-schema.sh first"; exit 2; }
grep -q "^pgtest:" /etc/passwd || echo "pgtest:x:65534:65534:pgtest:/tmp:/bin/sh" >> /etc/passwd
D=/tmp/pg-esign-test; PORT=54332
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN pg_ctl -D $D/data stop -m immediate >/dev/null 2>&1 || true
rm -rf $D; mkdir -p $D; chown 65534:65534 $D
$RUN initdb -D $D/data -U postgres -A trust >/dev/null
$RUN pg_ctl -D $D/data -o "-p $PORT -k $D -c listen_addresses='' -c max_connections=150" -l $D/log -w start >/dev/null
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
MIG="$ROOT/docs/esign/migration.sql"; RB="$ROOT/docs/esign/rollback.sql"
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "PASS  $1 (= $2)"; else fail=$((fail+1)); echo "FAIL  $1: expected $3, got $2"; fi; }
denied() { if out=$($Q -c "$2" 2>&1); then fail=$((fail+1)); echo "FAIL  $1: was allowed ($out)"; else pass=$((pass+1)); echo "PASS  $1 (denied)"; fi; }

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
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
SQL
$P -f "$SCHEMA" > $D/schema.log 2>&1 || { echo "Live schema copy failed to load:"; tail -5 $D/schema.log; exit 2; }
echo "Loaded live structure: $($Q -c "select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r'") tables, $($Q -c "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal") triggers, $($Q -c "select count(*) from pg_policies where schemaname='public'") policies"

OA=a0000000-0000-0000-0000-000000000001; OB=b0000000-0000-0000-0000-000000000002; OC=c0000000-0000-0000-0000-000000000003; OD=d0000000-0000-0000-0000-000000000004; OE=e0000000-0000-0000-0000-000000000005
UA=a1000000-0000-0000-0000-000000000001; UB=b1000000-0000-0000-0000-000000000001; UC=c1000000-0000-0000-0000-000000000001; UD=d1000000-0000-0000-0000-000000000001; UE=e1000000-0000-0000-0000-000000000001
$P <<SQL
INSERT INTO auth.users (id,email) VALUES ('$UA','a@example.com'),('$UB','b@example.com'),('$UC','c@example.com'),('$UD','d@example.com'),('$UE','e@example.com');
INSERT INTO organizations (id,name) VALUES ('$OA','Org A'),('$OB','Org B'),('$OC','Org C'),('$OD','Org D'),('$OE','Org E');   -- live trigger creates each wallet
INSERT INTO profiles (user_id,org_id,email) VALUES ('$UA','$OA','a@example.com'),('$UB','$OB','b@example.com'),('$UC','$OC','c@example.com'),('$UD','$OD','d@example.com'),('$UE','$OE','e@example.com');
UPDATE wallets SET credits=100 WHERE org_id IN ('$OA','$OB','$OD','$OE'); UPDATE wallets SET credits=5 WHERE org_id='$OC';
SQL
LEDGER_BEFORE=$($Q -c "SELECT count(*) FROM credit_transactions")
$P -f "$MIG"
check "applying the change writes no ledger rows" "$($Q -c "SELECT count(*) FROM credit_transactions")" "$LEDGER_BEFORE"
check "applying the change leaves every balance alone" "$($Q -c "SELECT string_agg(credits::text, ',' ORDER BY org_id) FROM wallets")" "100,100,5,100,100"
check "the feature starts switched off for everyone" "$($Q -c "SELECT count(*) FROM esign_settings WHERE enabled")" 0

# Test-only helpers (not part of the change): build a draft with n recipients, fetch a link, build a signer's answers.
$P <<'SQL'
CREATE FUNCTION t_data(p_req uuid, p_org uuid, p_n int, p_order text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('title', 'Rental agreement', 'signing_order', p_order,
    'source', jsonb_build_object('storage_key', p_org::text || '/' || p_req::text || '/source.pdf', 'sha256', repeat('a', 64), 'size', 1000,
       'pages', '[{"width":612,"height":792,"rotation":0},{"width":792,"height":612,"rotation":90}]'::jsonb),
    'recipients', (SELECT jsonb_agg(jsonb_build_object('id', md5(p_req::text || i)::uuid, 'name', 'Signer ' || i, 'email', 'Signer' || i || '@Example.com') ORDER BY i) FROM generate_series(1, p_n) i),
    'fields', (SELECT jsonb_agg(f) FROM generate_series(1, p_n) i, LATERAL (VALUES
       (jsonb_build_object('id', md5(p_req::text || i || 'sig')::uuid, 'recipient_id', md5(p_req::text || i)::uuid, 'page', 1, 'type', 'signature', 'x', 0.1, 'y', 0.1 * i, 'w', 0.3, 'h', 0.05, 'required', true)),
       (jsonb_build_object('id', md5(p_req::text || i || 'txt')::uuid, 'recipient_id', md5(p_req::text || i)::uuid, 'page', 2, 'type', 'text', 'x', 0.5, 'y', 0.1 * i, 'w', 0.3, 'h', 0.05, 'required', false)),
       (jsonb_build_object('id', md5(p_req::text || i || 'chk')::uuid, 'recipient_id', md5(p_req::text || i)::uuid, 'page', 2, 'type', 'checkbox', 'x', 0.1, 'y', 0.1 * i, 'w', 0.03, 'h', 0.03, 'required', true)),
       (jsonb_build_object('id', md5(p_req::text || i || 'dat')::uuid, 'recipient_id', md5(p_req::text || i)::uuid, 'page', 1, 'type', 'date_signed', 'x', 0.5, 'y', 0.1 * i, 'w', 0.2, 'h', 0.04, 'required', true))) v(f)))
$$;
CREATE FUNCTION t_tok(p_req uuid, i int) RETURNS uuid LANGUAGE sql AS $$ SELECT token FROM esign_recipient_tokens WHERE recipient_id = md5(p_req::text || i)::uuid $$;
CREATE FUNCTION t_vals(p_req uuid, i int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(md5(p_req::text || i || 'sig')::uuid::text, '{"kind":"typed","text":"Signer"}'::jsonb, md5(p_req::text || i || 'chk')::uuid::text, true,
                            md5(p_req::text || i || 'dat')::uuid::text, '1999-01-01') $$;
SQL
SVC="SET ROLE service_role;"
id() { printf '%08d-0000-0000-0000-000000000000' "$1"; }
bal() { $Q -c "SELECT credits FROM wallets WHERE org_id='$1'"; }
ledger() { $Q -c "SELECT count(*)||'/'||coalesce(sum(credits_delta),0) FROM credit_transactions WHERE org_id='$1' AND type='$2'"; }
draft() { $Q -c "$SVC SELECT esign_save_draft('$3','$2','$1', t_data('$1','$2',${4:-3},'${5:-parallel}'))->>'outcome'"; }   # req org user n order
send()  { $Q -c "$SVC SELECT esign_send('$3','$2','$1',5)->>'${4:-outcome}'"; }
sign()  { $Q -c "$SVC SELECT esign_recipient_sign(t_tok('$1',$2), t_vals('$1',$2), 'I agree to sign electronically', '203.0.113.9', 'test-agent')->>'${3:-outcome}'"; }
openl() { $Q -c "$SVC SELECT esign_recipient_open(t_tok('$1',$2), '203.0.113.9', 'test-agent')->>'${3:-outcome}'"; }
decline() { $Q -c "$SVC SELECT esign_recipient_decline(t_tok('$1',$2), 'Wrong document', '203.0.113.9', 'ua')->>'outcome'"; }
void()  { $Q -c "$SVC SELECT esign_void('$3','$2','$1','Sent by mistake')->>'outcome'"; }
status() { $Q -c "SELECT status||'/'||credits_held||'/'||credits_charged FROM esign_requests WHERE id='$1'"; }

echo "--- 1. Per-organization switch"
check "an organization that is not switched on cannot save a draft" "$(draft $(id 1) $OA $UA)" disabled
$P -c "INSERT INTO esign_settings (org_id, enabled) VALUES ('$OA',true),('$OB',true),('$OC',true),('$OE',true)"
check "…and cannot send (org D stays off)" "$(send $(id 1) $OD $UD)" disabled

echo "--- 2. Drafts are free and validated"
check "saving a draft works once switched on" "$(draft $(id 1) $OA $UA)" saved
check "…stores 3 recipients and 12 fields" "$($Q -c "SELECT (SELECT count(*) FROM esign_recipients WHERE request_id='$(id 1)')||'/'||(SELECT count(*) FROM esign_fields WHERE request_id='$(id 1)')")" "3/12"
check "…email addresses are stored trimmed and lowercase" "$($Q -c "SELECT email FROM esign_recipients WHERE request_id='$(id 1)' AND sign_order=1")" "signer1@example.com"
check "saving again replaces rather than duplicates" "$(draft $(id 1) $OA $UA 2)/$($Q -c "SELECT count(*) FROM esign_recipients WHERE request_id='$(id 1)'")" "saved/2"
draft $(id 1) $OA $UA 3 >/dev/null
check "changing only the title keeps recipients and fields" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 1)', '{\"title\":\"Lease\"}')->>'outcome'")/$($Q -c "SELECT title||'/'||(SELECT count(*) FROM esign_fields WHERE request_id='$(id 1)') FROM esign_requests WHERE id='$(id 1)'")" "saved/Lease/12"
check "replacing the document with a shorter one drops fields on pages that no longer exist" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 1)', jsonb_build_object('source', jsonb_set(t_data('$(id 1)','$OA',1,'parallel')->'source', '{pages}', '[{\"width\":612,\"height\":792,\"rotation\":0}]')))->>'outcome'")/$($Q -c "SELECT count(*) FROM esign_fields WHERE request_id='$(id 1)'")" "saved/6"
draft $(id 1) $OA $UA 3 >/dev/null
check "drafts cost nothing" "$(bal $OA)/$($Q -c "SELECT count(*) FROM credit_transactions")" "100/$LEDGER_BEFORE"
check "four recipients are refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', t_data('$(id 2)','$OA',4,'parallel'))->>'reason'")" too_many_recipients
check "a malformed email is refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', jsonb_set(t_data('$(id 2)','$OA',1,'parallel'), '{recipients,0,email}', '\"not-an-email\"'))->>'outcome'")" invalid
check "the same email twice is refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', jsonb_set(t_data('$(id 2)','$OA',2,'parallel'), '{recipients,1,email}', '\"SIGNER1@example.com\"'))->>'outcome'")" invalid
check "a field on a page the document lacks is refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', jsonb_set(t_data('$(id 2)','$OA',1,'parallel'), '{fields,0,page}', '3'))->>'outcome'")" invalid
check "a field outside the page is refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', jsonb_set(t_data('$(id 2)','$OA',1,'parallel'), '{fields,0,x}', '0.9'))->>'outcome'")" invalid
check "a field for someone who is not a recipient is refused" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', jsonb_set(t_data('$(id 2)','$OA',1,'parallel'), '{fields,0,recipient_id}', '\"$(id 999)\"'))->>'outcome'")" invalid
check "…and a refused save leaves nothing behind" "$($Q -c "SELECT count(*) FROM esign_requests WHERE id='$(id 2)'")" 0
check "another organization's document cannot be attached" "$($Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 2)', t_data('$(id 2)','$OB',1,'parallel'))->>'reason'")" source
check "another organization cannot overwrite the draft" "$(draft $(id 1) $OB $UB)" forbidden
check "a user cannot act for an organization they don't belong to" "$(draft $(id 2) $OA $UB)" forbidden
for i in $(seq 100 130); do draft $(id $i) $OE $UE 1 >> $D/drafts; done
check "no more than 25 unfinished drafts per organization" "$($Q -c "SELECT count(*) FROM esign_requests WHERE org_id='$OE' AND status='draft'")/$(tail -1 $D/drafts)" "25/draft_limit"
check "deleting a draft frees its slot" "$($Q -c "$SVC SELECT esign_delete_draft('$UE','$OE','$(id 100)')->>'outcome'")/$(draft $(id 131) $OE $UE 1)" "deleted/saved"

echo "--- 3. Sending holds 5 credits exactly once"
$Q -c "$SVC SELECT esign_save_draft('$UA','$OA','$(id 3)', t_data('$(id 3)','$OA',2,'parallel') #- '{fields,0}')" >/dev/null
check "a recipient without a signature field blocks sending" "$(send $(id 3) $OA $UA reason)/$(bal $OA)" "signature_fields/100"
check "sending holds 5 credits" "$(send $(id 1) $OA $UA)/$(bal $OA)" "sent/95"
check "…recorded as one hold in the ledger" "$(ledger $OA esign_hold)" "1/-5"
check "…request is awaiting signatures with 5 held, 0 charged" "$(status $(id 1))" "sent/5/0"
check "…every recipient gets a different private link" "$($Q -c "SELECT count(DISTINCT token) FROM esign_recipient_tokens WHERE request_id='$(id 1)'")" 3
check "sending again is recognised as a repeat" "$(send $(id 1) $OA $UA)/$(bal $OA)" "duplicate/95"
draft $(id 4) $OA $UA 2 >/dev/null
for i in $(seq 1 30); do send $(id 4) $OA $UA >> $D/send4 & done; wait
check "30 simultaneous sends of one request hold credits once" "$(grep -c '^sent$' $D/send4)/$(bal $OA)/$(ledger $OA esign_hold)" "1/90/2/-10"
draft $(id 5) $OC $UC 1 >/dev/null; draft $(id 6) $OC $UC 1 >/dev/null
(send $(id 5) $OC $UC >> $D/sendc &) ; (send $(id 6) $OC $UC >> $D/sendc &) ; sleep 1.5
check "two requests racing for the last 5 credits: only one is sent" "$(sort $D/sendc | tr '\n' ' ')" "insufficient_credits sent "
check "…and the balance never goes below zero" "$(bal $OC)" 0
check "held credits cannot be spent elsewhere (existing QR charge refuses)" "$($Q -c "$SVC SELECT success FROM deduct_credit('$OC','qr-x','waiver_deduction',5,'QR sign')")" "f"

echo "--- 4. A sent request is locked"
check "saving over a sent request is refused" "$(draft $(id 1) $OA $UA)" locked
check "deleting a sent request is refused" "$($Q -c "$SVC SELECT esign_delete_draft('$UA','$OA','$(id 1)')->>'outcome'")" locked
denied "field positions cannot be changed after sending" "$SVC UPDATE esign_fields SET x=0.2 WHERE request_id='$(id 1)'"
denied "fields cannot be added after sending" "$SVC INSERT INTO esign_fields (id,request_id,org_id,recipient_id,page,type,x,y,w,h) SELECT gen_random_uuid(),'$(id 1)','$OA',id,1,'text',0,0,0.1,0.1 FROM esign_recipients WHERE request_id='$(id 1)' LIMIT 1"
denied "fields cannot be removed after sending" "$SVC DELETE FROM esign_fields WHERE request_id='$(id 1)'"
denied "a recipient's email cannot be changed after sending" "$SVC UPDATE esign_recipients SET email='x@example.com' WHERE request_id='$(id 1)' AND sign_order=1"
denied "the document cannot be swapped after sending" "$SVC UPDATE esign_requests SET source_sha256=repeat('b',64) WHERE id='$(id 1)'"
denied "activity records cannot be edited" "$SVC UPDATE esign_events SET event_type='x' WHERE request_id='$(id 1)'"

echo "--- 5. Three recipients signing in any order"
check "an unknown link shows nothing" "$($Q -c "$SVC SELECT esign_recipient_open('$(id 777)','','')->>'outcome'")" not_found
check "a recipient's link opens the document" "$(openl $(id 1) 2)" ready
check "…and returns only that recipient's 4 fields" "$($Q -c "$SVC SELECT jsonb_array_length(esign_recipient_open(t_tok('$(id 1)',2),'','')->'fields')")" 4
check "…opening is recorded once" "$(openl $(id 1) 2 >/dev/null; $Q -c "SELECT count(*) FROM esign_events WHERE request_id='$(id 1)' AND event_type='viewed'")" 1
check "signing without the required fields is refused" "$($Q -c "$SVC SELECT esign_recipient_sign(t_tok('$(id 1)',2), '{}', 'I agree', '', '')->>'outcome'")" missing_fields
check "…naming the 2 fields still needed" "$($Q -c "$SVC SELECT jsonb_array_length(esign_recipient_sign(t_tok('$(id 1)',2), '{}', 'I agree', '', '')->'fields')")" 2
check "…and stores nothing" "$($Q -c "SELECT count(*) FROM esign_fields WHERE request_id='$(id 1)' AND value IS NOT NULL")" 0
check "signing without consent is refused" "$($Q -c "$SVC SELECT esign_recipient_sign(t_tok('$(id 1)',2), t_vals('$(id 1)',2), ' ', '', '')->>'outcome'")" consent_required
check "one recipient's fields cannot be filled through another's link" "$($Q -c "$SVC SELECT esign_recipient_sign(t_tok('$(id 1)',2), t_vals('$(id 1)',1), 'I agree', '', '')->>'outcome'")" missing_fields
check "second recipient signs first (any order)" "$(sign $(id 1) 2)/$(status $(id 1))" "signed/partially_signed/5/0"
check "…the consent wording and date are kept" "$($Q -c "SELECT consent_text||'/'||(signed_at IS NOT NULL) FROM esign_recipients WHERE id=md5('$(id 1)'||2)::uuid")" "I agree to sign electronically/true"
check "…the signed date is the server's, not the signer's" "$($Q -c "SELECT value #>> '{}' = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD') FROM esign_fields WHERE id=md5('$(id 1)'||2||'dat')::uuid")" t
check "signing twice changes nothing" "$(sign $(id 1) 2)" already_signed
denied "a signature cannot be altered afterwards" "$SVC UPDATE esign_recipients SET signed_at=now()+interval '1 day' WHERE id=md5('$(id 1)'||2)::uuid"
sign $(id 1) 1 >/dev/null
for i in $(seq 1 20); do sign $(id 1) 3 >> $D/last & done; wait
check "last signature sent 20 times at once completes the request once" "$(grep -c '^completed$' $D/last)/$($Q -c "SELECT count(*) FROM esign_events WHERE request_id='$(id 1)' AND event_type='completed'")" "1/1"
check "completion keeps the 5 held credits: charged 5, held 0" "$(status $(id 1))" "completed/0/5"
check "…with no second deduction and nothing returned" "$(bal $OA)/$(ledger $OA esign_release)" "90/0/0"
check "a completed request cannot be voided" "$(void $(id 1) $OA $UA)/$(bal $OA)" "unchanged/90"
denied "a completed request cannot be reopened" "$SVC UPDATE esign_requests SET status='sent' WHERE id='$(id 1)'"
denied "completed answers cannot be edited" "$SVC UPDATE esign_fields SET value='\"x\"' WHERE request_id='$(id 1)'"
check "the finished file is attached once" "$($Q -c "$SVC SELECT esign_finalize('$(id 1)','k1',repeat('c',64),10)->>'outcome'")" finalized
check "…a second file never replaces it" "$($Q -c "$SVC SELECT esign_finalize('$(id 1)','k2',repeat('d',64),10)->>'storage_key'")" k1
denied "…not even by a direct change" "$SVC UPDATE esign_requests SET final_storage_key='k3' WHERE id='$(id 1)'"
check "an unfinished request cannot receive a finished file" "$($Q -c "$SVC SELECT esign_finalize('$(id 4)','k',repeat('c',64),10)->>'outcome'")" not_completed

echo "--- 6. Signing in a set order"
draft $(id 7) $OB $UB 3 sequential >/dev/null
check "only the first recipient is invited at send" "$($Q -c "$SVC SELECT jsonb_array_length(esign_send('$UB','$OB','$(id 7)',5)->'notify')")" 1
check "the second recipient must wait" "$(openl $(id 7) 2)/$(sign $(id 7) 2)" "waiting/waiting"
check "…and cannot see the document yet" "$($Q -c "$SVC SELECT esign_recipient_open(t_tok('$(id 7)',2),'','') ? 'source_storage_key'")" f
check "after the first signs, the second is invited" "$($Q -c "$SVC SELECT esign_recipient_sign(t_tok('$(id 7)',1), t_vals('$(id 7)',1), 'I agree', '', '')->'notify'->0->>'email'")" "signer2@example.com"
check "the third still waits" "$(sign $(id 7) 3)" waiting
check "second then third complete it" "$(sign $(id 7) 2)/$(sign $(id 7) 3)/$(status $(id 7))" "signed/completed/completed/0/5"

echo "--- 7. Declined and voided requests return the credits exactly once"
draft $(id 8) $OB $UB 2 >/dev/null; send $(id 8) $OB $UB >/dev/null; sign $(id 8) 1 >/dev/null
B=$(bal $OB)
for i in $(seq 1 15); do decline $(id 8) 2 >> $D/dec & void $(id 8) $OB $UB >> $D/dec & done; wait
check "15 declines and 15 voids at once return 5 credits once" "$(bal $OB)/$(ledger $OB esign_release)" "$((B+5))/1/5"
check "…request is closed with nothing held or charged" "$($Q -c "SELECT status IN ('declined','voided'), credits_held, credits_charged FROM esign_requests WHERE id='$(id 8)'")" "t|0|0"
check "…the earlier signature is kept" "$($Q -c "SELECT status FROM esign_recipients WHERE id=md5('$(id 8)'||1)::uuid")" signed
check "…its links stop showing the document" "$($Q -c "$SVC SELECT esign_recipient_open(t_tok('$(id 8)',2),'','') ? 'source_storage_key'")" f
check "…and can no longer be signed" "$($Q -c "$SVC SELECT esign_recipient_sign(t_tok('$(id 8)',2), t_vals('$(id 8)',2), 'I agree', '', '')->>'outcome' IN ('declined','voided')")" t
draft $(id 9) $OB $UB 1 >/dev/null; send $(id 9) $OB $UB >/dev/null; B=$(bal $OB)
check "the sender can void an open request" "$(void $(id 9) $OB $UB)/$(bal $OB)" "voided/$((B+5))"
check "another organization cannot void it" "$(void $(id 4) $OB $UB)/$(status $(id 4))" "not_found/sent/5/0"

echo "--- 8. Expiry"
draft $(id 10) $OB $UB 2 >/dev/null; send $(id 10) $OB $UB >/dev/null; draft $(id 11) $OB $UB 1 >/dev/null; send $(id 11) $OB $UB >/dev/null
B=$(bal $OB); $P -c "UPDATE esign_requests SET expires_at = now() - interval '1 minute' WHERE id IN ('$(id 10)','$(id 11)')"
check "an expired link cannot be signed" "$(sign $(id 10) 1)" expired
check "…and the credits come back" "$(bal $OB)/$(status $(id 10))" "$((B+5))/expired/0/0"
check "the sweep closes the other overdue request" "$($Q -c "$SVC SELECT array_length(esign_expire_due(),1)")/$(bal $OB)" "1/$((B+10))"
check "running the sweep again returns nothing more" "$($Q -c "$SVC SELECT coalesce(array_length(esign_expire_due(),1),0)")/$(bal $OB)/$(ledger $OB esign_release)" "0/$((B+10))/4/20"

echo "--- 9. Limits on unpaid sending"
$P -c "UPDATE wallets SET credits=1000 WHERE org_id='$OE'"
for i in $(seq 101 124); do send $(id $i) $OE $UE >> $D/rate; done
check "no more than 20 requests sent per organization per hour" "$(grep -c '^sent$' $D/rate)/$(tail -1 $D/rate)/$(bal $OE)" "20/rate_limited/900"
$P -c "UPDATE esign_requests SET sent_at = now() - interval '2 days' WHERE org_id='$OE' AND status='sent'"
for i in $(seq 200 240); do draft $(id $i) $OE $UE 1 >/dev/null || true; done 2>/dev/null
$P -c "INSERT INTO esign_requests (id, org_id, created_by, title, status, sent_at) SELECT gen_random_uuid(), '$OE', '$UE', 'old', 'sent', now() - interval '2 days' FROM generate_series(1,30)"
check "no more than 50 requests may be open at once" "$(send $(id 121) $OE $UE)" outstanding_limit

echo "--- 10. Who can read and call what"
AUTH_A="SET ROLE authenticated; SET request.jwt.claim.sub='$UA';"
check "staff see their own organization's requests" "$($Q -c "$AUTH_A SELECT count(*) FROM esign_requests")" "$($Q -c "SELECT count(*) FROM esign_requests WHERE org_id='$OA'")"
check "…and nobody else's requests, recipients, fields or activity" "$($Q -c "$AUTH_A SELECT (SELECT count(*) FROM esign_requests WHERE org_id<>'$OA')+(SELECT count(*) FROM esign_recipients WHERE org_id<>'$OA')+(SELECT count(*) FROM esign_fields WHERE org_id<>'$OA')+(SELECT count(*) FROM esign_events WHERE org_id<>'$OA')")" 0
denied "staff cannot read signing links" "$AUTH_A SELECT * FROM esign_recipient_tokens"
denied "staff cannot write requests directly" "$AUTH_A UPDATE esign_requests SET status='completed'"
denied "staff cannot switch the feature on themselves" "$AUTH_A INSERT INTO esign_settings VALUES ('$OD', true)"
denied "staff cannot call the send routine directly" "$AUTH_A SELECT esign_send('$UA','$OA','$(id 3)',1)"
denied "staff cannot return credits to themselves" "$AUTH_A SELECT esign_close('$(id 4)','voided','x')"
denied "visitors cannot read requests" "SET ROLE anon; SELECT * FROM esign_requests"
denied "visitors cannot call the signing routine directly" "SET ROLE anon; SELECT esign_recipient_sign('$(id 1)','{}','x','','')"
denied "visitors cannot open links except through the server" "SET ROLE anon; SELECT esign_recipient_open('$(id 1)','','')"
denied "a zero price is refused" "$SVC SELECT esign_send('$UA','$OA','$(id 3)',0)"

echo "--- 11. Books balance and existing billing is untouched"
check "every wallet equals its starting credits plus its e-signature ledger rows" "$($Q -c "SELECT count(*) FROM wallets w WHERE w.credits <> (CASE w.org_id WHEN '$OC' THEN 5 WHEN '$OE' THEN 1000 ELSE 100 END) + coalesce((SELECT sum(credits_delta) FROM credit_transactions t WHERE t.org_id=w.org_id AND t.type LIKE 'esign%'),0)")" 0
check "credits held equal holds minus returns minus completed charges" "$($Q -c "SELECT (SELECT coalesce(sum(credits_held+credits_charged),0) FROM esign_requests) + (SELECT coalesce(sum(credits_delta),0) FROM credit_transactions WHERE type LIKE 'esign%')")" 0
check "no other kind of ledger row was written" "$($Q -c "SELECT count(*) FROM credit_transactions WHERE type NOT LIKE 'esign%'")" "$LEDGER_BEFORE"
check "the existing credit charge still works as before" "$($Q -c "$SVC SELECT success||'/'||new_balance FROM deduct_credit('$OD','qr-test','waiver_deduction',5,'QR sign')")" "true/95"
check "deleting an organization with an open request still works" "$($Q -c "DELETE FROM organizations WHERE id='$OC' RETURNING 'deleted'")/$($Q -c "SELECT count(*) FROM esign_recipients WHERE org_id='$OC'")" "deleted/0"

echo "--- 12. Switching off, removing and re-applying"
if $P -f "$RB" >/dev/null 2>&1; then fail=$((fail+1)); echo "FAIL  removal ran while credits were held"; else pass=$((pass+1)); echo "PASS  removal is refused while any request still holds credits"; fi
check "…but the feature is switched off for everyone at once" "$($Q -c "SELECT count(*) FROM esign_settings WHERE enabled")/$(draft $(id 300) $OA $UA 1)" "0/disabled"
check "…and open requests can still be signed while it is off" "$(sign $(id 4) 1)" signed
WAL=$($Q -c "SELECT md5(string_agg(org_id::text||credits, ',' ORDER BY org_id)) FROM wallets")
$Q -c "$SVC SELECT esign_close(id,'voided','rollback') FROM esign_requests WHERE credits_held > 0" >/dev/null
HELD=$($Q -c "SELECT count(*)||'/'||coalesce(sum(credits_delta),0) FROM credit_transactions WHERE type LIKE 'esign%'")
$P -f "$RB"
check "after voiding the open ones, removal succeeds" "$($Q -c "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname LIKE 'esign%' AND relkind='r'")/$($Q -c "SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'esign%'")" "0/0"
check "…the ledger history is kept" "$($Q -c "SELECT count(*)||'/'||coalesce(sum(credits_delta),0) FROM credit_transactions WHERE type LIKE 'esign%'")" "$HELD"
check "…and existing billing still works" "$($Q -c "$SVC SELECT success||'/'||new_balance FROM deduct_credit('$OD','qr-test2','waiver_deduction',5,'QR sign')")" "true/90"
$P -f "$MIG" 2>/dev/null
$P -c "INSERT INTO esign_settings (org_id, enabled) VALUES ('$OA',true)"
draft $(id 4) $OA $UA 1 >/dev/null; B=$(bal $OA)
denied "re-applied: a request id that already held credits cannot hold them again" "$SVC SELECT esign_send('$UA','$OA','$(id 4)',5)"
check "…and the balance is untouched" "$(bal $OA)" "$B"
draft $(id 301) $OA $UA 1 >/dev/null
check "re-applied: a new request works normally" "$(send $(id 301) $OA $UA)/$(bal $OA)" "sent/$((B-5))"
$P -f "$MIG" 2>/dev/null
check "running the change a second time alters nothing" "$(status $(id 301))/$(bal $OA)" "sent/5/0/$((B-5))"

$RUN pg_ctl -D $D/data stop -m fast >/dev/null
echo "RESULT: $pass passed, $fail failed"
[ "$fail" = 0 ]
