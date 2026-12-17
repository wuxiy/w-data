#!/usr/bin/env bash
# Exercise the application's Spring Boot Liquibase configuration, with disposable data only.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../services/wdata-server"
export JAVA_HOME="${WDATA_JAVA17_HOME:-$(/usr/libexec/java_home -v 17)}"
work=$(mktemp -d "${TMPDIR:-/tmp}/wi18-migration.XXXXXXXX")
run="wi18-$(openssl rand -hex 10)"
id=''
cleanup() {
  local result=$?
  trap - EXIT TERM HUP INT
  if [[ -n "$id" ]]; then
    [[ "$(docker inspect -f '{{index .Config.Labels "wdata.migration"}}' "$id")" == "$run" ]] || exit 1
    docker rm -fv "$id" >/dev/null || exit 1
    echo 'isolated PostgreSQL removed'
  fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
# Package a private copy to avoid changing another test's classes or touching its jar.
cp -R pom.xml src "$work/"
cd "$work"
mvn -q -Dmaven.test.skip=true package
unzip -q target/wdata-server-*.jar 'BOOT-INF/*'
db=BOOT-INF/classes/db
cp "$db/changelog.xml" full.xml
total_changesets=$(grep -c '<changeSet id=' full.xml)
last_id=$(sed -n 's/.*<changeSet id="\([^"]*\)".*/\1/p' full.xml | tail -n 1)
sqlpath=$(sed -n 's/.*<sqlFile path="\([^"]*\)".*/\1/p' full.xml | tail -n 1)
[[ -n "$last_id" && "$sqlpath" == db/migration/*.sql ]] || exit 1
awk -v target="id=\"$last_id\"" 'index($0, target) {print "</databaseChangeLog>"; exit} 1' full.xml > original.xml
# sqlFile paths resolve from the classpath root, one level above the changelog's db/ directory.
sqlfile="BOOT-INF/classes/$sqlpath"
pre_count=$((total_changesets - 1))
cp "$sqlfile" full.sql
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 24)
id=$(docker run -d --name "$run" --label "wdata.migration=$run" -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:16-alpine)
binding=$(docker port "$id" 5432/tcp)
[[ "$binding" =~ ^127\.0\.0\.1:([0-9]+)$ ]] || exit 1
port=${BASH_REMATCH[1]}
for ((n=0;n<60;n++)); do
  if docker exec "$id" pg_isready -U postgres -h 127.0.0.1 >/dev/null; then break; fi
  sleep 1
done
sql() { docker exec -i "$id" psql -XqtA -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d "$1" -c "$2"; }
migrate() {
  # No inherited Spring/DB config can redirect the application outside this container.
  env -i PATH="$PATH" HOME="$work" WDATA_DB_URL="jdbc:postgresql://127.0.0.1:$port/$1" \
    WDATA_DB_USER=postgres WDATA_DB_PASSWORD="$POSTGRES_PASSWORD" WDATA_IDENTITY_BASE_URL=http://127.0.0.1:1 \
    "$JAVA_HOME/bin/java" -cp 'BOOT-INF/classes:BOOT-INF/lib/*' tech.wdata.WdataApplication \
    --spring.main.web-application-type=none > startup.log 2>&1
}
checks=0
assert_sql() {
  local value
  value=$(sql "$1" "$2")
  if [[ "$value" != "$3" ]]; then echo "Assertion failed in $1 (#$checks)" >&2; exit 1; fi
  checks=$((checks+1))
}
reject() {
  if sql "$1" "$2" > reject.log 2>&1 || ! grep -q "ERROR:  $3:" reject.log; then
    echo "Expected SQLSTATE $3 in $1" >&2; exit 1
  fi
  checks=$((checks+1))
}
for dbname in fresh upgrade restore; do sql postgres "CREATE DATABASE $dbname"; done
history="SELECT count(*) FROM databasechangelog WHERE author='wdata' AND md5sum IS NOT NULL AND exectype='EXECUTED'"
index="SELECT position('datasource_type' in indexdef)>0 FROM pg_indexes WHERE indexname='da_datasource_active_connection_uq'"
# The upgrade pre-state holds every changeset except the last one, so changes already shipped in
# earlier changesets (006's Doris index) are present there and in the restored snapshot.
row() {
  echo "INSERT INTO da_datasource(tenant_id,datasource_name,datasource_type,ip,port,datasource_config)
  VALUES (42,'$1','$2','localhost',9030,'{\"dbname\":\"fixture\",\"sid\":\"$3\",\"username\":\"reader\",\"sslMode\":\"disable\"}')"
}
migrate fresh
assert_sql fresh "$history" "$total_changesets"
assert_sql fresh "$index" t
assert_sql fresh "SELECT count(*) FROM pg_tables WHERE tablename IN ('da_datasource','da_datasource_project_rel','wdata_datasource_secret')" 3
reject fresh "$(row invalid MySQL fixture)" 23514
reject fresh "$(row invalid Doris other)" 23514
echo "fresh install PASS ($checks assertions cumulative)"

cp original.xml "$db/changelog.xml"
migrate upgrade
assert_sql upgrade "$history" "$pre_count"
assert_sql upgrade "$index" t
sql upgrade "$(row pg PostgreSQL fixture);
  INSERT INTO att_project(tenant_id,name,manager_id) VALUES(42,'fixture',24);
  INSERT INTO da_datasource_project_rel(tenant_id,project_id,datasource_id) VALUES(42,1,1);
  INSERT INTO wdata_datasource_secret VALUES(42,1,decode(md5(random()::text),'hex'));"
fingerprint="SELECT md5(row_to_json(d)::text || row_to_json(s)::text || row_to_json(r)::text)
 FROM da_datasource d JOIN wdata_datasource_secret s ON s.tenant_id=d.tenant_id AND s.datasource_id=d.id
 JOIN da_datasource_project_rel r ON r.tenant_id=d.tenant_id AND r.datasource_id=d.id WHERE d.datasource_name='pg'"
before=$(sql upgrade "$fingerprint")
[[ "$before" =~ ^[0-9a-f]{32}$ ]]
reject upgrade "$(row duplicate PostgreSQL fixture)" 23505
# 006 is part of the pre-state, so a valid Doris row is accepted there and rides through the
# upgrade, the injected fault and the snapshot restore.
sql upgrade "$(row doris Doris fixture)"
assert_sql upgrade "SELECT count(*) FROM da_datasource WHERE datasource_type='Doris'" 1
docker exec "$id" pg_dump -U postgres -Fc upgrade > before.dump
echo "pre-upgrade snapshot PASS ($checks assertions cumulative)"

cp full.xml "$db/changelog.xml"
printf '\nSELECT 1 / 0;\n' >> "$sqlfile"
if migrate upgrade || ! grep -q 'division by zero' startup.log; then echo 'unexpected fault result' >&2; exit 1; fi
assert_sql upgrade "$history" "$pre_count"
assert_sql upgrade "SELECT count(*) FROM databasechangelog WHERE id='$last_id'" 0
assert_sql upgrade "$index" t
reject upgrade "$(row doris Doris fixture)" 23505
assert_sql upgrade "$fingerprint" "$before"
echo "injected fault rollback PASS ($checks assertions cumulative)"

cp full.sql "$sqlfile"
migrate upgrade
assert_sql upgrade "$history" "$total_changesets"
assert_sql upgrade "$index" t
assert_sql upgrade "$fingerprint" "$before"
reject upgrade "$(row duplicate Doris fixture)" 23505
reject upgrade "$(row duplicate PostgreSQL fixture)" 23505
reject upgrade "$(row invalid Doris other)" 23514
snapshot="SELECT md5(string_agg(row_to_json(c)::text,',' ORDER BY orderexecuted)) FROM databasechangelog c"
first=$(sql upgrade "$snapshot")
migrate upgrade
assert_sql upgrade "$snapshot" "$first"
assert_sql upgrade "$fingerprint" "$before"
assert_sql upgrade "SELECT count(*) FROM da_datasource" 2
echo "retry + restart PASS ($checks assertions cumulative)"

reject upgrade "ALTER TABLE da_datasource ADD CHECK (datasource_type='PostgreSQL')" 23514
assert_sql upgrade "SELECT count(*) FROM da_datasource WHERE datasource_type='Doris'" 1
docker exec -i "$id" pg_restore --exit-on-error -U postgres -d restore < before.dump
assert_sql restore "$history" "$pre_count"
assert_sql restore "$index" t
assert_sql restore "$fingerprint" "$before"
reject restore "$(row doris Doris fixture)" 23505
echo "downgrade guard + isolated restore PASS ($checks assertions cumulative)"
