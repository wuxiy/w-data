#!/usr/bin/env bash
# WI18: only the documented association probe and browser suites can run in this disposable stack.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
exec node scripts/isolated-doris-stack.mjs "$@"
