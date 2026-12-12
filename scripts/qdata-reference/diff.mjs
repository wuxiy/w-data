#!/usr/bin/env node
/** 比较两个固定快照的 Git tree；仅读取对象，不访问工作区文件内容。 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csvRow } from './build.mjs';

const versions = [
  ['QDATA_OLD_SNAPSHOT_DIR', '5a455b421e07c1ac567930b6e7547e3f4c110e23'],
  ['QDATA_SNAPSHOT_DIR', '389fd38ba9356273d38a95f09754611a4df77419'],
];
function git(dir, ...args) {
  const result = spawnSync('git', ['--no-optional-locks', '-C', dir, ...args], { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} 失败：${result.stderr}`);
  return result.stdout;
}
function readTree([variable, commit]) {
  const dir = process.env[variable];
  if (!dir) throw new Error(`缺少 ${variable}`);
  if (git(dir, 'rev-parse', 'HEAD').trim() !== commit) throw new Error(`${variable} 提交不匹配`);
  if (git(dir, 'status', '--porcelain').trim()) throw new Error(`${variable} 工作区不干净`);
  if (variable === 'QDATA_SNAPSHOT_DIR' && git(dir, 'rev-parse', 'v1.6.11^{commit}').trim() !== commit) throw new Error('标签不匹配');
  return new Map(git(dir, 'ls-tree', '-r', '-z', 'HEAD').split('\0').filter(Boolean).map((entry) => {
    const tab = entry.indexOf('\t');
    return [entry.slice(tab + 1), entry.slice(0, tab)];
  }));
}
function category(name) {
  if (/(^|\/)(LICENSE|LICENCE|COPYING)(\.[^/]*)?$/i.test(name)) return 'license';
  if (/\.sql$/i.test(name)) return 'sql';
  if (/(^|\/)(pom\.xml|package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock)$/i.test(name)) return 'dependency';
  return 'source-or-other';
}
try {
  if (!['--write', '--check'].includes(process.argv[2]) || process.argv.length !== 3) throw new Error('用法：diff.mjs --write | --check');
  const [oldTree, newTree] = versions.map(readTree);
  const names = [...new Set([...oldTree.keys(), ...newTree.keys()])].sort();
  const rows = [['change', 'category', 'path', 'old_tree_entry', 'new_tree_entry']];
  for (const name of names) {
    const oldEntry = oldTree.get(name) || '', newEntry = newTree.get(name) || '';
    if (oldEntry === newEntry) continue;
    rows.push([!oldEntry ? 'added' : !newEntry ? 'deleted' : 'modified', category(name), name, oldEntry, newEntry]);
  }
  const output = rows.map(csvRow).join('\n') + '\n';
  const filename = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv');
  if (process.argv[2] === '--write') fs.writeFileSync(filename, output);
  else if (!fs.existsSync(filename) || fs.readFileSync(filename, 'utf8') !== output) throw new Error('tree 差分清单缺失或不一致');
  console.log(`tree 差分 ${rows.length - 1} 项；${process.argv[2]} 完成`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
