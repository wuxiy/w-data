import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Problems, checkRowRules, checkSetEquality, pendingRoadmapItems, checkPageRows, checkEvidenceRefs, checkVerifiedProof } from './ledger.mjs';

const roadmap = '- [x] WI7 done\n- [ ] WI18 open\n- [ ] WI46 current\n提及 WI99 不构成工作项\n';
const open = pendingRoadmapItems(roadmap);
const known = new Set(['WI7', 'WI18', 'WI46']);
function errors(kind, note, status = '待核对') {
  const problems = new Problems();
  checkRowRules(problems, kind, [{ __row: 2, status, note }], known, open);
  return problems.items;
}

test('五类台账允许有事项与有效承接的待核对，无需伪造目标证据', () => {
  for (const kind of ['menus', 'fields', 'apis', 'pages', 'types']) {
    assert.deepEqual(errors(kind, '待核事项：核对新版本字段默认值；承接：WI18'), []);
    assert.deepEqual(errors(kind, '待核事项：核对权限；责任人：张三'), []);
  }
});

test('逐类拒绝空状态、缺事项、模糊事项、缺承接或不合格责任人', () => {
  for (const kind of ['menus', 'fields', 'apis', 'pages', 'types']) {
    for (const [note, status] of [
      ['待核事项：比较权限；承接：WI18', ''],
      ['承接：WI18', '待核对'],
      ['待核事项：待定；承接：WI18', '待核对'],
      ['待核事项：比较权限', '待核对'],
      ['待核事项：比较权限；责任人：待定', '待核对'],
      ['待核事项：核对；承接：WI18', '待核对'],
      ['待核事项：比较权限；责任人：数据团队', '待核对'],
      ['待核事项：比较权限；承接：WI7', '待核对'],
      ['待核事项：比较权限；承接：WI99', '待核对'],
      ['待核事项：比较权限；承接：WI46', '待核对'],
    ]) assert.ok(errors(kind, note, status).length, `${kind}: ${note}`);
  }
});

test('路线图只接受未勾选的工作项定义，不把文内提及算作工作项', () => {
  assert.deepEqual([...open], ['WI18', 'WI46']);
});

test('锚点集合检查识别重复、缺失与孤儿', () => {
  const problems = new Problems();
  checkSetEquality(problems, '样本', [{ id: 'a' }, { id: 'b' }], [{ id: 'a' }, { id: 'a' }, { id: 'c' }], (r) => r.id, (r) => r.id);
  assert.equal(problems.count, 3);
  assert.match(problems.items.join('\n'), /重复/);
  assert.match(problems.items.join('\n'), /缺少/);
  assert.match(problems.items.join('\n'), /多出/);
});

test('页面来源行需与对应页面逐项匹配，重复和孤儿不能以数量相等蒙混', () => {
  const page = { pageRel: 'qdata-ui/src/views/dpp/index.vue', pageFacts: { elements: { form_item: [{ line: 12 }, { line: 19 }] } } };
  const rows = [12, 19].map((n) => ({ item_kind: 'form_item', qdata_evidence: `${page.pageRel}:${n}` }));
  let problems = new Problems(); checkPageRows(problems, page, rows); assert.equal(problems.count, 0);
  problems = new Problems(); checkPageRows(problems, page, [rows[0], rows[0]]);
  assert.match(problems.items.join('\n'), /重复/); assert.match(problems.items.join('\n'), /缺少/);
  problems = new Problems(); checkPageRows(problems, page, [rows[0], { ...rows[1], qdata_evidence: `${page.pageRel}:99` }]);
  assert.match(problems.items.join('\n'), /多出/); assert.match(problems.items.join('\n'), /缺少/);
});

test('映射、保留和已实现的声明不能只凭 note 通过', () => {
  for (const [kind, status, target] of [['menus', '已映射', 'wdata_target'], ['fields', '保留', 'wdata_target'], ['fields', '经验证映射', 'wdata_target'], ['apis', '已实现并验证', 'wdata_endpoint'], ['pages', '已实现待验证', 'wdata_behavior'], ['types', '部分实现', 'wdata_target']]) {
    const row = { __row: 2, status, note: '已经完成', [target]: '具体落点', qdata_evidence: '来源', wdata_evidence: '目标证据' };
    let p = new Problems(); checkRowRules(p, kind, [row], known, open); assert.equal(p.count, 0, `${kind} ${status}`);
    for (const field of [target, 'qdata_evidence', 'wdata_evidence']) {
      p = new Problems(); checkRowRules(p, kind, [{ ...row, [field]: '' }], known, open);
      assert.ok(p.count > 0, `${kind} ${status} 缺 ${field}`);
    }
  }
});

test('证据引用必须可定位，不能用任意文本、越界或穿越路径冒充', async () => {
  const ctx = { resolvePath: async (p) => p === 'source/file.java' ? { exists: true, lines: 10 } : { exists: false } };
  for (const ref of ['目标证据', 'source/file.java', 'source/file.java:0', 'source/file.java:11', '../source/file.java:1', 'missing/file.java:1']) {
    const p = new Problems();
    await checkEvidenceRefs(p, ctx, 'pages', { __row: 2 }, 'wdata_evidence', ref, 'wdata');
    assert.ok(p.count, ref);
  }
  const p = new Problems();
  await checkEvidenceRefs(p, ctx, 'pages', { __row: 2 }, 'wdata_evidence', 'source/file.java:10', 'wdata');
  assert.equal(p.count, 0);
});

test('已验证状态需要新版成功记录的具体行，旧记录或测试代码不够', async () => {
  const lines = ['qData 1.6.9 项目 A 验证通过', 'qData 1.6.11 项目 A 验证失败', 'qData 1.6.11 项目 A 验证 exit=0', 'qData 1.6.11 项目 A 验证未通过', 'qData 1.6.11 其他项目 验证通过'];
  const ctx = { resolvePath: async (p) => ({ exists: p === 'docs/testing/proof.md', lines: lines.length }), repoText: () => lines.join('\n') };
  for (const ref of ['docs/testing/proof.md', 'docs/testing/proof.md:1', 'docs/testing/proof.md:2', 'docs/testing/proof.md:4', 'docs/testing/proof.md:5', 'docs/testing/proof.md:99', 'tests/sample.test.js::passes']) {
    const p = new Problems(); await checkVerifiedProof(p, ctx, 'pages', { __row: 2, qdata_item: '项目 A' }, [ref]); assert.ok(p.count, ref);
  }
  const p = new Problems(); await checkVerifiedProof(p, ctx, 'pages', { __row: 2, qdata_item: '项目 A' }, ['docs/testing/proof.md:3']); assert.equal(p.count, 0);
});

test('正式台账检查拒绝旧版表头或无关目标行冒充菜单证据', { skip: !process.env.QDATA_SNAPSHOT_DIR }, () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-ledger-proof-'));
  try {
    fs.cpSync('docs/references/qdata-1.6.11/ledgers/datasource', path.join(temp, 'datasource'), { recursive: true });
    const file = path.join(temp, 'datasource', 'menus.csv');
    const original = fs.readFileSync(file, 'utf8');
    for (const [oldRef, fake] of [
      ['docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv:174', 'docs/references/qdata-1.6.9/qdata-1.6.9-menu-seed.csv:1'],
      ['integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/datasource-menu.sql:7;apps/web/src/routes/(main)/(app)/asset/datasource/route.tsx:5;services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java:80', 'docs/context/project-context.md:1'],
    ]) {
      assert.ok(original.includes(oldRef)); fs.writeFileSync(file, original.replace(oldRef, fake));
      const result = spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
      assert.equal(result.status, 1, result.stderr);
    }
    fs.writeFileSync(file, original);
    const fields = path.join(temp, 'datasource', 'fields.csv');
    const fieldText = fs.readFileSync(fields, 'utf8');
    const fieldRef = 'services/wdata-server/src/main/resources/db/migration/005-datasource.sql:3';
    assert.ok(fieldText.includes(fieldRef));
    fs.writeFileSync(fields, fieldText.replace(fieldRef, 'docs/context/project-context.md:1'));
    const result = spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    fs.writeFileSync(fields, fieldText);
    const pages = path.join(temp, 'datasource', 'pages.csv');
    const pageText = fs.readFileSync(pages, 'utf8');
    assert.ok(pageText.includes('已实现待验证'));
    fs.writeFileSync(pages, pageText.replace('已实现待验证', '已实现并验证'));
    const unproven = spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
    assert.equal(unproven.status, 1, unproven.stderr);
    assert.match(unproven.stderr, /已实现并验证.*新版验证通过记录/);
    const apiRef = 'qdata-ui/src/api/da/dataSource/dataSource.js:28';
    assert.ok(pageText.includes(apiRef));
    fs.writeFileSync(pages, pageText.replace(apiRef, 'qdata-ui/src/api/da/dataSource/dataSource.js:1'));
    const wrongLine = spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
    assert.equal(wrongLine.status, 1, wrongLine.stderr);
    const detail = 'apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx:22';
    assert.ok(pageText.includes(detail));
    fs.writeFileSync(pages, pageText.replace(detail, detail.replace(':22', ':15')));
    const staleDetail = spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
    assert.equal(staleDetail.status, 1, staleDetail.stderr);
    assert.match(staleDetail.stderr, /详情字段.*须在引用的目标证据行出现/);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
