#!/usr/bin/env node
/**
 * qData 1.6.11 参照清单的生成与校验脚本。
 *
 * 从 QDATA_SNAPSHOT_DIR 指向的固定提交快照读取数据（快照只读，内容一律取自
 * git 对象库中的 blob），重新生成参照清单：
 *   - 默认：把各清单重新生成到被忽略的 _tmp/qdata-reference/ 下；
 *   - --check [--only <清单名>[,...]]：与仓库中的对应内容逐字节比较，并执行
 *     该清单的完整性断言；不一致或断言不成立时 exit=1；
 *   - --write [--only <清单名>]：把所选清单的生成结果写回仓库。
 *
 * 环境变量 QDATA_SNAPSHOT_DIR 未设置、快照 HEAD 不等于固定提交或快照工作区
 * 不干净时 exit=2。
 *
 * 零第三方依赖；Node >= 22（engines.node ^22.0.0）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FIXED_COMMIT = '389fd38ba9356273d38a95f09754611a4df77419';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..');
const REF_DIR = 'docs/references/qdata-1.6.11';

const MANIFEST_ORDER = ['inventory', 'tables', 'ui-sources', 'dependencies', 'license-stats'];
const MANIFESTS = {
  inventory: { file: `${REF_DIR}/qdata-1.6.11-snapshot-inventory.csv` },
  tables: {
    rules: `${REF_DIR}/qdata-1.6.11-table-rules.csv`,
    file: `${REF_DIR}/qdata-1.6.11-table-classification.csv`,
  },
  'ui-sources': {
    rules: `${REF_DIR}/qdata-1.6.11-ui-source-rules.csv`,
    file: `${REF_DIR}/qdata-1.6.11-ui-source-classification.csv`,
  },
  dependencies: { file: `${REF_DIR}/qdata-1.6.11-dependencies.csv` },
  'license-stats': { file: `${REF_DIR}/qdata-1.6.11-license-sources.md` },
};
const LICENSE_START = '<!-- qdata-reference:license-stats start -->';
const LICENSE_END = '<!-- qdata-reference:license-stats end -->';

// ---------------------------------------------------------------------------
// 快照访问
// ---------------------------------------------------------------------------

function fail2(msg) {
  console.error('exit=2：' + msg);
  process.exit(2);
}

function runGitOut(dir, args) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', dir, ...args], {
    encoding: 'buffer',
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (r.status !== 0) fail2(`git ${args.join(' ')} 失败：${r.stderr ? r.stderr.toString('utf8') : ''}`);
  return r.stdout ? r.stdout.toString('utf8') : '';
}

class BlobReader {
  constructor(dir) {
    this.dir = dir;
    this.proc = null;
    this.buf = null;
    this.pending = [];
  }

  ensureProc() {
    if (this.proc) return;
    this.proc = spawn('git', ['--no-optional-locks', '-C', this.dir, 'cat-file', '--batch'], {
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    this.proc.on('exit', () => { this.proc = null; });
    this.proc.stdout.on('data', (chunk) => {
      this.buf = this.buf ? Buffer.concat([this.buf, chunk]) : chunk;
      this.flushPending();
    });
  }

  flushPending() {
    while (this.pending.length && this.buf.length >= this.pending[0].n) {
      const p = this.pending.shift();
      p.resolve(this.take(p.n));
    }
  }

  take(n) {
    const b = this.buf.subarray(0, n);
    this.buf = this.buf.subarray(n);
    return b;
  }

  readExact(n) {
    return new Promise((resolve, reject) => {
      if (this.buf && this.buf.length >= n) { resolve(this.take(n)); return; }
      this.pending.push({ n, resolve, reject });
    });
  }

  async readLineRaw() {
    const chunks = [];
    for (;;) {
      const b = await this.readExact(1);
      if (b[0] === 0x0a) break;
      chunks.push(b);
    }
    return Buffer.concat(chunks);
  }

  async writeLine(s) {
    this.ensureProc();
    await new Promise((resolve, reject) => {
      this.proc.stdin.write(s + '\n', (err) => (err ? reject(err) : resolve()));
    });
  }

  async get(sha) {
    await this.writeLine(sha);
    const header = (await this.readLineRaw()).toString('utf8').trim();
    if (header.endsWith(' missing')) throw new Error(`快照中缺少对象 ${sha}`);
    const parts = header.split(' ');
    if (parts[1] !== 'blob') throw new Error(`对象 ${sha} 不是 blob（${header}）`);
    const size = Number(parts[2]);
    const content = await this.readExact(size);
    await this.readExact(1); // cat-file 在内容后补一个换行
    return content;
  }

  close() {
    if (this.proc) { this.proc.stdin.end(); this.proc = null; }
  }
}

function loadSnapshot() {
  const dir = process.env.QDATA_SNAPSHOT_DIR;
  if (!dir || !dir.trim()) {
    fail2('环境变量 QDATA_SNAPSHOT_DIR 未设置——它必须指向检出固定提交 ' + FIXED_COMMIT + ' 的 qData 快照目录。');
  }
  const head = runGitOut(dir, ['rev-parse', 'HEAD']).trim();
  if (head !== FIXED_COMMIT) {
    fail2(`快照 HEAD（${head}）不等于固定提交（${FIXED_COMMIT}）。`);
  }
  if (runGitOut(dir, ['rev-parse', 'v1.6.11^{commit}']).trim() !== FIXED_COMMIT) fail2('v1.6.11 标签不匹配。');
  const dirty = runGitOut(dir, ['status', '--porcelain']);
  if (dirty.trim()) {
    const head10 = dirty.split('\n').slice(0, 10).join('\n');
    fail2('快照工作区不干净（git status --porcelain 非空）：\n' + head10);
  }
  // A blobless partial clone cannot answer `ls-tree -l` without fetching every blob of the whole
  // repository; there the sizes come from the blobs where a command already reads them.
  const promisor = spawnSync('git', ['-C', dir, 'config', '--get', 'remote.origin.promisor'], { encoding: 'utf8' });
  const partial = promisor.status === 0 && promisor.stdout.trim() === 'true';
  const out = runGitOut(dir, partial ? ['ls-tree', '-r', '-z', 'HEAD'] : ['ls-tree', '-r', '-z', '-l', 'HEAD']);
  const files = new Map();
  for (const entry of out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const meta = entry.slice(0, tab).trim().split(/\s+/);
    files.set(entry.slice(tab + 1), { sha: meta[2], size: partial ? null : Number(meta[3]) });
  }
  return { dir, files, reader: new BlobReader(dir) };
}

// ---------------------------------------------------------------------------
// CSV 读写（RFC 4180 风格：字段含逗号/引号/换行/首尾空白时加引号）
// ---------------------------------------------------------------------------

function csvField(v) {
  const s = String(v ?? '');
  if (/[",\r\n]/.test(s) || s !== s.trim()) return '"' + s.replaceAll('"', '""') + '"';
  return s;
}

function csvRow(fields) {
  return fields.map(csvField).join(',');
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += c; i += 1; continue;
    }
    if (c === '"') { inQuotes = true; i += 1; continue; }
    if (c === ',') { row.push(field); field = ''; i += 1; continue; }
    if (c === '\r') { i += 1; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 1; continue; }
    field += c; i += 1;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function csvTable(text) {
  const rows = parseCsv(text).filter((r) => r.length > 1 || (r[0] ?? '').trim() !== '');
  const header = rows[0];
  return rows.slice(1).map((r) => {
    const obj = {};
    header.forEach((h, idx) => { obj[h] = r[idx] ?? ''; });
    return obj;
  });
}

// ---------------------------------------------------------------------------
// SQL 解析（语句切分、建表语句、种子语句）
// ---------------------------------------------------------------------------

const CONSTRAINT_KEYWORDS = new Set([
  'PRIMARY', 'UNIQUE', 'KEY', 'CONSTRAINT', 'INDEX', 'FULLTEXT', 'SPATIAL', 'FOREIGN', 'CHECK', 'EXCLUDE',
]);

/** 按引号与注释状态切出顶层 SQL 语句；返回 [{ line, text }]，line 为首个有效字符所在行。 */
function splitSqlStatements(text, { noBackslashEscapes = false } = {}) {
  const n = text.length;
  const stmts = [];
  let state = 'code'; // code | sq | dq | bt | lc | bc
  let esc = false;
  let start = 0;
  let sigStart = -1;
  let sigLine = 0;
  let line = 1;
  for (let i = 0; i < n; i += 1) {
    const c = text[i];
    if (c === '\n') line += 1;
    if (state === 'code') {
      if (c === '\'') { state = 'sq'; }
      else if (c === '"') { state = 'dq'; }
      else if (c === '`') { state = 'bt'; }
      else if (c === '-' && text[i + 1] === '-') {
        const nx = text[i + 2];
        if (nx === undefined || nx === ' ' || nx === '\t' || nx === '\n' || nx === '\r') { state = 'lc'; i += 1; continue; }
      }
      else if (c === '#') { state = 'lc'; }
      else if (c === '/' && text[i + 1] === '*') { state = 'bc'; i += 1; continue; }
      else if (c === ';') {
        if (sigStart >= 0) stmts.push({ line: sigLine, text: text.slice(sigStart, i) });
        sigStart = -1; sigLine = 0;
        start = i + 1;
        continue;
      }
      else if (/\s/.test(c)) { continue; }
      if (sigStart < 0) { sigStart = i; sigLine = line; }
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? '\'' : '"';
      if (esc) { esc = false; continue; }
      if (!noBackslashEscapes && c === '\\') { esc = true; continue; }
      if (c === q) {
        if (text[i + 1] === q) { i += 1; continue; }
        state = 'code';
      }
      continue;
    }
    if (state === 'bt') {
      if (c === '`') {
        if (text[i + 1] === '`') { i += 1; continue; }
        state = 'code';
      }
      continue;
    }
    if (state === 'lc') {
      if (c === '\n') state = 'code';
      continue;
    }
    if (state === 'bc') {
      if (c === '*' && text[i + 1] === '/') { state = 'code'; i += 1; }
      continue;
    }
  }
  if (sigStart >= 0) stmts.push({ line: sigLine, text: text.slice(sigStart) });
  return stmts;
}

/** 在语句文本内按引号/注释状态扫描一对括号，返回深度 1 处的逗号与条目起点。 */
function scanParenBody(text, openIdx, openLine, { noBackslashEscapes = false } = {}) {
  const n = text.length;
  let depth = 0;
  let state = 'code';
  let esc = false;
  let line = openLine;
  const commas = [];
  const itemStarts = [];
  let pendingItem = false;
  for (let i = openIdx; i < n; i += 1) {
    const c = text[i];
    if (c === '\n') line += 1;
    if (state === 'code') {
      if (depth === 1 && c === ',') { commas.push(i); pendingItem = true; continue; }
      if (depth === 1 && pendingItem && !/\s/.test(c)) { itemStarts.push({ idx: i, line }); pendingItem = false; }
      if (c === '(') {
        depth += 1;
        if (depth === 1) { pendingItem = true; }
        continue;
      }
      if (c === ')') {
        depth -= 1;
        if (depth === 0) return { closeIdx: i, commas, itemStarts };
        continue;
      }
      if (c === '\'') { state = 'sq'; continue; }
      if (c === '"') { state = 'dq'; continue; }
      if (c === '`') { state = 'bt'; continue; }
      if (c === '-' && text[i + 1] === '-') {
        const nx = text[i + 2];
        if (nx === undefined || nx === ' ' || nx === '\t' || nx === '\n' || nx === '\r') { state = 'lc'; i += 1; continue; }
      }
      if (c === '#') { state = 'lc'; continue; }
      if (c === '/' && text[i + 1] === '*') { state = 'bc'; i += 1; continue; }
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? '\'' : '"';
      if (esc) { esc = false; continue; }
      if (!noBackslashEscapes && c === '\\') { esc = true; continue; }
      if (c === q) {
        if (text[i + 1] === q) { i += 1; continue; }
        state = 'code';
      }
      continue;
    }
    if (state === 'bt') {
      if (c === '`') {
        if (text[i + 1] === '`') { i += 1; continue; }
        state = 'code';
      }
      continue;
    }
    if (state === 'lc') {
      if (c === '\n') state = 'code';
      continue;
    }
    if (state === 'bc') {
      if (c === '*' && text[i + 1] === '/') { state = 'code'; i += 1; }
      continue;
    }
  }
  return { closeIdx: -1, commas, itemStarts };
}

function unescapeSqlString(s, { noBackslashEscapes = false } = {}) {
  const escapes = { '0': '\0', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a', "'": "'", '"': '"', '\\': '\\' };
  if (noBackslashEscapes) return s.replace(/''/g, "'");
  return s.replace(/\\([\s\S])|''/g, (match, c) => c === undefined ? "'" : c === '%' || c === '_' ? `\\${c}` : (escapes[c] ?? c));
}

function extractToken(itemText) {
  const t = itemText.trim();
  if (t.startsWith('`')) {
    const quoted = /^`((?:``|[^`])+)`/.exec(t);
    if (quoted) return { name: quoted[1].replace(/``/g, '`'), rest: t.slice(quoted[0].length) };
  }
  const m = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(t);
  return m ? { name: m[1], rest: t.slice(m[1].length) } : { name: '', rest: t };
}

/** 解析一条 CREATE TABLE 语句。 */
function parseCreateTable(stmt, options = {}) {
  const m = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_]+)`?\s*/i.exec(stmt.text);
  if (!m) return null;
  const name = m[1];
  const openRel = stmt.text.indexOf('(', m[0].length - 1);
  const openIdx = openRel >= m[0].length - 1 ? openRel : stmt.text.indexOf('(', m[0].length);
  const body = scanParenBody(stmt.text, openIdx, stmt.line, options);
  const columns = [];
  const constraints = [];
  for (let k = 0; k < body.itemStarts.length; k += 1) {
    const from = body.itemStarts[k].idx;
    const to = k + 1 < body.itemStarts.length ? body.itemStarts[k + 1].idx : body.closeIdx;
    const itemText = stmt.text.slice(from, to);
    const tok = extractToken(itemText);
    const entry = { name: tok.name, line: body.itemStarts[k].line };
    if (tok.name && (itemText.trimStart().startsWith('`') || !CONSTRAINT_KEYWORDS.has(tok.name.toUpperCase()))) columns.push(entry);
    else constraints.push(entry);
  }
  const tail = stmt.text.slice(body.closeIdx + 1);
  const commentPattern = options.noBackslashEscapes ? /COMMENT\s*=\s*'((?:[^']|'')*)'/i : /COMMENT\s*=\s*'((?:[^'\\]|\\.|'')*)'/i;
  const cm = commentPattern.exec(tail);
  const comment = cm ? unescapeSqlString(cm[1], options) : '';
  return { name, comment, columns, constraints };
}

/** 解析 REPLACE INTO / INSERT INTO 语句的行值。 */
function parseSeedStatement(stmt, tableName, options = {}) {
  const m = new RegExp(`^(?:REPLACE|INSERT)\\s+INTO\\s+\`?${tableName}\`?\\s*`, 'i').exec(stmt.text);
  if (!m) return null;
  let idx = m[0].length;
  if (stmt.text[idx] !== '(') return null;
  const colBody = scanParenBody(stmt.text, idx, stmt.line, options);
  const columns = [];
  for (let k = 0; k < colBody.itemStarts.length; k += 1) {
    const from = colBody.itemStarts[k].idx;
    const to = k + 1 < colBody.itemStarts.length ? colBody.itemStarts[k + 1].idx : colBody.closeIdx;
    columns.push(extractToken(stmt.text.slice(from, to)).name);
  }
  const rest = stmt.text.slice(colBody.closeIdx + 1);
  const vm = /^\s*VALUES\b/i.exec(rest);
  if (!vm) return { columns, rows: [] };
  const tuples = [];
  let i = colBody.closeIdx + 1 + vm.index + vm[0].length;
  const n = stmt.text.length;
  while (i < n) {
    while (/\s/.test(stmt.text[i] ?? '') && i < n) i += 1;
    if (stmt.text[i] === '(') {
      const body = scanParenBody(stmt.text, i, stmt.line, options);
      if (body.closeIdx < 0) throw new Error('VALUES 元组括号未闭合');
      const values = [];
      for (let k = 0; k < body.itemStarts.length; k += 1) {
        const from = body.itemStarts[k].idx;
        const to = k < body.commas.length ? body.commas[k] : body.closeIdx;
        if (to <= from) continue;
        const raw = stmt.text.slice(from, to).trim();
        if (/^null$/i.test(raw)) values.push(null);
        else if (raw.startsWith('\'')) values.push(unescapeSqlString(raw.slice(1, -1), options));
        else values.push(raw);
      }
      tuples.push(values);
      i = body.closeIdx + 1;
      while (i < n && /\s/.test(stmt.text[i])) i += 1;
      if (stmt.text[i] === ',') { i += 1; continue; }
      if (i === n || stmt.text[i] === ';' || /^ON\s+DUPLICATE\s+KEY\s+UPDATE\b/i.test(stmt.text.slice(i))) break;
      throw new Error('VALUES 元组后存在不支持的语法');
    }
    throw new Error('VALUES 后缺少元组');
  }
  return { columns, rows: tuples };
}

// ---------------------------------------------------------------------------
// 基线脚本的整体解析（缓存于单次进程内）
// ---------------------------------------------------------------------------

let sqlDataCache = null;

async function getSqlData(snap) {
  if (sqlDataCache) return sqlDataCache;
  const p = 'sql/mysql/initialization/latest初始化.sql';
  const text = await readBlobText(snap, p);
  return (sqlDataCache = analyzeBaselineSql(text));
}

async function readBlobText(snap, path_) {
  const entry = snap.files.get(path_);
  if (!entry) throw new Error(`快照中缺少文件 ${path_}`);
  return (await snap.reader.get(entry.sha)).toString('utf8');
}

function sqlOptions(text) {
  // 两种词法模式必须对设置之前的语句达成一致；否则无法安全推定作用时点。
  const normal = splitSqlStatements(text);
  const literal = splitSqlStatements(text, { noBackslashEscapes: true });
  const isMode = (s) => /^SET\b[\s\S]*\bsql_mode\b/i.test(s.text);
  const modes = literal.filter(isMode);
  if (modes.length > 1) throw new Error('SQL 模式变更多次，无法静态解析');
  if (!modes.length) return { noBackslashEscapes: false };
  const mode = modes[0];
  const i = literal.indexOf(mode);
  if (normal.length <= i || literal.slice(0, i + 1).some((s, n) => s.text !== normal[n].text)) throw new Error('SQL 模式设置之前存在词法歧义');
  if (literal.slice(0, i).some((s) => /^(?:CREATE\s+TABLE|(?:INSERT|REPLACE)\s+INTO)\b/i.test(s.text))) throw new Error('SQL 模式设置晚于待解析语句');
  const assignment = /^SET\s+(?:(?:SESSION|LOCAL)\s+|@@(?:SESSION\.)?)?sql_mode\s*=\s*/i.exec(mode.text);
  if (!assignment) throw new Error('不支持的 SQL 模式赋值语法');
  const expr = mode.text.slice(assignment[0].length).trim();
  const concat = /^CONCAT_WS\s*\(\s*','\s*,\s*@@SESSION\.sql_mode\s*,\s*'NO_BACKSLASH_ESCAPES'\s*\)$/i.test(expr);
  const literalMode = /^'([A-Z_, ]*)'$/i.exec(expr);
  if (!concat && !literalMode) throw new Error('不支持的 SQL 模式表达式');
  return { noBackslashEscapes: concat || literalMode[1].split(',').some((s) => s.trim().toUpperCase() === 'NO_BACKSLASH_ESCAPES') };
}

function analyzeBaselineSql(text) {
  const options = sqlOptions(text);
  const stmts = splitSqlStatements(text, options);
  const tables = [];
  const menuRows = [];
  let inDataSection = false;
  let dataStartLine = 0;
  let createIndexCount = 0;
  let createTableAfterData = 0;
  let dropCount = 0;
  for (const s of stmts) {
    const head = s.text.slice(0, 40).toUpperCase();
    const isData = /^REPLACE\s+INTO\s/.test(head) || /^INSERT\s+INTO\s/.test(head);
    if (!inDataSection && isData) { inDataSection = true; dataStartLine = s.line; }
    if (/^CREATE\s+TABLE\s/i.test(head)) {
      if (!inDataSection) {
        const t = parseCreateTable(s, options);
        if (t) tables.push({ ...t, sourceLine: s.line });
      } else {
        createTableAfterData += 1;
      }
      continue;
    }
    if (/^DROP\s+TABLE\s+IF\s+EXISTS\s/i.test(head) && !inDataSection) dropCount += 1;
    if (/^CREATE\s+(UNIQUE\s+)?INDEX\s/i.test(head)) createIndexCount += 1;
    if (/^REPLACE\s+INTO\s+`?system_menu`?\s*\(/i.test(s.text)) {
      const parsed = parseSeedStatement(s, 'system_menu', options);
      if (parsed) menuRows.push(...parsed.rows.map((r) => ({ columns: parsed.columns, row: r })));
    }
  }
  const tablesByName = new Map(tables.map((t) => [t.name, t]));
  const fieldCount = tables.reduce((acc, t) => acc + t.columns.length, 0);
  return {
    stmts,
    tables,
    tablesByName,
    fieldCount,
    dropCount,
    createIndexCount,
    createTableAfterData,
    dataStartLine,
    menuRows,
  };
}

// ---------------------------------------------------------------------------
// 新版源清单（仓库内的既有参照 CSV）
// ---------------------------------------------------------------------------

function readRepoCsv(rel) {
  return csvTable(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'));
}

// ---------------------------------------------------------------------------
// POM / XML 解析
// ---------------------------------------------------------------------------

function stripXmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '');
}

function parseAttrs(s) {
  const attrs = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(s))) attrs[m[1]] = m[2] ?? m[3] ?? '';
  return attrs;
}

function parseXml(text) {
  const doc = { tag: '#doc', attrs: {}, children: [], text: '' };
  const stack = [doc];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const lt = text.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) stack[stack.length - 1].text += text.slice(i, lt);
    if (text.startsWith('<?', lt)) {
      const e = text.indexOf('?>', lt);
      i = e < 0 ? n : e + 2;
      continue;
    }
    if (text.startsWith('<![CDATA[', lt)) {
      const e = text.indexOf(']]>', lt);
      stack[stack.length - 1].text += text.slice(lt + 9, e < 0 ? n : e);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (text.startsWith('<!', lt)) {
      const e = text.indexOf('>', lt);
      i = e < 0 ? n : e + 1;
      continue;
    }
    if (text.startsWith('</', lt)) {
      const e = text.indexOf('>', lt);
      if (stack.length > 1) stack.pop();
      i = e < 0 ? n : e + 1;
      continue;
    }
    let j = lt + 1;
    while (j < n && !/[\s/>]/.test(text[j])) j += 1;
    const tag = text.slice(lt + 1, j);
    let selfClose = false;
    let k = j;
    while (k < n) {
      const ch = text[k];
      if (ch === '>') break;
      if (ch === '"' || ch === '\'') {
        const e = text.indexOf(ch, k + 1);
        k = e < 0 ? n : e + 1;
        continue;
      }
      if (ch === '/' && text[k + 1] === '>') { selfClose = true; break; }
      k += 1;
    }
    const node = { tag, attrs: parseAttrs(text.slice(j, k)), children: [], text: '' };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
    i = selfClose ? k + 2 : k + 1;
  }
  return doc;
}

function xmlChild(node, tag) {
  return node.children.find((c) => c.tag === tag) || null;
}

function xmlChildren(node, tag) {
  return node.children.filter((c) => c.tag === tag);
}

function xmlText(node, tag) {
  const c = xmlChild(node, tag);
  return c ? c.text.trim() : '';
}

let pomDataCache = null;

async function getPomData(snap) {
  if (pomDataCache) return pomDataCache;
  const pomPaths = [...snap.files.keys()].filter((p) => p === 'pom.xml' || p.endsWith('/pom.xml')).sort();
  const infos = new Map();
  for (const p of pomPaths) {
    const text = await readBlobText(snap, p);
    const stripped = stripXmlComments(text);
    const doc = parseXml(stripped);
    const project = xmlChild(doc, 'project');
    const properties = {};
    const propsNode = xmlChild(project, 'properties');
    if (propsNode) for (const c of propsNode.children) properties[c.tag] = c.text.trim();
    const parentNode = xmlChild(project, 'parent');
    const modules = xmlChild(project, 'modules')
      ? xmlChildren(xmlChild(project, 'modules'), 'module').map((c) => c.text.trim())
      : [];
    infos.set(p, {
      path: p,
      dir: path.posix.dirname(p),
      groupId: xmlText(project, 'groupId'),
      artifactId: xmlText(project, 'artifactId'),
      version: xmlText(project, 'version'),
      parent: parentNode
        ? {
            groupId: xmlText(parentNode, 'groupId'),
            artifactId: xmlText(parentNode, 'artifactId'),
            version: xmlText(parentNode, 'version'),
          }
        : null,
      properties,
      modules,
      depMgmt: new Map(),
      stripped,
    });
  }
  // 父链
  const byArtifact = new Map();
  for (const info of infos.values()) byArtifact.set(info.artifactId, info);
  for (const info of infos.values()) {
    if (info.parent && byArtifact.has(info.parent.artifactId)) {
      info.parentInfo = byArtifact.get(info.parent.artifactId);
    }
  }
  // 反应堆集合
  const rootInfo = infos.get('pom.xml');
  const reactorSet = new Set();
  const reactorDepth = new Map();
  if (rootInfo) {
    const queue = rootInfo.modules.map((m) => `${m}/pom.xml`).filter((p) => infos.has(p));
    for (const p of queue) { reactorSet.add(p); reactorDepth.set(p, 1); }
    while (queue.length) {
      const cur = infos.get(queue.shift());
      const depth = reactorDepth.get(cur.path);
      for (const m of cur.modules) {
        const childPath = `${cur.dir === '.' ? '' : cur.dir + '/'}${m}/pom.xml`;
        if (infos.has(childPath) && !reactorSet.has(childPath)) {
          reactorSet.add(childPath);
          reactorDepth.set(childPath, depth + 1);
          queue.push(childPath);
        }
      }
    }
  }
  for (const info of infos.values()) {
    if (info.path === 'pom.xml') info.role = '根 POM';
    else if (reactorSet.has(info.path)) info.role = reactorDepth.get(info.path) === 1 ? '反应堆模块' : '嵌套子模块';
    else info.role = '未接入反应堆的模块';
  }
  // 各模块文件计数
  const pomDirs = [...infos.values()].map((info) => ({ dir: info.dir === '.' ? '' : info.dir, path: info.path }))
    .sort((a, b) => b.dir.length - a.dir.length);
  const counts = new Map();
  for (const info of infos.values()) counts.set(info.path, { javaMain: 0, test: 0, mapperXml: 0 });
  for (const [p] of snap.files) {
    let ownerPath = null;
    for (const pd of pomDirs) {
      if (pd.dir === '') { if (p === 'pom.xml') ownerPath = pd.path; continue; }
      if (p === pd.dir || p.startsWith(pd.dir + '/')) { ownerPath = pd.path; break; }
    }
    if (!ownerPath) continue;
    const c = counts.get(ownerPath);
    if (p.startsWith('/')) continue;
    const rel = p;
    if (/\/src\/main\/java\//.test('/' + rel) && rel.endsWith('.java')) c.javaMain += 1;
    if (/\/src\/test\//.test('/' + rel) && rel.endsWith('.java')) c.test += 1;
    if (/\/src\/main\/resources\//.test('/' + rel) && rel.endsWith('.xml') && rel.includes('/mapper/')) c.mapperXml += 1;
  }
  for (const [p, c] of counts) {
    if (p === 'pom.xml') { c.javaMain = 0; c.test = 0; c.mapperXml = 0; }
  }
  return (pomDataCache = { pomPaths, infos, reactorSet, counts });
}

// ---------------------------------------------------------------------------
// 依赖清单（dependencies）
// ---------------------------------------------------------------------------

let depDataCache = null;

async function getDepData(snap) {
  if (depDataCache) return depDataCache;
  const pom = await getPomData(snap);
  const rows = [];
  let anchorCount = 0;
  for (const p of pom.pomPaths) {
    const info = pom.infos.get(p);
    anchorCount += (info.stripped.match(/<dependency(\s|>)/g) || []).length;
    const props = mergeProps(info);
    const doc = parseXml(info.stripped);
    const project = xmlChild(doc, 'project');
    const mgmtNode = xmlChild(project, 'dependencyManagement');
    const mgmtDeps = mgmtNode ? collectDeps(mgmtNode) : [];
    const plainDeps = collectDeps(project);
    let seq = 0;
    for (const [context, dep] of [...mgmtDeps.map((d) => ['dependencyManagement', d]), ...plainDeps.map((d) => ['dependencies', d])]) {
      seq += 1;
      const g = xmlText(dep, 'groupId');
      const a = xmlText(dep, 'artifactId');
      const rawV = xmlText(dep, 'version');
      const scope = xmlText(dep, 'scope') || 'compile';
      const notes = [];
      if (context === 'dependencyManagement') notes.push('dependencyManagement 管理条目');
      let declared;
      if (rawV) {
        if (rawV.includes('${')) {
          const resolved = resolveVersion(rawV, props);
          const propNames = [...rawV.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]).join(',');
          if (resolved !== rawV) {
            declared = resolved;
            notes.push(`属性 ${propNames}=${resolved}`);
          } else {
            declared = rawV;
            notes.push(`属性 ${propNames} 未能在 POM 继承链解析`);
          }
        } else {
          declared = rawV;
        }
      } else {
        const managed = findManaged(pom, p, g, a);
        if (managed) {
          declared = 'managed';
          const resolvedManaged = resolveVersion(managed.version, mergeProps(managed.info));
          notes.push(`版本 ${managed.version}（解析为 ${resolvedManaged}）来自 ${managed.info.path} 的 dependencyManagement`);
        } else {
          declared = 'unresolved';
          notes.push('推定由 import 的 BOM 管理，无法从快照解析');
        }
      }
      rows.push({
        ecosystem: 'maven',
        name: `${g}:${a}`,
        declared_version: declared,
        scope,
        source_file: p,
        note: notes.join('；'),
        _seq: seq,
      });
    }
  }
  // npm
  const pkgEntry = snap.files.get('qdata-ui/package.json');
  const pkg = JSON.parse((await snap.reader.get(pkgEntry.sha)).toString('utf8'));
  const npmRows = [];
  for (const scopeName of ['dependencies', 'devDependencies']) {
    const obj = pkg[scopeName] || {};
    for (const name of Object.keys(obj).sort()) {
      npmRows.push({
        ecosystem: 'npm',
        name,
        declared_version: obj[name],
        scope: scopeName === 'dependencies' ? 'dependency' : 'devDependency',
        source_file: 'qdata-ui/package.json',
        note: '',
        _seq: 0,
      });
    }
  }
  const mavenRows = rows.slice().sort((x, y) => (x.source_file < y.source_file ? -1 : x.source_file > y.source_file ? 1 : x._seq - y._seq));
  const npmSorted = npmRows.slice().sort((x, y) => (x.name < y.name ? -1 : 1));
  return (depDataCache = { mavenRows, npmRows: npmSorted, anchorCount, pomEntryCount: pom.pomPaths.length });
}

function collectDeps(node) {
  const out = [];
  for (const c of node.children) {
    if (c.tag === 'dependencies') {
      for (const d of c.children) if (d.tag === 'dependency') out.push(d);
    }
  }
  return out;
}

function mergeProps(info) {
  const chain = [];
  let p = info;
  const seen = new Set();
  while (p && !seen.has(p.path)) { seen.add(p.path); chain.push(p); p = p.parentInfo; }
  const props = {};
  for (let i = chain.length - 1; i >= 0; i -= 1) Object.assign(props, chain[i].properties);
  return props;
}

function resolveVersion(v, props) {
  if (!v || !v.includes('${')) return v;
  let out = v;
  for (let i = 0; i < 5; i += 1) {
    const next = out.replace(/\$\{([^}]+)\}/g, (m, name) => (name in props ? props[name] : m));
    if (next === out) break;
    out = next;
  }
  return out;
}

function findManaged(pom, fromPath, g, a) {
  let info = pom.infos.get(fromPath);
  const seen = new Set();
  while (info && !seen.has(info.path)) {
    seen.add(info.path);
    const hit = info.depMgmt.get(`${g}:${a}`);
    if (hit) return { version: hit.version, info };
    info = info.parentInfo;
  }
  return null;
}

// 在父链上登记 dependencyManagement 条目（在 getPomData 之后、生成行之前填充）
function fillDepMgmt(pom) {
  for (const info of pom.infos.values()) {
    const doc = parseXml(info.stripped);
    const project = xmlChild(doc, 'project');
    const mgmtNode = xmlChild(project, 'dependencyManagement');
    if (!mgmtNode) continue;
    for (const depsNode of xmlChildren(mgmtNode, 'dependencies')) {
      for (const dep of xmlChildren(depsNode, 'dependency')) {
        const g = xmlText(dep, 'groupId');
        const a = xmlText(dep, 'artifactId');
        const v = xmlText(dep, 'version');
        if (g && a && !info.depMgmt.has(`${g}:${a}`)) info.depMgmt.set(`${g}:${a}`, { version: v });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 前端源码事实（ui-sources）
// ---------------------------------------------------------------------------

const UI_SOURCE_EXTS = new Set(['vue', 'js', 'ts', 'tsx']);
const SECTION_ROLE = {
  api: 'api',
  router: 'router',
  store: 'store',
  locales: 'locale',
  utils: 'util',
  layout: 'layout',
  plugins: 'plugin',
  directive: 'directive',
  composables: 'composable',
  components: 'shared-component',
};

let uiFactsCache = null;

async function getUiFacts(snap) {
  if (uiFactsCache) return uiFactsCache;
  const all = [...snap.files.keys()].filter((p) => p.startsWith('qdata-ui/src/'));
  const sourcePaths = all.filter((p) => {
    const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
    return UI_SOURCE_EXTS.has(ext);
  }).sort();
  const files = sourcePaths.map((p) => {
    const rel = p.slice('qdata-ui/src/'.length);
    const seg = rel.includes('/') ? rel.slice(0, rel.indexOf('/')) : '(root)';
    const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
    return { path: p, section: seg, ext };
  });
  // 菜单命中：来自 新版源菜单与源码匹配清单
  const matchRows = readRepoCsv(`${REF_DIR}/qdata-1.6.11-menu-view-match.csv`);
  const linked = new Map();
  const menuHitFiles = new Set();
  let menuHitRows = 0;
  for (const r of matchRows) {
    if (r.snapshot_match !== 'exact') continue;
    menuHitRows += 1;
    const file = r.expected_view_path;
    menuHitFiles.add(file);
    if (!linked.has(file)) linked.set(file, []);
    linked.get(file).push(r.menu_id);
  }
  // 路由引用：src/router 下文件中的字符串路径
  const routerFiles = files.filter((f) => f.section === 'router').map((f) => f.path);
  const codeRefs = [];
  const rawRefs = [];
  for (const rf of routerFiles) {
    const text = await readBlobText(snap, rf);
    for (const m of extractViewImports(text)) rawRefs.push({ ref: m, file: rf });
    const code = stripJsComments(text);
    for (const m of extractViewImports(code)) codeRefs.push({ ref: m, file: rf });
  }
  const resolveRef = (ref) => {
    let p = ref.replace(/^@\//, '').replace(/^\//, '');
    if (!p.startsWith('views/')) return null;
    if (p.endsWith('.vue')) {
      const f = `qdata-ui/src/${p}`;
      return snap.files.has(f) ? f : null;
    }
    const a = `qdata-ui/src/${p}.vue`;
    if (snap.files.has(a)) return a;
    const b = `qdata-ui/src/${p}/index.vue`;
    if (snap.files.has(b)) return b;
    return null;
  };
  const routeFiles = new Set();
  const unresolvedCodeRefs = [];
  for (const r of codeRefs) {
    const f = resolveRef(r.ref);
    if (f) routeFiles.add(f);
    else unresolvedCodeRefs.push(r);
  }
  const unresolvedRawRefs = [];
  for (const r of rawRefs) {
    if (!resolveRef(r.ref)) unresolvedRawRefs.push(r);
  }
  return (uiFactsCache = {
    files,
    sourcePaths,
    menuHitFiles,
    menuHitRowCount: menuHitRows,
    linked,
    routeFiles,
    unresolvedCodeRefs,
    unresolvedRawRefs,
  });
}

function extractViewImports(text) {
  const out = [];
  const re = /import\(\s*(['"])((?:@\/|\/)?views\/[^'"]+)\1\s*\)/g;
  let m;
  while ((m = re.exec(text))) out.push(m[2]);
  return out;
}

function stripJsComments(text) {
  const n = text.length;
  const out = [];
  let state = 'code'; // code | sq | dq | tpl | lc | bc
  let esc = false;
  let start = 0;
  for (let i = 0; i < n; i += 1) {
    const c = text[i];
    if (state === 'code') {
      if (c === '\'') state = 'sq';
      else if (c === '"') state = 'dq';
      else if (c === '`') state = 'tpl';
      else if (c === '/' && text[i + 1] === '/') { out.push(text.slice(start, i)); state = 'lc'; i += 1; continue; }
      else if (c === '/' && text[i + 1] === '*') { out.push(text.slice(start, i)); state = 'bc'; i += 1; continue; }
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
      if (c === '\n') { state = 'code'; start = i; }
      continue;
    }
    if (state === 'bc') {
      if (c === '*' && text[i + 1] === '/') { state = 'code'; i += 1; start = i + 1; }
      continue;
    }
  }
  out.push(text.slice(start));
  return out.join('');
}

function fileRoleFor(f) {
  if (SECTION_ROLE[f.section]) return SECTION_ROLE[f.section];
  if (f.section === 'views') {
    if (f.ext !== 'vue') return 'other';
    return null; // page 判定由调用方提供集合
  }
  return 'other';
}

// ---------------------------------------------------------------------------
// 许可证覆盖统计（license-stats）
// ---------------------------------------------------------------------------

let licenseDataCache = null;

const LICENSE_EXTS = ['java', 'vue', 'js', 'ts', 'tsx'];

async function getLicenseData(snap) {
  if (licenseDataCache) return licenseDataCache;
  const rootLic = snap.files.get('LICENSE');
  const uiLic = snap.files.get('qdata-ui/LICENSE');
  const rootSha = sha256Buf(await snap.reader.get(rootLic.sha));
  const uiSha = uiLic ? sha256Buf(await snap.reader.get(uiLic.sha)) : null;
  const statsAll = new Map(LICENSE_EXTS.map((e) => [e, { total: 0, hit: 0 }]));
  const statsUi = new Map(LICENSE_EXTS.map((e) => [e, { total: 0, hit: 0 }]));
  const targets = [];
  for (const [p, entry] of snap.files) {
    const dot = p.lastIndexOf('.');
    if (dot < 0) continue;
    const ext = p.slice(dot + 1);
    if (!LICENSE_EXTS.includes(ext)) continue;
    targets.push({ path: p, ext, sha: entry.sha });
  }
  targets.sort((a, b) => (a.path < b.path ? -1 : 1));
  for (const t of targets) {
    const buf = await snap.reader.get(t.sha);
    const text = buf.toString('utf8');
    let idx = -1;
    for (let k = 0; k < 5; k += 1) idx = text.indexOf('\n', idx + 1);
    const head = idx < 0 ? text : text.slice(0, idx);
    const hit = head.includes('Copyright') && head.includes('qData');
    statsAll.get(t.ext).total += 1;
    if (t.path.startsWith('qdata-ui/src/')) {
      statsUi.get(t.ext).total += 1;
      if (hit) statsUi.get(t.ext).hit += 1;
    }
    if (hit) statsAll.get(t.ext).hit += 1;
  }
  return (licenseDataCache = { rootSha, uiSha, same: rootSha === uiSha, statsAll, statsUi });
}

function sha256Buf(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function coverageTable(stats) {
  const lines = [];
  lines.push('| 扩展名 | 头注覆盖文件数 | 文件总数 | 占比 |');
  lines.push('| --- | --- | --- | --- |');
  for (const ext of LICENSE_EXTS) {
    const s = stats.get(ext);
    const pct = s.total ? (100 * s.hit / s.total).toFixed(1) + '%' : '0.0%';
    lines.push(`| ${ext} | ${s.hit} | ${s.total} | ${pct} |`);
  }
  return lines.join('\n');
}

async function genLicenseStatsBlock(snap) {
  const d = await getLicenseData(snap);
  const lines = [];
  lines.push(`根 LICENSE 的 sha256：${d.rootSha}`);
  lines.push('');
  lines.push(`qdata-ui 目录下 LICENSE 的 sha256：${d.uiSha}`);
  lines.push('');
  lines.push(`两份 LICENSE 的校验值相同：${d.same ? '是' : '否'}`);
  lines.push('');
  lines.push('快照全部源码文件的头注覆盖率（前 5 行之内同时出现 Copyright 与 qData）：');
  lines.push('');
  lines.push(coverageTable(d.statsAll));
  lines.push('');
  lines.push('其中 qdata-ui/src 子集的头注覆盖率：');
  lines.push('');
  lines.push(coverageTable(d.statsUi));
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 清单生成
// ---------------------------------------------------------------------------

const SQL_ROLE_LATEST = '基线初始化脚本（latest）';
const SQL_ROLE_HISTORY_INIT = '历史版本初始化脚本';
const SQL_ROLE_UPGRADE = '升级脚本';
const SQL_ROLE_DM = '达梦对照脚本';
const SQL_ROLE_DS = 'DolphinScheduler 升级脚本';
const SQL_ROLE_DOCKER = 'Docker 部署脚本';

function sqlRoleFor(p) {
  if (p === 'sql/mysql/initialization/latest初始化.sql') return SQL_ROLE_LATEST;
  if (p.startsWith('sql/mysql/initialization/')) return SQL_ROLE_HISTORY_INIT;
  if (p.startsWith('sql/mysql/upgrade/')) return SQL_ROLE_UPGRADE;
  if (p.startsWith('sql/dm/')) return SQL_ROLE_DM;
  if (p.startsWith('sql/dolphinscheduler/')) return SQL_ROLE_DS;
  if (p.startsWith('docker/')) return SQL_ROLE_DOCKER;
  return '';
}

async function genInventory(snap) {
  const sqlPaths = [...snap.files.keys()].filter((p) => p.endsWith('.sql')).sort();
  const pom = await getPomData(snap);
  const rows = [];
  const latestSha = snap.files.get('sql/mysql/initialization/latest初始化.sql').sha;
  const v169Sha = snap.files.get('sql/mysql/initialization/V1.6.9初始化.sql').sha;
  const sameInit = latestSha === v169Sha;
  for (const p of sqlPaths) {
    const entry = snap.files.get(p);
    const blob = await snap.reader.get(entry.sha);
    const sha = sha256Buf(blob);
    let note = '';
    if (p === 'sql/mysql/initialization/latest初始化.sql') {
      note = sameInit
        ? '与 V1.6.9初始化.sql 的 sha256 相同（同一 blob）。'
        : '与 V1.6.9初始化.sql 的 sha256 不同。';
    } else if (p === 'sql/mysql/initialization/V1.6.9初始化.sql') {
      note = sameInit
        ? '与 latest初始化.sql 的 sha256 相同（同一 blob）。'
        : '与 latest初始化.sql 的 sha256 不同。';
    }
    rows.push(['sql', p, sqlRoleFor(p), String(entry.size ?? blob.length), sha, note]);
  }
  for (const p of pom.pomPaths) {
    const info = pom.infos.get(p);
    const entry = snap.files.get(p);
    const blob = await snap.reader.get(entry.sha);
    const sha = sha256Buf(blob);
    const c = pom.counts.get(p);
    const top = p === 'pom.xml' ? '(根)' : p.split('/')[0];
    const note = `顶层目录 ${top}；Java 主代码 ${c.javaMain}；测试 ${c.test}；Mapper XML ${c.mapperXml}`;
    rows.push(['pom', p, info.role, String(entry.size ?? blob.length), sha, note]);
  }
  // qdata-ui/src 一级条目
  const firstLevel = new Map();
  const rootFiles = [];
  for (const p of snap.files.keys()) {
    if (!p.startsWith('qdata-ui/src/')) continue;
    const rel = p.slice('qdata-ui/src/'.length);
    const slash = rel.indexOf('/');
    if (slash < 0) { rootFiles.push(p); continue; }
    const dir = rel.slice(0, slash);
    if (!firstLevel.has(dir)) firstLevel.set(dir, { total: 0, source: 0 });
    const rec = firstLevel.get(dir);
    rec.total += 1;
    const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
    if (UI_SOURCE_EXTS.has(ext)) rec.source += 1;
  }
  for (const dir of [...firstLevel.keys()].sort()) {
    const rec = firstLevel.get(dir);
    rows.push(['ui-dir', `qdata-ui/src/${dir}`, '一级目录', '', '', `源码文件 ${rec.source}，全部文件 ${rec.total}`]);
  }
  for (const p of rootFiles.sort()) {
    const entry = snap.files.get(p);
    const blob = await snap.reader.get(entry.sha);
    const sha = sha256Buf(blob);
    rows.push(['ui-dir', p, '根级文件', String(entry.size ?? blob.length), sha, '源码文件 1']);
  }
  const header = ['kind', 'path', 'role', 'bytes', 'sha256', 'note'];
  return csvRow(header) + '\n' + rows.map((r) => csvRow(r)).join('\n') + '\n';
}

async function genTables(snap) {
  const pom = await getPomData(snap);
  const rulesPath = path.join(REPO_ROOT, MANIFESTS.tables.rules);
  if (!fs.existsSync(rulesPath)) throw new Error(`缺少手工规则文件 ${MANIFESTS.tables.rules}`);
  const rules = new Map();
  for (const r of readRepoCsv(MANIFESTS.tables.rules)) rules.set(r.table_name, r);
  const wi7 = readRepoCsv(`${REF_DIR}/qdata-1.6.11-schema-tables.csv`);
  const refCounts = await backendReferenceCounts(snap, wi7.map((t) => t.table_name));
  const rows = [];
  for (const t of wi7) {
    const rule = rules.get(t.table_name);
    const ref = refCounts.get(t.table_name) || 0;
    rows.push([
      t.table_name,
      t.table_prefix,
      t.table_comment,
      t.column_count,
      t.source_line,
      String(ref),
      rule ? rule.domain : '',
      rule ? rule.category : '',
      rule ? rule.disposition : '',
      rule ? rule.note : '',
    ]);
  }
  const header = ['table_name', 'table_prefix', 'table_comment', 'column_count', 'source_line', 'backend_reference_count', 'domain', 'category', 'disposition', 'note'];
  return csvRow(header) + '\n' + rows.map((r) => csvRow(r)).join('\n') + '\n';
}

/** 表名在全部顶层模块目录 src/main 的 .java/.xml 文件中作为完整标识符出现的文件数。 */
async function backendReferenceCounts(snap, tableNames) {
  const pom = await getPomData(snap);
  const topDirs = new Set();
  for (const p of pom.pomPaths) {
    if (p !== 'pom.xml') topDirs.add(p.split('/')[0]);
  }
  const wanted = new Set(tableNames);
  const counts = new Map(tableNames.map((t) => [t, new Set()]));
  const re = new RegExp(`(?<![A-Za-z0-9_])(${[...wanted].map(escapeRe).join('|')})(?![A-Za-z0-9_])`, 'g');
  const topDirList = [...topDirs];
  for (const [p, entry] of snap.files) {
    if (!p.endsWith('.java') && !p.endsWith('.xml')) continue;
    const slash = p.indexOf('/');
    if (slash <= 0 || !topDirList.includes(p.slice(0, slash))) continue;
    if (!p.includes('/src/main/')) continue;
    const text = (await snap.reader.get(entry.sha)).toString('utf8');
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      counts.get(m[1]).add(p);
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
  }
  const out = new Map();
  for (const [t, files] of counts) out.set(t, files.size);
  return out;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function genUiSources(snap) {
  const facts = await getUiFacts(snap);
  const rulesPath = path.join(REPO_ROOT, MANIFESTS['ui-sources'].rules);
  if (!fs.existsSync(rulesPath)) throw new Error(`缺少手工规则文件 ${MANIFESTS['ui-sources'].rules}`);
  const rules = new Map();
  for (const r of readRepoCsv(MANIFESTS['ui-sources'].rules)) rules.set(r.source_path, r);
  const pageSet = new Set([...facts.menuHitFiles, ...facts.routeFiles]);
  const rows = [];
  for (const f of facts.files) {
    const rule = rules.get(f.path);
    let role;
    if (SECTION_ROLE[f.section]) role = SECTION_ROLE[f.section];
    else if (f.section === 'views') role = f.ext === 'vue' ? (pageSet.has(f.path) ? 'page' : 'view-component') : 'other';
    else role = 'other';
    const linkedIds = (facts.linked.get(f.path) || []).join(';');
    rows.push([
      f.path,
      f.section,
      f.ext,
      role,
      rule ? rule.domain : '',
      linkedIds,
      rule ? rule.disposition : '',
      rule ? rule.note : '',
    ]);
  }
  const header = ['source_path', 'section', 'extension', 'file_role', 'domain', 'linked_menu_ids', 'disposition', 'note'];
  return csvRow(header) + '\n' + rows.map((r) => csvRow(r)).join('\n') + '\n';
}

async function genDependencies(snap) {
  const d = await getDepData(snap);
  const header = ['ecosystem', 'name', 'declared_version', 'scope', 'source_file', 'note'];
  const rows = [...d.mavenRows, ...d.npmRows].map((r) => [r.ecosystem, r.name, r.declared_version, r.scope, r.source_file, r.note]);
  return csvRow(header) + '\n' + rows.map((r) => csvRow(r)).join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 断言
// ---------------------------------------------------------------------------

const TABLE_DOMAINS = ['基础管理', '数据源与资产基础', '数据研发与集成', '数据建模与标准', '数据治理质量与元数据', '数据服务', '智能问数', '系统与公共能力'];
const UI_DOMAINS = [...TABLE_DOMAINS, '公共'];
const TABLE_CATEGORIES = ['业务模型', '框架与系统', '调度（Quartz）', '报表', '示例', '其他'];
const TABLE_DISPOSITIONS = ['保留为业务模型', '映射到 ContiNew', '历史只读', '待定'];
const UI_DISPOSITIONS = ['待迁移', '映射到 ContiNew', '不迁移', '待定'];

async function assertInventory(snap, problems, report) {
  const sqlPaths = [...snap.files.keys()].filter((p) => p.endsWith('.sql'));
  checkCount(problems, sqlPaths.length, 129, '快照 .sql 文件数');
  const roleCounts = {};
  for (const p of sqlPaths) {
    const r = sqlRoleFor(p);
    roleCounts[r] = (roleCounts[r] || 0) + 1;
  }
  const expectRoles = {
    [SQL_ROLE_LATEST]: 1,
    [SQL_ROLE_HISTORY_INIT]: 22,
    [SQL_ROLE_UPGRADE]: 37,
    [SQL_ROLE_DM]: 60,
    [SQL_ROLE_DS]: 1,
    [SQL_ROLE_DOCKER]: 8,
  };
  for (const [role, want] of Object.entries(expectRoles)) {
    if ((roleCounts[role] || 0) !== want) problems.push(`SQL 角色「${role}」数量 ${(roleCounts[role] || 0)} 不等于 ${want}`);
  }
  if (roleCounts[''] ) problems.push(`有 ${roleCounts['']} 个 .sql 文件无法归类角色`);

  // 基线脚本
  const sql = await getSqlData(snap);
  checkCount(problems, sql.dropCount, 185, '建表段 DROP TABLE IF EXISTS 数');
  checkCount(problems, sql.tables.length, 185, '建表段 CREATE TABLE 数');
  checkCount(problems, sql.fieldCount, 3031, '建表段字段总数');
  checkCount(problems, sql.createIndexCount, 30, '顶层 CREATE INDEX 数');
  if (sql.createTableAfterData !== 0) {
    problems.push(`建表段之外出现顶层 CREATE TABLE ${sql.createTableAfterData} 处（必须为 0）`);
  }
  const wi7Tables = readRepoCsv(`${REF_DIR}/qdata-1.6.11-schema-tables.csv`);
  const wi7Names = wi7Tables.map((r) => r.table_name).sort();
  const snapNames = sql.tables.map((t) => t.name).sort();
  if (wi7Names.join('|') !== snapNames.join('|')) {
    problems.push('建表段表名集合与 新版源建表清单不一致');
  }
  const wi7ByName = new Map(wi7Tables.map((r) => [r.table_name, r]));
  let colMismatch = 0;
  let commentMismatch = 0;
  let lineMismatch = 0;
  for (const t of sql.tables) {
    const w = wi7ByName.get(t.name);
    if (!w) continue;
    if (String(t.columns.length) !== w.column_count) colMismatch += 1;
    if (t.comment !== w.table_comment) commentMismatch += 1;
    if (String(t.sourceLine) !== w.source_line) lineMismatch += 1;
  }
  if (colMismatch) problems.push(`${colMismatch} 张表的字段数与 新版源建表清单不一致`);
  if (commentMismatch) problems.push(`${commentMismatch} 张表的注释与 新版源建表清单不一致`);
  if (lineMismatch) problems.push(`${lineMismatch} 张表的建表行号与 新版源建表清单不一致`);
  const wi7Fields = readRepoCsv(`${REF_DIR}/qdata-1.6.11-schema-fields.csv`);
  checkCount(problems, wi7Fields.length, 3031, '新版源字段清单行数');

  // 菜单种子
  const menuRows = sql.menuRows;
  checkCount(problems, menuRows.length, 439, 'system_menu 种子行数');
  const typeCounts = {};
  for (const mr of menuRows) {
    const typeIdx = mr.columns.indexOf('menu_type');
    const v = typeIdx >= 0 ? mr.row[typeIdx] : null;
    typeCounts[v] = (typeCounts[v] || 0) + 1;
  }
  if ((typeCounts.M || 0) !== 20) problems.push(`system_menu 目录（M）数量 ${typeCounts.M || 0} 不等于 20`);
  if ((typeCounts.C || 0) !== 77) problems.push(`system_menu 菜单（C）数量 ${typeCounts.C || 0} 不等于 77`);
  if ((typeCounts.F || 0) !== 342) problems.push(`system_menu 按钮权限（F）数量 ${typeCounts.F || 0} 不等于 342`);
  const wi7Menu = readRepoCsv(`${REF_DIR}/qdata-1.6.11-menu-seed.csv`);
  checkCount(problems, wi7Menu.length, 439, '新版源菜单种子清单行数');

  // 菜单与源码匹配
  const wi7Match = readRepoCsv(`${REF_DIR}/qdata-1.6.11-menu-view-match.csv`);
  checkCount(problems, wi7Match.length, 77, '新版源菜单与源码匹配清单行数');
  const wi7Exact = wi7Match.filter((r) => r.snapshot_match === 'exact').length;
  checkCount(problems, wi7Exact, 71, '新版源菜单与源码匹配命中行数');
  const filesSet = new Set([...snap.files.keys()]);
  let recountHits = 0;
  let recountMiss = 0;
  const compIdxList = [];
  for (const mr of menuRows) {
    if (mr.columns.indexOf('menu_type') < 0) continue;
    if (mr.row[mr.columns.indexOf('menu_type')] !== 'C') continue;
    const comp = mr.row[mr.columns.indexOf('component')];
    if (!comp || comp === 'null') { recountMiss += 1; continue; }
    const p = comp.endsWith('.vue') ? `qdata-ui/src/views/${comp}` : `qdata-ui/src/views/${comp}.vue`;
    if (filesSet.has(p)) recountHits += 1;
    else recountMiss += 1;
  }
  checkCount(problems, recountHits, 71, '重算菜单与源码命中数');
  checkCount(problems, recountMiss, 6, '重算菜单与源码未命中数');
  checkCount(problems, wi7Match.filter((r) => r.snapshot_match !== 'exact').length, 6, '新版源菜单与源码未命中行数');

  // 前端源码文件
  const facts = await getUiFacts(snap);
  checkCount(problems, facts.sourcePaths.length, 730, 'qdata-ui/src 源码文件数');
  const wi7Ui = readRepoCsv(`${REF_DIR}/qdata-1.6.11-ui-source-files.csv`);
  checkCount(problems, wi7Ui.length, 730, '新版源前端源码文件清单行数');
  const wi7UiSet = new Set(wi7Ui.map((r) => r.source_path));
  const diff1 = facts.sourcePaths.filter((p) => !wi7UiSet.has(p));
  const diff2 = [...wi7UiSet].filter((p) => !facts.sourcePaths.includes(p));
  if (diff1.length || diff2.length) {
    problems.push(`前端源码文件集合与 新版源清单不一致（快照多 ${diff1.length}，源清单多 ${diff2.length}）`);
  }

  // POM
  const pom = await getPomData(snap);
  checkCount(problems, pom.pomPaths.length, 53, '快照 POM 文件数');
  const rootInfo = pom.infos.get('pom.xml');
  const rootVersionRaw = rootInfo ? rootInfo.version : '';
  const rootVersion = rootInfo ? resolveVersion(rootVersionRaw, mergeProps(rootInfo)) : '';
  if (rootVersion !== '1.6.11') {
    problems.push(`根 POM 版本（${rootVersionRaw} 解析为 ${rootVersion}）不等于 1.6.11`);
  }
  const aiPom = pom.infos.get('qdata-service-ai/pom.xml');
  if (!aiPom || aiPom.role !== '未接入反应堆的模块') {
    problems.push('qdata-service-ai/pom.xml 应归类为「未接入反应堆的模块」');
  }
  const byRole = {};
  for (const info of pom.infos.values()) byRole[info.role] = (byRole[info.role] || 0) + 1;
  report.push(`POM 角色分布：${JSON.stringify(byRole)}`);
  report.push(`SQL 角色分布：${JSON.stringify(roleCounts)}`);
  report.push(`ui 一级条目：${firstLevelSummary(snap)}`);
}

function firstLevelSummary(snap) {
  const dirs = new Set();
  let rootCount = 0;
  for (const p of snap.files.keys()) {
    if (!p.startsWith('qdata-ui/src/')) continue;
    const rel = p.slice('qdata-ui/src/'.length);
    const slash = rel.indexOf('/');
    if (slash < 0) { rootCount += 1; continue; }
    dirs.add(rel.slice(0, slash));
  }
  return `${dirs.size} 个一级目录 + ${rootCount} 个根级文件`;
}

function checkCount(problems, actual, want, label) {
  if (actual !== want) problems.push(`${label}为 ${actual}，不等于 ${want}`);
}

function checkRuleCoverage(problems, expected, actual, label) {
  const wanted = new Set(expected), seen = new Set();
  for (const name of actual) {
    if (seen.has(name)) problems.push(`${label}中 ${name} 重复出现`);
    seen.add(name);
    if (!wanted.has(name)) problems.push(`${label}多出 ${name}`);
  }
  for (const name of wanted) if (!seen.has(name)) problems.push(`${label}缺少 ${name}`);
}

// ---------------------------------------------------------------------------
// 备注里的「路径:行号」引用（M10-WI52）
// ---------------------------------------------------------------------------

// 备注引用的提取：路径允许字母数字、点、斜杠、下划线、连字符与中文（如 latest初始化.sql），
// 以扩展名后的半角冒号加行号结尾；引号、空白与常见中英文标点结束路径。文件名本身含空格的
// 路径（快照里存在如 ruleBase copy.vue 的文件）用「」包裹引用，该分支允许空格。
const NOTE_REF_RE = /(?:「([^\n:：|，。；「」]+\.[A-Za-z0-9]+)|([^\s`'":：|，。；（）()【】<>]+\.[A-Za-z0-9]+)):(\d{1,7})/g;

function extractNoteRefs(note) {
  const out = [];
  const s = String(note ?? '');
  NOTE_REF_RE.lastIndex = 0;
  let m;
  while ((m = NOTE_REF_RE.exec(s))) {
    out.push({ path: m[1] ?? m[2], line: Number(m[3]) });
  }
  return out;
}

// 备注里引用「路径:行号」的统一格式：路径含空白时用「」包裹。
function noteRefToken(p, line) {
  return /[^\S\n]/.test(p) ? `「${p}:${line}」` : `${p}:${line}`;
}

function noteRefLineProblem(ref, name, entry) {
  if (!entry) return `引用 ${ref.path}:${ref.line} 的文件不在快照里`;
  if (!Number.isInteger(ref.line) || ref.line < 1 || ref.line > entry.lineCount) {
    return `引用 ${ref.path}:${ref.line} 行号越界（共 ${entry.lineCount} 行）`;
  }
  const text = entry.line(ref.line);
  if (!String(text).toLowerCase().includes(name.toLowerCase())) {
    return `引用 ${ref.path}:${ref.line} 的行不含「${name}」`;
  }
  return null;
}

/** 表备注断言：至少一个引用；每个引用的文件在快照里、行号不越界、被引用行含表名（不区分大小写）。 */
function checkTableNoteRefs(note, tableName, lookup) {
  const refs = extractNoteRefs(note);
  if (!refs.length) return ['备注缺少「路径:行号」引用'];
  const problems = [];
  for (const ref of refs) {
    const p = noteRefLineProblem(ref, tableName, lookup(ref.path));
    if (p) problems.push(p);
  }
  return problems;
}

// UI 备注引用通道里排除的被审阅工件本身（引用它们是循环论证）。
const UI_NOTE_EXCLUDED_MANIFESTS = new Set([
  `${REF_DIR}/qdata-1.6.11-ui-source-classification.csv`,
  `${REF_DIR}/qdata-1.6.11-ui-source-rules.csv`,
  `${REF_DIR}/qdata-1.6.11-table-classification.csv`,
  `${REF_DIR}/qdata-1.6.11-table-rules.csv`,
]);

// 判断一行内容是否引用了该源码文件：行内含完整路径，或行内的引号说明符（@/ 别名、相对路径、
// qdata-ui 根相对路径）解析到该文件（等价于 evidence.mjs 与构建脚本的引用解析口径）。
function lineReferencesSourcePath(lineText, citingPath, sourcePath) {
  const text = String(lineText ?? '');
  if (text.includes(sourcePath)) return true;
  const slash = citingPath.lastIndexOf('/');
  const dir = slash > 0 ? citingPath.slice(0, slash) : '';
  const re = /(['"`])((?:@\/|\.{1,2}\/|\/)[^'"`]+)\1/g;
  let m;
  while ((m = re.exec(text))) {
    const spec = m[2];
    let base;
    if (spec.startsWith('@/')) base = `qdata-ui/src/${spec.slice(2)}`;
    else if (spec.startsWith('/')) base = `qdata-ui${spec}`;
    else base = path.posix.normalize(path.posix.join(dir, spec));
    const cands = [base];
    if (!/\.[A-Za-z0-9]+$/.test(base)) {
      for (const ext of UI_SOURCE_EXTS) cands.push(`${base}.${ext}`);
      for (const ext of UI_SOURCE_EXTS) cands.push(`${base}/index.${ext}`);
    }
    if (cands.includes(sourcePath)) return true;
  }
  return false;
}

/** UI 备注断言：至少一个引用；每个引用的文件在快照里、或是 REF_DIR 下生成的清单（不含被审阅的
 *  两份分类与两份规则文件），行号不越界，且被引用位置要么在本文件内、要么该行内容引用了本文件。 */
function checkUiNoteRefs(note, sourcePath, lookup) {
  const refs = extractNoteRefs(note);
  if (!refs.length) return ['备注缺少「路径:行号」引用'];
  const problems = [];
  for (const ref of refs) {
    const entry = lookup(ref.path);
    if (!entry) {
      problems.push(`引用 ${ref.path}:${ref.line} 既不在快照里也不是 ${REF_DIR} 下的清单`);
      continue;
    }
    if (entry.excluded) {
      problems.push(`引用 ${ref.path}:${ref.line} 是被审阅的分类/规则工件本身（循环论证）`);
      continue;
    }
    if (!Number.isInteger(ref.line) || ref.line < 1 || ref.line > entry.lineCount) {
      problems.push(`引用 ${ref.path}:${ref.line} 行号越界（共 ${entry.lineCount} 行）`);
      continue;
    }
    if (ref.path === sourcePath) continue;
    if (!lineReferencesSourcePath(entry.line(ref.line), ref.path, sourcePath)) {
      problems.push(`引用 ${ref.path}:${ref.line} 的行与本文件无关`);
    }
  }
  return problems;
}

async function assertTables(snap, problems, report) {
  const sql = await getSqlData(snap);
  if (sql.createTableAfterData !== 0) {
    problems.push(`建表段之外出现顶层 CREATE TABLE ${sql.createTableAfterData} 处（必须为 0）`);
  }
  const wi7Tables = readRepoCsv(`${REF_DIR}/qdata-1.6.11-schema-tables.csv`);
  const rules = readRepoCsv(MANIFESTS.tables.rules);
  const ruleNames = rules.map((r) => r.table_name);
  const wi7Names = wi7Tables.map((r) => r.table_name);
  checkRuleCoverage(problems, wi7Names, ruleNames, '表规则');
  for (const r of rules) {
    if (!TABLE_DOMAINS.includes(r.domain)) problems.push(`表 ${r.table_name} 的 domain 取值「${r.domain}」不在集合内`);
    if (!TABLE_CATEGORIES.includes(r.category)) problems.push(`表 ${r.table_name} 的 category 取值「${r.category}」不在集合内`);
    if (!TABLE_DISPOSITIONS.includes(r.disposition)) problems.push(`表 ${r.table_name} 的 disposition 取值「${r.disposition}」不在集合内`);
    if (r.category === '调度（Quartz）' && !['历史只读', '待定'].includes(r.disposition)) {
      problems.push(`表 ${r.table_name} 的 category 为「调度（Quartz）」但 disposition 不是「历史只读」或「待定」`);
    }
    if (r.disposition === '待定' && !r.note.trim()) problems.push(`表 ${r.table_name} 的 disposition 为「待定」但 note 为空`);
    if (r.disposition === '不迁移') problems.push(`表 ${r.table_name} 出现取值「不迁移」（分类基线不使用该取值）`);
  }
  const refCounts = await backendReferenceCounts(snap, wi7Names);
  const rulesByName = new Map(rules.map((r) => [r.table_name, r]));
  let zeroRef = 0;
  for (const n of wi7Names) {
    const c = refCounts.get(n) || 0;
    if (c === 0) {
      zeroRef += 1;
      const r = rulesByName.get(n);
      if (r && !r.note.trim()) problems.push(`表 ${n} 的 backend_reference_count 为 0 但 note 为空`);
    }
  }
  // 备注引用断言：先收集被引用路径并读取快照行，再逐行核对
  const perRule = rules.map((r) => ({ r, refs: extractNoteRefs(r.note) }));
  const citedPaths = new Set(perRule.flatMap((x) => x.refs.map((ref) => ref.path)));
  const snapLines = new Map();
  for (const p of citedPaths) {
    const entry = snap.files.get(p);
    if (!entry) continue;
    const lines = (await snap.reader.get(entry.sha)).toString('utf8').split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    snapLines.set(p, lines);
  }
  const lookupOf = (p) => {
    const lines = snapLines.get(p);
    return lines ? { lineCount: lines.length, line: (n) => lines[n - 1] } : null;
  };
  let citedCount = 0;
  for (const { r, refs } of perRule) {
    citedCount += refs.length;
    for (const p of checkTableNoteRefs(r.note, r.table_name, lookupOf)) {
      problems.push(`表 ${r.table_name}：${p}`);
    }
  }
  report.push(`规则文件覆盖 ${rules.length} 张表；零后端引用的表 ${zeroRef} 张`);
  report.push(`表备注引用 ${citedCount} 处、涉及快照文件 ${snapLines.size} 个，逐处核对行号与表名`);
}

async function assertUiSources(snap, problems, report) {
  const facts = await getUiFacts(snap);
  const rules = readRepoCsv(MANIFESTS['ui-sources'].rules);
  const rulePaths = rules.map((r) => r.source_path);
  const snapPaths = facts.sourcePaths;
  checkRuleCoverage(problems, snapPaths, rulePaths, 'UI 规则');
  for (const r of rules) {
    if (!UI_DOMAINS.includes(r.domain)) problems.push(`文件 ${r.source_path} 的 domain 取值「${r.domain}」不在集合内`);
    if (!UI_DISPOSITIONS.includes(r.disposition)) problems.push(`文件 ${r.source_path} 的 disposition 取值「${r.disposition}」不在集合内`);
  }
  // 四个数
  const menuHit = facts.menuHitFiles.size;
  const route = facts.routeFiles.size;
  const overlap = [...facts.menuHitFiles].filter((p) => facts.routeFiles.has(p)).length;
  const union = new Set([...facts.menuHitFiles, ...facts.routeFiles]).size;
  checkCount(problems, facts.menuHitRowCount, 71, '菜单与源码匹配命中行数');
  checkCount(problems, menuHit, 69, '菜单命中文件数');
  checkCount(problems, route, 41, '路由引用解析到的文件数');
  checkCount(problems, overlap, 2, '菜单命中与路由引用重合数');
  checkCount(problems, union, 108, '可达页面文件并集数');
  // page 集合等于并集：由生成逻辑保证；这里断言并集的四个数（见上）。
  // 不迁移与待定的 note 约束
  for (const r of rules) {
    const f = facts.files.find((x) => x.path === r.source_path);
    if (!f) continue;
    const role = SECTION_ROLE[f.section] ? SECTION_ROLE[f.section] : (f.section === 'views' && f.ext === 'vue' ? 'views-vue' : 'other');
    if (r.disposition === '不迁移') {
      if (role !== 'other') problems.push(`文件 ${r.source_path} 的 disposition 为「不迁移」但 file_role 不是 other`);
      if (!r.note.trim()) problems.push(`文件 ${r.source_path} 的 disposition 为「不迁移」但 note 为空`);
    }
    if (r.disposition === '待定' && !r.note.trim()) problems.push(`文件 ${r.source_path} 的 disposition 为「待定」但 note 为空`);
  }
  // 备注引用断言：先解析每个被引用路径的来源（快照 blob / REF_DIR 清单文件），再逐行核对
  const perRule = rules.map((r) => ({ r, refs: extractNoteRefs(r.note) }));
  const citedPaths = new Set(perRule.flatMap((x) => x.refs.map((ref) => ref.path)));
  const snapLines = new Map();
  const manifestLines = new Map();
  for (const p of citedPaths) {
    const entry = snap.files.get(p);
    if (entry) {
      const lines = (await snap.reader.get(entry.sha)).toString('utf8').split('\n');
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      snapLines.set(p, lines);
      continue;
    }
    if (p.startsWith(`${REF_DIR}/`) && fs.existsSync(path.join(REPO_ROOT, p))) {
      const lines = fs.readFileSync(path.join(REPO_ROOT, p), 'utf8').split('\n');
      if (lines.length && lines[lines.length - 1] === '') lines.pop();
      manifestLines.set(p, lines);
    }
  }
  const lookupOf = (p) => {
    if (snapLines.has(p)) {
      const lines = snapLines.get(p);
      return { excluded: false, lineCount: lines.length, line: (n) => lines[n - 1] };
    }
    if (manifestLines.has(p)) {
      const lines = manifestLines.get(p);
      return { excluded: UI_NOTE_EXCLUDED_MANIFESTS.has(p), lineCount: lines.length, line: (n) => lines[n - 1] };
    }
    return null;
  };
  let citedCount = 0;
  let manifestCited = 0;
  for (const { r, refs } of perRule) {
    citedCount += refs.length;
    manifestCited += refs.filter((ref) => manifestLines.has(ref.path)).length;
    for (const p of checkUiNoteRefs(r.note, r.source_path, lookupOf)) {
      problems.push(`文件 ${r.source_path}：${p}`);
    }
  }
  report.push(`菜单命中文件 ${menuHit}；路由引用文件 ${route}；重合 ${overlap}；并集 ${union}`);
  report.push(`UI 备注引用 ${citedCount} 处（其中清单通道 ${manifestCited} 处、快照通道 ${citedCount - manifestCited} 处），逐处核对存在性、行号与相关性`);
  report.push(`非注释路由引用未解析 ${facts.unresolvedCodeRefs.length} 处；全部文本路由引用未解析 ${facts.unresolvedRawRefs.length} 处`);
  if (facts.unresolvedRawRefs.length !== 1) {
    problems.push(`解析不到文件的路由引用应为 1 处，实际 ${facts.unresolvedRawRefs.length} 处`);
  }
  for (const r of facts.unresolvedRawRefs) {
    report.push(`未解析路由引用：${r.ref}（${r.file}）`);
  }
}

async function assertDependencies(snap, problems, report) {
  const d = await getDepData(snap);
  checkCount(problems, d.mavenRows.length, d.anchorCount, `Maven 行数（${d.mavenRows.length}）与注释外 <dependency> 标签数（${d.anchorCount}）`);
  checkCount(problems, d.anchorCount, 351, '注释外的 <dependency> 标签总数');
  checkCount(problems, d.mavenRows.length, 351, 'Maven 依赖行数');
  const pkgText = await readBlobText(snap, 'qdata-ui/package.json');
  const pkg = JSON.parse(pkgText);
  const npmTotal = Object.keys(pkg.dependencies || {}).length + Object.keys(pkg.devDependencies || {}).length;
  checkCount(problems, d.npmRows.length, npmTotal, 'npm 依赖行数');
  const pom = await getPomData(snap);
  // 53 个 POM 都出现在快照清单的 pom 行里
  const invPath = path.join(REPO_ROOT, MANIFESTS.inventory.file);
  if (!fs.existsSync(invPath)) {
    problems.push(`快照清单 ${MANIFESTS.inventory.file} 尚未写入仓库，无法交叉核对`);
  } else {
    const inv = readRepoCsv(MANIFESTS.inventory.file);
    const invPoms = inv.filter((r) => r.kind === 'pom').map((r) => r.path);
    const missing = pom.pomPaths.filter((p) => !invPoms.includes(p));
    if (missing.length) problems.push(`快照清单的 pom 行缺少 ${missing.length} 个 POM`);
    if (invPoms.length !== pom.pomPaths.length) problems.push(`快照清单 pom 行数 ${invPoms.length} 不等于 ${pom.pomPaths.length}`);
  }
  report.push(`Maven 依赖行 ${d.mavenRows.length}；npm 依赖行 ${d.npmRows.length}`);
  const mgmtRows = d.mavenRows.filter((r) => r.note.includes('dependencyManagement')).length;
  const unresolvedRows = d.mavenRows.filter((r) => r.declared_version === 'unresolved').length;
  const managedRows = d.mavenRows.filter((r) => r.declared_version === 'managed').length;
  report.push(`其中 dependencyManagement 条目 ${mgmtRows}；managed ${managedRows}；unresolved ${unresolvedRows}`);
}

async function assertLicenseStats(snap, problems, report) {
  const d = await getLicenseData(snap);
  if (!d.same) problems.push('仓库 LICENSE 副本断言之外：快照根 LICENSE 与 qdata-ui/LICENSE 的校验值不同');
  const repoPath = path.join(REPO_ROOT, `${REF_DIR}/qdata-1.6.11-LICENSE.txt`);
  if (!fs.existsSync(repoPath)) {
    problems.push(`缺少 LICENSE 副本 ${REF_DIR}/qdata-1.6.11-LICENSE.txt`);
  } else {
    const repoSha = sha256Buf(fs.readFileSync(repoPath));
    const snapSha = sha256Buf(await snap.reader.get(snap.files.get('LICENSE').sha));
    if (repoSha !== snapSha) problems.push(`LICENSE 副本校验值 ${repoSha} 不等于快照根 LICENSE ${snapSha}`);
  }
  for (const [label, stats] of [['全部', d.statsAll], ['qdata-ui/src', d.statsUi]]) {
    for (const [ext, s] of stats) {
      if (s.hit > s.total) problems.push(`头注覆盖率表（${label}/${ext}）分子 ${s.hit} 超过分母 ${s.total}`);
    }
  }
  const mdPath = path.join(REPO_ROOT, MANIFESTS['license-stats'].file);
  if (!fs.existsSync(mdPath)) {
    problems.push(`缺少许可证来源文档 ${MANIFESTS['license-stats'].file}`);
  } else {
    const md = fs.readFileSync(mdPath, 'utf8');
    const c1 = md.split(LICENSE_START).length - 1;
    const c2 = md.split(LICENSE_END).length - 1;
    if (c1 !== 1 || c2 !== 1) problems.push(`标记注释出现次数不为 1（start=${c1}, end=${c2}）`);
  }
  report.push(`根 LICENSE sha256=${d.rootSha}`);
  report.push(`qdata-ui LICENSE sha256=${d.uiSha}；相同=${d.same}`);
  for (const ext of LICENSE_EXTS) {
    const s = d.statsAll.get(ext);
    report.push(`头注覆盖 ${ext}: ${s.hit}/${s.total}`);
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: 'generate', only: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') args.mode = 'check';
    else if (a === '--write') args.mode = 'write';
    else if (a === '--only') {
      const v = argv[i + 1];
      if (!v) fail2('--only 需要清单名参数');
      args.only = v.split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (a.startsWith('--only=')) {
      args.only = a.slice(7).split(',').map((s) => s.trim()).filter(Boolean);
    } else {
      fail2(`未知参数 ${a}`);
    }
  }
  for (const name of args.only || []) {
    if (!MANIFEST_ORDER.includes(name)) fail2(`未知清单名 ${name}（可用：${MANIFEST_ORDER.join('、')}）`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const snap = loadSnapshot();
  const selected = args.only && args.only.length ? MANIFEST_ORDER.filter((n) => args.only.includes(n)) : MANIFEST_ORDER;
  const problems = [];
  const report = [];

  fillDepMgmt(await getPomData(snap));

  const gens = {
    inventory: genInventory,
    tables: genTables,
    'ui-sources': genUiSources,
    dependencies: genDependencies,
    'license-stats': genLicenseStatsBlock,
  };
  const asserts = {
    inventory: assertInventory,
    tables: assertTables,
    'ui-sources': assertUiSources,
    dependencies: assertDependencies,
    'license-stats': assertLicenseStats,
  };

  for (const name of selected) {
    const gen = gens[name];
    const content = await gen(snap);
    if (args.mode === 'check') {
      await asserts[name](snap, problems, report);
      const repoPath = path.join(REPO_ROOT, MANIFESTS[name].file);
      if (!fs.existsSync(repoPath)) {
        problems.push(`清单 ${MANIFESTS[name].file} 不在仓库中`);
        continue;
      }
      if (name === 'license-stats') {
        const md = fs.readFileSync(repoPath, 'utf8');
        const block = extractBlock(md);
        const genBlock = content;
        if (block === null) {
          problems.push(`无法在 ${MANIFESTS[name].file} 中定位标记注释之间的内容`);
        } else if (Buffer.from(block, 'utf8').equals(Buffer.from(genBlock, 'utf8'))) {
          report.push(`license-stats：标记之间的内容与生成结果逐字节一致（${Buffer.byteLength(genBlock)} 字节）`);
        } else {
          problems.push(`license-stats：标记之间的内容与生成结果不一致（仓库 ${Buffer.byteLength(block)} 字节，生成 ${Buffer.byteLength(genBlock)} 字节）`);
        }
      } else {
        const repoBytes = fs.readFileSync(repoPath);
        const genBytes = Buffer.from(content, 'utf8');
        if (repoBytes.equals(genBytes)) {
          report.push(`${name}：与仓库内容逐字节一致（${genBytes.length} 字节）`);
        } else {
          const line = firstDiffLine(repoBytes, genBytes);
          problems.push(`${name}：与仓库 ${MANIFESTS[name].file} 不一致（仓库 ${repoBytes.length} 字节，生成 ${genBytes.length} 字节，首个差异在第 ${line} 行）`);
        }
      }
    } else if (args.mode === 'write') {
      if (name === 'license-stats') {
        const repoPath = path.join(REPO_ROOT, MANIFESTS[name].file);
        if (!fs.existsSync(repoPath)) fail2(`许可证来源文档 ${MANIFESTS[name].file} 不存在，先写好手写部分与标记注释再 --write`);
        const md = fs.readFileSync(repoPath, 'utf8');
        if (md.split(LICENSE_START).length - 1 !== 1 || md.split(LICENSE_END).length - 1 !== 1) {
          fail2('标记注释必须各恰好出现一次');
        }
        const replaced = replaceBlock(md, content);
        fs.writeFileSync(repoPath, replaced);
        report.push(`license-stats：已替换标记之间的内容（${Buffer.byteLength(content)} 字节）`);
      } else {
        const repoPath = path.join(REPO_ROOT, MANIFESTS[name].file);
        fs.writeFileSync(repoPath, content);
        report.push(`${name}：已写入 ${MANIFESTS[name].file}（${Buffer.byteLength(content)} 字节）`);
      }
    } else {
      const outDir = path.join(REPO_ROOT, '_tmp', 'qdata-reference');
      fs.mkdirSync(outDir, { recursive: true });
      const ext = name === 'license-stats' ? 'license-stats.md' : `${name}.csv`;
      fs.writeFileSync(path.join(outDir, ext), content);
      report.push(`${name}：已生成到 _tmp/qdata-reference/${ext}`);
    }
  }

  for (const line of report) console.log(line);
  if (args.mode === 'check' && problems.length) {
    console.error(`exit=1：${problems.length} 项不一致或断言不成立`);
    for (const p of problems) console.error('  - ' + p);
    snap.reader.close();
    process.exit(1);
  }
  snap.reader.close();
  process.exit(0);
}

function extractBlock(md) {
  const a = md.indexOf(LICENSE_START);
  const b = md.indexOf(LICENSE_END);
  if (a < 0 || b < 0 || b < a) return null;
  const from = md.indexOf('\n', a);
  const to = md.lastIndexOf('\n', b);
  if (from < 0 || to < 0 || to < from) return '';
  return md.slice(from + 1, to + 1);
}

function replaceBlock(md, content) {
  const a = md.indexOf(LICENSE_START);
  const b = md.indexOf(LICENSE_END);
  const from = md.indexOf('\n', a);
  const to = md.lastIndexOf('\n', b);
  return md.slice(0, from + 1) + content + md.slice(to + 1);
}

function firstDiffLine(a, b) {
  const n = Math.min(a.length, b.length);
  let line = 1;
  for (let i = 0; i < n; i += 1) {
    if (a[i] !== b[i]) return line;
    if (a[i] === 0x0a) line += 1;
  }
  return line;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}

// 供 _tmp 下的辅助脚本复用（不构成对外接口承诺）
export {
  FIXED_COMMIT, MANIFESTS, MANIFEST_ORDER,
  loadSnapshot, BlobReader,
  csvRow, parseCsv, csvTable,
  splitSqlStatements, scanParenBody, extractToken, parseCreateTable, parseSeedStatement, sqlOptions, analyzeBaselineSql,
  getSqlData, getUiFacts, getDepData, getPomData, getLicenseData, backendReferenceCounts,
  readBlobText, stripXmlComments, parseXml, stripJsComments, extractViewImports,
  genLicenseStatsBlock, checkRuleCoverage, SECTION_ROLE, UI_SOURCE_EXTS, REF_DIR, REPO_ROOT,
  extractNoteRefs, noteRefToken, checkTableNoteRefs, checkUiNoteRefs,
};
