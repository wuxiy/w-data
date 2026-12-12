#!/usr/bin/env python3
"""比较固定快照中数据源命名路径及历史台账引用；不输出源码或种子数据。"""
import csv
import difflib
import glob
import os
import re
import subprocess

OLD = '5a455b421e07c1ac567930b6e7547e3f4c110e23'
NEW = '389fd38ba9356273d38a95f09754611a4df77419'
old, new = (os.environ.get('QDATA_OLD_SNAPSHOT_DIR'), os.environ.get('QDATA_SNAPSHOT_DIR'))
if not old or not new:
    raise SystemExit('缺少两个快照环境变量')

def git(repo, *args):
    return subprocess.check_output(['git', '--no-optional-locks', '-C', repo, *args])

for repo, commit in [(old, OLD), (new, NEW)]:
    if git(repo, 'rev-parse', 'HEAD').decode().strip() != commit or git(repo, 'status', '--porcelain').strip():
        raise SystemExit('快照提交不符或工作区不干净')
if git(new, 'rev-parse', 'v1.6.11^{commit}').decode().strip() != NEW:
    raise SystemExit('新版标签不符')

def tree(repo):
    return set(git(repo, 'ls-tree', '-r', '-z', '--name-only', 'HEAD').decode().split('\0'))

old_paths, new_paths = tree(old), tree(new)
pattern = re.compile('data.?source', re.I)
a = {p for p in old_paths if pattern.search(p)}
b = {p for p in new_paths if pattern.search(p)}
print(f'路径名匹配数据源：旧 {len(a)}、新 {len(b)}、新增 {len(b-a)}、删除 {len(a-b)}')
for prefix, paths in [('新增', b-a), ('删除', a-b)]:
    for p in sorted(paths):
        print(prefix, p)

cited = set()
for file in glob.glob('docs/references/qdata-1.6.9/ledgers/datasource/*.csv'):
    with open(file, encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            for field in ('qdata_evidence', 'used_by'):
                for entry in (row.get(field) or '').split(';'):
                    p = re.sub(r':\d+.*$', '', entry.strip())
                    if p.startswith(('qdata-ui/', 'qdata-framework/', 'qdata-module-')):
                        cited.add(p)

candidates = {p for p in a & b if p.endswith(('.java', '.js', '.ts', '.vue', '.xml', '.sql', '.yml', '.yaml', '.json'))}
for label, paths in [('台账来源引用', cited), ('数据源命名的可识别文本', candidates)]:
    header_only, other = [], []
    for p in sorted(paths):
        if p not in old_paths or p not in new_paths:
            other.append((p, '快照路径缺失'))
            continue
        left = git(old, 'show', 'HEAD:' + p).decode().splitlines()
        right = git(new, 'show', 'HEAD:' + p).decode().splitlines()
        spans = [(x, y, z, w) for op, x, y, z, w in difflib.SequenceMatcher(None, left, right, autojunk=False).get_opcodes() if op != 'equal']
        if any(y > 17 or w > 23 for x, y, z, w in spans):
            other.append((p, '存在头注范围外差异'))
        else:
            header_only.append(p)
    print(f'{label}：检查 {len(paths)}，差异限起始行 {len(header_only)}，其他 {len(other)}')
    for p, reason in other:
        print(reason, p)
