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
- 05 — [计划不得把受保护区域的必需证据判为「不适用」](05-plans-must-not-waive-required-evidence-in-protected-areas.md)：计划里对受保护区域的某项必需证据写「不适用 / 以…替代 / 豁免」，就是一次放宽；没有所有者针对这一项的明确确认记录就不算通过，无法及时确认时按更严的一档把证据做出来；所有者对计划核心设计的批准不覆盖后来新增的豁免（2026-12-15）
- 06 — [验证键命令必须自带环境前置，缺省值不能静默指向旧产物](06-verification-keys-must-carry-their-environment-preconditions.md)：验证键表里的命令复制到新 shell 原样运行应当与记录一致；自检时加在命令行前的变量要当场回写到键表与验证命令表，缺省值指向的产物有对应构建键时不得作为批次末验证的依据（2026-12-18）
- 07 — [计划与路线图的内容只用内置编辑工具改，机械的一处更正也不例外](07-task-documents-are-edited-only-with-built-in-tools.md)：对计划或路线图的修改不是由内置 Edit / Write 完成的就是违规，不管改动多机械、事后的 diff 多干净；发现已经用了脚本就用 `git diff` 逐行核对改动范围并在日志里如实记录（2026-12-18）
- 08 — [编号在服务里是数值，每条写入路径都要在真实数据库上跑过](08-ids-are-numbers-and-every-write-runs-on-a-real-database.md)：模型里是字符串、列是 bigint 的 SQL 绑定是缺陷，纯单元测试拦不住；服务里的编号用 long / Long，每条写入或按编号关联的查询都有隔离 PostgreSQL 或真实 Doris 上的用例，发现一处就按同一写法扫全部新代码，再出现一次提升为检查脚本（2026-12-19）
