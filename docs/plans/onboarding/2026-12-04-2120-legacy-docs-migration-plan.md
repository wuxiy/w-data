---
status: active
mission: onboarding
work-item: M1-WI9
verify: [doc-timeliness, doc-references, doc-garbled, placeholder-scan, legacy-paths, roadmap-structure]
---

# 2026-12-04-2120-legacy-docs-migration-plan 旧文档迁移与并行台账消解

> Source: 用户请求（2026-12-04）“按照 Attractor-Guided Engineering 模板组织项目的长期记忆……重新梳理项目的文件夹结构，删除不必要的文件”；`docs/roadmaps/onboarding-roadmap.md` 的 M1-WI9、M1-WI10（本计划一并交付）
> Related: `docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`、`docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`（两者都依赖本计划落地后的目录形状）

## Current Baseline

- `install-age.sh` 已把 AGE 骨架装入仓库根（`AGENTS.md`、`docs/context|guides|roadmaps|plans|requirements|design|architecture|audits|analysis|lessons|bugs|logs|skills/`、`.agents/skills/`、`tools/`、`.githooks/`、`.age-origin.json`、`START-HERE-after-copy.md`），全部尚未提交（`git status` 显示为未跟踪）。
- AGE 接入前的项目文档仍停留在旧布局：`docs/` 根下有 12 份 Markdown（系统架构、目标架构、架构图说明、qData 组件清单、改造初步方案、能力保留实施方案、迁移路线、迁移进度、ContiNew 底座说明、项目管理切片、数据源管理切片、DS / Zeta 验证记录），另有 `docs/baselines/`（qData 1.6.9 对照 CSV + 许可文本）、`docs/assets/`（架构图）、`docs/verification/`（2 张验证截图）和 `tasks/todo.md`（约 250 行的任务台账）。
- `docs/qdata-migration-progress.md` 与 `tasks/todo.md` 是并行状态台账，违反 `docs/guides/doc-organization.md` 的“One Fact, One Writer”；旧文档中带日期的验证记录违反规范性文档的时效性分离规则。
- 旧文档之间存在大量相对链接；仓库内指向旧路径的外部引用共 9 处：`README.md`（6，含一处无尾斜杠的 `docs/baselines` 目录名）、`THIRD_PARTY_NOTICES.md`（1）、`apps/web/AGENTS.md`（1）、`experiments/ds-zeta-observability/README.md`（1）。
- 模板残留：`docs/analysis/README.md` 的“Reviews”列出了两篇仅存在于模板仓库的分析（本仓库没有）；`docs/design/README.md` 末尾的“Domain Design Sets”只对模板源仓库有意义。
- 文档卫生工具当前全部通过（`check-doc-timeliness` 57 docs、`check-doc-references` 60 docs、`check-docs-garbled` 0 候选），但有两个陷阱：旧文档所在目录不在引用检查范围内，迁移后它们会首次被扫描；`check-docs-garbled.mjs` 只枚举 `git ls-files docs` 列出的文件（今天仅 15 个，整个未提交的 AGE 骨架都不在其中），而本路线图不提交 Git——用 `mv` 移动已跟踪文件后，索引里仍是旧路径，直接运行会因文件不存在而崩溃。因此本计划的乱码检查统一改用“临时索引”方式运行（见“验证键定义”），真实 Git 索引保持不动。
- 随计划提供两个一次性校验脚本（均在 `docs/plans/onboarding/`）：`check-context-paths.mjs`（文档中反引号内引用的仓库文件路径必须存在）与 `check-placeholders.mjs`（围栏感知的模板占位符与模板套话检查）。
- 协调者已于 2026-12-04 实测：`apps/web` 下 `pnpm check` exit=0（18 个测试文件 182 项）；`services/wdata-server` 下 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` BUILD SUCCESS（52 项，0 失败，39 项因缺少隔离库 / DS 环境变量跳过）；Playwright 两条套件（系统 Chrome 158）共 6 项存在间歇性失败（首轮 4 过 2 败，重跑可全绿）。这些事实由后续计划写入 `project-context.md`；本计划只负责把它们中“未修复问题”的部分登记为路线图工作项。

## Goals

- 仓库文档树符合 AGE 目录布局：每份旧文档要么落到其规范归属（owner doc / 路线图 / 分析记录 / 参考资料 / 日志），要么在内容被完整承接后删除。
- 规范性文档（architecture / design / requirements / guides）不再携带带日期的验证记录和历史叙述；这些内容按日期回填到 `docs/logs/2026/`。
- 工作项状态只存在于路线图复选框：`tasks/todo.md` 与 `docs/qdata-migration-progress.md` 的未完成项全部成为 `docs/roadmaps/qdata-migration-roadmap.md` 的工作项，已完成项带证据勾选。
- 信息不丢失：旧文档中的每条规则、未完成差距、验证事实、数字、提交号和边界说明都能在新目录中找到。
- 一次性脚手架文件被清理，引用检查对所有活跃文档通过。

## Non-Goals

- 不改写 owner doc 的技术内容或设计结论（只做归位、去历史、链接重锚）；填充 `docs/context/`、`docs/architecture/` 魔板文档、`docs/design/` 骨架、`docs/index.md`、`AGENTS.md` 由后续两份计划完成。
- 不修改 `docs/guides/` 中来自模板的共享方法指南（唯一例外：`docs/guides/README.md` 按其自身规则“新增指南须在同一变更中登记索引行”新增一行）、`tools/`、`.agents/skills/`、`docs/skills/`（保持与模板可对比）。
- 不改动任何产品代码、测试、`experiments/` 实验资产、`integrations/`、`scripts/`；只修正其中指向旧文档路径的链接。
- 不提交、不推送 Git；`docs/archive/` 由人决定，本计划不使用。
- 不修复 Playwright 间歇性失败、WebSocket 令牌暴露等产品问题——只登记为路线图工作项。

## Task Route

- Type: `documentation restructuring + status-ledger dissolution`（无产品行为变更）
- Owner Docs: `docs/guides/doc-organization.md`（目录、命名、时效性分离、迁移规则）、`docs/guides/roadmap-authoring.md`（路线图格式）、`docs/guides/log-writing.md`（日志格式）
- Skill Selection Basis: `common/index-routing-audit-prompt.md`（目录重排后的路由有效性审查方法，供闭环审计参考）；计划评审与闭环审计使用 `common/plan-audit-prompt.md`、`common/closure-audit-prompt.md`。无业务领域能力适用，`Skill: none` 于业务侧。

## Infrastructure And Config Prereqs

- Node ≥ 18（运行 `tools/*.mjs`）；本机已有 v24.3.0。无其他基础设施依赖。
- 执行位置：主检出目录 `main` 分支（AGE 骨架尚未提交，新工作树里不存在骨架；onboarding 必须在运行过 `install-age.sh` 的目录完成）。

## 迁移总表（执行时逐行核对）

| 旧路径 | 新路径 | 处理 |
| --- | --- | --- |
| `docs/baselines/README.md` + 5 个 CSV + `qdata-1.6.9-LICENSE.txt` | `docs/references/qdata-1.6.9/`（同名） | 整体移动；README 追加“按业务域的源码对照起点”一节（承接旧迁移路线 §4 表） |
| `docs/qdata-component-inventory.md` | `docs/references/qdata-component-inventory.md` | 移动；仅重锚链接 |
| （新建） | `docs/references/README.md` | 目录角色 + 两条索引 |
| `docs/w-data-target-architecture.md` | `docs/analysis/2026-12-01-1000-w-data-target-architecture.md` | 移动；内容冻结；重锚链接 |
| `docs/qdata-continew-seatunnel-plan.md` | `docs/analysis/2026-12-01-0900-qdata-continew-seatunnel-plan.md` | 移动；内容冻结；重锚链接 |
| `docs/ds-zeta-observability-validation.md` | `docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md` | 移动；内容冻结；重锚链接 |
| `docs/verification/*.png` | `docs/assets/verification/`（同名） | 移动；删除空目录 |
| `docs/w-data-system-architecture.md` | `docs/architecture/system-architecture.md` | 移动；头部改为现在时；重锚链接 |
| `docs/w-data-system-architecture-diagram.md` | `docs/architecture/system-architecture-diagram.md` | 移动；资源链接改 `../assets/...` |
| `docs/project-management-slice.md` | `docs/design/project-management.md` + `docs/guides/runtime-environment.md` + `docs/logs/2026/12-02.md`、`12-03.md` | 拆分（见 Phase 2） |
| `docs/datasource-management-slice.md` | `docs/design/datasource-management.md` + `docs/logs/2026/12-04.md` | 拆分（见 Phase 2） |
| `docs/continew-foundation.md` | `docs/design/continew-foundation.md` + `docs/guides/runtime-environment.md` + `docs/logs/2026/12-02.md` | 拆分（见 Phase 2） |
| `docs/w-data-qdata-preservation-implementation-plan.md` | `docs/requirements/qdata-capability-preservation.md` | 移动；去历史（见 Phase 2） |
| `docs/qdata-migration-roadmap.md` + `docs/qdata-migration-progress.md` + `tasks/todo.md` 的未完成项 | `docs/roadmaps/qdata-migration-roadmap.md` | 转换为 AGE 复选框格式（见 Phase 3） |
| `docs/qdata-migration-progress.md` + `tasks/todo.md` 的已完成记录 | `docs/logs/2026/12-01.md` … `12-04.md` | 回填（见 Phase 3），然后删除源文件 |
| `docs/design/flow-overview.md` | — | 删除：仅含模板占位符；项目目前只有一个已实现的业务状态机（DS 项目关联），尚未多到需要全局流程图（骨架文件自述“Small projects can omit this file”）；`docs/skills/` 与 `docs/guides/` 没有任何地方引用它 |
| `docs/design/domain-design-guidelines.md` | 原地保留 | 不删除：`docs/skills/common/design-doc-audit-prompt.md` 以反引号路径引用它，删除会让引用检查失败；其实质内容（“某个概念变了 → 哪份 design 文档负责”的归属图）对多域项目有用，由后续计划填成真实归属图 |
| `docs/requirements/mvp.md` | — | 删除：仅含模板占位符；用户从未定义独立的 MVP 边界，填写即等于虚构范围（交付边界由路线图各阶段承担，在 `product-scope.md` 中说明——后续计划）。活跃文档中只有 `docs/requirements/README.md` 以裸文件名提到它，随本计划一并清理 |
| `START-HERE-after-copy.md` | — | 删除：Day-0 一次性清单，其步骤已由 onboarding 路线图承载 |
| `tasks/`（目录） | — | `todo.md` 消解后删除空目录 |

## Phase 1 — 参考资料与分析记录归位

Targets: `docs/baselines/`, `docs/qdata-component-inventory.md`, `docs/w-data-target-architecture.md`, `docs/qdata-continew-seatunnel-plan.md`, `docs/ds-zeta-observability-validation.md`, `docs/verification/`, `docs/references/`, `docs/analysis/README.md`
Skill: `none`

- [x] Add: 用 `mv`（不复制）把 `docs/baselines/` 整体移到 `docs/references/qdata-1.6.9/`，把 `docs/qdata-component-inventory.md` 移到 `docs/references/`；新建 `docs/references/README.md`，写明目录角色（稳定查询材料，不是规则；来源为 qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`；许可文本随附）、两条索引及其边界说明。
- [x] Add: 在 `docs/references/qdata-1.6.9/README.md` 末尾追加“按业务域的源码对照起点”一节，原样承接 `docs/qdata-migration-roadmap.md` §4 的表（模块 / qData 对照起点 / w-data 移植重点）及其下方两段说明（台账记录项、保留语义与历史数据追溯）。
- [x] Add: 把三份带日期的设计 / 调研 / 验证文档按迁移总表移入 `docs/analysis/`（带日期文件名）；正文冻结不改，只重锚相对链接。
- [x] Add: 把 `docs/verification/` 下两张截图移到 `docs/assets/verification/`，删除空的 `docs/verification/`。
- [x] Fix: 重写 `docs/analysis/README.md`——删除指向模板仓库自有分析的“Reviews”两条（本仓库不存在这些文件），改为列出本仓库的三份分析记录（各一行摘要与“被谁取代 / 供谁参考”），保留文件名指引。
- [x] Proof: `ls docs/references docs/analysis docs/assets/verification` 与迁移总表一致；`test ! -d docs/baselines && test ! -d docs/verification`。

Exit Criteria:

- [x] `docs/references/` 只含真实内容并被 `README.md` 索引；三份分析记录位于 `docs/analysis/` 且正文未被改写（`git diff --no-index` 或逐文件比对仅链接行变化）。
- [x] 旧迁移路线 §4 的表在 `docs/references/qdata-1.6.9/README.md` 中逐行可查。
- [x] 此阶段不改 `docs/index.md`；`references/`、`assets/` 的目录角色在 Phase 4 统一登记。

## Phase 2 — 规范性 owner docs 归位并剥离历史

Targets: `docs/architecture/system-architecture.md`, `docs/architecture/system-architecture-diagram.md`, `docs/design/project-management.md`, `docs/design/datasource-management.md`, `docs/design/continew-foundation.md`, `docs/guides/runtime-environment.md`, `docs/guides/README.md`, `docs/requirements/qdata-capability-preservation.md`
Skill: `none`

- [x] Add: 把 `docs/w-data-system-architecture.md` 移为 `docs/architecture/system-architecture.md`。只改头部引用块与三处叙述：删除“日期：2026-12-01；2026-12-02 补充隔离 PoC”这类日期与增量叙述，改为现在时的范围说明（本文为目标架构设计；已实施范围见底座、项目管理、数据源三份 design 文档）；“2026-12-02 补充要求：”改为“补充要求：”；“**PoC 更新**：”改为“**隔离 PoC 发现**：”。表格单元格内作为证据口径的核对日期（如版本基线表）保留。指向兄弟检出 `../../w-continew/docs/design.md` 的 Markdown 链接改为正文文字并写明 w-continew 仓库内路径（`docs/design.md` of the w-continew control repo），因为该路径不在本仓库且因机器而异。
- [x] Add: 把 `docs/w-data-system-architecture-diagram.md` 移为 `docs/architecture/system-architecture-diagram.md`；图片与源文件链接改为 `../assets/...`；头部“状态：设计稿”保留（它描述当前状态，不是历史）。
- [x] Add: 新建 `docs/guides/runtime-environment.md`（中文，现在时），承接运行 / 配置类内容：前置条件；用 `scripts/prepare-continew-admin.sh` 从固定 Admin 提交重建独立身份服务及 `mvn -pl :continew-server -am -Pfat-jar package`；Admin 启动变量（`SPRING_DATASOURCE_*`、`DB_PWD`、`REDIS_*`、`SPRING_LIQUIBASE_CHANGE_LOG`、`SERVER_ADDRESS`）及“固定 ID 冲突会让迁移失败 / 首次部署后需手工授权菜单 / 必须启用租户隔离”的说明；业务 schema 与账号要求、业务服务变量（`WDATA_DB_*`、`WDATA_IDENTITY_BASE_URL`、`WDATA_PORT`、`WDATA_BIND_ADDRESS`）与构建启动命令；工作台开发代理与 `VITE_WDATA_API_BASE_URL` / `VITE_API_BASE_URL`；PostgreSQL 集成测试变量（`WDATA_TEST_DB_URL/USER/PASSWORD`）与跳过规则；DolphinScheduler 项目关联配置（`WDATA_DS_ENABLED/BASE_URL/TARGET_ID/TOKEN`、`TARGET_ID` 稳定性要求、默认关闭行为）；基础底座回归脚本 `scripts/verify-continew-foundation.mjs`、`scripts/verify-continew-notice.mjs` 所需变量与“只对隔离环境、令牌不入库”的安全说明。
- [x] Add: 按 `docs/guides/README.md` 自身的规则（“Adding A Guide … Add the row here … in the same change”），在该索引表中为 `runtime-environment.md` 增加一行（英文，与表内其他行同格式：`build, run, or deploy the Admin identity service, business service, workbench, or DS project link` → `runtime-environment.md`）。`AGENTS.md` Task Routing 的对应行由后续计划添加。
- [x] Add: 把 `docs/project-management-slice.md` 移为 `docs/design/project-management.md`（标题改为“项目管理”）。保留并轻度整理：`范围和事实源`、`DolphinScheduler 项目关联` 中的行为规则与关联状态、`004-project-admin-audit` 升级校验段、`与 qData 的已知差异及未完成项`；文末加一行指向验证记录的链接（`docs/logs/2026/12-02.md`、`docs/logs/2026/12-03.md`）。移走：`准备独立身份服务`、`业务服务和工作台` 两节与 DS 配置段中的环境变量部分 → `docs/guides/runtime-environment.md`；四个带日期的小节（`验证记录（2026-12-02）`、`项目角色验证记录（2026-12-03）`、`DS 项目关联 PoC（2026-12-02）`、`DS 项目关联实现验证（2026-12-03）`）→ Phase 3 的日志回填（为避免两阶段之间丢内容，本步先把这四节原样暂存到 `_tmp/legacy-verification-sections.md`，Phase 3 再消费）。
- [x] Add: 把 `docs/datasource-management-slice.md` 移为 `docs/design/datasource-management.md`（标题“数据源管理”）。`范围`、`配置与权限` 保留；`验证与限制` 拆为两部分——限制性陈述（只读元数据、不运行任意 SQL、元数据可见性≠行列权限、未验证项）留在 design 文档，验证经过（隔离 PostgreSQL 迁移与权限回归、真实只读账户、管理员真实浏览器、两项 DS 测试跳过）同样暂存到 `_tmp/legacy-verification-sections.md`。
- [x] Add: 把 `docs/continew-foundation.md` 移为 `docs/design/continew-foundation.md`（标题“ContiNew 基础管理底座”）。`已接入能力`、`底座适配` 保留；`本次验证` 的六条结果暂存待回填；回归脚本段移到 `docs/guides/runtime-environment.md`；文末加一行指向 `docs/logs/2026/12-02.md` 的链接。
- [x] Add: 把 `docs/w-data-qdata-preservation-implementation-plan.md` 移为 `docs/requirements/qdata-capability-preservation.md`（标题“qData 能力保留需求”）。删除头部引用块中的日期与“后续已实施……”叙述（改为现在时的范围与基线说明）；§2 `已核对的基线` 保留（它陈述固定提交的事实）；§3 中指向兄弟检出 `../../w-continew/projects/continew-admin/...` 的 Markdown 链接改为正文文字并写明 w-continew 仓库内路径；§6 `分阶段交付` 的七阶段表替换为一句指向 `docs/roadmaps/qdata-migration-roadmap.md` 的说明（阶段划分以路线图为准，不在此重复维护）；§9 `下一阶段的具体起点` 删除（其内容已被已交付的项目管理切片取代，属历史）。
- [x] Fix: 删除 `docs/design/flow-overview.md`、`docs/requirements/mvp.md`（删除前用 Read 确认文件只含模板占位符，没有任何项目内容；删除后再 grep 一次 `docs/skills/`、`docs/guides/`、`AGENTS.md`、`docs/index.md`，确认没有任何活跃文档以反引号路径引用这两个文件）。`docs/design/domain-design-guidelines.md` 保留不动。
- [x] Proof: “验证键定义”中的 `doc-timeliness` 与 `doc-references` 两条命令 exit=0。引用检查的路径写法约束：`services/`、`integrations/`、`scripts/`、`experiments/` 开头的反引号路径会被该工具按“相对本文档”解析，写入活跃文档（architecture / design / requirements / guides / context / references / index / AGENTS.md）时一律带前导 `/`（例如 `/scripts/prepare-continew-admin.sh`）；环境变量示例中的 `<host>` 这类占位写法只能出现在围栏代码块内。

Exit Criteria:

- [x] 三份 design 文档、一份需求文档、两份架构文档位于目标路径，且不含带日期的小节标题、`更新：2026-…` / `日期：2026-…` 的头部叙述或“本次验证”类历史段。
- [x] `docs/guides/runtime-environment.md` 覆盖迁移总表列出的全部配置项，原文中的变量名、命令与安全说明一字不改地保留。
- [x] No owner-doc update required beyond the moves themselves（内容填充由后续计划负责）。

## Phase 3 — 路线图转换与并行台账消解

Targets: `docs/roadmaps/qdata-migration-roadmap.md`, `docs/logs/2026/12-01.md`, `docs/logs/2026/12-02.md`, `docs/logs/2026/12-03.md`, `docs/logs/2026/12-04.md`, `docs/logs/index.md`, `docs/qdata-migration-roadmap.md`, `docs/qdata-migration-progress.md`, `tasks/todo.md`
Skill: `none`

- [x] Add: 按 `docs/guides/roadmap-authoring.md` 新建 `docs/roadmaps/qdata-migration-roadmap.md`，结构为：frontmatter（`audit-rounds: 0`）、头部引用（事实源与指向需求 / 架构 owner doc 的链接）、`## Work Item Status`（M1–M9，WI1–WI34，内容见下方“路线图工作项清单”）、`## Framework / Platform Reuse`（ContiNew 身份 / 租户 / 菜单 / 角色 / Liquibase / 审计与 UI 组件层；w-data 已有的统一权限入口 `ProjectAccess`、`Result` 响应封装、`SchedulerProjectGateway` 的“先落库、未知结果只查询”模式；AGE 技能货架）、`## Current Baseline`（已实现：ContiNew 基础底座、项目 / 成员 / 项目切换、项目角色与授权、DS 项目关联、PostgreSQL 数据源首条切片；未接入：SeaTunnel、Doris、AgentScope、研发侧入口；已知未修复：消息 WebSocket 在 URL 携带访问令牌、两条 Playwright 回归间歇性失败、远程实验服务器保留容器状态未确认）、`## Dependency Graph`（Mermaid：M1 → M2 → M3 → M4 → M5 → M6 / M7 / M8 → M9，与复选框块的依赖标注一致）、`## Cross-Cutting`（四条完成标准：功能对照、数据与权限、可复现与回滚、许可——原样承接旧路线图 §6；台账方法指向 `docs/requirements/qdata-capability-preservation.md`；模块对照起点指向 `docs/references/qdata-1.6.9/README.md`）。
- [x] Decision: AGE 接入前已交付并留有验证记录的切片（WI1、WI2、WI7、WI10、WI11、WI12、WI16）勾选为 `[x]`，并在 `## Current Baseline` 明示“勾选项依据 `docs/logs/2026/` 的验证记录与 Git 提交，未经 AGE 闭环审计”；理由：若一律留空，下一步选择规则会重做已完成的工作。勾选项的行尾用 `(Evidence: `docs/logs/2026/12-0x.md`)` 标注证据位置。
- [x] Add: 按 `docs/guides/log-writing.md` 回填 `docs/logs/2026/12-01.md`、`12-02.md`、`12-03.md`、`12-04.md`。每个文件顶部保留一段“回填说明”引用块（说明由 AGE 接入时的旧文档迁移回填、日期依据、原文在 Git 历史 `33958b4` 及之前的 `docs/*.md`、`tasks/todo.md`）。条目只分四类：`User decision:`、`AI decision:`、`Repeat:`、`Verification:`（环境收尾事实并入 Verification 条目）。来源与日期对应见下方“日志回填对应表”。
- [x] Proof: 回填完整性自查——对 `_tmp/legacy-verification-sections.md` 与 `tasks/todo.md` 中每个“结果复盘”，逐条确认其中的数字、提交号、版本、测试计数、“未验证 / 不代表 / 尚未”边界陈述都能在某个日志文件中找到；相同事实在切片文档与 `todo.md` 中重复出现时只写一次。自查通过后删除暂存文件 `_tmp/legacy-verification-sections.md`。
- [x] Add: 在 `docs/logs/2026/12-04.md` 回填条目之上追加当日实时条目（`### 2026-12-04` 置于文件顶部，回填的同名段落后移并改用 `### 2026-12-04（AGE 接入前回填）` 区分）：`User decision:` 采用 AGE 模板组织长期记忆、更新 `AGENTS.md`、重梳目录并删除不必要文件；`AI decision:` 在主检出目录直接执行而非独立工作树（骨架未提交，新工作树中不存在）；onboarding 工作项按“同一结果面”合并为三份计划；删除两份仅含占位符、且无任何活跃文档引用的可选骨架（`docs/design/flow-overview.md`、`docs/requirements/mvp.md`），保留被 `docs/skills/common/design-doc-audit-prompt.md` 引用的 `docs/design/domain-design-guidelines.md`（由后续计划填成真实归属图）；`Repeat:` Playwright 两条回归在系统 Chrome 158 下间歇性失败（协调者基线探针首轮 4 过 2 败，重跑全绿）——登记为 `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6。
- [x] Add: 更新 `docs/logs/index.md`，列出 `docs/logs/2026/` 及回填说明。
- [x] Fix: 删除 `docs/qdata-migration-roadmap.md`、`docs/qdata-migration-progress.md`、`tasks/todo.md`，并删除空目录 `tasks/`。不创建空的 `docs/plans/qdata-migration/`：Git 不跟踪空目录，该目录在首个迁移计划落地时自然出现（路线图 README 如此注明——后续计划）。
- [x] Proof: `node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` exit=0 且显示 `work items: 7/34 done`；`node tools/plan-status.mjs --roadmap docs/roadmaps/onboarding-roadmap.md` 仍为 `0/10`（本计划未闭环前不得勾选）。

Exit Criteria:

- [x] `docs/roadmaps/` 下只有 `README.md`、`onboarding-roadmap.md`、`qdata-migration-roadmap.md`；工作项编号全文件唯一且递增；列-0 复选框只出现在里程碑块内。
- [x] 旧迁移进度文档的四条“已知事项与下一步”、`tasks/todo.md` 的两个未勾选项（qData 参考环境逐角色对照、消息 WebSocket 令牌）以及协调者实测发现的 Playwright 间歇性失败、远程实验容器状态未确认，全部能在路线图中找到对应的未勾选工作项。
- [x] `docs/logs/` updated（四份回填 + 当日实时条目）。

## Phase 4 — 链接修复与引用校验

Targets: `README.md`, `THIRD_PARTY_NOTICES.md`, `apps/web/AGENTS.md`, `experiments/ds-zeta-observability/README.md`, `docs/index.md`, `docs/architecture/README.md`, `docs/design/README.md`, `docs/requirements/README.md`, all moved documents
Skill: `none`

- [x] Fix: 修正仓库内指向旧路径的 9 处外部引用：`README.md`（6 处：项目管理、底座、迁移进度、迁移路线、数据源切片这 5 个链接——其中“迁移进度”改指 `docs/roadmaps/qdata-migration-roadmap.md`，“迁移路线”同路径；以及“主要目录”列表里无尾斜杠的目录名 `docs/baselines`，改为 `docs/references/qdata-1.6.9`）、`THIRD_PARTY_NOTICES.md`（`docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt`）、`apps/web/AGENTS.md`（`../../docs/design/project-management.md`）、`experiments/ds-zeta-observability/README.md`（`../../docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md`）。
- [x] Fix: 重锚所有被移动文档内部的相对链接（含锚点，如 `#ds-运行中重启与重复许可`、`#6-核心设计统一任务运行模块`），原则：指向仓库内文件一律从新位置重新计算；指向兄弟检出的链接改为正文文字。
- [x] Add: 在 `docs/index.md` 的 Directory Roles 加入 `docs/references/`、`docs/assets/` 两行；在 `docs/architecture/README.md`、`docs/design/README.md`、`docs/requirements/README.md` 的文件清单中各补一行指向新归位的 owner doc（完整填充由后续计划完成）。同时在 `docs/design/README.md` 删除仅对模板源仓库有意义的“Domain Design Sets”一节；在 `docs/requirements/README.md` 删除对已删除的 `mvp.md` 的两处裸文件名提及（Suggested Files 列表与“stable names … like `product-scope.md` and `mvp.md`”一句，后者只保留 `product-scope.md`）。
- [x] Proof: 在仓库根执行下面的“旧路径残留检查”，输出必须为空（日志与计划文件中作为历史出处的旧路径名允许保留；`docs/analysis/` 三份冻结文档中的自引用链接须已重锚到新文件名）。协调者起草本计划时在同一命令下得到 13 个文件的命中，可作为“清理前”的对照；其中 `docs/baselines` 一项不带尾斜杠，才能命中目录名写法：

```bash
grep -rnE "project-management-slice|datasource-management-slice|qdata-migration-progress|docs/baselines|\.\./baselines/|\(baselines/|w-data-system-architecture(-diagram)?\.md|(^|[^0-9-])(w-data-target-architecture|qdata-continew-seatunnel-plan|ds-zeta-observability-validation)\.md|w-data-qdata-preservation|tasks/todo\.md|docs/verification/" \
  --include='*.md' --include='*.java' --include='*.ts' --include='*.tsx' --include='*.mjs' --include='*.sh' --include='*.py' --include='*.yml' --include='*.yaml' --include='*.json' . \
  | grep -v node_modules | grep -v "_tmp/" | grep -v "docs/logs/" | grep -v "docs/plans/onboarding/"
```

Exit Criteria:

- [x] “验证键定义”中的 `doc-timeliness`、`doc-references`、`doc-garbled` 三条命令 exit=0。
- [x] 仓库内不存在指向已删除 / 已移动路径的死链（按上面的 grep 为空判定）。

## Phase 5 — 脚手架残留清理与文档卫生钩子

Targets: `START-HERE-after-copy.md`, `.git/config`（仅 `core.hooksPath` 一项）, `docs/logs/2026/12-04.md`
Skill: `none`

- [x] Fix: 删除根目录 `START-HERE-after-copy.md`（其 Day-0 步骤已由 `docs/roadmaps/onboarding-roadmap.md` 的工作项承载；删除前 Read 确认没有尚未被别处承接的项目事实）。
- [x] Add: 启用随模板安装的文档卫生钩子：`git config core.hooksPath .githooks`，并用 `git config --get core.hooksPath` 回读确认输出为 `.githooks`。这是本地 Git 配置，不进入提交。
- [x] Proof: 在仓库根依次运行“验证键定义”中的六条命令并记录退出码；另运行 `node tools/plan-status.mjs --roadmap docs/roadmaps/onboarding-roadmap.md`（应仍为 `0/10`）与 `node tools/age-drift.mjs`（后者预期报告若干 `modified` / `missing`——被个性化的模板文件属正常漂移，只需在执行记录中如实转述其数量与类别，不要求为 0）。
- [x] Proof: `git status --short` 显示：被移动的旧路径为删除、新路径为未跟踪，`tasks/`、`START-HERE-after-copy.md` 不再出现；`apps/`、`services/`、`integrations/`、`scripts/`、`experiments/` 下除 `apps/web/AGENTS.md`、`experiments/ds-zeta-observability/README.md` 两处链接修正外无任何变更。
- [x] Add: 在 `docs/logs/2026/12-04.md` 当日实时条目中补一行 `Verification:`，记录本计划六个验证键对应命令的退出码与 `age-drift` 摘要。

Exit Criteria:

- [x] 六个验证键全部 exit=0 并已写入本计划 `## Verification`。
- [x] 根目录不再有一次性安装清单；仓库根除 `README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md`、`AGENTS.md`、`.age-origin.json` 外无散落文档。
- [x] `docs/logs/` updated（已含本计划的验证条目）。

## 验证键定义

以下命令均在仓库根执行；`## Verification` 中的每个 `pass` 行只在该键的命令真实运行并 exit=0 之后写入。

```bash
# doc-timeliness
node tools/check-doc-timeliness.mjs

# doc-references（把默认不扫描的入口文件也纳入）
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md" node tools/check-doc-references.mjs

# doc-garbled（临时索引让工具看到工作区里的全部文档，真实 Git 索引不动；--blocking 使“Likely garbled > 0”判为失败）
mkdir -p _tmp && rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs AGENTS.md README.md THIRD_PARTY_NOTICES.md && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking

# placeholder-scan
node docs/plans/onboarding/check-placeholders.mjs docs/roadmaps docs/references docs/analysis/README.md docs/guides/runtime-environment.md docs/guides/README.md README.md

# legacy-paths（执行中由协调者修订：`w-data-system-architecture` 限定为 `.md` 文档——未移动的架构图资源文件 `docs/assets/w-data-system-architecture.{png,svg,dot}` 被旧模式误报；修订后在当前树 0 命中、在迁移前提交 33958b4 上仍为 13 个文件命中）
! grep -rnE "project-management-slice|datasource-management-slice|qdata-migration-progress|docs/baselines|\.\./baselines/|\(baselines/|w-data-system-architecture(-diagram)?\.md|(^|[^0-9-])(w-data-target-architecture|qdata-continew-seatunnel-plan|ds-zeta-observability-validation)\.md|w-data-qdata-preservation|tasks/todo\.md|docs/verification/" --include='*.md' --include='*.java' --include='*.ts' --include='*.tsx' --include='*.mjs' --include='*.sh' --include='*.py' --include='*.yml' --include='*.yaml' --include='*.json' . | grep -v node_modules | grep -v "_tmp/" | grep -v "docs/logs/" | grep -v "docs/plans/onboarding/"

# roadmap-structure
node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md
```

## Execution

- Executor: s-a-exec-01

## Draft Review Record

会话标识说明：`s-<计划>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-1-7f3a9c21 to s-a-review-01
- 2026-12-04：iteration 1，共识 fail #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-1-7f3a9c21
  冷启动独立评审（只读）。P0：删除 `docs/design/domain-design-guidelines.md` 会让 `docs/skills/common/design-doc-audit-prompt.md` 的反引号路径引用失败，而本计划又禁止修改 `docs/skills/`；P1：`README.md`“主要目录”里无尾斜杠的 `docs/baselines` 是第 6 处旧路径，修复清单与残留检查同时漏掉；P2：空目录 `docs/plans/qdata-migration/` 无法被 Git 跟踪；P2：`_tmp/legacy-verification-sections.md` 没有清理步骤；P3：`docs/requirements/README.md` 仍提及 `mvp.md`。评审同时确认：迁移总表无遗漏、回填日期与 Git 历史一致、勾选项的 Decision 记录诚实、删除 `START-HERE-after-copy.md` 安全。
  修订：保留 `domain-design-guidelines.md` 并改由后续计划填写；外部引用改为 9 处并放宽残留检查模式；不再创建空目录；Phase 3 增加暂存文件清理；Phase 4 清理 `mvp.md` 提及。
- dispatch review #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-2-d2e4f6a8 to s-a-review-01
- 2026-12-04：iteration 2，共识 pass #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-2-d2e4f6a8
  同一评审者复核第 1 轮的五项发现：全部确认已解决（残留检查命令现在能命中 `README.md` 中无尾斜杠的 `docs/baselines`，且对新路径无误报）。遗留一条 P3（Phase 3 的 Targets 仍列着已不再创建的 `docs/plans/qdata-migration/`），已随手修正。
- dispatch review #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-3-e5a7c90b to s-a-review-01
- 2026-12-04：iteration 3，共识 pass #review-r1-20261204-2026-12-04-2120-legacy-docs-migration-plan-3-e5a7c90b
  同一评审者复核第 3 轮改动：确认临时索引方式的乱码检查安全且正确（真实索引不受影响、`_tmp/` 已被忽略、`--blocking` 是正确门槛）、占位符脚本对计划要求写出的内容无误报、扩展范围的引用检查成立、guides 索引行与 Non-Goals 一致、评审记录结构良好。遗留一条 P3（Phase 5 日志条目仍写“五项”），已修正为六个验证键。

## Verification

- pass doc-timeliness exec-a-20261204 exit=0
- pass doc-references exec-a-20261204 exit=0
- pass doc-garbled exec-a-20261204 exit=0
- pass placeholder-scan exec-a-20261204 exit=0
- pass roadmap-structure exec-a-20261204 exit=0
- pass legacy-paths exec-a-20261204 exit=0

## Closure

- dispatch audit #audit-a1-20261204-2026-12-04-2120-legacy-docs-migration-plan-1-4b8e2a6c to s-a-audit-01
- accepted #audit-a1-20261204-2026-12-04-2120-legacy-docs-migration-plan-1-4b8e2a6c: 独立闭环审计接受——审计者区别于评审者与执行者，只读复跑六个验证键全部 exit=0，真实 Git 索引前后均为空。
  审计依据：机械门槛通过（Phase 与 Exit Criteria 全部勾选、回执配对、三个角色互不相同）；六个验证键复跑 exit=0（timeliness 62 docs、references 71 docs、garbled 87 docs 0 likely、placeholder 10 docs、legacy-paths 0 命中且在迁移前提交上仍为 13 个文件、roadmap 7/34）；三份冻结分析记录与迁移前逐行比对仅链接重锚；`external:w-continew/...` 改写对 6 处兄弟仓库路径无损；20 个抽样事实（614/617、3/7/24/51-49-2、179/181/182、8 并发 1 成功、退出码 137、13 个容器、390px 等）与旧进度文档、`tasks/todo.md` 的全部未完成项均有承接；9 处外部引用、删除项与钩子配置逐一核实。协调者中途对 `legacy-paths` 模式的修订被裁定为合法且不削弱门槛。
  遗留发现（不阻塞）：P2——路线图 Dependency Graph 比工作项 `deps` 标注更严（按 roadmap-authoring 规则以里程碑块为准），承接方为 `2026-12-04-2130-age-product-baseline-and-routing-plan.md` Phase 3；P3——`docs/requirements/qdata-capability-preservation.md` §8 残留“本次”措辞（纯措辞，无需承接方）；P3——`docs/index.md` 同时把 `docs/references/` 列在现行与按需两处（该文件由计划 2130 整体重写）。
  记录评估：不写 bug note（纯文档迁移，未修复产品缺陷）；暂不写 lesson（临时索引与残留检查模式两处工具细节已记在计划内，再次出现时再提升）。

## Deferred But Adjudicated

### age-drift 报告非零

- Classification: `watch-only residual`
- Why Not Blocking Closure: `.age-origin.json` 记录的是模板原始哈希；onboarding 的目的就是个性化这些文件，`modified` / `missing` 是预期结果。`age-drift` 不在 pre-commit 钩子中，也不是任何门槛。
- Successor Required: `no`

## 路线图工作项清单（Phase 3 的逐行依据）

~~~md
### M1 — ContiNew 管理底座

- [x] WI1 PostgreSQL 适配补丁与身份、菜单覆盖层从固定 Admin 提交重放 (Owner: `docs/design/continew-foundation.md`; Evidence: `docs/logs/2026/12-02.md`)
- [x] WI2 基础管理菜单接入及只读接口、权限拒绝、页面可达回归 (Owner: `docs/design/continew-foundation.md`; Evidence: `docs/logs/2026/12-02.md`)
- [ ] WI3 修复消息 WebSocket 在 URL 中携带访问令牌的问题，并验证握手认证与断线恢复 (Owner: `docs/design/continew-foundation.md`)
- [ ] WI4 多节点缓存、真实邮件 / 短信 / 文件存储及全部表单的部署验证 (Owner: `docs/design/continew-foundation.md`)
- [ ] WI5 核实远程实验服务器上保留的测试容器与数据卷状态（SSH 超时后未确认）
- [ ] WI6 消除 Playwright 回归的间歇性失败（project-role-form 复选框点击超时；datasource 保存按钮被 toast 关闭按钮拦截）

### M2 — P0 基线与追踪

- [x] WI7 qData 1.6.9 固定基线清单：菜单种子、建表、字段、前端源码 (Owner: `docs/references/qdata-1.6.9/README.md`; Evidence: `docs/logs/2026/12-01.md`)
- [ ] WI8 按业务域补齐菜单、字段、行为、接口、权限、表及依赖的对应台账，固定依赖和许可证来源 (Owner: `docs/requirements/qdata-capability-preservation.md`)
- [ ] WI9 核验菜单种子中 3 条父节点缺失、6 条组件路径未匹配的条目（需 qData 参考环境） (deps: WI8)

### M3 — P1 项目权限与调度项目

- [x] WI10 项目、成员、项目切换纵向切片及 PostgreSQL 持久化 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-02.md`)
- [x] WI11 项目角色、成员授权与最后管理员保护 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-03.md`)
- [x] WI12 DS 项目关联：先落库登记、未知结果只查询对账、删除保护 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-03.md`)
- [ ] WI13 DS 已关联项目的远端删除、历史 code 认领与重新核验闭环 (Owner: `docs/design/project-management.md`)
- [ ] WI14 普通成员真实身份浏览器全流程及 qData 参考环境逐角色 UX 对照 (deps: WI9)
- [ ] WI15 并发撤销多名管理员、ContiNew 用户停用、多节点身份缓存一致性验证

### M4 — P2 数据源

- [x] WI16 PostgreSQL 数据源首条切片：登记、加密凭据、项目分配、连接测试、表列发现 (Owner: `docs/design/datasource-management.md`; Evidence: `docs/logs/2026/12-04.md`)
- [ ] WI17 对照 qData 资产与研发两个入口的项目语义 (Owner: `docs/requirements/qdata-capability-preservation.md`)
- [ ] WI18 以真实隔离 Doris 验证连接、权限和元数据，并接入 Doris 及其他数据源类型 (Owner: `docs/design/datasource-management.md`; deps: WI17)
- [ ] WI19 数据源导入导出、任务引用检查及普通成员真实浏览器全流程 (Owner: `docs/design/datasource-management.md`; deps: WI17)

### M5 — P3 批集成与调度

- [ ] WI20 锁定 DolphinScheduler / SeaTunnel / Doris / PostgreSQL 的实施版本与制品校验，并确定接入的源库、批 / CDC 表与敏感数据范围（人工决策；对应 `docs/architecture/system-architecture.md` §10 第 2、4 条）
- [ ] WI21 保留任务配置流程，完成一个由 DS 调度的 PostgreSQL → SeaTunnel → Doris 批任务并展示状态和日志 (Owner: `docs/architecture/system-architecture.md`; deps: WI18, WI20)
- [ ] WI22 手动 / 定时、结果对账、失败 / 停止、重复与未知状态、真实 DS / Zeta 重启与日志验证 (deps: WI21)
- [ ] WI23 正式实现跨尝试目标单写准入、Worker 身份与迟到提交防护 (Owner: `docs/architecture/system-architecture.md`; deps: WI21)
- [ ] WI24 CDC 持续同步与恢复：checkpoint、复制槽、2PC、丢槽处理与对账 (Owner: `docs/architecture/system-architecture.md`; deps: WI22)

### M6 — P4 建模与数仓

- [ ] WI25 分层、业务 / 主题域、标准、逻辑模型和字段 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI18)
- [ ] WI26 完成一条 Doris 物化链并核对物化状态与目标结果 (deps: WI25)

### M7 — P5 质量、治理和资产

- [ ] WI27 质量规则与向导按独立切片交付 (deps: WI17)
- [ ] WI28 质量明细（MongoDB）与血缘（Neo4j）的 PostgreSQL 替代方案原型验证 (deps: WI17)
- [ ] WI29 元数据、资产目录 / 详情、血缘按独立切片交付 (deps: WI28)

### M8 — P6 数据服务

- [ ] WI30 API 定义、参数、测试与发布 (deps: WI17)
- [ ] WI31 申请授权、调用与日志 (deps: WI30)

### M9 — P7 智能问数

- [ ] WI32 确定 AgentScope 语言与版本、模型提供方及是否允许向外部模型发送数据（人工决策；对应 `docs/architecture/system-architecture.md` §10 第 1 条）
- [ ] WI33 模型配置、会话与受控 AgentScope 问数 (Owner: `docs/architecture/system-architecture.md`; deps: WI26, WI32)
- [ ] WI34 身份 / 项目权限、SQL 与对象校验、Doris 只读隔离、提示注入和模型故障测试 (deps: WI33)
~~~

旧路线图各节的去向：§1 目标和事实源 → 头部引用与 Current Baseline；§2 推进顺序 → Dependency Graph，阶段门槛表 → 对应工作项的措辞与 Cross-Cutting；§3 P1 的当前差距、拟实施边界 → `docs/design/project-management.md`（已实现部分）与 WI13–WI15（未完成部分）；§4 模块与源模型对应 → `docs/references/qdata-1.6.9/README.md`；§5 关键集成验收 → WI18–WI19、WI21–WI24、WI28、WI33–WI34 的验收措辞（完整论述已在 `docs/architecture/system-architecture.md` §8–§9 与 `docs/requirements/qdata-capability-preservation.md`）；§6 每阶段完成标准 → Cross-Cutting。Dependency Graph 中 M5 的进入条件包含人工决策 WI20，M9 的进入条件包含人工决策 WI32。

## 日志回填对应表（Phase 3 的逐条依据）

| 来源（旧文档 / `tasks/todo.md` 小节） | 日期依据 | 目标文件 | 必须携带的事实 |
| --- | --- | --- | --- |
| “qData 与 w-continew 改造方案调研” + `docs/analysis/2026-12-01-0900-qdata-continew-seatunnel-plan.md` | 文内 2026-12-01 | `12-01.md` | AI decision：渐进迁移方案；qData 固定快照无 SeaTunnel 路径；未运行集成环境；提交 `f51bc92` 仅为 LICENSE |
| “qData 底层组件清单” + `docs/references/qdata-component-inventory.md` | 盘点日期 2026-12-01 | `12-01.md` | 21 项版本与 profile 声明交叉核对；未启动服务、未生成依赖树 |
| “用户选定技术栈后的目标架构” + `docs/analysis/2026-12-01-1000-w-data-target-architecture.md` | 文内 2026-12-01 | `12-01.md` | User decision：AgentScope、w-continew、SeaTunnel、DolphinScheduler、Doris、PostgreSQL 选型；AI decision：Shell 任务 + 一次许可 + 目标单写 + 取消对账设计 |
| “w-data 系统架构设计” + `docs/architecture/system-architecture.md` | 文内 2026-12-01 | `12-01.md` | AI decision：比较三种运行接口后选“常用调用者优先”；未做 Mermaid 渲染验证；未运行集成 / 故障 / 消融测试 |
| “DS / Zeta 无消息队列可观测性验证” + `docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md` | 验证时间 2026-12-02 | `12-02.md` | User decision：现阶段不新增消息队列；Verification：O01–O11 结论摘要、MapStore 与独立日志配置发现、DS 运行中重启产生新 task ID；环境收尾（4 个测试容器停止、卷保留、13 个既有容器名不变） |
| “w-data 系统架构图” | 架构图随系统架构于 2026-12-01 起草、2026-12-02 随 PoC 更新 | `12-02.md` | 18 条关键连线与链接已核对；图不代表已实现 |
| “qData 能力保留与 w-continew 风格重写实施方案” + `docs/requirements/qdata-capability-preservation.md` | 文内 2026-12-02 | `12-02.md` | User decision：前端按 ContiNew 风格重写但以 qData 菜单 / 表单 / 字段 / UX 为对照基线，不等价项逐项说明；439 / 185 / 3031 / 730 的核对结果；参考环境未启动 |
| “项目管理纵向切片实施” + 项目管理切片文档的“验证记录（2026-12-02）”“DS 项目关联 PoC（2026-12-02）” | 文内 2026-12-02 | `12-02.md` | Verification：Admin 副本 614 项、后端 3 项、前端 179 项、Playwright 状态回退、真实会话隔离 / 撤权 / 退出检查、390px 检查；Repeat：状态保存后立即编辑导致旧值覆盖的竞态已修复；DS 项目 API PoC 快照不能单独作为验收依据；环境收尾 |
| “ContiNew 基础菜单完善与 qData 移植规划” + 底座说明的“本次验证” | 验证于 2026-12-02 | `12-02.md` | Verification：617 项 Admin 测试、26 个路由 / 页签、26 项只读接口、公告与字典合成验证、无管理权限 403；前端 179 项与构建；未做 chunk 体积优化 |
| “qData 迁移 P1：项目角色与调度项目关联” + “项目角色验证记录（2026-12-03）” | 验证记录 2026-12-03（迁移 schema 名含 20261202，工作始于前一日） | `12-03.md` | Verification：`002-project-roles` 迁移、权限清单 12 项、后端 7 项、前端 181 项、角色表单回归；AI decision：固定种子无 qData 角色模板，显式创建 `gly`；未覆盖并发撤销多管理员与身份停用 |
| “后续修复：消息连接凭据暴露” | 真实登录检查于 2026-12-03 | `12-03.md` | Repeat：消息 WebSocket 把访问令牌放在 URL 查询参数；开发代理记录 EPIPE；未修复 |
| “首次分批提交并推送” | 提交 `6a8148a`、`b158222`、`2f8eca9`、`6c1aba2` 均为 2026-12-03 | `12-03.md` | Verification：前端 182 项、PostgreSQL 回归 22 项、2 项 DS 测试跳过、3 项模拟接口回归；Repeat：生产前端默认指向上游演示 API，已改为同源 `/api` 并加回归；入库前移除内网地址 |
| “qData 迁移 P1 收尾：DS 项目关联实现” + “DS 项目关联实现验证（2026-12-03）” + `experiments/ds-project-link/README.md` | 验证记录 2026-12-03 | `12-03.md` | Verification：后端 24 项、真实 DS 3.4.3、8 次并发创建 1 成功 7 错误、丢响应后进程重启对账、前端 181 项、3 项浏览器回归；AI decision：随机稳定 DS 名称 + 描述标记；Repeat：负责人变更绕过权限委派等四项缺陷已修复；环境收尾（DS 容器退出码 137、临时身份数据已清理） |
| “qData 迁移 P2：PostgreSQL 数据源首条切片” + 数据源切片文档的“验证与限制” | 提交 `5ac20d8`、`bba8d55` 为 2026-12-04 | `12-04.md` | Verification：独立 PostgreSQL 16 上 51 项中 49 通过、2 项 DS 测试跳过，4 项并发回归复跑，独立只读账号真实连接与元数据测试，前端 182 项与构建，3 项模拟接口浏览器回归，管理员真实浏览器流程；AI decision：配置与密文同一数据库快照、连接目标允许列表；远程测试服务器 SSH 超时 |
| “迁移进度交接与分批推送” | 提交 `7e9dc8a`、`33958b4` 为 2026-12-04 | `12-04.md` | Verification：分批提交已推送并回读确认；已知风险与下一步指向路线图 |
