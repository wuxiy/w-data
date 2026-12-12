#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../../../.." && pwd)
jar=${WI18_PG_JAR:-"$HOME/.m2/repository/org/postgresql/postgresql/42.7.14/postgresql-42.7.14.jar"}
test -f "$jar" || { echo 'missing PostgreSQL JDBC jar' >&2; exit 1; }
java_home=$(/usr/libexec/java_home -v 17)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/wi18-pg.XXXXXXXX")
name="wi18-pg-$(uuidgen | tr '[:upper:]' '[:lower:]')"
id=''
cleanup() {
 local status=$? label=''
 trap - EXIT INT TERM
 if [[ -n "$id" ]]; then
  label=$(docker inspect --format '{{index .Config.Labels "wdata.wi18-run"}}' "$id" 2>/dev/null) || { echo 'cleanup inspect failed' >&2; exit 1; }
  [[ "$label" = "$name" ]] || { echo 'container identity mismatch' >&2; exit 1; }
  docker rm -f "$id" >/dev/null || { echo 'cleanup failed' >&2; exit 1; }
  if docker inspect "$id" >/dev/null 2>&1; then echo 'container remains' >&2; exit 1; fi
  echo 'isolated container cleanup=PASS'
 fi
 rm -rf "$tmp"
 exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$java_home/bin/javac" -d "$tmp" -cp "$jar" "$root/docs/plans/qdata-migration/wi18-doris-probe/Wi18PostgresContract.java"
export WI18_PG_PASSWORD=$(openssl rand -hex 24)
export POSTGRES_PASSWORD=$WI18_PG_PASSWORD
id=$(docker run -d --name "$name" --label "wdata.wi18-run=$name" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD postgres:16-alpine)
port=$(docker port "$id" 5432)
[[ "$port" =~ ^127\.0\.0\.1:([0-9]+)$ ]] || { echo 'port is not loopback' >&2; exit 1; }
export WI18_PG_PORT=${BASH_REMATCH[1]}
ready=0
for ((i=0;i<45;i++)); do
 if docker exec "$id" pg_isready -U postgres >/dev/null 2>&1; then ready=1;break;fi
 sleep 1
done
[[ "$ready" = 1 ]] || { echo 'PostgreSQL readiness timeout' >&2; exit 1; }
"$java_home/bin/java" -cp "$tmp:$jar" Wi18PostgresContract
