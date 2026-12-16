---
status: active
mission: qdata-migration
work-item: M3-WI35
verify: [backend, runner-tests, admin-session-verify, browser, ledger, docs]
---

# 2026-12-07-0200-project-scheduler-decoupling-plan `project` 与 `scheduler` 解耦

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M3-WI35；`docs/architecture/module-boundaries.md` 的“调度关联的跨包事实”与“登记在册的偏离”；`docs/architecture/system-architecture.md` §4 的依赖方向
> Related: M3-WI53（承接 `ProjectService.delete` 直接读取数据源域的表，待所有者批准开始）；M3-WI15（在本计划交付之后单独交付）；M4-WI21（接入 DolphinScheduler 实例后重开真实 DS 契约测试）

## Current Baseline

- 本节的行号以 `7d97c37` 为准；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令（2026-12-16 复核）。
- 所有者决定（2026-12-16，原话「WI35：批准；证据选 b；第三处立工作项」，记录在 `docs/logs/2026/12-16-qdata-migration.md`）：批准「契约」一节的设计；外部集成的证据取「`DolphinSchedulerProjectGateway` 零改动，加 PostgreSQL 集成测试里的状态机回归」，`backend-ds-it` 键移出本计划并登记为残余项；`ProjectService.delete` 直接读取数据源域的表由新增的 M3-WI53 承接，不在本计划范围。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 53，勾选 23、未勾选 30。WI35 在 M3 块、排在 WI13 之前，行尾标注所有者 2026-12-16 的批准与证据选择。
- 两个包的主代码之间没有任何 Java import（`grep -rn "tech.wdata.scheduler" services/wdata-server/src/main/java/tech/wdata/project` 与把两个包名对调的反向检索都是 0 行）。耦合全部经 SQL 字符串发生——技术栈是 Spring JDBC 加 Liquibase，没有 ORM、Mapper XML 或注解 SQL，全部 SQL 都是内联字符串。
- `tech.wdata.project`（主代码 6 个类）直接读写调度关联表 `wdata_scheduler_project` 的 SQL 共 4 条（`grep -n "wdata_scheduler_project" services/wdata-server/src/main/java/tech/wdata/project/*.java`）：`ProjectService.create` 插入默认 `PENDING` 的行，与项目插入在同一事务（`ProjectService.java:100`）；`ProjectService.delete` 读取该项目全部关联行的 `status` 做删除保护（`:131`）；`ProjectService.requestSchedulerRecheck` 把 `UNKNOWN` 或 `FAILED` 改回 `UNKNOWN`（`:172`）；`ProjectAccess.withPermissions` 批量读取 `status` 填充 `schedulerStatus`（`ProjectAccess.java:85`）。
- `tech.wdata.scheduler`（主代码 3 个类）直接读写项目表 `att_project` 的 SQL 共 4 条，全部在 `SchedulerProjectSynchronizer`：`claimPending` 用 `att_project JOIN wdata_scheduler_project … FOR UPDATE OF p SKIP LOCKED` 选取并锁住项目行，取到锁后把关联行改为 `UNKNOWN`，更新不是恰好 1 行时本轮返回空（`SchedulerProjectSynchronizer.java:58`、`:66`）；`claimUnknown` 以项目 `del_flag='0'` 为对账条件（`:77`）；`link` 先 `SELECT code FROM att_project … FOR UPDATE` 判断本地编号冲突（`:138`），关联行改为 `LINKED` 之后 `UPDATE att_project SET code=…` 回写（`:153`）。
- 全部 Java 源码里含 `wdata_scheduler_project` 的行共 17 条：`project` 主代码 4、`scheduler` 主代码 6、`scheduler` 测试 5、`project` 测试 2。`scheduler` 的测试另有 6 行 SQL 直接读写 `att_project`、1 行读写 `att_project_user_rel`，并在 `SchedulerProjectPostgresTest.java:24-26` import 了 `ProjectAccess`、`ProjectRoleService`、`ProjectService` 三个类。
- 接口面：`ProjectModels.Project` 记录携带 `schedulerStatus` 与 `schedulerCanRecheck`（后者由 `ProjectAccess.withPermissions` 计算：调用者是项目管理员且持有 `att:project:edit`）；唯一的调度专属端点是 `POST /wdata/projects/{id}/scheduler/recheck`（`ProjectController.java:90`）。前端以 `schedulerStatus`、`schedulerCanRecheck` 与该端点消费的行共 9 行：`apps/web/src/lib/api/project.ts` 3、`project-list.tsx` 4、`project-detail.tsx` 2（`grep -rn -E "schedulerStatus|schedulerCanRecheck|scheduler/recheck" apps/web/src`），页面不接触 DS 的地址、令牌或协议类型。
- 装配：`SchedulerProjectSynchronizer` 与 `DolphinSchedulerProjectGateway` 带 `@ConditionalOnProperty(name = "wdata.scheduler.enabled", havingValue = "true")`，该属性取自 `WDATA_DS_ENABLED`（`services/wdata-server/src/main/resources/application.yml:20`，默认 false）；集成关闭时项目照常创建，关联记录保持 `PENDING`。
- 直接构造 `ProjectService` 或 `ProjectAccess` 的测试位置分布在 8 个文件（`grep -rln -E "new (ProjectService|ProjectAccess)\(" services/wdata-server/src/test/java`）：`project` 包的 `ProjectPostgresTest`、`ProjectRolePostgresTest`、`ProjectCurrentFilterPostgresTest`，`scheduler` 包的 `SchedulerProjectPostgresTest`，以及 `datasource` 包的 `DatasourceServicePostgresTest`、`DatasourceSnapshotPostgresTest`、`DatasourceBatchDeletePostgresTest`、`DatasourceFormContractPostgresTest`。这两个类的构造函数一旦增加契约参数，这些位置都要跟着传入真实的契约实现。
- 测试（2026-12-16 以 `bash scripts/isolated-doris-stack.sh --backend` 实测）：`mvn verify` 共 96 项、94 通过、2 项跳过（真实 DolphinScheduler 的 `SchedulerProjectDolphinTest`，需要本计划不再使用的 DS 实例），随后 `DorisDatasourceConnectorLiveTest` 7 项通过。其中 `project` 与 `scheduler` 包的用例按 `@Test` 行计是 `ProjectPostgresTest` 1、`ProjectRolePostgresTest` 8、`ProjectCurrentFilterPostgresTest` 1、`SchedulerProjectPostgresTest` 8、`DolphinSchedulerProjectGatewayTest` 3、`SchedulerProjectDolphinTest` 2。PostgreSQL 集成测试由隔离运行器注入一次性库真实运行，库按编号带好 `001` 至 `006` 六个迁移。
- 仓库里没有任何守护包边界的机制：`services/wdata-server/pom.xml` 只声明了 `spring-boot-maven-plugin`（`grep -c -i archunit services/wdata-server/pom.xml` 为 0），没有 ArchUnit、Checkstyle 或架构测试（`find services/wdata-server/src -name ModuleBoundaryTest.java` 为空）。
- 同类的另一处偏离（不在本计划范围，由 M3-WI53 承接）：`ProjectService.delete` 有 1 条 SQL 直接统计数据源域的表 `da_datasource_project_rel`（`ProjectService.java:144`），而所有者文档写的是 `project` 不依赖 `datasource`。`datasource` 主代码没有读写项目表的 SQL（0 行），对 `tech.wdata.project` 的 import 有 3 行，属文档允许的方向。
- 数据源台账引用的仓库文件里没有 `ProjectService.java`、`ProjectAccess.java`、`SchedulerProjectSynchronizer.java` 与任何测试类，只有 `ProjectController.java` 2 处，而本计划不改它。所以本计划的代码改动不让台账行号锚点漂移，`ledger` 键（台账检查加锚点检查）用来证明这一点。
- 自治约束：本工作项触及三个受保护区域——项目角色与权限（`ProjectAccess`，`plan-first`）、外部集成（`SchedulerProjectSynchronizer`，`plan-first`）、数据删除（删除保护逻辑，`ask first`）。所有者 2026-12-16 已批准设计并对证据来源作出选择；实施在本计划的增量评审通过后开始。

## Goals

- 两个包的主代码里不再有读写对方领域表的 SQL：`wdata_scheduler_project` 只由 `tech.wdata.scheduler` 读写，`att_project` 只由 `tech.wdata.project` 读写。
- 跨包的数据与加锁经一个显式、狭窄的契约传递；两个领域包互不 import；页面看到的接口形状（路径、字段、状态码、文案）与数据库形状（不加迁移）都不变。
- 现行的事务与加锁语义按“契约”一节的对照表逐条保持：创建项目与写入待关联记录同一事务；认领先锁项目行再改关联行；删除保护在持有项目行锁时判断；回写 `att_project.code` 只发生在关联行改为 `LINKED` 之后。
- 加一道机械的边界守卫，防止回退。

## Non-Goals

- 不改 DolphinScheduler 的协议适配（`DolphinSchedulerProjectGateway` 与 `SchedulerProjectGateway` 的行为和接口不动），不接入 SeaTunnel 或 Doris，不实现远端删除或历史认领（WI13）。
- 不改前端、接口路径、响应字段、状态取值与文案；不加、不改 Liquibase 迁移。
- 不把 `ProjectService.delete` 对 `da_datasource_project_rel` 的直接读取纳入解耦（登记为由 M3-WI53 承接的已知偏离）。
- 不拆 Maven 模块，不引入 ArchUnit；测试代码对另一领域表的直接 SQL 与测试里的跨包 import 不在禁用范围内（守卫只检查主代码）。

## Task Route

| 要做的事 | 先读 |
| --- | --- |
| 改动涉及的两个包、契约与测试 | `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/design/project-management.md`、`docs/context/codebase-map.md`、`docs/context/ai-autonomy-policy.md` |
| 验证命令与隔离环境 | `docs/context/project-context.md`、`docs/guides/runtime-environment.md`、`docs/input/project-scan.md` |
| 隔离 Admin 的启动与登录方式 | `/scripts/verify-datasource-association.mjs`（在隔离运行器里经真实 Admin 登录、调用业务接口并执行 SQL 的探针先例）、`/scripts/isolated-doris-stack.mjs`（运行器）、`docs/guides/runtime-environment.md` |
| 提交与收尾 | `docs/guides/plan-authoring-and-execution.md`、`docs/guides/roadmap-goal-execution.md`、`docs/guides/log-writing.md`、`docs/guides/testing-writing.md`、`docs/lessons/05-plans-must-not-waive-required-evidence-in-protected-areas.md` |

## Infrastructure And Config Prereqs

- 一切数据库、Redis 与 Doris 都由隔离运行器 `/scripts/isolated-doris-stack.mjs`（入口 `/scripts/isolated-doris-stack.sh`）新建一次性容器提供：唯一标识的 `wi18-postgres-*`、`wi18-redis-*`、`wi18-doris-*` 容器，绑定回环随机端口，结束时清理并输出 `WI18 cleanup verified`。**不启动、不停止、不修改任何预存容器**（`wdata-p2-local-20261204`、`wdata-p2-local-redis-20261204`、`continew-admin-test-app-test-1`、`continew-admin-test-redis-test-1`、`continew-admin-test-mysql-test-1`、`nema-portal`、`everglow-p6-pg`、`everglow-docling`、`teacheros-postgres`），运行前后用 `docker ps -a` 核对它们仍是退出状态。
- 运行器现在只放行四种命令（`/scripts/isolated-doris-stack.mjs:243`）：`--backend`、关联探针、关联探针加权限套件、Doris 套件；本计划在 Phase 4 为调度契约探针增加一种。运行器有两个宿主锁：`--backend` 模式用 `wdata-wi18-backend.lock`，其余模式用 `wdata-wi19-isolated-stack.lock`，两个锁之间不互斥，所以模式之间靠纪律串行——不要并发运行任何两个模式；非 `--backend` 模式要求 5173 端口空闲。
- 键的先后：`admin-session-verify` 与 `browser` 使用的业务服务可运行包由 `--backend` 模式的构建产生，可运行包不在载荷摘要里。这两个键必须在同一次代码定稿之后的 `backend` 键之后运行，之后不得再改代码。
- 运行器只保留每个子进程输出的最后 64KB，并在窗口内核对三个测试类的汇总行。本计划新增的用例若把早期类的汇总行挤出窗口，`backend` 键会在 tests 阶段以不透明的失败退出；遇到时按运行器缺陷处理（写进执行记录并由协调者安排），不放宽运行器的核对。
- 数据删除区域的「隔离库迁移与备份恢复演练」由 `/scripts/verify-datasource-liquibase.sh` 执行：它自建带标签的一次性 PostgreSQL 容器并在结束时删除（输出 `isolated PostgreSQL removed`），不经隔离运行器，也不触碰预存容器。
- `--backend` 模式：新建一次性库 `wi18_test`，按编号应用 `001` 至 `006` 六个迁移（编号即依赖顺序，`003` 的外键指向 `001` 建的 `att_project`），注入 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD` 与 Doris 目标变量后运行 `mvn verify`，再单独运行 `DorisDatasourceConnectorLiveTest`。它要求 `mvn verify` 汇总行的跳过数恰为 2（`SchedulerProjectDolphinTest`）。
- 非 `--backend` 模式：运行器用 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`（JDK 21；被 Git 忽略，缺失时按 `/scripts/prepare-continew-admin.sh` 重放构建，不改补丁）启动 Admin，用 `services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar`（JDK 17，由 `--backend` 的构建产生）启动业务服务（`WDATA_DS_ENABLED=false`，调度集成关闭），两者各用一个数据库，并关闭登录验证码。向探针注入 `WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME`、`E2E_PASSWORD` 与 `WDATA_PROBE_SQL_COMMAND`（经容器内的 `psql` 访问业务库 `wi18_biz` 的命令前缀；业务表在模式 `wdata` 下，SQL 要带模式名）。
- 前置：Docker（OrbStack）运行且本地已有 `postgres:16-alpine`、`redis:7.2.17`、`apache/doris:all-in-one-4.1.5` 三个镜像；JDK 17 与 JDK 21；仓库根的 Node 命令加 `fnm exec --using=22`，`apps/web` 内一律 `fnm exec --using=22 pnpm …`；浏览器套件需要 `WDATA_E2E_BROWSER` 指向系统 Chrome。
- 测试库与口令在运行时由运行器生成，只经环境变量传递，不写入任何文件；工具输出里显示层脱敏的占位值不得写回任何文件。隔离栈的 Doris 合成对象初始化偶尔有瞬态 `ERROR 1105`（清理正常、重跑即过），遇到时如实记进测试记录，不要当成通过。
- 真实 DolphinScheduler 实例不是本计划的前提（所有者 2026-12-16 的选择）：真实 DS 的 2 项用例保持跳过，跳过不是通过，在执行记录里如实写明。
- 索引纪律：全程保持真实 Git 索引为空（不 `git add`）；新建文件以单个换行结束，不得有行尾空白；乱码检查使用 `_tmp/` 下的临时索引并在用后删除。
- 交付编排：本计划单独交付，不与 M3-WI15 同批。所有者 2026-12-15 的批次指示只点了 WI51 与 WI52；WI15 的修复要改变 `ProjectRoleService` 的构造函数，会与本计划改动同一批测试文件，而交付工具要求一笔提交的路径清单互不相交，所以本计划先按常规流程交付（验证键、一次独立闭环审计、一笔提交、推送），WI15 在本计划的交付提交之后才开始执行并单独交付。原因记在 `docs/logs/2026/12-16-qdata-migration.md`。
  - 路径清单（协调者取快照时逐文件列出；下面是本计划的改动范围）：`services/wdata-server/src/main/java/tech/wdata/` 下 `linkage` 包的新文件、`project` 包的 `ProjectService.java`、`ProjectAccess.java` 与 `ProjectLinkTargets` 的实现类、`scheduler` 包的 `SchedulerProjectSynchronizer.java` 与关联存储实现类（两个协议适配器不在改动范围内）；`services/wdata-server/src/test/java/` 下改动与新增的测试（含 `ModuleBoundaryTest.java`）；`/scripts/isolated-doris-stack.mjs`、`/scripts/isolated-doris-stack.sh`、`/scripts/test-isolated-doris-stack.mjs` 与新增的调度契约探针；`docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/design/project-management.md`、`docs/guides/runtime-environment.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/roadmaps/qdata-migration-roadmap.md`、执行当日的测试记录与路线图专用日志、已有未提交改动的 `docs/testing/2026/12-16.md` 与 `docs/logs/2026/12-16-qdata-migration.md`、`docs/logs/index.md` 与本计划。执行期间若记录评估产出新的 lesson 或 bug note，也归入这份清单。工作树里未跟踪的 WI15 计划草稿 `docs/plans/qdata-migration/2026-12-16-2311-project-admin-protection-verification-plan.md` 不属于本计划的载荷，提交之后仍留在工作树，由 WI15 的交付入库。
  - 路线图的勾选时点：交付工具只对「本计划自己的复选框」做归一化。第一次取快照之前，协调者先勾选路线图的 WI35 复选框并更新 `## Current Baseline`，再取快照；审计不通过时撤销勾选并重新来过。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`）：见下方「验证键定义」。
- 台账证据写法：本计划不改数据源台账；`ledger` 键只用来证明台账结构与行号锚点没有因本次改动漂移。

## 契约

新增包 `tech.wdata.linkage`：只含接口、记录与必要的异常类型，纯 Java，不依赖 Spring、JDBC 或任何领域包。两个领域包都只依赖它，彼此不 import。

`SchedulerProjectLinks` 由 `tech.wdata.scheduler` 实现，始终装配，不以 `wdata.scheduler.enabled` 为条件——集成关闭时创建项目也要写入待关联记录。

| 方法 | 语义 | 调用方 |
| --- | --- | --- |
| `void open(long tenantId, long projectId)` | 插入一条默认 `PENDING` 的关联行；必须在调用方的事务内执行，调用方回滚时一并回滚 | `ProjectService.create` |
| `int requestRecheck(long tenantId, long projectId)` | 把该项目 `UNKNOWN` 或 `FAILED` 的关联行改回 `UNKNOWN`，清空 `reason` 与 `checked_at`；返回改动行数 | `ProjectService.requestSchedulerRecheck` |
| `List<String> statuses(long tenantId, long projectId)` | 该项目全部关联行的 `status` | `ProjectService.delete` |
| `Map<Long, String> statusesOf(long tenantId, Collection<Long> projectIds)` | 一批项目的关联状态；同一项目多行时取值规则与现状一致 | `ProjectAccess.withPermissions` |

`ProjectLinkTargets` 由 `tech.wdata.project` 实现。

| 方法 | 语义 | 调用方 |
| --- | --- | --- |
| `Optional<ProjectLinkTargets.Held> tryLockActiveCode(long tenantId, long projectId)` | 对未删除的项目行执行 `FOR UPDATE SKIP LOCKED`：项目不存在、已删除或行被别的事务持有时返回空，否则持有项目行锁并返回 `Held` 记录（`code` 可为 null——待认领与待关联项目的 `att_project.code` 就是 `NULL`） | `claimPending` |
| `boolean isActive(long tenantId, long projectId)` | 项目存在且 `del_flag='0'`；不加锁 | `claimUnknown` |
| `Optional<ProjectLinkTargets.Held> lockActiveCode(long tenantId, long projectId)` | 同 `tryLockActiveCode`，但 `FOR UPDATE` 等待锁；项目不存在或已删除时返回空；`code` 为 null 表示尚无本地编号，与远端编号不一致才记 `LOCAL_CODE_CONFLICT` | `link` |
| `void assignCode(long tenantId, long projectId, String remoteCode)` | 把已确认的远端编号写进 `att_project.code` | `link` |

现状与改后的逐条对照：

| 现状（主代码里的 SQL） | 改后 |
| --- | --- |
| `ProjectService.create` 直接 `INSERT INTO wdata_scheduler_project` | 在同一事务里调用 `open` |
| `ProjectService.delete` 直接读关联行状态 | `project.code()` 为空且 `statuses` 恰为单个 `PENDING` 才放行，其余仍返回 409 与原文案 |
| `ProjectService.requestSchedulerRecheck` 直接更新关联行 | `changed = requestRecheck`；为 0 时仍返回 409 与原文案 |
| `ProjectAccess.withPermissions` 直接批量读状态 | `statusesOf` |
| `claimPending` 用一条带 `FOR UPDATE OF p SKIP LOCKED` 的连接语句选取并锁住项目行 | 在同一个认领事务里：关联表侧按 `created_at, project_id` 列出全部 `PENDING` 候选；逐个调用 `tryLockActiveCode`，返回空就试下一个；取到项目行锁后执行把关联行改为 `UNKNOWN` 的更新（条件含 `status='PENDING'`），恰好 1 行即认领并结束本轮；影响 0 行（候选在列举之后已被并发认领）就试下一个候选；全部试完没有认领则本轮返回空。每轮至多认领一条，加锁顺序不变（先项目行、后关联行）。影响 0 行时继续而不是本轮返回空，与原连接语句在同一条语句里过滤 `status='PENDING'` 的效果等价。候选集合以列举瞬间的快照为准，列举之后才提交的候选由下一轮认领 |
| `claimUnknown` 用连接语句以项目未删除为条件并 `FOR UPDATE OF b SKIP LOCKED` | 关联表侧按 `checked_at NULLS FIRST, created_at` 列出本目标下距上次核对至少 30 秒的 `UNKNOWN` 候选，逐个用 `isActive` 过滤，再以 `FOR UPDATE SKIP LOCKED` 锁关联行并更新 `checked_at` |
| `link` 先 `SELECT code FROM att_project … FOR UPDATE` | `lockActiveCode`；返回空即结束，与现有 `code` 不一致仍记 `LOCAL_CODE_CONFLICT` |
| `link` 在关联行改为 `LINKED` 成功后 `UPDATE att_project SET code` | 顺序不变，改调 `assignCode` |

## 验证键定义

| 键 | 命令（仓库根执行；Node 命令加 `fnm exec --using=22`） | 通过条件 |
| --- | --- | --- |
| `backend` | `bash scripts/isolated-doris-stack.sh --backend` | exit=0；`mvn verify` 全部通过，只有真实 DolphinScheduler 的 2 项跳过；PostgreSQL 集成测试（原有用例加上本计划新增用例）与 Doris 真实连接测试真实运行而不是跳过；随后 `DorisDatasourceConnectorLiveTest` 7 项通过；输出 `WI18 cleanup verified` |
| `runner-tests` | `bash scripts/test-isolated-doris-stack.sh` | exit=0；运行器替身测试全部通过，含本计划为调度契约探针新增的用例 |
| `admin-session-verify` | `bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-project-scheduler-contract.mjs'` | exit=0；探针输出 `4/4 checks passed.`（Phase 4 的 (a) 至 (d) 各计一项）；运行器输出的子进程汇总行恰为 `node 4/4 checks passed.` 一行、没有 `pnpm … passed` 行；输出 `WI18 cleanup verified` |
| `browser` | 设置 `WDATA_E2E_BROWSER` 指向系统 Chrome 后 `bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` | exit=0；关联探针 9 项与权限套件（当前 21 项）通过。它们经真实后端创建项目与数据源，是本次改动的回归网 |
| `ledger` | 先核对快照身份：`test "$(git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD)" = 389fd38ba9356273d38a95f09754611a4df77419 && test -z "$(git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 status --porcelain)"`；再 `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`（快照在 `/private/tmp` 下，缺失时按 `docs/references/qdata-1.6.11/README.md` 重建） | exit=0；台账结构通过，已提交行的行号锚点 0 漂移 |
| `docs` | `fnm exec --using=22 node tools/check-doc-timeliness.mjs && fnm exec --using=22 node tools/check-doc-references.mjs && AGE_ALLOW_LINE_REFS=1 AGE_ACTIVE_DOC_FILES="docs/plans/qdata-migration/2026-12-07-0200-project-scheduler-decoupling-plan.md,docs/roadmaps/qdata-migration-roadmap.md" fnm exec --using=22 node tools/check-doc-references.mjs && fnm exec --using=22 node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md`；再以 `_tmp/` 下的临时索引运行 `fnm exec --using=22 node tools/check-docs-garbled.mjs --blocking`（用后删除临时索引） | 全部 exit=0；第二次引用检查覆盖默认扫描根之外的本计划与路线图；乱码检查输出的扫描数量覆盖本次新增的文档文件且 0 疑似；真实索引保持为空 |

## 所有者决定

本计划起草时（2026-12-07）有两项决定待所有者做出；所有者 2026-12-16 给出答复，原话「WI35：批准；证据选 b；第三处立工作项」，记录在 `docs/logs/2026/12-16-qdata-migration.md`。

1. **设计批准（已批准）。** 数据删除区域是 `ask first`：删除保护的判断从直接读关联表改为调用 `statuses`。「契约」一节的设计——关联表归 `scheduler` 所有、跨包经中立契约包 `tech.wdata.linkage` 传递——已获所有者批准，不作改动。被否决的备选见 Phase 1 的 Decision 条目。
2. **真实 DolphinScheduler 证据的来源（选 b）。** 外部集成区域是 `plan-first`，策略表要求“真实隔离实例契约测试”。所有者明确同意本工作项以“`DolphinSchedulerProjectGateway` 零改动，加 PostgreSQL 集成测试里的状态机回归”作为该区域的证据；`backend-ds-it` 键已从 `verify` 里移除，并作为带重开事件的残余项登记在 `## Deferred But Adjudicated`。这是所有者对本工作项这一项证据要求的放宽，不外推到其他工作项，也不表示 `SchedulerProjectDolphinTest` 通过——它保持跳过。
3. **另一处同类偏离（立项）。** `ProjectService.delete` 直接读取数据源域的表 `da_datasource_project_rel`，所有者决定立一个工作项消除它：路线图新增 M3-WI53，排在 WI35 之后；它属于数据删除区域，规划与实施前仍待所有者批准开始。本计划只在所有者文档里把它登记为由 WI53 承接的已知偏离。

受保护区域的证据对照（策略表 `docs/context/ai-autonomy-policy.md` 要求的每一项都有落实方式；唯一的例外是所有者确认的一项，见外部集成一行）：

- 数据删除（`ask first`）：owner doc 是 `docs/design/project-management.md`（Phase 5 更新）；隔离库迁移与备份恢复演练由 Phase 3 运行 `/scripts/verify-datasource-liquibase.sh`（本计划不加迁移，演练证明应用的实际 Liquibase 升级与恢复在本计划的改动之后仍然成立）；测试是 Phase 1 与 Phase 2 的 PostgreSQL 用例和 Phase 4 探针的 (d)。
- 项目角色与权限（`plan-first`）：owner doc 同上；后端权限回归是 `backend` 键里 `project` 与 `scheduler` 包的既有用例；真实 Admin 会话验证是 `admin-session-verify` 键。
- 外部集成（`plan-first`）：集成契约 owner doc 是 `docs/architecture/integration-and-transaction-patterns.md`（Phase 5 更新）；真实隔离实例契约测试是所有者确认的唯一一项豁免（`docs/logs/2026/12-16-qdata-migration.md` 里以「User decision: 所有者 2026-12-16 为 M3-WI35 的外部集成证据选择方案 b」开头的条目，起草时在第 6 行；该日志倒序追加，取快照时复核行号；原话「证据选 b」），由「适配器零改动（Phase 3 的零改动证明）加 PostgreSQL 状态机回归（Phase 2 新增的两条用例）」代替，并登记为残余项；未知结果与重复请求的故障测试是 `SchedulerProjectPostgresTest` 既有的 `lostResponseAndRestartReconcileWithoutRepeatingCreate` 与 `absentResultDoesNotRetryCreationEvenIfTheRemoteAppearsLater`，Phase 2 证明它们不改断言仍通过。

本计划按上述决定与 2026-12-16 的代码现状重新核定基线（隔离运行器、验证键、测试数量与测试构造位置），就这些改动做增量评审；通过后翻为 `active` 并派发执行。

## Phase 1 — 契约包与关联表归调度器所有

Targets: `services/wdata-server/src/main/java/tech/wdata/linkage/`（新）、`services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectSynchronizer.java` 与同包下新增的关联存储实现类（两个协议适配器 `DolphinSchedulerProjectGateway.java`、`SchedulerProjectGateway.java` 不在改动范围内）、`services/wdata-server/src/main/java/tech/wdata/project/ProjectService.java`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java`、`services/wdata-server/src/test/java/tech/wdata/`
Skill: `none`

- [x] Add: 契约包 `tech.wdata.linkage`，内容严格限于“契约”一节列出的两个接口与所需的记录或异常类型；不含 Spring、JDBC 或领域包的 import。
- [x] Decision: 关联表归 `tech.wdata.scheduler` 所有，由一个始终装配的关联存储实现 `SchedulerProjectLinks`；`SchedulerProjectSynchronizer` 保持只在集成开启时装配并改为使用该存储。备选一，两个领域包之间允许单向 import：两个方向都有调用（项目侧要写待关联记录，调度侧要锁项目行、回写 `code`），单向装不下，双向成环。备选二，把关联状态机搬进 `project`：项目包会承载未知结果与对账逻辑，违背“`project` 不承载 DS 细节”。残余风险：契约里暴露了行锁语义（`tryLockActiveCode`、`lockActiveCode`），这是为保持现有加锁顺序有意为之。
- [x] Fix: `ProjectService.create`、`delete`、`requestSchedulerRecheck` 与 `ProjectAccess.withPermissions` 改经 `SchedulerProjectLinks`，删除这 4 条直接读写 `wdata_scheduler_project` 的 SQL；409 与 403 的触发条件、状态码与文案逐字不变。
- [x] Fix: 基线列出的 8 个测试文件里直接构造 `ProjectService` 或 `ProjectAccess` 的位置（`project` 包的 `ProjectPostgresTest`、`ProjectRolePostgresTest`、`ProjectCurrentFilterPostgresTest`，`scheduler` 包的 `SchedulerProjectPostgresTest`，`datasource` 包的 `DatasourceServicePostgresTest`、`DatasourceSnapshotPostgresTest`、`DatasourceBatchDeletePostgresTest`、`DatasourceFormContractPostgresTest`）传入真实的契约实现，只改构造参数；`ProjectRolePostgresTest` 对 `wdata_scheduler_project` 的造数与断言保持直接 SQL 不变，现有用例的断言一律不改。
- [x] Add: 真实 PostgreSQL 上新增一条用例证明 `open` 加入了调用方的事务——在 `TransactionTemplate` 里调用 `create`，返回后把事务标记为仅回滚（`setRollbackOnly`），断言该项目的 `att_project` 行与 `wdata_scheduler_project` 行都不存在。失败发生在 `open` 已执行之后，所以这条用例能区分“加入调用方事务”与“自行提交”。现有 `roleInitializationFailureRollsBackProjectAndMembership` 的失败注入在 `open` 之前，不用它承担这个证明。实现若让 `open` 自行提交，这条用例会以两种形态之一失败——插入关联行时触发外键违例（项目行尚未提交），或回滚后关联行仍然存在；出现其中任何一种都说明实现有误。
- [x] Add: 用一个最小的 Spring 上下文断言 `wdata.scheduler.enabled=false` 时关联存储的 Bean 存在而 `SchedulerProjectSynchronizer` 的 Bean 不存在。
- [x] No owner-doc update required for this phase（所有者文档在 Phase 5 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

Exit Criteria:

- [x] `grep -rn "wdata_scheduler_project" services/wdata-server/src/main/java/tech/wdata/project` 输出为空。
- [x] `backend` 键在本阶段结束时 exit=0。

## Phase 2 — 调度器侧改走契约

Targets: `services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectSynchronizer.java`、`services/wdata-server/src/main/java/tech/wdata/project/`（`ProjectLinkTargets` 的实现）、`services/wdata-server/src/test/java/tech/wdata/scheduler/`
Skill: `none`

- [x] Add: `ProjectLinkTargets` 的实现类放在 `tech.wdata.project`，只含“契约”一节列出的四条针对 `att_project` 的查询、加锁与回写，不含任何关联表的 SQL。
- [x] Fix: `claimPending`、`claimUnknown`、`link` 严格按“契约”一节的对照表改经 `ProjectLinkTargets` 与关联存储，删除 4 条直接读写 `att_project` 的 SQL；`Attempt` 记录、`matches`、`reason`、`create`、`reconcile` 的判定与原因取值不变。
- [x] Fix: `claimPending` 的三个分支逐字落实——取不到项目行锁试下一个；取到锁且更新恰好 1 行即认领并结束本轮；取到锁但更新影响 0 行也试下一个（与原语句过滤 `PENDING` 等价，不是本轮返回空）。候选遍历不设数量上限。
- [x] Add: 用替身做一条编排单测（不连库）——两个候选里第一个取到了项目行锁但关联行更新影响 0 行时，认领落到第二个；全部取不到锁时返回空；第一个就认领成功时不尝试第二个。替身只用于这段纯编排，事务语义由下面的真实库用例证明。
- [x] Add: 真实 PostgreSQL 上的集成测试——两个 `PENDING` 项目里较老的一个被别的事务锁住时，认领落到较新的那个。
- [x] Add: 真实 PostgreSQL 上的集成测试——关联行改为 `LINKED` 因远端编号唯一约束而失败时不回写 `att_project.code`，断言状态为 `FAILED`、`reason` 为 `REMOTE_CODE_CONFLICT`、`code` 为空；现有 `code` 不一致时记 `LOCAL_CODE_CONFLICT` 且不回写。
- [x] Proof: 现有三条用例不改断言并通过——`concurrentClaimsIssueAtMostOneAttempt`、`deleteHoldingProjectLockPreventsClaimAndUnknownCannotBeDeleted`、`foreignMarkerAndDuplicateRemoteCodesNeverBecomeLinked`。
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `grep -rn "att_project" services/wdata-server/src/main/java/tech/wdata/scheduler` 输出为空。
- [x] `grep -rn "tech\.wdata\.project" services/wdata-server/src/main/java/tech/wdata/scheduler` 与 `grep -rn "tech\.wdata\.scheduler" services/wdata-server/src/main/java/tech/wdata/project` 的输出都为空。
- [x] `backend` 键 exit=0。

## Phase 3 — 边界守卫与全量回归

Targets: `services/wdata-server/src/test/java/tech/wdata/ModuleBoundaryTest.java`（新）、`docs/context/project-context.md`、执行当日的测试记录 docs/testing/YYYY/MM-DD.md（同日已有文件则只在末尾追加）
Skill: `none`

- [x] Add: `ModuleBoundaryTest`（无门控）：从类路径读取已编译的 `.class` 文件并断言四点——`tech/wdata/project` 下没有任何类引用调度关联表的表名或 `tech.wdata.scheduler`；`tech/wdata/scheduler` 下没有任何类引用 `att_project` 前缀的表名或 `tech.wdata.project`；`tech/wdata/linkage` 下没有任何类引用 `org/springframework`、`java/sql`、`javax/sql` 或四个领域包名；`tech/wdata/datasource` 与 `tech/wdata/security` 下没有任何类引用调度关联表的表名。
- [x] Fix: 守卫对类与包的引用同时匹配两种形式——源码里的点分形式（`tech.wdata.scheduler`）与 `.class` 常量池里的斜杠形式（`tech/wdata/scheduler`）；只匹配点分形式会漏掉真正的 import。
- [x] Proof: 守卫会拒绝两类违规，各做一次并还原——反例一，临时在 `ProjectService` 里加回一条含关联表表名的字符串常量；反例二，临时在 `ProjectService` 里加一个对 `tech.wdata.scheduler.SchedulerProjectGateway` 类型的真实引用（例如方法内的 `SchedulerProjectGateway.class`；只写 import 而不使用类型不会进 `.class` 文件）。三次都在本机运行 `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -Dtest=ModuleBoundaryTest test`（守卫用例无门控、不连库）：两次应因 `ModuleBoundaryTest` 失败而 exit 非 0；还原后再次 exit=0。三次的输出都写进执行记录。
- [x] Fix: `docs/context/project-context.md` 的 Unit tests 一行同步 `mvn verify` 的实际数量（通过数与跳过数）；Build 一行不变。
- [x] Proof: `backend` 键 exit=0，PostgreSQL 集成测试与 Doris 真实连接测试全部真实运行并通过；真实 DolphinScheduler 2 项跳过——跳过不是通过，在执行记录里如实写明。
- [x] Proof: 两个协议适配器零改动——`git diff --stat 7d97c37 -- services/wdata-server/src/main/java/tech/wdata/scheduler/DolphinSchedulerProjectGateway.java services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectGateway.java` 输出为空，两个文件也不在路径清单里；闭环审计核对。这是所有者选 b 的前提「适配器零改动」的机械证明。
- [x] Proof: 数据删除区域的隔离库迁移与备份恢复演练——仓库根运行 `bash scripts/verify-datasource-liquibase.sh`，exit=0 且输出 `isolated PostgreSQL removed`；断言数当前为 29 项（WI49 的执行记录，`docs/testing/2026/12-15.md:46`），实测的断言数、退出码与运行时间写进执行记录与当日测试记录；运行后按标签 `wdata.migration` 核对没有残留的一次性容器。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `ModuleBoundaryTest` 在 `mvn verify` 里真实运行并通过；它对表名型与 import 型两类人为违规都确实失败。
- [x] `project` 主代码对 `wdata_scheduler_project`、`scheduler` 主代码对 `att_project`、两个包之间任何方向的 import，三项 `grep` 的行数都是 0；两个协议适配器相对 `7d97c37` 零改动；迁移与备份恢复演练通过并已记录。

## Phase 4 — 真实 Admin 会话验证

Targets: `/scripts/isolated-doris-stack.mjs`、`/scripts/isolated-doris-stack.sh`、`/scripts/test-isolated-doris-stack.mjs`、新增的调度契约探针 scripts/verify-project-scheduler-contract.mjs、执行当日的测试记录 docs/testing/YYYY/MM-DD.md（同日已有文件则只在末尾追加）
Skill: `none`

- [x] Add: 隔离运行器放行调度契约探针。在 `/scripts/isolated-doris-stack.mjs` 把判定提成可测的单元，`run()` 改用它们：`plan(args)` 把命令行参数解析成模式描述——`--backend`、关联探针、关联探针加权限套件、Doris 套件，加上新增的一种且仅一种 `bash -c 'node scripts/verify-project-scheduler-contract.mjs'`；描述里写明要运行的探针脚本与是否运行 Playwright 套件；未列入的参数返回空，`run()` 据此在动 Docker 之前拒绝。`expectedSummary(script)` 按脚本名给出汇总行的正则：关联探针 `9/9 checks passed.`，调度契约探针 `4/4 checks passed.`；未登记的脚本名直接抛错，不返回空值（空值会让 `output.match` 对空输出也判通过）。派发收成 `Stack` 上一个只依赖模式描述与 `this.tests` 的方法，`run()` 末尾只调用它；新模式像关联探针模式一样启动隔离 Admin、业务服务与一次性库，只派发这一个探针、不派发 Playwright（不能落在现有 `if (mode !== probe)` 运行权限套件的分支上）。`tests()` 对 `node` 子进程的汇总行核对经 `expectedSummary` 取期望，期望值作参数传入、缺省时按脚本名取（第三类替身用例靠这个参数经 `tests()` 核对，不要用 PATH 上的假 `node` 之类的取巧办法）；失败诊断的匹配里加上新探针的文件名。运行器顶部与 `/scripts/isolated-doris-stack.sh` 的注释同步为现状。
- [x] Add: 运行器替身测试 `/scripts/test-isolated-doris-stack.mjs` 补四类用例，一律不直接调用 `run()`——它的方法体直接建宿主锁目录、检查 5173 端口、读取并复制可运行包，替身换不掉，直接调用会让 `runner-tests` 悄悄依赖本机的构建产物与端口。第一类直接调用两个纯函数：新模式的参数被 `plan` 接受，描述里只有调度契约探针且不运行 Playwright；`expectedSummary` 对两个已登记的脚本给出正确期望，对未登记的脚本名抛错。第二类：与新模式相似但未列入的参数（例如同一串命令后接 `&& true`、不带 `bash -c` 的 `node scripts/verify-project-scheduler-contract.mjs`）被 `plan` 拒绝。第三类经 `tests()`：新探针的正确汇总行被接受，错误汇总行与无输出被拒绝。第四类：把 `stack.tests` 换成记录调用的函数后调用新的派发方法，断言新模式恰有一次 `node` 调用且脚本是调度契约探针、没有 `pnpm` 调用；对关联探针加权限套件模式用同样手法断言一次 `node` 与一次 `pnpm`，且 `pnpm` 的参数带 `playwright.permissions.config.ts`；其余三种模式（`--backend`、单独的关联探针、Doris 套件）的派发也一并钉住。替身测试里既有的两条直接调用 `run()` 的用例走的是产生副作用之前的拒绝路径，保留不动。
- [x] Add: 调度契约探针（新文件 `/scripts/` 下的 verify-project-scheduler-contract.mjs）——只在隔离运行器里运行（缺 `WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME`、`E2E_PASSWORD`、`WDATA_PROBE_SQL_COMMAND` 任一即退出非 0）。登录、请求封装与 SQL 通道的写法照 `/scripts/verify-datasource-association.mjs` 的同名做法在新脚本内实现，不改动既有探针；对库里的数据做断言或改动一律经 `WDATA_PROBE_SQL_COMMAND`，业务表带模式名 `wdata`。业务服务以 `WDATA_DS_ENABLED=false` 运行（调度集成关闭）。以真实登录取得会话后经 w-data 的 REST 接口断言四项：(a) 创建项目后库里该项目恰有一条状态为 `PENDING` 的关联行，列表与详情接口里该项目的 `schedulerStatus` 都是 `PENDING`，详情的 `schedulerCanRecheck` 为 true；(b) `PENDING` 下调用 recheck 返回 409 与文案「当前关联状态无需重新核验」；(c) 把该关联行改为 `FAILED`——表约束要求 `FAILED` 行的 `target_id` 与 `attempt_id` 非空、`remote_code` 为空（`003-scheduler-projects.sql:19-24`），SQL 里一并写入合成的目标编号与尝试编号——后详情显示 `FAILED`，recheck 成功且详情变为 `UNKNOWN`；(d) `UNKNOWN` 下删除项目返回 409 与文案「调度项目已关联或结果待确认，暂不能删除」，把关联行改回 `PENDING`（`target_id`、`attempt_id`、`remote_code` 全部置空，同一约束）且项目的 `code` 为空后删除成功，库里该项目的 `del_flag` 为 `1`。四项各计一项检查，全部通过时最后一行输出 `4/4 checks passed.`，任何一项不通过即退出非 0。探针在输出汇总行之前自检本次的全部输出不含登录口令与会话令牌的字面值，命中即退出非 0。
- [x] Proof: `admin-session-verify` 键 exit=0 且 (a) 至 (d) 全部通过；运行器输出的子进程汇总行恰为 `node 4/4 checks passed.` 一行，没有 `pnpm … passed` 行——运行器只在派发了 `node` 子进程时才核对该行，所以要用输出证明探针确实被派发而不是靠权限套件变绿。`runner-tests` 键 exit=0；运行器输出 `WI18 cleanup verified`，运行后没有残留的一次性容器与进程，预存容器仍是退出状态。
- [x] Add: 执行当日的测试记录写入本次探针记录（命令、结果、未覆盖项），并写明覆盖边界——只用超级管理员会话，调度集成关闭；项目管理员与普通成员的权限分支由 `ProjectRolePostgresTest` 的真实库用例 `onlyProjectAdministratorsCanRequestAQueryOnlySchedulerRecheck` 覆盖；真实 DolphinScheduler 上的认领与关联没有运行（所有者 2026-12-16 的选择）。
- [x] No owner-doc update required for this phase（测试记录在 `docs/testing/`，所有者文档在 Phase 5 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `admin-session-verify` 与 `runner-tests` 键 exit=0；测试记录已写入并写明覆盖边界。
- [x] 运行器结束后工作树里没有残留的运行产物（日志与临时文件都在运行器的临时目录里，用后清理）。

## Phase 5 — 文档对齐与日志

Targets: `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/design/project-management.md`、`docs/context/codebase-map.md`、`docs/context/project-context.md`、`docs/guides/runtime-environment.md`、`docs/logs/`（路线图专用日志，按写入当日命名）、`docs/logs/index.md`
Skill: `none`

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Fix: `docs/architecture/module-boundaries.md`——包间 import 的边改为现状（两个领域包各增加一条到 `tech.wdata.linkage` 的边，彼此仍无 import）；依赖表补 `tech.wdata.linkage` 一行并更新 `project`、`scheduler` 两行；“调度关联的跨包事实”改为按契约描述（哪一侧读写哪张表、经哪个方法）；“登记在册的偏离”改写为解耦后的状态，删掉“由 M3-WI35 承接”“解耦落地之前保持有效”“AI 不自行改代码”三处过渡表述；把 `ProjectService.delete` 直接读取 `da_datasource_project_rel` 登记为已知偏离，承接工作项是 `docs/roadmaps/qdata-migration-roadmap.md` 的 M3-WI53。
- [x] Fix: `docs/architecture/integration-and-transaction-patterns.md`——Local-First 第 1 条、Idempotency 与 Unknown-Result 各条里点名类和方法的句子改为契约后的写法（事务边界、加锁顺序、“只查询不重发”的事实不变）；Test Ownership 表补上新增用例。
- [x] Fix: `docs/design/project-management.md`——核对其中的描述没有被这次改动改变的类名或方法名；有则做最小更新，没有则在报告里写明无需更新。
- [x] Fix: `docs/context/codebase-map.md`——补 `tech.wdata.linkage`、新增的测试与脚本；后端应用一行的包列表、搜索提示与脆弱文件行同步。
- [x] Fix: `docs/context/project-context.md`——后端一行的业务包列表补上 `linkage`；验证命令表登记调度契约探针的命令（`admin-session-verify` 键）与运行器替身测试命令（`runner-tests` 键），用例数已由 Phase 3 同步。
- [x] Fix: `docs/guides/runtime-environment.md`——隔离运行器的命令清单加上调度契约探针模式，写明它与关联探针共用同一套隔离栈、只运行这一个探针、不运行 Playwright 套件。
- [x] Add: 执行当日的路线图专用日志追加 `AI decision:` 条目（契约落位的取舍、契约里暴露行锁语义的残余、认领影响 0 行时继续下一候选的取舍、被否决的备选、运行器把放行判定与期望汇总行提成可测单元的取舍）、返工与一条 `Verification:` 状态行；所有者的三项决定与不同批的原因已记在 `docs/logs/2026/12-16-qdata-migration.md`，不重复写。
- [x] Proof: `docs` 键 exit=0；`ledger` 键 exit=0（已提交行的行号锚点 0 漂移）。
- [x] Proof: `git status --porcelain` 列出的路径只落在 `services/wdata-server/`、`scripts/` 与 `docs/` 之下——`apps/` 与 `integrations/` 无改动，不改前端与 Admin 覆盖层。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。

## Execution

- Executor: s-wi35-exec-01
- Phase 1: 新增契约包 `/services/wdata-server/src/main/java/tech/wdata/linkage/`（`SchedulerProjectLinks` 四个方法、`ProjectLinkTargets` 四个方法），import 只有 `java.util`。**对契约表的一处类型细化（语义不变，报协调者裁定）**：`tryLockActiveCode` 与 `lockActiveCode` 的返回由 `Optional<String>` 写成 `Optional<ProjectLinkTargets.Held>`（记录，`code` 可为 null）——待认领项目的 `att_project.code` 就是 `NULL`（迁移 `001` 无默认值、创建项目不写 `code`），`Optional` 装不下 null 值，照字面无法区分「取到项目行锁但 `code` 为空」与「没取到锁 / 项目不存在」，`claimPending` 会跳过全部 `PENDING` 项目、`link` 永不回写。
- Phase 1: 新增关联存储 `/services/wdata-server/src/main/java/tech/wdata/scheduler/JdbcSchedulerProjectLinks.java`（`@Component`，不带 `@ConditionalOnProperty`），承接 `open`、`requestRecheck`、`statuses`、`statusesOf` 四条 SQL 原文；`ProjectService`（构造追加 `SchedulerProjectLinks`，`create`、`delete`、`requestSchedulerRecheck`）与 `ProjectAccess`（构造追加，`withPermissions`）改经契约，删去 4 条直接读写关联表的 SQL，409 与 403 的触发条件、状态码与文案未动。Decision 条目里「`SchedulerProjectSynchronizer` 改为使用该存储」在 Phase 2 随 `claimPending`、`claimUnknown`、`link` 一起落实，该复选框留到 Phase 2 末勾选。
- Phase 1: 8 个测试文件的构造点改为传入真实的 `JdbcSchedulerProjectLinks`（`ProjectPostgresTest`、`ProjectRolePostgresTest` 两处、`ProjectCurrentFilterPostgresTest`、`SchedulerProjectPostgresTest`、`DatasourceServicePostgresTest` 三处、`DatasourceSnapshotPostgresTest`、`DatasourceBatchDeletePostgresTest`、`DatasourceFormContractPostgresTest`），只改构造参数与 import；`ProjectRolePostgresTest` 对关联表的直接 SQL 与全部现有断言未改。
- Phase 1: 新增用例 2 项——`ProjectRolePostgresTest.rollbackAfterTheLinkRowIsOpenedDiscardsTheProjectAndTheLinkRow`（`TransactionTemplate` 内调用 `create` 后 `setRollbackOnly`，断言 `att_project` 与 `wdata_scheduler_project` 都没有该项目的行）、`SchedulerWiringTest.linkStoreIsWiredWhileTheSynchronizerWaitsForTheIntegration`（`AnnotationConfigApplicationContext` 以 `wdata.scheduler.enabled=false` 注册四个 Bean，断言 `SchedulerProjectLinks` 类型可取到而 `SchedulerProjectSynchronizer` 的 Bean 名为 0 个；无门控）。
- Phase 1: `backend` 键 `bash scripts/isolated-doris-stack.sh --backend` exit=0（175 秒，无 Doris 瞬态 `ERROR 1105`）：`mvn verify` 共 98 项、96 通过、0 失败、0 错误、跳过 2 项（真实 DolphinScheduler 的 `SchedulerProjectDolphinTest`，跳过不是通过）；随后 `DorisDatasourceConnectorLiveTest` 7 项通过、无跳过；输出 `WI18 cleanup verified`，运行后按标签 `wdata.wi18-stack` 计数的容器为 0、两个宿主锁目录都不存在。退出条件 `grep -rn "wdata_scheduler_project" services/wdata-server/src/main/java/tech/wdata/project` 0 行；主代码里含该表名的文件为 `scheduler/JdbcSchedulerProjectLinks.java` 与 `scheduler/SchedulerProjectSynchronizer.java` 两个（后者在 Phase 2 清除）。
- Phase 2: 新增 `/services/wdata-server/src/main/java/tech/wdata/project/JdbcProjectLinkTargets.java`（`@Component`），只含四条针对 `att_project` 的语句：`SELECT … FOR UPDATE SKIP LOCKED`、不加锁的 `SELECT count(*)`、`SELECT … FOR UPDATE`、`UPDATE … SET code`；不含关联表的 SQL。`SchedulerProjectSynchronizer` 改为依赖 `JdbcSchedulerProjectLinks` 与 `ProjectLinkTargets`（不再持有 `NamedParameterJdbcTemplate`），`claimPending` 按 `created_at, project_id` 列出全部 `PENDING` 候选后逐个 `tryLockActiveCode`、`markUnknown`（三个分支照契约对照表），`claimUnknown` 列出本目标下距上次核对至少 30 秒的 `UNKNOWN` 候选后逐个 `isActive`、`FOR UPDATE SKIP LOCKED` 锁关联行并更新 `checked_at`，`link` 改为 `lockActiveCode` → 关联行改 `LINKED` 恰好 1 行 → `assignCode`；`Attempt` 记录、`matches`、`create`、`reconcile` 与 `reason` 的判定与原因取值未动，4 条直接读写 `att_project` 的 SQL 已删，关联表的 SQL 全部收进 `JdbcSchedulerProjectLinks`。Phase 1 的 Decision 条目在此落实完毕并勾选。
- Phase 2: 测试构造点随构造函数签名改为传入 `JdbcSchedulerProjectLinks` 与 `JdbcProjectLinkTargets`（`SchedulerProjectPostgresTest` 两处、`SchedulerProjectDolphinTest` 三处、`SchedulerWiringTest` 补 `ProjectLinkTargets` 的替身 Bean），只改构造参数与 import。`git diff -U0` 显示 `SchedulerProjectPostgresTest` 的改动块只落在 import、setup 的两处构造、`restarted` 的构造、两条新用例与新增的 `reason` 辅助方法，三条点名的现有用例不在任何改动块里。
- Phase 2: 新增用例 3 项——`SchedulerClaimOrchestrationTest.claimPendingWalksTheCandidatesInOrderAndStopsAtTheFirstOneItClaims`（替身，无门控；三段：第一个候选取到项目行锁但更新影响 0 行时落到第二个并以 `InOrder` 加 `verifyNoMoreInteractions` 钉住调用序列，全部取不到锁时返回空且不更新任何关联行，第一个就认领时不尝试第二个）、`SchedulerProjectPostgresTest.claimSkipsTheOlderCandidateWhoseProjectRowAnotherTransactionHolds`（另一事务 `SELECT … FOR UPDATE` 持住较老项目的行时认领落到较新的那个、较老的仍为 `PENDING`；释放后再认领落到较老的）、`SchedulerProjectPostgresTest.remoteCodeConflictFailsWithoutWritingTheCodeAndALocalCodeConflictKeepsTheLocalCode`（同一远端编号第二次关联触发唯一约束：`FAILED`、`REMOTE_CODE_CONFLICT`、`code` 为空；本地已有 `code='999'` 而远端为 `457`：`FAILED`、`LOCAL_CODE_CONFLICT`、`code` 仍为 `999`）。编排单测做了一次就地反证：把「影响 0 行试下一个」临时改成 `return null` 后该用例失败（期望第二个候选，实际 `null`），还原后文件 SHA-256 与改前相同。
- Phase 2: `backend` 键 `bash scripts/isolated-doris-stack.sh --backend` exit=0（200 秒，无 Doris 瞬态 `ERROR 1105`）：`mvn verify` 共 101 项、99 通过、0 失败、0 错误、跳过 2 项（仍是真实 DolphinScheduler 的 2 项，跳过不是通过）；随后 `DorisDatasourceConnectorLiveTest` 7 项通过、无跳过；输出 `WI18 cleanup verified`，按标签计数的容器为 0、两个宿主锁目录都不存在。三项退出条件的 `grep` 都是 0 行（退出码 1），并另以斜杠形式检索了 `target/classes` 下的 `.class` 字节（`tech/wdata/project` 在 `scheduler` 目录下 0 个文件、`tech/wdata/scheduler` 在 `project` 目录下 0 个文件）；主代码里含 `wdata_scheduler_project` 的文件只有 `scheduler/JdbcSchedulerProjectLinks.java`，含 `att_project` 的 4 个文件都在 `project` 包。运行器的 64KB 输出窗口未触发（`tests` 阶段正常通过）。
- Phase 3: 新增 `/services/wdata-server/src/test/java/tech/wdata/ModuleBoundaryTest.java`（包 `tech.wdata`，无门控，4 项，每点一项）：从 `WdataApplication` 的类根读取主代码的 `.class`（测试类不扫），按 ISO-8859-1 逐字节比对，对表名与包名同时匹配点分与斜杠两种形式，并断言每个被检查的包至少扫到一个类。干净树上扫到 `project` 20、`scheduler` 11、`linkage` 3、`datasource` 24、`security` 8 个 `.class`。
- Phase 3: 守卫的三次运行（命令 `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -Dtest=ModuleBoundaryTest test`，三次的输出日志落在 _tmp 目录下，不进仓库）——反例一（`ProjectService` 里加字符串常量 `COUNTER_EXAMPLE = "wdata_scheduler_project"`）：exit=1，`Tests run: 4, Failures: 1`，失败信息 `…/target/classes/tech/wdata/project/ProjectService.class references wdata_scheduler_project`；反例二（`ProjectService` 里加未调用的私有方法 `return SchedulerProjectGateway.class;` 与 import）：exit=1，`Tests run: 4, Failures: 1`，失败信息 `…/ProjectService.class references tech/wdata/scheduler`，该 `.class` 里斜杠形式 1 处、点分形式 0 处（守卫靠斜杠形式抓到真实类型引用）；还原后：exit=0，`Tests run: 4, Failures: 0`。还原后 `ProjectService.java` 的 SHA-256 与做反例之前相同，三个反例标记在文件里都是 0 处。
- Phase 3: `backend` 键 `bash scripts/isolated-doris-stack.sh --backend` exit=0（169 秒，无 Doris 瞬态 `ERROR 1105`）：`mvn verify` 共 105 项、103 通过、0 失败、0 错误、跳过 2 项（仍是真实 DolphinScheduler 的 2 项，跳过不是通过；较基线 96 项新增 9 项 = Phase 1 的 2 项 + Phase 2 的 3 项 + `ModuleBoundaryTest` 的 4 项）；随后 `DorisDatasourceConnectorLiveTest` 7 项通过、无跳过；输出 `WI18 cleanup verified`，按标签计数的容器为 0、两个宿主锁目录都不存在。`ModuleBoundaryTest` 在这次 `mvn verify` 里真实运行（`target/surefire-reports/TEST-tech.wdata.ModuleBoundaryTest.xml` 为 `tests="4" errors="0" skipped="0" failures="0"`）。运行器的 64KB 输出窗口未触发。三项 `grep`（`project` 对 `wdata_scheduler_project`、`scheduler` 对 `att_project`、两个方向的 import）都是 0 行。
- Phase 3: 两个协议适配器零改动——`git diff --stat 7d97c37 -- <两个文件>` 输出 0 字节，两个文件的 Git 对象 id 与 `7d97c37` 相同；同一命令对 `/integrations/`、`/apps/`、`/services/wdata-server/src/main/resources/db/`、`/services/wdata-server/src/main/java/tech/wdata/security/` 也是 0 字节，这些目录下无未跟踪文件。
- Phase 3: 迁移与备份恢复演练 `bash scripts/verify-datasource-liquibase.sh` exit=0，断言 29 项（fresh install 5、005 snapshot 9、injected fault rollback 14、retry + restart 23、downgrade guard + isolated restore 29，累计），耗时 53 秒，输出 `isolated PostgreSQL removed`；运行后按标签 `wdata.migration` 计数的容器为 0，`wi18-migration.*` 临时目录无残留，`docker ps -a` 仍只有 9 个预存容器且都是退出状态。
- Phase 3: `docs/context/project-context.md` 的 Unit tests 一行改为 `mvn verify` 105 项、103 通过、2 项真实 DolphinScheduler 跳过，记录引用补 `docs/testing/2026/12-17.md`；Build 一行未动。新建测试记录 `docs/testing/2026/12-17.md`（写入当日的日期；环境与范围、三次 `backend` 键的数字、守卫与两次人为违规、适配器零改动、迁移演练）。
- Phase 4: `/scripts/isolated-doris-stack.mjs` 把放行判定提成导出的纯函数 `plan(args)`（按参数数组逐项精确匹配，描述里写明 `backend`、要运行的 `probe` 脚本与是否运行 `playwright` 套件；未列入的参数返回 `null`，`run()` 据此在动 Docker 之前拒绝）与导出的 `expectedSummary(script)`（关联探针 `9/9 checks passed.`、调度契约探针 `4/4 checks passed.`，未登记的脚本名抛错）；派发收成 `Stack` 上的 `dispatch(mode, env)`，方法体只引用入参与 `this.tests`，`run()` 的后端分支与应用分支末尾都只调用它；`tests()` 对探针汇总行的期望经 `expectedSummary` 取，期望值作第五个参数传入、缺省时按脚本名取；失败诊断的匹配里加上 `verify-project-scheduler-contract.mjs`。运行器顶部注释与 `/scripts/isolated-doris-stack.sh` 的注释同步为五种模式。`dispatch` 的环境以第二个参数显式传入（替身测试据此断言传给 `tests` 的就是给定对象），不读实例状态。
- Phase 4: `/scripts/test-isolated-doris-stack.mjs` 补四类共 13 项用例（第一类 2、第二类 5、第三类 1、第四类 5），都不直接调用 `run()`；既有的两条直接调用 `run()` 的拒绝路径用例保留不动。`runner-tests` 键 `bash scripts/test-isolated-doris-stack.sh` exit=0，29 项全部通过（既有 16 + 新增 13）、0 失败、0 跳过。
- Phase 4: 新增调度契约探针 `/scripts/verify-project-scheduler-contract.mjs`——缺五个必需环境变量任一即 exit=2（以 `env -i` 分别设入 0、1、3、4 个变量各验证一次，另验证变量齐全但 SQL 命令不是 JSON、服务不可达两种情形，都是 exit=2）；登录、请求封装与 SQL 通道照 `/scripts/verify-datasource-association.mjs` 的做法在新文件内实现，既有探针未改；对库的改动只作用于探针自己新建项目的关联行，业务表带模式名；四项检查 (a)–(d) 各计一项，全部通过才输出 `4/4 checks passed.`；运行期间所有输出只进缓冲，追加汇总行后自检整个缓冲不含登录口令与会话令牌的字面值，通过才一次性写出，命中则除固定的自检失败提示外什么都不输出。**自检形态的一次返工**：最初的写法是边运行边打印、汇总行之前再检索已打印的内容，离线对照（回环桩驱动是一次性脚本，放在 _tmp 目录下，不进仓库；哨兵运行时生成、只经环境传入）显示落在「自检之后、汇总行之前」的输出不在覆盖范围内——两份泄漏拷贝把口令、令牌带了出去而自检没有报；改为缓冲后同一对照下原版输出不含口令与令牌，两份拷贝都被拦（exit=1、标准错误只有固定的自检失败提示、标准输出一行缓冲内容都没有）。隔离运行器对未列入的两种形态（不带 `bash -c`、后接 `&& true`）在 `prerequisites` 阶段拒绝、容器数 0。
- Phase 4: `admin-session-verify` 键 `bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-project-scheduler-contract.mjs'` exit=0（97 秒，无 Doris 瞬态 `ERROR 1105`）：运行器输出的子进程汇总行恰为 `node 4/4 checks passed.` 一行（(a) 至 (d) 全部通过），没有 `pnpm … passed` 行（运行器只在派发了 `node` 子进程时才核对该行，所以它证明被派发的是调度契约探针而不是靠权限套件变绿）；输出 `WI18 cleanup verified`；运行后按标签计数的容器为 0、运行器临时目录 `wi18-stack-*` 无残留、两个宿主锁目录都不存在、5173 端口空闲、`docker ps -a` 仍只有 9 个预存容器且都是退出状态，工作树里没有运行器留下的产物。业务服务的可运行包是 Phase 3 的 `backend` 键的构建产物（2026-12-17 00:23），其后没有再改 Java 代码。测试记录 `docs/testing/2026/12-17.md` 追加探针记录（命令、结果、离线检查、覆盖边界：只用超级管理员会话、调度集成关闭；项目管理员与普通成员的权限分支由 `ProjectRolePostgresTest` 的 `onlyProjectAdministratorsCanRequestAQueryOnlySchedulerRecheck` 覆盖；真实 DolphinScheduler 上的认领与关联没有运行）与运行器替身测试记录。
- Phase 5: `docs/architecture/module-boundaries.md`——包间 import 的边改为五条（`datasource` → `project`、`datasource` → `security`、`project` → `security`、`project` → `linkage`、`scheduler` → `linkage`）；依赖表新增 `tech.wdata.linkage` 一行并改写 `project`（允许依赖加 `linkage`、禁止读写 `wdata_scheduler_project`、含 `JdbcProjectLinkTargets`）与 `scheduler`（允许依赖加 `linkage`、禁止读写 `att_project`、含 `JdbcSchedulerProjectLinks` 且注明它始终装配）两行；「调度关联的跨包事实」改为「调度关联的跨包契约」，逐条写明哪一侧读写哪张表、经哪个方法，并写明守卫只检查主代码；「登记在册的偏离」改写为解耦后的状态，删去「由 M3-WI35 承接解耦」「在解耦落地并由其交付计划更新之前保持有效」「AI 不自行改代码」三处过渡表述，把 `ProjectService.delete` 直接统计 `da_datasource_project_rel` 登记为在册偏离并写明承接工作项是路线图的 M3-WI53；测试归属一句补 `ModuleBoundaryTest`。「五条边」的全集核对：对主代码五个包两两检索 import 方向（源码的点分形式与 `target/classes` 下 `.class` 的斜杠形式各一遍），两种形式都只得出这五条边（`project` → `security` 4 个文件、`project` → `linkage` 3、`datasource` → `project` 2、`datasource` → `security` 2、`scheduler` → `linkage` 2），其余二十个方向都是 0。
- Phase 5: `docs/architecture/integration-and-transaction-patterns.md`——Current Integrations 补关联存储不以开关为条件；Local-First 第 1、2、4 条改为契约后的写法（`open` 加入调用方事务；`claimPending` 列候选、逐个 `tryLockActiveCode`、三个分支与加锁顺序；`requestRecheck`）；Idempotency 的「远端 `code` 唯一」与「并发认领」两条改写（`lockActiveCode` 持锁读回、两种冲突各记各的原因、回写只在关联行改为 `LINKED` 恰好 1 行之后经 `assignCode`；两种认领各锁哪张表的行、候选快照的时效）；Unknown-Result 的删除保护一句补 `statuses` 与持锁时机；Transaction Boundaries 补 `link` 的两步在同一短事务；Test Ownership 表补 `SchedulerProjectPostgresTest` 的新增覆盖与 `SchedulerClaimOrchestrationTest`、`SchedulerWiringTest`、`ProjectRolePostgresTest`、`ModuleBoundaryTest`、调度契约探针五行。事务边界、加锁顺序与「只查询不重发」的事实未变。
- Phase 5: `docs/design/project-management.md` 无需更新——全集核对它的 20 个反引号标识符（表名、权限码、`code`、`gly`、`name`、`managerId`、`tenant_id`、一个接口路径、四个提交号、两个日志路径与两个记号），没有任何类名或方法名；其中六处提到调度关联的句子都是行为层面的描述（项目创建与待关联记录同一事务、创建前先写为结果待确认、哪些状态不能删除等），没有被这次改动改变，文件未动。
- Phase 5: `docs/context/codebase-map.md`——Backend app 一行补 `linkage` 包与守卫，Tests 一行补五个相关测试类，Scripts & experiments 一行补 `/scripts/verify-project-scheduler-contract.mjs` 与 `/scripts/isolated-doris-stack.mjs` 及其说明，三行的核实日期改为 2026-12-17；Large Or Fragile Files 在同步器那一行补表归属，并新增契约包与守卫一行；搜索提示补五个类名。`docs/context/project-context.md`——后端一行的业务包列表补 `linkage`；验证命令表新增「调度契约探针（真实 Admin 会话）」与「隔离运行器的替身测试」两行，E2E 一行的记录引用补 `docs/testing/2026/12-17.md`；Unit tests 一行的数量已在 Phase 3 同步。`docs/guides/runtime-environment.md`——隔离运行器的命令清单加上调度契约探针命令，说明段写明它与关联探针共用同一套隔离栈、只运行这一个探针、不运行 Playwright 套件以及运行器只放行列出的命令，并新增「在隔离实例上运行调度契约探针」一小节（前提、环境变量、四项检查、退出码、输出自检与覆盖边界）。
- Phase 5: 路线图日志按协调者 2026-12-17 的通知写进已存在的 `docs/logs/2026/12-17-qdata-migration.md`：在它已有的 `### 2026-12-17` 小节内、所有者为 M3-WI15 写的那条 `User decision` 之前追加 4 条 `AI decision:`（契约落位、契约里暴露行锁语义的残余、认领影响 0 行时继续下一候选与被否决的备选、运行器把放行判定与期望汇总行提成可测单元）、1 条 `Rework`（探针输出自检的形态）、记录评估与 1 条 `Verification:` 状态行；协调者的那条 `User decision` 未改动。所有者的三项决定与不同批的原因已在 `docs/logs/2026/12-16-qdata-migration.md`，没有重复写。`docs/logs/index.md` 只在 12-17 那一行的描述末尾追加 WI35 的内容。记录评估的结论：不立 bug note（没有产品缺陷；探针自检的返工在它首次落地之前完成；契约表的返回类型是起草缺陷且已裁定）；不立新经验（探针自检的窗口与经验 03 同源，这次正是按它的做法才发现并修掉的；返回类型装不下合法 `NULL` 与运行器 `args.join(' ')` 的弱点都是单次出现并已在交付前修好）。
- Phase 5: `ledger` 键 exit=0——只读快照的 HEAD 为 `389fd38ba9356273d38a95f09754611a4df77419`、工作区 0 条改动（检查后仍是 0 条），`ledger.mjs --check --domain datasource` exit=0，`anchors.mjs --check --domain datasource` exit=0（内容核对 515 处、漂移 0 处、越界 0 处、未提交 0 行、无法核对 0 处）。本计划不改数据源台账；台账引用的仓库文件里没有本计划改动的源码与测试文件，对六份改动文档的行号引用是 0 处，被引用的 `docs/testing/2026/12-16.md` 未被本计划改动（执行跨过午夜，测试记录与日志都写在 12-17）。`docs` 键 exit=0——`check-doc-timeliness.mjs` 63 docs 无发现；`check-doc-references.mjs` 默认根 75 active docs（local=561、external=83、example=54），以 `AGE_ALLOW_LINE_REFS=1` 点名本计划与路线图再跑一次 75 active docs（local=581、external=83、example=49）；`plan-status.mjs --roadmap` 23/53；临时索引下 `check-docs-garbled.mjs --blocking` Scanned 153 docs files、Candidate 0、Likely garbled 0。以上都在日志与索引写入之后重跑确认，临时索引用后删除，真实索引保持为空。执行记录里曾把 `_tmp` 下的一次性脚本写成反引号路径，点名检查判为无法解析的本地引用，已改成普通描述。
- Phase 5: `git status --porcelain` 的全部路径都在 `/services/wdata-server/`、`/scripts/` 与 `docs/` 之下，`/apps/` 与 `/integrations/` 的条目为 0；没有比业务服务可运行包更新的 Java 源文件；`runner-tests` 键在最终文件上重跑仍是 exit=0、29 项通过。
- Coordinator ruling（2026-12-17，只读复核执行结果之后）: 接受执行者报告的契约返回类型细化——`tryLockActiveCode` 与 `lockActiveCode` 返回 `Optional<ProjectLinkTargets.Held>`。核对过的事实：迁移 `001` 里 `att_project.code VARCHAR(32)` 可空且无默认值，`ProjectService.create` 不写该列，`7d97c37` 的 `link` 要 `current != null && !current.equals(remoteCode)` 才记 `LOCAL_CODE_CONFLICT`，取到项目行锁而 `code` 为 null 是首次关联的常态；按 `Optional<String>` 照字面实现，`link` 会在取到锁后直接结束。这是契约表的起草缺陷，不是实现偏离，「契约」一节的表已按此更正。
- Coordinator ruling（2026-12-17）: 其余偏离一并接受——派发方法写成 `dispatch(mode, env)`，环境作第二个参数显式传入，方法体只引用入参与 `this.tests`，意图与计划原文一致；守卫拆成 4 个 `@Test`，编排单测成一个 `@Test` 三段；`claimUnknown` 遇被锁的关联行试下一个候选，与原语句的 `SKIP LOCKED` 等价；实现类命名与回滚证明用例的落位。协调者另在快照前做三处更正：`docs/context/project-context.md` 验证命令表里两处把表格断开的既有空行删除；`docs/testing/2026/12-17.md` 三处一次性证据文件由反引号路径改为普通描述（这些文件不进仓库）；路线图勾选 WI35 并更新基线概述。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261207-2026-12-07-0200-project-scheduler-decoupling-plan-1-1ef7c530 to s-wi35-review-01
- 2026-12-07：iteration 1，共识 fail #review-r1-20261207-2026-12-07-0200-project-scheduler-decoupling-plan-1-1ef7c530
  独立评审（只读）结论 needs revision：无 P0；基线事实逐条复核无出入，契约设计判定站得住（既不过度也不不足）。P1 一项——`claimPending` 取到项目行锁后关联行更新影响 0 行时的行为，“契约”一节与 Phase 2 两处说法不一致，且都与现状的返回空不同，改后这个分支会从防御性分支变为可实际发生。P2 三项——Phase 4 脚本访问一次性库的机制没有指明（宿主机没有 `psql`）；回滚用例沿用现有用例会是空断言（现有用例的失败注入在 `open` 之前）；边界守卫对包间引用只匹配点分形式会漏掉 `.class` 常量池里的斜杠形式，且反例没有覆盖 import 型违规。P3 七项——候选列表无上限的成本差异、凭据检查的判定标准、`wdata-server` 不依赖 Redis 与“一次性数据库”的措辞、列表接口断言、唯一约束分支断言 `reason`、`claimUnknown` 的排序、`docs/testing/` 不在引用检查的默认扫描根里。
  协调者修订：对照表里逐字钉死 `claimPending` 的三个分支（影响 0 行时试下一个候选，与原语句过滤 `PENDING` 等价，不是本轮返回空），并补一条用替身做的编排单测；前提与 Phase 4 写明经容器内的 `psql` 访问库；回滚证明改为新增用例（`open` 之后把事务标记为仅回滚）；守卫同时匹配点分与斜杠两种形式，反例补 import 型违规；七项 P3 全部采纳（候选成本写进残余项、凭据检索的判定标准、库与 Redis 的措辞、列表断言、`REMOTE_CODE_CONFLICT` 断言、`claimUnknown` 排序、`doc-references` 键点名测试记录文件）。
- dispatch review #review-r1-20261207-2026-12-07-0200-project-scheduler-decoupling-plan-2-1bfd08b1 to s-wi35-review-01
- 2026-12-07：iteration 2，共识 passes draft review #review-r1-20261207-2026-12-07-0200-project-scheduler-decoupling-plan-2-1bfd08b1
  独立评审（只读，同一评审者第 2 轮）结论 passes draft review：无 P0、P1、P2。第 1 轮的 P1 与三项 P2 均已核实解决——“契约”一节与 Phase 2 对 `claimPending` 三个分支的表述逐字一致；“影响 0 行时继续”经并发时序推演与现状等价（原实现里该分支不可达；改后在“候选列举之后被并发认领”的时序下，与原语句取新快照过滤的结果相同），安全包络（至多一次尝试、无双认领、锁序先项目行后关联行）不变；三条新增测试（回滚证明、替身编排、跳过被锁的较老候选）均有区分力；七项 P3 逐项核实已解决。P3 两项——列举瞬间之后才提交的候选要到下一轮才被认领的时效差量应写明；回滚用例在实现有误时的失败形态提示。
  协调者修订：对照表与残余项写明候选集合以列举瞬间的快照为准；Phase 1 的回滚用例写明两种失败形态。
- dispatch review #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-3-d2167eb0 to s-wi35-review-02
- 2026-12-16：iteration 3，共识 needs revision #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-3-d2167eb0
  独立评审（只读，新的评审者，只看重新核定的部分）结论 needs revision：基线数字与全称陈述全部复算属实，Phase 4 的扩展方式可以落地，`browser` 与 `ledger` 键不是空门槛。2 项 P1——`/scripts/isolated-doris-stack.sh` 会被改动却不在路径清单里；数据删除区域的必需证据「隔离库迁移与备份恢复演练」没有落实方式，与经验 05 的场景相同。7 项 P2——WI53 残余项的取值与承接自相矛盾；重开事件落在 WI21 而路线图没有这条义务；适配器零改动没有机械证明；运行器替身测试有一类是空断言、派发改造没有用例约束；`ledger` 键里是占位符；移除第 (e) 项的理由不准；同批偏离指南且日志没有条目。9 项 P3——`docs` 键的引用检查范围变窄、宿主锁的表述不准、探针改库要满足表约束、键的先后、运行器 64KB 输出窗口、Non-Goals 没提 WI53、日志缺验证行、WI15 草稿与本计划的对称性、`browser` 的条数。
  协调者修订：全部采纳，并因所有者 2026-12-16 的补充决定「缺口确认后直接修」把交付编排从与 WI15 同批改为单独交付（WI15 的修复会与本计划改动同一批测试文件，路径清单无法不相交）——`/scripts/isolated-doris-stack.sh` 进 Targets 与路径清单；补三个受保护区域的证据对照并在 Phase 3 加迁移与备份恢复演练；WI53 残余项改为 `out-of-scope improvement`；路线图 WI21 与 WI35 两行互写移交义务；加适配器零改动的 Proof；运行器把放行判定与期望汇总行提成纯函数、替身测试补到四类；`ledger` 键填实快照路径与身份核对；第 (e) 项残余的理由改述并加探针自检；`docs` 键点名本计划与路线图；锁、键的先后、64KB 窗口、表约束逐条写明；日志补 AI 决定与验证行。请同一评审者做第 4 轮窄范围复核。
- dispatch review #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-4-70e178a5 to s-wi35-review-02
- 2026-12-16：iteration 4，共识 needs revision #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-4-70e178a5
  独立评审（只读，同一评审者，窄范围）结论 needs revision：第 3 轮的修订逐条核实已落实，单独交付的路径清单完整，三个区域的必需证据都已落实。1 项 P2——Phase 4 的第四类替身用例按原文无法实现且没有区分力：`plan()` 的描述证明不了 `run()` 按描述派发，而直接调用 `run()` 会让替身测试悄悄依赖本机的构建产物与 5173 端口；`admin-session-verify` 也可能靠权限套件变绿而探针没有跑。9 项 P3——证据对照「没有豁免」与所有者确认的一项不符、适配器零改动的基线两处说法不一、演练 Proof 可再钉断言数与容器标签、`expectedSummary` 对未登记脚本名没有规定（返回空值会让空输出判通过）、`docs/testing/2026/12-16.md` 的一处改动无归属、WI15 的执行起点、Phase 5 日志条目重复、外部集成证据点名的用例不准、路线图 WI15 行多一个冒号。
  协调者修订：全部采纳——派发收成 `Stack` 上只依赖模式描述与 `this.tests` 的方法，替身测试把 `stack.tests` 换成记录调用的函数后调用它，并写明一律不直接调用 `run()`；`admin-session-verify` 的通过条件加上「子进程汇总行恰为 `node 4/4 checks passed.` 一行、没有 `pnpm … passed` 行」；`expectedSummary` 对未登记的脚本名抛错并加用例；证据对照写明唯一的豁免是所有者确认的一项（日志第 6 行）；零改动的基线统一为 `7d97c37`；演练 Proof 钉 29 项断言与 `wdata.migration` 标签；路径清单补上 `docs/testing/2026/12-16.md` 并写明 WI15 的草稿不属于本计划的载荷；日志条目去重；外部集成的故障测试改为点名的两条；路线图 WI15 行改写。请同一评审者做第 5 轮确认。
- dispatch review #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-5-0aea1590 to s-wi35-review-02
- 2026-12-16：iteration 5，共识 passes draft review #review-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-5-0aea1590
  独立评审（只读，同一评审者，确认第 4 轮的修订）结论 passes draft review：无 P0、P1、P2；第 4 轮的 1 项 P2 与 9 项 P3 逐条核实已落实；派发方法在运行器现有结构上可行，四类替身用例都有区分力；两处引用（演练断言数的记录行、日志的决定条目）核对属实。4 条不阻断的 P3 提醒——日志行号引用在交付前可能漂移、第三类用例经 `tests()` 需要期望值可传入、第四类用例应同时断言 `pnpm` 的参数并钉住其余三种模式、WI15 的执行起点应明写；既有的两条直接调用 `run()` 的拒绝路径用例应保留。
  协调者随即按提醒落实四处（引用改用条目起始文字作锚点并写明取快照时复核行号；期望值作参数传入；第四类用例补 `pnpm` 参数与其余三种模式并写明既有用例保留；WI15 在交付提交之后才开始执行）。评审者已说明这些是不阻断的提醒，无需再评审。

## Verification

- payload 63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c base=7d97c3789343e285ac24754aad5a69402639d216 paths=["docs/architecture/integration-and-transaction-patterns.md","docs/architecture/module-boundaries.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/guides/runtime-environment.md","docs/logs/2026/12-16-qdata-migration.md","docs/logs/2026/12-17-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-07-0200-project-scheduler-decoupling-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-16.md","docs/testing/2026/12-17.md","scripts/isolated-doris-stack.mjs","scripts/isolated-doris-stack.sh","scripts/test-isolated-doris-stack.mjs","scripts/verify-project-scheduler-contract.mjs","services/wdata-server/src/main/java/tech/wdata/linkage/ProjectLinkTargets.java","services/wdata-server/src/main/java/tech/wdata/linkage/SchedulerProjectLinks.java","services/wdata-server/src/main/java/tech/wdata/project/JdbcProjectLinkTargets.java","services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java","services/wdata-server/src/main/java/tech/wdata/project/ProjectService.java","services/wdata-server/src/main/java/tech/wdata/scheduler/JdbcSchedulerProjectLinks.java","services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectSynchronizer.java","services/wdata-server/src/test/java/tech/wdata/ModuleBoundaryTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceFormContractPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectCurrentFilterPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectRolePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/scheduler/SchedulerClaimOrchestrationTest.java","services/wdata-server/src/test/java/tech/wdata/scheduler/SchedulerProjectDolphinTest.java","services/wdata-server/src/test/java/tech/wdata/scheduler/SchedulerProjectPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/scheduler/SchedulerWiringTest.java"]
- pass backend wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c
- pass runner-tests wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c
- pass admin-session-verify wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c
- pass browser wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c
- pass ledger wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c
- pass docs wi35coord1 exit=0 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c

## Closure

- dispatch audit #audit-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-1-865cf166 to s-wi35-audit-01
- accepted #audit-wi35-2026-12-07-0200-project-scheduler-decoupling-plan-1-865cf166: passes closure audit——审计会话 s-wi35-audit-01 冷启动，与评审者 s-wi35-review-01/02、执行者 s-wi35-exec-01 互不相同；机械门通过（--check 唯一失败即本待处理派发；commit-plan --snapshot 对 35 路径重算不动点仍为 63a5e513…）；六键与演练独立重跑全过：backend `mvn verify` 105 项、0 失败、0 错误、跳过 2（真实 DolphinScheduler，跳过不是通过）加 Doris 实测 7 项，runner-tests 29/29，admin-session-verify 输出恰为 `node 4/4 checks passed.` 一行且无 `pnpm … passed` 行，browser 关联探针 9/9 加权限套件 21 passed，ledger 515 处锚点 0 漂移，docs 五项全过（timeliness 63 docs、references 75 active、点名计划与路线图、plan-status 24/53、乱码 Scanned 153 零疑似），演练 29 项断言并输出 `isolated PostgreSQL removed`；「契约」两表与逐条对照逐行对上代码（ProjectService、ProjectAccess、SchedulerProjectSynchronizer、JdbcSchedulerProjectLinks、JdbcProjectLinkTargets、linkage 包），事务边界、加锁顺序（先项目行、后关联行）与「只查询不重发」不变，接口与数据库形状不变，两个协议适配器相对 7d97c37 零改动，apps/、integrations/、db/migration、security 零改动；协调者裁定独立核实成立（迁移 001 的 att_project.code 可空无默认、7d97c37 的 link 对 null code 不记冲突，`Optional<String>` 装不下合法 NULL，`Held` 记录是唯一忠真表示），其余被接受偏离（dispatch(mode, env)、守卫 4 个 @Test、claimUnknown 对被锁关联行试下一候选）均未越出计划意图；52 个复选框抽查的证据都在文件里（守卫三次运行日志 _tmp/wi35-boundary-1..3.log、surefire tests="4"、演练断言数、探针输出自检对照记录）；三个受保护区域证据齐备，唯一豁免（外部集成的真实隔离实例契约测试）有所有者原话（12-16 日志「证据选 b」条目），由适配器零改动加 PostgreSQL 状态机回归按裁定替代，残余项与路线图互写一致（WI53 待所有者批准、真实 DS 契约测试重开在 M4-WI21）；五份基线文档已对齐且用现在时，project-management.md 经核对确无需更新；whole-files 成立：共用面（路线图、两份日志、日志索引、testing 12-16 的一处引用改写）只含已接受的所有者决定与协调者更正，WI15 草稿（status: draft、无执行产物）不在载荷；卫生合格（新建文件单换行结尾、无行尾空白、无凭据入仓或入证据、运行后无残留容器/进程/宿主锁、真实 Git 索引全程为空）。残余风险：多实例部署下的认领时效与 PENDING 积压成本未测量（watch-only 残余）、隔离运行器不暴露服务日志故凭据检索无对象。 payload=63a5e513578b55e06cf2a6fbaede4aa6796c3e7301f5ed8f07fdbf54f962980c ownership=whole-files

## Deferred But Adjudicated

### `ProjectService.delete` 直接读取数据源域的表

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 与本计划消除的偏离同类，但方向是 `project` 读 `datasource` 的表 `da_datasource_project_rel`（删除保护里统计有效的数据源分配），而所有者文档写 `project` 不依赖 `datasource`。本计划的范围是 WI35 点名的两个包与 `wdata_scheduler_project`，只把它登记为已知偏离。
- Successor Required: `yes`（M3-WI53，所有者 2026-12-16 决定立项；属数据删除区域，规划与实施前待所有者批准开始）

### 测试代码对另一领域表的直接访问

- Classification: `watch-only residual`
- Why Not Blocking Closure: 守卫只检查主代码；`scheduler` 与 `project` 的测试仍直接读写另一领域的表造数与断言，并在 `SchedulerProjectPostgresTest` 里 import 项目包的类。
- Successor Required: `no`（重开事件：测试的组织方式需要随包边界调整时）

### 认领由一条连接语句改为两步

- Classification: `watch-only residual`
- Why Not Blocking Closure: `claimPending` 从“一条带 `SKIP LOCKED` 的连接语句”变为“列出全部候选、逐个取项目行锁”，按“契约”一节的对照表语义等价，但不是同一段 SQL；等价性由真实 PostgreSQL 用例证明（并发认领、删除持锁阻止认领、跳过被锁的较老候选），影响 0 行的分支由替身做的编排单测证明，样本是单机隔离库。时效上的差异：候选集合以列举瞬间的快照为准，列举之后才提交的候选本轮不会被认领，由下一轮认领。成本上的差异：原语句带 `LIMIT 1`，新做法每轮取回全部 `PENDING` 行（软删项目留下的行不会自动清除）再逐个试锁；原查询同样要扫描候选，单机研究平台的规模下这点差异没有测量过。
- Successor Required: `no`（重开事件：多实例部署下出现重复认领或认领遗漏的报告时，或 `PENDING` 行的积压大到影响每轮认领的耗时测量时）

### 真实 DolphinScheduler 实例上的契约测试

- Classification: `watch-only residual`
- Why Not Blocking Closure: 外部集成区域是 `plan-first`，策略表要求“真实隔离实例契约测试”；所有者 2026-12-16 明确选择以“`DolphinSchedulerProjectGateway` 零改动，加 PostgreSQL 集成测试里的状态机回归”作为本工作项的证据，`backend-ds-it` 键据此移出验证键。`SchedulerProjectDolphinTest` 2 项保持跳过，跳过不是通过；协议适配器（`DolphinSchedulerProjectGateway` 与 `SchedulerProjectGateway`）的源码在本计划里零改动，由提交的 diff 证明（这两个文件不在改动的路径里）。这是所有者对本工作项这一项证据要求的放宽，不外推到其他工作项。
- Successor Required: `no`（重开事件：路线图上接入 DolphinScheduler 实例的工作项启动时——M4-WI21 及其后——在真实隔离实例上运行 `SchedulerProjectDolphinTest`，并补认领与关联的契约测试）

### 两个服务日志里的凭据检索

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划不改凭据的处理。起草时设想的第 (e) 项（按口令与令牌字面值检索两个服务的日志）在隔离运行器的前提下没有可检索的对象：两个服务以 `stdio: 'ignore'` 启动，业务服务没有文件日志配置，运行器的临时目录在清理时删除，探针环境里也没有两个服务库的口令。凭据不进探针输出由探针自检守住（输出汇总行之前检索登录口令与会话令牌的字面值），运行器的失败诊断只输出限定的匹配片段。
- Successor Required: `no`（重开事件：隔离运行器向探针暴露服务日志目录时，或本计划的范围扩到凭据处理时）
