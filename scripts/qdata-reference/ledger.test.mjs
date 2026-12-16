import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Problems, checkRowRules, checkSetEquality, pendingRoadmapItems, checkPageRows, checkEvidenceRefs, checkVerifiedProof, tokenizeCell } from './ledger.mjs';
import { parseCsv } from './build.mjs';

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
  const ledgerDir = 'docs/references/qdata-1.6.11/ledgers/datasource';
  const runCheck = () => spawnSync(process.execPath, ['scripts/qdata-reference/ledger.mjs', '--check', '--domain', 'datasource'], { env: { ...process.env, LEDGER_ROOT: temp }, encoding: 'utf8' });
  const ref = (file, text) => fs.readFileSync(file, 'utf8').replace(text, text.replace(/:(\d+)$/, ':1'));
  // 引用一律从当前台账按内容选取：先取台账单元格里的「路径:行号」token，再整体替换成无关或错位的引用。
  try {
    fs.cpSync(ledgerDir, path.join(temp, 'datasource'), { recursive: true });
    const scope = JSON.parse(fs.readFileSync(path.join(ledgerDir, 'scope.json'), 'utf8'));
    const rows = (name) => parseCsv(fs.readFileSync(path.join(temp, 'datasource', name), 'utf8'));
    const col = (table, name) => table[0].indexOf(name);
    const refs = (cell) => tokenizeCell(cell).filter((t) => /^([^:\s]+):(\d+)$/.test(t) && t.includes('/') && !t.startsWith('/'));

    // menus.csv：任一行来源证据里的当前菜单种子引用换成旧版种子，正式检查必须退出 1。
    const menusTable = rows('menus.csv');
    const menusFile = path.join(temp, 'datasource', 'menus.csv');
    const menusText = fs.readFileSync(menusFile, 'utf8');
    const seedRef = menusTable.slice(1).map((r) => r[col(menusTable, 'qdata_evidence')]).flatMap(refs).find((t) => t.startsWith(scope.menus.seedCsv + ':'));
    assert.ok(seedRef, 'menus.csv 来源证据应含当前菜单种子引用');
    fs.writeFileSync(menusFile, menusText.replace(seedRef, 'docs/references/qdata-1.6.9/qdata-1.6.9-menu-seed.csv:1'));
    assert.equal(runCheck().status, 1, '旧版种子引用不能充当当前版本锚点');
    fs.writeFileSync(menusFile, menusText);

    // menus.csv：已映射行里含多个引用的 wdata_evidence 单元格整体替换成无关引用，必须退出 1。
    const multi = menusTable.slice(1)
      .filter((r) => ['已映射', '部分映射'].includes(r[col(menusTable, 'status')]))
      .map((r) => r[col(menusTable, 'wdata_evidence')])
      .sort((a, b) => refs(b).length - refs(a).length)[0];
    assert.ok(refs(multi).length >= 2, '应存在含多个引用的菜单目标证据单元格');
    fs.writeFileSync(menusFile, menusText.replace(multi, 'docs/context/project-context.md:1'));
    assert.equal(runCheck().status, 1, '无关目标行不能冒充菜单证据');
    fs.writeFileSync(menusFile, menusText);

    // fields.csv：保留行的目标证据整体替换成无关引用，目标字段不再出现在被引用行，必须退出 1。
    const fieldsTable = rows('fields.csv');
    const fieldsFile = path.join(temp, 'datasource', 'fields.csv');
    const fieldsText = fs.readFileSync(fieldsFile, 'utf8');
    const keepRow = fieldsTable.slice(1)
      .filter((r) => ['保留', '经验证映射', '只读历史'].includes(r[col(fieldsTable, 'status')]) && refs(r[col(fieldsTable, 'wdata_evidence')]).length)[0];
    assert.ok(keepRow, 'fields.csv 应有带目标证据的保留行');
    fs.writeFileSync(fieldsFile, fieldsText.replace(keepRow[col(fieldsTable, 'wdata_evidence')], 'docs/context/project-context.md:1'));
    assert.equal(runCheck().status, 1, '无关目标行不能冒充字段证据');
    fs.writeFileSync(fieldsFile, fieldsText);

    // pages.csv：接口函数证据里的来源锚点行号改成错位值，必须退出 1。
    const pagesFile = path.join(temp, 'datasource', 'pages.csv');
    const pagesText = fs.readFileSync(pagesFile, 'utf8');
    const pagesTable = rows('pages.csv');
    const apiRef = pagesTable.slice(1).map((r) => r[col(pagesTable, 'qdata_evidence')]).flatMap(refs).find((t) => t.startsWith(scope.apiFile + ':'));
    assert.ok(apiRef && !apiRef.endsWith(':1'), 'pages.csv 接口函数证据应含接口文件锚点');
    fs.writeFileSync(pagesFile, ref(pagesFile, apiRef));
    assert.equal(runCheck().status, 1, '错位的接口函数锚点必须被拒绝');
    fs.writeFileSync(pagesFile, pagesText);

    // pages.csv：详情字段引用按被引用行的内容定位——找到正落在「['字段', …]」取值上的引用改成错位行号，必须退出 1。
    const detailLines = fs.readFileSync('apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx', 'utf8').split('\n');
    let stale = null;
    for (const r of pagesTable.slice(1)) {
      const label = /详情抽屉“([^”]+)”行/.exec(r[col(pagesTable, 'wdata_behavior')])?.[1];
      if (!label) continue;
      const hits = refs(r[col(pagesTable, 'wdata_evidence')]).filter((t) => {
        const p = t.slice(0, t.lastIndexOf(':'));
        const n = Number(t.slice(t.lastIndexOf(':') + 1));
        return fs.existsSync(p) && (detailLines[n - 1] ?? '').includes(`['${label}',`);
      });
      if (hits.length) { stale = hits; break; }
    }
    assert.ok(stale, '应存在按被引用行内容定位的详情字段引用');
    let pageNext = pagesText;
    for (const t of stale) pageNext = pageNext.split(t).join(t.replace(/:(\d+)$/, ':1'));
    fs.writeFileSync(pagesFile, pageNext);
    const staleDetail = runCheck();
    assert.equal(staleDetail.status, 1, staleDetail.stderr);
    assert.match(staleDetail.stderr, /详情字段.*须在引用的目标证据行出现/);
    fs.writeFileSync(pagesFile, pagesText);
    // 同一用例保留原有无验证声明的反例：已实现待验证 改成 已实现并验证 而无通过记录，必须退出 1。
    const proven = pagesText.replace('已实现待验证', '已实现并验证');
    fs.writeFileSync(pagesFile, proven);
    const unproven = runCheck();
    assert.equal(unproven.status, 1, unproven.stderr);
    assert.match(unproven.stderr, /已实现并验证.*新版验证通过记录/);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
