#!/bin/bash
# Isolated fake Docker integration checks; never invokes a real Docker daemon.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REAL_NODE="$(command -v node)"
export REAL_NODE
BASE="$(mktemp -d /private/tmp/wi19-runner-test.XXXXXX)"
cleanup_test() {
  # Last resort so that a failing run never leaks its own fixtures: only PIDs this test recorded,
  # and only while the command line still carries a fixture marker.
  local file pid
  for file in "$BASE"/*-pid; do
    [ -f "$file" ] || continue
    pid=$(cat "$file" 2>/dev/null) || continue
    case "$(ps -o command= -p "$pid" 2>/dev/null || true)" in
      *wi19-descendant-fixture*|*wi19-runner-fixture*) kill -9 "$pid" 2>/dev/null || true ;;
    esac
  done
  rm -rf "$BASE"
}
trap cleanup_test EXIT
mkdir -p "$BASE/bin" "$BASE/repo/scripts" "$BASE/repo/_tmp/continew-admin-wi3/continew-server/target" "$BASE/repo/services/wdata-server/target" "$BASE/jdk/bin"
sed "s|^LOCK_DIR=.*|LOCK_DIR=$BASE/lock|" "$ROOT/scripts/isolated-stack.sh" > "$BASE/repo/scripts/isolated-stack.sh"
touch "$BASE/repo/_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar" "$BASE/repo/services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar"
cat > "$BASE/bin/docker" <<'EOF'
#!/bin/bash
set -u
case "$1" in
  inspect)
    if [ "${2:-}" = '-f' ]; then
      if [ "${FAULT:-}" = running ]; then echo running; else echo exited; fi
    else printf 'REDIS_PASSWORD=\n'; fi ;;
  start)
    printf 'start %s\n' "$2" >> "$EVENTS"
    if [ "${FAULT:-}" = startsig ] && [[ "$2" != *redis* ]]; then touch "$STARTING"; /bin/sleep 1; fi
    if [ "${FAULT:-}" = start ] && [[ "$2" = *redis* ]]; then echo "$SENTINEL" >&2; exit 1; fi ;;
  stop)
    printf 'stop %s\n' "$2" >> "$EVENTS"
    if [ "${FAULT:-}" = cleanup ] && [[ "$2" != *redis* ]]; then echo "$SENTINEL" >&2; exit 1; fi ;;
  port) echo '127.0.0.1:12345' ;;
  exec)
    shift
    [ "${1:-}" != '-i' ] || shift
    container="$1"; shift
    case "$1" in
      pg_isready)
        [ "${FAULT:-}" != hang ] || exec /bin/sleep 300
        [ "${FAULT:-}" != timeout ] ;;
      psql)
        if [[ " $* " = *'DROP '* || " $* " = *'pg_terminate_backend'* ]]; then
          [[ "$*" =~ wi19_(admin|biz|target|adm|ro)_[0-9a-f]{8} ]] || { echo 'unexpected cleanup target' >&2; exit 1; }
          printf 'sql-cleanup\n' >> "$EVENTS"
          if [ "${FAULT:-}" = dbcleanup ]; then echo "$SENTINEL" >&2; exit 1; fi
        elif [[ " $* " = *' -c '* ]]; then
          :
        else
          /bin/cat >/dev/null
          if [ "${FAULT:-}" = sql ]; then printf 'partial-create\n' >> "$EVENTS"; echo "$SENTINEL" >&2; exit 1; fi
        fi ;;
      sh)
        case "$*" in
          *FLUSHDB*) printf 'redis-flush\n' >> "$EVENTS"; if [ "${FAULT:-}" = rediscleanup ]; then echo "$SENTINEL" >&2; exit 1; fi; echo OK ;;
          *DBSIZE*) echo 0 ;;
        esac ;;
    esac ;;
esac
EOF
cat > "$BASE/bin/node" <<'EOF'
#!/bin/bash
case "${2:-}" in *'createServer'*) exit 0 ;; esac
exec "$REAL_NODE" "$@"
EOF
cat > "$BASE/bin/curl" <<'EOF'
#!/bin/bash
[ "${FAULT:-}" != early ]
EOF
cat > "$BASE/bin/sleep" <<'EOF'
#!/bin/bash
exit 0
EOF
cat > "$BASE/jdk/bin/java" <<'EOF'
#!/bin/bash
echo "$SENTINEL" >&2
[ "${FAULT:-}" != early ] || exit 1
exec /bin/sleep 300
EOF
chmod +x "$BASE/bin/"* "$BASE/jdk/bin/java"
export PATH="$BASE/bin:$PATH" WDATA_JDK21_HOME="$BASE/jdk" WDATA_JDK17_HOME="$BASE/jdk"
export E2E_USERNAME=fixture E2E_PASSWORD="$(openssl rand -hex 16)" SENTINEL="$(openssl rand -hex 16)"
export EVENTS="$BASE/events" STARTING="$BASE/starting"
RUNNER="$BASE/repo/scripts/isolated-stack.sh"

run_case() {
  local scenario="$1" expected="$2" rc ready=30
  # A 1 s budget belongs to the ready-timeout scenarios only. Elsewhere it can be eaten by the
  # whole-second boundary the deadline is computed on, or by one slow probe, turning a pass red.
  case "$scenario" in timeout|hang) ready=1 ;; esac
  : > "$EVENTS"
  set +e
  if [ "$scenario" = child ]; then
    FAULT="$scenario" WDATA_PG_READY_TIMEOUT_SECONDS="$ready" bash "$RUNNER" false "$SENTINEL" >"$BASE/out" 2>&1
  else
    FAULT="$scenario" WDATA_PG_READY_TIMEOUT_SECONDS="$ready" bash "$RUNNER" true "$SENTINEL" >"$BASE/out" 2>&1
  fi
  rc=$?
  set -e
  [ "$rc" = "$expected" ] || { echo "$scenario: expected $expected got $rc" >&2; exit 1; }
  if rg -F -q "$SENTINEL" "$BASE/out" "$BASE/repo/_tmp"; then echo "$scenario: sentinel leaked" >&2; exit 1; fi
  [ ! -e "$BASE/lock" ] || { echo "$scenario: lock left behind" >&2; exit 1; }
}

run_case running 2
! rg -q '^(start|stop) ' "$EVENTS"
run_case start 2
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
! rg -q '^stop .*redis' "$EVENTS"
run_case timeout 2
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
run_case hang 2
run_case sql 2
rg -q '^partial-create$' "$EVENTS"
[ "$(rg -c '^sql-cleanup$' "$EVENTS")" = 9 ]
run_case early 2
run_case dbcleanup 1
[ "$(rg -c '^sql-cleanup$' "$EVENTS")" = 9 ]
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
awk '/^sql-cleanup$/{db=NR} /^redis-flush$/{redis=NR} /^stop wdata-p2-local-20261204$/{pg=NR} /^stop wdata-p2-local-redis-20261204$/{cache=NR} END{exit !(db && db<redis && redis<pg && pg<cache)}' "$EVENTS"
run_case rediscleanup 1
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
run_case cleanup 1
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
run_case success 0
run_case child 1
: > "$EVENTS"
FAULT=success WDATA_PG_READY_TIMEOUT_SECONDS=08 bash "$RUNNER" true "$SENTINEL" >"$BASE/out" 2>&1
! rg -F -q "$SENTINEL" "$BASE/out" "$BASE/repo/_tmp"
: > "$EVENTS"
set +e
FAULT=success WDATA_PG_READY_TIMEOUT_SECONDS=0000 bash "$RUNNER" true >"$BASE/out" 2>&1
rc=$?
set -e
[ "$rc" = 2 ] && ! rg -q '^(start|stop) ' "$EVENTS" && [ ! -e "$BASE/lock" ]

# A signal arriving during a successful start must not lose ownership of that container.
start_signal_case() {   # $1 = signal sent to the runner, $2 = expected runner exit code
  local signal="$1" expected="$2" first rc _
  : > "$EVENTS"
  rm -f "$STARTING"
  FAULT=startsig bash "$RUNNER" true >"$BASE/startsig-out" 2>&1 &
  first=$!
  for _ in $(seq 1 200); do [ ! -e "$STARTING" ] || break; /bin/sleep .05; done
  [ -e "$STARTING" ] || { kill -9 "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo 'start signal fixture did not start' >&2; exit 1; }
  kill -"$signal" "$first"
  set +e
  wait "$first"
  rc=$?
  set -e
  [ "$rc" = "$expected" ] || { echo "start interrupted by $signal returned $rc" >&2; exit 1; }
  [ ! -e "$BASE/lock" ] || { echo "start interrupted by $signal left the lock" >&2; exit 1; }
  rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
  ! rg -q '^start .*redis' "$EVENTS"
  ! rg -q '^stop .*redis' "$EVENTS"
  ! rg -F -q "$SENTINEL" "$BASE/startsig-out" "$BASE/repo/_tmp"
}
start_signal_case TERM 143
start_signal_case HUP 129

# A running instance holds the shared lock through command and cleanup; a contender is inert.
: > "$EVENTS"
FAULT=success bash "$RUNNER" bash -c 'touch "$1"; exec /bin/sleep 300' _ "$BASE/started" >"$BASE/first-out" 2>&1 &
first=$!
for _ in $(seq 1 200); do [ ! -e "$BASE/started" ] || break; /bin/sleep .05; done
[ -e "$BASE/started" ] || { kill "$first" 2>/dev/null || true; wait "$first" || true; echo 'first runner did not start' >&2; exit 1; }
cp "$EVENTS" "$BASE/before"
cp "$BASE/repo/_tmp/wi19-isolated-stack.log" "$BASE/before-log"
set +e
FAULT=success bash "$RUNNER" true "$SENTINEL" >"$BASE/out" 2>&1
rc=$?
set -e
[ "$rc" = 2 ] && cmp -s "$BASE/before" "$EVENTS" && cmp -s "$BASE/before-log" "$BASE/repo/_tmp/wi19-isolated-stack.log" && [ -d "$BASE/lock" ]
kill -TERM "$first"
set +e
wait "$first"
rc=$?
set -e
[ "$rc" = 143 ] && [ ! -e "$BASE/lock" ]
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
! rg -F -q "$SENTINEL" "$BASE/out" "$BASE/first-out" "$BASE/repo/_tmp"
# A subsequent run works; an orphan lock is never taken over automatically.
run_case success 0
mkdir "$BASE/lock"
printf '999999\n' > "$BASE/lock/pid"
: > "$EVENTS"
set +e
FAULT=success bash "$RUNNER" true >"$BASE/out" 2>&1
rc=$?
set -e
[ "$rc" = 2 ] && [ -f "$BASE/lock/pid" ] && [ ! -s "$EVENTS" ]
rm "$BASE/lock/pid"
rmdir "$BASE/lock"
run_case success 0
# --- process-tree cleanup on interrupt -----------------------------------------------------------
# Real waits go through /bin/sleep: the `sleep` the runner sees on PATH is the instant stub.
proc_gone() {   # true once the PID no longer exists or is a zombie (exited, not yet reaped)
  local state
  state="$(ps -o stat= -p "$1" 2>/dev/null | tr -d '[:space:]')"
  [ -z "$state" ] || [[ "$state" == Z* ]]
}
proc_start() { ps -o lstart= -p "$1" 2>/dev/null | tr -s '[:space:]' ' ' | sed 's/^ //;s/ $//'; }
wait_gone() {   # true when every listed PID is gone within ~5 s
  local pid _
  for _ in $(seq 1 100); do
    for pid in "$@"; do proc_gone "$pid" || { /bin/sleep .05; continue 2; }; done
    return 0
  done
  return 1
}
port_free() {   # true when a loopback listener can bind the port again
  "$REAL_NODE" -e 'const s=require("net").createServer();s.on("error",()=>process.exit(1));s.listen(Number(process.argv[1]),"127.0.0.1",()=>s.close())' "$1"
}
port_open() {   # true while something still accepts on the port
  "$REAL_NODE" -e 'const s=require("net").connect(Number(process.argv[1]),"127.0.0.1");s.on("connect",()=>{s.end();process.exit(0)});s.on("error",()=>process.exit(1))' "$1"
}
last_tree_line() { rg -o 'tree-(stopped|left|error)[a-z =0-9]*' "$BASE/repo/_tmp/wi19-isolated-stack.log" | tail -1; }
RUNNER_LOG="$BASE/repo/_tmp/wi19-isolated-stack.log"

cat > "$BASE/descendant.sh" <<'EOF'
#!/bin/bash
# Non-exec multi-level tree under the runner: root bash -> this shell -> a Node listener that holds
# a loopback port and is programmed to write a sentinel file 12 seconds after it starts.
"$REAL_NODE" -e 'const fs=require("fs"),net=require("net"),p=process.argv[1];const s=net.createServer();s.listen(0,"127.0.0.1",()=>{fs.writeFileSync(p+"/descendant-pid",String(process.pid));fs.writeFileSync(p+"/descendant-port",String(s.address().port))});setTimeout(()=>fs.writeFileSync(p+"/late-write","late"),12000);setTimeout(()=>process.exit(0),30000)' "$1" wi19-descendant-fixture &
wait
EOF
descendant_case() {   # $1 = signal sent to the runner, $2 = expected runner exit code
  local signal="$1" expected="$2" first rc port _
  rm -f "$BASE/descendant-pid" "$BASE/descendant-port"
  # A background job of a non-interactive shell inherits SIGINT as ignored, and bash cannot trap
  # what was ignored on entry; job control must be on while the runner is forked for the INT case.
  [ "$signal" != INT ] || set -m
  FAULT=success bash "$RUNNER" bash -c 'bash "$1" "$2" & wait' _ "$BASE/descendant.sh" "$BASE" >"$BASE/tree-out" 2>&1 &
  first=$!
  set +m
  for _ in $(seq 1 300); do [ ! -e "$BASE/descendant-port" ] || break; /bin/sleep .05; done
  [ -e "$BASE/descendant-port" ] || { kill -9 "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo "$signal descendant fixture did not start" >&2; return 1; }
  kill -"$signal" "$first"
  set +e
  wait "$first"
  rc=$?
  set -e
  [ "$rc" = "$expected" ] || { echo "$signal tree termination returned $rc" >&2; return 1; }
  port=$(cat "$BASE/descendant-port")
  port_free "$port" || { echo 'descendant port remained occupied after runner exit' >&2; return 1; }
  wait_gone "$(cat "$BASE/descendant-pid")" || { echo "descendant process still running after $signal" >&2; return 1; }
  [ "$(last_tree_line)" = 'tree-stopped tracked=3 term=3 killed=0' ] || { echo "$signal: unexpected tree summary: $(last_tree_line)" >&2; return 1; }
  [ ! -e "$BASE/lock" ] || { echo "$signal: lock left behind" >&2; return 1; }
  ! rg -F -q "$SENTINEL" "$BASE/tree-out" "$BASE/repo/_tmp" || { echo "$signal: sentinel leaked" >&2; return 1; }
}
# The retained fault regression (red before the tree cleanup existed), for TERM, INT and HUP (what a
# closing terminal sends). HUP here is a regression guard, not a red-to-green proof: bash runs the EXIT
# trap before dying of a fatal signal, so the command-time HUP case already cleaned up; the HUP gap that
# needed the trap is the one during `docker start`, covered by the start-signal block earlier in this file.
descendant_case TERM 143
descendant_case INT 130
descendant_case HUP 129
/bin/sleep 13
[ ! -e "$BASE/late-write" ] || { echo 'descendant wrote after runner exit' >&2; exit 1; }

# Mixed tree under one runner: a listener that exits on TERM, a child that exits 0.6 s after TERM,
# a child that ignores TERM, a child in its own session and process group -- as Playwright launches
# browsers -- that ignores TERM, and a child that spawns a TERM-ignoring child of its own only AFTER
# it has received TERM. An unrelated listener sits next to the runner and must survive its cleanup.
cat > "$BASE/tree-fixture.cjs" <<'EOF'
const { appendFileSync, writeFileSync } = require("node:fs")
const { createServer } = require("node:http")
const { spawn } = require("node:child_process")
const [dir, role] = process.argv.slice(2)

function start(name, options = {}) {
  return spawn(process.execPath, [__filename, dir, name, "wi19-runner-fixture"], { stdio: "ignore", ...options })
}
function report(name) {
  writeFileSync(`${dir}/${name}-pid`, String(process.pid))
}
function heartbeat(file) {
  let ticks = 0
  setInterval(() => appendFileSync(`${dir}/${file}`, `${(ticks += 1)}\n`), 100)
}
// A bare signal listener does not keep Node alive: every role below also holds a timer or a server.
function exitOnTerm(delay = 0) {
  process.on("SIGTERM", () => setTimeout(() => process.exit(0), delay))
  setInterval(() => {}, 60_000)
}
function listen(name) {
  const server = createServer()
  server.listen(0, "127.0.0.1", () => {
    report(name)
    writeFileSync(`${dir}/${name}-port`, String(server.address().port))
  })
}

if (role === "parent") {
  report("parent")
  for (const name of ["listener", "slow", "stubborn", "respawner"]) start(name)
  start("detached", { detached: true }).unref()
  setInterval(() => {}, 60_000)
} else if (role === "listener") {
  listen("listener")
  exitOnTerm()
} else if (role === "slow") {
  report("slow")
  exitOnTerm(600)
} else if (role === "stubborn") {
  report("stubborn")
  process.on("SIGTERM", () => {})
  heartbeat("stubborn-ticks")
} else if (role === "detached") {
  report("detached")
  process.on("SIGTERM", () => {})
  heartbeat("detached-ticks")
} else if (role === "respawner") {
  report("respawner")
  process.on("SIGTERM", () => {
    start("late") // only exists after the runner has taken its first snapshot
    setTimeout(() => process.exit(0), 300)
  })
  setInterval(() => {}, 60_000)
} else if (role === "late") {
  report("late")
  process.on("SIGTERM", () => {})
  heartbeat("late-ticks")
} else if (role === "unrelated") {
  listen("unrelated")
  exitOnTerm()
}
EOF
"$REAL_NODE" "$BASE/tree-fixture.cjs" "$BASE" unrelated wi19-runner-fixture &
for _ in $(seq 1 300); do [ ! -e "$BASE/unrelated-port" ] || break; /bin/sleep .05; done
[ -e "$BASE/unrelated-port" ] || { echo 'unrelated listener did not start' >&2; exit 1; }
unrelated_pid=$(cat "$BASE/unrelated-pid")
unrelated_port=$(cat "$BASE/unrelated-port")
unrelated_start=$(proc_start "$unrelated_pid")
[ "$(ps -o ppid= -p "$unrelated_pid" | tr -d ' ')" = "$$" ] || { echo 'unrelated listener is not a child of this test' >&2; exit 1; }
: > "$EVENTS"
FAULT=success bash "$RUNNER" bash -c '"$1" "$2" "$3" parent wi19-runner-fixture & wait' _ "$REAL_NODE" "$BASE/tree-fixture.cjs" "$BASE" >"$BASE/tree-out" 2>&1 &
first=$!
for _ in $(seq 1 300); do
  { [ -e "$BASE/listener-port" ] && [ -e "$BASE/slow-pid" ] && [ -e "$BASE/stubborn-pid" ] && [ -e "$BASE/detached-pid" ] && [ -e "$BASE/respawner-pid" ]; } && break
  /bin/sleep .05
done
for file in parent-pid listener-port slow-pid stubborn-pid detached-pid respawner-pid; do
  [ -e "$BASE/$file" ] || { kill -TERM "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo "tree fixture did not report $file" >&2; exit 1; }
done
# The detached leaf must really sit outside the group of its siblings (own group, session leader),
# so that a signal to the command's process group could never reach it.
detached_pid=$(cat "$BASE/detached-pid")
detached_pgid=$(ps -o pgid= -p "$detached_pid" | tr -d '[:space:]')
detached_stat=$(ps -o stat= -p "$detached_pid" | tr -d '[:space:]')
[[ "$detached_stat" == *s* ]] && [ "$detached_pgid" = "$detached_pid" ] || { kill -TERM "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo 'detached fixture is not in a session and process group of its own' >&2; exit 1; }
[ "$detached_pgid" != "$(ps -o pgid= -p "$(cat "$BASE/slow-pid")" | tr -d '[:space:]')" ] || { kill -TERM "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo 'detached fixture shares the process group of its sibling' >&2; exit 1; }
kill -TERM "$first"
set +e
wait "$first"
rc=$?
set -e
[ "$rc" = 143 ] || { echo "mixed tree termination returned $rc" >&2; exit 1; }
tree_pids=()
for name in parent listener slow stubborn detached respawner; do
  [ -e "$BASE/$name-pid" ] || { echo "tree fixture did not report $name-pid" >&2; exit 1; }
  tree_pids+=("$(cat "$BASE/$name-pid")")
done
wait_gone "${tree_pids[@]}" || { echo 'tree member still running after runner exit' >&2; exit 1; }
[ -e "$BASE/late-pid" ] || { echo 'respawner never spawned its late child' >&2; exit 1; }
wait_gone "$(cat "$BASE/late-pid")" || { echo 'child spawned during cleanup outlived the runner' >&2; exit 1; }
port_free "$(cat "$BASE/listener-port")" || { echo 'listener port remained occupied after runner exit' >&2; exit 1; }
ticks_before="$(cat "$BASE/stubborn-ticks" "$BASE/detached-ticks" "$BASE/late-ticks" | wc -l | tr -d ' ')"
[ "$ticks_before" -gt 0 ] || { echo 'TERM-ignoring descendants never ticked' >&2; exit 1; }
/bin/sleep 1
ticks_after="$(cat "$BASE/stubborn-ticks" "$BASE/detached-ticks" "$BASE/late-ticks" | wc -l | tr -d ' ')"
[ "$ticks_before" = "$ticks_after" ] || { echo 'a TERM-ignoring descendant kept running after runner exit' >&2; exit 1; }
# Exactly the three TERM-ignoring processes needed KILL; everything else left on TERM.
[ "$(last_tree_line)" = 'tree-stopped tracked=8 term=8 killed=3' ] || { echo "unexpected tree summary: $(last_tree_line)" >&2; exit 1; }
! proc_gone "$unrelated_pid" || { echo 'runner cleanup killed an unrelated listener' >&2; exit 1; }
[ "$(proc_start "$unrelated_pid")" = "$unrelated_start" ] || { echo 'unrelated listener is no longer the same process' >&2; exit 1; }
port_open "$unrelated_port" || { echo 'unrelated listener no longer accepts connections' >&2; exit 1; }
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
[ ! -e "$BASE/lock" ] || { echo 'lock left behind' >&2; exit 1; }
! rg -F -q "$SENTINEL" "$BASE/tree-out" "$BASE/repo/_tmp" || { echo 'sentinel leaked' >&2; exit 1; }
kill -TERM "$unrelated_pid"
wait "$unrelated_pid" 2>/dev/null || true

# A tree helper that cannot run must not read as success: the cleanup reports the failure, still
# attempts every other step and keeps the run non-zero. The surviving listener proves the report is
# about a real leak, so this test retires it itself.
mkdir -p "$BASE/psfail"
# Only the helper's whole-table snapshot has to fail. The single-parent lookup (`ps -o ppid=`) by which
# stop_service proves a PID is still the runner's own child goes through to the real ps, otherwise this
# scenario would leave its own fake JVMs behind for 300 s.
cat > "$BASE/psfail/ps" <<'EOF'
#!/bin/bash
[ "${1:-}" = -o ] && [ "${2:-}" = ppid= ] && exec /bin/ps "$@"
exit 3
EOF
chmod +x "$BASE/psfail/ps"
rm -f "$BASE/descendant-pid" "$BASE/descendant-port"
: > "$EVENTS"
PATH="$BASE/psfail:$PATH" FAULT=success bash "$RUNNER" bash -c 'bash "$1" "$2" & wait' _ "$BASE/descendant.sh" "$BASE" >"$BASE/tree-out" 2>&1 &
first=$!
for _ in $(seq 1 300); do [ ! -e "$BASE/descendant-port" ] || break; /bin/sleep .05; done
[ -e "$BASE/descendant-port" ] || { kill -9 "$first" 2>/dev/null || true; wait "$first" 2>/dev/null || true; echo 'ps-failure descendant fixture did not start' >&2; exit 1; }
kill -TERM "$first"
set +e
wait "$first"
rc=$?
set -e
[ "$rc" = 143 ] || { echo "tree helper failure returned $rc" >&2; exit 1; }
rg -q '清理失败' "$BASE/tree-out" || { echo 'tree helper failure was not reported to the caller' >&2; exit 1; }
rg -q 'ERROR: command process tree stop failed' "$RUNNER_LOG" || { echo 'tree helper failure was not logged' >&2; exit 1; }
rg -q 'ERROR: cleanup incomplete' "$RUNNER_LOG" || { echo 'tree helper failure did not mark the cleanup incomplete' >&2; exit 1; }
[ "$(last_tree_line)" = 'tree-error reason=exception' ] || { echo "unexpected tree summary: $(last_tree_line)" >&2; exit 1; }
[ "$(rg -c '^sql-cleanup$' "$EVENTS")" = 9 ] || { echo 'tree helper failure skipped the database cleanup' >&2; exit 1; }
! rg -q 'ERROR: (business|Admin) process stop failed' "$RUNNER_LOG" || { echo 'services could not be stopped while the tree helper was broken' >&2; exit 1; }
rg -q '^stop wdata-p2-local-20261204$' "$EVENTS"
rg -q '^stop wdata-p2-local-redis-20261204$' "$EVENTS"
[ ! -e "$BASE/lock" ] || { echo 'lock left behind' >&2; exit 1; }
port_open "$(cat "$BASE/descendant-port")" || { echo 'ps-failure fixture no longer demonstrates the leak' >&2; exit 1; }
! rg -F -q "$SENTINEL" "$BASE/tree-out" "$BASE/repo/_tmp" || { echo 'sentinel leaked' >&2; exit 1; }
leak_pid=$(cat "$BASE/descendant-pid")
case "$(ps -o command= -p "$leak_pid" 2>/dev/null || true)" in
  *wi19-descendant-fixture*) kill -9 "$leak_pid" ;;
  *) echo 'leaked listener identity mismatch' >&2; exit 1 ;;
esac

# The tree helper proves the root is still the runner's own child before it signals anything, so that
# a command PID which was reaped and handed to an unrelated process is never followed. PID reuse cannot
# be produced deterministically here, so the helper is exercised directly (same program text the runner
# embeds): a root whose parent is NOT the PID named as runner is refused without one signal, the real
# parent is still served, and the old call shape without a runner PID is refused as well.
TREE_PROGRAM="$(sed -n "/^TREE_STOP_PROGRAM='\$/,/^'\$/p" "$RUNNER" | sed '1d;$d')"
[ -n "$TREE_PROGRAM" ] || { echo 'tree helper program was not found in the runner' >&2; exit 1; }
rm -f "$BASE/root-pid" "$BASE/root-child-pid" "$BASE/root-signalled"
"$REAL_NODE" -e '
const { spawn } = require("node:child_process")
const { writeFileSync, appendFileSync } = require("node:fs")
const dir = process.argv[1]
const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 60000)", "wi19-runner-fixture"], { stdio: "ignore" })
writeFileSync(`${dir}/root-pid`, String(process.pid))
writeFileSync(`${dir}/root-child-pid`, String(child.pid))
for (const name of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(name, () => { appendFileSync(`${dir}/root-signalled`, `${name}\n`); process.exit(0) })
setInterval(() => {}, 60000)
' "$BASE" wi19-runner-fixture &
for _ in $(seq 1 200); do [ ! -e "$BASE/root-child-pid" ] || break; /bin/sleep .05; done
[ -e "$BASE/root-child-pid" ] || { echo 'root identity fixture did not start' >&2; exit 1; }
root=$(cat "$BASE/root-pid")
root_child=$(cat "$BASE/root-child-pid")
[ "$(ps -o ppid= -p "$root" | tr -d ' ')" = "$$" ] || { echo 'root identity fixture is not a child of this test' >&2; exit 1; }
/bin/sleep 0.2
rc=0
out="$("$REAL_NODE" -e "$TREE_PROGRAM" "$root" "$root" 2>&1)" || rc=$?
[ "$rc" = 2 ] && [ "$out" = "tree-error reason=root-not-ours pid=$root" ] || { echo "root not owned by the runner was not refused: rc=$rc out=$out" >&2; exit 1; }
/bin/sleep 0.5
! proc_gone "$root" && ! proc_gone "$root_child" || { echo "tree helper signalled a root that is not the runner's child: $out" >&2; exit 1; }
[ ! -e "$BASE/root-signalled" ] || { echo 'unowned root received a signal' >&2; exit 1; }
rc=0
out="$("$REAL_NODE" -e "$TREE_PROGRAM" "$root" 2>&1)" || rc=$?
[ "$rc" = 2 ] && [ "$out" = 'tree-error reason=bad-runner' ] || { echo "call without a runner PID was not refused: rc=$rc out=$out" >&2; exit 1; }
! proc_gone "$root" || { echo 'call without a runner PID stopped the root' >&2; exit 1; }
[ ! -e "$BASE/root-signalled" ] || { echo 'root received a signal from a call without a runner PID' >&2; exit 1; }
rc=0
out="$("$REAL_NODE" -e "$TREE_PROGRAM" "$$" "$root" 2>&1)" || rc=$?
[ "$rc" = 0 ] && [ "$out" = 'tree-stopped tracked=2 term=2 killed=0' ] || { echo "own child was not stopped: rc=$rc out=$out" >&2; exit 1; }
wait_gone "$root" "$root_child" || { echo 'own child survived the tree helper' >&2; exit 1; }
[ "$(cat "$BASE/root-signalled" 2>/dev/null)" = SIGTERM ] || { echo 'own child did not receive exactly one TERM' >&2; exit 1; }
wait "$root" 2>/dev/null || true
echo 'isolated-stack fake fault tests: PASS'
