#!/usr/bin/env node
// qData 业务域对照台账校验脚本（M4-WI39 Phase 1 交付，WI38 至 WI45 的其余域复用）。
// 用法（仓库根运行，QDATA_SNAPSHOT_DIR 指向固定提交的只读快照）：
//   node scripts/qdata-reference/ledger.mjs --check   --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --print-anchors --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --write   --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --summary --domain <目录名>
// 退出码：0 通过；1 台账与锚点/取值/证据规则不一致（打印差异）；2 快照缺失、提交不符或工作区不干净。
// 快照只当数据读取，内容一律经 build.mjs 的 loadSnapshot / BlobReader 取已提交的 blob。
// scope.json 未声明 types 的域不检查类型对照锚点（类型对照是数据源域特有的锚点）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  loadSnapshot, readBlobText, stripJsComments, csvTable,
} from './build.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
// 默认读仓库内的台账目录；LEDGER_ROOT 仅用于在 _tmp/ 下对台账副本做反例验证（Phase 3 Proof）。
const LEDGERS_ROOT = process.env.LEDGER_ROOT
  ? path.resolve(process.env.LEDGER_ROOT)
  : path.join(REPO_ROOT, 'docs', 'references', 'qdata-1.6.9', 'ledgers');
const ROADMAP_REL = 'docs/roadmaps/qdata-migration-roadmap.md';

const STATS_START = '<!-- qdata-reference:stats start -->';
const STATS_END = '<!-- qdata-reference:stats end -->';

// 各台账的状态取值（与各域总览 README.md 的“状态取值”一节保持一致）。
const STATUS_SETS = {
  menus: ['已映射', '部分映射', '未映射', '有意不同', '待所有者裁定'],
  apis: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定'],
  pages: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定'],
  types: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定'],
  fields: ['保留', '经验证映射', '只读历史', '明确未支持'],
};

// 每行的 w-data 侧列（至少一列非空）：证据、落点、行为、note、owner_ledger、used_by。
const WDATA_SIDE_COLUMNS = {
  menus: ['wdata_target', 'wdata_evidence', 'note'],
  apis: ['wdata_endpoint', 'wdata_evidence', 'used_by', 'owner_ledger', 'note'],
  fields: ['wdata_target', 'wdata_type', 'wdata_evidence', 'note'],
  pages: ['wdata_behavior', 'wdata_evidence', 'note'],
  types: ['wdata_target', 'wdata_evidence', 'note'],
};

const CSV_FILES = {
  menus: 'menus.csv',
  apis: 'apis.csv',
  fields: 'fields.csv',
  pages: 'pages.csv',
  types: 'types.csv',
};

// 状态意味着有承接方却没写工作项编号的行由 --summary 列出（不是 --check 的失败项）。
const SUCCESSOR_STATUSES = ['未实现', '未映射', '部分实现', '部分映射', '归属其他域', '待参考环境核验'];

const PAGE_ELEMENT_PATTERNS = [
  { kind: 'action', re: 'v-hasPermi' },
  { kind: 'form_item', re: '<el-form-item' },
  { kind: 'table_column', re: '<el-table-column' },
  { kind: 'dialog', re: '<el-dialog' },
  { kind: 'switch', re: '<el-switch' },
];

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

class Problems {
  constructor() { this.items = []; }
  add(msg) { this.items.push(msg); }
  get count() { return this.items.length; }
}

function stripHtmlCommentsKeepLines(text) {
  // 剥离 HTML 注释但保留换行与列位置，使剥离后的下标仍能换算出原文件行号。
  return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

function stripJsCommentsKeepLines(text) {
  // 与 build.mjs 的 stripJsComments 同语义（同一段状态机写法），但注释内容换成空白并保留换行，
  // 使剥离后的下标仍能换算原行号；用于 Vue script 部分。
  const n = text.length;
  const out = [];
  let state = 'code';
  let esc = false;
  for (let i = 0; i < n; i += 1) {
    const c = text[i];
    if (state === 'code') {
      if (c === '\'') { out.push(c); state = 'sq'; }
      else if (c === '"') { out.push(c); state = 'dq'; }
      else if (c === '`') { out.push(c); state = 'tpl'; }
      else if (c === '/' && text[i + 1] === '/') { out.push('  '); state = 'lc'; i += 1; }
      else if (c === '/' && text[i + 1] === '*') { out.push('  '); state = 'bc'; i += 1; }
      else out.push(c);
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      out.push(c);
      const q = state === 'sq' ? '\'' : '"';
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === q) state = 'code';
      continue;
    }
    if (state === 'tpl') {
      out.push(c);
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === '`') state = 'code';
      continue;
    }
    if (state === 'lc') {
      out.push(c === '\n' ? '\n' : ' ');
      if (c === '\n') state = 'code';
      continue;
    }
    if (state === 'bc') {
      out.push(c === '\n' ? '\n' : ' ');
      if (c === '*' && text[i + 1] === '/') { out.push('/'); i += 1; state = 'code'; }
      continue;
    }
  }
  out.push('');
  return out.join('');
}

function lineIndex(text) {
  // 返回 (下标 → 行号) 的查找函数；行号从 1 起。
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return (idx) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= idx) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
}

function normalizeWs(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function joinPath(prefix, sub) {
  let p = sub || '';
  if (p && !p.startsWith('/')) p = '/' + p;
  if (!prefix) return p;
  if (!p) return prefix;
  return prefix.replace(/\/$/, '') + p;
}

function csvRecordStartLines(text) {
  // 每条 CSV 记录（含表头）的起始行号（1 起）；引号内的换行不算新记录。
  // （parseCsv/csvTable 负责字段解析，本函数只补记录行号，build.mjs 无此能力。）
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

function readRepoCsvWithLines(rel) {
  const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const starts = csvRecordStartLines(text);
  const rows = csvTable(text);
  return rows.map((r, i) => ({ ...r, __line: starts[i + 1] }));
}

function readRepoText(rel) {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

function repoLineCount(rel) {
  return readRepoText(rel).split('\n').length;
}

function tokenizeCell(value) {
  // 台账单元格按空白与中文标点切 token；证据引用（路径:行号）、测试引用（路径::名称）、
  // 工作项编号（WIxx）都以独立 token 书写。
  return String(value ?? '').split(/[\s；;，,、。！？（）“”‘’]+/).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 锚点现算（数字一律现算，不写死）
// ---------------------------------------------------------------------------

function menuAnchors(scope) {
  const rows = readRepoCsvWithLines(scope.menus.seedCsv);
  const prefixes = scope.menus.componentPrefixes;
  const pages = rows.filter((r) => r.menu_type === 'C' && prefixes.some((p) => r.component === p || r.component.startsWith(p + '/')));
  const entryByPageId = new Map(pages.map((r) => [r.menu_id, r.component.startsWith('dpp/') ? '研发入口' : '资产入口']));
  const pageIds = new Set(pages.map((r) => r.menu_id));
  const buttons = rows.filter((r) => {
    if (r.menu_type !== 'F') return false;
    const comp = r.component === 'null' ? '' : r.component;
    if (comp !== '') return false;
    return pageIds.has(r.parent_id);
  });
  return [...pages, ...buttons].sort((a, b) => Number(a.menu_id) - Number(b.menu_id))
    .map((r) => ({
      menu_id: r.menu_id,
      menu_type: r.menu_type,
      name: r.menu_name,
      perms: r.perms,
      entry: entryByPageId.get(r.parent_id) ?? entryByPageId.get(r.menu_id),
      query: r.query === 'null' ? '' : r.query,
      visible: r.visible,
      status: r.status,
      line: r.__line,
      seedCsv: scope.menus.seedCsv,
    }));
}

function fieldsAnchors(scope) {
  const rows = readRepoCsvWithLines(scope.fieldsCsv);
  const names = new Set(scope.tables);
  return rows.filter((r) => names.has(r.table_name)).map((r) => ({
    table: r.table_name,
    column: r.column_name,
    qdata_type: r.mysql_column_definition,
    line: r.__line,
    fieldsCsv: scope.fieldsCsv,
  }));
}

function extractJavaEndpoints(text) {
  const stripped = stripJsComments(text);
  const lineOfRaw = lineIndex(text);
  const classM = /@RequestMapping\s*(?:\(\s*(?:value\s*=\s*)?"([^"]*)")?/.exec(stripped);
  const prefix = classM && classM[1] !== undefined ? classM[1] : '';
  const preAuthRe = /@PreAuthorize\("@ss\.hasPermi\('([^']+)'\)"\)/g;
  const preAuths = [];
  let pm;
  while ((pm = preAuthRe.exec(stripped))) preAuths.push({ idx: pm.index, perm: pm[1] });
  const annRe = /@(GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping)\s*(?:\(([^)]*)\))?/g;
  const out = [];
  let m;
  let cursor = 0;
  let lastAnnEnd = -1;
  while ((m = annRe.exec(stripped))) {
    const attr = m[2] || '';
    const lit = /"([^"]*)"/.exec(attr);
    const p = lit ? lit[1] : '';
    const method = m[1].replace(/Mapping$/, '').toUpperCase();
    const perm = preAuths.filter((x) => x.idx > lastAnnEnd && x.idx < m.index).pop();
    const after = stripped.slice(m.index + m[0].length, m.index + m[0].length + 500);
    const hm = /\b(?:public|protected)\s+[^;{()=]*?\s(\w+)\s*\(/.exec(after);
    let line = 0;
    const raw = text.indexOf(m[0], cursor);
    if (raw >= 0) { line = lineOfRaw(raw); cursor = raw + m[0].length; }
    out.push({ method, path: joinPath(prefix, p), permission: perm ? perm.perm : '', handler: hm ? hm[1] : '', line });
    lastAnnEnd = m.index + m[0].length;
  }
  return { prefix, endpoints: out };
}

function extractExportedFunctions(text) {
  const stripped = stripJsComments(text);
  const lineOfRaw = lineIndex(text);
  const out = [];
  let cursor = 0;
  const re = /export\s+(?:async\s+)?function\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(stripped))) {
    let line = 0;
    const raw = text.indexOf(m[0], cursor);
    if (raw >= 0) { line = lineOfRaw(raw); cursor = raw + m[0].length; }
    out.push({ name: m[1], line });
  }
  return out;
}

function extractPageFacts(pageText) {
  const htmlStripped = stripHtmlCommentsKeepLines(pageText);
  const lineOf = lineIndex(pageText);
  const elements = {};
  for (const { kind, re } of PAGE_ELEMENT_PATTERNS) {
    const hits = [];
    let m;
    const r = new RegExp(re, 'g');
    while ((m = r.exec(htmlStripped))) hits.push({ line: lineOf(m.index) });
    elements[kind] = hits;
  }
  const actionPerms = [];
  const permRe = /v-hasPermi="\['([^']+)'\]"/g;
  let m2;
  while ((m2 = permRe.exec(htmlStripped))) actionPerms.push({ perm: m2[1], line: lineOf(m2.index) });
  // v-if / v-show 里含 datasourceType 或 type == 的显隐条件（属性值跨多行时整体取出）。
  const conditions = [];
  const condRe = /v-(?:if|show)="([^"]*)"/g;
  let m3;
  while ((m3 = condRe.exec(htmlStripped))) {
    const value = m3[1];
    if (/datasourceType|type ==/.test(value)) {
      conditions.push({ text: normalizeWs(value), line: lineOf(m3.index) });
    }
  }
  // script 部分的顶层命名处理函数：function / async function 声明与顶层箭头函数。
  const handlers = [];
  const scriptM = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let sm;
  while ((sm = scriptM.exec(htmlStripped))) {
    const rawScriptStart = pageText.indexOf(sm[1], sm.index);
    const scriptStripped = stripJsCommentsKeepLines(sm[1]);
    const collect = (re) => {
      let hm;
      const r = new RegExp(re, 'gm');
      while ((hm = r.exec(scriptStripped))) {
        const name = hm[1];
        if (handlers.some((h) => h.name === name)) continue;
        // 原文中向前定位该声明的真实行号。
        const declRe = new RegExp(`(?:^|\\n)(?:function|const)\\s+${name}\\b`, 'g');
        const raw = declRe.exec(pageText.slice(rawScriptStart));
        const line = raw ? lineOf(rawScriptStart + raw.index + 1) : 0;
        handlers.push({ name, line });
      }
    };
    collect('^function\\s+(\\w+)\\s*\\(');
    collect('^async\\s+function\\s+(\\w+)\\s*\\(');
    collect('^const\\s+(\\w+)\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*=>');
  }
  return { elements, actionPerms, conditions, handlers };
}

function extractEnumConstants(text) {
  const stripped = stripJsComments(text);
  const lineOfRaw = lineIndex(text);
  const out = [];
  let cursor = 0;
  // 枚举常量：行首四空格缩进的大写常量名紧跟 "("。
  const re = /(?:^|\n)    ([A-Z][A-Z0-9_]+)\s*\(/g;
  let m;
  while ((m = re.exec(stripped))) {
    const name = m[1];
    let line = 0;
    const raw = text.indexOf(`    ${name}(`, cursor);
    if (raw >= 0) { line = lineOfRaw(raw); cursor = raw + 1; }
    out.push({ name, line });
  }
  return out;
}

function extractDictValues(text, dictKey) {
  // 字典块：'dictKey': { '值': '标签', ... }。块边界在剥离注释后的文本上求，
  // 值名与行号在原文上求（该区域无注释时两者一致）。
  const lineOfRaw = lineIndex(text);
  const keyM = new RegExp(`['"]${dictKey}['"]\\s*:`).exec(stripJsCommentsKeepLines(text)) || new RegExp(`['"]${dictKey}['"]\\s*:`).exec(text);
  if (!keyM) return [];
  const rawKeyIdx = text.search(new RegExp(`['"]${dictKey}['"]\\s*:`));
  if (rawKeyIdx < 0) return [];
  const braceStart = text.indexOf('{', rawKeyIdx);
  if (braceStart < 0) return [];
  // 带引号感知的花括号配对。
  let depth = 0;
  let end = -1;
  let state = 'code';
  let esc = false;
  for (let i = braceStart; i < text.length; i += 1) {
    const c = text[i];
    if (state === 'code') {
      if (c === '\'' || c === '"' || c === '`') { state = c; continue; }
      if (c === '{') depth += 1;
      else if (c === '}') { depth -= 1; if (depth === 0) { end = i; break; } }
      else if (c === '/' && text[i + 1] === '/') { state = '//'; continue; }
      else if (c === '/' && text[i + 1] === '*') { state = '/*'; continue; }
      continue;
    }
    if (state === '//' ) { if (c === '\n') state = 'code'; continue; }
    if (state === '/*') { if (c === '*' && text[i + 1] === '/') { state = 'code'; i += 1; } continue; }
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === state) state = 'code';
  }
  if (end < 0) return [];
  const block = text.slice(braceStart, end + 1);
  const out = [];
  const re = /['"]([^'"]+)['"]\s*:/g;
  let m;
  while ((m = re.exec(block))) {
    if (m.index === 0) continue; // 块起始的花括号不是键
    out.push({ value: m[1], line: lineOfRaw(braceStart + m.index) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 证据解析上下文
// ---------------------------------------------------------------------------

async function buildEvidenceContext(snap) {
  const repoLineCache = new Map();
  const snapLineCache = new Map();
  const repoTextCache = new Map();
  const repoLines = (rel) => {
    if (!repoLineCache.has(rel)) repoLineCache.set(rel, repoLineCount(rel));
    return repoLineCache.get(rel);
  };
  const snapLines = async (rel) => {
    if (!snapLineCache.has(rel)) {
      const text = await readBlobText(snap, rel);
      snapLineCache.set(rel, text.split('\n').length);
    }
    return snapLineCache.get(rel);
  };
  const repoText = (rel) => {
    if (!repoTextCache.has(rel)) repoTextCache.set(rel, readRepoText(rel));
    return repoTextCache.get(rel);
  };
  const resolvePath = async (p, rootHint) => {
    // qdata_evidence 先相对快照根解析，快照根下没有的再相对仓库根；wdata_evidence 相对仓库根。
    if (rootHint === 'qdata' && snap.files.has(p)) {
      return { where: 'snap', exists: true, lines: await snapLines(p) };
    }
    const abs = path.join(REPO_ROOT, p);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return { where: 'repo', exists: true, lines: repoLines(p) };
    }
    return { exists: false };
  };
  return { repoLines, snapLines, repoText, resolvePath };
}

async function checkEvidenceRefs(problems, ctx, ledgerKey, row, cellName, value, rootHint) {
  const tokens = tokenizeCell(value);
  for (const tok of tokens) {
    const m = /^([^:\s]+):(\d+)$/.exec(tok);
    if (!m || !tok.includes('/')) continue;
    const p = m[1];
    const line = Number(m[2]);
    const resolved = await ctx.resolvePath(p, rootHint);
    if (!resolved.exists) {
      problems.add(`${ledgerKey} 第 ${row.__row} 行 ${cellName}：证据路径不存在（${rootHint === 'qdata' ? '先快照根后仓库根' : '仓库根'}）：${tok}`);
    } else if (line > resolved.lines) {
      problems.add(`${ledgerKey} 第 ${row.__row} 行 ${cellName}：证据行号 ${line} 超出文件行数 ${resolved.lines}：${tok}`);
    }
  }
}

async function checkVerifiedProof(problems, ctx, ledgerKey, row, values) {
  // 已实现并验证：至少一个 :: 测试引用落在测试文件里并在该文件中检索得到，
  // 或一个指向 docs/testing/、docs/logs/ 下文件的引用。
  const tokens = values.flatMap((v) => tokenizeCell(v));
  let ok = false;
  for (const tok of tokens) {
    if (tok.includes('::')) {
      const sep = tok.indexOf('::');
      const file = tok.slice(0, sep);
      const name = tok.slice(sep + 2);
      const abs = path.join(REPO_ROOT, file);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile() && name && ctx.repoText(file).includes(name)) { ok = true; break; }
    } else if (/^docs\/(testing|logs)\//.test(tok)) {
      const abs = path.join(REPO_ROOT, tok);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) { ok = true; break; }
    }
  }
  if (!ok) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 已实现并验证 但没有任何落在测试文件的 :: 引用或 docs/testing|docs/logs 验证记录引用`);
}

// ---------------------------------------------------------------------------
// 检查
// ---------------------------------------------------------------------------

function loadLedgers(domain, problems) {
  const dir = path.join(LEDGERS_ROOT, domain);
  const out = {};
  for (const [key, file] of Object.entries(CSV_FILES)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) { problems.add(`缺少台账文件 ${domain}/${file}`); out[key] = []; continue; }
    out[key] = csvTable(fs.readFileSync(p, 'utf8')).map((r, i) => ({ ...r, __row: i + 2 }));
  }
  return out;
}

function checkSetEquality(problems, label, expected, actual, keyExp, keyAct) {
  const expKeys = expected.map(keyExp);
  const actKeys = actual.map(keyAct);
  const expSeen = new Set();
  const expDupes = expKeys.filter((k) => (expSeen.has(k) ? true : (expSeen.add(k), false)));
  const actSeen = new Set();
  const actDupes = actKeys.filter((k) => (actSeen.has(k) ? true : (actSeen.add(k), false)));
  if (expDupes.length) problems.add(`${label}：锚点重复 ${[...new Set(expDupes)].join('、')}`);
  if (actDupes.length) problems.add(`${label}：台账行重复 ${[...new Set(actDupes)].join('、')}`);
  const expSet = new Set(expKeys);
  const actSet = new Set(actKeys);
  const missing = expKeys.filter((k) => !actSet.has(k));
  const extra = actKeys.filter((k) => !expSet.has(k));
  if (missing.length) problems.add(`${label}：台账缺少锚点 ${missing.length} 个：${missing.join('、')}`);
  if (extra.length) problems.add(`${label}：台账多出非锚点 ${extra.length} 个：${extra.join('、')}`);
}

function checkRowRules(problems, ledgerKey, rows, roadmapItems) {
  const statusSet = new Set(STATUS_SETS[ledgerKey]);
  const wcols = WDATA_SIDE_COLUMNS[ledgerKey];
  for (const row of rows) {
    const st = String(row.status ?? '').trim();
    if (!st) problems.add(`${ledgerKey} 第 ${row.__row} 行：骨架行残留（status 为空）`);
    else if (!statusSet.has(st)) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态不在取值集合内：${st}`);
    const hasWdata = wcols.some((c) => String(row[c] ?? '').trim() !== '');
    if (!hasWdata) problems.add(`${ledgerKey} 第 ${row.__row} 行：w-data 侧各列全空`);
    if (st === '有意不同' || st === '待所有者裁定') {
      if (String(row.note ?? '').trim() === '') problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 ${st} 必须在 note 写明依据或待裁定事项`);
    }
    if (st === '归属其他域') {
      // apis.csv 的承接列是 owner_ledger；没有该列的台账（pages/types）承接工作项写在 note。
      const hasOlColumn = Object.prototype.hasOwnProperty.call(row, 'owner_ledger');
      const wiInNote = tokenizeCell(row.note).some((t) => /^WI\d+$/.test(t));
      if (hasOlColumn ? String(row.owner_ledger ?? '').trim() === '' : !wiInNote) {
        problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 归属其他域 必须写 ${hasOlColumn ? 'owner_ledger' : 'note 里的承接工作项'}`);
      }
    }
    for (const cell of [row.owner_ledger, row.note]) {
      for (const tok of tokenizeCell(cell)) {
        if (/^WI\d+$/.test(tok) && !roadmapItems.has(tok)) {
          problems.add(`${ledgerKey} 第 ${row.__row} 行：引用的工作项不在路线图里：${tok}`);
        }
      }
    }
  }
}

function checkUsedBy(problems, snap, rows) {
  for (const row of rows) {
    const v = String(row.used_by ?? '').trim();
    if (!v) continue;
    for (const p of v.split(';').map((s) => s.trim()).filter(Boolean)) {
      if (!snap.files.has(p)) problems.add(`apis 第 ${row.__row} 行：used_by 路径不在快照里：${p}`);
    }
  }
}

function overviewStatsBlock(ledgers) {
  const lines = [];
  for (const key of Object.keys(CSV_FILES)) {
    const rows = ledgers[key] ?? [];
    const counts = new Map();
    for (const r of rows) {
      const st = String(r.status ?? '').trim();
      counts.set(st, (counts.get(st) ?? 0) + 1);
    }
    lines.push(`### ${CSV_FILES[key]}`);
    lines.push(`- 总行数: ${rows.length}`);
    const ordered = ['', ...STATUS_SETS[key]].filter((st) => counts.get(st));
    for (const st of ordered) {
      lines.push(`- ${st === '' ? '骨架行(status为空)' : st}: ${counts.get(st)}`);
    }
  }
  return lines.join('\n');
}

function checkOverview(problems, domain, ledgers) {
  const p = path.join(LEDGERS_ROOT, domain, 'README.md');
  if (!fs.existsSync(p)) return;
  const text = fs.readFileSync(p, 'utf8');
  const s = text.indexOf(STATS_START);
  const e = text.indexOf(STATS_END);
  if (s < 0 || e < 0 || e < s) { problems.add('总览缺少统计块标记'); return; }
  if (text.slice(0, s).includes(STATS_START) || text.slice(e + STATS_END.length).includes(STATS_END)) {
    problems.add('总览统计块标记出现多次');
  }
  const want = STATS_START + '\n' + overviewStatsBlock(ledgers) + '\n' + STATS_END;
  const have = text.slice(s, e + STATS_END.length);
  if (have !== want) problems.add('总览统计块与台账实际分布不一致（用 --write 重新生成）');
}

function checkReferenceCoverage(problems, pagesRows, pageFacts, pageRel) {
  // 处理函数：每个命名处理函数至少被一行 behavior 或 action 的 qdata_evidence/note 引用。
  const behaviorText = pagesRows
    .filter((r) => r.item_kind === 'behavior' || r.item_kind === 'action')
    .map((r) => normalizeWs(`${r.qdata_evidence} ${r.note}`))
    .join(' \n ');
  for (const h of pageFacts.handlers) {
    if (!behaviorText.includes(h.name)) {
      problems.add(`pages：处理函数 ${h.name}（${pageRel}:${h.line}）没有被任何 behavior/action 行的 qdata_evidence 或 note 引用`);
    }
  }
  // 显隐条件：每个含 datasourceType 或 type == 的 v-if/v-show 表达式至少被一行
  // form_item / table_column / behavior 的 qdata_evidence 或 note 引用（先归一空白再比对）。
  const condText = pagesRows
    .filter((r) => ['form_item', 'table_column', 'behavior'].includes(r.item_kind))
    .map((r) => normalizeWs(`${r.qdata_evidence} ${r.note}`))
    .join(' \n ');
  const seen = new Set();
  for (const c of pageFacts.conditions) {
    if (seen.has(c.text)) continue;
    seen.add(c.text);
    if (!condText.includes(c.text)) {
      problems.add(`pages：显隐条件（${pageRel}:${c.line}）没有被任何 form_item/table_column/behavior 行引用：${c.text}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 模式实现
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: null, domain: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check' || a === '--print-anchors' || a === '--write' || a === '--summary') args.mode = a.slice(2);
    else if (a === '--domain') { args.domain = argv[i + 1]; i += 1; }
    else { console.error(`未知参数：${a}`); process.exit(1); }
  }
  if (!args.mode) { console.error('需要 --check | --print-anchors | --write | --summary 之一'); process.exit(1); }
  if (!args.domain) { console.error('需要 --domain <目录名>'); process.exit(1); }
  return args;
}

async function collectAnchors(snap, scope) {
  const controllers = [];
  for (const rel of scope.controllers) {
    const text = await readBlobText(snap, rel);
    controllers.push({ rel, ...extractJavaEndpoints(text) });
  }
  const pageText = await readBlobText(snap, scope.page);
  const apiText = await readBlobText(snap, scope.apiFile);
  const facts = extractPageFacts(pageText);
  const anchorPack = {
    menus: menuAnchors(scope),
    fields: fieldsAnchors(scope),
    controllers,
    pageFacts: facts,
    pageRel: scope.page,
    apiFunctions: extractExportedFunctions(apiText),
    apiRel: scope.apiFile,
    enumConstants: [],
    dictValues: [],
    enumRel: '',
    dictRel: '',
  };
  if (scope.types) {
    const enumText = await readBlobText(snap, scope.types.enumFile);
    const dictText = await readBlobText(snap, scope.types.dictFile);
    anchorPack.enumConstants = extractEnumConstants(enumText);
    anchorPack.dictValues = extractDictValues(dictText, scope.types.dictKey);
    anchorPack.enumRel = scope.types.enumFile;
    anchorPack.dictRel = scope.types.dictFile;
  }
  return anchorPack;
}

async function cmdPrintAnchors(snap, scope) {
  const a = await collectAnchors(snap, scope);
  const out = {
    anchors: {
      menus: a.menus,
      fields: a.fields,
      endpoints: a.controllers.flatMap((c) => c.endpoints.map((e) => ({ ...e, controller: c.rel }))),
      page_elements: Object.fromEntries(Object.entries(a.pageFacts.elements).map(([k, v]) => [k, v.length])),
      page_element_lines: a.pageFacts.elements,
      action_perms: a.pageFacts.actionPerms,
      api_functions: a.apiFunctions.map((f) => ({ ...f, file: a.apiRel })),
      type_constants: a.enumConstants.map((c) => ({ ...c, file: a.enumRel })),
    },
    reference_coverage: {
      handlers: a.pageFacts.handlers.map((h) => ({ ...h, file: a.pageRel })),
      conditions: a.pageFacts.conditions.map((c) => ({ ...c, file: a.pageRel })),
      dict_values: a.dictValues.map((v) => ({ ...v, file: a.dictRel })),
    },
  };
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  process.exit(0);
}

async function cmdCheck(snap, scope, domain) {
  const problems = new Problems();
  const ctx = await buildEvidenceContext(snap);
  const ledgers = loadLedgers(domain, problems);
  const anchors = await collectAnchors(snap, scope);

  // 锚点覆盖（数字一律现算）。
  checkSetEquality(problems, '菜单锚点', anchors.menus, ledgers.menus, (r) => r.menu_id, (r) => r.menu_id);
  checkSetEquality(problems, '字段锚点', anchors.fields, ledgers.fields, (r) => `${r.table}.${r.column}`, (r) => `${r.table}.${r.column}`);
  const endpointAnchors = anchors.controllers.flatMap((c) => c.endpoints);
  checkSetEquality(problems, '端点锚点', endpointAnchors, ledgers.apis, (r) => `${r.method} ${r.path}`, (r) => `${r.method} ${r.path}`);
  const pageCounts = anchors.pageFacts.elements;
  for (const kind of Object.keys(pageCounts)) {
    const rows = ledgers.pages.filter((r) => r.item_kind === kind);
    if (rows.length !== pageCounts[kind].length) {
      problems.add(`页面锚点 ${kind}：页面计数 ${pageCounts[kind].length}，台账行数 ${rows.length}`);
    }
  }
  checkSetEquality(problems, '接口函数锚点', anchors.apiFunctions, ledgers.pages.filter((r) => r.item_kind === 'api_function'), (r) => r.name, (r) => r.qdata_item);
  checkSetEquality(problems, '类型常量锚点', anchors.enumConstants, ledgers.types, (r) => r.name, (r) => r.qdata_dbtype);

  // 行级取值与引用规则。
  const roadmapItems = new Set([...readRepoText(ROADMAP_REL).matchAll(/WI\d+/g)].map((m) => m[0]));
  for (const key of Object.keys(CSV_FILES)) {
    checkRowRules(problems, key, ledgers[key], roadmapItems);
  }
  checkUsedBy(problems, snap, ledgers.apis);

  // 证据路径与验证引用。
  for (const key of Object.keys(CSV_FILES)) {
    for (const row of ledgers[key]) {
      await checkEvidenceRefs(problems, ctx, key, row, 'qdata_evidence', row.qdata_evidence, 'qdata');
      await checkEvidenceRefs(problems, ctx, key, row, 'wdata_evidence', row.wdata_evidence, 'wdata');
    }
  }
  for (const key of Object.keys(CSV_FILES)) {
    for (const row of ledgers[key]) {
      if (String(row.status ?? '').trim() === '已实现并验证') {
        await checkVerifiedProof(problems, ctx, key, row, WDATA_SIDE_COLUMNS[key].map((c) => row[c]));
      }
    }
  }

  // 引用覆盖与字典值并集（只在所属台账没有骨架行时运行；其余检查始终运行）。
  const pagesHasSkeleton = ledgers.pages.some((r) => String(r.status ?? '').trim() === '');
  const typesHasSkeleton = ledgers.types.some((r) => String(r.status ?? '').trim() === '');
  const overviewExists = fs.existsSync(path.join(LEDGERS_ROOT, domain, 'README.md'));
  if (!pagesHasSkeleton) checkReferenceCoverage(problems, ledgers.pages, anchors.pageFacts, anchors.pageRel);
  if (!typesHasSkeleton && anchors.dictValues.length) {
    const dictSet = new Set(anchors.dictValues.map((v) => v.value));
    const seen = new Set();
    for (const row of ledgers.types) {
      for (const v of String(row.qdata_dict_value ?? '').split(';').map((s) => s.trim()).filter(Boolean)) {
        if (seen.has(v)) problems.add(`types：字典值在多行出现：${v}`);
        seen.add(v);
      }
    }
    const missing = [...dictSet].filter((v) => !seen.has(v));
    const extra = [...seen].filter((v) => !dictSet.has(v));
    if (missing.length) problems.add(`types：字典值并集缺少：${missing.join('、')}`);
    if (extra.length) problems.add(`types：字典值并集多出：${extra.join('、')}`);
  }

  // 总览统计块（总览文件存在时才检查）。
  checkOverview(problems, domain, ledgers);

  if (problems.count > 0) {
    console.error(`ledger check --domain ${domain}：${problems.count} 处差异`);
    for (const p of problems.items) console.error('- ' + p);
    process.exit(1);
  }
  console.log(`ledger check --domain ${domain}: PASS`);
  console.log(`菜单锚点 ${anchors.menus.length} 行 = 台账 ${ledgers.menus.length} 行`);
  console.log(`字段锚点 ${anchors.fields.length} 行 = 台账 ${ledgers.fields.length} 行`);
  console.log(`端点锚点 ${endpointAnchors.length} 行 = 台账 ${ledgers.apis.length} 行`);
  console.log(`页面锚点 action=${pageCounts.action.length} form_item=${pageCounts.form_item.length} table_column=${pageCounts.table_column.length} dialog=${pageCounts.dialog.length} switch=${pageCounts.switch.length} api_function=${anchors.apiFunctions.length}；behavior 行 ${ledgers.pages.filter((r) => r.item_kind === 'behavior').length}`);
  console.log(`类型常量锚点 ${anchors.enumConstants.length} 行 = 台账 ${ledgers.types.length} 行`);
  console.log(`引用覆盖检查 ${pagesHasSkeleton ? '未运行（pages.csv 有骨架行）' : '已运行并通过'}；字典值并集检查 ${typesHasSkeleton ? '未运行（types.csv 有骨架行）' : '已运行并通过'}；总览统计块 ${overviewExists ? '已检查' : '未检查（总览不存在）'}`);
  process.exit(0);
}

async function cmdWrite(snap, scope, domain) {
  const problems = new Problems();
  const ledgers = loadLedgers(domain, problems);
  if (problems.count > 0) { console.error(problems.items.join('\n')); process.exit(1); }
  const p = path.join(LEDGERS_ROOT, domain, 'README.md');
  if (!fs.existsSync(p)) { console.error(`总览不存在，无统计块可写：${domain}/README.md`); process.exit(1); }
  const text = fs.readFileSync(p, 'utf8');
  const s = text.indexOf(STATS_START);
  const e = text.indexOf(STATS_END);
  if (s < 0 || e < 0 || e < s) { console.error('总览缺少统计块标记'); process.exit(1); }
  const next = text.slice(0, s) + STATS_START + '\n' + overviewStatsBlock(ledgers) + '\n' + STATS_END + text.slice(e + STATS_END.length);
  fs.writeFileSync(p, next, 'utf8');
  process.stdout.write(`统计块已写入 ${domain}/README.md\n`);
  process.exit(0);
}

async function cmdSummary(snap, scope, domain) {
  const problems = new Problems();
  const ledgers = loadLedgers(domain, problems);
  if (problems.count > 0) { console.error(problems.items.join('\n')); process.exit(1); }
  for (const key of Object.keys(CSV_FILES)) {
    const rows = ledgers[key];
    const counts = new Map();
    for (const r of rows) {
      const st = String(r.status ?? '').trim() || '（骨架）';
      counts.set(st, (counts.get(st) ?? 0) + 1);
    }
    const parts = STATUS_SETS[key].filter((st) => counts.get(st)).map((st) => `${st}=${counts.get(st)}`);
    if (counts.get('（骨架）')) parts.push(`骨架=${counts.get('（骨架）')}`);
    process.stdout.write(`${CSV_FILES[key]}: 共 ${rows.length} 行；${parts.join('、') || '无行'}\n`);
  }
  const seedRows = readRepoCsvWithLines(scope.menus.seedCsv);
  const ids = new Set(ledgers.menus.map((r) => r.menu_id));
  const dist = (field) => {
    const m = new Map();
    for (const r of seedRows) {
      if (!ids.has(r.menu_id)) continue;
      const v = r[field];
      m.set(v, (m.get(v) ?? 0) + 1);
    }
    return [...m.entries()].map(([k, n]) => `${field}=${k}:${n}`).join('、');
  };
  process.stdout.write(`菜单种子（${ids.size} 行）分布：${dist('visible')}；${dist('status')}\n`);
  const roadmapItems = new Set([...readRepoText(ROADMAP_REL).matchAll(/WI\d+/g)].map((m) => m[0]));
  process.stdout.write('状态有承接方但未写工作项编号的行：\n');
  let listed = 0;
  for (const key of Object.keys(CSV_FILES)) {
    for (const row of ledgers[key]) {
      const st = String(row.status ?? '').trim();
      if (!SUCCESSOR_STATUSES.includes(st)) continue;
      const keyCol = row.menu_id ?? (row.method && row.path ? `${row.method} ${row.path}` : (row.table && row.column ? `${row.table}.${row.column}` : (row.qdata_dbtype || row.qdata_item || '')));
      const hasWi = [row.owner_ledger, row.note].some((cell) => tokenizeCell(cell).some((t) => /^WI\d+$/.test(t) && roadmapItems.has(t)));
      if (!hasWi) {
        process.stdout.write(`- ${CSV_FILES[key]}\t${keyCol}\tstatus=${st}\n`);
        listed += 1;
      }
    }
  }
  if (!listed) process.stdout.write('（无）\n');
  process.exit(0);
}

// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const scopePath = path.join(LEDGERS_ROOT, args.domain, 'scope.json');
  if (!fs.existsSync(scopePath)) { console.error(`找不到 ${args.domain}/scope.json`); process.exit(1); }
  const scope = JSON.parse(fs.readFileSync(scopePath, 'utf8'));
  let snap;
  try {
    snap = loadSnapshot();
  } catch (e) {
    console.error(e && e.message ? e.message : e);
    process.exit(2);
  }
  if (args.mode === 'print-anchors') await cmdPrintAnchors(snap, scope);
  else if (args.mode === 'write') await cmdWrite(snap, scope, args.domain);
  else if (args.mode === 'summary') await cmdSummary(snap, scope, args.domain);
  else await cmdCheck(snap, scope, args.domain);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}
