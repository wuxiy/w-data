# Lessons Index

Writing convention and structure: follow `docs/guides/lesson-writing.md`.

Use this directory for numbered reusable lessons learned from development.

These are not day-by-day notes. They are durable engineering lessons that should help future sessions avoid repeating the same mistake.

Numbered filenames `NN-<short-rule-statement>.md`; when a bug, retrospective, or audit reveals a repeatable pattern, record it here per the guide and consider the promotion ladder.

## Index

- 01 — [检查脚本的 exit=0 不等于检查通过](01-garbled-check-exit-zero-is-not-proof.md)：检查脚本的 exit=0 只有在失败会被判为失败、且扫描范围覆盖全部变更文件时才是证据（2026-12-05）
- 02 — [概括性断言先做全量核对再落盘](02-universal-claims-need-full-population-check.md)：计划、日志、记录里的“每张 / 全部 / 不再 / 已被”，只有存在一条覆盖全集、遇到反例会报错的枚举命令时才算已核实（2026-12-07）
- 03 — [“不泄漏”类结论要让失败真的发生，再扫描全部输出面](03-leak-claims-need-real-failures-and-output-scans.md)：口令、令牌“不输出 / 不落盘”的断言，只有在每条失败路径都被真实触发、且运行的全部输出面都被运行时生成的哨兵扫描过之后才算已核实；源码检索只能解释路径，不能作否定证据（2026-12-11）
- 04 — [台账代码行号锚点随被引用文件的改动漂移，校验通过不是锚点有效的证据](04-ledger-code-anchors-drift-when-cited-files-change.md)：改动了被台账引用的文件，交付前要用覆盖全集的脚本列出未被触碰的台账行里指向这些文件的锚点并逐个按内容重新定位；`ledger --check` 只校验路径存在与行号不越界（2026-12-13）
