> Date: 2026-12-05

# 检查脚本的 exit=0 不等于检查通过

## 场景

onboarding 的三份计划都把 `node tools/check-docs-garbled.mjs` 当作验证键。该工具默认是诊断模式（发现疑似乱码也 exit=0），而且只枚举 `git ls-files docs`——未提交的骨架完全不在扫描范围内（当时仅 15 个文件被扫描）；用 `mv` 移动已跟踪文件后直接运行会因文件不存在而崩溃。三份计划先后改成“临时索引 + `--blocking`”才得到有意义的 exit=0（扫描 87–89 个文件）。

## 根因

把“exit=0”直接等同于“检查通过”，没有核对工具在当前模式下的退出语义与枚举范围。

## 正确做法

- 作为门槛运行时加 `--blocking`。
- 工作区与索引不一致（未提交的移动或新增）时，用 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs` 建临时索引，再以同一个 `GIT_INDEX_FILE` 运行检查，并用 `git diff --cached --name-only` 确认真实索引未被触碰。
- 读输出里的 `Scanned N docs files`，确认 N 覆盖本次变更涉及的全部文档。

## 判定规则

任何检查脚本的 exit=0 只有在同时满足以下两点时，才算验证证据：

- (a) 当前模式会把发现判为失败；
- (b) 被扫描的文件集合覆盖本次变更的全部文件。

## 预防清单

- 把新验证键绑定到命令前，先用一个人为制造的反例（如在临时文档里放入替换字符 U+FFFD）确认命令会 exit≠0。
- 在输出中核对扫描数量。
- 保持真实索引为空。

该模式已在三份计划中重复出现，按提升阶梯已到‘可提升为检查脚本’一级并已提升：本仓库的 `.githooks/pre-commit` 以 `--blocking` 运行 `tools/check-docs-garbled.mjs`（项目所有者决定；该钩子是模板自带的文件，这处相对模板的本地改动在升级模板时需要保留）。已知误报：判定是累加计分的启发式，一个文件中累计出现多个非汉字的非 ASCII 字母（如带重音的拉丁字母、希腊字母、假名）或零宽字符就会达到拒绝阈值。被拒绝时先看 `_tmp/docs-garbled-check` 下的报告确认是否误报——是误报就改写该处文本（例如换成 ASCII 写法），不要绕过钩子。

## 相关文件

- `tools/check-docs-garbled.mjs`
- 三份 onboarding 计划的“验证键定义”：`docs/plans/onboarding/2026-12-04-2120-legacy-docs-migration-plan.md`、`docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`、`docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`
