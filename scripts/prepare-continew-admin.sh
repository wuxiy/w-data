#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  printf 'Usage: %s <continew-admin-git-repository> <empty-output-directory>\n' "$0" >&2
  exit 2
fi

source_repo=$1
destination=$2
root_dir=$(cd "$(dirname "$0")/.." && pwd)
base_revision=e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9

git -C "$source_repo" cat-file -e "${base_revision}^{commit}"
if [ -e "$destination" ] && { [ ! -d "$destination" ] || [ -n "$(ls -A "$destination")" ]; }; then
  printf 'Output must be an empty directory: %s\n' "$destination" >&2
  exit 1
fi
mkdir -p "$destination"
git -C "$source_repo" archive "$base_revision" | tar -x -C "$destination"
patch -s -d "$destination" -p1 < "$root_dir/integrations/continew-admin/0001-enable-postgresql-driver.patch"
patch -s -d "$destination" -p1 < "$root_dir/integrations/continew-admin/0002-disable-snail-job-in-prod.patch"
patch -s -d "$destination" -p1 < "$root_dir/integrations/continew-admin/0003-use-postgresql-dialect.patch"
patch -s -d "$destination" -p1 < "$root_dir/integrations/continew-admin/0004-fix-postgresql-notice-method.patch"
patch -s -d "$destination" -p1 < "$root_dir/integrations/continew-admin/0005-keep-log-on-truncated-response.patch"
cp -R "$root_dir/integrations/continew-admin/overlay/." "$destination/"
printf 'Prepared ContiNew Admin %s with the w-data PostgreSQL and identity overlay.\n' "$base_revision"
