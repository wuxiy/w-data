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

该模式已在三份计划中重复出现，按提升阶梯已到“可提升为检查脚本”一级；是否在 `tools/` 增加封装脚本或在 pre-commit 钩子中启用 `--blocking`，涉及修改模板自带的工具与钩子，由人决定（见 `docs/plans/onboarding/2026-12-05-0130-onboarding-leftovers-plan.md` 的 `## Deferred But Adjudicated`）。

## 相关文件

- `tools/check-docs-garbled.mjs`
- 三份 onboarding 计划的“验证键定义”：`docs/plans/onboarding/2026-12-04-2120-legacy-docs-migration-plan.md`、`docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`、`docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`
