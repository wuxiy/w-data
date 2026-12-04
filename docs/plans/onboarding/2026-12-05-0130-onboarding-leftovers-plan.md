---
status: active
mission: onboarding
work-item: M1-WI11
verify: [doc-timeliness, doc-references, doc-garbled, placeholder-scan, context-paths]
---

# 2026-12-05-0130-onboarding-leftovers-plan onboarding 收尾：跨计划遗留修正与首条经验记录

> Source: `docs/roadmaps/onboarding-roadmap.md` 的 M1-WI11（承接三份 onboarding 计划闭环审计的遗留发现：计划 B 审计的记录评估，以及计划 C 审计 `## Closure` 回执中列出的两条 P2 与两条 P3；其关于功能清单基础底座行的一条经协调者对照文件核实与实际内容不符，不采纳）
> Related: `docs/plans/onboarding/2026-12-04-2120-legacy-docs-migration-plan.md`、`docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`、`docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`（三者均已闭环接受；本计划只做它们各自 Non-Goals 禁止越界修改的小幅事实修正）

## Current Baseline

- 三份 onboarding 计划已执行并通过独立闭环审计；`node tools/plan-status.mjs --list` 显示三者 `deliveryReady=true`；onboarding 路线图 10/11。
- 计划 C 的闭环审计（已接受，无 P0 / P1）留下需要承接方的两条 P2 与几条 P3，均已登记为 M1-WI11：
  - `docs/context/project-context.md` Verification Commands 表的 `E2E / integration tests` 行仍以“未在 onboarding 中执行”开头，而计划 C 已在系统 Chrome 下运行两条套件并各通过 3 项（见 `docs/logs/2026/12-05.md`）。
  - `docs/guides/runtime-environment.md` 第 73–78 行沿用迁移前文档的 `corepack pnpm …`（4 处）；本机 `corepack pnpm` 不可用（缓存缺少 12.9.1），在 `apps/web` 内直接执行 `pnpm` 会按 `packageManager` 自动切换到 12.9.1（见 `docs/input/project-scan.md` 与 `project-context.md` 的工具链注意事项）。
  - `AGENTS.md` Documentation Map 的技能行仍含模板措辞 “(+ your shelf)”，而本仓库未安装额外技能货架。
  - `docs/roadmaps/qdata-migration-roadmap.md` 依赖图前的说明写“图中只画硬依赖”，但 M1 → M2、M3 → M4 是没有 `deps:` 来源的推进顺序边（M2 → M3、M4 → M5 则有 `deps:` 来源）。
  - 计划 C 审计的一条 P3（称 `feature-inventory.md` 基础管理底座一行标为“已支持但有已知限制”）与文件实际内容不符：该行标为“已支持”、说明列指向 M1-WI4，消息连接另有一行标为“已支持但有已知限制”并指向 M1-WI3——表内自洽，不改。
- 计划 A 的审计把“临时索引运行乱码检查”判为一次性细节、暂不写 lesson；计划 B、C 的执行与审计重复遇到同一模式，计划 C 的审计据此认定已满足 lesson 的写入条件（`docs/guides/lesson-writing.md`：错误判断曾显得合理、存在可泛化的判定规则、有决定性证据、未来会话会再次遇到）。
- `docs/lessons/` 目前只有说明文件；`docs/index.md` Directory Roles 写“`docs/audits/`、`docs/bugs/`、`docs/lessons/` 目前只有说明文件，尚无记录”；`project-context.md` 的 Optional Layers 中 `docs/lessons/` 未勾选。

## Goals

- 四处遗留陈述与当前事实一致，且不引入新的重复或历史叙述。
- `docs/lessons/` 有第一条编号经验记录并被索引；`docs/index.md` 与 `project-context.md` 对 `docs/lessons/` 的描述随之更新。
- 五个验证键对全部活跃文档通过。

## Non-Goals

- 不改动上述五个文件之外的其他 owner doc 内容；不改产品代码、测试、依赖；不改 `tools/`（是否给乱码检查加封装脚本或在钩子中启用 `--blocking` 由人决定，lesson 中只给出提升建议）。
- 不处理安装器留下的空目录 `docs/plans/standalone/`、`docs/audits/2026/`（Git 不跟踪空目录，无害）。
- 不提交、不推送、不暂存 Git（真实索引保持为空；乱码检查只用临时索引）。

## Task Route

- Type: `documentation-only change`（onboarding 闭环审计遗留的事实修正）
- Owner Docs: `docs/guides/log-writing.md`、`docs/guides/lesson-writing.md`、`docs/context/project-context.md`、`docs/input/project-scan.md`、`docs/logs/2026/12-05.md`
- Skill Selection Basis: 闭环审计参考 `common/closure-audit-prompt.md`；计划评审 / 闭环审计使用 `common/plan-audit-prompt.md`、`common/closure-audit-prompt.md`。

## Infrastructure And Config Prereqs

- 本机 Node 可用；无其他依赖。执行位置：主检出目录。

## 验证键定义

以下命令均在仓库根执行；`## Verification` 中的每个 `pass` 行只在该键的命令真实运行并 exit=0 之后写入。

```bash
# doc-timeliness
node tools/check-doc-timeliness.mjs

# doc-references（把默认不扫描的入口文件也纳入）
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md" node tools/check-doc-references.mjs

# doc-garbled（临时索引让工具看到工作区里的全部文档，真实 Git 索引不动；--blocking 使“Likely garbled > 0”判为失败）
mkdir -p _tmp && rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking

# placeholder-scan
node docs/plans/onboarding/check-placeholders.mjs AGENTS.md README.md docs/index.md docs/context docs/architecture docs/design docs/requirements docs/roadmaps/README.md docs/guides/runtime-environment.md docs/guides/README.md docs/input/project-scan.md docs/lessons

# context-paths
node docs/plans/onboarding/check-context-paths.mjs AGENTS.md docs/index.md docs/context/project-context.md docs/guides/runtime-environment.md docs/lessons/README.md docs/lessons/01-garbled-check-exit-zero-is-not-proof.md
```

## Phase 1 — 跨计划遗留修正与首条经验记录

Targets: `docs/context/project-context.md`, `docs/guides/runtime-environment.md`, `AGENTS.md`, `docs/roadmaps/qdata-migration-roadmap.md`, `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`, `docs/lessons/README.md`, `docs/index.md`
Skill: `none`

- [x] Fix: `docs/context/project-context.md`——`E2E / integration tests` 行改为如实陈述：两条前端套件已在系统 Chrome（经 `WDATA_E2E_BROWSER` 指定）下运行并各通过 3 项（实测 exit=0），命令原样保留；同一行注明“两条套件存在间歇性失败，见 `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6”，后端集成测试的环境变量说明不变。`Run app locally` 行保留“未执行”的事实，但把“未在 onboarding 中执行”改为不依赖 onboarding 这个时间指向的表述（如“未执行验证——需先按 … 准备 …”）。表格单元格里不写日期。
- [x] Proof: 编辑任何目标文件之前，先把 `AGENTS.md` 与 `docs/roadmaps/qdata-migration-roadmap.md` 原样复制到 `_tmp/baseline-agents.md` 与 `_tmp/baseline-qdata-roadmap.md`（两个文件都未被 Git 跟踪，没有其他基线可用于逐字节比对）。
- [x] Fix: `docs/guides/runtime-environment.md`——把 4 处 `corepack pnpm …` 改为 `pnpm …`，并在该节开头加一句：“以下命令在 `apps/web` 内执行，先确认 `pnpm --version` 输出 `12.9.1`（等于 `package.json` 的 `packageManager`）；版本要求与本机工具链的注意事项见 `docs/context/project-context.md`。”不在此重复“本机 corepack 不可用”这一机器相关事实。
- [x] Fix: `AGENTS.md` Documentation Map 技能行删去字面量 “(+ your shelf)”，其余不变；Hard Rules 1–14 与六个章节标题逐字节不动。
- [x] Fix: `docs/roadmaps/qdata-migration-roadmap.md` 依赖图前的说明改为：“里程碑顺序即推进优先级；M1 → M2、M3 → M4 仅为推进顺序，其余连线均来自工作项 `deps:` 标注的硬依赖。”不改 Mermaid、任何工作项文字与复选框。
- [x] Add: 新建 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`，按 `docs/guides/lesson-writing.md` 的紧凑体例写四个小节（`## 场景`、`## 根因`、`## 正确做法`、`## 判定规则`），另附两个附加小节 `## 预防清单` 与 `## 相关文件`；文首一行 `> Date:` 写执行当日日期；中文，内容限定为：
  - 场景：onboarding 的三份计划都把 `node tools/check-docs-garbled.mjs` 当作验证键。该工具默认是诊断模式（发现疑似乱码也 exit=0），而且只枚举 `git ls-files docs`——未提交的骨架完全不在扫描范围内（当时仅 15 个文件被扫描）；用 `mv` 移动已跟踪文件后直接运行会因文件不存在而崩溃。三份计划先后改成“临时索引 + `--blocking`”才得到有意义的 exit=0（扫描 87–89 个文件）。
  - 根因：把“exit=0”直接等同于“检查通过”，没有核对工具在当前模式下的退出语义与枚举范围。
  - 正确做法：作为门槛运行时加 `--blocking`；工作区与索引不一致（未提交的移动或新增）时，用 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs` 建临时索引，再以同一个 `GIT_INDEX_FILE` 运行检查，并用 `git diff --cached --name-only` 确认真实索引未被触碰；读输出里的 `Scanned N docs files`，确认 N 覆盖本次变更涉及的全部文档。
  - 判定规则：任何检查脚本的 exit=0 只有在同时满足 (a) 当前模式会把发现判为失败、(b) 被扫描的文件集合覆盖本次变更的全部文件 时，才算验证证据。
  - 预防清单：把新验证键绑定到命令前，先用一个人为制造的反例（如在临时文档里放入替换字符 U+FFFD）确认命令会 exit≠0；在输出中核对扫描数量；保持真实索引为空。注明：该模式已在三份计划中重复出现，按提升阶梯已到“可提升为检查脚本”一级；是否在 `tools/` 增加封装脚本或在 pre-commit 钩子中启用 `--blocking` 涉及修改模板自带工具与钩子，由人决定（见本计划 `## Deferred But Adjudicated`）。
  - 相关文件：`tools/check-docs-garbled.mjs`、三份 onboarding 计划的“验证键定义”。
- [x] Add: 在 `docs/lessons/README.md` 末尾增加 `## Index` 一节，写一行索引：编号、链接、一句话规则（“检查脚本的 exit=0 只有在失败会被判为失败、且扫描范围覆盖全部变更文件时才是证据”）、日期写执行当日。
- [x] Fix: `docs/index.md` Directory Roles 中“`docs/audits/`、`docs/bugs/`、`docs/lessons/` - 目前只有说明文件，尚无记录”改为“`docs/lessons/` - 编号的持久经验记录”，并另起一行写“`docs/audits/`、`docs/bugs/` - 目前只有说明文件，尚无记录”（不写条数，避免很快过时）；`docs/context/project-context.md` Optional Layers 把 `docs/lessons/` 勾选为已维护。

Exit Criteria:

- [x] 四处遗留陈述与 `docs/logs/2026/12-05.md`、`docs/input/project-scan.md` 记录的事实一致；`AGENTS.md` 与迁移路线图分别与编辑前复制到 `_tmp/` 的基线用 `diff` 比对，除指定的那一处外无差异；`node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` 仍为 `7/34 done`。
- [x] lesson 文件含紧凑体例的四个小节与两个附加小节，并被 `docs/lessons/README.md` 的 `## Index` 索引。
- [x] No owner-doc update required beyond the files listed in Targets。

## Phase 2 — 验证与日志

Targets: `docs/logs/2026/12-05.md`, `docs/plans/onboarding/2026-12-05-0130-onboarding-leftovers-plan.md`
Skill: `none`

- [x] Proof: 在仓库根依次运行“验证键定义”中的五条命令并记录退出码（键名与命令一一对应）；再运行 `node tools/plan-status.mjs --check docs/plans/onboarding/2026-12-05-0130-onboarding-leftovers-plan.md`，除“等待闭环审计”类提示外不得有结构错误；`git diff --cached --name-only` 为空。
- [x] Add: 在 `docs/logs/2026/12-05.md` 顶部 `### 2026-12-05` 小节追加（日志只追加，不改写已有条目）：`AI decision:` 一条（按三份计划闭环审计的记录评估写入 lesson 01；跨计划遗留由 M1-WI11 一次性修正，不各自重开已闭环的计划）；`AI decision:` 一条更正——本文件靠下的一条 AI decision 称功能清单把“基础管理底座”记为“已支持但有已知限制”，实际 `docs/design/feature-inventory.md` 中该行为“已支持”（未验证边界指向 M1-WI4），消息实时连接单独一行标为“已支持但有已知限制”（M1-WI3），以文件为准；`Verification:` 一条（本计划五个验证键的退出码与扫描数量；不重复计划回执里逐键的明细）。

Exit Criteria:

- [x] 五个验证键全部 exit=0 并已写入本计划 `## Verification`。
- [x] `docs/logs/` updated。

## Execution

- Executor: s-c-exec-01

## Draft Review Record

会话标识说明：`s-<计划>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。本计划体量很小，复用计划 `2026-12-04-2130-age-product-baseline-and-routing-plan.md` 的三个独立会话作为评审者、执行者与审计者（三者互不相同）。

- dispatch review #review-r1-20261205-2026-12-05-0130-onboarding-leftovers-plan-1-5e7a3c9b to s-c-review-01
- 2026-12-05：iteration 1，共识 pass #review-r1-20261205-2026-12-05-0130-onboarding-leftovers-plan-1-5e7a3c9b
  独立评审（只读）通过，无 P0 / P1，给出三条已采纳的 P2 与若干 P3 措辞项：日志中一条 AI decision 与功能清单文件不一致，需在 Phase 2 追加更正（日志只追加）；“逐字节不变”的 Exit Criteria 在两个文件均未被 Git 跟踪时没有基线，改为编辑前复制到 `_tmp/` 再 `diff`，并补路线图 7/34 的结构检查；运行指南不应重复 `project-context.md` 已有的“本机 corepack 不可用”这一机器相关事实，改为链接；依赖图说明精确到 M1 → M2、M3 → M4 两条顺序边；字面量 `(+ your shelf)` 以文件为准；索引不写条数；路径脚本纳入 lesson 文件本身；脚本化的提升建议登记到 `## Deferred But Adjudicated`。评审同时确认：四处修正对照真实文件成立，lesson 01 满足 `docs/guides/lesson-writing.md` 的写入门槛，八个文件超过“>5 文件”的规划触发条件因而必须走计划，复用计划 2130 的三个互不相同的会话作为评审 / 执行 / 审计可以接受。

## Verification

- pass doc-timeliness exec-d-20261205 exit=0
- pass doc-references exec-d-20261205 exit=0
- pass doc-garbled exec-d-20261205 exit=0
- pass placeholder-scan exec-d-20261205 exit=0
- pass context-paths exec-d-20261205 exit=0

## Closure

- dispatch audit #audit-d1-20261205-2026-12-05-0130-onboarding-leftovers-plan-1-b6d2f8a4 to s-c-audit-01
- accepted #audit-d1-20261205-2026-12-05-0130-onboarding-leftovers-plan-1-b6d2f8a4: 独立闭环审计接受——审计者区别于评审者与执行者，只读复跑五个验证键全部 exit=0（timeliness 62 docs、references 71 docs、garbled 91 docs 0 likely、placeholder 33 docs、context-paths 6 docs），真实 Git 索引前后均为空。
  审计依据：无 P0 / P1 / P2。四处修正逐一对照文件成立——E2E 行如实陈述两条套件已运行且各通过 3 项并保留间歇性失败提示，表格单元格内无日期；运行指南已无 `corepack` 且新增句只链接不重复机器相关事实；`AGENTS.md` 与迁移路线图各自与编辑前基线比对只有指定的一行不同（Hard Rules 1–14、六个章节标题、Mermaid 与 34 个工作项逐字节不变，7 勾 / 27 未勾）；依赖图说明与实际 `deps:` 标注完全吻合（其余六条边各有来源，无遗漏的跨里程碑依赖）；lesson 01 满足写入门槛与紧凑体例，四项事实陈述经工具源码核实（钩子第 43 行未带 `--blocking`、第 236 行未加保护的 `readFile` 解释了移动文件后的崩溃）；日志更正条目的指代与位置属实；整树前后快照只有九个目标文件发生变化。
  遗留发现（均为 P3，无需承接方）：审计者承认其在计划 2130 闭环审计中关于功能清单基础底座行的一条发现与文件不符，本计划未采纳是正确的；日志同一天内条目顺序新旧交错（只追加规则成立）；`## Deferred But Adjudicated` 中“人工决定是否修改模板工具”这一重开条件循环表述——该问题改在路线图完成汇报中直接提请人工决定，重开事件以“下次升级 AGE 模板时一并评估”为准。
  记录评估：不写 bug note；无新增 lesson（lesson 01 即本计划的交付物）。onboarding 路线图随 M1-WI11 勾选而 11/11 完成，完成总结记入当日日志。

## Deferred But Adjudicated

### 乱码检查门槛的脚本化

- Classification: `optimization candidate`
- Why Not Blocking Closure: lesson 01 已记录判定规则与临时索引做法，本计划的五个验证键均按该做法运行并通过。是否在 `tools/` 增加封装脚本、或在 `.githooks/pre-commit` 中为 `check-docs-garbled.mjs` 启用 `--blocking`，涉及修改模板自带的工具与钩子，属人工决定；现状是该钩子以诊断模式运行这项检查，不会因疑似乱码而拦截提交。
- Successor Required: `yes`（重开事件：人工决定是否修改模板工具，或下次升级 AGE 模板时一并评估）
