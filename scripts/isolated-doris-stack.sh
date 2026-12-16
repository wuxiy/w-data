#!/usr/bin/env bash
# WI18: only the commands listed by `plan` in isolated-doris-stack.mjs can run in this disposable stack:
# --backend, the datasource association probe (alone or with the permissions Playwright suite), the Doris
# Playwright suite, and the project scheduler contract probe (alone, no Playwright).
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
exec node scripts/isolated-doris-stack.mjs "$@"
