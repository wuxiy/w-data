# Lessons Index

Writing convention and structure: follow `docs/guides/lesson-writing.md`.

Use this directory for numbered reusable lessons learned from development.

These are not day-by-day notes. They are durable engineering lessons that should help future sessions avoid repeating the same mistake.

Numbered filenames `NN-<short-rule-statement>.md`; when a bug, retrospective, or audit reveals a repeatable pattern, record it here per the guide and consider the promotion ladder.

## Index

- 01 — [检查脚本的 exit=0 不等于检查通过](01-garbled-check-exit-zero-is-not-proof.md)：检查脚本的 exit=0 只有在失败会被判为失败、且扫描范围覆盖全部变更文件时才是证据（2026-12-05）
- 02 — [概括性断言先做全量核对再落盘](02-universal-claims-need-full-population-check.md)：计划、日志、记录里的“每张 / 全部 / 不再 / 已被”，只有存在一条覆盖全集、遇到反例会报错的枚举命令时才算已核实（2026-12-07）
