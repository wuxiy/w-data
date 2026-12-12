import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCreateTable, parseSeedStatement, splitSqlStatements, sqlOptions } from './build.mjs';

test('建表解析区分字段、复合主键和带分隔符的字符串，并保留源行号', () => {
  const sql = `-- preceding comment
CREATE TABLE \`example\` (
  \`id\` BIGINT NOT NULL,
  \`label\` VARCHAR(40) DEFAULT 'a,b;z',
  PRIMARY KEY (\`id\`, \`label\`)
) COMMENT='example table';`;
  const statements = splitSqlStatements(sql);
  assert.equal(statements.length, 1);
  const parsed = parseCreateTable(statements[0]);
  assert.equal(statements[0].line, 2);
  assert.equal(parsed.name, 'example');
  assert.equal(parsed.comment, 'example table');
  assert.deepEqual(parsed.columns, [{ name: 'id', line: 3 }, { name: 'label', line: 4 }]);
  assert.deepEqual(parsed.constraints, [{ name: 'PRIMARY', line: 5 }]);
});

test('种子解析保留多行多元组、引号转义和空值，忽略其他表', () => {
  const sql = `INSERT INTO \`system_menu\` (\`menu_id\`, \`menu_name\`, \`component\`)
VALUES (1, 'a,b', 'a/b'),
       (2, 'can\\'t;stop', NULL),
       (3, 'it''s here', 'other');
INSERT INTO unrelated (id) VALUES (9);`;
  const statements = splitSqlStatements(sql);
  assert.equal(statements.length, 2);
  assert.deepEqual(parseSeedStatement(statements[0], 'system_menu'), {
    columns: ['menu_id', 'menu_name', 'component'],
    rows: [['1', 'a,b', 'a/b'], ['2', "can't;stop", null], ['3', "it's here", 'other']],
  });
  assert.equal(parseSeedStatement(statements[1], 'system_menu'), null);
});

test('MySQL 字符串中的换行和反斜杠转义按值解码', () => {
  const [statement] = splitSqlStatements(String.raw`INSERT INTO system_menu (menu_id, menu_name) VALUES (1, 'first\nsecond\\tail'), (2, 'two\'\'quotes');`);
  assert.deepEqual(parseSeedStatement(statement, 'system_menu').rows, [['1', 'first\nsecond\\tail'], ['2', "two''quotes"]]);
});

test('NO_BACKSLASH_ESCAPES 模式下尾随反斜杠不转义右引号', () => {
  const options = { noBackslashEscapes: true };
  const sql = String.raw`INSERT INTO system_menu (menu_id, menu_name) VALUES (1, 'tail\'); SELECT 2;`;
  const statements = splitSqlStatements(sql, options);
  assert.equal(statements.length, 2);
  assert.deepEqual(parseSeedStatement(statements[0], 'system_menu', options).rows, [['1', 'tail\\']]);
});

test('SQL 模式只采纳真实、受支持且在待解析语句前的 SET', () => {
  assert.equal(sqlOptions("-- SET sql_mode='NO_BACKSLASH_ESCAPES';\nSELECT 1;").noBackslashEscapes, false);
  assert.throws(() => sqlOptions("SET sql_mode=REPLACE(@@sql_mode,'NO_BACKSLASH_ESCAPES','');"), /不支持/);
  assert.throws(() => sqlOptions("SET sql_mode='NO_BACKSLASH_ESCAPES'; SET @@SESSION.sql_mode := '';"), /多次/);
  assert.throws(() => sqlOptions("CREATE TABLE x (id INT); SET sql_mode='NO_BACKSLASH_ESCAPES';"), /晚于/);
  assert.throws(() => sqlOptions("SET sql_mode='NO_BACKSLASH_ESCAPES'; SET sql_mode='';"), /多次/);
  assert.equal(sqlOptions("SET sql_mode='NO_BACKSLASH_ESCAPES'; CREATE TABLE x (id INT);").noBackslashEscapes, true);
});

test('元组后更新表达式不当作值，未知转义按 MySQL 丢弃斜杠', () => {
  const [stmt] = splitSqlStatements(String.raw`INSERT INTO system_menu (id, name) VALUES (1, 'a\q'),(2,'b') ON DUPLICATE KEY UPDATE name=VALUES(name);`);
  assert.deepEqual(parseSeedStatement(stmt, 'system_menu').rows, [['1','aq'], ['2','b']]);
});
