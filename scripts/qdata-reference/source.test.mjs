import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareSources, generateSource, menuPath } from './source.mjs';
import { analyzeBaselineSql, parseCsv } from './build.mjs';

const sql = String.raw`SET SESSION sql_mode = CONCAT_WS(',', @@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES');
CREATE TABLE example
(
  id BIGINT NOT NULL,
  label VARCHAR(50) DEFAULT 'a,b;still',
  PRIMARY KEY (id, label)
) COMMENT='table';
REPLACE INTO system_menu (menu_id,parent_id,menu_name,order_num,path,component,query,is_frame,is_cache,route_name,menu_type,visible,status,perms,icon) VALUES
(1,0,'Root',1,'root',NULL,NULL,0,0,NULL,'M',0,0,'',''),
(2,1,'Menu\\nName',1,'menu','x/list',NULL,0,0,NULL,'C',0,0,'view','');`;
const paths = ['qdata-ui/src/views/x/list.vue', 'qdata-ui/src/api/x.js', 'qdata-ui/src/App.vue', 'qdata-ui/src/views/x/list.css'];

test('五份清单由 SQL 和路径完整重建，保留原样反斜杠、行号、主键与精确路径', () => {
  const generated = generateSource(sql, paths);
  assert.deepEqual(Object.keys(generated).sort(), ['menu-seed','menu-view-match','schema-fields','schema-tables','ui-source-files'].sort());
  const tables = parseCsv(generated['schema-tables']);
  assert.deepEqual(tables[1], ['example','example','table','2','id;label','2']);
  const columns = parseCsv(generated['schema-fields']);
  assert.deepEqual(columns.slice(1), [
    ['example','1','id','BIGINT NOT NULL','yes','4'],
    ['example','2','label',"VARCHAR(50) DEFAULT 'a,b;still'",'yes','5'],
  ]);
  const menu = parseCsv(generated['menu-seed']);
  assert.equal(menu[2][2], String.raw`Menu\\nName`);
  assert.deepEqual(menu[2].slice(-3), ['1','Root','ok']);
  assert.deepEqual(parseCsv(generated['menu-view-match'])[1], ['2', String.raw`Menu\\nName`, '1','x/list','qdata-ui/src/views/x/list.vue','exact','0','0','view']);
  assert.deepEqual(parseCsv(generated['ui-source-files']).slice(1).map((r) => r[3]), ['qdata-ui/src/App.vue','qdata-ui/src/api/x.js','qdata-ui/src/views/x/list.vue']);
  assert.deepEqual(generateSource(sql, paths), generated);
});

test('菜单匹配为精确路径，不把近似路径或空组件当成命中', () => {
  assert.equal(menuPath('x/list'), 'qdata-ui/src/views/x/list.vue');
  assert.equal(menuPath('x/list.vue'), 'qdata-ui/src/views/x/list.vue');
  assert.equal(menuPath('null'), '');
  assert.equal(parseCsv(generateSource(sql, paths.filter((p) => !p.endsWith('list.vue')))['menu-view-match'])[1][5], 'unmatched');
});

test('重复对象、缺少源项及不明 SQL 模式均失败', () => {
  assert.throws(() => generateSource(sql + '\nCREATE TABLE example (id BIGINT);', paths), /表 空或重复/);
  assert.throws(() => generateSource(sql, [...paths, paths[0]]), /Git 路径 空或重复/);
  assert.throws(() => generateSource(sql.replace(/REPLACE INTO system_menu[\s\S]*/, ''), paths), /缺少建表语句或 system_menu/);
  assert.throws(() => generateSource(sql.replace('NO_BACKSLASH_ESCAPES','STRICT_TRANS_TABLES'), paths), /无法确认|不支持的 SQL 模式/);
});

test('列注释和默认值里的 PRIMARY KEY 不是约束，实际列约束仍识别', () => {
  const sample = sql.replace("id BIGINT NOT NULL,\n  label VARCHAR(50) DEFAULT 'a,b;still',\n  PRIMARY KEY (id, label)", "id INT COMMENT 'not PRIMARY KEY',\n  label VARCHAR(50) DEFAULT 'PRIMARY KEY',\n  actual INT PRIMARY KEY /* PRIMARY KEY */");
  const rows = parseCsv(generateSource(sample, paths)['schema-fields']).slice(1);
  assert.deepEqual(rows.map((r) => [r[2], r[4]]), [['id','no'], ['label','no'], ['actual','yes']]);
});

test('逐份检测五种清单的篡改与缺失', () => {
  const expected = generateSource(sql, paths);
  assert.deepEqual(compareSources(expected, expected), []);
  for (const name of Object.keys(expected)) {
    assert.deepEqual(compareSources(expected, { ...expected, [name]: expected[name] + 'altered' }), [name]);
    const removed = { ...expected }; delete removed[name];
    assert.deepEqual(compareSources(expected, removed), [name]);
  }
});

test('source 和 build 按脚本模式一致解析尾随反斜杠及反引号保留字列', () => {
  const sample = "SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES';\n" +
    'CREATE TABLE example (`key` INT, `INDEX` INT, `PRIMARY` INT, PRIMARY KEY (`key`));\n' +
    'REPLACE INTO system_menu (menu_id,parent_id,menu_name,order_num,path,component,query,is_frame,is_cache,route_name,menu_type,visible,status,perms,icon)\n' +
    String.raw`VALUES (1,0,'tail\',1,'menu','x/list',NULL,0,0,NULL,'C',0,0,'view','');`;
  const generated = generateSource(sample, paths);
  const baseline = analyzeBaselineSql(sample);
  assert.deepEqual(baseline.tables[0].columns.map((c) => c.name), ['key', 'INDEX', 'PRIMARY']);
  assert.deepEqual(parseCsv(generated['schema-fields']).slice(1).map((r) => r[2]), ['key', 'INDEX', 'PRIMARY']);
  assert.equal(baseline.menuRows[0].row[2], 'tail\\');
  assert.equal(parseCsv(generated['menu-seed'])[1][2], 'tail\\');
});

test('正式命令拒绝不符合固定新提交的快照', () => {
  const result = spawnSync(process.execPath, ['scripts/qdata-reference/source.mjs', '--check'], { env: { ...process.env, QDATA_SNAPSHOT_DIR: process.cwd() }, encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /快照提交必须为/);
});

test('正式 CLI 拒绝状态检查报告脏快照', { skip: !process.env.QDATA_SNAPSHOT_DIR && '需要固定新版快照' }, () => {
  const git = spawnSync('which', ['git'], { encoding: 'utf8' });
  assert.equal(git.status, 0);
  const realGit = git.stdout.trim().replaceAll("'", "'\\''");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-dirty-git-'));
  try {
    fs.writeFileSync(path.join(tmp, 'git'), `#!/bin/sh\nif [ "$4" = status ]; then printf ' M synthetic\\n'; exit 0; fi\nexec '${realGit}' "$@"\n`, { mode: 0o755 });
    const result = spawnSync(process.execPath, ['scripts/qdata-reference/source.mjs', '--check'], {
      env: { ...process.env, PATH: `${tmp}${path.delimiter}${process.env.PATH}` }, encoding: 'utf8',
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /快照工作区不干净/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('正式 CLI 逐份拒绝清单缺失和篡改', { skip: !process.env.QDATA_SNAPSHOT_DIR && '需要固定新版快照' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-source-check-'));
  try {
    const scriptDir = path.join(tmp, 'scripts/qdata-reference');
    const refs = path.join(tmp, 'docs/references/qdata-1.6.11');
    fs.mkdirSync(scriptDir, { recursive: true }); fs.mkdirSync(refs, { recursive: true });
    for (const name of ['source.mjs', 'build.mjs']) fs.copyFileSync(path.join('scripts/qdata-reference', name), path.join(scriptDir, name));
    const names = ['menu-seed', 'menu-view-match', 'schema-tables', 'schema-fields', 'ui-source-files'];
    for (const name of names) {
      const file = `qdata-1.6.11-${name}.csv`;
      fs.copyFileSync(path.join('docs/references/qdata-1.6.11', file), path.join(refs, file));
    }
    const check = () => spawnSync(process.execPath, [path.join(scriptDir, 'source.mjs'), '--check'], { env: process.env, encoding: 'utf8' });
    assert.equal(check().status, 0);
    for (const name of names) {
      const file = path.join(refs, `qdata-1.6.11-${name}.csv`);
      const original = fs.readFileSync(file);
      fs.appendFileSync(file, 'tamper'); assert.equal(check().status, 1, `篡改 ${name}`);
      fs.unlinkSync(file); assert.equal(check().status, 1, `缺失 ${name}`);
      fs.writeFileSync(file, original);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
