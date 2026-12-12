#!/usr/bin/env python3
"""固定快照 tree 变更的内容边界检查，只记录路径和差异范围，不执行上游代码。"""
import csv
import io
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OLD = '5a455b421e07c1ac567930b6e7547e3f4c110e23'
NEW = '389fd38ba9356273d38a95f09754611a4df77419'
out = ROOT / 'docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv'


def git(repo, *args):
    return subprocess.check_output(['git', '--no-optional-locks', '-C', repo, *args])


def validate(repo, commit):
    if git(repo, 'rev-parse', 'HEAD').decode().strip() != commit or git(repo, 'status', '--porcelain').strip():
        raise ValueError('快照提交错误或工作区不干净')


class Reader:
    def __init__(self, repo):
        self.proc = subprocess.Popen(['git', '--no-optional-locks', '-C', repo, 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def blob(self, obj):
        self.proc.stdin.write((obj + '\n').encode())
        self.proc.stdin.flush()
        header = self.proc.stdout.readline().split()
        if len(header) != 3 or header[1] != b'blob':
            raise ValueError(f'无法读取 blob {obj}')
        data = self.proc.stdout.read(int(header[2]))
        if self.proc.stdout.read(1) != b'\n':
            raise ValueError(f'blob 长度错误 {obj}')
        return data

    def close(self):
        self.proc.stdin.close()
        if self.proc.wait() != 0:
            raise ValueError('cat-file 失败')


def compare_content(left, right):
    if b'\0' in left or b'\0' in right:
        return 'binary-modified', '', '', ''
    a, b = left.splitlines(keepends=True), right.splitlines(keepends=True)
    suffix = 0
    while suffix < min(len(a), len(b)) and a[-suffix-1] == b[-suffix-1]:
        suffix += 1
    n, m = len(a)-suffix, len(b)-suffix
    return 'prefix-only' if n <= 30 and m <= 36 else 'other-text', str(n), str(m), str(suffix)


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ('--write', '--check'):
        raise ValueError('用法：content-diff.py --write | --check')
    old, new = os.environ['QDATA_OLD_SNAPSHOT_DIR'], os.environ['QDATA_SNAPSHOT_DIR']
    validate(old, OLD)
    validate(new, NEW)
    if git(new, 'rev-parse', 'v1.6.11^{commit}').decode().strip() != NEW:
        raise ValueError('新版标签不符')
    subprocess.run(['node', str(ROOT / 'scripts/qdata-reference/diff.mjs'), '--check'], cwd=ROOT, check=True)
    with (out.parent / 'qdata-1.6.11-tree-diff.csv').open(encoding='utf-8', newline='') as f:
        entries = list(csv.DictReader(f))
    readers = [Reader(old), Reader(new)]
    records = []
    try:
        for entry in entries:
            change = entry['change']
            if change != 'modified':
                records.append([change, entry['category'], entry['path'], '', '', ''])
                continue
            ids = [entry[k].split()[-1] for k in ('old_tree_entry', 'new_tree_entry')]
            left, right = (reader.blob(obj) for reader, obj in zip(readers, ids))
            kind, n, m, suffix = compare_content(left, right)
            records.append([kind, entry['category'], entry['path'], n, m, suffix])
    finally:
        for reader in readers:
            reader.close()
    buffer = io.StringIO(newline='')
    writer = csv.writer(buffer, lineterminator='\n')
    writer.writerow(['content_change', 'category', 'path', 'old_prefix_lines', 'new_prefix_lines', 'identical_suffix_lines'])
    writer.writerows(records)
    result = buffer.getvalue()
    if sys.argv[1] == '--write':
        out.write_text(result, encoding='utf-8')
    elif not out.exists() or out.read_text(encoding='utf-8') != result:
        raise ValueError('内容差分清单缺失或不一致')
    print(f'内容差分 {len(records)} 项；{sys.argv[1]} 完成（prefix-only 仅表示公共后缀之前的差异限开头 30 / 36 行）')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
