import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ANCHORS = path.resolve('scripts/qdata-reference/anchors.mjs');
const LEDGERS_REL = path.join('docs', 'references', 'qdata-1.6.11', 'ledgers');

function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} 失败：${r.stderr}`);
  return r.stdout;
}

function commitAll(root, msg) {
  git(root, ['add', '-A']);
  git(root, ['-c', 'user.email=executor@example.test', '-c', 'user.name=executor', 'commit', '-m', msg]);
}

const SERVICE_V1 = 'class Service {\n  void list() { return; }\n  void remove() { return; }\n}\n';
const RECORD_V1 = '# 记录\n列表验证通过 exit=0\n';
const LEDGER_V1 = 'item,wdata_evidence,note,status\n'
  + '列表,src/service.java:2,见 docs/testing/2026/01-01.md:2 与 /etc/hosts:1 及 无形状文字,已映射\n';

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-anchors-'));
  const ledgers = path.join(root, LEDGERS_REL, 'tmpdomain');
  fs.mkdirSync(ledgers, { recursive: true });
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'testing', '2026'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'service.java'), SERVICE_V1);
  fs.writeFileSync(path.join(root, 'docs', 'testing', '2026', '01-01.md'), RECORD_V1);
  fs.writeFileSync(path.join(ledgers, 'scope.json'), '{}\n');
  fs.writeFileSync(path.join(ledgers, 'rows.csv'), LEDGER_V1);
  git(root, ['init']);
  commitAll(root, 'init');
  return { root, ledgers };
}

function runAnchors(mode, root, domain = 'tmpdomain') {
  return spawnSync(process.execPath, [ANCHORS, mode, '--domain', domain], {
    encoding: 'utf8',
    env: { ...process.env, ANCHORS_REPO_ROOT: root, LEDGER_ROOT: path.join(root, LEDGERS_REL) },
  });
}

function cleanup(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

test('提交后改动被引用的行：--check 退出 1 指到台账行，--print 给出写入时内容与唯一建议行号', () => {
  const { root } = makeRepo();
  try {
    fs.writeFileSync(path.join(root, 'src', 'service.java'),
      'class Service {\n  void changed() { return; }\n  void remove() { return; }\n  void list() { return; }\n}\n');
    const check = runAnchors('--check', root);
    assert.equal(check.status, 1, check.stdout + check.stderr);
    assert.match(check.stdout, /rows\.csv 第 2 行（wdata_evidence） src\/service\.java:2：内容已变/);
    assert.match(check.stdout, /建议 src\/service\.java:4/);
    assert.match(check.stdout, /按台账：rows\.csv 1/);
    assert.match(check.stdout, /按被引用文件：src\/service\.java 1/);
    const print = runAnchors('--print', root);
    assert.equal(print.status, 0, print.stderr);
    assert.match(print.stdout, /写入时（[0-9a-f]{7}）：void list\(\) \{ return; \}/);
    assert.match(print.stdout, /建议行号：src\/service\.java:4/);
  } finally { cleanup(root); }
});

test('只改被引用行的空白不报漂移；内容变了把引用改到新位置并提交后退出 0', () => {
  const { root, ledgers } = makeRepo();
  try {
    fs.writeFileSync(path.join(root, 'src', 'service.java'),
      'class Service {\n  void   list() { return; }  \n  void remove() { return; }\n}\n');
    const wsOnly = runAnchors('--check', root);
    assert.equal(wsOnly.status, 0, wsOnly.stdout + wsOnly.stderr);
    assert.match(wsOnly.stdout, /内容核对 2 处，其中漂移 0 处/);

    fs.writeFileSync(path.join(root, 'src', 'service.java'),
      'class Service {\n  void changed() { return; }\n  void remove() { return; }\n  void list() { return; }\n}\n');
    assert.equal(runAnchors('--check', root).status, 1);
    const ledgerPath = path.join(ledgers, 'rows.csv');
    fs.writeFileSync(ledgerPath, LEDGER_V1.replace('src/service.java:2', 'src/service.java:4'));
    const stale = runAnchors('--check', root);
    assert.equal(stale.status, 0, stale.stdout + stale.stderr);
    assert.match(stale.stdout, /未提交 1 行（2 处仅查行号，未做内容核对）/);
    commitAll(root, 'relocate anchor');
    const fixed = runAnchors('--check', root);
    assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
    assert.match(fixed.stdout, /内容核对 2 处，其中漂移 0 处/);
    assert.match(fixed.stdout, /未提交 0 行/);
  } finally { cleanup(root); }
});

test('已提交行的行号越界单独报出', () => {
  const { root, ledgers } = makeRepo();
  try {
    fs.writeFileSync(path.join(ledgers, 'rows.csv'), LEDGER_V1.replace('src/service.java:2', 'src/service.java:99'));
    commitAll(root, 'oob anchor');
    const r = runAnchors('--check', root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /rows\.csv 第 2 行（wdata_evidence） src\/service\.java:99：行号越界（当前文件 5 行）/);
    assert.match(r.stdout, /越界 1 处/);
  } finally { cleanup(root); }
});

test('未提交的台账行只查行号越界并单列，不做内容核对', () => {
  const { root, ledgers } = makeRepo();
  try {
    const ledgerPath = path.join(ledgers, 'rows.csv');
    fs.writeFileSync(ledgerPath, LEDGER_V1.replace(',已映射', ',待核对'));
    const okBounds = runAnchors('--check', root);
    assert.equal(okBounds.status, 0, okBounds.stdout + okBounds.stderr);
    assert.match(okBounds.stdout, /未提交 1 行（2 处仅查行号，未做内容核对）/);
    fs.writeFileSync(ledgerPath, LEDGER_V1.replace('src/service.java:2', 'src/service.java:99'));
    const r = runAnchors('--check', root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /行号越界/);
    assert.match(r.stdout, /未提交 1 行/);
  } finally { cleanup(root); }
});

test('备注列的 docs/testing 与 docs/logs 引用被检查，绝对路径与无行号文本不查', () => {
  const { root } = makeRepo();
  try {
    fs.writeFileSync(path.join(root, 'docs', 'testing', '2026', '01-01.md'), '# 记录\n列表验证改期，尚未通过\n');
    const r = runAnchors('--check', root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const entries = r.stdout.match(/^- /gm) ?? [];
    assert.equal(entries.length, 1, r.stdout);
    assert.match(r.stdout, /rows\.csv 第 2 行（note） docs\/testing\/2026\/01-01\.md:2：内容已变/);
    assert.doesNotMatch(r.stdout, /\/etc\/hosts/);
    assert.doesNotMatch(r.stdout, /无形状文字/);
  } finally { cleanup(root); }
});

test('被引用文件存在但未跟踪时单列为无法核对', () => {
  const { root, ledgers } = makeRepo();
  try {
    fs.writeFileSync(path.join(ledgers, 'rows.csv'), LEDGER_V1.replace('src/service.java:2', 'src/untracked.java:1'));
    commitAll(root, 'cite untracked file');
    // 提交之后再放置未跟踪文件，避免被 commitAll 的 git add -A 一并纳入。
    fs.writeFileSync(path.join(root, 'src', 'untracked.java'), 'class Untracked {}\n');
    const r = runAnchors('--check', root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /rows\.csv 第 2 行（wdata_evidence） src\/untracked\.java:1：无法核对（被引用文件未被 Git 跟踪）/);
    assert.match(r.stdout, /无法核对 1 处/);
  } finally { cleanup(root); }
});

test('域目录或 scope.json 缺失退出 1，不在 Git 仓库退出 2', () => {
  const { root, ledgers } = makeRepo();
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'wdata-anchors-nogit-'));
  try {
    const missing = runAnchors('--check', root, 'nosuch');
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /找不到域目录 nosuch/);
    fs.rmSync(path.join(ledgers, 'scope.json'));
    const noScope = runAnchors('--check', root);
    assert.equal(noScope.status, 1);
    assert.match(noScope.stderr, /scope\.json/);
    fs.mkdirSync(path.join(bare, LEDGERS_REL, 'tmpdomain'), { recursive: true });
    fs.writeFileSync(path.join(bare, LEDGERS_REL, 'tmpdomain', 'scope.json'), '{}\n');
    const noGit = runAnchors('--check', bare);
    assert.equal(noGit.status, 2);
    assert.match(noGit.stderr, /不在 Git 仓库/);
  } finally { cleanup(root); cleanup(bare); }
});
