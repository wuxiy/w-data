#!/usr/bin/env node
// qData 业务域对照台账校验脚本（M4-WI39 Phase 1 交付，WI38 至 WI45 的其余域复用）。
// 用法（仓库根运行，QDATA_SNAPSHOT_DIR 指向固定提交的只读快照）：
//   node scripts/qdata-reference/ledger.mjs --check           --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --print-anchors   --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --write           --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --summary         --domain <目录名>
//   node scripts/qdata-reference/ledger.mjs --write-skeleton  --domain <目录名>
// 退出码：0 通过；1 台账与锚点/取值/证据规则不一致（打印差异）；2 快照缺失、提交不符或工作区不干净。
// 快照只当数据读取，内容一律经 build.mjs 的 loadSnapshot / BlobReader 取已提交的 blob。
// 域的形状由 docs/references/qdata-1.6.11/ledgers/<domain>/scope.json 声明：视图文件与接口文件
// 是 pages、apiFiles 两个数组（旧的 page/apiFile/additionalPages 不再接受）；显隐条件过滤模式
// conditionPatterns、菜单入口标签 menus.entries、「待核对」承接检查用的 workItem 都按域声明；
// 声明 callers 时启用调用方核对（按接口函数块与 import 语句算出的引入方是 used_by 的下界）。
// scope.json 未声明 types 的域不检查类型对照锚点（类型对照是数据源域特有的锚点）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  loadSnapshot, readBlobText, stripJsComments, csvRow, csvTable,
} from './build.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
// 默认读仓库内的台账目录；LEDGER_ROOT 仅用于在 _tmp/ 下对台账副本做反例验证（Phase 3 Proof）。
const LEDGERS_ROOT = process.env.LEDGER_ROOT
  ? path.resolve(process.env.LEDGER_ROOT)
  : path.join(REPO_ROOT, 'docs', 'references', 'qdata-1.6.11', 'ledgers');
const ROADMAP_REL = 'docs/roadmaps/qdata-migration-roadmap.md';

const STATS_START = '<!-- qdata-reference:stats start -->';
const STATS_END = '<!-- qdata-reference:stats end -->';

// 各台账的状态取值（与各域总览 README.md 的“状态取值”一节保持一致）。
const STATUS_SETS = {
  menus: ['已映射', '部分映射', '未映射', '有意不同', '待所有者裁定', '待核对'],
  apis: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定', '待核对'],
  pages: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定', '待核对'],
  types: ['已实现并验证', '已实现待验证', '部分实现', '未实现', '有意不同', '归属其他域', '待参考环境核验', '待所有者裁定', '待核对'],
  fields: ['保留', '经验证映射', '只读历史', '明确未支持', '待核对'],
};

// 每行的 w-data 侧列（至少一列非空）：证据、落点、行为、note、owner_ledger、used_by。
const WDATA_SIDE_COLUMNS = {
  menus: ['wdata_target', 'wdata_evidence', 'note'],
  apis: ['wdata_endpoint', 'wdata_evidence', 'used_by', 'owner_ledger', 'note'],
  fields: ['wdata_target', 'wdata_type', 'wdata_evidence', 'note'],
  pages: ['wdata_behavior', 'wdata_evidence', 'note'],
  types: ['wdata_target', 'wdata_evidence', 'note'],
};
const TARGET_COLUMNS = { menus: 'wdata_target', apis: 'wdata_endpoint', fields: 'wdata_target', pages: 'wdata_behavior', types: 'wdata_target' };
const EVIDENCE_REQUIRED = new Set(['已映射', '部分映射', '保留', '经验证映射', '只读历史', '已实现并验证', '已实现待验证', '部分实现']);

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
  // 台账单元格按空白与中文标点切 token；证据引用（路径:行号，ASCII 冒号）、测试引用
  // （路径::名称）、工作项编号（WIxx）都以独立 token 书写。全角冒号是切分符：「承接：WIxx」
  // 是需求文档规定的规范写法，工作项编号必须能被切成独立 token。
  return String(value ?? '').split(/[\s；;，,、。！？（）“”‘’：]+/).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 锚点现算（数字一律现算，不写死）
// ---------------------------------------------------------------------------

function menuAnchors(scope) {
  const rows = readRepoCsvWithLines(scope.menus.seedCsv);
  // 前缀按目录形态比较；scope 里写不写尾斜杠都归一到不带尾斜杠。
  const normalizePrefix = (p) => String(p ?? '').replace(/\/+$/, '');
  const prefixes = scope.menus.componentPrefixes.map(normalizePrefix);
  const matchesPrefix = (component, p) => component === p || component.startsWith(p + '/');
  const pages = rows.filter((r) => r.menu_type === 'C' && prefixes.some((p) => matchesPrefix(r.component, p)));
  const entries = scope.menus.entries ?? {};
  const entryPrefixes = Object.entries(entries).map(([p, label]) => [normalizePrefix(p), label]);
  const entryOf = (component) => {
    for (const [p, label] of entryPrefixes) {
      if (matchesPrefix(component, p)) return label;
    }
    return '';
  };
  const entryByPageId = new Map(pages.map((r) => [r.menu_id, entryOf(r.component)]));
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

// --write-skeleton 的结构元素 qdata_item：取元素标签上的 label、title（静态或绑定属性值，
// 照抄原文）或权限串原文；取不到时写「元素类型:行号」。
function skeletonElementItem(kind, pageText, idx, line) {
  const tag = openingTagSlice(pageText, idx);
  if (kind === 'action') {
    const m = /v-hasPermi="\s*\[([^\]]*)\]\s*"/.exec(tag);
    if (m) {
      const perms = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
      if (perms.length) return perms.join(',');
    }
    return `action:${line}`;
  }
  const label = tagAttrValue(tag, 'label') ?? tagAttrValue(tag, 'title');
  return label ? label : `${kind}:${line}`;
}

// 从 start 起取开始标签的原文（引号感知地找到收尾的 >），用于在该标签内找属性。
function openingTagSlice(text, start) {
  let i = start;
  let quote = null;
  while (i < text.length) {
    const c = text[i];
    if (quote) {
      if (c === '\\') { i += 2; continue; }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '\'' || c === '"') { quote = c; i += 1; continue; }
    if (c === '>') return text.slice(start, i + 1);
    i += 1;
  }
  return text.slice(start, start + 400);
}

// 标签属性值原文：静态 label="x" 与绑定 :label="x"、v-bind:label="x" 都算；没有该属性返回 null。
function tagAttrValue(tag, name) {
  const m = new RegExp(`\\s(?:v-bind:|:)?${name}="([^"]*)"`, '').exec(tag)
    || new RegExp(`\\s(?:v-bind:|:)?${name}='([^']*)'`, '').exec(tag);
  return m ? m[1].trim() : null;
}

function extractPageFacts(pageText, conditionPatterns = []) {
  const htmlStripped = stripHtmlCommentsKeepLines(pageText);
  const lineOf = lineIndex(pageText);
  const condRegexes = conditionPatterns.map((p) => new RegExp(p));
  const elements = {};
  for (const { kind, re } of PAGE_ELEMENT_PATTERNS) {
    const hits = [];
    let m;
    const r = new RegExp(re, 'g');
    while ((m = r.exec(htmlStripped))) {
      const line = lineOf(m.index);
      hits.push({ line, idx: m.index, item: skeletonElementItem(kind, pageText, m.index, line) });
    }
    elements[kind] = hits;
  }
  const actionPerms = [];
  const permRe = /v-hasPermi="\['([^']+)'\]"/g;
  let m2;
  while ((m2 = permRe.exec(htmlStripped))) actionPerms.push({ perm: m2[1], line: lineOf(m2.index) });
  // v-if / v-show 里命中 scope.json conditionPatterns 的显隐条件（属性值跨多行时整体取出）。
  const conditions = [];
  const condRe = /v-(?:if|show)="([^"]*)"/g;
  let m3;
  while ((m3 = condRe.exec(htmlStripped))) {
    const value = m3[1];
    if (condRegexes.some((re) => re.test(value))) {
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
        // 原文中向前定位该声明的真实行号（允许 async 前缀）。
        const declRe = new RegExp(`(?:^|\\n)(?:async\\s+)?(?:function|const)\\s+${name}\\b`, 'g');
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
// 调用方核对：接口函数块、URL 段、import 语句与引入方（解析逻辑为可测的纯函数）
// ---------------------------------------------------------------------------

// 从 start 起读对象字面量属性值，到结束该属性的逗号或换行为止（引号与转义感知）。
function attrValueEnd(text, start) {
  let i = start;
  while (i < text.length && (text[i] === ' ' || text[i] === '\t')) i += 1;
  while (i < text.length) {
    const c = text[i];
    if (c === '\'' || c === '"') {
      i += 1;
      while (i < text.length) {
        if (text[i] === '\\') { i += 2; continue; }
        if (text[i] === c) { i += 1; break; }
        i += 1;
      }
      continue;
    }
    if (c === ',' || c === '\n' || c === '\r') return i;
    i += 1;
  }
  return text.length;
}

function readStringLiteral(text, i) {
  const q = text[i];
  let j = i + 1;
  let value = '';
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') { value += text[j + 1] ?? ''; j += 2; continue; }
    if (c === q) return { value, end: j + 1 };
    value += c;
    j += 1;
  }
  return null;
}

// 顶层按 + 切拼接段：引号字符串是字面量段，其余段（标识符、模板串等）各记一个通配段。
// 无顶层 + 时返回 null。
function splitTopLevelConcat(text) {
  const segs = [];
  let i = 0;
  let foundPlus = false;
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) break;
    const c = text[i];
    if (c === '+') { foundPlus = true; i += 1; continue; }
    if (c === '\'' || c === '"') {
      const lit = readStringLiteral(text, i);
      if (!lit) return null;
      segs.push({ kind: 'lit', value: lit.value });
      i = lit.end;
      continue;
    }
    let j = i;
    while (j < text.length && text[j] !== '+' && text[j] !== '\n') j += 1;
    segs.push({ kind: 'wild' });
    i = j;
  }
  return foundPlus ? segs : null;
}

// url 属性值的三种写法 → 路径段数组：引号字符串；字符串 + 若干拼接段；模板字符串。
// 字面量按 / 切段，每个通配段记作 '*'；无法识别的写法返回 null。
export function parseUrlSegments(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const parts = [];
  if (s.startsWith('`')) {
    if (!s.endsWith('`')) return null;
    const inner = s.slice(1, -1);
    let buf = '';
    for (let i = 0; i < inner.length; i += 1) {
      const c = inner[i];
      if (c === '\\') { buf += c + (inner[i + 1] ?? ''); i += 1; continue; }
      if (c === '$' && inner[i + 1] === '{') {
        if (buf) { parts.push(buf); buf = ''; }
        let depth = 1;
        let j = i + 2;
        while (j < inner.length && depth > 0) {
          if (inner[j] === '{') depth += 1;
          else if (inner[j] === '}') { depth -= 1; if (depth === 0) break; }
          j += 1;
        }
        if (depth !== 0) return null;
        parts.push({ wild: true });
        i = j;
        continue;
      }
      buf += c;
    }
    if (buf) parts.push(buf);
  } else if (s.startsWith('\'') || s.startsWith('"')) {
    const segs = splitTopLevelConcat(s);
    if (segs === null) {
      const lit = readStringLiteral(s, 0);
      if (!lit || lit.end !== s.length) return null;
      parts.push(lit.value);
    } else {
      for (const seg of segs) {
        if (seg.kind === 'lit') parts.push(seg.value);
        else parts.push({ wild: true });
      }
    }
  } else {
    return null;
  }
  const out = [];
  let buf = '';
  const flush = () => { for (const seg of buf.split('/')) if (seg !== '') out.push(seg); buf = ''; };
  for (const p of parts) {
    if (typeof p === 'string') buf += p;
    else { flush(); out.push('*'); }
  }
  flush();
  return out;
}

// 路径按段比较：相等、通配段与 {参数} 段相当（双方都是通配段或 {参数} 段也相当）；
// 通配段不与字面量段相当——拼接出的动态段只代表参数位置。
export function segmentsMatch(urlSegs, endpointSegs) {
  if (urlSegs.length !== endpointSegs.length) return false;
  const isParam = (s) => /^\{[^}]+\}$/.test(s);
  const wildOrParam = (s) => s === '*' || isParam(s);
  for (let i = 0; i < urlSegs.length; i += 1) {
    const u = urlSegs[i];
    const e = endpointSegs[i];
    if (u === e) continue;
    if (wildOrParam(u) && wildOrParam(e)) continue;
    return false;
  }
  return true;
}

// apiRoot 下每个顶层 export（命名或默认）到下一个顶层 export 或文件末尾算一个函数块；
// 先剥注释再取块内第一个 url: 与 method:（剥离保行，使下标可直接换算原文行号）。
// 命名导出块的名字取 function、const、let、var 后面的标识符，默认导出块没有名字。
export function extractApiFunctionBlocks(text) {
  const stripped = stripJsCommentsKeepLines(text);
  const lineOfRaw = lineIndex(text);
  const marks = [];
  const re = /^export\b/gm;
  let m;
  while ((m = re.exec(stripped))) marks.push(m.index);
  const blocks = [];
  for (let i = 0; i < marks.length; i += 1) {
    const start = marks[i];
    const end = i + 1 < marks.length ? marks[i + 1] : stripped.length;
    const block = stripped.slice(start, end);
    const line = lineOfRaw(start);
    const isDefault = /^export\s+default\b/.test(block);
    let name = null;
    if (!isDefault) {
      const nm = /\b(?:function|const|let|var)\s+(\w+)/.exec(block);
      name = nm ? nm[1] : null;
    }
    let segments = null;
    const urlM = /\burl:\s*/.exec(block);
    if (urlM) {
      const vStart = urlM.index + urlM[0].length;
      const vEnd = attrValueEnd(block, vStart);
      segments = parseUrlSegments(block.slice(vStart, vEnd).trim());
    }
    const methodM = /\bmethod:\s*(['"])([^'"]*)\1/.exec(block);
    const method = methodM ? methodM[2].trim().toUpperCase() : null;
    blocks.push({ name, line, segments, method });
  }
  return blocks;
}

// 源码文件里的 import … from '说明符' 语句（子句可跨多行，剥注释后提取）。
export function extractImports(text) {
  const stripped = stripJsComments(text);
  const out = [];
  const re = /\bimport\s+([^'";]*?)\s+from\s*['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(stripped))) out.push({ clause: m[1].replace(/\s+/g, ' ').trim(), spec: m[2] });
  return out;
}

// 引入子句：整体引入（* as 或默认引入）返回 whole，命名引入返回花括号里的名字（as 前的名字）。
export function parseImportClause(clause) {
  const c = String(clause ?? '').trim();
  const braceM = /\{([^}]*)\}/.exec(c);
  if (!braceM) return { whole: true, names: [] };
  if (/(?:^|,)\s*\*\s+as\s+\w+/.test(c)) return { whole: true, names: [] };
  const before = c.slice(0, braceM.index).trim();
  if (before) return { whole: true, names: [] };
  const names = braceM[1].split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => {
      const asM = /^(\S+)\s+as\s+\S+$/.exec(s);
      return asM ? asM[1] : s;
    })
    .map((s) => s.replace(/^['"]|['"]$/g, ''))
    .filter((s) => /^[\w$]+$/.test(s));
  return { whole: false, names };
}

// 说明符解析：@/ 别名落到 sourceRoot 下，相对路径按引入方目录解析；可带或不带 .js，可落到 index.js。
export function resolveApiSpecifier(spec, importerPath, sourceRoot, apiFileSet) {
  const s = String(spec ?? '');
  let base;
  if (s.startsWith('@/')) base = sourceRoot + '/' + s.slice(2);
  else if (s.startsWith('./') || s.startsWith('../')) {
    const dir = importerPath.slice(0, importerPath.lastIndexOf('/'));
    const stack = [];
    for (const part of (dir + '/' + s).split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') stack.pop();
      else stack.push(part);
    }
    base = stack.join('/');
  } else return null;
  for (const cand of [base, base + '.js', base + '/index.js']) {
    if (apiFileSet.has(cand)) return cand;
  }
  return null;
}

// 调用方核对（scope.callers 声明时）：
// - 函数块：apiRoot 下全部接口文件的 extractApiFunctionBlocks；
// - 引入方：sourceRoot 下每个源码文件的 import 语句，解析到 scope.apiFiles 里的文件时，
//   命名引入按名字记引入方，整体引入记为引入该文件的全部函数；
// - 端点匹配：method 相同且路径按段命中；无名块（默认导出）只能经整体引入到达。
// 返回 { byEndpoint: Map<'METHOD /path', { functions, importers }>, classification: Map<路径, 域> }。
async function computeCallers(snap, scope, controllers) {
  const cfg = scope.callers;
  const classification = new Map();
  for (const r of readRepoCsvWithLines(cfg.classificationCsv)) classification.set(r.source_path, r.domain);
  const declaredApiFiles = new Set(scope.apiFiles);
  const funcs = [];
  const apiRootPrefix = cfg.apiRoot + '/';
  const apiRootFiles = [...snap.files.keys()].filter((p) => p.startsWith(apiRootPrefix)).sort();
  for (const file of apiRootFiles) {
    for (const b of extractApiFunctionBlocks(await readBlobText(snap, file))) {
      if (!b.segments) continue;
      funcs.push({ file, ...b });
    }
  }
  const srcRootPrefix = cfg.sourceRoot + '/';
  const srcFiles = [...snap.files.keys()]
    .filter((p) => p.startsWith(srcRootPrefix) && /\.(js|ts|jsx|tsx|vue)$/.test(p))
    .sort();
  const byName = new Map(); // `${apiFile}\u0000${fnName}` -> Set(引入方)
  const byWhole = new Map(); // apiFile -> Set(引入方)
  for (const f of srcFiles) {
    for (const imp of extractImports(await readBlobText(snap, f))) {
      const target = resolveApiSpecifier(imp.spec, f, cfg.sourceRoot, declaredApiFiles);
      if (!target) continue;
      const clause = parseImportClause(imp.clause);
      const sink = clause.whole ? byWhole : byName;
      if (clause.whole) {
        if (!sink.has(target)) sink.set(target, new Set());
      } else {
        for (const n of clause.names) {
          const k = target + '\u0000' + n;
          if (!sink.has(k)) sink.set(k, new Set());
        }
      }
      const keys = clause.whole ? [target] : clause.names.map((n) => target + '\u0000' + n);
      for (const k of keys) sink.get(k).add(f);
    }
  }
  const importersOf = (fn) => {
    const hits = new Set(byWhole.get(fn.file) ?? []);
    if (fn.name) for (const p of byName.get(fn.file + '\u0000' + fn.name) ?? []) hits.add(p);
    return hits;
  };
  const byEndpoint = new Map();
  for (const c of controllers) {
    for (const e of c.endpoints) {
      const key = `${e.method} ${e.path}`;
      const endpointSegs = e.path.split('/').filter((s) => s !== '');
      const functions = [];
      const importers = new Set();
      for (const fn of funcs) {
        if (!fn.method || fn.method !== e.method) continue;
        if (!segmentsMatch(fn.segments, endpointSegs)) continue;
        functions.push({ file: fn.file, name: fn.name, line: fn.line });
        for (const p of importersOf(fn)) importers.add(p);
      }
      byEndpoint.set(key, { functions, importers: [...importers].sort() });
    }
  }
  return { byEndpoint, classification };
}

// 调用方下界（--check 始终运行）：每个端点行，算出的引入方集合必须包含在 used_by 里。
export function checkCallerLowerBound(problems, apisRows, byEndpoint) {
  for (const row of apisRows) {
    const key = `${row.method} ${row.path}`;
    const hit = byEndpoint.get(key);
    if (!hit) continue;
    const listed = new Set(String(row.used_by ?? '').split(';').map((s) => s.trim()).filter(Boolean));
    const missing = hit.importers.filter((p) => !listed.has(p));
    if (missing.length) {
      problems.add(`apis 第 ${row.__row} 行（${key}）：调用方核对缺列 ${missing.length} 个引入方：${missing.join('、')}`);
    }
  }
}

// 域外台账工作项（--check 只在 apis.csv 没有骨架行时运行）：used_by 里每个域外文件，
// 只要它的分类域在 ledgerByDomain 里有台账工作项，该工作项必须出现在 owner_ledger 或 note 里。
export function checkOwnerLedgerCoverage(problems, apisRows, classification, ledgerByDomain, domain) {
  for (const row of apisRows) {
    for (const p of String(row.used_by ?? '').split(';').map((s) => s.trim()).filter(Boolean)) {
      const dom = classification.get(p);
      if (dom === undefined || dom === domain) continue;
      const wi = ledgerByDomain[dom];
      if (!wi) continue;
      const tokens = tokenizeCell(`${row.owner_ledger ?? ''} ${row.note ?? ''}`);
      if (!tokens.some((t) => t === wi)) {
        problems.add(`apis 第 ${row.__row} 行：域外引入方 ${p}（${dom}）的台账工作项 ${wi} 未出现在 owner_ledger 或 note`);
      }
    }
  }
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
    if (!m || !tok.includes('/') || m[1].startsWith('/') || m[1].split('/').includes('..') || Number(m[2]) < 1) {
      problems.add(`${ledgerKey} 第 ${row.__row} 行 ${cellName}：证据须为仓库内相对路径及正行号：${tok}`);
      continue;
    }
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
  // 新版验证必须有可定位的验证记录；测试代码存在本身不是执行通过的证据。
  const tokens = values.flatMap((v) => tokenizeCell(v));
  let ok = false;
  for (const tok of tokens) {
    const m = /^(docs\/(?:testing|logs)\/(?!.*(?:^|\/)\.\.\/)[^:\s]+):(\d+)$/.exec(tok);
    if (!m || Number(m[2]) < 1) continue;
    const resolved = await ctx.resolvePath(m[1], 'wdata');
    if (!resolved.exists || Number(m[2]) > resolved.lines) continue;
    const line = ctx.repoText(m[1]).split('\n')[Number(m[2]) - 1];
    const key = ledgerKey === 'apis' ? `${row.method} ${row.path}` : ledgerKey === 'pages' ? row.qdata_item : row.qdata_dbtype;
    if (key && line.includes(key) && !/(?:未通过|不通过|未能通过|未验证|失败|FAIL)/i.test(line) && /(?:1\.6\.11|389fd38ba9356273d38a95f09754611a4df77419)/.test(line) && /(?:exit\s*=\s*0|\bPASS\b|通过)/i.test(line)) { ok = true; break; }
  }
  if (!ok) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 已实现并验证 须引用新版验证通过记录的具体行`);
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

function pendingRoadmapItems(text) {
  const result = new Set();
  for (const match of text.matchAll(/^- \[ \]\s+(WI\d+)\b/gm)) result.add(match[1]);
  return result;
}

function checkRowRules(problems, ledgerKey, rows, roadmapItems, pendingItems = new Set(), workItem = null) {
  const statusSet = new Set(STATUS_SETS[ledgerKey]);
  const wcols = WDATA_SIDE_COLUMNS[ledgerKey];
  const selfBanned = workItem ? `或为本台账的工作项 ${workItem}` : '';
  for (const row of rows) {
    const st = String(row.status ?? '').trim();
    if (!st) problems.add(`${ledgerKey} 第 ${row.__row} 行：骨架行残留（status 为空）`);
    else if (!statusSet.has(st)) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态不在取值集合内：${st}`);
    if (st === '待核对') {
      const note = String(row.note ?? '');
      const matter = /(?:^|[;；\n])\s*待核事项\s*[:：]\s*([^;；\n]+)/.exec(note)?.[1]?.trim();
      const owner = /(?:^|[;；\n])\s*承接\s*[:：]\s*(WI\d+)(?=\s*(?:[;；\n]|$))/.exec(note)?.[1];
      const person = /(?:^|[;；\n])\s*责任人\s*[:：]\s*([^;；\n]+)/.exec(note)?.[1]?.trim();
      const vague = /^(?:待定|未知|未定|待指定|待核对|待核实|待检查|待处理|待确认|核对|检查|补充|暂无|无|无名|负责人|相关负责人|所有者|团队|TBD|TODO|unknown|unassigned|team|owner|n\/a|[-?？]+)$/i;
      if (!matter || vague.test(matter)) problems.add(`${ledgerKey} 第 ${row.__row} 行：待核对须写具体待核事项`);
      const validPerson = person && !vague.test(person) && !/(?:团队|小组|部门|负责人|所有者|项目组|管理员)$/.test(person) && /^(?:[\u4e00-\u9fff]{2,12}|[A-Za-z][A-Za-z .'-]{1,49})$/.test(person);
      const unacceptable = (owner) => (workItem ? owner === workItem : owner === 'WI46') || !pendingItems.has(owner);
      if (owner && unacceptable(owner)) problems.add(`${ledgerKey} 第 ${row.__row} 行：承接工作项不存在、已关闭${selfBanned}`);
      if (!(owner && !unacceptable(owner)) && !validPerson) problems.add(`${ledgerKey} 第 ${row.__row} 行：待核对须指定未完成工作项（不可为本台账的工作项 ${workItem ?? 'WI46'}）或具名责任人`);
    }
    if (EVIDENCE_REQUIRED.has(st)) {
      if (!String(row[TARGET_COLUMNS[ledgerKey]] ?? '').trim()) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 ${st} 缺少目标落点`);
      if (!String(row.qdata_evidence ?? '').trim()) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 ${st} 缺少来源证据`);
      if (!String(row.wdata_evidence ?? '').trim()) problems.add(`${ledgerKey} 第 ${row.__row} 行：状态 ${st} 缺少目标证据`);
    }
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
  // 处理函数：每个命名处理函数至少被一行 behavior 或 action 的 qdata_item/qdata_evidence/note 引用
  //（骨架把处理函数名写在 qdata_item，所以比对文本包含该列）。
  const behaviorText = pagesRows
    .filter((r) => r.item_kind === 'behavior' || r.item_kind === 'action')
    .map((r) => normalizeWs(`${r.qdata_item ?? ''} ${r.qdata_evidence} ${r.note}`))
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

function checkPageRows(problems, page, rows) {
  for (const kind of Object.keys(page.pageFacts.elements)) {
    const matching = rows.filter((r) => r.item_kind === kind && r.qdata_evidence.includes(page.pageRel + ':'));
    const pattern = new RegExp(page.pageRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':(\\d+)', 'g');
    const refs = matching.flatMap((r) => [...r.qdata_evidence.matchAll(pattern)].map((m) => ({ line: Number(m[1]) })));
    checkSetEquality(problems, `页面锚点 ${page.pageRel} ${kind}`, page.pageFacts.elements[kind], refs, (r) => String(r.line), (r) => String(r.line));
  }
}

// ---------------------------------------------------------------------------
// 模式实现
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: null, domain: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check' || a === '--print-anchors' || a === '--write' || a === '--summary' || a === '--write-skeleton') args.mode = a.slice(2);
    else if (a === '--domain') { args.domain = argv[i + 1]; i += 1; }
    else { console.error(`未知参数：${a}`); process.exit(1); }
  }
  if (!args.mode) { console.error('需要 --check | --print-anchors | --write | --summary | --write-skeleton 之一'); process.exit(1); }
  if (!args.domain) { console.error('需要 --domain <目录名>'); process.exit(1); }
  return args;
}

async function collectAnchors(snap, scope) {
  const controllers = [];
  for (const rel of scope.controllers) {
    const text = await readBlobText(snap, rel);
    controllers.push({ rel, ...extractJavaEndpoints(text) });
  }
  const pages = [];
  for (const pageRel of scope.pages) {
    const pageText = await readBlobText(snap, pageRel);
    pages.push({ pageRel, pageFacts: extractPageFacts(pageText, scope.conditionPatterns || []) });
  }
  const apiFiles = [];
  for (const apiRel of scope.apiFiles) {
    const apiText = await readBlobText(snap, apiRel);
    apiFiles.push({ apiRel, apiFunctions: extractExportedFunctions(apiText) });
  }
  const anchorPack = {
    menus: menuAnchors(scope),
    fields: fieldsAnchors(scope),
    controllers,
    pages,
    apiFiles,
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
  const endpoints = a.controllers.flatMap((c) => c.endpoints.map((e) => ({ ...e, controller: c.rel })));
  let callers = null;
  if (scope.callers) callers = await computeCallers(snap, scope, a.controllers);
  const out = {
    anchors: {
      menus: a.menus,
      fields: a.fields,
      endpoints,
      pages: a.pages.map((p) => ({
        pageRel: p.pageRel,
        elements: p.pageFacts.elements,
        action_perms: p.pageFacts.actionPerms,
        handlers: p.pageFacts.handlers,
        conditions: p.pageFacts.conditions,
      })),
      api_files: a.apiFiles.map((f) => ({ apiRel: f.apiRel, functions: f.apiFunctions })),
      type_constants: a.enumConstants.map((c) => ({ ...c, file: a.enumRel })),
      dict_values: a.dictValues.map((v) => ({ ...v, file: a.dictRel })),
    },
    callers: callers
      ? endpoints.map((e) => {
        const hit = callers.byEndpoint.get(`${e.method} ${e.path}`);
        return {
          endpoint: `${e.method} ${e.path}`,
          controller: e.controller,
          functions: hit ? hit.functions : [],
          importers: (hit ? hit.importers : []).map((p) => ({ path: p, domain: callers.classification.get(p) ?? null })),
        };
      })
      : undefined,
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
  const endpointAnchors = anchors.controllers.flatMap((c) => c.endpoints.map((e) => ({ ...e, controller: c.rel })));
  checkSetEquality(problems, '端点锚点', endpointAnchors, ledgers.apis, (r) => `${r.method} ${r.path}`, (r) => `${r.method} ${r.path}`);
  for (const [rows, expected, rowKey, anchorKey, ref] of [
    [ledgers.menus, anchors.menus, (r) => r.menu_id, (a) => a.menu_id, (a) => `${a.seedCsv}:${a.line}`],
    [ledgers.fields, anchors.fields, (r) => `${r.table}.${r.column}`, (a) => `${a.table}.${a.column}`, (a) => `${a.fieldsCsv}:${a.line}`],
    [ledgers.apis, endpointAnchors, (r) => `${r.method} ${r.path}`, (a) => `${a.method} ${a.path}`, (a) => `${a.controller}:${a.line}`],
    [ledgers.types, anchors.enumConstants, (r) => r.qdata_dbtype, (a) => a.name, (a) => `${anchors.enumRel}:${a.line}`],
  ]) {
    const byKey = new Map(expected.map((a) => [anchorKey(a), ref(a)]));
    for (const row of rows) {
      const required = byKey.get(rowKey(row));
      if (required && !tokenizeCell(row.qdata_evidence).includes(required)) problems.add(`第 ${row.__row} 行：来源证据缺少当前版本锚点 ${required}`);
    }
  }
  for (const row of ledgers.menus.filter((r) => r.status === '已映射' || r.status === '部分映射')) {
    const id = /\b\d{15,}\b/.exec(row.wdata_target)?.[0];
    const refs = tokenizeCell(row.wdata_evidence);
    let found = false;
    for (const token of refs) {
      const m = /^([^:]+):(\d+)$/.exec(token);
      if (!m || !id) continue;
      const resolved = await ctx.resolvePath(m[1], 'wdata');
      if (resolved.exists && ctx.repoText(m[1]).split('\n')[Number(m[2]) - 1]?.includes(id)) found = true;
    }
    if (!found) problems.add(`menus 第 ${row.__row} 行：目标菜单 ID 须在引用的目标证据行出现`);
  }
  for (const row of ledgers.fields.filter((r) => ['保留', '经验证映射', '只读历史'].includes(r.status))) {
    const target = /^([\w]+)\.([\w]+)$/.exec(row.wdata_target);
    let found = false;
    for (const token of tokenizeCell(row.wdata_evidence)) {
      const m = /^([^:]+):(\d+)$/.exec(token);
      if (!m || !target) continue;
      const resolved = await ctx.resolvePath(m[1], 'wdata');
      const text = resolved.exists ? ctx.repoText(m[1]) : '';
      const line = text.split('\n')[Number(m[2]) - 1];
      if (new RegExp(`\\b${target[1]}\\b`).test(text) && line && new RegExp(`\\b${target[2]}\\b`).test(line)) found = true;
    }
    if (!found) problems.add(`fields 第 ${row.__row} 行：目标字段须在引用的目标证据行出现`);
  }
  for (const row of ledgers.pages) {
    const label = /详情抽屉“([^”]+)”行/.exec(row.wdata_behavior)?.[1];
    if (!label) continue;
    let found = false;
    for (const token of tokenizeCell(row.wdata_evidence)) {
      const m = /^([^:]+):(\d+)$/.exec(token);
      if (!m) continue;
      const resolved = await ctx.resolvePath(m[1], 'wdata');
      const line = resolved.exists ? ctx.repoText(m[1]).split('\n')[Number(m[2]) - 1] : '';
      if (line?.includes(`['${label}',`)) found = true;
    }
    if (!found) problems.add(`pages 第 ${row.__row} 行：详情字段 ${label} 须在引用的目标证据行出现`);
  }
  const pages = anchors.pages;
  for (const page of pages) checkPageRows(problems, page, ledgers.pages);
  for (const apiFile of anchors.apiFiles) {
    checkSetEquality(problems, `接口函数锚点 ${apiFile.apiRel}`, apiFile.apiFunctions, ledgers.pages.filter((r) => r.item_kind === 'api_function' && r.qdata_evidence.includes(apiFile.apiRel + ':')), (r) => r.name, (r) => r.qdata_item);
    const functions = new Map(apiFile.apiFunctions.map((f) => [f.name, `${apiFile.apiRel}:${f.line}`]));
    for (const row of ledgers.pages.filter((r) => r.item_kind === 'api_function' && r.qdata_evidence.includes(apiFile.apiRel + ':'))) {
      const required = functions.get(row.qdata_item);
      if (required && !tokenizeCell(row.qdata_evidence).includes(required)) problems.add(`pages 第 ${row.__row} 行：接口函数证据缺少锚点 ${required}`);
    }
  }
  for (const row of ledgers.pages) {
    const isElement = pages.some((page) => Object.hasOwn(page.pageFacts.elements, row.item_kind));
    if (!isElement && row.item_kind !== 'api_function') continue;
    const pageMatches = isElement
      ? pages.filter((page) => row.qdata_evidence.includes(page.pageRel + ':'))
      : anchors.apiFiles.filter((f) => row.qdata_evidence.includes(f.apiRel + ':'));
    if (pageMatches.length !== 1) problems.add(`pages 第 ${row.__row} 行：页面或接口函数必须唯一归属已声明来源`);
  }
  checkSetEquality(problems, '类型常量锚点', anchors.enumConstants, ledgers.types, (r) => r.name, (r) => r.qdata_dbtype);

  // 行级取值与引用规则。
  const roadmapItems = new Set([...readRepoText(ROADMAP_REL).matchAll(/WI\d+/g)].map((m) => m[0]));
  const pendingItems = pendingRoadmapItems(readRepoText(ROADMAP_REL));
  for (const key of Object.keys(CSV_FILES)) {
    checkRowRules(problems, key, ledgers[key], roadmapItems, pendingItems, scope.workItem);
  }
  checkUsedBy(problems, snap, ledgers.apis);

  // 调用方核对（scope.callers 声明时）。引入方下界始终运行；域外台账工作项只在
  // apis.csv 没有骨架行时运行。
  let callerInfo = null;
  if (scope.callers) {
    callerInfo = await computeCallers(snap, scope, anchors.controllers);
    checkCallerLowerBound(problems, ledgers.apis, callerInfo.byEndpoint);
    const apisHasSkeleton = ledgers.apis.some((r) => String(r.status ?? '').trim() === '');
    if (!apisHasSkeleton) {
      checkOwnerLedgerCoverage(problems, ledgers.apis, callerInfo.classification, scope.callers.ledgerByDomain ?? {}, scope.domain);
    }
  }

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
  if (!pagesHasSkeleton) for (const page of pages) checkReferenceCoverage(problems, ledgers.pages.filter((r) => r.qdata_evidence.includes(page.pageRel + ':')), page.pageFacts, page.pageRel);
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
  for (const page of pages) {
    const counts = Object.entries(page.pageFacts.elements).map(([kind, items]) => `${kind}=${items.length}`).join(' ');
    console.log(`页面锚点 ${page.pageRel} ${counts}`);
  }
  const apiTotal = anchors.apiFiles.reduce((n, f) => n + f.apiFunctions.length, 0);
  for (const f of anchors.apiFiles) console.log(`接口函数锚点 ${f.apiRel} ${f.apiFunctions.length} 行`);
  console.log(`接口函数合计 ${apiTotal} 行 = 台账 api_function 行 ${ledgers.pages.filter((r) => r.item_kind === 'api_function').length}`);
  console.log(`behavior 行 ${ledgers.pages.filter((r) => r.item_kind === 'behavior').length}`);
  console.log(`类型常量锚点 ${anchors.enumConstants.length} 行 = 台账 ${ledgers.types.length} 行`);
  console.log(`引用覆盖检查 ${pagesHasSkeleton ? '未运行（pages.csv 有骨架行）' : '已运行并通过'}；字典值并集检查 ${typesHasSkeleton ? '未运行（types.csv 有骨架行）' : '已运行并通过'}；总览统计块 ${overviewExists ? '已检查' : '未检查（总览不存在）'}`);
  if (callerInfo) {
    const fnHits = [...callerInfo.byEndpoint.values()].reduce((n, hit) => n + hit.functions.length, 0);
    const distinctImporters = new Set();
    for (const hit of callerInfo.byEndpoint.values()) for (const p of hit.importers) distinctImporters.add(p);
    console.log(`调用方核对 ${callerInfo.byEndpoint.size} 个端点：命中接口函数 ${fnHits} 个，引入方 ${distinctImporters.size} 个`);
  }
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

// --write-skeleton 的文件内容（纯函数，便于测试）：只预填键与 qData 侧证据，
// status 与 w-data 侧各列留空。没有类型声明时 types.csv 只写表头。
export function buildSkeletonFiles(anchors, callerMap, scope) {
  const files = {};
  {
    const lines = [csvRow(['menu_id', 'menu_type', 'name', 'perms', 'entry', 'qdata_query', 'qdata_evidence', 'wdata_target', 'wdata_evidence', 'status', 'note'])];
    for (const a of anchors.menus) {
      lines.push(csvRow([a.menu_id, a.menu_type, a.name, a.perms, a.entry ?? '', a.query ?? '', `${a.seedCsv}:${a.line}`, '', '', '', '']));
    }
    files['menus.csv'] = lines.join('\n') + '\n';
  }
  {
    const lines = [csvRow(['table', 'column', 'qdata_type', 'comment', 'qdata_evidence', 'wdata_target', 'wdata_type', 'wdata_evidence', 'status', 'note'])];
    for (const a of anchors.fields) {
      lines.push(csvRow([a.table, a.column, a.qdata_type, a.comment ?? '', `${a.fieldsCsv}:${a.line}`, '', '', '', '', '']));
    }
    files['fields.csv'] = lines.join('\n') + '\n';
  }
  {
    const lines = [csvRow(['method', 'path', 'handler', 'qdata_permission', 'qdata_evidence', 'used_by', 'wdata_endpoint', 'wdata_evidence', 'status', 'owner_ledger', 'note'])];
    for (const c of anchors.controllers) {
      for (const e of c.endpoints) {
        const usedBy = callerMap ? ((callerMap.get(`${e.method} ${e.path}`) ?? {}).importers ?? []).join(';') : '';
        lines.push(csvRow([e.method, e.path, e.handler ?? '', e.permission ?? '', `${c.rel}:${e.line}`, usedBy, '', '', '', '', '']));
      }
    }
    files['apis.csv'] = lines.join('\n') + '\n';
  }
  {
    const lines = [csvRow(['item_kind', 'qdata_item', 'qdata_evidence', 'wdata_behavior', 'wdata_evidence', 'status', 'note'])];
    const kinds = PAGE_ELEMENT_PATTERNS.map((p) => p.kind);
    for (const page of anchors.pages) {
      for (const kind of kinds) {
        for (const el of page.pageFacts.elements[kind] ?? []) {
          lines.push(csvRow([kind, el.item ?? `${kind}:${el.line}`, `${page.pageRel}:${el.line}`, '', '', '', '']));
        }
      }
      for (const h of page.pageFacts.handlers) {
        lines.push(csvRow(['behavior', h.name, `${page.pageRel}:${h.line}`, '', '', '', '']));
      }
    }
    for (const f of anchors.apiFiles) {
      for (const fn of f.apiFunctions) {
        lines.push(csvRow(['api_function', fn.name, `${f.apiRel}:${fn.line}`, '', '', '', '']));
      }
    }
    files['pages.csv'] = lines.join('\n') + '\n';
  }
  {
    const lines = [csvRow(['qdata_dbtype', 'qdata_dict_value', 'qdata_evidence', 'wdata_target', 'wdata_evidence', 'status', 'note'])];
    if (scope.types) {
      for (const c of anchors.enumConstants) {
        lines.push(csvRow([c.name, '', `${anchors.enumRel}:${c.line}`, '', '', '', '']));
      }
    }
    files['types.csv'] = lines.join('\n') + '\n';
  }
  return files;
}

// --write-skeleton 的拒绝检查：任一目标台账文件里有一行 status 非空就拒绝整体重写。
// 返回第一个违规文件名；目标文件不存在或只有骨架行时返回 null。
export function findSkeletonRefusal(dir) {
  for (const file of Object.values(CSV_FILES)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) continue;
    const offender = csvTable(fs.readFileSync(p, 'utf8')).find((r) => String(r.status ?? '').trim() !== '');
    if (offender) return file;
  }
  return null;
}

async function cmdWriteSkeleton(snap, scope, domain) {
  const dir = path.join(LEDGERS_ROOT, domain);
  // 目标文件里只要有一行 status 非空，就什么都不写并退出。
  const refused = findSkeletonRefusal(dir);
  if (refused) {
    console.error(`--write-skeleton 拒绝：${domain}/${refused} 有 status 非空的行（骨架重写只允许覆盖不存在或纯骨架的台账）`);
    process.exit(1);
  }
  const anchors = await collectAnchors(snap, scope);
  let callerMap = null;
  if (scope.callers) callerMap = (await computeCallers(snap, scope, anchors.controllers)).byEndpoint;
  const files = buildSkeletonFiles(anchors, callerMap, scope);
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), text, 'utf8');
  const pageRows = files['pages.csv'].replace(/\n+$/, '').split('\n').length - 1;
  process.stdout.write(`骨架已写入 ${domain}/：菜单 ${anchors.menus.length}、字段 ${anchors.fields.length}、端点 ${endpointCount(anchors.controllers)}、页面 ${pageRows}（结构元素 ${elementCount(anchors.pages)}、接口函数 ${apiFunctionCount(anchors.apiFiles)}、处理函数 ${handlerCount(anchors.pages)}）、类型 ${scope.types ? anchors.enumConstants.length : 0}\n`);
  process.exit(0);
}

function endpointCount(controllers) {
  return controllers.reduce((n, c) => n + c.endpoints.length, 0);
}

function elementCount(pages) {
  return pages.reduce((n, p) => n + Object.values(p.pageFacts.elements).reduce((m, items) => m + items.length, 0), 0);
}

function apiFunctionCount(apiFiles) {
  return apiFiles.reduce((n, f) => n + f.apiFunctions.length, 0);
}

function handlerCount(pages) {
  return pages.reduce((n, p) => n + p.pageFacts.handlers.length, 0);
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

function validateScope(scope, domain) {
  const legacy = ['page', 'apiFile', 'additionalPages'].filter((k) => Object.prototype.hasOwnProperty.call(scope, k));
  if (legacy.length) {
    console.error(`${domain}/scope.json 使用了不再支持的键（${legacy.join('、')}）：请改用 pages、apiFiles 数组。`);
    process.exit(1);
  }
  for (const key of ['pages', 'apiFiles']) {
    if (!Array.isArray(scope[key])) {
      console.error(`${domain}/scope.json 缺少 ${key} 数组`);
      process.exit(1);
    }
  }
  if (!/^WI\d+$/.test(String(scope.workItem ?? ''))) {
    console.error(`${domain}/scope.json 的 workItem 须为 WI 编号（「待核对」的承接检查按它拒绝自承接）`);
    process.exit(1);
  }
  if (!scope.menus || !Array.isArray(scope.menus.componentPrefixes) || !scope.menus.seedCsv) {
    console.error(`${domain}/scope.json 的 menus 须声明 componentPrefixes 与 seedCsv`);
    process.exit(1);
  }
  try {
    for (const p of scope.conditionPatterns ?? []) new RegExp(p);
  } catch (e) {
    console.error(`${domain}/scope.json 的 conditionPatterns 有无法编译的正则片段：${e.message}`);
    process.exit(1);
  }
  if (scope.callers) {
    for (const key of ['apiRoot', 'sourceRoot', 'classificationCsv']) {
      if (!scope.callers[key]) {
        console.error(`${domain}/scope.json 的 callers 缺少 ${key}`);
        process.exit(1);
      }
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const scopePath = path.join(LEDGERS_ROOT, args.domain, 'scope.json');
  if (!fs.existsSync(scopePath)) { console.error(`找不到 ${args.domain}/scope.json`); process.exit(1); }
  const scope = JSON.parse(fs.readFileSync(scopePath, 'utf8'));
  validateScope(scope, args.domain);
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
  else if (args.mode === 'write-skeleton') await cmdWriteSkeleton(snap, scope, args.domain);
  else await cmdCheck(snap, scope, args.domain);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}

export {
  Problems, checkRowRules, pendingRoadmapItems, checkSetEquality, checkPageRows, checkEvidenceRefs, checkVerifiedProof, tokenizeCell,
};
