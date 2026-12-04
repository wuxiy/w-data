#!/usr/bin/env node
// One-off helper for the onboarding plans (docs/plans/onboarding/): scan docs
// for template placeholders and template boilerplate that must not survive
// onboarding. Fenced code blocks and HTML comments are skipped, so command
// examples may keep `<host>`-style notation inside fences only.
//
//   node docs/plans/onboarding/check-placeholders.mjs <doc.md | dir> [...]
//
// Exit 0 = clean, 1 = at least one hit (printed as file:line: [rule] excerpt).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const PLACEHOLDER_WORDS =
  "path|paths|notes?|commands?|risk|approach|domains?|capabilities|capability|steps?|other|entry|surface|state|trigger|owner|docs?|host|port|project-name|project|payment|date|name|version|key|token|YYYY-MM-DD";

const RULES = [
  { id: "placeholder-token", pattern: new RegExp(`<(?:${PLACEHOLDER_WORDS})>`, "i"), message: "template placeholder token" },
  // `<auth/permissions>`: slash-joined lowercase words inside angle brackets.
  { id: "placeholder-path", pattern: /<[a-z0-9-]+\/[a-z0-9-]+>/, message: "template placeholder path" },
  // `<fill real command>`, `<human | subagent | none>`, `<fresh | partially stale | …>`,
  // `<high \| medium \| low>`: angle-bracket text made only of lowercase words,
  // separators and spaces.
  { id: "placeholder-phrase", pattern: /<[a-z0-9_./|\\ -]*[\s|][a-z0-9_./|\\ -]*>/, message: "template placeholder phrase" },
  { id: "boilerplate-heading", pattern: /^#{1,6}\s+(?:Fill In|Starter Files|Domain Design Sets)\b/, message: "template boilerplate heading" },
  { id: "boilerplate-sentence", pattern: /Delete this file if it does not apply|Replace (?:every |the )?placeholders?|Optional starter skeleton/, message: "template boilerplate sentence" },
];

function collect(target, out) {
  const info = statSync(target);
  if (info.isDirectory()) {
    for (const entry of readdirSync(target).sort()) collect(join(target, entry), out);
  } else if (target.endsWith(".md")) out.push(target);
}

const files = [];
for (const target of process.argv.slice(2)) collect(target, files);
if (!files.length) {
  console.error("usage: node check-placeholders.mjs <doc.md | dir> [...]");
  process.exit(2);
}

const hits = [];
for (const file of files) {
  let fence = false;
  readFileSync(file, "utf8").split("\n").forEach((line, index) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) { fence = !fence; return; }
    if (fence || /<!--.*-->/.test(line)) return;
    const text = /<!--/.test(line) ? line.slice(0, line.indexOf("<!--")) : line;
    for (const rule of RULES) {
      if (rule.pattern.test(text)) hits.push(`${file}:${index + 1}: [${rule.id}] ${rule.message}\n    ${text.trim().slice(0, 110)}`);
    }
  });
}

if (hits.length) {
  console.error(hits.join("\n"));
  process.exit(1);
}
console.log(`check-placeholders: no template placeholders in ${files.length} doc(s)`);
