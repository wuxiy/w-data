#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../../../.." && pwd)
jar=${WI18_MYSQL_JAR:-"$HOME/.m2/repository/com/mysql/mysql-connector-j/9.7.0/mysql-connector-j-9.7.0.jar"}
test -f "$jar" || { echo 'missing Connector/J 9.7.0 jar' >&2; exit 1; }
java_home=$(/usr/libexec/java_home -v 17)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/wi18-contract.XXXXXXXX")
name="wi18-contract-$(uuidgen | tr '[:upper:]' '[:lower:]')"
id=''
cleanup() {
  local status=$? label=''
  trap - EXIT INT TERM
  if [[ -n "$id" ]]; then
    label=$(docker inspect --format '{{index .Config.Labels "wdata.wi18-run"}}' "$id" 2>/dev/null) || { echo 'container inspection failed during cleanup' >&2; exit 1; }
    if [[ "$label" != "$name" ]]; then echo 'container identity mismatch during cleanup' >&2; exit 1; fi
    docker rm -f "$id" >/dev/null || { echo 'container cleanup failed' >&2; exit 1; }
    if docker inspect "$id" >/dev/null 2>&1; then echo 'container still exists after cleanup' >&2; exit 1; fi
    echo 'isolated container cleanup=PASS'
  fi
  rm -rf "$tmp"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$java_home/bin/javac" -d "$tmp" -cp "$jar" "$root/docs/plans/qdata-migration/wi18-doris-probe/Wi18IndependentContract.java"
id=$(docker run -d --name "$name" --label "wdata.wi18-run=$name" -p 127.0.0.1::9030 -e 'BE_CONFIG_EXTRA=enable_file_cache = false' apache/doris:all-in-one-4.1.5)
port=$(docker port "$id" 9030)
[[ "$port" =~ ^127\.0\.0\.1:([0-9]+)$ ]] || { echo 'port is not loopback' >&2; exit 1; }
export WI18_PROBE_PORT=${BASH_REMATCH[1]}
ready=0
for ((i=0;i<90;i++)); do
  if docker exec "$id" bash -c 'mysql -h 127.0.0.1 -P 9030 -uroot -N -e "SHOW BACKENDS" 2>/dev/null | cut -f 10 | grep -qx true'; then ready=1; break; fi
  sleep 2
done
[[ "$ready" = 1 ]] || { echo 'Doris readiness timeout' >&2; exit 1; }
"$java_home/bin/java" -cp "$tmp:$jar" Wi18IndependentContract
