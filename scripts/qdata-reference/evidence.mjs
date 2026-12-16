#!/usr/bin/env node
// 候选依据只读工具（M10-WI52 Phase 3/4 交付）。
// 用法（仓库根运行，Node >= 22）：
//   node scripts/qdata-reference/evidence.mjs --tables
//   node scripts/qdata-reference/evidence.mjs --ui
// 从 QDATA_SNAPSHOT_DIR 指向的固定提交快照读取已提交对象（git ls-tree + cat-file --batch），
// 只打印、不写任何文件。快照 HEAD 必须等于固定提交 389fd38ba9356273d38a95f09754611a4df77419
// 且工作区干净；测试可用 EVIDENCE_EXPECTED_COMMIT 覆盖期望提交。仓库内清单的位置可用
// EVIDENCE_REPO_ROOT 覆盖（仅测试用）。
// --tables：qdata-1.6.11-schema-tables.csv 的每张表，在全部顶层模块 */src/main 的 .java/.xml
// 里按表名不区分大小写、整词检索：@TableName 所在文件与行及其顶层模块（多模块时逐模块列出）、
// 无 @TableName 时 XML 或其他 Java 代码里第一处引用（文件路径排序后的第一处）、以及零引用
// （附建表语句行号与表注释）。
// --ui：qdata-ui/src 的源码文件逐个按 file_role 给出候选依据（file_role 的判定与 build.mjs
// genUiSources 一致）：
//   page（有关联菜单）→ 菜单与视图匹配清单里 expected_view_path 为该文件的那几行；
//   page（无菜单，路由引用）→ src/router 非注释代码里引用它的行；
//   view-component 与路由也没有引用的 page → 引用它的页面或上级组件的 import 行（含引用方
//     角色与目录；import 从去注释后的代码提取）；两者都没有时给快照文件清单行兜底；
//   api → 文件内第一个 url: 请求行（自引用），并列出引用它的页面目录；
//   shared-component → 引用它的页面目录与其中一处 import 行；
//   router/store/locale/util/layout/plugin/directive/composable/other → 依据是文件内第一个
//     导出或定义所在行（自引用）。
// 输出为竖线分隔的记录行，供人工审阅与一次性合并脚本解析。退出码：参数错误 1；快照缺失、
// 期望提交不符或工作区不干净 2（错误写标准错误，报告写标准输出）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { FIXED_COMMIT, BlobReader, csvTable, SECTION_ROLE, UI_SOURCE_EXTS } from './build.mjs';

// 与 stripJsComments 同一个状态机，但把注释内容替换为等长空格（保留换行）——这样在注释
// 消失的同时字符偏移与行号都和原文一致，import 的行号才能直接引用原文件。
function blankComments(text) {
  const n = text.length;
  const out = text.split('');
  let state = 'code'; // code | sq | dq | tpl | lc | bc
  let esc = false;
  for (let i = 0; i < n; i += 1) {
    const c = text[i];
    if (state === 'code') {
      if (c === '\'') state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      else if (c === '/' && text[i + 1] === '/') { state = 'lc'; i += 1; continue; }
      else if (c === '/' && text[i + 1] === '*') { state = 'bc'; i += 1; continue; }
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? '\'' : '"';
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === q) state = 'code';
      continue;
    }
    if (state === 'tpl') {
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === '`') state = 'code';
      continue;
    }
    if (state === 'lc') {
      if (c === '\n') { state = 'code'; continue; }
      out[i] = ' ';
      continue;
    }
    if (state === 'bc') {
      if (c === '*' && text[i + 1] === '/') { out[i] = ' '; i += 1; out[i] = ' '; state = 'code'; continue; }
      if (c !== '\n') out[i] = ' ';
      continue;
    }
  }
  return out.join('');
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.EVIDENCE_REPO_ROOT
  ? path.resolve(process.env.EVIDENCE_REPO_ROOT)
  : path.resolve(SCRIPT_DIR, '..', '..');
const REF_DIR = 'docs/references/qdata-1.6.11';
const INIT_SQL = 'sql/mysql/initialization/latest初始化.sql';
const UI_SRC = 'qdata-ui/src/';
const MAX_IMPORTERS = 6;
const MAX_DIRS = 8;

function fail2(msg) {
  console.error('exit=2：' + msg);
  process.exit(2);
}

function gitOut(dir, args) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', dir, ...args], {
    encoding: 'buffer',
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (r.status !== 0) fail2(`git ${args.join(' ')} 失败：${r.stderr ? r.stderr.toString('utf8') : ''}`);
  return r.stdout ? r.stdout.toString('utf8') : '';
}

function loadEvidenceSnapshot() {
  const dir = process.env.QDATA_SNAPSHOT_DIR;
  if (!dir || !dir.trim()) {
    fail2('环境变量 QDATA_SNAPSHOT_DIR 未设置——它必须指向检出固定提交 ' + FIXED_COMMIT + ' 的 qData 快照目录。');
  }
  const expected = (process.env.EVIDENCE_EXPECTED_COMMIT || FIXED_COMMIT).trim();
  const head = gitOut(dir, ['rev-parse', 'HEAD']).trim();
  if (head !== expected) fail2(`快照 HEAD（${head}）不等于期望提交（${expected}）。`);
  if (gitOut(dir, ['status', '--porcelain']).trim()) fail2('快照工作区不干净（git status --porcelain 非空）。');
  const out = gitOut(dir, ['ls-tree', '-r', '-z', '-l', 'HEAD']);
  const files = new Map();
  for (const entry of out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const meta = entry.slice(0, tab).trim().split(/\s+/);
    files.set(entry.slice(tab + 1), { sha: meta[2], size: Number(meta[3]) });
  }
  return { dir, files, reader: new BlobReader(dir), head };
}

function readRepoCsv(rel) {
  return csvTable(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
}

// 每条 CSV 记录（含表头）的起始行号（1 起）；引号内的换行不算新记录。与 anchors.mjs 同口径。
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

function readRepoCsvWithLines(rel) {
  const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const starts = csvRecordStartLines(text);
  const rows = csvTable(text);
  return rows.map((r, i) => ({ ...r, line: starts[i + 1] }));
}

async function readBlobText(snap, p) {
  const entry = snap.files.get(p);
  if (!entry) throw new Error(`快照里没有 ${p}`);
  return (await snap.reader.get(entry.sha)).toString('utf8');
}

// 正则命中的行号（1 起）：按命中结束位置（说明符所在行，多行 import 时取收尾引号那一行）
// 之前的换行数折算。
function matchAllWithLines(text, re) {
  const out = [];
  let line = 1;
  let last = 0;
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length - 1;
    for (let i = last; i < end; i += 1) if (text.charCodeAt(i) === 10) line += 1;
    last = end;
    out.push({ groups: m, index: m.index, line });
    if (m.index === re.lastIndex) re.lastIndex += 1;
  }
  return out;
}

// ---------------------------------------------------------------------------
// --tables
// ---------------------------------------------------------------------------

const TABLE_NAME_ANNOTATION_RE = /@TableName\s*\(\s*(?:value\s*=\s*)?"([^"]+)"/;

async function collectTableEvidence(snap) {
  const tables = readRepoCsv(`${REF_DIR}/qdata-1.6.11-schema-tables.csv`);
  const rules = new Map(readRepoCsv(`${REF_DIR}/qdata-1.6.11-table-rules.csv`).map((r) => [r.table_name, r]));
  const names = tables.map((t) => t.table_name);
  const byLower = new Map(names.map((n) => [n.toLowerCase(), n]));
  const targets = [...snap.files.keys()].filter((p) => {
    if (!p.endsWith('.java') && !p.endsWith('.xml')) return false;
    const slash = p.indexOf('/');
    if (slash <= 0) return false;
    return p.includes('/src/main/');
  }).sort();
  const evidence = new Map(names.map((n) => [n, { tn: new Map(), ref: null, count: 0 }]));
  for (const p of targets) {
    const text = await readBlobText(snap, p);
    const lines = text.split('\n');
    const module = p.slice(0, p.indexOf('/'));
    const isJava = p.endsWith('.java');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (isJava && line.includes('@TableName')) {
        const m = TABLE_NAME_ANNOTATION_RE.exec(line);
        if (m) {
          const t = byLower.get(m[1].toLowerCase());
          if (t) {
            const e = evidence.get(t);
            if (!e.tn.has(module)) e.tn.set(module, { path: p, line: i + 1 });
          }
        }
      }
      const idents = line.match(/[A-Za-z0-9_]+/g);
      if (!idents) continue;
      for (const id of idents) {
        const t = byLower.get(id.toLowerCase());
        if (!t) continue;
        const e = evidence.get(t);
        e.count += 1;
        if (!e.ref) e.ref = { path: p, line: i + 1, module };
      }
    }
  }
  return { tables, rules, evidence, targetCount: targets.length };
}

function printTableEvidence({ tables, rules, evidence, targetCount }) {
  let tnSingle = 0;
  let tnMulti = 0;
  let refOnly = 0;
  let zero = 0;
  for (const t of tables) {
    const n = t.table_name;
    const rule = rules.get(n) || {};
    const e = evidence.get(n);
    console.log(`TBL|${n}|${rule.domain || ''}|${rule.category || ''}`);
    const modules = [...e.tn.keys()].sort();
    if (modules.length === 1) {
      tnSingle += 1;
      const loc = e.tn.get(modules[0]);
      console.log(`  TN|${modules[0]}|${loc.path}:${loc.line}`);
    } else if (modules.length > 1) {
      tnMulti += 1;
      for (const m of modules) {
        const loc = e.tn.get(m);
        console.log(`  TN|${m}|${loc.path}:${loc.line}`);
      }
    } else if (e.ref) {
      refOnly += 1;
      console.log(`  REF|${e.ref.module}|${e.ref.path}:${e.ref.line}`);
    } else {
      zero += 1;
      console.log(`  NONE|${INIT_SQL}:${t.source_line}|${t.table_comment}|${t.table_prefix}`);
    }
  }
  console.log(`SUMMARY|tn_single=${tnSingle}|tn_multi=${tnMulti}|ref_only=${refOnly}|zero=${zero}`);
  console.log(`SCAN|files=${targetCount}`);
}

// ---------------------------------------------------------------------------
// --ui
// ---------------------------------------------------------------------------

const ROUTE_IMPORT_RE = /import\(\s*(['"])((?:@\/|\/)?views\/[^'"]+)\1\s*\)/g;
const IMPORT_SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
const URL_RE = /\burl\s*:\s*(['"`])([^'"`]+)\1/;
const FALLBACK_URL_RE = /(['"`])(\/[^'"`]+)\1/;
const DEF_LINE_RE = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function|class)\b|\bexport\s+default\b|\bexport\s*\{/;

function uiSection(p) {
  const rel = p.slice(UI_SRC.length);
  return rel.includes('/') ? rel.slice(0, rel.indexOf('/')) : '(root)';
}

function resolveRouteRef(ref, fileSet) {
  let p = ref.replace(/^@\//, '').replace(/^\//, '');
  if (!p.startsWith('views/')) return null;
  if (p.endsWith('.vue')) {
    const f = UI_SRC + p;
    return fileSet.has(f) ? f : null;
  }
  const a = `${UI_SRC}${p}.vue`;
  if (fileSet.has(a)) return a;
  const b = `${UI_SRC}${p}/index.vue`;
  if (fileSet.has(b)) return b;
  return null;
}

function resolveSpec(spec, fromFile, fileSet) {
  let base;
  if (spec.startsWith('@/')) base = UI_SRC + spec.slice(2);
  else if (spec.startsWith('./') || spec.startsWith('../')) {
    const dir = fromFile.slice(0, fromFile.lastIndexOf('/'));
    base = path.posix.normalize(path.posix.join(dir, spec));
  } else return null;
  const cands = [];
  if (/\.[A-Za-z0-9]+$/.test(base)) cands.push(base);
  else for (const e of UI_SOURCE_EXTS) cands.push(`${base}.${e}`);
  for (const e of UI_SOURCE_EXTS) cands.push(`${base}/index.${e}`);
  for (const c of cands) if (fileSet.has(c)) return c;
  return null;
}

function roleOf(f, pageSet) {
  if (SECTION_ROLE[f.section]) return SECTION_ROLE[f.section];
  if (f.section === 'views' && f.ext === 'vue') return pageSet.has(f.path) ? 'page' : 'view-component';
  return 'other';
}

function firstUrlLine(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const m = URL_RE.exec(lines[i]);
    if (m) return { line: i + 1, url: m[2] };
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('request')) continue;
    const m = FALLBACK_URL_RE.exec(lines[i]);
    if (m) return { line: i + 1, url: m[2] };
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (/\bhttp\s*\(/.test(lines[i])) return { line: i + 1, url: '(http 调用行)' };
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (/\bWebSocket\b/.test(lines[i])) return { line: i + 1, url: '(WebSocket 相关行)' };
  }
  return null;
}

function firstDefLine(lines) {
  for (let i = 0; i < lines.length; i += 1) if (DEF_LINE_RE.test(lines[i])) return i + 1;
  return null;
}

async function collectUiEvidence(snap) {
  const rules = new Map(readRepoCsv(`${REF_DIR}/qdata-1.6.11-ui-source-rules.csv`).map((r) => [r.source_path, r]));
  const all = [...snap.files.keys()].filter((p) => p.startsWith(UI_SRC));
  const sourcePaths = all.filter((p) => UI_SOURCE_EXTS.has(p.slice(p.lastIndexOf('.') + 1).toLowerCase())).sort();
  const fileSet = new Set(sourcePaths);
  const files = sourcePaths.map((p) => ({
    path: p,
    section: uiSection(p),
    ext: p.slice(p.lastIndexOf('.') + 1).toLowerCase(),
  }));
  // 菜单命中：菜单与视图匹配清单的 exact 行
  const matchRows = readRepoCsvWithLines(`${REF_DIR}/qdata-1.6.11-menu-view-match.csv`);
  const linked = new Map();
  const menuHitFiles = new Set();
  let menuHitRowCount = 0;
  for (const r of matchRows) {
    if (r.snapshot_match !== 'exact') continue;
    menuHitRowCount += 1;
    menuHitFiles.add(r.expected_view_path);
    if (!linked.has(r.expected_view_path)) linked.set(r.expected_view_path, []);
    linked.get(r.expected_view_path).push({ menuId: r.menu_id, menuName: r.menu_name, line: r.line });
  }
  // 快照文件清单的行号（零引用时的兜底引用）
  const uiFilesRows = readRepoCsvWithLines(`${REF_DIR}/qdata-1.6.11-ui-source-files.csv`);
  const uiFilesLine = new Map(uiFilesRows.map((r) => [r.source_path, r.line]));
  // 路由引用：src/router 非注释代码里的 import(...) views 路径（与 build.mjs 同口径；行号按原文计算）
  const routeRef = new Map();
  let unresolvedRouteRefs = 0;
  const routerFiles = files.filter((f) => f.section === 'router').map((f) => f.path);
  for (const rf of routerFiles) {
    const code = blankComments(await readBlobText(snap, rf));
    for (const hit of matchAllWithLines(code, ROUTE_IMPORT_RE)) {
      const target = resolveRouteRef(hit.groups[2], fileSet);
      if (!target) { unresolvedRouteRefs += 1; continue; }
      if (!routeRef.has(target)) routeRef.set(target, { path: rf, line: hit.line });
    }
  }
  // import 图：所有源码文件的注释置空文本里的 import/require 说明符（行号与原文一致）
  const texts = new Map();
  const rawLines = new Map();
  for (const p of sourcePaths) {
    const raw = await readBlobText(snap, p);
    texts.set(p, blankComments(raw));
    rawLines.set(p, raw.split('\n'));
  }
  const importers = new Map();
  for (const from of sourcePaths) {
    const seen = new Set();
    for (const hit of matchAllWithLines(texts.get(from), IMPORT_SPEC_RE)) {
      const spec = hit.groups[1];
      const target = resolveSpec(spec, from, fileSet);
      if (!target || target === from || seen.has(`${target}@${hit.line}`)) continue;
      seen.add(`${target}@${hit.line}`);
      if (!importers.has(target)) importers.set(target, []);
      importers.get(target).push({ from, line: hit.line });
    }
  }
  const pageSet = new Set([...menuHitFiles, ...routeRef.keys()]);
  const perFile = files.map((f) => {
    const role = roleOf(f, pageSet);
    return {
      ...f,
      role,
      candidate: rules.get(f.path) || {},
      menus: linked.get(f.path) || [],
      route: routeRef.get(f.path) || null,
      lines: rawLines.get(f.path) || [],
      importerList: (importers.get(f.path) || []).map((x) => ({
        ...x,
        role: roleOf(files.find((y) => y.path === x.from), pageSet),
        section: uiSection(x.from),
      })),
      uiFilesLine: uiFilesLine.get(f.path) || null,
    };
  });
  return { perFile, menuHitRowCount, unresolvedRouteRefs, routeFileCount: routeRef.size };
}

function printUiEvidence({ perFile, menuHitRowCount, unresolvedRouteRefs, routeFileCount }) {
  const counts = { page_menu: 0, page_route: 0, 'view-component': 0, api: 0, 'shared-component': 0, common: 0 };
  let nolist = 0;
  for (const f of perFile) {
    console.log(`UI|${f.path}|${f.role}|${f.candidate.domain || ''}`);
    for (const m of f.menus) console.log(`  MENU|${m.menuId}|${m.menuName}|${m.line}`);
    if (f.route) console.log(`  ROUTE|${f.route.path}|${f.route.line}`);
    const sortedImporters = [...f.importerList].sort((a, b) => {
      const pa = a.role === 'page' ? 0 : 1;
      const pb = b.role === 'page' ? 0 : 1;
      return pa !== pb ? pa - pb : (a.from < b.from ? -1 : a.from > b.from ? 1 : a.line - b.line);
    });
    for (const imp of sortedImporters.slice(0, MAX_IMPORTERS)) {
      console.log(`  IMP|${imp.from}|${imp.line}|${imp.role}|${imp.section}`);
    }
    if (sortedImporters.length > MAX_IMPORTERS) console.log(`  IMPMORE|${sortedImporters.length - MAX_IMPORTERS}`);
    const pageDirs = [...new Set(sortedImporters
      .filter((x) => x.role === 'page' || x.section === 'views')
      .map((x) => x.from.slice(UI_SRC.length).split('/').slice(0, 2).join('/')))];
    if (pageDirs.length) console.log(`  IMPDIRS|${pageDirs.slice(0, MAX_DIRS).join(';')}`);
    if (f.role === 'page') {
      if (f.menus.length) counts.page_menu += 1;
      else counts.page_route += 1;
    } else if (f.role === 'view-component') counts['view-component'] += 1;
    else if (f.role === 'api') counts.api += 1;
    else if (f.role === 'shared-component') counts['shared-component'] += 1;
    else counts.common += 1;
    if (f.role === 'api') {
      const url = firstUrlLine(f.lines);
      if (url) console.log(`  URL|${url.line}|${url.url}`);
      else if (f.uiFilesLine) console.log(`  NOLIST|${f.uiFilesLine}`);
    } else if (['router', 'store', 'locale', 'util', 'layout', 'plugin', 'directive', 'composable', 'other'].includes(f.role)) {
      const def = firstDefLine(f.lines);
      if (def) console.log(`  DEF|${def}`);
      else if (f.uiFilesLine) console.log(`  NOLIST|${f.uiFilesLine}`);
    } else if (!f.route && !f.menus.length && !sortedImporters.length && f.uiFilesLine) {
      nolist += 1;
      console.log(`  NOLIST|${f.uiFilesLine}`);
    }
  }
  console.log(`SUMMARY|page_menu=${counts.page_menu}|page_route=${counts.page_route}|view_component=${counts['view-component']}|api=${counts.api}|shared_component=${counts['shared-component']}|common=${counts.common}|nolist=${nolist}`);
  console.log(`SCAN|menu_hit_rows=${menuHitRowCount}|route_files=${routeFileCount}|unresolved_route_refs=${unresolvedRouteRefs}`);
}

async function main() {
  const argv = process.argv.slice(2);
  let mode = null;
  for (const a of argv) {
    if (a === '--tables') mode = 'tables';
    else if (a === '--ui') mode = 'ui';
    else {
      console.error(`未知参数：${a}`);
      process.exit(1);
    }
  }
  if (!mode) {
    console.error('需要 --tables 或 --ui');
    process.exit(1);
  }
  const snap = loadEvidenceSnapshot();
  try {
    if (mode === 'tables') {
      printTableEvidence(await collectTableEvidence(snap));
    } else {
      printUiEvidence(await collectUiEvidence(snap));
    }
  } finally {
    snap.reader.close();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}
