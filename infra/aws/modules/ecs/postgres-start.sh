#!/bin/sh
# Executed by the non-root postgres user. This directory is outside durable EFS.
set -eu
umask 077
runtime=$(mktemp -d /tmp/encore.XXXXXXXX)
printf '%s\n' "$TLS_CERT_PEM" > "$runtime/server.crt"
printf '%s\n' "$TLS_KEY_PEM" > "$runtime/server.key"
unset TLS_CERT_PEM TLS_KEY_PEM
cat > "$runtime/hba" <<'HBA'
local   all     postgres                         peer
hostssl encore  encore   0.0.0.0/0               scram-sha-256
HBA

# Only serve a cluster we initialised successfully. Never overwrite partial data.
if [ ! -e "$PGDATA/PG_VERSION" ]; then
  printf '%s\n' "$POSTGRES_PASSWORD" > "$runtime/admin"
  initdb --no-instructions --encoding=UTF8 --auth-host=scram-sha-256 --auth-local=peer --pwfile="$runtime/admin"
  rm "$runtime/admin"
  pg_ctl -w -t 180 -o "-c listen_addresses='' -k $runtime" start
  trap 'pg_ctl -w -m fast stop' EXIT
  printf '%s\n%s\n' "$APP_PASSWORD" "$APP_PASSWORD" | createuser -h "$runtime" --pwprompt --no-superuser --no-createdb --no-createrole encore
  createdb -h "$runtime" --owner=encore encore
  pg_ctl -w -m fast stop
  trap - EXIT
  touch "$PGDATA/.encore-demo-ready"
fi
test -f "$PGDATA/.encore-demo-ready"
unset POSTGRES_PASSWORD APP_PASSWORD
exec postgres -k "$runtime" -c listen_addresses='*' -c ssl=on -c ssl_min_protocol_version=TLSv1.2 \
  -c "hba_file=$runtime/hba" -c "ssl_cert_file=$runtime/server.crt" -c "ssl_key_file=$runtime/server.key"
