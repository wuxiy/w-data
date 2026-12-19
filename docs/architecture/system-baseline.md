# System Baseline

## Purpose

记录 `w-data` 当前已实现的技术基线：运行形态、技术栈与必须保持成立的稳定规则。验证命令与工具链注意事项维护在 `docs/context/project-context.md`，本文件不重复。

## Current Implementation Baseline

- **Runtime shape**：React 工作台（`apps/web`）在浏览器中运行，请求两个独立后端——ContiNew Admin（登录、用户、角色、租户、菜单与基础管理）和业务服务 `/services/wdata-server`（项目、项目角色、PostgreSQL 与 Doris 数据源、数据建模与 Doris 物化、元数据采集与结构化元数据、资产目录与数据查询、血缘存储、质量任务，以及可选的 DolphinScheduler 项目关联）。业务服务每次请求都向 Admin 核验身份。PostgreSQL 保存 Admin 自有库，以及位于独立业务库或部署期预先创建的业务 schema 中的 w-data 业务表（见 `docs/guides/runtime-environment.md`）；Redis 供 Admin 使用；DolphinScheduler 项目关联默认关闭；目标组件 SeaTunnel Zeta、Doris 数据写入、AgentScope 尚未接入（建模物化只经已登记的 Doris 数据源执行一条建表语句）。
- **Frontend stack**：`apps/web`（`continew-ui`，`5.0.0-SNAPSHOT`）——React `^19.3.1`、Vite `8.0.5`、TypeScript `^7.0.2`、TanStack Router（文件路由）、TanStack Query、TanStack Table、Tailwind CSS `^4.3.3`、shadcn/ui（base-nova 风格）、zustand、zod；`engines.node` `^22.0.0`、`packageManager` `pnpm@12.9.1`。
- **Backend stack**：`/services/wdata-server`（`tech.wdata:wdata-server:0.1.0-SNAPSHOT`）——parent `top.continew.starter:continew-starter:3.0.0`、Spring Boot 4.1.1、Java 17、Spring WebMVC + Spring JDBC + Liquibase + Validation + PostgreSQL 驱动与 MySQL Connector/J（Doris），无 ORM；业务包 `project`、`datasource`、`scheduler`、`security`、`modeling`、`metadata`、`asset`、`quality`，另有中立契约包 `linkage`（调度关联与血缘登记两个契约，边界见 `module-boundaries.md`）。独立身份服务是固定提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9` 的 ContiNew Admin，由 `/scripts/prepare-continew-admin.sh` 重放补丁与覆盖层生成，消费 Starter 3.0.0 / Spring Boot 4.1.1 / Java 17，依赖 PostgreSQL 与 Redis。
- **State management approach**：全局客户端状态（认证会话、偏好、页签、项目上下文）用 zustand（`apps/web/src/stores`）；服务端数据用 TanStack Query。
- **Data access approach**：业务服务用 `NamedParameterJdbcTemplate` 直接写 SQL，事务用 `@Transactional`（`project` 包）或 `TransactionTemplate`（`datasource`、`scheduler` 包）；`modeling` 包以 `@Transactional` 为主，要访问目标数据库的写入（资产关联）与分步的物化链用 `TransactionTemplate` 把短事务和事务外的步骤分开；`metadata`、`asset`、`quality` 三个包用 `TransactionTemplate`，进程内异步执行（采集、质量）只把短事务用于写运行记录，读目标数据源都在事务之外；表结构只经 Liquibase SQL 迁移演进（`/services/wdata-server/src/main/resources/db/changelog.xml` 登记的 `001`–`023` SQL）。Admin 侧为 MyBatis-Plus 与 Liquibase，表与菜单种子由覆盖层入口 `db.changelog-wdata-postgresql.yaml` 管理。
- **Testing stack**：前端为 Vitest（`apps/web/tests`）与 `@playwright/test`（`apps/web/e2e`），静态检查为 oxlint 与 oxfmt；后端为 JUnit Jupiter（`spring-boot-starter-test`，`/services/wdata-server/src/test`），依赖外部系统的集成测试按 `WDATA_TEST_*` 环境变量启用。
- **Build and package tools**：前端用 Vite 8.0.5 与 pnpm 12.9.1；后端用 Maven 与 `spring-boot-maven-plugin` 4.1.1 打包为可执行 JAR；Admin 用 Maven 从重放后的目录构建。
- **Deployment shape**：业务服务默认只监听回环地址（`WDATA_BIND_ADDRESS` 默认 `127.0.0.1`，`WDATA_PORT` 默认 `8100`）。开发时 `apps/web/vite.config.ts` 把 `/api/wdata/` 代理到 `VITE_WDATA_API_BASE_URL`（默认 `http://localhost:8100`），其余 `/api` 代理到 `VITE_API_BASE_URL`（Admin）。生产构建使用同源 `/api`，反向代理须保持相同路由，并限制对两个后端的直接访问。
- **External platforms or enterprise systems this app must integrate with**：当前集成 ContiNew Admin（身份与菜单事实源，必选）与 DolphinScheduler（项目关联，可选）。Doris 支持数据源登记、只读发现、只读查询与建模物化的建表（只建表、不写数据）；qData 的 MongoDB 质量明细与 Neo4j 血缘由业务库 PostgreSQL 替代（见 `system-architecture.md`）；目标架构另规划 SeaTunnel Zeta、Doris 数据写入与 AgentScope，见 `system-architecture.md`。

## Stable Rules

**必须保持的依赖方向：**

- 页面 → 应用接口（`apps/web/src/lib/api/`）→ 领域模块（`/services/wdata-server` 的业务包）。
- 前端 HTTP API 请求经 `apps/web/src/lib/http.ts` 发出，两处例外为 `apps/web/src/layouts/message-effects.tsx` 中直接建立的消息 WebSocket 与 `apps/web/src/layouts/page-effects.tsx` 中轮询自身 `index.html` 的 `fetch()`；后端包间依赖方向以 `module-boundaries.md` 为准。

**数据与事务边界：**

- `wdata-server` 不直接读写 Admin 或 DolphinScheduler 的内部表；与两者的交互只经 HTTP。
- Admin 数据库、w-data 业务库与 DolphinScheduler 数据库之间没有跨库事务。

**UI 与状态层：**

- 复用 `apps/web/src/components/ui` 与 `apps/web/src/components` 的 ContiNew 组件层，不引入第二套 UI 库。
- `apps/web/src/routeTree.gen.ts` 由路由插件生成，不手改。

**禁止的捷径：**

- 明文凭据入库、入补丁或入日志。
- 以 HTTP 成功代替业务成功，或在远端结果未知时假定失败并重发。
- 以演示或占位数据冒充已迁移的 qData 能力。

## Update Rule

当支持的基线变化时，在同一变更中更新本文件；技术栈条目须与 `docs/context/project-context.md` 保持一致。
