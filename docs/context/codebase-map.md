# Codebase Map

## Purpose

本文件为 AI 代理提供实时仓库的紧凑索引，避免反复搜索目录与 import。

保持其足以路由常见工作，不写成完整架构文档。

表中日期为最近一次对照实时仓库核实的日期；`Confidence` 表示该行与实时仓库的吻合程度（`high` 为路径与步骤均已逐一打开或列出核实），不代表该行验证步骤中的外部系统（隔离 PostgreSQL、真实 Admin 会话、干净目录重放）已经通过。

## Entry Points

| Area | Path | Notes | Last Verified | Confidence |
| --- | --- | --- | --- | --- |
| Frontend app | `apps/web/package.json`、`apps/web/vite.config.ts`、`apps/web/src/routes` | ContiNew UI 复制件；w-data 页面在 `apps/web/src/routes/(main)/(app)/basic/project` 与 `apps/web/src/routes/(main)/(app)/asset/datasource`（各含 `route.tsx` 与同级 `-components/`；数据源列表已接入 `useListTable`、`DataTable`、`TableToolbar`、`TablePagination` 共享列表设施，含 `datasource-list.tsx`、`datasource-columns.tsx`、`datasource-status.tsx`、`datasource-form.tsx`、`datasource-project-picker.tsx`、`datasource-detail.tsx`、`datasource-metadata.tsx`） | 2026-12-16 | high |
| Frontend API & HTTP | `apps/web/src/lib/http.ts`、`apps/web/src/lib/api/project.ts`、`apps/web/src/lib/api/datasource.ts` | 统一请求封装（超时、错误提示、401 刷新、租户 ID 头）与按业务域分文件的接口定义（含 `listDataSources` 排序参数、`changeDataSourceStatus`、`deleteDataSources` 单条与批量删除、`testDataSource` 连接测试与 `testFailureReason` 失败原因提取、`dataSourceSslModeLabels` SSL 标签映射、`project.ts` 导出的 `DIRECTORY_PERMISSIONS` 人员目录白名单镜像，以及 `listCurrentProjects` 筛选分页） | 2026-12-16 | high |
| Backend app | `/services/wdata-server/pom.xml`、`/services/wdata-server/src/main/java/tech/wdata/WdataApplication.java` | Spring Boot 业务服务，包 `project`、`datasource`、`scheduler`、`security` 与中立契约包 `linkage`（`SchedulerProjectLinks`、`ProjectLinkTargets`：`project` 与 `scheduler` 互不 import，经它传递数据与加锁；关联表的 SQL 只在 `scheduler/JdbcSchedulerProjectLinks`，项目行的访问只经 `project/JdbcProjectLinkTargets`；主代码包边界由 `tech.wdata.ModuleBoundaryTest` 守卫） | 2026-12-17 | high |
| Admin integration | `/integrations/continew-admin/0001-enable-postgresql-driver.patch` 至 `/integrations/continew-admin/0005-keep-log-on-truncated-response.patch`、`/integrations/continew-admin/overlay`、`/integrations/continew-admin/overlay/continew-server/src/test` | 5 个重放补丁与覆盖层（身份控制器 `WdataIdentityController`、菜单缓存刷新 `WdataMenuCacheRefresh`、消息 WebSocket 握手认证与处理器 `WdataWebSocketClientService` / `WdataWebSocketHandler` / `WdataWebSocketConfiguration`、Liquibase 菜单种子）及其单元测试与装配断言 | 2026-12-05 | high |
| Tests | `apps/web/tests`、`apps/web/e2e`、`apps/web/playwright.websocket.config.ts`、`apps/web/playwright.permissions.config.ts`、`apps/web/e2e/safe-diagnostics.spec.ts`、`apps/web/e2e/safe-diagnostics.ts`、`apps/web/e2e/member-api.ts`、`/services/wdata-server/src/test`、`/integrations/continew-admin/overlay/continew-server/src/test` | Vitest 单测（24 个文件、201 项，含数据源目录权限白名单镜像、SSL 标签映射与测试失败原因取值的单元测试）、Playwright 浏览器回归（项目与数据源两条 w-data 模拟接口套件先构建再由预览服务器提供页面，数据源模拟套件 50 项含行内启停、列显隐、排序、行多选、行内删除与批量删除、表单字段与默认值、取消重开、测试失败原因、详情抽屉逐行与表单项目选择筛选（含人员目录异常后的降级与恢复）；另有需要真实后端的消息 WebSocket 回归 `apps/web/e2e/websocket-reconnect.spec.ts`、普通成员权限套件 `apps/web/e2e/datasource-permissions.spec.ts` 21 项与隔离 Doris 套件 `apps/web/e2e/datasource-doris.spec.ts` 1 项）、权限套件的泄漏回归 `apps/web/e2e/safe-diagnostics.spec.ts`（经 `apps/web/e2e/safe-diagnostics.check.mjs` 以合成哨兵与回环桩服务重放密码填写失败、服务端异常消息与失败时的页面快照，并检查数据源项目关联探针的输出；与权限套件共用 `apps/web/e2e/member-api.ts` 的接口与登录辅助，以及 `apps/web/e2e/safe-diagnostics.ts` 里不带出密码与服务端消息的诊断函数）、JUnit Jupiter 后端单测与按环境变量启用的隔离集成测试（数据源批量删除的契约与关联保护在 `tech.wdata.datasource.DatasourceBatchDeletePostgresTest`，新增、修改、详情与连接测试契约在 `tech.wdata.datasource.DatasourceFormContractPostgresTest`；项目与调度解耦的用例在 `tech.wdata.ModuleBoundaryTest`（主代码包边界守卫，无门控）、`tech.wdata.scheduler.SchedulerWiringTest`（关联存储始终装配，无门控）、`tech.wdata.scheduler.SchedulerClaimOrchestrationTest`（认领的候选遍历，替身）、`tech.wdata.scheduler.SchedulerProjectPostgresTest` 与 `tech.wdata.project.ProjectRolePostgresTest`（真实 PostgreSQL 上的认领、冲突与回滚））、Admin 覆盖层的单元测试与装配断言（重放后在 Admin 的 continew-server 模块内运行） | 2026-12-17 | high |
| Config | `/services/wdata-server/src/main/resources/application.yml`、`/services/wdata-server/src/main/resources/db/changelog.xml`、`apps/web/.env.development`、`apps/web/.env.production`、`apps/web/playwright.project.config.ts`、`apps/web/playwright.datasource.config.ts`、`apps/web/playwright.websocket.config.ts`、`apps/web/playwright.permissions.config.ts`、`apps/web/playwright.doris.config.ts` | 服务端口与监听地址、数据库、身份服务、凭据加密、DS 开关、前后端代理地址与 Playwright 配置（project 与 datasource 两份先构建再由预览服务器提供页面，websocket 与 permissions 启动开发服务器） | 2026-12-09 | high |
| Scripts & experiments | `/scripts/prepare-continew-admin.sh`、`/scripts/verify-continew-foundation.mjs`、`/scripts/verify-continew-notice.mjs`、`/scripts/verify-websocket-handshake.mjs`、`/scripts/verify-datasource-association.mjs`、`/scripts/verify-project-scheduler-contract.mjs`、`/scripts/isolated-stack.sh`、`/scripts/test-isolated-stack.sh`、`/scripts/isolated-doris-stack.mjs`、`/scripts/isolated-doris-stack.sh`、`/scripts/test-isolated-doris-stack.sh`、`/scripts/verify-datasource-liquibase.sh`、`/scripts/verify-e2e-under-load.sh`、`/scripts/qdata-reference/build.mjs`、`/scripts/qdata-reference/ledger.mjs`、`/scripts/qdata-reference/anchors.mjs`、`/scripts/qdata-reference/evidence.mjs`、`/experiments` | Admin 干净目录重放脚本、基础底座回归脚本、消息 WebSocket 握手探针、数据源项目关联探针（对隔离 Admin 与业务服务运行九个检查：登录、项目与数据源合成数据的建立与删除、带标记关联的解除、删除保护、未认证拒绝；用法见 `docs/guides/runtime-environment.md`）、调度契约探针 `/scripts/verify-project-scheduler-contract.mjs`（对隔离 Admin、业务服务与一次性库运行四个检查：新建项目的待关联记录与接口字段、`PENDING` 下重新核验被拒、`FAILED` 下重新核验成功、`UNKNOWN` 阻止删除而 `PENDING` 可删除；用法同上）、隔离全栈运行器、运行器的替身故障测试 `/scripts/test-isolated-stack.sh`（不接真实 Docker：以替身覆盖前置核对、启动与清理失败、就绪超时、日志脱敏、两实例争锁，以及被中断时整棵进程树的停止与无关进程不受影响）、隔离后端与全栈运行器 `/scripts/isolated-doris-stack.mjs`（入口 `/scripts/isolated-doris-stack.sh`；放行判定 `plan`、期望汇总行 `expectedSummary` 与派发 `dispatch` 是可测单元，替身测试 `/scripts/test-isolated-doris-stack.sh` 不接真实 Docker）、两条模拟接口浏览器套件的加压验证脚本、qData 参照清单生成与校验脚本（从快照重新生成并校验 `docs/references/qdata-1.6.11/` 下的清单，用法见该目录 README）、业务域逐项台账校验脚本（按 `docs/references/qdata-1.6.11/ledgers/<域>/scope.json` 现算锚点并校验台账，用法见各域台账总览）、台账锚点漂移检查脚本（对已提交的台账行按最后一次提交时被引用行的内容核对漂移并给出建议行号，对未提交的行只查行号越界；与台账校验脚本一起接入 `ledger` 验证键）、qData 候选依据只读工具（`--tables` 按表列出 `@TableName` / XML 或 Java 引用 / 建表语句依据，`--ui` 按前端文件角色列出菜单、路由、引用方或首个导出依据，只读快照不写文件，用法见 `docs/references/qdata-1.6.11/README.md`）；`/experiments` 为隔离 PoC 的脚本与证据 | 2026-12-17 | high |

## Common Change Routes

| Task Type | Start Here | Then Check | Verification | Last Verified | Confidence |
| --- | --- | --- | --- | --- | --- |
| 新增 w-data 页面 | `apps/web/src/routes/(main)/(app)/` 下新建路由目录与 `route.tsx` | `apps/web/src/lib/api/` 对应域的接口文件（如 `apps/web/src/lib/api/project.ts`）→ `/services/wdata-server` 对应包的 controller / service 与迁移 → `/integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/` 下的菜单种子 SQL → `apps/web/src/navigation/menu.ts` 的菜单路径匹配 | 在 `apps/web` 运行 `pnpm check`，并补充或运行对应的 Playwright 回归 | 2026-12-04 | high |
| 新增后端接口 | `/services/wdata-server` 对应业务包的 Controller | `ProjectAccess` 权限检查、Service、`ApiExceptionHandler` 的状态码映射、`/services/wdata-server/src/test` 下的回归 | JDK 17 下 `mvn verify`；涉及隔离库的用例需设置 `WDATA_TEST_DB_URL` 等变量 | 2026-12-04 | high |
| 修改模型 / schema | `/services/wdata-server/src/main/resources/db/migration/` 下新增 `00N` 编号的 SQL | 登记到 `/services/wdata-server/src/main/resources/db/changelog.xml`，同步 Service 与 Models | 在已执行迁移的隔离 PostgreSQL 上运行 `mvn verify` | 2026-12-04 | high |
| 修改权限 | `ProjectAccess`、`ProjectRoleService` | `/integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/` 下的菜单种子 SQL、`apps/web/src/lib/permission.ts`、`wdata_project_permission` 权限码种子 | 后端权限回归 + `pnpm check` + 真实 Admin 会话验证 | 2026-12-04 | high |
| 修复 UI 行为 | `apps/web/src/routes/(main)/(app)/` 下对应路由组件与同级 `-components/` | `apps/web/src/navigation/route-info.ts` 的标题与图标解析、`apps/web/e2e/` 下的回归用例 | 在 `apps/web` 运行 `pnpm check` 并运行对应 Playwright 回归 | 2026-12-04 | high |
| 修改 Admin 集成 | `/integrations/continew-admin/` 下的补丁或 `overlay/` | `/scripts/prepare-continew-admin.sh` 的重放顺序、`WdataMenuCacheRefresh` 的菜单缓存刷新、覆盖层的消息 WebSocket 握手类及其测试（握手契约见 `docs/design/continew-foundation.md`） | JDK 21 及以上下干净目录重放并构建 Admin，再运行隔离 Admin 回归脚本与消息 WebSocket 握手探针 | 2026-12-05 | high |

## Large Or Fragile Files

| Path | Risk | Preferred Approach |
| --- | --- | --- |
| `apps/web/src/routeTree.gen.ts` | TanStack Router 插件自动生成的路由树，手改会被覆盖 | 不手改；改动 `apps/web/src/routes` 后由 `pnpm dev` 或 `pnpm build` 重新生成，生成结果随改动一起提交 |
| `apps/web/pnpm-lock.yaml` | 固定上游基线的依赖快照，随意改动会造成版本漂移 | 安装始终使用 `pnpm install --frozen-lockfile`；升级依赖须有明确计划 |
| `/services/wdata-server/src/main/resources/db/migration/` | Liquibase 校验已执行的迁移，改写历史文件会破坏升级 | 只追加新的 `00N` 编号 SQL 并登记到 `changelog.xml`，在隔离 PostgreSQL 上验证 |
| `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java`、`/services/wdata-server/src/main/java/tech/wdata/security/IdentityClient.java`、`/services/wdata-server/src/main/java/tech/wdata/security/IdentityFilter.java` | 跨应用身份与租户隔离边界，错误改动会导致越权或拒绝服务 | 受保护区域；改动后必须以真实 Admin 会话验证 |
| `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketClientService.java`、`/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketHandler.java` | 消息 WebSocket 握手凭证通道：错误改动会让未认证连接通过，或使凭证进入协商响应与日志 | 受保护区域（Admin 身份覆盖层与凭据传输）；保持覆盖层单元测试与装配断言、握手探针 `/scripts/verify-websocket-handshake.mjs` 与浏览器回归的覆盖，改动后重跑 |
| `/services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceSecrets.java` | AES-GCM 凭据加解密，密文与租户 / 数据源标识绑定；密钥遗失后历史密文无法恢复 | 受保护区域；保持 `DatasourceSecretsTest` 覆盖，禁止明文凭据进入日志 |
| `apps/web/e2e/safe-diagnostics.ts`、`apps/web/e2e/member-api.ts`，以及 `apps/web/e2e/datasource-permissions.spec.ts`、`apps/web/e2e/datasource-doris.spec.ts` 与 `apps/web/e2e/safe-diagnostics.spec.ts` 各自的 `afterEach` | Playwright 在用例失败时把 action 的参数写进 reporter，并把页面的可访问性快照（含密码框的值与页面上的服务端消息）写进 `error-context.md`，没有受支持的配置项可以关掉；删掉 `afterEach`、让 `fill` 的错误原样抛出，把 `msg` 放进错误对象，或对含服务端消息的元素用 `toContainText`，都会重新引入泄漏，而通过的套件不会报警 | 接口与登录辅助只放在 `apps/web/e2e/member-api.ts`，失败只用 `responseFailure` 构造错误；两条真实后端套件填写口令统一用 `fillPasswordSafely`，界面服务端提示只用 `getByText` 加 `toBeVisible`（不用 `toContainText`），直接调用接口只断言状态码；动过失败路径就在 `apps/web` 内跑 `pnpm e2e:diagnostics`（守住共用辅助与探针，对重新引入泄漏的实现会失败） |
| `/services/wdata-server/src/main/java/tech/wdata/scheduler/DolphinSchedulerProjectGateway.java`、`/services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectSynchronizer.java` | 远端创建与未知结果对账的状态机，误改会导致重复创建或错误认领 | 受保护区域；保持“先落库、未知结果只查询不重发”的不变量；关联表的 SQL 只放在 `JdbcSchedulerProjectLinks`，对项目行的加锁与回写只经 `ProjectLinkTargets` |
| `/services/wdata-server/src/main/java/tech/wdata/linkage/`、`/services/wdata-server/src/test/java/tech/wdata/ModuleBoundaryTest.java` | `project` 与 `scheduler` 之间的中立契约与它的守卫；让契约包依赖 Spring / JDBC / 领域包，或在两个领域包里直接写对方领域表的 SQL、import 对方，都会破坏包边界而编译照常通过 | 改动两个包的依赖方向或表归属时保持守卫通过；守卫同时匹配点分与斜杠两种形式，新增同类边界时在守卫里加断言 |
| `/experiments` | 隔离 PoC 的证据文件与脚本 | 只读参考，不在常规开发中修改 |

## Project-Specific Search Hints

- Consumer plan inventory: `node tools/plan-status.mjs --list`; unfinished query: `--unfinished`. Use built-in Read tools for actual plan content. The delivery workflow is in `docs/guides/roadmap-goal-execution.md`.
- 常用文件模式：`apps/web/src/routes/(main)/(app)/` 下的 `route.tsx` 与 `-components/`、`apps/web/src/lib/api/` 按域分文件的接口、`/services/wdata-server/src/main/java/tech/wdata/` 下按包组织的 Java 源码、`/services/wdata-server/src/main/resources/db/migration/` 下的编号 SQL。
- 常用内容锚点（类名 / 方法名）：`IdentityFilter`、`IdentityClient`、`ProjectAccess`、`ProjectRoleService`、`ApiExceptionHandler`、`DatasourceSecrets`、`PgDatasourceConnector`、`DorisDatasourceConnector`、`SchedulerProjectSynchronizer`、`DolphinSchedulerProjectGateway`、`SchedulerProjectLinks`、`ProjectLinkTargets`、`JdbcSchedulerProjectLinks`、`JdbcProjectLinkTargets`、`ModuleBoundaryTest`、`WdataWebSocketClientService`、`findMenuByPath`（定义在 `apps/web/src/navigation/menu.ts`，由 `apps/web/src/navigation/route-info.ts` 调用）。
- 禁止手改的生成文件：`apps/web/src/routeTree.gen.ts`。

## Update Rule

当变更引入新的主要入口、移动公共代码、新增测试位置或反复导致代理重新探索同一路径时，同步更新本文件。

若表中路径缺失、仍含占位符或实时 import 与本图矛盾，不得将本图视为权威；须先核实实时仓库并更新本图或将对应行标为 `low` 置信度再实施。

若 `Last Verified` 距今较久、早于重大结构变更，或任务触及某一行路由的边界，依赖该行前先核实实时仓库。低置信度行在实时核实后不阻断低风险工作，但受保护区域、迁移或跨模块的工作应在实施前更新该行。
