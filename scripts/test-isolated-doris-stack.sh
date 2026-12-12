#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
exec node --test scripts/test-isolated-doris-stack.mjs
