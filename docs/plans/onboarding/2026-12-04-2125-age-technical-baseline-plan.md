---
status: active
mission: onboarding
work-item: M1-WI2
verify: [doc-timeliness, doc-references, doc-garbled, placeholder-scan, context-paths]
---

# 2026-12-04-2125-age-technical-baseline-plan AGE 技术基线：项目扫描、强制上下文与架构 owner docs

> Source: `docs/roadmaps/onboarding-roadmap.md` 的 M1-WI1、M1-WI2、M1-WI3、M1-WI4、M1-WI6（同一结果面：AGE 的“技术侧基线”反映真实仓库）
> Related: `docs/plans/onboarding/2026-12-04-2120-legacy-docs-migration-plan.md`（必须先闭环——本计划链接到的旧文档新路径由它落地）；`docs/plans/onboarding/2026-12-04-2130-age-product-baseline-and-routing-plan.md`（依赖本计划的 `project-context.md` 验证命令）

## Current Baseline

- `docs/context/project-context.md`、`codebase-map.md`、`ai-autonomy-policy.md` 与 `docs/architecture/` 下的 README / project-vision / system-baseline / module-boundaries / api-response-conventions / integration-and-transaction-patterns 仍是安装器复制来的模板：验证命令全是 `<fill real command>` 占位符，受保护区域是 `<payment>` 之类的示例。
- 前置计划落地后，`docs/architecture/system-architecture.md`（目标架构设计，255 行）、`system-architecture-diagram.md`，以及 `docs/design/`、`docs/requirements/`、`docs/references/` 下的旧文档已归位，可作为事实来源。
- 协调者于 2026-12-04 在本机核实、并经独立评审核对的事实（执行时须对照真实仓库复核，不得照抄）：
  - 前端 `apps/web`（包名 `continew-ui`，5.0.0-SNAPSHOT）：React ^19.3.1、Vite 8.0.5、TypeScript ^7.0.2、TanStack Router / Query / Table、Tailwind ^4.3.3、shadcn/ui、zustand、zod；oxlint + oxfmt；Vitest ^5.1.0；@playwright/test ^1.65.1；`engines.node` ^22.0.0；`packageManager` pnpm@12.9.1。脚本：`check` = `fmt:check && lint && typecheck && test && build`；`e2e:project`；数据源回归无 npm 脚本，用 `pnpm exec playwright test -c playwright.datasource.config.ts`。
  - 后端 `services/wdata-server`（`tech.wdata:wdata-server:0.1.0-SNAPSHOT`）：parent `top.continew.starter:continew-starter:3.0.0`，`java.version` 17，spring-boot-maven-plugin 4.1.1；依赖 spring-boot-starter-webmvc / jdbc / liquibase / validation、postgresql。包：`project`、`datasource`、`scheduler`、`security`。包间 import 关系（只此三类）：`datasource` 依赖 `project` 与 `security`；`project` 依赖 `security`；`scheduler` 不依赖其他业务包，也没有业务包 import 它。Liquibase：`services/wdata-server/src/main/resources/db/changelog.xml` + `db/migration/001…005*.sql`。
  - 身份服务：ContiNew Admin 从固定提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9` 经 `scripts/prepare-continew-admin.sh` 重放 `integrations/continew-admin/0001…0005*.patch` 并复制 `overlay/` 生成；Admin 实际消费 Starter 3.0.0 / Spring Boot 4.1.1 / Java 17 字节码；需要 PostgreSQL 与 Redis。
  - 本机工具链：Node v24.3.0；PATH 上的独立 `pnpm` 为 12.9.1（`corepack pnpm` 因缓存缺失 pnpm 12.9.1 而报 `MODULE_NOT_FOUND`）；默认 `java` 是 1.8，`/usr/libexec/java_home -v 17` 指向 GraalVM 17.0.12；Maven 3.9.16；Playwright 1.65.1 需要的 chromium_headless_shell-1255 未安装（缓存只有 1200），用 `WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`（系统 Chrome 158）可运行。
  - 实测退出码：在 `apps/web` 下 `pnpm check` → 0（18 个测试文件 182 项）；在 `services/wdata-server` 下 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` → 0（52 项，0 失败，39 项跳过——PostgreSQL / DS / 真实数据源测试需环境变量）；两条 Playwright 套件共 6 项，存在间歇性失败（首轮 4 过 2 败，重跑可全绿）。
  - 测试环境变量（来自源码 grep）：`WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`、`WDATA_TEST_DS_BASE_URL`、`WDATA_TEST_DS_TOKEN`、`WDATA_TEST_SOURCE_HOST/PORT/DATABASE/USER/PASSWORD`；运行变量：`WDATA_DB_URL/USER/PASSWORD/POOL_SIZE`、`WDATA_IDENTITY_BASE_URL`、`WDATA_PORT`、`WDATA_BIND_ADDRESS`、`WDATA_DATASOURCE_MASTER_KEY`、`WDATA_DATASOURCE_ALLOWED_HOSTS`、`WDATA_DS_ENABLED/BASE_URL/TARGET_ID/TOKEN`；基础底座回归脚本用 `WDATA_ADMIN_URL`、`WDATA_ADMIN_TOKEN`、`WDATA_ADMIN_TENANT_ID`、`WDATA_CONFIRM_ISOLATED_TEST`。
  - 前端结构：`apps/web/src/routes`（TanStack 文件路由；w-data 页面在 `apps/web/src/routes/(main)/(app)/basic/project` 与 `apps/web/src/routes/(main)/(app)/asset/datasource`）、`apps/web/src/lib/api/project.ts` 与 `datasource.ts`、`apps/web/src/lib/http.ts`、`apps/web/src/navigation/route-info.ts`、`apps/web/src/routeTree.gen.ts`（生成文件）；`apps/web/vite.config.ts` 把 `^/api/wdata/` 代理到 `VITE_WDATA_API_BASE_URL`（默认 `http://localhost:8100`），其余 `/api` 代理到 Admin。
  - 后端响应封装（以源码为准，写入文档前逐条打开类确认）：`tech.wdata.project.ProjectModels.Result<T>` 含 `boolean success, String code, String msg, T data`；`Result.ok` 的成功体是 `code="0"`、`msg="成功"`——与模板“成功响应不带 msg”的规则不同，按现状记录；`ApiExceptionHandler` 把 `ResponseStatusException` 转为真实 HTTP 状态码 + `success:false` 体（code 为状态码的字符串），校验失败返回 400；`IdentityFilter` 在身份校验失败时写出 `{"success":false,"code":"IDENTITY_DENIED","msg":"身份验证失败或身份服务不可用"}` 并直接返回（不带 `Cache-Control` 头）；`Cache-Control: no-store` 只在身份校验通过、请求继续向下传递之前设置。
- 工具的检查范围（决定文档里的路径与占位符写法）：
  - `tools/check-doc-references.mjs` 扫描 `docs/architecture|design|references|context|guides|skills|requirements`、`.agents/skills`、`AGENTS.md`、`docs/index.md`。它把 `docs/ apps/ tools/ .agents/ .githooks/ src/ lib/ tests/` 开头的反引号路径当作仓库根相对，把带前导 `/` 的路径直接跳过，把其余（如 `services/…`、`scripts/…`）按“相对本文档”解析——因此写入这些文档时，`services/`、`integrations/`、`scripts/`、`experiments/` 开头的路径一律写成带前导 `/` 的形式（如 `/scripts/prepare-continew-admin.sh`），`apps/web` 内的文件一律写全 `apps/web/...`。Markdown 链接指向仓库外（如兄弟检出 w-continew）会按本地路径判定失败，须改为正文文字。`路径:行号` 写法会被判失败，引用代码用符号名。
  - `tools/check-doc-timeliness.mjs` 扫描 `AGENTS.md`、`docs/index.md` 与 `docs/architecture|design|context|requirements|guides|skills`：不允许带日期的标题 / 列表项、“last updated”类元数据行与变更记录标题。
  - `tools/check-docs-garbled.mjs` 只枚举 `git ls-files docs`，而本路线图不提交 Git、AGE 骨架全部未跟踪——统一改用“临时索引”方式运行（见“验证键定义”）。
  - 随计划提供的两个一次性脚本（`docs/plans/onboarding/`）：`check-context-paths.mjs`（反引号内引用的仓库文件路径必须存在；会校验带前导 `/` 的路径）、`check-placeholders.mjs`（围栏感知的模板占位符与模板套话检查）。因此写入被扫描文档时，不要在正文（围栏之外）使用 `<...>` 形式的占位写法；环境变量示例里的 `<host>` 之类只能出现在围栏代码块内，或改用大写常量名。

## Goals

- `docs/input/project-scan.md` 记录一次真实的仓库扫描（技术栈、入口、验证命令与本机工具链注意事项），并带 `docs/guides/input-processing.md` 规定的文件头。
- `docs/context/` 三份强制上下文不含任何模板占位符与模板套话：验证命令全部是真实命令且每条都在本计划执行中运行过并记录退出码（需要外部服务而无法运行的明确标注“未执行”，不报绿）；受保护区域表替换为真实条目。
- `docs/architecture/` 六份模板文档被填成 w-data 的真实技术基线，如实反映现有代码（包括与旧文档目标不一致之处），并与已归位的 `system-architecture.md` 分工明确（前者是简短的稳定基线与入口并链接过去，后者是目标架构的详细设计权威；不逐条复制其内容）。
- 文档卫生与两个一次性脚本对全部活跃文档通过。

## Non-Goals

- 不填写 `docs/design/`、`docs/requirements/` 骨架、`docs/index.md`、`AGENTS.md`、`README.md`（由 `2026-12-04-2130-age-product-baseline-and-routing-plan.md` 负责）。
- 不改动 `system-architecture.md`、`system-architecture-diagram.md` 及 design / requirements / references / analysis 下的既有文档。
- 不改产品代码、测试、依赖版本；不提交、不推送、不暂存 Git（真实索引保持为空；乱码检查只用临时索引）。
- 不重新定义产品范围或验收口径：架构文档只沉淀既有 owner doc（系统架构设计、需求、切片文档）与代码中已经确定的事实，未决事项原样标注为未决；代码与旧文档的目标规则不一致时如实记录差异，不把被违反的规则写成现状。

## Task Route

- Type: `documentation-only change`（AGE onboarding 的技术侧基线）
- Owner Docs: `docs/guides/doc-organization.md`、`docs/architecture/system-architecture.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/design/continew-foundation.md`、`docs/design/project-management.md`、`docs/design/datasource-management.md`、`docs/guides/runtime-environment.md`
- Skill Selection Basis: 闭环审计参考 `common/design-doc-audit-prompt.md`（owner doc 是否反映真实行为）与 `common/index-routing-audit-prompt.md`；计划评审 / 闭环审计使用 `common/plan-audit-prompt.md`、`common/closure-audit-prompt.md`。

## Infrastructure And Config Prereqs

- 本机 Node、pnpm 12.9.1、JDK 17、Maven 可用；前端依赖已安装（`apps/web/node_modules`）。
- 执行位置：主检出目录（AGE 骨架尚未提交，见 `2026-12-04-2120-legacy-docs-migration-plan.md` 的同一说明）。

## 验证键定义

以下命令均在仓库根执行；`## Verification` 中的每个 `pass` 行只在该键的命令真实运行并 exit=0 之后写入。

```bash
# doc-timeliness
node tools/check-doc-timeliness.mjs

# doc-references
node tools/check-doc-references.mjs

# doc-garbled（临时索引让工具看到工作区里的全部文档，真实 Git 索引不动；--blocking 使“Likely garbled > 0”判为失败）
mkdir -p _tmp && rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs AGENTS.md README.md THIRD_PARTY_NOTICES.md && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking

# placeholder-scan
node docs/plans/onboarding/check-placeholders.mjs docs/context docs/architecture docs/input/project-scan.md

# context-paths
node docs/plans/onboarding/check-context-paths.mjs docs/context/project-context.md docs/context/ai-autonomy-policy.md docs/context/codebase-map.md docs/context/README.md docs/input/project-scan.md docs/architecture/README.md docs/architecture/project-vision.md docs/architecture/system-baseline.md docs/architecture/module-boundaries.md docs/architecture/api-response-conventions.md docs/architecture/integration-and-transaction-patterns.md
```

## Phase 1 — 项目扫描与强制上下文

Targets: `docs/input/project-scan.md`, `docs/context/project-context.md`, `docs/context/ai-autonomy-policy.md`, `docs/context/codebase-map.md`, `docs/context/README.md`
Skill: `none`

- [x] Add: 新建 `docs/input/project-scan.md`，文件头按 `docs/guides/input-processing.md` 的约定写 `status: new` 与 `processed: done`（本计划随即把它消费为 context 文档）。内容（中文）：仓库布局（`apps/web`、`/services/wdata-server`、`/integrations/continew-admin`、`/scripts`、`/experiments`、`docs/`）；技术栈与固定上游基线（qData `5a455b421e07c1ac567930b6e7547e3f4c110e23`、w-continew `d4268bc8f97bb90c98198c86f601b744fb70a6e8`、Admin `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`、Starter 3.0.0 / Spring Boot 4.1.1）；入口清单；测试分层与各自的环境变量 / 跳过规则；本机工具链注意事项（pnpm 版本核对、`corepack pnpm` 不可用的事实、JDK 17 选择、Playwright 浏览器）；“本次扫描实际运行的命令与退出码”表。
- [x] Proof: 在 `apps/web` 下依次运行并记录退出码到 `project-scan.md`：`pnpm --version`（须为 12.9.1）、`pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check`、`pnpm test`、`pnpm build`；在 `services/wdata-server` 下运行 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify`。运行后 `git status --short` 中 `apps/`、`services/` 不得出现新的已跟踪文件变更（`dist/`、`target/`、`test-results/` 均被忽略）。
- [x] Add: 填写 `docs/context/project-context.md`（中文正文；保留模板的章节结构：Purpose、Companion Context Files、Project Identity、Current Technical Baseline、Verification Commands、Optional Layers Currently In Use、AI Block Conditions、Notes For AI Agents）。要点：产品类型为“个人研究用数据平台：以 ContiNew Admin 为底座，参照 qData 开源版 1.6.9 逐步迁移数据平台能力；当前已实现 ContiNew 基础管理底座、项目管理、PostgreSQL 数据源首条切片，不是完整数据中台”；主要用户为个人研究者（单机研究环境，非生产部署）；`Documentation freshness` 写 `partially stale` 并在紧随其后的引用块中说明“owner docs 由 onboarding 依据真实仓库重建，待人工确认后改为 `fresh`——AI 不得自行标记为 fresh”；技术基线按 Current Baseline 所列事实填写；Verification Commands 表中每条命令都是真实命令，无法在 onboarding 中运行的（如 `Run app locally`，需 PostgreSQL / Redis / Admin）在该行注明前置条件与“未在 onboarding 中执行”；表后补一段工具链注意事项（pnpm 版本须等于 `packageManager`；后端命令需 JDK 17+，本机默认 Java 为 8；Playwright 需 `WDATA_E2E_BROWSER` 指向系统 Chrome 或先 `pnpm exec playwright install chromium`）；Optional Layers 只勾选实际维护的层（`docs/skills/`、`docs/analysis/`、`docs/references/`、`docs/input/`；`docs/audits/`、`docs/lessons/`、`docs/discussions/`、`docs/testing/` 未勾选）；AI Block Conditions 保留模板三条并补充项目专属硬停：改动项目 / 数据源 / DS 远端资源的删除路径而没有测试与 owner doc；改动 `IdentityFilter` / `IdentityClient` / Admin 身份覆盖层的跨应用身份与租户校验而没有真实 Admin 会话验证；改动凭据处理（`WDATA_DATASOURCE_MASTER_KEY` 加密、DS 令牌、允许连接主机名单）；更换固定上游基线（Admin 提交、补丁集、qData 基线提交）。Notes For AI Agents 补充：测试与实验只使用隔离数据库 / 容器 / 合成数据，不修改 w-continew 工作区、服务器既有容器和真实业务源；凭据只经环境注入，不写入仓库、日志、计划文件；前端工作先读 `apps/web/AGENTS.md`。模板 Notes 中那句含字面量占位符的提醒（“…while commands still contain `<fill real command>` placeholders”）改写为不含尖括号占位写法的等价表述，否则占位符检查会失败。
- [x] Add: 填写 `docs/context/ai-autonomy-policy.md`：保留模板全部规则原文（英文）；`Reviewer availability` 设为 `subagent` 并注明“宿主无法派发独立子代理时按 `none` 处理”；Protected Areas 表替换为真实条目（英文规则词保持 `ask first` / `plan-first` / `none`）：跨应用身份与租户校验、项目角色与权限（`IdentityFilter`、`IdentityClient`、`ProjectAccess`、`ProjectRoleService`、Admin 身份覆盖层）→ `plan-first`，证据为 `docs/design/project-management.md` + 后端权限回归 + 真实 Admin 会话验证；数据删除（项目 / 数据源删除、DS 远端项目删除）→ `ask first`，证据为 owner doc + 隔离库迁移与备份恢复演练 + 测试；数据库 / 模型形状（`db/migration` 下的 SQL、`db/changelog.xml`、Admin 覆盖层 changelog）→ `plan-first`，证据为 owner doc + 隔离 PostgreSQL 迁移回归；凭据与密钥（主密钥加密、DS 令牌、允许连接主机名单、补丁与日志中的明文凭据）→ `ask first`，证据为 owner doc + 凭据不泄露测试 + 日志检查；外部集成（DolphinScheduler 项目客户端与适配器、数据源连接器，以及尚未接入的 SeaTunnel / Doris / AgentScope）→ `plan-first`，证据为集成契约 owner doc + 真实隔离实例契约测试 + 未知结果 / 重复请求故障测试；部署与上游基线（Admin 固定提交、补丁集、`/scripts/prepare-continew-admin.sh`、qData 基线提交）→ `ask first`，证据为干净目录重放构建证据 + 上游差异说明；payment → `none`。表前加一段引用块：“本表由 onboarding 依据既有文档与代码提出，待人工确认；确认前对任何存疑项按更严格一档执行。在人工确认之前，本表中 AI 提出的 `plan-first` / `none` 条目不得被当作放宽自主度的依据。”
- [x] Add: 填写 `docs/context/codebase-map.md`（中文正文，保留三张表的结构与 `Last Verified` / `Confidence` 列，日期统一写 2026-12-04；表头中的示例值 `Last Verified` 保留，表格单元格里不得残留尖括号占位写法）：Entry Points（前端应用、后端应用、Admin 集成层、测试、配置、脚本与实验资产；路径按 Current Baseline 所列的完整形式并逐一 `ls` 核实）；Common Change Routes（新增 w-data 页面：`apps/web/src/routes/(main)/(app)/…` 下的路由文件 → `apps/web/src/lib/api/` 下对应域的接口文件（如 `project.ts`）→ 后端 controller / service + 迁移 → `/integrations/continew-admin/overlay/…/wdata/` 菜单种子 → `pnpm check` + 对应 Playwright 回归；新增接口：`/services/wdata-server` 对应包的 controller + `ProjectAccess` 权限检查 + 测试；改模型 / schema：在 `db/migration` 新增 `00N` 编号的 SQL 并登记到 `db/changelog.xml`，在隔离 PostgreSQL 上验证；改权限：`ProjectAccess`、`ProjectRoleService`、菜单种子 SQL、`apps/web/src/lib/permission.ts`；修 UI 行为：路由组件 + `-components/` + `apps/web/e2e/` 回归；改 Admin 集成：`/integrations/continew-admin/` 补丁或覆盖层 + 重放脚本）；Large Or Fragile Files（`apps/web/src/routeTree.gen.ts` 生成文件禁止手改；`apps/web/pnpm-lock.yaml`；`/services/wdata-server/src/main/resources/db/migration/` 只追加；`WdataIdentityController.java`、`IdentityClient.java`、`IdentityFilter.java` 身份边界；`DatasourceSecrets.java` 加密；`DolphinSchedulerProjectGateway.java`、`SchedulerProjectSynchronizer.java` 未知结果语义；`/experiments/` 下的证据文件只读）；Project-Specific Search Hints（保留模板首条关于 `plan-status.mjs` 的提示；内容锚点用类名 / 符号名；不写 `路径:行号`）。
- [x] Fix: 更新 `docs/context/README.md` 的“Read These First”保持不变，仅在末尾加一行：项目特有的运行 / 部署说明在 `docs/guides/runtime-environment.md`，不在 context 内展开。
- [x] Proof: 本阶段的占位符与路径检查只覆盖本阶段目标（`docs/context`、`docs/input/project-scan.md`）：`node docs/plans/onboarding/check-placeholders.mjs docs/context docs/input/project-scan.md` 与 `node docs/plans/onboarding/check-context-paths.mjs docs/context/project-context.md docs/context/ai-autonomy-policy.md docs/context/codebase-map.md docs/context/README.md docs/input/project-scan.md` 均 exit=0（architecture 目录在 Phase 2 填写后才纳入，合并检查在 Phase 3）。

Exit Criteria:

- [x] 三份 context 文档与扫描文件不含模板占位符与模板套话；Verification Commands 表中没有任何一条被标注为通过而实际未运行。
- [x] 受保护区域表不含尖括号示例项，payment 为显式 `none`，并带有“待人工确认、确认前不得用于放宽自主度”的声明。
- [x] No owner-doc update required beyond `docs/context/` itself（本阶段只沉淀既有事实）。

## Phase 2 — 架构 owner docs

Targets: `docs/architecture/README.md`, `docs/architecture/project-vision.md`, `docs/architecture/system-baseline.md`, `docs/architecture/module-boundaries.md`, `docs/architecture/api-response-conventions.md`, `docs/architecture/integration-and-transaction-patterns.md`
Skill: `none`

- [x] Add: `docs/architecture/README.md`（中文正文）——修正模板阅读顺序的编号跳号；阅读顺序：`project-vision.md` → `system-baseline.md` → `module-boundaries.md` → `system-architecture.md`（目标架构详细设计权威）→ 其余专题文档；owner doc 清单列出目录下全部八份文档及各自负责的一个主题；写明优先级：`system-architecture.md` 对目标模块 / 接口 / 任务运行契约是权威，`docs/analysis/2026-12-01-1000-w-data-target-architecture.md` 保存版本证据与迁移细节、与之冲突时以 `system-architecture.md` 为准。
- [x] Add: `project-vision.md`——产品目标（以 w-continew 所跟踪的 ContiNew Admin 为底座，参照 qData 开源版 1.6.9 重建数据集成、研发、元数据、建模、质量、治理、资产、数据服务与 AI 能力；个人研究用途）；主要用户；必须保持为真的约束（qData 的业务语义、菜单、表单、字段与 UX 是对照基线；PostgreSQL 业务库；DolphinScheduler 统一调度；SeaTunnel Zeta 执行集成；Doris 数仓；AgentScope 承载 AI；现阶段不新增消息队列；不直接写 Admin / DS 内部表；固定上游基线可重放；保留 qData 与 ContiNew 的许可与标识声明）；明确的非目标（不以首条链路成功宣称完整替换；不承诺端到端 exactly-once；不是高可用生产形态；不静默丢弃 qData 可达能力）；首个里程碑的成功标准指向 `docs/roadmaps/qdata-migration-roadmap.md` 的阶段门槛；AI 不得自行代决的人工决策点用一两句概括类别（AgentScope 语言与模型 / 数据外发、组件版本与硬件、跨应用身份与 Worker 隔离、接入的源库与敏感数据范围、原 qData 其余组件的替代方案、许可与分发），逐条清单只链接 `system-architecture.md` §10，不在此复制。
- [x] Add: `system-baseline.md`——运行形态（React 工作台 → ContiNew Admin 身份 / 菜单 + wdata-server 业务服务；PostgreSQL 保存 Admin 自有库与 wdata 业务 schema；Redis 供 Admin；DolphinScheduler 可选；目标组件 SeaTunnel Zeta、Doris、AgentScope 尚未接入）；前端 / 后端 / 数据访问（Spring JDBC + Liquibase SQL 迁移，无 ORM；Admin 侧为 MyBatis）/ 状态管理（zustand 全局状态 + TanStack Query 服务端状态）/ 测试栈 / 构建与打包 / 部署形态（业务服务默认只监听回环地址；生产构建使用同源 `/api`，反向代理保持相同路由）/ 必须集成的外部系统；Stable Rules（依赖方向：页面 → 应用接口 → 领域模块；wdata-server 不写 Admin 或 DS 内部表；跨库无事务；复用 ContiNew UI 组件层，不引入第二套 UI 库；`routeTree.gen.ts` 不手改；禁止的捷径：明文凭据入库 / 入日志、以 HTTP 成功代替业务成功、以演示或占位数据冒充已迁移能力）。与 `project-context.md` 的技术栈条目保持逐项一致，不重复验证命令。
- [x] Add: `module-boundaries.md`——应用外壳（`apps/web`、`/services/wdata-server`、`/integrations/continew-admin`）；已实现领域包的职责、允许依赖、禁止依赖与管辖的 owner doc，按真实代码描述而不是按旧文档的目标描述：先读四个包的 import 与 SQL，写明 `scheduler` 封装 DolphinScheduler 客户端与同步器、不依赖其他业务包也无人 import 它；`project` 依赖 `security`，并通过关联表状态向页面暴露 `schedulerStatus` / `schedulerCanRecheck`（见 `ProjectModels.java`、`ProjectService.java`、`ProjectAccess.java`）；`datasource` 依赖 `project` 与 `security`；DS 的 HTTP / API 细节不进入 `project` 与页面。旧路线图曾把“不把 DS 客户端渗入项目实体和页面”写为目标规则——把它与真实代码的差异（项目模型携带调度关联状态字段）如实记录为一条待裁决事项：要么由人在 `docs/roadmaps/qdata-migration-roadmap.md` 登记工作项，要么在本文件标注为已知的现状偏离；不得把被违反的规则写成现状，也不得擅自改代码。目标模块（`system-architecture.md` §4 的八个模块）只用一句话概括并链接，不逐条复制；共享 UI / 数据层 / 状态层 / 测试归属（前端单测在 `apps/web/tests`，浏览器回归在 `apps/web/e2e`，后端测试在 `/services/wdata-server/src/test`）。
- [x] Add: `api-response-conventions.md`——按真实代码重写模板内容（先读 `ProjectModels.java`、`ApiExceptionHandler.java`、`IdentityFilter.java`、`IdentityClient.java`、`ProjectService.java` 与 `DatasourceService.java` 抛出的 `ResponseStatusException`、前端 `apps/web/src/lib/api/project.ts`、`datasource.ts` 与 `apps/web/src/lib/http.ts` 对 wdata 响应的处理）：wdata-server 的 `Result<T>` 封装、成功码 `"0"` 以及成功体带 `msg: "成功"` 的现状（与模板“成功响应不带 msg”不同，按现状记录并指出这是既有约定，改动需走计划）；业务预期失败使用真实 HTTP 状态码（400 / 403 / 404 / 409 等）而非 500，500 只留给真正未预期的错误；身份校验失败的固定体（不含 `Cache-Control`）与通过校验后响应上的 `Cache-Control: no-store`；ID 以字符串传输；ContiNew Admin 自身接口沿用上游约定（不在本仓库修改）。模板中“业务失败一律 HTTP 200”的规则与本服务不符，须删除并以实测结论取代。
- [x] Add: `integration-and-transaction-patterns.md`——按真实代码与 design 文档重写（先读 `SchedulerProjectSynchronizer.java`、`DolphinSchedulerProjectGateway.java`、`DolphinSchedulerProjectGatewayTest.java`、`docs/design/project-management.md`）：本地优先（先落库登记“结果待确认”再发远端创建；崩溃后只查询不重发）；幂等与去重（同一 DS 实例远端 code 全局唯一；随机稳定名称 + 描述标记用于识别，标记不是认证凭据）；未知结果的归属（超时 / 断连 / 响应丢失 → 查询对账，无法唯一确认时保持未知并阻止发布）；远程调用在数据库事务之外；Admin / wdata / DS 三个库之间无跨库事务；凭据只经环境注入、不进 `rawScript` / 日志；目标态规则（单写准入、迟到提交、fencing）只链接 `system-architecture.md` §6，不在此重复。
- [x] Proof: 本阶段结束运行“验证键定义”中的 `doc-timeliness`、`doc-references`、`placeholder-scan`、`context-paths` 四条命令（`doc-garbled` 留到 Phase 3），全部 exit=0；两份按代码重写的文档中每条结论都能指到具体类 / 方法或 design 文档的小节。

Exit Criteria:

- [x] 六份架构文档不含模板占位符与模板套话（包括“Delete this file if it does not apply”“## Fill In”“Optional starter skeleton”之类）。
- [x] `system-baseline.md` 与 `project-context.md` 对技术栈的描述无冲突；`module-boundaries.md` 中每个包名在 `/services/wdata-server/src/main/java/tech/wdata/` 下存在，所述依赖关系与实际 import 一致。
- [x] No owner-doc update required beyond `docs/architecture/` itself。

## Phase 3 — 一致性复核与日志

Targets: `docs/logs/2026/12-04.md`, `docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`
Skill: `none`

- [x] Proof: 在仓库根依次运行“验证键定义”中的五条命令并记录退出码（键名与命令一一对应）；再运行 `node tools/plan-status.mjs --check docs/plans/onboarding/2026-12-04-2125-age-technical-baseline-plan.md`，除“等待闭环审计”类提示外不得有结构错误。
- [x] Proof: 交叉核对——`system-baseline.md` 的每条技术栈条目能在 `project-context.md` 找到一致表述；`codebase-map.md` 列出的文件路径全部存在；`api-response-conventions.md` 与 `integration-and-transaction-patterns.md` 的结论与所引代码一致（逐条打开所引文件确认，特别是 `Cache-Control` 的设置时机与 `Result.ok` 的响应体）。
- [x] Add: 在 `docs/logs/2026/12-04.md` 当日实时条目追加 `AI decision:` 两条——`Documentation freshness` 暂记为 `partially stale`、受保护区域表标记为待人工确认（理由：模板禁止 AI 在无人工确认时把文档标为 fresh 或放宽自主度）；`module-boundaries.md` 如实记录项目模型携带调度关联状态字段与旧目标规则的差异，留待人工裁决；`Verification:` 一条——Phase 1 实际运行的各命令及退出码（范围说明：PostgreSQL / DS / 真实数据源测试因缺少隔离环境未运行）。

Exit Criteria:

- [x] 五个验证键全部 exit=0 并已写入本计划 `## Verification`。
- [x] `docs/logs/` updated。

## Execution

- Executor: s-b-exec-01

## Draft Review Record

会话标识说明：`s-<计划>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261204-2026-12-04-2125-age-technical-baseline-plan-1-b48e0d7f to s-b-review-01
- 2026-12-04：iteration 1，共识 fail #review-r1-20261204-2026-12-04-2125-age-technical-baseline-plan-1-b48e0d7f
  冷启动独立评审（只读）。P0：`check-docs-garbled.mjs` 只枚举 `git ls-files`，在本路线图“不提交、用 mv 移动”的前提下会崩溃，且不加 `--blocking` 时发现乱码也 exit 0；P1：事实包把 `Cache-Control: no-store` 错写成身份失败响应也带有（源码中失败分支直接 return），并遗漏 `Result.ok` 带 `msg`；P1：占位符扫描的正则对模板自带的一句字面量误报、对 autonomy-policy / codebase-map / architecture 骨架的大量占位符漏报；P1：计划内引用路径的写法会直接导致引用检查与路径脚本失败（`scripts/…` 无前导斜杠、`src/…` 缺 `apps/web/`、路径脚本漏列三个文件）；P1：`module-boundaries.md` 的指令“scheduler 不得渗入项目实体与页面”与真实代码矛盾（`ProjectModels.Project` 携带 `schedulerStatus` 等字段）；P2：自主度措辞、§10 / §4 的重复、Phase 1 检查范围越界。评审同时确认：工具链事实（Node / pnpm / corepack / JDK / Maven / Playwright / Chrome）、仓库结构事实、`partially stale` 的处理均正确。
  修订：乱码检查改为临时索引 + `--blocking`；更正 `IdentityFilter` 与 `Result.ok` 的事实并要求逐条打开类确认；新增围栏感知的 `check-placeholders.mjs` 取代 grep；统一路径写法约束并补全路径脚本的文件列表；`module-boundaries.md` 改为如实描述并登记差异；`project-vision.md` 改为概括加链接；自主度声明补充“人工确认前不得用于放宽自主度”；Phase 1 的检查范围收窄到本阶段目标。
- dispatch review #review-r1-20261204-2026-12-04-2125-age-technical-baseline-plan-2-a3c5e7f1 to s-b-review-01
- 2026-12-04：iteration 2，共识 pass #review-r1-20261204-2026-12-04-2125-age-technical-baseline-plan-2-a3c5e7f1
  同一评审者复核第 1 轮的六项发现：全部确认已解决——临时索引方式的乱码检查经源码确认安全（子进程继承 `GIT_INDEX_FILE`、`_tmp/` 已忽略、`--blocking` 为正确门槛）；`IdentityFilter` 与 `Result.ok` 的事实已更正；占位符脚本对已归位的架构文档与 Java 泛型无误报；路径写法约束与路径脚本的文件列表完整；`module-boundaries.md` 改为如实描述并登记差异。遗留一条 P3：占位符脚本对孤立的 `<YYYY-MM-DD>`、斜杠连接与转义竖线三种模板写法有盲区——已在脚本中补齐并验证。

## Verification

- pass doc-timeliness exec-b-20261204 exit=0
- pass doc-references exec-b-20261204 exit=0
- pass doc-garbled exec-b-20261204 exit=0
- pass placeholder-scan exec-b-20261204 exit=0
- pass context-paths exec-b-20261204 exit=0
- pass doc-timeliness exec-b-20261205-r2 exit=0
- pass doc-references exec-b-20261205-r2 exit=0
- pass doc-garbled exec-b-20261205-r2 exit=0
- pass placeholder-scan exec-b-20261205-r2 exit=0
- pass context-paths exec-b-20261205-r2 exit=0

## Closure

- dispatch audit #audit-b1-20261205-2026-12-04-2125-age-technical-baseline-plan-1-7c2e9b14 to s-b-audit-01
- accepted #audit-b1-20261205-2026-12-04-2125-age-technical-baseline-plan-1-7c2e9b14: 独立闭环审计接受——审计者区别于评审者与执行者，只读复跑五个验证键全部 exit=0（timeliness 62 docs、references 68 docs、garbled 88 docs 0 likely、placeholder 13 docs、context-paths 11 docs），真实 Git 索引前后均为空。
  审计依据：机械门槛无结构错误、Phase 与 Exit Criteria 全部勾选；对照源码确认约 60 条事实陈述（package.json 全部版本与脚本、pom 坐标与依赖、三条包间 import 边、`IdentityFilter` 的 `Cache-Control` 设置时机与失败体、`Result.ok` 响应体、各处 HTTP 状态码含 422/502/503、全部 `WDATA_*` 变量与七个环境变量门控、`findMenuByPath` 位置、Liquibase 路径、pnpm 版本切换行为、JDK 17 路径、三个上游提交、调度 Bean 的开关联动）；`Documentation freshness` 为 `partially stale` 且带待确认说明，受保护区域表无示例行、payment 为 `none`、带“不得用于放宽自主度”声明；验证命令表逐行如实（未执行的标明未执行，39 项跳过被称为跳过）；规范性文档无日期标题、无行号引用、路径写法合规；执行窗口内只有计划目标文件、日志顶部小节与计划文件发生变化。
  遗留发现（不阻塞）：P2——`system-baseline.md` 与 `module-boundaries.md` 写“前端所有请求经 `apps/web/src/lib/http.ts` 发出”过满，工作台消息 WebSocket（`apps/web/src/layouts/message-effects.tsx`）与对自身 `index.html` 的 `fetch()`（`apps/web/src/layouts/page-effects.tsx`）不经该封装，承接方为本计划的执行者返修；P3——`docs/input/project-scan.md` 一处 `services/` 缺前导斜杠；P3——`system-baseline.md` 的“业务 schema”措辞（迁移中无 `CREATE SCHEMA`）；P3——`project-context.md` Build 行“并产出可执行 JAR”在本次运行中未被观察到（JAR 未变更时未重写）。
  记录评估：不写 bug note（纯文档工作）；暂不写 lesson（规则措辞过满属一次性细节，再出现再提升）。
- dispatch audit #audit-b2-20261205-2026-12-04-2125-age-technical-baseline-plan-2-3d8f5a1e to s-b-audit-01
- accepted #audit-b2-20261205-2026-12-04-2125-age-technical-baseline-plan-2-3d8f5a1e: 第 2 轮确认接受——同一审计者复核第 1 轮遗留的 P2 与三条 P3 返修，只读复跑五个验证键全部 exit=0，真实 Git 索引前后均为空。
  返修核实：`system-baseline.md` 与 `module-boundaries.md` 已把请求封装规则限定为“HTTP API 请求”并点名两处例外（`message-effects.tsx` 直接建立的消息 WebSocket、`page-effects.tsx` 轮询自身 `index.html` 的 `fetch()`），审计者对照 `apps/web/src` 确认这是 `http.ts` 之外仅有的两处网络调用，表述完整不过满；`project-scan.md` 的路径写法、业务表位置措辞（独立业务库或部署期预建的业务 schema，服务内无 `CREATE SCHEMA`）、Build 行去掉未观察到的“产出可执行 JAR”均已修正；四个文件除被修改的行外与第 1 轮读取时一致。
  记录评估不变：不写 bug note，不写 lesson。

## Deferred But Adjudicated

### Playwright 间歇性失败不作为本路线图的验证键

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划及同批 onboarding 计划不改产品代码与测试；失败已被 `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6 承接。把不稳定套件设为交付键会让纯文档计划的交付随机失败。
- Successor Required: `no`（已由 M1-WI6 承接）
