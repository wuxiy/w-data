#!/bin/bash
# WI19 isolated real-stack runner: start the two allowed containers plus one-shot Admin/business
# and target databases, boot the isolated Admin (dev profile) and the business service on loopback,
# export the documented environment variables, run ONE given command at the repo root, then clean
# everything up (also on mid-boot failure or interrupt).
#
# Usage (repo root): bash scripts/isolated-stack.sh <command...>
#   e.g. bash scripts/isolated-stack.sh true
#   bash scripts/isolated-stack.sh bash -c 'node scripts/verify-datasource-association.mjs'
#
# No credentials live in this file: they are generated at runtime (openssl) or read via
# `docker inspect`, and only exist in this process's variables and the children's environments.
# The script only ever starts/stops/exec-inspects the two allowed containers below; it never
# removes or reconfigures them. Exit 0 requires both the command and cleanup to succeed;
# prerequisite failures exit 2, and cleanup failures are always reported and nonzero.
set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

PG=wdata-p2-local-20261204
REDIS=wdata-p2-local-redis-20261204
TMP="$REPO_ROOT/_tmp"
LOG="$TMP/wi19-isolated-stack.log"
READY="$TMP/wi19-isolated-stack.ready"
ADMINLOG="$TMP/wi19-admin-run.log"
BUSLOG="$TMP/wi19-biz-run.log"
ADMINJAR="${WDATA_ADMIN_JAR:-$TMP/continew-admin-wi3/continew-server/target/continew-admin.jar}"
BUSJAR="$REPO_ROOT/services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar"
ADMINDIR="$TMP/continew-admin-wi3/continew-server"

JDK21="${WDATA_JDK21_HOME:-$(/usr/libexec/java_home -v 21 2>/dev/null)}"
JDK17="${WDATA_JDK17_HOME:-$(/usr/libexec/java_home -v 17 2>/dev/null)}"

ADMINPID= BUSPID= COMMAND_PID=
ADMINDB= BUSDB= TARGETDB= ADMROLE= BUSROLE= TARROLE=
REDISIDX=
PG_STARTED=0 REDIS_STARTED=0
READY_CREATED=0 LOCK_ACQUIRED=0
LOCK_DIR=/private/tmp/wdata-wi19-isolated-stack.lock

log() { echo "[isolated-stack $(date '+%H:%M:%S')] $*" >> "$LOG"; }

fail2() {
  echo "isolated-stack: 前置核对失败 — $*" >&2
  [ "$LOCK_ACQUIRED" = 0 ] || log "prerequisite failed: $*"
  exit 2
}

# Bound each Docker probe independently; timeout returns nonzero without printing arguments.
bounded() {
  node -e 'const {spawn}=require("node:child_process");const [limit,...args]=process.argv.slice(1);let timedOut=false;const child=spawn(args[0],args.slice(1),{stdio:"inherit"});const timer=setTimeout(()=>{timedOut=true;child.kill("SIGTERM");setTimeout(()=>child.kill("SIGKILL"),1000).unref()},Number(limit)*1000);child.on("error",()=>{clearTimeout(timer);process.exitCode=125});child.on("close",(code,signal)=>{clearTimeout(timer);process.exitCode=timedOut?124:(code ?? (signal?128:125))});' "$@"
}

# Stops the WHOLE process tree of the command this runner started, so that an interrupt cannot leave
# Node, Vite or browser children behind. In order:
#   1. take ONE `ps` snapshot (parent/child table) and compute the descendant closure of the root
#      BEFORE any signal: once an intermediate process exits, its children are re-parented and the
#      ancestry is gone. Every PID keeps the start time recorded at that moment;
#   2. send TERM to each tracked PID;
#   3. wait a bounded time, re-snapshotting to pick up children spawned meanwhile by tracked
#      processes that are still alive;
#   4. send KILL to what is still alive and wait a bounded time again;
#   5. verify that no tracked PID is alive any more (a zombie counts as exited).
# Safety: the root must still be a direct child of this runner (its parent link is checked first; a
# root PID that now belongs to somebody else is refused without any signal). A signal then only ever
# goes to a PID that was in that closure AND still carries the recorded start time (a reused PID
# belongs to somebody else). Nothing is looked up by name, port or pattern,
# so unrelated processes cannot be hit. Browsers that Playwright launches detached live in a session
# and process group of their own -- a process-group signal would miss them -- but stay children of a
# Playwright process, so the parent/child table still reaches them.
# Bound: a child that is spawned AND orphaned between two snapshots has no ancestry left and cannot
# be attributed; the final verification cannot see it.
# Output is one line of counts only (no command lines); `tree-stopped` is the completion token the
# caller requires, so a crashed or swallowed helper never reads as success.
TREE_STOP_PROGRAM='
const { execFileSync } = require("node:child_process");
// argv: <runner pid> <root pid>. The root was started by the runner with `&`, so it can only ever be
// a direct child of the runner; that parent link is what proves the root PID is still ours.
const runner = Number(process.argv[process.argv.length - 2]);
const root = Number(process.argv[process.argv.length - 1]);
const TERM_GRACE_MS = 5000;
const KILL_WAIT_MS = 5000;
const STEP_MS = 100;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function snapshot() {
  const out = execFileSync("ps", ["-axo", "pid=,ppid=,stat=,lstart="], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const rows = new Map();
  for (const line of out.split("\n")) {
    if (line.trim() === "") continue;
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*?)\s*$/.exec(line);
    if (!match) throw Object.assign(new Error("unparseable ps line"), { code: "ps-parse" });
    rows.set(Number(match[1]), { ppid: Number(match[2]), state: match[3], start: match[4].replace(/\s+/g, " ") });
  }
  return rows;
}

// Every process reachable from `roots` through parent links inside ONE table.
function descendants(roots, rows) {
  const children = new Map();
  for (const [pid, row] of rows) {
    if (!children.has(row.ppid)) children.set(row.ppid, []);
    children.get(row.ppid).push(pid);
  }
  const seen = new Set();
  const stack = [...roots];
  while (stack.length > 0) {
    const pid = stack.pop();
    if (seen.has(pid)) continue;
    seen.add(pid);
    for (const child of children.get(pid) ?? []) stack.push(child);
  }
  return seen;
}

const tracked = new Map(); // pid -> start time recorded when the pid first entered the set
const counts = { SIGTERM: 0, SIGKILL: 0 };
// Same PID, same start time, not a zombie: only then is it still the process this run tracked.
function ours(rows, pid) {
  const row = rows.get(pid);
  return row !== undefined && row.start === tracked.get(pid) && !row.state.startsWith("Z");
}
function signal(rows, pid, name) {
  if (!ours(rows, pid)) return false;
  try {
    process.kill(pid, name);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}
const living = rows => [...tracked.keys()].filter(pid => ours(rows, pid));
// Children spawned after an earlier snapshot by processes still in the set join the set now.
function adopt(rows, parents, name) {
  for (const pid of descendants(parents.filter(pid => ours(rows, pid)), rows)) {
    if (tracked.has(pid)) continue;
    tracked.set(pid, rows.get(pid).start);
    if (signal(rows, pid, name)) counts[name] += 1;
  }
}

(async () => {
  if (!Number.isInteger(runner) || runner <= 1) { console.log("tree-error reason=bad-runner"); process.exit(2); }
  if (!Number.isInteger(root) || root <= 1) { console.log("tree-error reason=bad-root"); process.exit(2); }
  let rows = snapshot();
  const rootRow = rows.get(root);
  if (rootRow === undefined || rootRow.state.startsWith("Z")) {
    // Already gone before cleanup began: nothing can be attributed to it any more.
    console.log("tree-stopped tracked=0 term=0 killed=0 root=exited");
    return;
  }
  // The command exited, was reaped, and its PID number now belongs to somebody else: not our tree, so
  // not one signal is sent. Descendants carry the same protection through their recorded start time.
  if (rootRow.ppid !== runner) { console.log(`tree-error reason=root-not-ours pid=${root}`); process.exit(2); }
  tracked.set(root, rootRow.start);
  if (signal(rows, root, "SIGTERM")) counts.SIGTERM += 1;
  adopt(rows, [root], "SIGTERM"); // closure BEFORE any signal
  let alive = living(rows);
  const termDeadline = Date.now() + TERM_GRACE_MS;
  while (alive.length > 0 && Date.now() < termDeadline) {
    await sleep(STEP_MS);
    rows = snapshot();
    adopt(rows, alive, "SIGTERM");
    alive = living(rows);
  }
  if (alive.length > 0) {
    rows = snapshot();
    for (const pid of living(rows)) if (signal(rows, pid, "SIGKILL")) counts.SIGKILL += 1;
    const killDeadline = Date.now() + KILL_WAIT_MS;
    for (;;) {
      await sleep(STEP_MS);
      rows = snapshot();
      adopt(rows, alive, "SIGKILL");
      alive = living(rows);
      if (alive.length === 0 || Date.now() >= killDeadline) break;
    }
  }
  rows = snapshot();
  const left = living(rows).length;
  if (left > 0) { console.log(`tree-left tracked=${tracked.size} alive=${left}`); process.exit(1); }
  console.log(`tree-stopped tracked=${tracked.size} term=${counts.SIGTERM} killed=${counts.SIGKILL}`);
})().catch(error => {
  const reason = error && typeof error.code === "string" && /^[A-Za-z-]{1,32}$/.test(error.code) ? error.code : "exception";
  console.log(`tree-error reason=${reason}`);
  process.exit(2);
});
'

stop_tree() {
  local result rc=0
  # The outer bound only guards against a hung helper; the helper's own waits are bounded well below it.
  # "$$" is passed so the helper can prove the root is still this runner's own child before signalling.
  result="$(bounded 30 node -e "$TREE_STOP_PROGRAM" "$$" "$1" 2>/dev/null)" || rc=$?
  case "$result" in
    'tree-stopped tracked='*) [ "$rc" = 0 ] || return 1; log "$result" ;;
    'tree-left tracked='*|'tree-error reason='*) log "ERROR: command process tree stop failed ($result)"; return 1 ;;
    *) log "ERROR: command process tree stop failed (no completion token, rc=$rc)"; return 1 ;;
  esac
}

# Port probe via node: exit 0 when the port is FREE, 1 when a bind fails (busy).
# Single -e string: stacked -e chunks did not share scope and the probe always exited 0.
port_free() {
  node -e "const s=require('net').createServer();s.once('error',()=>process.exit(1));s.listen($1,'127.0.0.1',()=>s.close(()=>process.exit(0)));" 2>/dev/null
}

# Exit 0 when $1 is still a direct child of this runner, 1 when it is confirmed to be somebody else's,
# 2 when that cannot be told (ps unavailable, or the PID vanished meanwhile). Only case 0 may be
# signalled: a child that exited, was reaped and had its PID number reused belongs to an unrelated process.
own_child() {
  local parent
  parent="$(ps -o ppid= -p "$1" 2>/dev/null | tr -d '[:space:]')" || return 2
  [ -n "$parent" ] || return 2
  [ "$parent" = "$$" ]
}

cleanup() {
  local original_rc=$? cleanup_failed=0
  trap - EXIT
  # Nothing short of KILL may cut the cleanup short (HUP is what a closing terminal sends).
  trap '' INT TERM HUP
  log "cleanup begin"
  # The services were started through a subshell with `exec`, so these PIDs ARE the JVMs.
  # Wait for a graceful exit before dropping databases, otherwise their connection pools keep
  # sessions open and DROP DATABASE fails.
  stop_service() {
    [ -n "$1" ] || return 0
    kill -0 "$1" 2>/dev/null || return 0
    own_child "$1"
    case $? in
      0) ;;
      1) log "note: PID $1 is no longer a child of this runner, left untouched"; return 0 ;;
      *) return 1 ;;
    esac
    kill "$1" 2>/dev/null || return 1
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
      kill -0 "$1" 2>/dev/null || return 0
      sleep 1
    done
    own_child "$1" || return 1
    kill -9 "$1" 2>/dev/null || return 1
    wait "$1" 2>/dev/null || true
    ! kill -0 "$1" 2>/dev/null
  }
  if [ -n "$COMMAND_PID" ]; then
    # Interrupted while the command was running: stop its whole tree first, while its ancestry is
    # still intact. Never `wait` on a root that may still be alive (it could block the cleanup).
    if stop_tree "$COMMAND_PID"; then
      wait "$COMMAND_PID" 2>/dev/null || true
    else
      cleanup_failed=1
      # Bounded last resort for the direct child only; descendants may be left for manual inspection.
      stop_service "$COMMAND_PID" || log "ERROR: command process stop failed"
    fi
  fi
  stop_service "$BUSPID" || { cleanup_failed=1; log "ERROR: business process stop failed"; }
  stop_service "$ADMINPID" || { cleanup_failed=1; log "ERROR: Admin process stop failed"; }
  if [ -n "$ADMINDB" ]; then
    local item
    for item in "$ADMINDB" "$BUSDB" "$TARGETDB"; do
      bounded 15 docker exec "$PG" psql -U postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$item' AND pid <> pg_backend_pid()" >/dev/null 2>&1 || { cleanup_failed=1; log "ERROR: terminate connections for $item failed"; }
      bounded 15 docker exec "$PG" psql -U postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $item" >/dev/null 2>&1 || { cleanup_failed=1; log "ERROR: drop database $item failed"; }
    done
    for item in "$ADMROLE" "$BUSROLE" "$TARROLE"; do
      bounded 15 docker exec "$PG" psql -U postgres -v ON_ERROR_STOP=1 -c "DROP ROLE IF EXISTS $item" >/dev/null 2>&1 || { cleanup_failed=1; log "ERROR: drop role $item failed"; }
    done
  fi
  if [ -n "$REDISIDX" ]; then
    local flush_result remaining
    flush_result="$(bounded 15 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$REDISIDX"' FLUSHDB' 2>/dev/null)" || cleanup_failed=1
    remaining="$(bounded 15 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$REDISIDX"' DBSIZE' 2>/dev/null)" || cleanup_failed=1
    if [ "$flush_result" = OK ] && [ "$remaining" = 0 ]; then
      log "Redis disposable database cleared; remaining=0"
    else
      cleanup_failed=1
      log "ERROR: Redis disposable database cleanup failed"
    fi
  fi
  if [ "$PG_STARTED" = 1 ]; then
    bounded 20 docker stop "$PG" >/dev/null 2>&1 || { cleanup_failed=1; log "ERROR: PostgreSQL container stop failed"; }
  fi
  if [ "$REDIS_STARTED" = 1 ]; then
    bounded 20 docker stop "$REDIS" >/dev/null 2>&1 || { cleanup_failed=1; log "ERROR: Redis container stop failed"; }
  fi
  if [ "$READY_CREATED" = 1 ]; then
    rm -f "$READY" || { cleanup_failed=1; log "ERROR: ready marker removal failed"; }
  fi
  if [ "$LOCK_ACQUIRED" = 1 ]; then
    rm -f "$LOCK_DIR/pid" || { cleanup_failed=1; log "ERROR: lock owner removal failed"; }
    rmdir "$LOCK_DIR" || { cleanup_failed=1; log "ERROR: lock removal failed"; }
  fi
  if [ "$cleanup_failed" = 1 ]; then
    echo "isolated-stack: 清理失败，请检查隔离资源及日志" >&2
    log "ERROR: cleanup incomplete"
    [ "$original_rc" != 0 ] || original_rc=1
  else
    log "cleanup completed"
  fi
  exit "$original_rc"
}

# --- prerequisites: check BEFORE starting anything -------------------------------------------
[ "$#" -ge 1 ] || fail2 "用法：bash scripts/isolated-stack.sh <要运行的命令…>"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  fail2 "隔离全栈运行锁已存在：$LOCK_DIR"
fi
LOCK_ACQUIRED=1
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
mkdir -p "$TMP" || { echo 'isolated-stack: 无法创建临时目录' >&2; exit 2; }
printf '%s\n' "$$" > "$LOCK_DIR/pid" || { echo 'isolated-stack: 无法记录锁持有者' >&2; exit 2; }
for c in "$PG" "$REDIS"; do
  state="$(bounded 10 docker inspect -f '{{.State.Status}}' "$c" 2>/dev/null)" || fail2 "容器不可访问：$c"
  [ "$state" = "exited" ] || fail2 "容器 $c 当前处于 $state 状态，要求处于停止状态"
done
[ -f "$ADMINJAR" ] || fail2 "Admin 可运行包不存在：$ADMINJAR（可用 WDATA_ADMIN_JAR 指定；按 docs/guides/runtime-environment.md 构建）"
[ -f "$BUSJAR" ] || fail2 "业务服务可运行包不存在：$BUSJAR（先 cd services/wdata-server && mvn verify 构建）"
for p in 5173 18100 8100; do
  port_free "$p" || fail2 "端口 $p 未空闲（5173 须用 localhost：刷新 Cookie 白名单只认它）"
done
[ -x "$JDK21/bin/java" ] || fail2 "未找到 JDK 21（运行 Admin 需要）：/usr/libexec/java_home -v 21"
[ -x "$JDK17/bin/java" ] || fail2 "未找到 JDK 17（运行业务服务需要）：/usr/libexec/java_home -v 17"

# Read the workbench defaults for the admin account instead of duplicating them here.
read_helper_default() {
  sed -n "s/^export const $1 = process.env.$1 ?? '\(.*\)'$/\1/p" "$REPO_ROOT/apps/web/e2e/helpers.ts" | head -1
}
E2E_USER_VAL="${E2E_USERNAME:-$(read_helper_default E2E_USERNAME)}"
E2E_PASS_VAL="${E2E_PASSWORD:-$(read_helper_default E2E_PASSWORD)}"
[ -n "$E2E_USER_VAL" ] && [ -n "$E2E_PASS_VAL" ] || fail2 "无法确定管理员账号：环境未设且 apps/web/e2e/helpers.ts 无默认值"
READY_TIMEOUT="${WDATA_PG_READY_TIMEOUT_SECONDS:-60}"
case "$READY_TIMEOUT" in ''|*[!0-9]*) fail2 'PostgreSQL 就绪超时必须为 1–300 秒' ;; esac
[ "${#READY_TIMEOUT}" -le 3 ] || fail2 'PostgreSQL 就绪超时必须为 1–300 秒'
READY_TIMEOUT=$((10#$READY_TIMEOUT))
[ "$READY_TIMEOUT" -ge 1 ] && [ "$READY_TIMEOUT" -le 300 ] || fail2 'PostgreSQL 就绪超时必须为 1–300 秒'

echo "=== isolated-stack start $(date) ===" >> "$LOG"

# --- start containers and disposable databases ------------------------------------------------
start_owned() {
  local container="$1" result=0 start_signal=0
  # Defer exit until a successful start has been recorded as ours.
  trap 'start_signal=130' INT
  trap 'start_signal=143' TERM
  trap 'start_signal=129' HUP
  bounded 20 docker start "$container" >/dev/null 2>&1 || result=$?
  if [ "$result" = 0 ]; then
    if [ "$container" = "$PG" ]; then PG_STARTED=1; else REDIS_STARTED=1; fi
  fi
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  [ "$start_signal" = 0 ] || exit "$start_signal"
  [ "$result" = 0 ] || fail2 "容器启动失败或结果未知，请人工核查：$container"
}
start_owned "$PG"
start_owned "$REDIS"
STACKSTART=$(date +%s)
deadline=$(( $(date +%s) + READY_TIMEOUT ))
while :; do
  remaining=$((deadline - $(date +%s)))
  [ "$remaining" -gt 0 ] || fail2 "PostgreSQL 未在 ${READY_TIMEOUT} 秒内就绪"
  [ "$remaining" -le 5 ] || remaining=5
  bounded "$remaining" docker exec "$PG" pg_isready -U postgres -q 2>/dev/null && break
  sleep 1
done
PGPORT="$(bounded 10 docker port "$PG" 5432/tcp 2>/dev/null | sed 's/.*://')"
REDISPORT="$(bounded 10 docker port "$REDIS" 6379/tcp 2>/dev/null | sed 's/.*://')"
[ -n "$PGPORT" ] && [ -n "$REDISPORT" ] || fail2 "无法读取容器端口映射"

ADMROLE=wi19_adm_$(openssl rand -hex 4)
BUSROLE=wi19_biz_$(openssl rand -hex 4)
TARROLE=wi19_ro_$(openssl rand -hex 4)
ADMINDB=wi19_admin_$(openssl rand -hex 4)
BUSDB=wi19_biz_$(openssl rand -hex 4)
TARGETDB=wi19_target_$(openssl rand -hex 4)
ADMPW=$(openssl rand -hex 16)
BUSPW=$(openssl rand -hex 16)
TARPW=$(openssl rand -hex 16)
MASTERKEY=$(openssl rand -base64 32)
MEMBER_USER="member_$(openssl rand -hex 4)"
MEMBER_PW="$(openssl rand -hex 14)A7"
REDISPW="$(bounded 10 docker inspect "$REDIS" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^REDIS_PASSWORD=//p')"

# Pick a Redis DB index whose DBSIZE is 0 (leaves any used index untouched).
for i in 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  n="$(bounded 10 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$i"' DBSIZE' 2>/dev/null | tr -d '[:space:]')"
  if [ "$n" = "0" ]; then REDISIDX=$i; break; fi
done
[ -n "$REDISIDX" ] || fail2 "Redis 没有空闲的库索引（0-15 均非空）"

# Admin database + business database (own schema) + target database (read-only role + two tables).
if ! bounded 30 docker exec -i "$PG" psql -U postgres -v ON_ERROR_STOP=1 <<SQL >/dev/null 2>&1
CREATE ROLE $ADMROLE LOGIN PASSWORD '$ADMPW';
CREATE DATABASE $ADMINDB OWNER $ADMROLE;
CREATE ROLE $BUSROLE LOGIN PASSWORD '$BUSPW';
CREATE DATABASE $BUSDB OWNER $BUSROLE;
\c $BUSDB
CREATE SCHEMA wdata AUTHORIZATION $BUSROLE;
CREATE ROLE $TARROLE LOGIN PASSWORD '$TARPW';
CREATE DATABASE $TARGETDB;
\c $TARGETDB
CREATE TABLE wd_e2e_orders (id bigint PRIMARY KEY, order_name text, amount numeric(10,2));
CREATE TABLE wd_e2e_customers (id bigint PRIMARY KEY, customer_name text, city text);
INSERT INTO wd_e2e_orders VALUES (1, 'e2e-order', 12.34);
INSERT INTO wd_e2e_customers VALUES (1, 'e2e-customer', 'sinuiju');
GRANT CONNECT ON DATABASE $TARGETDB TO $TARROLE;
GRANT USAGE ON SCHEMA public TO $TARROLE;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO $TARROLE;
SQL
then
  fail2 "一次性库/角色/表创建失败（详见 ${LOG}）"
fi
log "databases ready: $ADMINDB $BUSDB(currentSchema=wdata) $TARGETDB(redis db=$REDISIDX)"

# --- boot the isolated Admin (dev profile), first run runs Liquibase ---------------------------
printf 'Service output suppressed to avoid recording credentials.\n' > "$ADMINLOG"
( cd "$ADMINDIR" && exec env PROFILES_ACTIVE=dev SERVER_ADDRESS=127.0.0.1 SERVER_PORT=18100 \
  SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$PGPORT/$ADMINDB?stringtype=unspecified" \
  SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver \
  SPRING_DATASOURCE_USERNAME=$ADMROLE DB_PWD=$ADMPW \
  REDIS_HOST=127.0.0.1 REDIS_PORT=$REDISPORT REDIS_PWD=$REDISPW REDIS_DB=$REDISIDX \
  SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml \
  "$JDK21/bin/java" -jar "$ADMINJAR" ) >/dev/null 2>&1 &
ADMINPID=$!
deadline=$(( $(date +%s) + 300 ))
until curl --connect-timeout 2 --max-time 5 -s -o /dev/null "http://127.0.0.1:18100/"; do
  kill -0 "$ADMINPID" 2>/dev/null || fail2 'Admin 进程提前退出'
  [ "$(date +%s)" -lt "$deadline" ] || fail2 'Admin 未在 300 秒内就绪'
  sleep 2
done

# Disable the login captcha for this instance only: DB update first, then the Redis cache key.
if ! bounded 15 docker exec -i "$PG" psql -U postgres -d "$ADMINDB" -v ON_ERROR_STOP=1 \
  -c "UPDATE sys_option SET value='0' WHERE code='LOGIN_CAPTCHA_ENABLED';" >/dev/null 2>&1; then
  fail2 "sys_option 更新失败"
fi
bounded 10 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$REDISIDX"' --scan --pattern "*LOGIN_CAPTCHA_ENABLED*"' 2>/dev/null > "$TMP/wi19-captcha-keys.txt" || fail2 '验证码缓存扫描失败'
while IFS= read -r key; do
  [ -n "$key" ] || continue
  bounded 10 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$REDISIDX"' DEL "$1"' sh "$key" >/dev/null 2>&1 || fail2 '验证码缓存清理失败'
done < "$TMP/wi19-captcha-keys.txt"
rm -f "$TMP/wi19-captcha-keys.txt"
LEFT="$(bounded 10 docker exec "$REDIS" sh -c 'redis-cli -e -a "$REDIS_PASSWORD" -n '"$REDISIDX"' --scan --pattern "*LOGIN_CAPTCHA_ENABLED*"' 2>/dev/null)" || fail2 '验证码缓存复核失败'
[ -z "$LEFT" ] || fail2 "验证码缓存键仍在"
log "captcha disabled (sys_option updated, redis keys left=0)"

# --- boot the business service -----------------------------------------------------------------
printf 'Service output suppressed to avoid recording credentials.\n' > "$BUSLOG"
( cd "$REPO_ROOT/services/wdata-server" && exec env \
  WDATA_DB_URL="jdbc:postgresql://127.0.0.1:$PGPORT/$BUSDB?currentSchema=wdata" \
  WDATA_DB_USER=$BUSROLE WDATA_DB_PASSWORD=$BUSPW \
  WDATA_IDENTITY_BASE_URL=http://127.0.0.1:18100 \
  WDATA_PORT=8100 WDATA_BIND_ADDRESS=127.0.0.1 \
  WDATA_DS_ENABLED=false WDATA_DATASOURCE_MASTER_KEY=$MASTERKEY \
  WDATA_DATASOURCE_ALLOWED_HOSTS="127.0.0.1:$PGPORT" \
  "$JDK17/bin/java" -jar "$BUSJAR" ) >/dev/null 2>&1 &
BUSPID=$!
deadline=$(( $(date +%s) + 300 ))
until curl --connect-timeout 2 --max-time 5 -s -o /dev/null "http://127.0.0.1:8100/wdata/projects"; do
  kill -0 "$BUSPID" 2>/dev/null || fail2 '业务服务进程提前退出'
  [ "$(date +%s)" -lt "$deadline" ] || fail2 '业务服务未在 300 秒内就绪'
  sleep 2
done

ELAPSED=$(( $(date +%s) - STACKSTART ))
READY_CREATED=1
cat > "$READY" <<EOF
ready $(date)
pg_container=$PG pg_port=$PGPORT redis_container=$REDIS redis_port=$REDISPORT redis_db=$REDISIDX
admin_db=$ADMINDB biz_db=$BUSDB target_db=$TARGETDB roles=$ADMROLE,$BUSROLE,$TARROLE
admin_pid=$ADMINPID biz_pid=$BUSPID boot_seconds=$ELAPSED
EOF
log "stack ready in ${ELAPSED}s; running command"

# --- run the caller's command at the repo root with the documented environment -----------------
export WDATA_ADMIN_URL=http://127.0.0.1:18100
export WDATA_BUSINESS_URL=http://127.0.0.1:8100
export E2E_USERNAME="$E2E_USER_VAL"
export E2E_PASSWORD="$E2E_PASS_VAL"
export E2E_MEMBER_USERNAME="$MEMBER_USER"
export E2E_MEMBER_PASSWORD="$MEMBER_PW"
export WDATA_E2E_TARGET_HOST=127.0.0.1
export WDATA_E2E_TARGET_PORT="$PGPORT"
export WDATA_E2E_TARGET_DATABASE="$TARGETDB"
export WDATA_E2E_TARGET_SCHEMA=public
export WDATA_E2E_TARGET_USERNAME="$TARROLE"
export WDATA_E2E_TARGET_PASSWORD="$TARPW"
export WDATA_PROBE_SQL_COMMAND="[\"docker\",\"exec\",\"-i\",\"$PG\",\"psql\",\"-U\",\"postgres\",\"-d\",\"$BUSDB\",\"-tA\",\"-v\",\"ON_ERROR_STOP=1\"]"
# WDATA_E2E_BROWSER passes through as-is (already inherited when set).

# A signal landing between the fork and `COMMAND_PID=$!` must not run `exit` first: cleanup would then
# see no command PID and leave the freshly started tree behind. As in start_owned, note it, record the
# PID, then leave.
command_signal=0
trap 'command_signal=130' INT
trap 'command_signal=143' TERM
trap 'command_signal=129' HUP
"$@" &
COMMAND_PID=$!
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
[ "$command_signal" = 0 ] || exit "$command_signal"
wait "$COMMAND_PID"
RC=$?
COMMAND_PID=
log "command finished rc=$RC"
exit $RC
