---
status: active
mission: onboarding
work-item: M1-WI12
verify: [doc-timeliness, doc-references, doc-garbled, placeholder-scan, context-paths, hook-gate, roadmap-structure]
---

# 2026-12-05-0215-owner-decisions-plan 落实 onboarding 复核后的所有者决定

> Source: 项目所有者对 onboarding 结果的复核决定（记录于 `docs/logs/2026/12-05.md` 的 `User decision:` 条目）；`docs/roadmaps/onboarding-roadmap.md` 的 M1-WI12
> Related: `docs/plans/onboarding/2026-12-05-0130-onboarding-leftovers-plan.md`（其 `## Deferred But Adjudicated` 中的“乱码检查门槛脚本化”由本计划承接——所有者已决定启用钩子的 `--blocking`）

## Current Baseline

- onboarding 已交付并提交（提交 `2122089`，四份计划均经独立闭环审计接受）；工作区干净。已入库的文档可在真实索引上直接被 `tools/check-docs-garbled.mjs` 扫描；尚未入库的新文件（如本计划文件）仍需临时索引才能被扫描。
- 所有者复核后的五项决定：提交（已完成）；`Documentation freshness` 保持 `partially stale`；确认 `docs/context/ai-autonomy-policy.md` 的受保护区域表；为 `project` 与 `scheduler` 两包的耦合立解耦工作项；pre-commit 钩子的乱码检查改为 `--blocking`。
- 尚未落实的决定对应的现状（行号以起草时为准）：
  - `.githooks/pre-commit` 第 43 行以诊断模式运行 `node tools/check-docs-garbled.mjs`，第 12 行的注释写的是“encoding-garbled text detection”。协调者用临时索引做过反例对照：同一个含乱码的探针文件，`check-docs-garbled.mjs --blocking` exit=1（Likely garbled: 1），而现有钩子 exit=0——即目前疑似乱码不会拦截提交。
  - `docs/roadmaps/qdata-migration-roadmap.md` 的 M3 块里没有解耦工作项；`WI13`（DS 远端删除、历史 code 认领、重新核验闭环）会在同一耦合上继续扩展。
  - `docs/architecture/module-boundaries.md` 第 33–38 行是“待人工裁决”一节，末条写“由人工二选一”。
  - `docs/context/ai-autonomy-policy.md` 第 63 行写“待人工确认……在人工确认之前……不得被当作放宽自主度的依据”。
  - `docs/context/project-context.md` 第 29 行写“待人工确认后改为 `fresh`”。
  - `docs/roadmaps/onboarding-roadmap.md` Current Baseline 第三条写“two statements wait for human confirmation”。
  - `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 第 32 行写“是否……在 pre-commit 钩子中启用 `--blocking`……由人决定”。
- 路线图编号约定：工作项编号全文件唯一且不复用，不因插入新项而重排既有编号（既有编号已被日志、计划与 owner doc 引用）。

## Goals

- 五项决定（除已完成的提交外）在各承载文件中表述为当前事实，互相一致，不再有“待人工确认 / 待裁决”的残留。
- pre-commit 钩子在出现疑似乱码文档时确实拒绝提交，并以反例对照证明；文档干净时照常通过。
- 七个验证键对全部活跃文档与钩子通过。

## Non-Goals

- 不修改模板自带的 `tools/check-docs-garbled.mjs` 及其他 `tools/`、`.agents/`、`docs/skills/`、`docs/guides/` 文件；不新增封装脚本。
- 不改动任何产品代码；解耦本身由新立的路线图工作项承载，不在本计划实施。
- 不重排迁移路线图的既有工作项编号，不改动其复选框状态；除 Current Baseline 那一条外不改 onboarding 路线图。
- 不提交 Git（本计划的提交由协调者在闭环接受后完成）。

## Task Route

- Type: `documentation-only change`（把所有者的明确决定落到承载文件）+ 一处本地钩子脚本的开关变更
- Owner Docs: `docs/context/project-context.md`、`docs/context/ai-autonomy-policy.md`、`docs/architecture/module-boundaries.md`、`docs/guides/roadmap-authoring.md`、`docs/guides/lesson-writing.md`、`docs/guides/log-writing.md`
- Skill Selection Basis: 闭环审计参考 `common/closure-audit-prompt.md`；计划评审 / 闭环审计使用 `common/plan-audit-prompt.md`、`common/closure-audit-prompt.md`。

## Infrastructure And Config Prereqs

- 本机 Node 与 Git 可用；`.githooks/pre-commit` 已通过 `core.hooksPath` 启用。执行位置：主检出目录，工作区自提交 `2122089` 起干净。

## 验证键定义

以下命令均在仓库根执行；`## Verification` 中的每个 `pass` 行只在该键的命令真实运行并 exit=0 之后写入。

```bash
# doc-timeliness
node tools/check-doc-timeliness.mjs

# doc-references（把默认不扫描的入口文件也纳入）
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md" node tools/check-doc-references.mjs

# doc-garbled（临时索引副本：覆盖尚未入库的本计划文件，真实索引不动；以 blocking 模式运行）
cp .git/index _tmp/garbled-check.index \
  && GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" git add -A -- docs \
  && { GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" node tools/check-docs-garbled.mjs --blocking; rc=$?; } \
  ; rm -f _tmp/garbled-check.index; [ "$rc" -eq 0 ]

# placeholder-scan
node docs/plans/onboarding/check-placeholders.mjs AGENTS.md README.md docs/index.md docs/context docs/architecture docs/design docs/requirements docs/roadmaps/README.md docs/guides/runtime-environment.md docs/guides/README.md docs/input/project-scan.md docs/lessons

# context-paths
node docs/plans/onboarding/check-context-paths.mjs AGENTS.md docs/index.md docs/context/project-context.md docs/context/ai-autonomy-policy.md docs/architecture/module-boundaries.md docs/lessons/README.md docs/lessons/01-garbled-check-exit-zero-is-not-proof.md

# hook-gate（反例对照：含乱码的探针文件只进临时索引，钩子必须拒绝；真实索引与工作区不受影响。探针内容已由协调者验证会被判为 Likely garbled）
cp .git/index _tmp/hook-probe.index \
  && printf '# probe\n\nmojibake: \xc3\x83\xc2\xa9\xc3\xa2\xc2\xac\xc3\x83\xc2\xa8\nreplacement: x\xef\xbf\xbdy\n\n\xc3\xa5\xc2\xa4\xc2\xa7\xc3\xa9\xc2\xba\xc2\xa8\xc3\xa7\xc2\xb4\xc2\xc3\xc2\xa5\n' > docs/zz-garbled-probe.md \
  && GIT_INDEX_FILE="$PWD/_tmp/hook-probe.index" git add docs/zz-garbled-probe.md \
  && { GIT_INDEX_FILE="$PWD/_tmp/hook-probe.index" bash .githooks/pre-commit > _tmp/hook-probe.log 2>&1; rc=$?; } \
  ; rm -f docs/zz-garbled-probe.md _tmp/hook-probe.index \
  ; grep -q "pre-commit\]\[garbled\] DENY" _tmp/hook-probe.log && [ "$rc" -ne 0 ] \
    && [ -z "$(git status --porcelain -- docs/zz-garbled-probe.md)" ] && echo "hook-gate ok: hook exit=$rc"

# roadmap-structure
node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md
```

## Phase 1 — 把决定写成当前事实

Targets: `.githooks/pre-commit`, `docs/roadmaps/qdata-migration-roadmap.md`, `docs/architecture/module-boundaries.md`, `docs/context/ai-autonomy-policy.md`, `docs/context/project-context.md`, `docs/roadmaps/onboarding-roadmap.md`, `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`
Skill: `none`

- [x] Proof: 改动钩子之前，先运行一次“验证键定义”中的 `hook-gate` 命令作为改前对照——此时门槛尚未关闭，命令应 exit≠0 且不打印 `hook-gate ok`；把实际退出码写进执行记录。
- [x] Fix: `.githooks/pre-commit`——第 43 行改为 `node tools/check-docs-garbled.mjs --blocking`，其上一行加一句注释说明“blocking 模式：疑似乱码的文档拒绝提交（模板默认是诊断模式）”；第 12 行注释补上 blocking 字样。node 缺失时整体跳过的 fail-open 行为与其余逻辑不动。
- [x] Fix: `docs/roadmaps/qdata-migration-roadmap.md`——在 M3 块 `WI12` 之后、`WI13` 之前新增一行未勾选工作项，并把 `WI13` 一行的行尾元数据补上对它的依赖；两行的字面内容如下（原样写入，不要带回转义反斜杠以外的任何改动）：

```md
- [ ] WI35 解耦 `project` 与 `scheduler`：两个包不再直接读写对方领域内的表，项目模型中的调度关联状态（`schedulerStatus`、`schedulerCanRecheck`）改经明确契约暴露 (Owner: `docs/architecture/module-boundaries.md`)
```

```md
- [ ] WI13 DS 已关联项目的远端删除、历史 code 认领与重新核验闭环 (Owner: `docs/design/project-management.md`; deps: WI35)
```

  编号取全文件最大值加一（35），位置放在 `WI13` 之前并让 `WI13` 依赖它，因为 `WI13` 在同一耦合上继续扩展，解耦应先于它；其余工作项、编号与复选框一律不动。`## Current Baseline` 的“已知未修复”一条末尾补上“`project` 与 `scheduler` 两包互相直接读写对方领域内的表（WI35）”。
- [x] Fix: `docs/architecture/module-boundaries.md`——第 33 行标题改为“### 登记在册的偏离：调度关联状态与目标规则的关系”；“存在张力的部分”一条结尾的“没有人工结论”改为“是下述工作项要消除的偏离”；“处置”一条改为：“本偏离由 `docs/roadmaps/qdata-migration-roadmap.md` 的 M3-WI35 承接解耦（排在 WI13 之前）。在该工作项完成之前，涉及这两个包或 `wdata_scheduler_project` 的改动按 `docs/context/ai-autonomy-policy.md` 的受保护区域处理；本节对现状的描述在解耦落地并由其交付计划更新之前保持有效。AI 不自行改代码。”删去“由人工二选一”的表述。
- [x] Fix: `docs/context/ai-autonomy-policy.md`——第 63 行的引用块改为：“本表经项目所有者确认。对任何存疑项按更严格一档执行；放宽任何条目，或把 `plan-first` / `ask first` 改为更宽松的级别，都需要新的人工确认。”表格内容不动。
- [x] Fix: `docs/context/project-context.md`——第 29 行的引用块改为：“项目所有者决定保持 `partially stale`：仍须按切片核实其需求、owner doc、codebase-map 路由与涉及代码是否为 fresh；改为 `fresh` 只能由人工进行，AI 不得自行标记。”`Documentation freshness: partially stale` 一行与其余内容不动。
- [x] Fix: `docs/roadmaps/onboarding-roadmap.md`——Current Baseline 第三条改为：“owner decisions are recorded in `docs/logs/2026/12-05.md`: `Documentation freshness` stays `partially stale` and the Protected Areas table is confirmed (see `docs/context/`)”。不触碰任何复选框（M1-WI12 的勾选属于闭环步骤）。
- [x] Fix: `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`——第 32 行改为：“该模式已在三份计划中重复出现，按提升阶梯已到‘可提升为检查脚本’一级并已提升：本仓库的 `.githooks/pre-commit` 以 `--blocking` 运行 `tools/check-docs-garbled.mjs`（项目所有者决定；该钩子是模板自带的文件，这处相对模板的本地改动在升级模板时需要保留）。已知误报：判定是累加计分的启发式，一个文件中累计出现多个非汉字的非 ASCII 字母（如带重音的拉丁字母、希腊字母、假名）或零宽字符就会达到拒绝阈值。被拒绝时先看 `_tmp/docs-garbled-check` 下的报告确认是否误报——是误报就改写该处文本（例如换成 ASCII 写法），不要绕过钩子。”其余小节不动。

Exit Criteria:

- [x] 七个目标文件中不再有“待人工确认”“待裁决”“由人工二选一”“wait for human confirmation”“由人决定”这类表述（`grep` 结果为空）；每处改动与 `docs/logs/2026/12-05.md` 顶部的 `User decision:` 条目一一对应。
- [x] 迁移路线图的工作项数量为 35，编号无重复，勾选状态仍为 7 个，`WI13` 的行尾元数据含 `deps: WI35`。
- [x] No owner-doc update required beyond the files listed in Targets。

## Phase 2 — 验证与日志

Targets: `docs/logs/2026/12-05.md`, `docs/plans/onboarding/2026-12-05-0215-owner-decisions-plan.md`
Skill: `none`

- [x] Proof: 在仓库根依次运行“验证键定义”中的七条命令并记录退出码（键名与命令一一对应；`hook-gate` 须打印 `hook-gate ok`，`roadmap-structure` 须显示 `work items: 7/35 done`）；随后在真实索引上直接运行 `bash .githooks/pre-commit`，exit=0；`git diff --cached --name-only` 为空（钩子改动将在协调者提交时首次在真实提交上生效）。
- [x] Add: 在 `docs/logs/2026/12-05.md` 顶部 `### 2026-12-05` 小节追加（`User decision:` 与交付形式的 `AI decision:` 已由协调者写在前面，不重复）：`AI decision:` 一条——WI35 取全文件最大编号加一、排在 WI13 之前并让 WI13 依赖它，不重排既有编号；`AI decision:` 一条——blocking 模式的乱码检查是累加计分的启发式，带重音的拉丁字母、希腊字母、假名、零宽字符累计到阈值会误报并拒绝提交（评审实测四个合法样例被拒）；处理约定是先看报告确认误报、改写文本，不绕过钩子；`Verification:` 一条——本计划七个验证键的退出码，以及钩子反例对照的改前 / 改后退出码。

Exit Criteria:

- [x] 七个验证键全部 exit=0 并已写入本计划 `## Verification`。
- [x] `docs/logs/` updated。

## Draft Review Record

会话标识说明：`s-<计划>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。本计划体量很小，复用计划 `2026-12-04-2130-age-product-baseline-and-routing-plan.md` 的三个独立会话作为评审者、执行者与审计者（三者互不相同）。

- dispatch review #review-r1-20261205-2026-12-05-0215-owner-decisions-plan-1-c4d8e0a2 to s-c-review-01
- 2026-12-05：iteration 1，共识 pass #review-r1-20261205-2026-12-05-0215-owner-decisions-plan-1-c4d8e0a2
  独立评审（只读）通过，无 P0 / P1，给出两条已采纳的 P2 与若干 P3：`doc-garbled` 直接在真实索引上运行会漏掉尚未入库的本计划文件，改为临时索引副本；blocking 模式的乱码检查对合法文本有误报（评审在一次性沙箱中实测：四个带重音拉丁字母、六个希腊字母、五个假名、两个零宽连接符的样例被拒，计分累加），须把该已知误报与处理约定写进经验记录与日志并告知所有者；WI35 的字面量放进围栏以免回转义反斜杠被原样写入；增加改前的钩子对照；onboarding 路线图的计划映射行补上 WI12（协调者已改）；所有者原话先记入日志（协调者已写）；project-context 的说明去掉过去时叙述；经验记录注明钩子是模板文件的本地改动；WI13 显式依赖 WI35。评审同时确认：受保护区域确认后的措辞仍禁止 AI 自行放宽、freshness 语义不变、module-boundaries 改写为现在时、钩子只变开关且 fail-open 保留、WI35 编号与里程碑归属合规、八文件应走计划。

## Execution

- Executor: s-c-exec-01

## Verification

- pass doc-timeliness exec-e-20261205 exit=0
- pass doc-references exec-e-20261205 exit=0
- pass doc-garbled exec-e-20261205 exit=0
- pass placeholder-scan exec-e-20261205 exit=0
- pass context-paths exec-e-20261205 exit=0
- pass hook-gate exec-e-20261205 exit=0
- pass roadmap-structure exec-e-20261205 exit=0

## Closure

- dispatch audit #audit-e1-20261205-2026-12-05-0215-owner-decisions-plan-1-d9f3b7c1 to s-c-audit-01
- accepted #audit-e1-20261205-2026-12-05-0215-owner-decisions-plan-1-d9f3b7c1: 独立闭环审计接受——审计者区别于评审者与执行者，只读复跑七个验证键全部 exit=0（timeliness 62 docs、references 71 docs、garbled 92 docs 0 likely、placeholder 33 docs、context-paths 7 docs、hook-gate 打印 `hook-gate ok: hook exit=1`、roadmap 7/35），真实索引上直接运行钩子 exit=0，真实 Git 索引前后均为空。
  审计依据：无 P0 / P1 / P2。钩子只变一条命令与两行注释，fail-open 段与 HEAD 逐字节一致；迁移路线图恰好新增一行（WI35）并修改一行（WI13 增加 `deps: WI35`），其余工作项、编号、复选框与 Mermaid 逐字节不变，35 个编号唯一、7 勾 / 28 未勾，WI35 的编号与位置符合 roadmap-authoring；五份 owner doc 的改写与计划文本一致、均为现在时，受保护区域确认后的措辞仍要求新的人工确认才能放宽，freshness 保持 `partially stale` 且 AI 仍不得自行标为 fresh；反例对照属实（探针只进索引副本，得 43 分，钩子打印 DENY 并 exit=1），干净路径通过，无残留；日志只追加三条决策 / 验证条目。审计确认改动未超出所有者决定的范围，除一处排序判断（WI13 依赖 WI35，依据是两包在代码中互相写对方的表）属协调者的规划判断，需向所有者确认。
  遗留发现（均为 P3，无需承接方）：blocking 模式的误报范围须在完成汇报中告知所有者（审计者实测一句含四个带重音拉丁字母的普通人名与词语组成的句子得 8 分被拒；协调者在本回执注释里原样引用该例句后，本文件即被同一门槛判为疑似乱码，已改为不含重音字母的转述）；WI13 对 WI35 的依赖请所有者确认；`AGENTS.md` Verification Baseline 仍以诊断形式列出乱码检查命令，下一次编辑时加上 `--blocking`（协调者随即以单行无计划修正处理）；`## Deferred But Adjudicated` 的重开事件措辞过窄（每份计划自己的新文件在交付前都未被跟踪，本计划即用到了索引副本）。
  记录评估：不写 bug note；无新增 lesson（lesson 01 已补入误报知识）。onboarding 路线图随 M1-WI12 勾选再次 12/12 完成。

## Deferred But Adjudicated

### 封装脚本

- Classification: `optimization candidate`
- Why Not Blocking Closure: 所有者只决定在钩子中启用 `--blocking`；文档已全部入库，直接运行检查不再需要临时索引，封装脚本没有现成需求。
- Successor Required: `no`（重开事件：再次出现需要在未提交状态下做乱码门槛的场景时评估）
