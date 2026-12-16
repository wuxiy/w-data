#!/usr/bin/env node
// 台账锚点漂移检查脚本（M10-WI52 Phase 1 交付）。
// 用法（仓库根运行）：
//   node scripts/qdata-reference/anchors.mjs --check --domain <目录名>
//   node scripts/qdata-reference/anchors.mjs --print --domain <目录名>
// 目录是 docs/references/qdata-1.6.11/ledgers/ 下的一个域目录。
// 检查范围：各台账 wdata_evidence 列（按表头定位）里「路径:行号」且能解析到仓库内现有文件的引用，
// 以及备注列里 docs/testing/ 与 docs/logs/ 下的「路径:行号」引用；token 切分复用 ledger.mjs 的
// tokenizeCell。`/` 开头的路径、快照内的路径与其他形状的文本不查。
// 基线：台账行最后一次提交（git blame）时被引用行的内容，与当前工作区内容比较；两边先去首尾
// 空白并把连续空白压成一个。归一化后不同或行号越界即漂移。行未提交（工作区改过）只查行号
// 越界并单列；被引用文件未被 Git 跟踪或已不存在、写入提交读不到被引用文件的条目单列为无法核对。
// --check 有漂移、越界或无法核对条目时退出 1，打印按台账与按被引用文件的数量；无漂移退出 0。
// --print 逐条列出（台账文件、行号、引用、写入时的那一行内容），原内容在当前文件按同样归一化
// 恰好一处命中时附建议行号。
// 退出码与 ledger.mjs 一致：域目录或 scope.json 缺失退出 1；不在 Git 仓库退出 2。
// 报告写标准输出，错误写标准错误。LEDGER_ROOT 与 ledger.mjs 同义；ANCHORS_REPO_ROOT 仅用于在
// 临时 Git 仓库里验证本脚本。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { csvTable, parseCsv } from './build.mjs';
import { tokenizeCell } from './ledger.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.ANCHORS_REPO_ROOT
  ? path.resolve(process.env.ANCHORS_REPO_ROOT)
  : path.resolve(SCRIPT_DIR, '..', '..');
const LEDGERS_ROOT = process.env.LEDGER_ROOT
  ? path.resolve(process.env.LEDGER_ROOT)
  : path.join(REPO_ROOT, 'docs', 'references', 'qdata-1.6.11', 'ledgers');

const REF_RE = /^([^:\s]+):(\d+)$/;
const ZERO_SHA = '0'.repeat(40);
const NOTE_PREFIX_RE = /^docs\/(?:testing|logs)\//;

// 与 ledger.mjs 的 normalizeWs 同语义：去首尾空白并把连续空白压成一个。
function normalizeWs(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function git(args) {
  return spawnSync('git', ['-C', REPO_ROOT, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// 每条 CSV 记录（含表头）的起始行号（1 起）；引号内的换行不算新记录。
function csvRecordStartLines(text) {
  const lines = text.split('\n');
  const starts = [];
  let inQuotes = false;
  let lineNo = 0;
  for (const line of lines) {
    lineNo += 1;
    if (!inQuotes) starts.push(lineNo);
    let q = 0;
    for (let i = 0; i < line.length; i += 1) if (line[i] === '"') q += 1;
    if (q % 2 === 1) inQuotes = !inQuotes;
  }
  return starts;
}

function collectRefs(domainDir) {
  const refs = [];
  const files = fs.readdirSync(domainDir).filter((f) => f.endsWith('.csv')).sort();
  for (const file of files) {
    const rel = `docs/references/qdata-1.6.11/ledgers/${path.basename(domainDir)}/${file}`;
    const text = fs.readFileSync(path.join(domainDir, file), 'utf8');
    const table = parseCsv(text);
    if (!table.length) continue;
    const header = table[0];
    const wdataIdx = header.indexOf('wdata_evidence');
    const noteIdx = header.indexOf('note');
    if (wdataIdx < 0 && noteIdx < 0) continue;
    const starts = csvRecordStartLines(text);
    const rows = csvTable(text).map((r, i) => ({ cells: header.map((h) => r[h] ?? ''), line: starts[i + 1] }));
    for (const row of rows) {
      const picks = [];
      if (wdataIdx >= 0) picks.push({ cell: row.cells[wdataIdx], kind: 'wdata_evidence' });
      if (noteIdx >= 0) picks.push({ cell: row.cells[noteIdx], kind: 'note' });
      for (const { cell, kind } of picks) {
        for (const tok of tokenizeCell(cell)) {
          const bare = tok.replaceAll('`', '');
          const m = REF_RE.exec(bare);
          if (!m || !bare.includes('/') || m[1].startsWith('/') || m[1].split('/').includes('..') || Number(m[2]) < 1) continue;
          const p = m[1];
          if (kind === 'note' && !NOTE_PREFIX_RE.test(p)) continue;
          refs.push({ ledgerFile: file, ledgerRel: rel, rowLine: row.line, kind, token: bare, refPath: p, refLine: Number(m[2]) });
        }
      }
    }
  }
  return refs;
}

function lineMapOfBlame(file) {
  const r = git(['blame', '--porcelain', '--', file]);
  if (r.status !== 0) return null;
  const map = new Map();
  for (const line of r.stdout.split('\n')) {
    const m = /^([0-9a-f]{40}) (\d+) (\d+)/.exec(line);
    if (m) map.set(Number(m[3]), m[1]);
  }
  return map;
}

async function main() {
  const args = { mode: null, domain: null };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check' || a === '--print') args.mode = a.slice(2);
    else if (a === '--domain') { args.domain = argv[i + 1]; i += 1; }
    else { console.error(`未知参数：${a}`); process.exit(1); }
  }
  if (!args.mode) { console.error('需要 --check 或 --print'); process.exit(1); }
  if (!args.domain) { console.error('需要 --domain <目录名>'); process.exit(1); }
  const domainDir = path.join(LEDGERS_ROOT, args.domain);
  if (!fs.existsSync(domainDir) || !fs.statSync(domainDir).isDirectory()) {
    console.error(`找不到域目录 ${args.domain}`);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(domainDir, 'scope.json'))) {
    console.error(`找不到 ${args.domain}/scope.json`);
    process.exit(1);
  }
  const inside = git(['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    console.error(`不在 Git 仓库里：${REPO_ROOT}`);
    process.exit(2);
  }

  const refs = collectRefs(domainDir);
  const textCache = new Map();
  const showCache = new Map();
  const trackedCache = new Map();
  const blameCache = new Map();
  const readLines = (rel) => {
    if (!textCache.has(rel)) textCache.set(rel, fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').split('\n'));
    return textCache.get(rel);
  };
  const isTracked = (rel) => {
    if (!trackedCache.has(rel)) trackedCache.set(rel, git(['ls-files', '--', rel]).stdout.trim() !== '');
    return trackedCache.get(rel);
  };
  const showLine = (sha, rel, lineNo) => {
    const key = `${sha}:${rel}`;
    if (!showCache.has(key)) {
      const r = git(['show', `${sha}:${rel}`]);
      showCache.set(key, r.status === 0 ? r.stdout.split('\n') : null);
    }
    const lines = showCache.get(key);
    return lines === null ? undefined : lines[lineNo - 1];
  };

  const results = [];
  for (const ref of refs) {
    const abs = path.join(REPO_ROOT, ref.refPath);
    const exists = fs.existsSync(abs) && fs.statSync(abs).isFile();
    if (!exists) {
      results.push({ ...ref, verdict: 'unverifiable', reason: '被引用文件不存在' });
      continue;
    }
    if (!blameCache.has(ref.ledgerRel)) blameCache.set(ref.ledgerRel, lineMapOfBlame(ref.ledgerRel));
    const blame = blameCache.get(ref.ledgerRel);
    // 台账文件本身取不到 blame（例如整个文件未跟踪）时按整文件未提交处理。
    const sha = blame === null ? ZERO_SHA : blame.get(ref.rowLine);
    if (sha === undefined) {
      results.push({ ...ref, verdict: 'unverifiable', reason: 'git blame 未给出该台账行的写入提交' });
      continue;
    }
    const curLines = readLines(ref.refPath);
    if (sha === ZERO_SHA) {
      // 行未提交：取不到「写入时」的内容，只查行号不越界（是否被 Git 跟踪不影响行号核对）。
      if (ref.refLine > curLines.length) results.push({ ...ref, verdict: 'oob', curLines: curLines.length });
      else results.push({ ...ref, verdict: 'uncommitted' });
      continue;
    }
    if (!isTracked(ref.refPath)) {
      results.push({ ...ref, verdict: 'unverifiable', reason: '被引用文件未被 Git 跟踪' });
      continue;
    }
    if (ref.refLine > curLines.length) {
      results.push({ ...ref, verdict: 'oob', curLines: curLines.length, sha });
      continue;
    }
    const oldLine = showLine(sha, ref.refPath, ref.refLine);
    if (oldLine === undefined) {
      results.push({ ...ref, verdict: 'unverifiable', reason: `写入提交 ${sha.slice(0, 7)} 里读不到被引用文件或行`, sha });
      continue;
    }
    if (normalizeWs(oldLine) !== normalizeWs(curLines[ref.refLine - 1])) {
      const hits = [];
      curLines.forEach((l, i) => { if (normalizeWs(l) === normalizeWs(oldLine)) hits.push(i + 1); });
      results.push({
        ...ref, verdict: 'drift', sha, oldLine, suggestLine: hits.length === 1 ? hits[0] : null, hitCount: hits.length,
      });
      continue;
    }
    results.push({ ...ref, verdict: 'ok', sha });
  }

  const drift = results.filter((r) => r.verdict === 'drift');
  const oob = results.filter((r) => r.verdict === 'oob');
  const unverifiable = results.filter((r) => r.verdict === 'unverifiable');
  const uncommitted = results.filter((r) => r.verdict === 'uncommitted');
  const ok = results.filter((r) => r.verdict === 'ok');
  const uncommittedRows = new Set(uncommitted.map((r) => `${r.ledgerFile}:${r.rowLine}`));
  const countBy = (list, key) => {
    const m = new Map();
    for (const r of list) m.set(r[key], (m.get(r[key]) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('、') || '（无）';
  };
  const problemEntries = args.mode === 'print' ? [...drift, ...oob] : [...drift, ...oob, ...unverifiable];
  const counted = args.mode === 'print' ? [...drift, ...oob] : problemEntries;

  if (args.mode === 'print') {
    console.log(`anchors print --domain ${args.domain}`);
    for (const r of problemEntries) {
      console.log(`- ${r.ledgerFile} 第 ${r.rowLine} 行（${r.kind}） ${r.token} ${r.verdict === 'oob' ? '越界' : '内容已变'}`);
      if (r.oldLine !== undefined) {
        console.log(`  写入时（${r.sha.slice(0, 7)}）：${normalizeWs(r.oldLine)}`);
        console.log(r.suggestLine === null
          ? `  建议行号：无唯一命中（按同样归一化命中 ${r.hitCount} 处）`
          : `  建议行号：${r.refPath}:${r.suggestLine}`);
      }
    }
    console.log(`内容核对 ${ok.length + drift.length} 处，其中漂移 ${drift.length} 处；越界 ${oob.length} 处；未提交 ${uncommittedRows.size} 行（${uncommitted.length} 处仅查行号）；无法核对 ${unverifiable.length} 处`);
    console.log(`按台账：${countBy([...drift, ...oob], 'ledgerFile')}`);
    console.log(`按被引用文件：${countBy([...drift, ...oob], 'refPath')}`);
    process.exit(0);
  }

  console.log(`anchors check --domain ${args.domain}`);
  console.log(`内容核对 ${ok.length + drift.length} 处，其中漂移 ${drift.length} 处；越界 ${oob.length} 处；未提交 ${uncommittedRows.size} 行（${uncommitted.length} 处仅查行号，未做内容核对）；无法核对 ${unverifiable.length} 处`);
  console.log(`按台账：${countBy(counted, 'ledgerFile')}`);
  console.log(`按被引用文件：${countBy(counted, 'refPath')}`);
  if (problemEntries.length) {
    console.log('问题清单：');
    for (const r of problemEntries) {
      if (r.verdict === 'drift') {
        console.log(`- ${r.ledgerFile} 第 ${r.rowLine} 行（${r.kind}） ${r.token}：内容已变（写入提交 ${r.sha.slice(0, 7)}）${r.suggestLine === null ? '' : `；建议 ${r.refPath}:${r.suggestLine}`}`);
      } else if (r.verdict === 'oob') {
        console.log(`- ${r.ledgerFile} 第 ${r.rowLine} 行（${r.kind}） ${r.token}：行号越界（当前文件 ${r.curLines} 行）`);
      } else {
        console.log(`- ${r.ledgerFile} 第 ${r.rowLine} 行（${r.kind}） ${r.token}：无法核对（${r.reason}）`);
      }
    }
    process.exit(1);
  }
  process.exit(0);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}
