#!/usr/bin/env node
// One-off helper for the onboarding plans (docs/plans/onboarding/): every repo
// path cited in backticks inside the given docs must exist.
//
//   node docs/plans/onboarding/check-context-paths.mjs <doc.md> [...]
//
// Resolution mirrors tools/check-doc-references.mjs for backtick paths:
//   - `/a/b`            repo-root absolute (required for roots the reference
//                       checker does not treat as root-relative, e.g. services/,
//                       integrations/, scripts/, experiments/)
//   - docs/, apps/, tools/, .agents/ ...   repo-root relative
//   - ./ or ../         relative to the citing document
// Paths containing glob or placeholder characters are skipped; fenced code is
// skipped. Exit 0 = all cited paths exist, 1 = at least one missing.
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const ROOT_RELATIVE = /^(?:docs|tools|template|src|lib|tests|packages|apps|plugin|missions|\.agents|\.github|\.githooks)\//;

const files = process.argv.slice(2);
if (!files.length) {
  console.error("usage: node check-context-paths.mjs <doc.md> [...]");
  process.exit(2);
}

const missing = [];
for (const file of files) {
  const lines = readFileSync(file, "utf8").split("\n");
  let fence = false;
  lines.forEach((line, index) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) { fence = !fence; return; }
    if (fence) return;
    for (const match of line.matchAll(/`([^`\s]+)`/g)) {
      const target = match[1].split("#")[0];
      if (/[*{}<>$|]/.test(target) || /^(?:https?:|mailto:)/.test(target)) continue;
      let full;
      if (target.startsWith("/")) full = target.slice(1);
      else if (ROOT_RELATIVE.test(target)) full = target;
      else if (target.startsWith("./") || target.startsWith("../")) full = relative(process.cwd(), resolve(dirname(file), target));
      else continue;
      const last = target.split("/").pop();
      // Files only (same scope as the reference checker); directories on demand
      // may legitimately not exist yet.
      if (!/\.[A-Za-z0-9]+$/.test(last)) continue;
      if (!existsSync(full)) missing.push(`${file}:${index + 1}: ${target}`);
    }
  });
}

if (missing.length) {
  console.error(missing.join("\n"));
  process.exit(1);
}
console.log(`check-context-paths: all cited repo paths exist in ${files.length} doc(s)`);
