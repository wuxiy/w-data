#!/usr/bin/env bash
# Runs the two w-data mocked-API browser suites under CPU contention. 16 marked busy loops emulate a
# loaded machine; each suite gets 3 independent cold-start runs, and every invocation rebuilds the app
# and starts its own preview server. A run passes only when the command exits 0, a freshly written JSON
# report exists, and the report holds exactly the suite's expected number of tests (project 3,
# datasource 35), each passed within the duration limit.
#
# Usage, from any directory inside the repository:
#   WDATA_E2E_BROWSER=<chrome executable> bash scripts/verify-e2e-under-load.sh
# Port 5173 must be free (the suites fail directly otherwise). Never run this concurrently with
# `pnpm check` or another Playwright suite: all of them use port 5173 and `apps/web/dist`.
#
# Exit codes: 0 every run passed; 1 a run failed, exceeded the duration limit, lost a busy loop or left
# a marked process behind; 2 the environment is not usable; 130 stopped by a signal.
set -uo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
root_dir=$(cd "$script_dir/.." && pwd)
web_dir="$root_dir/apps/web"
work_dir="$root_dir/_tmp/e2e-under-load"
pid_file="$work_dir/busy-loops.pid"

busy_loop_count=16
rounds=3
expected_tests_project=3
expected_tests_datasource=35
max_test_ms=15000
# Not a substring of this script's name or path, so the marker can never match the script itself.
marker=wdata-e2e-busy-loop-9c4e7a

suite_pid=''
overall=0
summary=''

load_averages() {
  local one five rest
  if [ -r /proc/loadavg ]; then
    read -r one five rest < /proc/loadavg
  else
    read -r one five rest < <(sysctl -n vm.loadavg | tr -d '{}')
  fi
  printf '%s / %s' "$one" "$five"
}

# Prints the command line of a PID, or nothing when the PID is gone.
command_of() {
  ps -o command= -p "$1" 2>/dev/null | sed 's/^[[:space:]]*//'
}

# Prints the PIDs of marked busy loops and nothing else: a candidate comes from the marker, and its
# whole command line must then be the loop. Any other process is never matched, so never signalled.
marked_pids() {
  local pid
  while IFS= read -r pid; do
    case "$(command_of "$pid")" in
      "bash -c while :; do :; done $marker") printf '%s\n' "$pid" ;;
    esac
  done < <(pgrep -f -- "$marker" || true)
}

# A busy loop counts as alive only when its recorded PID still runs the marked command.
loops_alive() {
  local pid count=0
  [ -f "$pid_file" ] || { printf '0\n'; return 0; }
  while IFS= read -r pid; do
    case "$(command_of "$pid")" in
      "bash -c while :; do :; done $marker") count=$((count + 1)) ;;
    esac
  done < "$pid_file"
  printf '%s\n' "$count"
}

signal_marked() {
  local signal="$1" pid count=0
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    kill -"$signal" "$pid" 2>/dev/null && count=$((count + 1))
  done <<< "$(marked_pids)"
  printf '%s\n' "$count"
}

wait_until_unmarked() {
  local attempts="${1:-50}" i
  for ((i = 0; i < attempts; i++)); do
    [ -z "$(marked_pids)" ] && return 0
    sleep 0.2
  done
  [ -z "$(marked_pids)" ]
}

clean_stale_loops() {
  local stale count
  stale=$(marked_pids)
  if [ -z "$stale" ]; then
    printf 'No busy loop from an earlier run is left behind.\n'
    return 0
  fi
  count=$(printf '%s\n' "$stale" | wc -l | tr -d ' ')
  printf 'Stopping %s busy loop(s) left by an interrupted run (matched by marker only): %s\n' \
    "$count" "$(printf '%s ' $stale)"
  signal_marked TERM > /dev/null
  wait_until_unmarked && return 0
  printf 'Some of them ignored SIGTERM; sending SIGKILL.\n'
  signal_marked KILL > /dev/null
  wait_until_unmarked
}

start_loops() {
  local i
  : > "$pid_file"
  for ((i = 0; i < busy_loop_count; i++)); do
    bash -c 'while :; do :; done' "$marker" < /dev/null > /dev/null 2>&1 &
    printf '%s\n' "$!" >> "$pid_file"
    disown "$!" 2>/dev/null || true
  done
}

# Signals the process tree this script started for a suite: the command and everything it spawned.
kill_tree() {
  local pid="$1" child
  [ -n "$pid" ] || return 0
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill -TERM "$pid" 2>/dev/null
}

# Rules for a run, all three required: exit code 0, a new JSON report, and a report that holds exactly
# the suite's expected number of tests (argument 2), each passed and none slower than the limit.
# `node` reads the report.
check_report() {
  node - "$1" "$2" "$max_test_ms" <<'EOF'
const [file, expected, limit] = process.argv.slice(2)
let report
try {
  report = JSON.parse(require('node:fs').readFileSync(file, 'utf8'))
} catch {
  console.log(`cannot read the JSON report ${file}`)
  process.exit(1)
}
const tests = []
const collect = suite => {
  for (const nested of suite.suites ?? []) collect(nested)
  tests.push(...(suite.specs ?? []).flatMap(spec => (spec.tests ?? []).map(test => ({ title: spec.title, ...test }))))
}
for (const suite of report.suites ?? []) collect(suite)
const failed = tests.filter(
  test =>
    test.status !== 'expected' ||
    (test.results ?? []).length === 0 ||
    !test.results.every(result => result.status === 'passed')
)
// Playwright reports the timing per result. A test without a numeric duration is never treated as fast.
const durationOf = test => {
  const durations = (test.results ?? []).map(result => result.duration)
  return durations.length > 0 && durations.every(value => typeof value === 'number') ? durations.reduce((sum, value) => sum + value, 0) : NaN
}
const durations = tests.map(durationOf)
const invalid = durations.filter(value => !Number.isFinite(value) || value < 0).length
const longest = Math.max(0, ...durations.filter(Number.isFinite))
console.log(`tests ${tests.length} (expected ${expected}), passed ${tests.length - failed.length}, longest ${longest} ms (limit ${limit} ms)`)
for (const test of failed) console.log(`  failed: ${test.title ?? '?'} status=${test.status}`)
if (invalid > 0) console.log(`  ${invalid} test(s) without a numeric duration`)
process.exit(
  tests.length === Number(expected) && failed.length === 0 && invalid === 0 && longest <= Number(limit) ? 0 : 1
)
EOF
}

# Runs one suite once. The previous same-named JSON report is deleted first, so a report found
# afterwards was written by this invocation. Fills `run_verdict` and `run_line`.
run_suite() {
  local name="$1" round="$2" report="$work_dir/$1-round$2.json" check="$work_dir/$1-round$2.check"
  local log="$work_dir/$1-round$2.log" code started expected
  case "$name" in
    project) expected=$expected_tests_project ;;
    datasource) expected=$expected_tests_datasource ;;
  esac
  rm -f "$report" "$check"
  started=$SECONDS
  (
    cd "$web_dir" || exit 97
    export PLAYWRIGHT_JSON_OUTPUT_NAME="$report"
    case "$name" in
      project) set -- pnpm exec playwright test -c playwright.project.config.ts ;;
      datasource) set -- pnpm exec playwright test -c playwright.datasource.config.ts ;;
    esac
    "$@" --reporter=list,json
  ) < /dev/null > "$log" 2>&1 &
  suite_pid=$!
  wait "$suite_pid"
  code=$?
  suite_pid=''
  run_verdict=0
  run_line="$name round $round: exit $code"
  [ "$code" -eq 0 ] || { run_line="$run_line (non-zero exit)"; run_verdict=1; }
  if [ ! -f "$report" ]; then
    run_line="$run_line, no new JSON report"
    run_verdict=1
  elif ! check_report "$report" "$expected" > "$check"; then
    run_verdict=1
  fi
  [ -f "$check" ] && run_line="$run_line, $(tr '\n' ';' < "$check" | sed 's/;$//')"
  run_line="$run_line, $((SECONDS - started)) s"
}

stop_loops() {
  local pid count
  if [ -f "$pid_file" ]; then
    while IFS= read -r pid; do
      # The command line is checked again before each signal: a recorded PID that no longer runs the
      # marked loop is left alone.
      case "$(command_of "$pid")" in
        "bash -c while :; do :; done $marker") kill -TERM "$pid" 2>/dev/null ;;
      esac
    done < "$pid_file"
  fi
  if wait_until_unmarked; then
    printf 'All busy loops started by this script were stopped; no marked process is left.\n'
    return 0
  fi
  count=$(signal_marked KILL)
  wait_until_unmarked
  printf '%s marked process(es) did not stop on SIGTERM within the bounded wait and were killed; recorded as a failure.\n' "$count"
  return 1
}

on_signal() {
  trap '' INT TERM
  printf '\nStopped by a signal: ending the running suite and cleaning up.\n'
  kill_tree "$suite_pid"
  overall=130
  exit "$overall"
}

on_exit() {
  local leftover
  trap '' INT TERM
  stop_loops || overall=1
  leftover=$(marked_pids)
  if [ -n "$leftover" ]; then
    printf 'Marked processes are still running after cleanup: %s\n' "$(printf '%s ' $leftover)"
    overall=1
  else
    rm -f "$pid_file"
  fi
  printf '\n%s\n' "$summary"
  if [ "$overall" -eq 0 ]; then
    printf 'Under-load verification passed: all %s runs.\n' "$((rounds * 2))"
  else
    printf 'Under-load verification FAILED (exit code %s). Per-run logs and JSON reports: %s\n' \
      "$overall" "$work_dir"
  fi
  exit "$overall"
}

if [ -z "${WDATA_E2E_BROWSER:-}" ]; then
  printf 'WDATA_E2E_BROWSER must name the browser executable; both suites take their browser from it.\n' >&2
  exit 2
fi
if [ -n "${WDATA_E2E_BASE_URL:-}" ]; then
  printf 'WDATA_E2E_BASE_URL must not be set: both suites would use it to override their base address.\n' >&2
  exit 2
fi
if [ ! -d "$web_dir" ]; then
  printf 'apps/web was not found next to this script; run the script from inside the repository.\n' >&2
  exit 2
fi
mkdir -p "$work_dir"
trap 'on_signal' INT TERM
trap 'on_exit' EXIT

clean_stale_loops || overall=1
printf 'Load averages (1 min / 5 min) before the run: %s\n' "$(load_averages)"
start_loops

for ((round = 1; round <= rounds; round++)); do
  alive=$(loops_alive)
  marked=$(marked_pids | wc -l | tr -d ' ')
  if [ "$alive" -ne "$busy_loop_count" ] || [ "$marked" -ne "$busy_loop_count" ]; then
    printf 'Round %s: %s of %s busy loops started by this script are still running (%s marked processes in total); recorded as a failure.\n' \
      "$round" "$alive" "$busy_loop_count" "$marked"
    overall=1
  fi
  printf 'Round %s of %s, load averages (1 min / 5 min): %s\n' "$round" "$rounds" "$(load_averages)"
  for suite in project datasource; do
    run_suite "$suite" "$round"
    summary="$summary$run_line
"
    [ "$run_verdict" -eq 0 ] || overall=1
    printf '  %s\n' "$run_line"
  done
done

printf 'Load averages (1 min / 5 min) after the run: %s\n' "$(load_averages)"
