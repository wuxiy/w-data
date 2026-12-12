#!/usr/bin/env node
/** 重建固定 qData 快照的五份源清单；不读取仓库中的源清单作为输入。 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { csvRow, splitSqlStatements, scanParenBody, extractToken, parseCreateTable, parseSeedStatement, sqlOptions } from './build.mjs';

const COMMIT = '389fd38ba9356273d38a95f09754611a4df77419';
const SQL_PATH = 'sql/mysql/initialization/latest初始化.sql';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUTPUT = path.join(ROOT, 'docs/references/qdata-1.6.11');
const names = ['menu-seed', 'menu-view-match', 'schema-tables', 'schema-fields', 'ui-source-files'];
const fields = ['menu_id','parent_id','menu_name','order_num','path','component','query','is_frame','is_cache','route_name','menu_type','visible','status','perms','icon'];
const constraints = new Set(['PRIMARY','UNIQUE','KEY','CONSTRAINT','INDEX','FULLTEXT','SPATIAL','FOREIGN','CHECK','EXCLUDE']);

function csv(header, rows) { return [header, ...rows].map(csvRow).join('\n') + '\n'; }
function ensureUnique(items, label) {
  const seen = new Set();
  for (const key of items) { if (!key || seen.has(key)) throw new Error(`${label} 空或重复：${key}`); seen.add(key); }
}

export function compareSources(generated, saved) {
  return names.filter((name) => typeof saved[name] !== 'string' || generated[name] !== saved[name]);
}

export function menuPath(component) {
  if (!component || component === 'null') return '';
  return `qdata-ui/src/views/${component}${component.endsWith('.vue') ? '' : '.vue'}`;
}

// 排除字面量、标识符和注释，避免把其中的 PRIMARY KEY 当作列约束。
function sqlCode(text, { noBackslashEscapes }) {
  const pattern = noBackslashEscapes
    ? /'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\/\*[\s\S]*?\*\/|--(?=\s)[^\n]*|#[^\n]*/g
    : /'(?:''|\\[\s\S]|[^'\\])*'|"(?:""|\\[\s\S]|[^"\\])*"|`(?:``|[^`])*`|\/\*[\s\S]*?\*\/|--(?=\s)[^\n]*|#[^\n]*/g;
  return text.replace(pattern, ' ');
}

/** 所有行来自传入的 Git blob 与 Git tree，输出只保留白名单菜单字段。 */
export function generateSource(sql, paths) {
  const opts = sqlOptions(sql);
  if (!opts.noBackslashEscapes) {
    throw new Error('无法确认唯一的 NO_BACKSLASH_ESCAPES SQL 模式；须先核实脚本');
  }
  const statements = splitSqlStatements(sql, opts);
  const create = statements.filter((s) => /^CREATE\s+TABLE\b/i.test(s.text));
  const menuStatements = statements.filter((s) => /^(?:REPLACE|INSERT)\s+INTO\s+`?system_menu`?(?:\s|\(|$)/i.test(s.text));
  if (!create.length || !menuStatements.length) throw new Error('缺少建表语句或 system_menu 种子');
  const tables = [], allFields = [];
  for (const stmt of create) {
    const t = parseCreateTable(stmt, opts);
    if (!t) throw new Error(`无法解析建表语句：${stmt.line}`);
    const open = stmt.text.indexOf('(');
    const openLine = stmt.line + (stmt.text.slice(0, open).match(/\n/g) || []).length;
    const body = scanParenBody(stmt.text, open, openLine, opts);
    if (body.closeIdx < 0) throw new Error(`建表括号未闭合：${stmt.line}`);
    const raw = body.itemStarts.map((p, i) => ({ line: p.line, text: stmt.text.slice(p.idx, i < body.commas.length ? body.commas[i] : body.closeIdx).trim() }));
    const primary = [];
    for (const entry of raw) {
      const m = /^(?:CONSTRAINT\s+`?\w+`?\s+)?PRIMARY\s+KEY\s*\(([^)]*)\)/i.exec(entry.text);
      if (m) primary.push(...m[1].split(',').map((x) => x.trim().replace(/^`|`$/g, '')));
    }
    const columns = raw.filter((x) => { const n = extractToken(x.text).name; if (!n) throw new Error(`无法解析建表项：${x.line}`); return x.text.startsWith('`') || !constraints.has(n.toUpperCase()); });
    for (const col of columns) {
      const tok = extractToken(col.text);
      if (/\bPRIMARY\s+KEY\b/i.test(sqlCode(tok.rest, opts))) primary.push(tok.name);
      allFields.push([t.name, String(allFields.filter((r) => r[0] === t.name).length + 1), tok.name, tok.rest.trim(), primary.includes(tok.name) ? 'yes' : 'no', String(col.line)]);
    }
    ensureUnique(columns.map((x) => extractToken(x.text).name), `表 ${t.name} 字段`);
    ensureUnique(primary, `表 ${t.name} 主键`);
    const colNames = new Set(columns.map((x) => extractToken(x.text).name));
    for (const pk of primary) if (!colNames.has(pk)) throw new Error(`表 ${t.name} 的主键不存在：${pk}`);
    // 表级主键出现在字段之后，字段标记在全部主键识别后再回填。
    for (const row of allFields.filter((r) => r[0] === t.name)) row[4] = primary.includes(row[2]) ? 'yes' : 'no';
    tables.push([t.name.includes('_') ? t.name.split('_')[0] : t.name, t.name, t.comment, String(columns.length), primary.join(';'), String(stmt.line)]);
  }
  ensureUnique(tables.map((r) => r[1]), '表');
  const menu = [];
  for (const stmt of menuStatements) {
    const parsed = parseSeedStatement(stmt, 'system_menu', opts);
    if (!parsed || !parsed.rows.length) throw new Error(`无法解析菜单种子：${stmt.line}`);
    ensureUnique(parsed.columns, `菜单种子列 ${stmt.line}`);
    for (const field of fields) if (!parsed.columns.includes(field)) throw new Error(`菜单种子缺少 ${field}`);
    for (const values of parsed.rows) {
      if (values.length !== parsed.columns.length) throw new Error(`菜单种子列数不符：${stmt.line}`);
      const obj = Object.fromEntries(fields.map((f) => { const v = values[parsed.columns.indexOf(f)]; return [f, v === null ? 'null' : String(v)]; }));
      menu.push(obj);
    }
  }
  ensureUnique(menu.map((m) => m.menu_id), '菜单');
  const byId = new Map(menu.map((m) => [m.menu_id, m]));
  const menuRows = menu.map((m) => {
    let current = m; const seen = new Set([m.menu_id]); let ancestry = 'ok';
    while (current.parent_id && current.parent_id !== '0' && current.parent_id !== 'null') {
      const parent = byId.get(current.parent_id);
      if (!parent) { ancestry = `missing-parent:${current.parent_id}`; break; }
      if (seen.has(parent.menu_id)) throw new Error(`菜单存在循环：${m.menu_id}`);
      seen.add(parent.menu_id); current = parent;
    }
    return [...fields.map((f) => m[f]), current.menu_id, current.menu_name, ancestry];
  });
  const pathSet = new Set(paths);
  ensureUnique(paths, 'Git 路径');
  const match = menu.filter((m) => m.menu_type === 'C').map((m) => {
    const p = menuPath(m.component);
    return [m.menu_id,m.menu_name,m.parent_id,m.component,p,p && pathSet.has(p) ? 'exact' : 'unmatched',m.visible,m.status,m.perms];
  });
  const ui = paths.filter((p) => /^qdata-ui\/src\/.+\.(?:vue|js|ts|tsx)$/i.test(p)).sort().map((p) => {
    const parts = p.slice('qdata-ui/src/'.length).split('/');
    return [parts.length > 1 ? parts[0] : '(root)', parts.length > 2 ? parts[1] : '(root)', p.slice(p.lastIndexOf('.') + 1).toLowerCase(), p];
  });
  if (!ui.length) throw new Error('缺少 UI 源文件');
  return {
    'menu-seed': csv([...fields, 'root_id','root_name','ancestry'], menuRows),
    'menu-view-match': csv(['menu_id','menu_name','parent_id','component','expected_view_path','snapshot_match','visible','status','perms'], match),
    'schema-tables': csv(['table_prefix','table_name','table_comment','column_count','create_primary_key_columns','source_line'], tables),
    'schema-fields': csv(['table_name','ordinal','column_name','mysql_column_definition','in_create_primary_key','source_line'], allFields),
    'ui-source-files': csv(['section','domain_or_subdirectory','extension','source_path'], ui),
  };
}

function git(dir, args) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args[0]} 失败：${r.stderr}`);
  return r.stdout;
}
function main() {
  const mode = process.argv[2];
  if (!['--check','--write'].includes(mode) || process.argv.length !== 3) throw new Error('用法：source.mjs --check | --write');
  const dir = process.env.QDATA_SNAPSHOT_DIR;
  if (!dir) throw new Error('缺少 QDATA_SNAPSHOT_DIR');
  if (git(dir, ['rev-parse','HEAD']).trim() !== COMMIT) throw new Error(`快照提交必须为 ${COMMIT}`);
  if (git(dir, ['rev-parse','v1.6.11^{commit}']).trim() !== COMMIT) throw new Error('v1.6.11 标签与固定提交不符');
  if (git(dir, ['status','--porcelain']).trim()) throw new Error('快照工作区不干净');
  const sql = git(dir, ['show', `HEAD:${SQL_PATH}`]);
  const paths = git(dir, ['ls-tree','-r','-z','--name-only','HEAD']).split('\0').filter(Boolean);
  const generated = generateSource(sql, paths);
  if (mode === '--write') fs.mkdirSync(OUTPUT, { recursive: true });
  const saved = {};
  for (const name of names) {
    const filename = path.join(OUTPUT, `qdata-1.6.11-${name}.csv`);
    if (mode === '--write') fs.writeFileSync(filename, generated[name]);
    else if (fs.existsSync(filename)) saved[name] = fs.readFileSync(filename, 'utf8');
  }
  if (mode === '--check') {
    const bad = compareSources(generated, saved);
    for (const name of names) console[bad.includes(name) ? 'error' : 'log'](`${bad.includes(name) ? '缺失或不一致' : '一致'}：qdata-1.6.11-${name}.csv`);
    if (bad.length) process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 2; }
}
