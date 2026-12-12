#!/usr/bin/env bash
# Structure-only live copy, never connects to the live database.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${LIVE_SCHEMA:-/tmp/counter-live-schema.sql}"
D=/tmp/counter-access-test; PORT=54339
BIN="${POSTGRES_BIN:-/nix/store/g34jfcy2rxdyiikz77hvcl8a9z4bnvj2-postgresql-17.12/bin}"
RUN="setpriv --reuid 65534 --regid 65534 --clear-groups"
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
$RUN "$BIN/pg_ctl" -D "$D/data" stop -m immediate >/dev/null 2>&1 || true
rm -rf "$D"; mkdir -p "$D"; chown 65534:65534 "$D"
$RUN "$BIN/initdb" -D "$D/data" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$D/data" -o "-p $PORT -k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
trap '$RUN "$BIN/pg_ctl" -D "$D/data" stop -m fast >/dev/null' EXIT
P="$BIN/psql -X -q -v ON_ERROR_STOP=1 -h $D -p $PORT -U postgres -d postgres"
Q="$P -At"
$P <<'SQL'
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions; CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb, created_at timestamptz DEFAULT now());
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'role', '') $$;
GRANT USAGE ON SCHEMA auth, extensions, public TO anon, authenticated, service_role;
ALTER DATABASE postgres SET search_path = public, extensions;
CREATE SCHEMA net; CREATE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}', body jsonb DEFAULT '{}') RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text UNIQUE, schedule text, command text, active boolean NOT NULL DEFAULT true);
SQL
$P -f "$SCHEMA" > "$D/schema.log" 2>&1 || { tail -10 "$D/schema.log"; exit 2; }
pass=0
check() { local got; got=$($Q -c "$2" | tail -1); test "$got" = "$3" || { echo "FAIL $1: $got"; exit 1; }; pass=$((pass+1)); echo "PASS $1"; }
denied() { if $Q -c "$2" > "$D/denied.log" 2>&1; then echo "FAIL $1"; exit 1; fi; grep -q 'permission denied for function bump_rate_limit' "$D/denied.log"; pass=$((pass+1)); echo "PASS $1"; }
check 'Before: anonymous caller can alter chosen counters' "SET ROLE anon; SELECT public.bump_rate_limit('kiosk_template','victim-template');" 1
check 'Before: signed-in caller can alter chosen counters' "SET ROLE authenticated; SELECT public.bump_rate_limit('kiosk_template','victim-template');" 2
$P -f "$ROOT/docs/security/counter-access-migration.sql"
denied 'After: anonymous caller cannot alter chosen counters' "SET ROLE anon; SELECT public.bump_rate_limit('kiosk_template','victim-template');"
denied 'After: signed-in caller cannot alter chosen counters' "SET ROLE authenticated; SELECT public.bump_rate_limit('kiosk_template','victim-template');"
check 'After: server counter call still works' "SET ROLE service_role; SELECT public.bump_rate_limit('kiosk_template','server-fixture');" 1
check 'After: actual anonymous signing routine still invokes its helper' "SET ROLE anon; SELECT public.sign_envelope('11111111-1111-4111-8111-111111111111','Fixture','{}')->>'error';" 'Envelope not found'
check 'After: signing routine recorded its own attempt' "SELECT count FROM public.envelope_rate_limits WHERE scope='token_sign_attempts' AND key='11111111-1111-4111-8111-111111111111';" 1
check 'After: rejected direct calls left victim counter untouched' "SELECT count FROM public.envelope_rate_limits WHERE scope='kiosk_template' AND key='victim-template';" 2
$P -f "$ROOT/docs/security/counter-access-rollback.sql"
check 'Rollback restores previously observed access' "SET ROLE anon; SELECT public.bump_rate_limit('rollback','fixture');" 1
$P -f "$ROOT/docs/security/counter-access-migration.sql"
denied 'Reapply again denies anonymous direct writes' "SET ROLE anon; SELECT public.bump_rate_limit('rollback','fixture');"
check 'Reapply preserves existing counter history' "SELECT count FROM public.envelope_rate_limits WHERE scope='rollback' AND key='fixture';" 1
echo "$pass passed; 0 failed. Live data unchanged."
