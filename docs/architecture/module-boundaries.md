# Module Boundaries

## Purpose

定义 `w-data` 当前实时代码的所有权边界：应用外壳、`wdata-server` 各业务包的职责与依赖方向、前端共享层以及测试归属。

## Application Shells

- `apps/web`：React 工作台外壳（ContiNew UI 受控复制件），承载 TanStack 文件路由、导航、会话刷新、权限控制与业务页面。
- `/services/wdata-server`：独立 Spring Boot 业务应用（入口 `WdataApplication`，带 `@EnableScheduling`），承载已迁移领域的接口、持久化与外部集成。
- `/integrations/continew-admin`：ContiNew Admin 的补丁与覆盖层。覆盖层提供 `/wdata-identity` 下的身份与用户查询端点（`WdataIdentityController`）、菜单缓存刷新（`WdataMenuCacheRefresh`）、消息 WebSocket 的握手认证与处理器（`WdataWebSocketClientService`、`WdataWebSocketHandler`，由 `WdataWebSocketConfiguration` 登记，契约见 `docs/design/continew-foundation.md`）与 Liquibase 菜单种子，经 `/scripts/prepare-continew-admin.sh` 重放到独立目录。

## Implemented Domain Packages

依据 `/services/wdata-server/src/main/java/tech/wdata/` 下各包的 import 与 SQL 描述。主代码的包间 import 共十九条边（按源码的 import 语句逐包枚举）：`asset` → `datasource`（只允许其公开服务面）、`asset` → `linkage`、`asset` → `project`（只复用 `ProjectModels.Result`）、`asset` → `security`、`datasource` → `project`、`datasource` → `security`、`metadata` → `datasource`（只允许其公开服务面）、`metadata` → `project`（只复用 `ProjectModels.Result`）、`metadata` → `security`、`modeling` → `datasource`（只允许其公开服务面）、`modeling` → `project`（复用 `ProjectAccess` 与 `ProjectModels.Result`）、`modeling` → `security`、`project` → `linkage`、`project` → `security`、`quality` → `asset`（只允许其公开服务面）、`quality` → `datasource`（只允许其公开服务面）、`quality` → `project`（只复用 `ProjectModels.Result`）、`quality` → `security`、`scheduler` → `linkage`。`linkage` 不 import 任何业务包，`project` 与 `scheduler` 彼此不 import，`scheduler` 与 `security` 不 import 任何业务包，其他业务包不 import `modeling`、`metadata`、`asset` 与 `quality`；`ModuleBoundaryTest` 按编译后的类逐条守住这些方向。

| Package | Responsibility | Allowed Dependencies | Forbidden Dependencies | Owner Docs |
| --- | --- | --- | --- | --- |
| `tech.wdata.linkage` | 中立契约（只有接口与记录，不依赖 Spring 与 JDBC）：`project` 与 `scheduler` 之间的 `SchedulerProjectLinks`（项目侧访问调度关联行的唯一入口）与 `ProjectLinkTargets`（调度器侧访问项目行的唯一入口）；血缘的登记契约 `LineageLinks` 与 `LineageRegistration` / `LineageTask` / `LineageEnd`（任务域经它登记血缘，不 import 拥有表的资产域） | `java.util` | 不依赖 Spring、JDBC，也不 import `project`、`datasource`、`scheduler`、`security`、`modeling`、`metadata`、`asset` | `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md` |
| `tech.wdata.security` | 每请求身份校验（`IdentityFilter`）与 Admin 身份客户端（`IdentityClient`）：核验 Bearer 令牌、`X-Tenant-Id` 与平台权限，产出 `Principal` | Spring Web 与 HTTP 客户端 | 不依赖 `project`、`datasource`、`scheduler` | `docs/design/project-management.md`、`docs/design/continew-foundation.md` |
| `tech.wdata.project` | 项目、成员与项目角色权限（`ProjectController`、`ProjectService`、`ProjectAccess`、`ProjectRoleService`）；实现项目侧契约 `JdbcProjectLinkTargets`；同时承载跨包共享的响应封装 `ProjectModels.Result` 与全局异常处理 `ApiExceptionHandler` | `tech.wdata.security`、`tech.wdata.linkage` | 不依赖 `scheduler`、`datasource`；不读写 `wdata_scheduler_project`；不承载 DS 的 HTTP 或 API 细节 | `docs/design/project-management.md`、`docs/architecture/api-response-conventions.md` |
| `tech.wdata.datasource` | PostgreSQL 与 Doris 数据源管理、凭据加密（`DatasourceSecrets`）、连接测试与受授权的元数据发现（`PgDatasourceConnector`、`DorisDatasourceConnector`、`DatasourceService`、`DatasourceController`） | `tech.wdata.project`（复用 `ProjectAccess` 与 `ProjectModels.Result`）、`tech.wdata.security` | 不依赖 `tech.wdata.scheduler` | `docs/design/datasource-management.md` |
| `tech.wdata.modeling` | 数仓规划与数据标准：数仓分层、主题规划、数据分域、业务分类与分类-域关联、类目、数据元与代码表、规则 / 资产关联、标准登记、逻辑模型与模型字段、Doris 物化（数仓规划在 `ModelingController` / `ModelingService`，其余实体各有独立的 Service 与 Controller，共用包内的 `ModelingSupport` 与 `HierarchyCodes`） | `tech.wdata.project`（复用 `ProjectAccess` 与 `ProjectModels.Result`）、`tech.wdata.security`、`tech.wdata.datasource` 的公开服务面 | 不依赖 `tech.wdata.scheduler`；代码里不出现 `da_*`、`att_*`、`wdata_scheduler_project` 的 SQL；不被其他业务包 import | `docs/design/modeling-management.md` |
| `tech.wdata.metadata` | 元数据采集与管理：采集任务、采集范围、采集实例与实例日志、库登记、逐库采集比对与版本日志，以及结构化元数据的最新 / 定版列表、详情、手工登记与字段关联数据元（`CollectionTaskController` / `CollectionInstanceController` / `StructuredMetadataController` / `CollectionTaskService` / `StructuredMetadataService` / `CollectionRunner` / `CollectionCompare`，共用包内 `MetadataSupport`） | `tech.wdata.security`、`tech.wdata.datasource` 的公开服务面（发现、只读查询入口与不带调用者的内部发现）、`tech.wdata.project`（只复用 `ProjectModels.Result`） | 不依赖 `tech.wdata.scheduler` 与 `tech.wdata.modeling`；代码里不出现 `dm_*`、`dp_*`、`dpp_*`、`da_asset*`、`lineage_edge` 的 SQL；不被 `project`、`datasource`、`scheduler`、`security`、`linkage` import | `docs/design/metadata-management.md` |
| `tech.wdata.scheduler` | DolphinScheduler 项目客户端（`DolphinSchedulerProjectGateway`）、远端操作接口 `SchedulerProjectGateway`、关联表存储（`JdbcSchedulerProjectLinks`，含全部 `wdata_scheduler_project` 的 SQL）与异步创建 / 对账同步器（`SchedulerProjectSynchronizer`）；`JdbcSchedulerProjectLinks` 始终装配，`DolphinSchedulerProjectGateway` 与 `SchedulerProjectSynchronizer` 两个 Bean 只在 `wdata.scheduler.enabled=true` 时装配 | Spring JDBC、事务与 HTTP 客户端、`tech.wdata.linkage` | 不依赖 `project`、`datasource`、`security`；不读写 `att_project`；不向页面暴露 DS 协议细节 | `docs/design/project-management.md`、`docs/architecture/integration-and-transaction-patterns.md` |
| `tech.wdata.asset` | 资产目录与血缘：表类型资产的批量登记、列表、详情、字段快照编辑，数据预览与数据查询（都只经数据源域的只读查询入口），以及血缘存储 `lineage_edge`、登记契约的实现 `LineageService` 与一跳上下游查询（`AssetController` / `AssetService` / `LineageService`，共用包内 `AssetSupport`） | `tech.wdata.security`、`tech.wdata.datasource` 的公开服务面（发现与只读查询入口）、`tech.wdata.project`（只复用 `ProjectModels.Result`）；按批次决定可以 import `tech.wdata.modeling` 的公开只读服务面（当前实现没有 import，表单候选由页面直连建模接口） | 不依赖 `tech.wdata.scheduler`、`tech.wdata.metadata`、`tech.wdata.quality`；代码里不出现 `dm_*`、`dp_*`、`dpp_*`、`mc_*`、`att_*` 的 SQL；不被 `project`、`datasource`、`scheduler`、`security`、`linkage`、`metadata`、`modeling` import | `docs/design/asset-management.md` |
| `tech.wdata.quality` | 质量任务：基本信息、稽查对象与评测规则的整体保存、七类规则的表单校验与两种方言的条件（`QualityRules`），执行一次的触发、运行日志的列表与详情（`QualityTaskController`、`QualityLogController`、`QualityTaskService`、`QualityLogService`），进程内异步执行（`QualityRunner`），问题数据的分页与备注、抽查与资产的质量结果（都在 `QualityLogService`）；共用包内 `QualitySupport` | `tech.wdata.security`、`tech.wdata.datasource` 的公开服务面（发现、只读查询入口与片段校验、不带调用者的内部发现与 `selectInternal`）、`tech.wdata.project`（只复用 `ProjectModels.Result`）、`tech.wdata.asset` 的公开服务面（`AssetService.exists`）；按批次决定可以 import `tech.wdata.modeling` 的公开只读服务面（当前实现没有 import） | 不依赖 `tech.wdata.scheduler`、`tech.wdata.metadata`；代码里不出现 `dm_*`、`dp_*`、`mc_*`、`att_*`、`da_asset`、`da_datasource`、`lineage_edge`、`wdata_scheduler_project` 的 SQL；不被 `project`、`datasource`、`scheduler`、`security`、`linkage`、`metadata`、`modeling`、`asset` import | `docs/design/quality-management.md` |

### 调度关联的跨包契约

以下是源码与迁移 SQL 中的现状，与 import 无关：

- `wdata_scheduler_project` 是本地“项目与 DS 远端项目”的关联表（`/services/wdata-server/src/main/resources/db/migration/003-scheduler-projects.sql`），状态取值为 `PENDING`、`UNKNOWN`、`LINKED`、`FAILED`、`LEGACY`。它只由 `tech.wdata.scheduler` 读写：`JdbcSchedulerProjectLinks` 是唯一含该表 SQL 的类。
- 项目侧只经 `SchedulerProjectLinks` 访问关联行：`ProjectService.create` 在创建项目的同一事务中调用 `open` 写入一条默认 `PENDING` 的记录；`ProjectService.requestSchedulerRecheck` 调用 `requestRecheck` 把 `UNKNOWN` 或 `FAILED` 改回 `UNKNOWN` 以触发只查询复核；`ProjectService.delete` 调用 `statuses` 读取其状态做删除保护；`ProjectAccess.withPermissions` 调用 `statusesOf` 填充 `Project.schedulerStatus`。
- 调度器侧只经 `ProjectLinkTargets`（由 `tech.wdata.project` 的 `JdbcProjectLinkTargets` 实现）访问项目行：`SchedulerProjectSynchronizer.claimPending` 对每个候选调用 `tryLockActiveCode`（`FOR UPDATE SKIP LOCKED`），`claimUnknown` 调用 `isActive`，`link` 调用 `lockActiveCode`（`FOR UPDATE`）与 `assignCode`（回写 `att_project.code`）。`att_project` 只由 `tech.wdata.project` 读写。
- `ProjectModels.Project` 记录携带 `schedulerStatus`（取自关联表 `status`）与 `schedulerCanRecheck`（由 `ProjectAccess.withPermissions` 计算：调用者是该项目管理员且持有 `att:project:edit`）。前端 `apps/web/src/lib/api/project.ts` 以 `SchedulerProjectStatus` 类型与状态文案消费这两个字段。
- 这些边界由 `ModuleBoundaryTest` 守卫：它读取已编译的主代码类，对表名与包名同时匹配点分与斜杠两种形式；只检查主代码，测试代码对另一领域表的直接访问不在禁用范围内。

### 血缘登记的跨包契约

- `lineage_edge` 是 w-data 自己的血缘边表（`/services/wdata-server/src/main/resources/db/migration/020-lineage-edge.sql`），只由 `tech.wdata.asset` 读写：`LineageService` 是唯一含该表 SQL 的类。任务域将来登记血缘时只经 `tech.wdata.linkage` 的 `LineageLinks` 契约，不 import 资产域。
- 节点标识由 `tech.wdata.datasource` 生成（`lineageNode` 带调用者、`lineageNodeInternal` 不带调用者）：主机与端口是数据源的连接信息，资产域与任务域都不读 `da_datasource`，也不各自拼装标识。契约见 `docs/design/asset-management.md` 的「血缘」。
- 这条边界同样由 `ModuleBoundaryTest` 守卫：`lineage_edge` 只能出现在资产包，`linkage` 不依赖 Spring、JDBC 与任何领域包（含 `modeling`、`metadata`、`asset`）。

### 登记在册的偏离

- 现行目标规则（`docs/architecture/system-architecture.md` §4）：模块“不相互直接修改私有表或把 DS/SeaTunnel API 的细节传到页面”，DS 适配与远端调用独立封装。
- 与规则一致的部分：DS 客户端与远端调用全部封装在 `tech.wdata.scheduler`；`project` 包与页面不接触 DS 的地址、令牌或协议类型；`project` 与 `scheduler` 不直接读写对方领域内的表，跨包的数据与加锁经 `tech.wdata.linkage` 的两个契约传递。
- 仍在册的两处偏离：
  - 项目实体与页面携带调度关联状态字段（`schedulerStatus`、`schedulerCanRecheck`）。项目实体没有携带 DS 客户端或 DS API 细节；“关联状态字段是否属于规则要禁止的渗入”“关联表是否属于模块私有表”没有定论。这两个字段是页面显示关联状态与“重新核验”入口的唯一来源，按现状保留。
  - `ProjectService.delete` 的删除保护直接统计数据源域的表 `da_datasource_project_rel`（有效的数据源分配），而本文件规定 `project` 不依赖 `datasource`。这处偏离由 `docs/roadmaps/qdata-migration-roadmap.md` 的 M3-WI53 承接；它属于数据删除区域，规划与实施前待所有者批准。
- 涉及这两个契约或 `wdata_scheduler_project` 的改动按 `docs/context/ai-autonomy-policy.md` 的受保护区域处理（项目角色与权限、数据删除、外部集成）。

## Target Domain Modules

目标架构规划的八个领域模块（项目与访问、数据连接与发现、任务设计与发布、任务运行、数仓与模型、元数据 / 标准与质量、资产与数据服务、智能分析）及其接口契约见 `docs/architecture/system-architecture.md` §4，本文件不重复展开。

## Shared UI, Data, And State Layers

- **共享 UI**：`apps/web/src/components/ui` 为 shadcn/ui 基础控件，`apps/web/src/components` 为业务组合组件；页面私有组件放在路由目录同级的 `-components/`。
- **数据 / 服务层**：前端 HTTP API 请求统一经 `apps/web/src/lib/http.ts`（例外为 `apps/web/src/layouts/message-effects.tsx` 直接打开的消息 WebSocket——其地址与子协议列表由 `apps/web/src/lib/message-socket.ts` 构造——与 `apps/web/src/layouts/page-effects.tsx` 轮询 `index.html` 的 `fetch()`），业务接口按域分文件放在 `apps/web/src/lib/api/`（如 `project.ts`、`datasource.ts`）；后端每个业务包自带 Controller 与 Service。
- **状态层**：全局客户端状态在 `apps/web/src/stores`（zustand），服务端数据由 TanStack Query 管理。

## Test Ownership

- 前端单元测试：`apps/web/tests`（Vitest）。
- 前端浏览器回归：`apps/web/e2e`（Playwright）；项目与数据源回归分别由 `apps/web/playwright.project.config.ts` 与 `apps/web/playwright.datasource.config.ts` 配置，真实 Doris 数据源回归由 `apps/web/playwright.doris.config.ts` 配置，真实后端的消息 WebSocket 回归（需要隔离 Admin 在运行）由 `apps/web/playwright.websocket.config.ts` 配置。
- 后端单测与隔离集成测试：`/services/wdata-server/src/test`（JUnit Jupiter，按 `project`、`datasource`、`scheduler`、`security` 四个包对应组织；`ModuleBoundaryTest` 在 `tech.wdata` 包下守卫上述主代码边界）。
- Admin 覆盖层测试：`/integrations/continew-admin/overlay/continew-server/src/test`（JUnit Jupiter）；重放后位于 Admin 的 continew-server 模块内，随 Admin 的 `verify` 构建运行。

## Rule

If a recurring design argument depends on module ownership, write the answer here instead of re-litigating it in chat.
