---
status: active
mission: onboarding
work-item: M1-WI5
verify: [frontend-check, backend-verify, doc-timeliness, doc-references, doc-garbled, placeholder-scan, context-paths]
---

# 2026-12-04-2130-age-product-baseline-and-routing-plan AGE 产品侧基线、路由契约与首个验证基线

> Source: `docs/roadmaps/onboarding-roadmap.md` 的 M1-WI5、M1-WI7、M1-WI8（同一结果面：AGE 的“产品侧基线 + 入口契约”反映真实仓库，并留下第一份可复现的验证基线）
> Related: `docs/plans/onboarding/2026-12-04-2120-legacy-docs-migration-plan.md`、`docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`（两者必须先闭环）

## Current Baseline

- 前置两份计划落地后：旧文档已归位到 `docs/design/`（`continew-foundation.md`、`project-management.md`、`datasource-management.md`）、`docs/requirements/qdata-capability-preservation.md`、`docs/references/`、`docs/analysis/`；`docs/context/` 三份强制上下文与 `docs/architecture/` 六份基线文档已填成真实内容；`docs/roadmaps/qdata-migration-roadmap.md` 已是 AGE 复选框格式；`docs/logs/2026/12-01.md` … `12-04.md` 已回填；根 `README.md` 的旧链接已被改指新路径（最小修正）；`docs/logs/index.md` 与 `docs/guides/README.md` 已由前置计划各加一行索引。
- 仍是模板或骨架的部分：`docs/index.md`（路由表指向模板设想，不含 `references/`、`assets/`、`input/`，也不指向已归位的旧文档）；`docs/design/README.md`、`app-overview.md`、`feature-inventory.md`、`roles-and-permissions.md`、`domain-design-guidelines.md`（最后一份因被 `docs/skills/common/design-doc-audit-prompt.md` 引用而保留，内容仍是模板）；`docs/requirements/README.md`、`product-baseline.md`、`product-scope.md`；`docs/roadmaps/README.md`（只列 onboarding，且把迁移路线图说成尚未创建）；`AGENTS.md`（通用模板契约，没有 w-data 的目录、路由与项目硬规则）；根 `README.md` 没有文档入口；`docs/guides/application-development-workflow.md` 没有项目绑定。
- 协调者于 2026-12-04 实测（执行时须重跑取当次退出码）：在 `apps/web` 下 `pnpm check` → 0（18 个测试文件 182 项）；在 `services/wdata-server` 下 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` → 0（52 项，0 失败，39 项跳过）；Playwright 两条套件共 6 项，系统 Chrome 158 下存在间歇性失败。
- 权限事实源（经独立评审核对）：项目权限字典不只来自 `002-project-roles.sql`——`005-datasource.sql` 同样向 `wdata_project_permission` 插入两条项目权限（`da:dataSource:query`、`da:dataSource:assign`）并授予 `gly` 系统角色；`DatasourceService.java` 以 `checkProjects` 强制这两条权限。
- 工具的检查范围（决定文档里的路径写法）：`tools/check-doc-references.mjs` 默认只扫描 `docs/architecture|design|references|context|guides|skills|requirements`、`.agents/skills`、`AGENTS.md`、`docs/index.md`——根 `README.md`、`docs/roadmaps/README.md`、`THIRD_PARTY_NOTICES.md` 不在其中，本计划用环境变量 `AGE_ACTIVE_DOC_FILES` 把它们纳入；它把 `docs/ apps/ tools/ .agents/ .githooks/ src/ lib/ tests/` 开头的反引号路径当作仓库根相对，把带前导 `/` 的路径直接跳过，把其余（如 `services/…`、`scripts/…`、`experiments/…`）按“相对本文档”解析——因此在 `docs/` 下的文档里这些路径一律写成带前导 `/` 的形式，`apps/web` 内的文件一律写全 `apps/web/...`；`路径:行号` 写法会被判失败。`tools/check-docs-garbled.mjs` 只枚举 `git ls-files`，统一改用“临时索引”方式运行（见“验证键定义”）。随计划提供的一次性脚本 `docs/plans/onboarding/check-context-paths.mjs`、`check-placeholders.mjs` 用于路径与占位符检查；被扫描文档的正文（围栏之外）不得使用 `<...>` 形式的占位写法。
- 用户对本计划的直接要求（2026-12-04）：更新 `AGENTS.md` 使其反映本项目；目录重组后不留不必要的文件。

## Goals

- `AGENTS.md` 成为 w-data 的真实操作契约：文档地图含本项目的全部文档目录，任务路由含本项目特有的工作类型，硬规则在保留模板 1–11 条（指南按编号与标题引用它们）的前提下补充三条项目硬规则。
- `docs/index.md`、`docs/roadmaps/README.md`、根 `README.md`、`AGENTS.md` 的每个链接与反引号路径都指向真实存在的文件，且能让人从一个入口找到任意 owner doc、路线图、日志与参考资料。
- `docs/design/` 与 `docs/requirements/` 的骨架被填成真实的 app 层行为基线与实现就绪需求；不含模板占位符与模板套话。
- `docs/logs/2026/12-05.md`（执行当日的新日志文件——按 `docs/guides/log-writing.md` 新的一天写新文件，不追加到旧日期文件）留下第一份按真实命令、真实退出码记录的验证基线（含范围说明），`docs/logs/2026/` 目录存在且被索引。

## Non-Goals

- 不改动 `docs/context/`、`docs/architecture/` 已填好的内容（发现错误时记录到本计划 `## Closure Findings`，不越界修改）。
- 不改动 `docs/design/` 下已归位的旧文档正文（`continew-foundation.md`、`project-management.md`、`datasource-management.md`）与 `docs/requirements/qdata-capability-preservation.md`。
- 不修改 `docs/guides/` 中除 `application-development-workflow.md` 之外的任何文件（含模板共享指南、`docs/guides/README.md`、`runtime-environment.md`）；不修改 `tools/`、`.agents/skills/`、`docs/skills/`。
- 不新增产品范围、不定义独立 MVP、不替用户决定任何未决事项（AgentScope 语言与模型、组件最终版本、跨应用身份方案、MongoDB / Neo4j 替代等）——这些原样标注为未决并指向其 owner doc。
- 不改产品代码、测试、依赖；不提交、不推送、不暂存 Git（真实索引保持为空；乱码检查只用临时索引）。

## Task Route

- Type: `documentation-only change`（AGE onboarding 的产品侧基线与入口契约）
- Owner Docs: `docs/guides/doc-organization.md`、`docs/context/project-context.md`、`docs/context/ai-autonomy-policy.md`、`docs/architecture/system-baseline.md`、`docs/architecture/system-architecture.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/design/continew-foundation.md`、`docs/design/project-management.md`、`docs/design/datasource-management.md`、`docs/roadmaps/qdata-migration-roadmap.md`
- Skill Selection Basis: 闭环审计参考 `common/index-routing-audit-prompt.md`（入口与目录是否路由有效）；计划评审 / 闭环审计使用 `common/plan-audit-prompt.md`、`common/closure-audit-prompt.md`。

## Infrastructure And Config Prereqs

- 本机 Node、pnpm 12.9.1、JDK 17（`/usr/libexec/java_home -v 17`）、Maven；前端依赖已安装。`pnpm check` 约 2 分钟，`mvn verify` 约 1 分钟。
- 执行位置：主检出目录（AGE 骨架尚未提交）。

## 验证键定义

以下命令均在仓库根执行（`frontend-check`、`backend-verify` 除外，它们在各自子目录执行）；`## Verification` 中的每个 `pass` 行只在该键的命令真实运行并 exit=0 之后写入。

```bash
# doc-timeliness
node tools/check-doc-timeliness.mjs

# doc-references（把默认不扫描的入口文件也纳入）
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md" node tools/check-doc-references.mjs

# doc-garbled（临时索引让工具看到工作区里的全部文档，真实 Git 索引不动；--blocking 使“Likely garbled > 0”判为失败）
mkdir -p _tmp && rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking

# placeholder-scan（不含 docs/guides/application-development-workflow.md：它是成品共享指南而非骨架，其模板正文中的语法示例 `Skill: <name>` 会被脚本误判）
node docs/plans/onboarding/check-placeholders.mjs AGENTS.md README.md docs/index.md docs/context docs/architecture docs/design docs/requirements docs/roadmaps/README.md docs/guides/runtime-environment.md docs/guides/README.md docs/input/project-scan.md

# context-paths
node docs/plans/onboarding/check-context-paths.mjs AGENTS.md README.md docs/index.md docs/roadmaps/README.md docs/design/README.md docs/design/app-overview.md docs/design/feature-inventory.md docs/design/roles-and-permissions.md docs/design/domain-design-guidelines.md docs/requirements/README.md docs/requirements/product-baseline.md docs/requirements/product-scope.md docs/guides/application-development-workflow.md docs/guides/runtime-environment.md

# frontend-check（在 apps/web 下执行）
cd apps/web && pnpm check

# backend-verify（在 services/wdata-server 下执行）
cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify
```

## Phase 1 — design owner docs

Targets: `docs/design/README.md`, `docs/design/app-overview.md`, `docs/design/feature-inventory.md`, `docs/design/roles-and-permissions.md`, `docs/design/domain-design-guidelines.md`
Skill: `none`

- [x] Add: 重写 `docs/design/README.md`（中文正文）——目录职责与范围边界保留；owner doc 清单列出目录下全部七份 owner doc（`app-overview.md`、`feature-inventory.md`、`roles-and-permissions.md`、`domain-design-guidelines.md`、`continew-foundation.md`、`project-management.md`、`datasource-management.md`）及各自负责的一个主题；用一句话说明 `flow-overview.md`（全局流程 / 状态机总览）在业务域与跨域流程增多时再按需创建；删除模板自述的“Starter Files / Domain Design Sets”段落。
- [x] Add: 填写 `app-overview.md`——主要界面（ContiNew 基础管理：系统、租户、监控等菜单；w-data 业务页：项目管理 `basic/project`、数据资产 → 数据连接 `asset/datasource`；项目切换；个人中心与消息）；导航模型（ContiNew 动态菜单按 `path` 映射到 TanStack 文件路由，`component` 字段不参与解析）；主要用户角色；核心流程（Admin 登录 → 项目切换 → 项目增删改查 / 成员 / 角色 → 数据源登记 / 连接测试 / 表列发现）；关键领域对象（项目、成员关系、项目角色、DS 项目关联、数据源、数据源-项目关联）；集成点（每次请求向 Admin 校验令牌与租户；DS 项目接口；目标 PostgreSQL 元数据读取）。行为细节一律链接到三份已归位的 design 文档，不在此复述。
- [x] Add: 填写 `feature-inventory.md`——一张表：功能 / 支持状态 / Owner doc / 需求来源 / 说明。行：ContiNew 基础管理底座；项目管理（项目、成员、项目切换）；项目角色与授权；DS 项目关联；PostgreSQL 数据源首条切片；消息实时连接（已知限制：连接 URL 携带访问令牌，见路线图 M1-WI3）；其余 qData 能力（未迁移，见路线图）。支持状态只用三类取值：已支持 / 已支持但有已知限制 / 未迁移；进行中的工作项状态只存在于路线图，本表不复制。
- [x] Add: 填写 `roles-and-permissions.md`——平台角色（ContiNew 管理；菜单与按钮权限需手工授权；新权限不自动授予普通角色；必须启用租户隔离）；项目角色（每个项目固定 `gly` 项目管理员角色，负责人自动获得，普通成员默认无项目权限；角色增删改与成员分配；权限清单的事实源是两份迁移 SQL：`/services/wdata-server/src/main/resources/db/migration/002-project-roles.sql` 与 `/services/wdata-server/src/main/resources/db/migration/005-datasource.sql`（后者加入 `da:dataSource:query`、`da:dataSource:assign` 两条项目权限并授予 `gly`），文中只列类别不复述字典）；授权规则（平台权限决定入口、项目权限决定具体操作；服务端最终授权、前端显隐只负责体验；不可授予自身没有的权限；最后管理员与负责人保护）；数据源权限（目录按租户；项目内发现与分配需平台权限 + 对应的项目权限 + 有效关联，由 `DatasourceService.java` 的 `checkProjects` 强制；未分配的数据源仅创建者或租户超级管理员可改删；共享数据源的修改与分配要求操作者拥有所有涉及项目的管理权限）；可见性与审计要求。事实来源：`docs/design/project-management.md`、`docs/design/datasource-management.md`，以及 `/services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java`、`/services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java`、`/services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`——逐个打开核实后再写。
- [x] Add: 填写 `domain-design-guidelines.md`（中文正文，保留模板的章节骨架：Domain Ownership Map、Cross-Domain Attribution、Writing Rules、Update Rule）——领域归属图：项目与访问 → `docs/design/project-management.md`；数据连接与发现 → `docs/design/datasource-management.md`；ContiNew 基础管理与底座适配 → `docs/design/continew-foundation.md`；跨域归属：项目权限是各业务域共同的授权前置条件，其规则只由 `project-management.md` 定义，其他文档引用而不复制；持久化的权限字典与状态码含义的事实源是 `/services/wdata-server/src/main/resources/db/migration/` 下的 SQL；实施顺序属于 `docs/roadmaps/qdata-migration-roadmap.md`，不属于 design 文档。

Exit Criteria:

- [x] 五份文档不含模板占位符与模板套话；每条行为陈述都能在对应 owner doc 或所引类中找到依据。
- [x] `feature-inventory.md` 的 Owner doc 列全部指向存在的文件。
- [x] No owner-doc update required beyond `docs/design/` 骨架文件本身。

## Phase 2 — requirements owner docs

Targets: `docs/requirements/README.md`, `docs/requirements/product-baseline.md`, `docs/requirements/product-scope.md`
Skill: `none`

- [x] Add: 重写 `docs/requirements/README.md`（中文正文）——列出三份基线文件（`product-baseline.md` 产品基线、`product-scope.md` 当前范围与约束、`qdata-capability-preservation.md` qData 能力保留需求）及各自负责什么；保留“原始材料先入 `docs/input/`”的规则与 `docs/guides/requirements-synthesis.md` 的指向；不出现已删除的 `mvp.md`。
- [x] Add: 填写 `product-baseline.md`——产品能力（指向 `docs/architecture/system-architecture.md` §3 的能力地图，并列出已交付的纵向切片）；首个完整闭环（项目纵向切片：登录 → 项目切换 → 项目 / 成员 / 角色管理 → PostgreSQL 持久化与双重授权；已交付，验证记录见 `docs/logs/2026/12-02.md`、`docs/logs/2026/12-03.md`）；早期切片允许的手工操作（Admin 角色菜单授权；固定菜单 ID 冲突需先行处理；环境变量与密钥手工注入；DolphinScheduler 默认关闭需显式配置；Liquibase changelog 需显式指定——细节链接 `docs/guides/runtime-environment.md`）；开发 / 本地集成替代物（模拟接口的 Playwright 回归；隔离库与合成数据；故障代理；测试替身与假模型的结果不代表真实引擎或模型能力；真实 DS 接口测试需专用实验实例）；首个闭环的完成判据。
- [x] Add: 填写 `product-scope.md`——产品概述；用户；当前范围（已交付能力按 `docs/design/feature-inventory.md`，未完成范围只指向 `docs/roadmaps/qdata-migration-roadmap.md`，不在本文件维护清单）；延后范围（同样指向路线图的对应里程碑）；成功度量（路线图各阶段的证据门槛，不另立指标）；约束（固定上游基线、许可与标识保留、隔离测试、现阶段不新增消息队列、单机研究形态）；并用一句明确写出：项目没有单独定义的 MVP 边界，交付边界即路线图阶段，AI 不得自行发明 MVP。

Exit Criteria:

- [x] 三份文档不含模板占位符与模板套话，且不与 `docs/roadmaps/qdata-migration-roadmap.md` 重复维护任何工作项状态。
- [x] No owner-doc update required beyond `docs/requirements/` 骨架文件本身。

## Phase 3 — 路由与入口契约

Targets: `docs/index.md`, `docs/roadmaps/README.md`, `docs/roadmaps/qdata-migration-roadmap.md`（仅 Dependency Graph 一节）, `docs/plans/README.md`, `docs/logs/index.md`, `docs/guides/application-development-workflow.md`, `AGENTS.md`, `README.md`
Skill: `none`

- [x] Add: 重写 `docs/index.md`（中文正文，保留 Routing Authority / Read This First / Recommended Default Path / Directory Roles / Core Principle / Naming Rule 的章节骨架）：Read This First 表覆盖全部真实问题（了解项目与产品形态、当前技术基线、运行与部署、项目 / 数据源 / 底座行为、qData 能力保留需求、qData 对照清单与组件盘点、目标架构与架构图、实验与调研记录、选择下一步工作、日志与验证基线、文档归属与命名）；Directory Roles 覆盖 `context/ guides/ roadmaps/ plans/ requirements/ design/ architecture/ analysis/ references/ logs/ skills/ assets/ input/ audits/ bugs/ lessons/`，并注明 `audits/ bugs/ lessons/` 目前只有说明文件。
- [x] Add: 更新 `docs/roadmaps/README.md`——列出 `onboarding-roadmap.md`（接入期工作项）与 `qdata-migration-roadmap.md`（qData 迁移主路线图）两行及其范围；说明计划目录：`docs/plans/onboarding/` 已在用，`docs/plans/qdata-migration/` 在首个迁移计划落地时创建（Git 不跟踪空目录）。
- [x] Fix: 承接计划 A 闭环审计的 P2 发现——`docs/roadmaps/qdata-migration-roadmap.md` 的 Dependency Graph 目前比工作项的 `deps:` 标注更严（图画成 M5 → M6 / M7 / M8，而 `WI25` 依赖 `WI18`、`WI27` / `WI28` / `WI30` 依赖 `WI17`、`WI33` 依赖 `WI26` 与 `WI32`）。按 `docs/guides/roadmap-authoring.md`“冲突时以里程碑块为准”，把 Mermaid 图改成与 `deps:` 标注一致的硬依赖（M1 → M2 → M3 → M4；M4 → M5；M4 → M6、M7、M8；M6 → M9，并在 M5、M9 节点保留人工决策 WI20、WI32 的标注），并在图前加一句“里程碑顺序即推进优先级，图中只画硬依赖”。不改动任何复选框与工作项文字。
- [x] Fix: `docs/plans/README.md`、`docs/logs/index.md` 不重复添加前置计划已写入的索引行，只读一遍确认它们与真实目录一致（`docs/plans/onboarding/`、`docs/logs/2026/`）；不一致时做最小修正。
- [x] Add: 在 `docs/guides/application-development-workflow.md` 的 `## Default Flow` 之后插入 `## Project Bindings (w-data)` 一节（英文，不超过 15 行）：先读 `docs/context/`，验证命令与 JDK 17 要求见 `docs/context/project-context.md`；构建 / 运行 / 部署见 `docs/guides/runtime-environment.md`；隔离与凭据规则见 `AGENTS.md` Hard Rule 12；业务切片对照 `docs/requirements/qdata-capability-preservation.md` 与 `docs/references/`；前端规则见 `apps/web/AGENTS.md`。
- [x] Add: 更新 `AGENTS.md`（保持英文与现有结构；Hard Rules 1–11 原文不动）：`Project Intent` 末尾追加一段说明 w-data 是什么（个人研究用数据平台：ContiNew Admin 固定上游提交 + 可重放补丁提供身份 / 租户 / 菜单 / 角色；`wdata-server` 业务服务与 React 工作台承载已迁移的业务切片；qData 1.6.9 固定提交是功能对照基线）；`Documentation Map` 为 `docs/references/`（qData 对照清单与组件盘点——稳定查询材料，不是规则）、`docs/assets/`（架构图源文件与验证截图）、`docs/input/`（原始输入材料）各增加独立一行，按需目录那一行只列尚未启用的目录（`discussions/ testing/ retrospectives/ examples/ archive/`）；`Task Routing` 增加七行（构建 / 运行 / 部署 Admin 身份服务、业务服务、工作台或 DS 项目关联 → `docs/guides/runtime-environment.md`；在 `apps/web` 内工作 → `apps/web/AGENTS.md` + `docs/design/app-overview.md`；改动项目 / 数据源 / DS 关联行为 → `docs/design/project-management.md`、`docs/design/datasource-management.md` + `docs/architecture/integration-and-transaction-patterns.md`；改动 Admin 补丁或覆盖层 → `docs/design/continew-foundation.md` + `docs/architecture/module-boundaries.md`；声称某项 qData 能力已迁移 → `docs/requirements/qdata-capability-preservation.md` + `docs/references/qdata-1.6.9/README.md`；运行或扩展隔离的 DS / SeaTunnel 实验 → `experiments/ds-project-link/README.md`、`experiments/ds-zeta-observability/README.md` + `docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md`；选择验证命令或记录验证基线 → `docs/context/project-context.md` + `docs/guides/doc-maintenance-checklist.md`）；`Hard Rules` 追加第 12–14 条：12 **Isolation is absolute.**（测试与实验只用隔离数据库 / schema / 容器 / 合成数据；不修改 w-continew 工作区、服务器既有容器与真实业务源；凭据只经环境注入，不写入仓库、日志、计划或实验证据）；13 **No migration claim without ledger evidence.**（qData 的菜单 / 表单 / 字段 / 权限 / 任务只有在具备 `docs/requirements/qdata-capability-preservation.md` 要求的逐项对照证据时才算已迁移；占位、演示或模拟接口结果不算）；14 **Project owner docs are written in Chinese.**（模板指南保持原文；本文件保留英文章节标题，因为指南按标题引用它们）——不再复述第 5 条的时效性规则；`Read This First` 追加第 4 条（改动 `apps/web` 前读 `apps/web/AGENTS.md`）与第 5 条（选择工作时读 `docs/roadmaps/README.md` 与路线图）；`Verification Baseline` 追加文档卫生三件套命令与“后端需 JDK 17+、前端 pnpm 版本须等于 `packageManager`”的提示。
- [x] Add: 更新根 `README.md`——正文两段与“主要目录”保持（前置计划已改指新路径）；新增一小段“文档与协作”：长期记忆在 `docs/`，入口是 `docs/index.md` 与 `AGENTS.md`，动手前先读 `docs/context/`，待办与进度只看 `docs/roadmaps/README.md`，运行 / 配置 / 部署见 `docs/guides/runtime-environment.md`。同时把前置计划留下的“当前完成情况见[迁移进度]…，后续阶段门槛见[迁移路线]…”这一句合并为一句，只保留一个指向 `docs/roadmaps/qdata-migration-roadmap.md` 的链接（迁移进度文档已并入该路线图，“迁移进度”的旧称不再成立）。

Exit Criteria:

- [x] `AGENTS.md` 的 Documentation Map 覆盖仓库内全部 `docs/` 子目录；Task Routing 新增的每一行都指向存在的文件；Hard Rules 1–11 原文未动。
- [x] `docs/index.md` Read This First 表中的每个路径都存在；一个冷启动会话只读 `README.md` → `AGENTS.md` → `docs/index.md` 即可定位任意 owner doc、路线图与日志。
- [x] No owner-doc update required beyond the routers themselves。

## Phase 4 — 首个验证基线

Targets: `docs/logs/2026/12-05.md`, `docs/logs/2026/`, `docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`
Skill: `none`

- [x] Proof: 在仓库根运行并记录退出码：“验证键定义”中的 `doc-timeliness`、`doc-references`、`doc-garbled`、`placeholder-scan`、`context-paths` 五条命令。
- [x] Proof: 在 `apps/web` 运行 `pnpm --version`（记录版本）与 `pnpm check`（键 `frontend-check`）；在 `services/wdata-server` 运行 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify`（键 `backend-verify`）。两条命令须 exit=0，并把测试计数（文件数 / 用例数 / 跳过数）写入日志。
- [x] Proof: 在 `apps/web` 以 `WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` 运行 `pnpm e2e:project` 与 `pnpm exec playwright test -c playwright.datasource.config.ts` 各一次，原样记录通过 / 失败数（不作为本计划验证键；失败只如实登记，对应路线图 M1-WI6）。
- [x] Proof: 运行后 `git status --short` 中 `apps/`、`services/` 不得出现新的已跟踪文件变更，`git diff --cached --name-only` 为空（真实索引未被触碰）。
- [x] Add: 新建 `docs/logs/2026/12-05.md`（文件标题 `# Development Log - 2026-12-05`，其下 `### 2026-12-05` 小节；若该文件已存在则只在顶部小节追加），写入 `Verification:` 基线条目——提交基线 `33958b4` + 未提交的 onboarding 变更；每条命令、退出码与测试计数；范围说明（PostgreSQL / DS / 真实数据源测试因无隔离环境未运行；Playwright 两条套件的结果原样记录并标注为间歇性）；文档卫生三件套结果。

Exit Criteria:

- [x] 七个验证键全部有 exit=0 的运行记录并写入本计划 `## Verification`。
- [x] `docs/logs/2026/12-05.md` 的基线条目中没有任何一条“通过”缺少对应的真实退出码。
- [x] `docs/logs/` updated；`docs/logs/2026/` 存在并被 `docs/logs/index.md` 索引。

## Execution

- Executor: s-c-exec-01

## Draft Review Record

会话标识说明：`s-<计划>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-1-c91a5e30 to s-c-review-01
- 2026-12-04：iteration 1，共识 fail #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-1-c91a5e30
  冷启动独立评审（只读）。P1：`roles-and-permissions.md` 的权限事实源漏了 `005-datasource.sql`（它也插入两条项目权限并由 `DatasourceService.java` 强制）；P1：`doc-garbled` 不加 `--blocking` 是空门槛，且根 `README.md`、`docs/roadmaps/README.md` 等入口不在引用检查范围内；P2：`docs/guides/README.md` 缺 `runtime-environment.md` 索引行而 Non-Goals 又禁止改它（已改由前置计划添加）；P2：design 文档数量写错、`docs/logs/index.md` 与前置计划重叠、Current Baseline 误称 README 链接仍指向旧路径；P2：占位符正则漏报、`AGENTS.md` 第 14 条末句与第 5 条重复、Documentation Map 重复列出 `docs/references/` 且 `docs/input/` 没有独立行、缺路径写法约束与实验 README 的完整路径。评审同时确认：`AGENTS.md` 被引用的锚点全部保留、无独立 MVP 的判断忠于旧文档、`feature-inventory` / `product-scope` 不构成第二状态台账、验证命令真实可行。
  修订：权限事实源改为两份 SQL 并给出完整 Java 路径；乱码检查改为临时索引 + `--blocking`，引用检查用 `AGE_ACTIVE_DOC_FILES` 纳入门户文件；Non-Goals 只豁免 `application-development-workflow.md`；修正文档数量与 Current Baseline 表述，`docs/logs/index.md`、`docs/plans/README.md` 改为只核对；占位符检查改用围栏感知脚本；`AGENTS.md` 规格去掉重复句、三个目录各占一行；补充路径写法约束与实验 README 路径；并按计划 A 第 1 轮评审的结论，把被技能提示词引用的 `domain-design-guidelines.md` 纳入本计划填写。
- dispatch review #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-2-f0b2d4c6 to s-c-review-01
- 2026-12-04：iteration 2，共识 fail #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-2-f0b2d4c6
  同一评审者复核第 1 轮的五项发现：全部确认已解决（权限事实源、临时索引乱码检查与扩展引用检查经源码确认正确、guides 范围、文档数量与重叠、占位符脚本与 `AGENTS.md` 规格、`domain-design-guidelines.md` 的保留与填写）。新发现一条 P0：占位符扫描把成品共享指南 `docs/guides/application-development-workflow.md` 模板正文中的语法示例 `Skill: <name>` 误判为占位符，而本计划不修改该指南的模板正文，该验证键必然失败；另有一条 P3：临时索引命令多加了三个不会被扫描的根文件。
  修订：把该共享指南移出占位符扫描目标并注明原因；临时索引命令只添加 `docs`。
- dispatch review #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-3-9d1e6b42 to s-c-review-01
- 2026-12-04：iteration 3，共识 pass #review-r1-20261204-2026-12-04-2130-age-product-baseline-and-routing-plan-3-9d1e6b42
  同一评审者复核第 2 轮的两项发现：占位符扫描在成品共享指南上不再误报，当前命中只出现在本计划自己要填的七份骨架里；临时索引命令已只添加 `docs`；路径脚本对 14 个现存目标全部通过；七个验证键在 frontmatter、验证键定义、Proof 与 Exit Criteria 之间一一对应。评审读取文件时第 2 轮回执尚未落盘（P2），随后已补齐。

## Verification

- pass frontend-check exec-c-20261205 exit=0
- pass backend-verify exec-c-20261205 exit=0
- pass doc-timeliness exec-c-20261205 exit=0
- pass doc-references exec-c-20261205 exit=0
- pass doc-garbled exec-c-20261205 exit=0
- pass placeholder-scan exec-c-20261205 exit=0
- pass context-paths exec-c-20261205 exit=0

## Closure

- dispatch audit #audit-c1-20261205-2026-12-04-2130-age-product-baseline-and-routing-plan-1-8e4a2c6f to s-c-audit-01
- accepted #audit-c1-20261205-2026-12-04-2130-age-product-baseline-and-routing-plan-1-8e4a2c6f: 独立闭环审计接受——审计者区别于评审者与执行者，只读复跑五个文档验证键全部 exit=0（timeliness 62 docs、references 71 docs、garbled 89 docs 0 likely、placeholder 31 docs、context-paths 14 docs），并以 `_tmp/` 运行日志与构建产物佐证 `pnpm check`（18 文件 182 项）与 `mvn verify`（52 项：13 通过、39 跳过）及两条 Playwright 套件（3 + 3 通过）；真实 Git 索引前后均为空。
  审计依据：无 P0 / P1。协调者在末次评审后对计划所做的三处修订（README 合并重复链接、承接计划 A 审计 P2 的依赖图对齐、日志目标改为执行当日文件）被裁定为合法且执行正确；`AGENTS.md` 的 Hard Rules 1–11 编号、章节标题与全部被引用的锚点完好，新增的目录行 / 路由行 / 第 12–14 条 / 先读清单与计划规格一致；从 `README.md` → `AGENTS.md` → `docs/index.md` → `docs/roadmaps/README.md` 可到达全部 owner doc、两份路线图与全部日志，四个入口文件无死链；迁移路线图 34 个工作项逐字节未变（7 勾 / 27 未勾）；`application-development-workflow.md` 除新增小节外与安装器原始哈希一致；十份新 owner doc 无日期小节、无虚构指标，“无独立 MVP”忠于迁移前文档。
  遗留发现（不阻塞，须有承接方）：P2——`docs/context/project-context.md` 的 E2E 行仍写“未在 onboarding 中执行”，与本计划的实际运行不符；P2——`docs/guides/runtime-environment.md` 沿用 `corepack pnpm`，本机不可用。两条由同一承接方 `docs/roadmaps/onboarding-roadmap.md` 的 M1-WI11 承载（与本回执同一次编辑登记）。P3（无需承接方）：`AGENTS.md` 技能行的模板措辞“( + your shelf )”；安装器留下的空目录 `docs/plans/standalone/`、`docs/audits/2026/`；`feature-inventory.md` 基础底座一行的说明未点出 M1-WI3；日志第三条 Verification 与计划回执重复；Hard Rule 12 与 `project-context.md`、`product-scope.md` 各有一处重叠表述；依赖图说明写“只画硬依赖”而 M1 → M2、M3 → M4 是顺序边。
  记录评估：不写 bug note（纯文档工作，Playwright 间歇性已由 M1-WI6 承载）；写一条 lesson——`check-docs-garbled.mjs` 默认是诊断模式且只枚举已跟踪文件，单独的 exit=0 不构成证明，三份计划都不得不改用临时索引 + `--blocking`，该模式已重复出现（由 M1-WI11 承接写入）。

## Deferred But Adjudicated

### Playwright 间歇性失败不作为验证键

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本路线图三份计划不改产品代码与测试；失败已由 `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6 承接，结果按原样写入日志。
- Successor Required: `no`（已由 M1-WI6 承接）

### onboarding 路线图复选框的勾选

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 复选框由闭环审计通过后的协调者按 `docs/guides/roadmap-goal-execution.md` 勾选，不属于执行者的 Phase 范围。
- Successor Required: `no`
