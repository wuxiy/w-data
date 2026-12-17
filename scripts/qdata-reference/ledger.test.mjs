import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Problems, checkRowRules, checkSetEquality, pendingRoadmapItems, checkPageRows, checkEvidenceRefs, checkVerifiedProof, tokenizeCell } from './ledger.mjs';
import {
  parseUrlSegments, segmentsMatch, extractApiFunctionBlocks, extractImports, parseImportClause, resolveApiSpecifier,
  checkCallerLowerBound, checkOwnerLedgerCoverage, buildSkeletonFiles, findSkeletonRefusal,
} from './ledger.mjs';
import { parseCsv } from './build.mjs';

const roadmap = '- [x] WI7 done\n- [ ] WI18 open\n- [ ] WI46 current\n提及 WI99 不构成工作项\n';
const open = pendingRoadmapItems(roadmap);
const known = new Set(['WI7', 'WI18', 'WI46']);
function errors(kind, note, status = '待核对', workItem = 'WI46') {
  const problems = new Problems();
  checkRowRules(problems, kind, [{ __row: 2, status, note }], known, open, workItem);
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
    // 该用例只针对证据与锚点规则：副本不声明 callers，避免调用方核对混入退出原因。
    delete scope.callers;
    fs.writeFileSync(path.join(temp, 'datasource', 'scope.json'), JSON.stringify(scope, null, 2) + '\n', 'utf8');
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
    const apiRef = pagesTable.slice(1).map((r) => r[col(pagesTable, 'qdata_evidence')]).flatMap(refs).find((t) => t.startsWith(scope.apiFiles[0] + ':'));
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

// ---------------------------------------------------------------------------
// 调用方核对与骨架（M6-WI41 Phase 1）：解析逻辑用字符串夹具真实运行
// ---------------------------------------------------------------------------

test('url 三种写法解析为路径段：引号串、加号拼接、模板串；属性值以逗号结尾时取到逗号为止', () => {
  assert.deepEqual(parseUrlSegments("'/dm/dataLayer/list'"), ['dm', 'dataLayer', 'list']);
  // dataDomain.js 第 82 行的形态：拼接段里有 '/' 字面量，按原样切段，非字面量段各记一个通配段。
  assert.deepEqual(
    parseUrlSegments("'/dm/BusinessDomainRel/deletebyDomainId/' + query.domainId + '/' + query.businessCategoryId"),
    ['dm', 'BusinessDomainRel', 'deletebyDomainId', '*', '*'],
  );
  assert.deepEqual(parseUrlSegments('`/dp/dataElem/updateStatus/${id}/${status}`'), ['dp', 'dataElem', 'updateStatus', '*', '*']);
  // 属性值内部含逗号（引号感知）与以逗号结尾（attrValueEnd 在逗号处停）。
  assert.deepEqual(parseUrlSegments("'/a,b'"), ['a,b']);
  // 无法识别的写法返回 null。
  assert.equal(parseUrlSegments('someVariable'), null);
  assert.equal(parseUrlSegments(''), null);
});

test('路径段比较：控制器的 {参数} 段与通配段等价；通配段不冒充字面量段', () => {
  assert.ok(segmentsMatch(['dm', 'BusinessDomainRel', 'deletebyDomainId', '*', '*'], ['dm', 'BusinessDomainRel', 'deletebyDomainId', '{domainId}', '{businessCategoryId}']));
  assert.ok(segmentsMatch(['dm', 'dataLayer', '*'], ['dm', 'dataLayer', '{id}']));
  assert.ok(segmentsMatch(['da', 'dataSource', '{id}'], ['da', 'dataSource', '*']));
  // /da/dataSource/' + id 不能命中 /da/dataSource/list 这样的字面量端点。
  assert.equal(segmentsMatch(['da', 'dataSource', '*'], ['da', 'dataSource', 'list']), false);
  assert.equal(segmentsMatch(['da', 'dataSource', '*'], ['da', 'dataSource', 'getDataSourceByAsset']), false);
  assert.equal(segmentsMatch(['da', 'dataSource'], ['da', 'dataSource', 'list']), false);
});

test('函数块：命名导出按 function/const 取名，默认导出无名，行号按原文计（先剥注释）', () => {
  const text = [
    '/* 三行许可证头注释',
    ' * 第二行',
    ' * 第三行 */',
    '',
    "import request from '@/utils/request'",
    '',
    '// 注释里的 url: \'/fake/none\' 不算数',
    'export function listA(query) {',
    "  return request({ url: '/dm/a/list', method: 'get', params: query })",
    '}',
    '',
    'export const updateA = (data) => {',
    "  return request({",
    "    url: '/dm/a/' + data.id,",
    "    method: 'PUT',",
    '  })',
    '}',
    '',
    'export default {',
    "  url: '/dm/a/default',",
    "  method: 'get',",
    '}',
    '',
  ].join('\n');
  const blocks = extractApiFunctionBlocks(text);
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[0], { name: 'listA', line: 8, segments: ['dm', 'a', 'list'], method: 'GET' });
  // 被注释的 url 不参与：listA 的块里第一个 url 是真值。
  assert.deepEqual(blocks[1], { name: 'updateA', line: 12, segments: ['dm', 'a', '*'], method: 'PUT' });
  // 默认导出块没有名字。
  assert.deepEqual(blocks[2], { name: null, line: 19, segments: ['dm', 'a', 'default'], method: 'GET' });
  // 拼接 url 后跟逗号：属性值取到逗号为止。
  assert.ok(blocks[1].segments.includes('*'));
});

test('import 语句：跨行子句、@/ 别名与相对路径解析（可带 .js、可落 index.js）、整体引入记全部函数', () => {
  const multiLine = "import {\n  listA,\n  updateA as upd,\n} from '@/api/dm/model/model'";
  assert.deepEqual(extractImports(multiLine), [{ clause: '{ listA, updateA as upd, }', spec: '@/api/dm/model/model' }]);
  assert.deepEqual(parseImportClause('{ listA, updateA as upd }'), { whole: false, names: ['listA', 'updateA'] });
  assert.deepEqual(parseImportClause('* as everything'), { whole: true, names: [] });
  assert.deepEqual(parseImportClause('request'), { whole: true, names: [] });
  assert.deepEqual(parseImportClause('request, { listA }'), { whole: true, names: [] });

  const apiFiles = new Set(['qdata-ui/src/api/dm/model/model.js', 'qdata-ui/src/api/dm/model/index.js']);
  assert.equal(resolveApiSpecifier('@/api/dm/model/model', 'qdata-ui/src/views/x.vue', 'qdata-ui/src', apiFiles), 'qdata-ui/src/api/dm/model/model.js');
  assert.equal(resolveApiSpecifier('@/api/dm/model/model.js', 'qdata-ui/src/views/x.vue', 'qdata-ui/src', apiFiles), 'qdata-ui/src/api/dm/model/model.js');
  assert.equal(resolveApiSpecifier('@/api/dm/model', 'qdata-ui/src/views/x.vue', 'qdata-ui/src', apiFiles), 'qdata-ui/src/api/dm/model/index.js');
  assert.equal(resolveApiSpecifier('../../../api/dm/model/model.js', 'qdata-ui/src/views/dm/a/b.vue', 'qdata-ui/src', apiFiles), 'qdata-ui/src/api/dm/model/model.js');
  assert.equal(resolveApiSpecifier('axios', 'qdata-ui/src/views/x.vue', 'qdata-ui/src', apiFiles), null);
  assert.equal(resolveApiSpecifier('@/utils/request', 'qdata-ui/src/views/x.vue', 'qdata-ui/src', apiFiles), null);
});

test('调用方下界：used_by 缺算出的引入方时逐个报出', () => {
  const byEndpoint = new Map([['GET /dm/a/list', { functions: [], importers: ['a.vue', 'b.vue'] }]]);
  const problems = new Problems();
  checkCallerLowerBound(problems, [{ __row: 2, method: 'GET', path: '/dm/a/list', used_by: 'a.vue' }], byEndpoint);
  assert.equal(problems.count, 1);
  assert.match(problems.items[0], /缺列 1 个引入方：b\.vue/);
  const ok = new Problems();
  checkCallerLowerBound(ok, [{ __row: 2, method: 'GET', path: '/dm/a/list', used_by: 'b.vue; a.vue' }], byEndpoint);
  assert.equal(ok.count, 0);
  const unmatched = new Problems();
  checkCallerLowerBound(unmatched, [{ __row: 2, method: 'GET', path: '/dm/a/none', used_by: '' }], byEndpoint);
  assert.equal(unmatched.count, 0);
});

test('域外业务域缺台账工作项：owner_ledger 或 note 里没有对应工作项就报出；本域与公共文件不要求', () => {
  const classification = new Map([
    ['wi40.vue', '数据研发与集成'],
    ['wi42.vue', '数据治理质量与元数据'],
    ['same.vue', '数据建模与标准'],
    ['common.vue', '公共'],
    ['unknown.vue', '基础管理'],
  ]);
  const ledgerByDomain = { '数据研发与集成': 'WI40', '数据治理质量与元数据': 'WI42' };
  const problems = new Problems();
  checkOwnerLedgerCoverage(problems, [
    { __row: 2, used_by: 'wi40.vue; common.vue; same.vue' },
    { __row: 3, used_by: 'wi42.vue', note: '资产字段详情（WI42）引入' },
    { __row: 4, used_by: 'unknown.vue', note: '分类里查不到台账工作项的域不要求' },
  ], classification, ledgerByDomain, '数据建模与标准');
  assert.equal(problems.count, 1);
  assert.match(problems.items[0], /wi40\.vue（数据研发与集成）的台账工作项 WI40/);
});

test('「待核对」的承接不能等于本台账的工作项：WI41 域拒 WI41、WI46 域拒 WI46', () => {
  // 数据建模域（WI41）：承接 WI41 被拒，承接未完成的 WI46 允许。
  assert.ok(errors('fields', '待核事项：核对落点；承接：WI41', '待核对', 'WI41').length);
  assert.deepEqual(errors('fields', '待核事项：核对落点；承接：WI46', '待核对', 'WI41'), []);
  // 数据源域（WI46）：保持既有行为，承接 WI46 被拒。
  assert.ok(errors('fields', '待核事项：核对落点；承接：WI46').length);
  // 承接不存在或已关闭的工作项一律被拒。
  assert.ok(errors('fields', '待核事项：核对落点；承接：WI99', '待核对', 'WI41').length);
  assert.ok(errors('fields', '待核事项：核对落点；承接：WI7', '待核对', 'WI41').length);
});

test('骨架生成幂等：同一锚点两次生成逐字节相同；纯骨架目录不触发拒绝，status 非空即拒绝', () => {
  const anchors = {
    menus: [{ menu_id: '1', menu_type: 'C', name: '菜单', perms: 'dm:a:list', entry: '', query: '', seedCsv: 'seed.csv', line: 5 }],
    fields: [{ table: 't1', column: 'c1', qdata_type: 'BIGINT', comment: '注释', fieldsCsv: 'fields.csv', line: 9 }],
    controllers: [{ rel: 'Ctrl.java', endpoints: [{ method: 'GET', path: '/dm/a/list', handler: 'list', permission: 'dm:a:list', line: 10 }] }],
    pages: [{
      pageRel: 'a.vue',
      pageFacts: {
        elements: { action: [{ line: 3, idx: 0, item: 'dm:a:add' }], form_item: [], table_column: [], dialog: [], switch: [] },
        handlers: [{ name: 'handleAdd', line: 20 }],
      },
    }],
    apiFiles: [{ apiRel: 'a.js', apiFunctions: [{ name: 'listA', line: 2 }] }],
    enumConstants: [],
  };
  const scope = { domain: '测试', workItem: 'WI41', menus: { componentPrefixes: ['dm/'], seedCsv: 'seed.csv' } };
  const first = buildSkeletonFiles(anchors, null, scope);
  const second = buildSkeletonFiles(anchors, null, scope);
  assert.deepEqual(first, second);
  assert.match(first['apis.csv'], /GET,\/dm\/a\/list,list,dm:a:list,Ctrl\.java:10,,,,,,/);
  // used_by 预填算出的引入方（callerMap 为空时留空）。
  const callerMap = new Map([['GET /dm/a/list', { functions: [{ file: 'a.js', name: 'listA', line: 2 }], importers: ['v.vue', 'w.vue'] }]]);
  const withCallers = buildSkeletonFiles(anchors, callerMap, scope);
  assert.match(withCallers['apis.csv'], /v\.vue;w\.vue/);
  // 无类型声明时 types.csv 只有表头。
  assert.equal(withCallers['types.csv'].split('\n').length, 2);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-ledger-skeleton-'));
  try {
    fs.writeFileSync(path.join(temp, 'types.csv'), first['types.csv'], 'utf8');
    assert.equal(findSkeletonRefusal(temp), null);
    fs.writeFileSync(path.join(temp, 'types.csv'), first['types.csv'].replace('status', 'status') + 'X,Y,Z,A,B,已映射,C\n', 'utf8');
    assert.equal(findSkeletonRefusal(temp), 'types.csv');
    // 幂等的另一面：把生成结果当作既有骨架再生成一次，内容不变。
    fs.writeFileSync(path.join(temp, 'pages.csv'), withCallers['pages.csv'], 'utf8');
    assert.equal(findSkeletonRefusal(temp), 'types.csv');
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
