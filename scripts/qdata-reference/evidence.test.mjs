import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const EVIDENCE = path.resolve('scripts/qdata-reference/evidence.mjs');
const REF_REL = path.join('docs', 'references', 'qdata-1.6.11');

function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} 失败：${r.stderr}`);
  return r.stdout;
}

function makeSnapshot(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-evidence-snap-'));
  for (const [p, content] of Object.entries(files)) {
    const abs = path.join(root, p);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  git(root, ['init']);
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.email=executor@example.test', '-c', 'user.name=executor', 'commit', '-m', 'snap']);
  return { root, head: git(root, ['rev-parse', 'HEAD']).trim() };
}

function makeRepoRoot(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-evidence-repo-'));
  for (const [p, content] of Object.entries(files)) {
    const abs = path.join(root, p);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return root;
}

function cleanup(...roots) {
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
}

function runEvidence(mode, snapRoot, repoRoot, head) {
  return spawnSync(process.execPath, [EVIDENCE, mode], {
    encoding: 'utf8',
    env: {
      ...process.env,
      QDATA_SNAPSHOT_DIR: snapRoot,
      EVIDENCE_REPO_ROOT: repoRoot,
      EVIDENCE_EXPECTED_COMMIT: head,
    },
  });
}

function records(stdout, prefix) {
  return stdout.split('\n').filter((l) => l === prefix || l.startsWith(prefix + '|') || l.startsWith(prefix + ' '));
}

const SCHEMA_TABLES = [
  'table_name,table_prefix,table_comment,column_count,source_line',
  'alpha_tbl,alpha,Alpha 表,3,11',
  'beta_tbl,beta,Beta 表,4,22',
  'gamma_tbl,gamma,Gamma 表,5,33',
  'delta_tbl,delta,Delta 表,6,44',
].join('\n') + '\n';

const TABLE_RULES = [
  'table_name,domain,category,disposition,note',
  'alpha_tbl,基础管理,业务模型,待定,x',
  'beta_tbl,系统与公共能力,业务模型,待定,x',
  'gamma_tbl,数据研发与集成,业务模型,待定,x',
  'delta_tbl,基础管理,业务模型,待定,x',
].join('\n') + '\n';

test('--tables 断言三类输出与多模块情形（@TableName、仅引用、零引用）', () => {
  const snap = makeSnapshot({
    'mod-a/src/main/java/A.java': 'package a;\n\n@TableName("alpha_tbl")\npublic class AlphaDO {}\n',
    'mod-b/src/main/java/B.java': 'package b;\n\n@TableName("beta_tbl")\npublic class BetaDO {}\n',
    'mod-c/src/main/java/C.java': 'package c;\n\n@TableName("BETA_TBL")\npublic class BetaDO2 {}\n',
    'mod-a/src/main/resources/mapper/GammaMapper.xml': '<mapper>\n  <select>\n    SELECT * FROM GAMMA_TBL\n  </select>\n</mapper>\n',
    // 部分词不整词命中：gamma_tblx 不算 gamma_tbl 的引用
    'mod-a/src/main/resources/mapper/OtherMapper.xml': '<mapper>\n  SELECT * FROM gamma_tblx\n</mapper>\n',
  });
  const repo = makeRepoRoot({
    [path.join(REF_REL, 'qdata-1.6.11-schema-tables.csv')]: SCHEMA_TABLES,
    [path.join(REF_REL, 'qdata-1.6.11-table-rules.csv')]: TABLE_RULES,
  });
  try {
    const r = runEvidence('--tables', snap.root, repo, snap.head);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes('TBL|alpha_tbl|基础管理|业务模型'), r.stdout);
    assert.ok(lines.includes('  TN|mod-a|mod-a/src/main/java/A.java:3'), r.stdout);
    assert.ok(lines.includes('TBL|beta_tbl|系统与公共能力|业务模型'), r.stdout);
    assert.ok(lines.includes('  TN|mod-b|mod-b/src/main/java/B.java:3'), r.stdout);
    assert.ok(lines.includes('  TN|mod-c|mod-c/src/main/java/C.java:3'), r.stdout);
    assert.ok(lines.includes('TBL|gamma_tbl|数据研发与集成|业务模型'), r.stdout);
    assert.ok(lines.includes('  REF|mod-a|mod-a/src/main/resources/mapper/GammaMapper.xml:3'), r.stdout);
    assert.ok(lines.includes('TBL|delta_tbl|基础管理|业务模型'), r.stdout);
    assert.ok(lines.some((l) => l.startsWith('  NONE|sql/mysql/initialization/latest初始化.sql:44|Delta 表|delta')), r.stdout);
    assert.ok(lines.includes('SUMMARY|tn_single=1|tn_multi=1|ref_only=1|zero=1'), r.stdout);
  } finally { cleanup(snap.root, repo); }
});

const MATCH_CSV = [
  'menu_id,menu_name,parent_id,component,expected_view_path,snapshot_match,visible,status,perms',
  '200,测试页面,1,att/project/index,qdata-ui/src/views/att/project/index.vue,exact,0,0,att:project:list',
  '201,看板页,1,dg/board/index,qdata-ui/src/views/dg/board/index.vue,exact,0,0,dg:board:list',
  '999,未命中,1,none/index,qdata-ui/src/views/none/index.vue,miss,0,0,none:list',
].join('\n') + '\n';

const UI_FILES_CSV = [
  'source_path',
  'qdata-ui/src/App.vue',
  'qdata-ui/src/router/index.js',
  'qdata-ui/src/views/att/project/index.vue',
  'qdata-ui/src/views/dpp/task/detail.vue',
  'qdata-ui/src/views/dg/board/index.vue',
  'qdata-ui/src/views/dg/board/ChartBox.vue',
  'qdata-ui/src/api/ai/chat.js',
  'qdata-ui/src/utils/date.js',
].join('\n') + '\n';

const UI_RULES_CSV = [
  'source_path,domain,disposition,note',
  'qdata-ui/src/router/index.js,公共,待定,x',
  'qdata-ui/src/views/att/project/index.vue,基础管理,待定,x',
  'qdata-ui/src/views/dpp/task/detail.vue,数据研发与集成,待定,x',
  'qdata-ui/src/views/dg/board/index.vue,数据治理质量与元数据,待定,x',
  'qdata-ui/src/views/dg/board/ChartBox.vue,数据治理质量与元数据,待定,x',
  'qdata-ui/src/api/ai/chat.js,智能问数,待定,x',
  'qdata-ui/src/utils/date.js,公共,待定,x',
].join('\n') + '\n';

test('--ui 依据随文件角色不同：菜单清单行、路由引用、import 引用方、请求行、首个导出', () => {
  const snap = makeSnapshot({
    'qdata-ui/src/router/index.js': 'export const routes = [\n  { path: \'/dpp\', component: () => import(\'@/views/dpp/task/detail\') },\n];\n',
    'qdata-ui/src/views/att/project/index.vue': '<template>\n  <div>project</div>\n</template>\n',
    'qdata-ui/src/views/dpp/task/detail.vue': '<template>\n  <div>detail</div>\n</template>\n',
    'qdata-ui/src/views/dg/board/index.vue': 'import ChartBox from \'./ChartBox.vue\';\n<template>board</template>\n',
    'qdata-ui/src/views/dg/board/ChartBox.vue': '<template>chart</template>\n',
    'qdata-ui/src/api/ai/chat.js': 'import request from \'@/utils/request\';\nexport function listChat(query) {\n  return request({ url: \'/ai/chat/list\', method: \'get\' });\n}\n',
    'qdata-ui/src/utils/date.js': 'export function fmt(d) {\n  return d;\n}\n',
  });
  const repo = makeRepoRoot({
    [path.join(REF_REL, 'qdata-1.6.11-menu-view-match.csv')]: MATCH_CSV,
    [path.join(REF_REL, 'qdata-1.6.11-ui-source-files.csv')]: UI_FILES_CSV,
    [path.join(REF_REL, 'qdata-1.6.11-ui-source-rules.csv')]: UI_RULES_CSV,
  });
  try {
    const r = runEvidence('--ui', snap.root, repo, snap.head);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes('UI|qdata-ui/src/views/att/project/index.vue|page|基础管理'), r.stdout);
    assert.ok(lines.includes('  MENU|200|测试页面|2'), r.stdout);
    assert.ok(lines.includes('UI|qdata-ui/src/views/dpp/task/detail.vue|page|数据研发与集成'), r.stdout);
    assert.ok(lines.includes('  ROUTE|qdata-ui/src/router/index.js|2'), r.stdout);
    assert.ok(lines.includes('UI|qdata-ui/src/views/dg/board/ChartBox.vue|view-component|数据治理质量与元数据'), r.stdout);
    assert.ok(lines.includes('  IMP|qdata-ui/src/views/dg/board/index.vue|1|page|views'), r.stdout);
    assert.ok(lines.includes('  IMPDIRS|views/dg'), r.stdout);
    assert.ok(lines.includes('UI|qdata-ui/src/views/dg/board/index.vue|page|数据治理质量与元数据'), r.stdout);
    assert.ok(lines.includes('  MENU|201|看板页|3'), r.stdout);
    assert.ok(lines.includes('UI|qdata-ui/src/api/ai/chat.js|api|智能问数'), r.stdout);
    assert.ok(lines.includes('  URL|3|/ai/chat/list'), r.stdout);
    assert.ok(lines.includes('UI|qdata-ui/src/utils/date.js|util|公共'), r.stdout);
    assert.ok(lines.includes('  DEF|1'), r.stdout);
    assert.ok(lines.includes('SUMMARY|page_menu=2|page_route=1|view_component=1|api=1|shared_component=0|common=2|nolist=0'), r.stdout);
    // 未命中菜单（miss 行）不产生 MENU
    assert.equal(records(r.stdout, '  MENU').length, 2, r.stdout);
  } finally { cleanup(snap.root, repo); }
});

test('--ui 无 import 的 view-component 落到快照清单行兜底', () => {
  const snap = makeSnapshot({
    'qdata-ui/src/views/dg/orphan/index.vue': '<template>orphan</template>\n',
  });
  const repo = makeRepoRoot({
    [path.join(REF_REL, 'qdata-1.6.11-menu-view-match.csv')]: MATCH_CSV,
    [path.join(REF_REL, 'qdata-1.6.11-ui-source-files.csv')]:
      'source_path\nqdata-ui/src/views/dg/orphan/index.vue\n',
    [path.join(REF_REL, 'qdata-1.6.11-ui-source-rules.csv')]:
      'source_path,domain,disposition,note\nqdata-ui/src/views/dg/orphan/index.vue,数据治理质量与元数据,待定,x\n',
  });
  try {
    const r = runEvidence('--ui', snap.root, repo, snap.head);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.ok(lines.includes('UI|qdata-ui/src/views/dg/orphan/index.vue|view-component|数据治理质量与元数据'), r.stdout);
    assert.ok(lines.includes('  NOLIST|2'), r.stdout);
    assert.ok(lines.includes('SUMMARY|page_menu=0|page_route=0|view_component=1|api=0|shared_component=0|common=0|nolist=1'), r.stdout);
  } finally { cleanup(snap.root, repo); }
});

test('参数缺失退出 1；快照提交不符或工作区不干净退出 2', () => {
  const snap = makeSnapshot({ 'mod-a/src/main/java/A.java': 'class A {}\n' });
  const repo = makeRepoRoot({
    [path.join(REF_REL, 'qdata-1.6.11-schema-tables.csv')]: SCHEMA_TABLES,
    [path.join(REF_REL, 'qdata-1.6.11-table-rules.csv')]: TABLE_RULES,
  });
  try {
    const noArgs = spawnSync(process.execPath, [EVIDENCE], { encoding: 'utf8' });
    assert.equal(noArgs.status, 1);
    assert.match(noArgs.stderr, /--tables 或 --ui/);
    const badArg = spawnSync(process.execPath, [EVIDENCE, '--nope'], { encoding: 'utf8' });
    assert.equal(badArg.status, 1);

    // 期望提交用默认固定提交 → 与临时快照 HEAD 不符 → exit 2
    const wrongHead = spawnSync(process.execPath, [EVIDENCE, '--tables'], {
      encoding: 'utf8',
      env: { ...process.env, QDATA_SNAPSHOT_DIR: snap.root, EVIDENCE_REPO_ROOT: repo },
    });
    assert.equal(wrongHead.status, 2, wrongHead.stdout + wrongHead.stderr);
    assert.match(wrongHead.stderr, /不等于期望提交/);

    // 快照工作区不干净 → exit 2
    fs.writeFileSync(path.join(snap.root, 'mod-a/src/main/java/A.java'), 'class A { int x; }\n');
    const dirty = runEvidence('--tables', snap.root, repo, snap.head);
    assert.equal(dirty.status, 2, dirty.stdout + dirty.stderr);
    assert.match(dirty.stderr, /不干净/);
  } finally { cleanup(snap.root, repo); }
});
