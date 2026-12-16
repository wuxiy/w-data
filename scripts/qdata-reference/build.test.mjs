import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRuleCoverage, checkTableNoteRefs, checkUiNoteRefs } from './build.mjs';

test('表与 UI 规则同时拒绝缺项、重复与孤儿，不以数量相等代替集合相等', () => {
  for (const label of ['表规则', 'UI 规则']) {
    let problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'b'], label);
    assert.deepEqual(problems, []);
    problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'a'], label);
    assert.match(problems.join('\n'), /重复/);
    assert.match(problems.join('\n'), /缺少/);
    problems = [];
    checkRuleCoverage(problems, ['a', 'b'], ['a', 'c'], label);
    assert.match(problems.join('\n'), /多出/);
    assert.match(problems.join('\n'), /缺少/);
  }
});

test('表备注引用断言：缺引用、文件不存在、行号越界、被引用行与表无关都报错，相关引用通过', () => {
  const lookup = (p) => {
    if (p === 'pom.xml') {
      return { lineCount: 4, line: (n) => ['<?xml version="1.0"?>', '<project>', '  <modelVersion>4.0.0</modelVersion>', '</project>'][n - 1] };
    }
    if (p === 'mod/TblDO.java') {
      return { lineCount: 2, line: (n) => ['@TableName("biz_tbl")', 'public class TblDO {}'][n - 1] };
    }
    return null;
  };
  // 相关引用（含大写表名的行、小写候选表名）通过
  assert.deepEqual(checkTableNoteRefs('依据：1.6.11 mod/TblDO.java:1 的 @TableName 映射。', 'biz_tbl', lookup), []);
  assert.deepEqual(checkTableNoteRefs('依据：mod/TblDO.java:1 的注解值为大写。', 'BIZ_TBL', lookup), []);
  // 缺引用
  assert.match(checkTableNoteRefs('没有可追溯位置的备注', 'biz_tbl', lookup).join('|'), /缺少「路径:行号」引用/);
  // 文件不存在
  assert.match(checkTableNoteRefs('依据：nope/Missing.java:1 的引用。', 'biz_tbl', lookup).join('|'), /Missing\.java:1 的文件不在快照里/);
  // 行号越界
  assert.match(checkTableNoteRefs('依据：mod/TblDO.java:99 的引用。', 'biz_tbl', lookup).join('|'), /TblDO\.java:99 行号越界/);
  // 被引用行与这张表无关（如 pom.xml:1）
  assert.match(checkTableNoteRefs('依据：pom.xml:1 的引用。', 'biz_tbl', lookup).join('|'), /pom\.xml:1 的行不含「biz_tbl」/);
  // 多个引用里有一个不相关即报，并指到具体引用
  const multi = checkTableNoteRefs('依据：mod/TblDO.java:1 与 pom.xml:1。', 'biz_tbl', lookup);
  assert.equal(multi.length, 1);
  assert.match(multi[0], /pom\.xml:1/);
});

test('UI 备注引用断言：清单通道、自引用、说明符解析通过；缺引用、非快照非清单、被排除工件、越界、无关行报错', () => {
  const manifestPath = 'docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv';
  const excludedPath = 'docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv';
  const sp = 'qdata-ui/src/views/att/project/index.vue';
  const lookup = (p) => {
    if (p === manifestPath) {
      return {
        excluded: false,
        lineCount: 2,
        line: (n) => ['menu_id,menu_name,parent_id,component,expected_view_path,snapshot_match', '200,测试页,1,att/project/index,qdata-ui/src/views/att/project/index.vue,exact'][n - 1],
      };
    }
    if (p === excludedPath) {
      return { excluded: true, lineCount: 2, line: (n) => ['source_path,domain', `${sp},基础管理`][n - 1] };
    }
    if (p === sp) {
      return { excluded: false, lineCount: 3, line: (n) => ['<template>', '  <div>project</div>', '</template>'][n - 1] };
    }
    if (p === 'qdata-ui/src/router/x.js') {
      return { excluded: false, lineCount: 2, line: (n) => ['{', '  component: () => import(\'@/views/att/project/index\'),'][n - 1] };
    }
    if (p === 'qdata-ui/src/views/att/project/parent.vue') {
      return { excluded: false, lineCount: 2, line: (n) => ['import Project from \'./index.vue\';', 'export default { components: { Project } };'][n - 1] };
    }
    if (p === 'qdata-ui/index.html') {
      return { excluded: false, lineCount: 2, line: (n) => ['<body>', '  <script type="module" src="/src/main.js"></script>'][n - 1] };
    }
    return null;
  };
  // 清单通道：清单行含完整路径
  assert.deepEqual(checkUiNoteRefs(`依据：菜单 200 映射本文件（${manifestPath}:2）。`, sp, lookup), []);
  // 自引用：位置在本文件内即可，不限内容
  assert.deepEqual(checkUiNoteRefs(`依据：1.6.11 ${sp}:2 的页面模板。`, sp, lookup), []);
  // 引用它的代码：@/ 别名说明符、相对说明符、根相对说明符都解析
  assert.deepEqual(checkUiNoteRefs('依据：1.6.11 qdata-ui/src/router/x.js:2 路由引用本文件。', sp, lookup), []);
  assert.deepEqual(checkUiNoteRefs('依据：1.6.11 qdata-ui/src/views/att/project/parent.vue:1 相对导入本文件。', sp, lookup), []);
  assert.deepEqual(checkUiNoteRefs('依据：1.6.11 qdata-ui/index.html:2 的 module 入口引用。', 'qdata-ui/src/main.js', lookup), []);
  // 缺引用
  assert.match(checkUiNoteRefs('没有任何可追溯位置的备注', sp, lookup).join('|'), /缺少「路径:行号」引用/);
  // 既不在快照也不是 REF_DIR 清单（仓库其他路径、REF_DIR 下不存在的文件）
  assert.match(checkUiNoteRefs('依据：docs/design/foo.md:1 的引用。', sp, lookup).join('|'), /docs\/design\/foo\.md:1 既不在快照里/);
  assert.match(checkUiNoteRefs('依据：docs/references/qdata-1.6.11/qdata-1.6.11-nope.csv:1 的引用。', sp, lookup).join('|'), /qdata-1\.6\.11-nope\.csv:1 既不在快照里/);
  // 引用被审阅的工件本身：即使该行含本文件路径也拒绝（循环论证）
  const excl = checkUiNoteRefs(`依据：清单 ${excludedPath}:2 里记录本文件的行。`, sp, lookup);
  assert.equal(excl.length, 1);
  assert.match(excl[0], /被审阅的分类\/规则工件本身/);
  // 行号越界
  assert.match(checkUiNoteRefs(`依据：清单 ${manifestPath}:9 的行。`, sp, lookup).join('|'), /menu-view-match\.csv:9 行号越界/);
  // 被引用行与本文件无关（不相关路由文件的第 1 行）
  assert.match(checkUiNoteRefs('依据：1.6.11 qdata-ui/src/router/x.js:1 的行。', sp, lookup).join('|'), /x\.js:1 的行与本文件无关/);
});
