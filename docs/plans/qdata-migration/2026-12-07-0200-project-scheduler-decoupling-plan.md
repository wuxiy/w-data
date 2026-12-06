---
status: draft
mission: qdata-migration
work-item: M3-WI35
verify: [backend-verify, backend-postgres-it, admin-session-verify, backend-ds-it, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-07-0200-project-scheduler-decoupling-plan `project` 与 `scheduler` 解耦

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M3-WI35；`docs/architecture/module-boundaries.md` 的“调度关联的跨包事实”与“登记在册的偏离”；`docs/architecture/system-architecture.md` §4 的依赖方向
> Related: 无

## Current Baseline

- 两个包的主代码之间没有任何 Java import：`project` 包里引用 `tech.wdata.scheduler` 的文件数是 0，`scheduler` 包主代码里引用 `tech.wdata.project` 的文件数也是 0。耦合全部经 SQL 字符串发生——技术栈是 Spring JDBC 加 Liquibase，没有 ORM、Mapper XML 或注解 SQL，全部 SQL 都是内联字符串。
- `tech.wdata.project`（主代码 6 个类）直接读写调度关联表 `wdata_scheduler_project` 的 SQL 共 4 条：`ProjectService.create` 插入默认 `PENDING` 的行（与项目插入在同一事务）；`ProjectService.delete` 读取该项目全部关联行的 `status` 做删除保护；`ProjectService.requestSchedulerRecheck` 把 `UNKNOWN` 或 `FAILED` 改回 `UNKNOWN`；`ProjectAccess.withPermissions` 批量读取 `status` 填充 `schedulerStatus`。
- `tech.wdata.scheduler`（主代码 3 个类）直接读写项目表 `att_project` 的 SQL 共 4 条，全部在 `SchedulerProjectSynchronizer`：`claimPending` 用 `att_project JOIN wdata_scheduler_project … FOR UPDATE OF p SKIP LOCKED` 选取并锁住项目行，取到锁后把关联行改为 `UNKNOWN`，更新不是恰好 1 行时本轮返回空；`claimUnknown` 以项目 `del_flag='0'` 为对账条件；`link` 先 `SELECT code FROM att_project … FOR UPDATE` 判断本地编号冲突，关联行改为 `LINKED` 之后 `UPDATE att_project SET code=…` 回写。
- 全部 Java 源码里含 `wdata_scheduler_project` 的行共 17 条：`project` 主代码 4、`scheduler` 主代码 6、`scheduler` 测试 5、`project` 测试 2。`scheduler` 的测试另有 6 行 SQL 直接读写 `att_project`、1 行读写 `att_project_user_rel`，并在 `SchedulerProjectPostgresTest` 里 import 了 `ProjectAccess`、`ProjectRoleService`、`ProjectService` 三个类。
- 接口面：`ProjectModels.Project` 记录携带 `schedulerStatus` 与 `schedulerCanRecheck`（后者由 `ProjectAccess.withPermissions` 计算：调用者是项目管理员且持有 `att:project:edit`）；唯一的调度专属端点是 `POST /wdata/projects/{id}/scheduler/recheck`。前端 `apps/web/src` 以 `schedulerStatus`（7 行）、`schedulerCanRecheck`（2 行）与该端点（1 行）消费，页面不接触 DS 的地址、令牌或协议类型。
- 装配：`SchedulerProjectSynchronizer` 与 `DolphinSchedulerProjectGateway` 只在 `wdata.scheduler.enabled=true` 时装配；集成关闭时项目照常创建，关联记录保持 `PENDING`。
- 测试：`mvn verify` 共 52 项——无门控 13 项、PostgreSQL 集成 36 项（`ProjectPostgresTest` 1、`ProjectRolePostgresTest` 8、`SchedulerProjectPostgresTest` 8、`DatasourceServicePostgresTest` 15、`DatasourceSnapshotPostgresTest` 4）、真实 DolphinScheduler 2 项（`SchedulerProjectDolphinTest`）、真实数据源 1 项；后三类在缺少环境变量时跳过。集成测试直接用 `DriverManagerDataSource` 连库、直接构造各组件并用 `TransactionTemplate` 包住服务调用，不经 Spring 代理，也不运行 Liquibase——测试库必须事先带好本项目的迁移。
- 仓库里没有任何守护包边界的机制：`services/wdata-server/pom.xml` 只声明了 `spring-boot-maven-plugin`，没有 ArchUnit、Checkstyle 或架构测试。
- 同类的另一处偏离（不在本计划范围）：`ProjectService.delete` 有 1 条 SQL 直接统计数据源域的表 `da_datasource_project_rel`，而所有者文档写的是 `project` 不依赖 `datasource`。`datasource` 主代码没有读写项目表的 SQL（0 行），对 `tech.wdata.project` 的 import 有 3 行，属文档允许的方向。
- 自治约束：本工作项触及三个受保护区域——项目角色与权限（`ProjectAccess`，`plan-first`）、外部集成（`SchedulerProjectSynchronizer`，`plan-first`）、数据删除（删除保护逻辑，`ask first`）。AI 可以起草计划；实施前要有计划审计、所有者批准与策略表要求的证据。

## Goals

- 两个包的主代码里不再有读写对方领域表的 SQL：`wdata_scheduler_project` 只由 `tech.wdata.scheduler` 读写，`att_project` 只由 `tech.wdata.project` 读写。
- 跨包的数据与加锁经一个显式、狭窄的契约传递；两个领域包互不 import；页面看到的接口形状（路径、字段、状态码、文案）与数据库形状（不加迁移）都不变。
- 现行的事务与加锁语义按“契约”一节的对照表逐条保持：创建项目与写入待关联记录同一事务；认领先锁项目行再改关联行；删除保护在持有项目行锁时判断；回写 `att_project.code` 只发生在关联行改为 `LINKED` 之后。
- 加一道机械的边界守卫，防止回退。

## Non-Goals

- 不改 DolphinScheduler 的协议适配（`DolphinSchedulerProjectGateway` 与 `SchedulerProjectGateway` 的行为和接口不动），不接入 SeaTunnel 或 Doris，不实现远端删除或历史认领（WI13）。
- 不改前端、接口路径、响应字段、状态取值与文案；不加、不改 Liquibase 迁移。
- 不把 `ProjectService.delete` 对 `da_datasource_project_rel` 的直接读取纳入解耦（登记为已知偏离）。
- 不拆 Maven 模块，不引入 ArchUnit；测试代码对另一领域表的直接 SQL 与测试里的跨包 import 不在禁用范围内（守卫只检查主代码）。

## Task Route

| 要做的事 | 先读 |
| --- | --- |
| 改动涉及的两个包、契约与测试 | `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/design/project-management.md`、`docs/context/codebase-map.md`、`docs/context/ai-autonomy-policy.md` |
| 验证命令与隔离环境 | `docs/context/project-context.md`、`docs/guides/runtime-environment.md`、`docs/input/project-scan.md` |
| 隔离 Admin 的启动与登录方式 | `scripts/verify-websocket-handshake.mjs`（WI3 的探针，含隔离 Admin 的验证码处理与登录）、`scripts/prepare-continew-admin.sh` |
| 提交与收尾 | `docs/guides/plan-authoring-and-execution.md`、`docs/guides/log-writing.md`、`docs/guides/testing-writing.md` |

## Infrastructure And Config Prereqs

- JDK 17（`JAVA_HOME=$(/usr/libexec/java_home -v 17)`）编译并运行 `services/wdata-server`。
- 隔离 PostgreSQL：容器 `wdata-p2-local-20261204`（镜像 `postgres:16-alpine`，当前已停止，允许启动；宿主端口在启动时动态分配，用 `docker port` 读取）。宿主机上没有 `psql`，对库里执行 SQL 一律经容器内的客户端：`docker exec -i wdata-p2-local-20261204 psql -U postgres -d <库> -v ON_ERROR_STOP=1`，SQL 从标准输入送入。
- 测试库与口令在运行时生成（如 `openssl rand`），只经同一次 shell 调用里的环境变量传给 Maven，不写入任何文件。迁移按编号顺序对一次性库执行 `services/wdata-server/src/main/resources/db/migration/` 下的 `001` 至 `005` 五个 SQL（编号即依赖顺序，`003` 的外键指向 `001` 建的 `att_project`）。
- 隔离 Redis：容器 `wdata-p2-local-redis-20261204`，只有 Admin 需要；`wdata-server` 不依赖 Redis。
- 隔离 Admin：WI3 留下的构建 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`（被 Git 忽略；缺失时按 `scripts/prepare-continew-admin.sh` 用 JDK 21 重放并构建）。Admin 与 `wdata-server` 各用一个数据库，都在上述 PostgreSQL 容器里、彼此独立。
- 除上述两个容器外不启动、不停止任何容器；验证结束后把它们恢复为停止。
- 所有凭据只经环境注入；工具输出里显示层脱敏的占位值不得写回任何文件。
- 真实 DolphinScheduler 测试所需的实例来源见“激活前必须由所有者决定的事项”。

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
| `Optional<String> tryLockActiveCode(long tenantId, long projectId)` | 对未删除的项目行执行 `FOR UPDATE SKIP LOCKED`：项目不存在、已删除或行被别的事务持有时返回空，否则持有项目行锁并返回当前 `code` | `claimPending` |
| `boolean isActive(long tenantId, long projectId)` | 项目存在且 `del_flag='0'`；不加锁 | `claimUnknown` |
| `Optional<String> lockActiveCode(long tenantId, long projectId)` | 同 `tryLockActiveCode`，但 `FOR UPDATE` 等待锁；项目不存在或已删除时返回空 | `link` |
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

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `backend-verify` | `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` | exit=0；无门控用例（原 13 项加上新增的守卫与单测）全部通过 |
| `backend-postgres-it` | 同 `backend-verify` 的命令，另设 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD` 指向一次性测试库 | exit=0；PostgreSQL 集成测试全部真实运行并通过（原 36 项加上新增用例，不是跳过）；真实 DS 2 项与真实数据源 1 项跳过 |
| `admin-session-verify` | 仓库根运行 `node scripts/verify-project-scheduler-contract.mjs`（所需环境变量由脚本自己从隔离环境取得） | exit=0；Phase 4 列出的检查全部通过 |
| `backend-ds-it` | 同 `backend-postgres-it` 的命令，另设 `WDATA_TEST_DS_BASE_URL`、`WDATA_TEST_DS_TOKEN` | exit=0；`SchedulerProjectDolphinTest` 2 项真实运行并通过 |
| `doc-timeliness` | `node tools/check-doc-timeliness.mjs` | exit=0 |
| `doc-references` | `AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md,docs/testing/2026/12-07.md" node tools/check-doc-references.mjs`（`docs/testing/` 不在脚本的默认扫描根里，测试记录经这个变量点名） | exit=0 |
| `doc-garbled` | 复制真实索引到 `_tmp/garbled-check.index`，`GIT_INDEX_FILE` 指向该副本并 `git add -A -- docs` 后运行 `node tools/check-docs-garbled.mjs --blocking` | exit=0；输出里的扫描数量覆盖本次新增的文档文件；真实索引保持为空 |
| `roadmap-structure` | `node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` | exit=0 |

## 激活前必须由所有者决定的事项

本计划在下列两项决定落定并记入计划之前保持 `draft`，不派发执行。

1. **设计批准。** 数据删除区域是 `ask first`：删除保护的判断要从直接读关联表改为调用 `statuses`。需要所有者批准“契约”一节的设计——关联表归 `scheduler` 所有、跨包经中立契约包 `tech.wdata.linkage` 传递。被否决的备选见 Phase 1 的 Decision 条目。
2. **真实 DolphinScheduler 证据的来源。** 外部集成区域是 `plan-first`，策略表要求“真实隔离实例契约测试”，而现在没有可用的 DS 实例。(a) 所有者指定一次性 DS 实例的提供方式（本机容器或测试服务器），`backend-ds-it` 按原样执行；或 (b) 所有者明确同意本次以“`DolphinSchedulerProjectGateway` 零改动，加 PostgreSQL 集成测试里的状态机回归”作为该区域的证据，这时 `backend-ds-it` 从 `verify` 里移除并作为带重开事件的残余项登记。AI 不代为选择。

## Phase 1 — 契约包与关联表归调度器所有

Targets: `services/wdata-server/src/main/java/tech/wdata/linkage/`（新）、`services/wdata-server/src/main/java/tech/wdata/scheduler/`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectService.java`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java`、`services/wdata-server/src/test/java/tech/wdata/`
Skill: `none`

- [ ] Add: 契约包 `tech.wdata.linkage`，内容严格限于“契约”一节列出的两个接口与所需的记录或异常类型；不含 Spring、JDBC 或领域包的 import。
- [ ] Decision: 关联表归 `tech.wdata.scheduler` 所有，由一个始终装配的关联存储实现 `SchedulerProjectLinks`；`SchedulerProjectSynchronizer` 保持只在集成开启时装配并改为使用该存储。备选一，两个领域包之间允许单向 import：两个方向都有调用（项目侧要写待关联记录，调度侧要锁项目行、回写 `code`），单向装不下，双向成环。备选二，把关联状态机搬进 `project`：项目包会承载未知结果与对账逻辑，违背“`project` 不承载 DS 细节”。残余风险：契约里暴露了行锁语义（`tryLockActiveCode`、`lockActiveCode`），这是为保持现有加锁顺序有意为之。
- [ ] Fix: `ProjectService.create`、`delete`、`requestSchedulerRecheck` 与 `ProjectAccess.withPermissions` 改经 `SchedulerProjectLinks`，删除这 4 条直接读写 `wdata_scheduler_project` 的 SQL；409 与 403 的触发条件、状态码与文案逐字不变。
- [ ] Fix: 测试里直接构造这些类的位置（`SchedulerProjectPostgresTest`、`ProjectRolePostgresTest`、`ProjectPostgresTest`）传入真实的契约实现；`ProjectRolePostgresTest` 对 `wdata_scheduler_project` 的造数与断言保持直接 SQL 不变，现有用例的断言不改。
- [ ] Add: 真实 PostgreSQL 上新增一条用例证明 `open` 加入了调用方的事务——在 `TransactionTemplate` 里调用 `create`，返回后把事务标记为仅回滚（`setRollbackOnly`），断言该项目的 `att_project` 行与 `wdata_scheduler_project` 行都不存在。失败发生在 `open` 已执行之后，所以这条用例能区分“加入调用方事务”与“自行提交”。现有 `roleInitializationFailureRollsBackProjectAndMembership` 的失败注入在 `open` 之前，不用它承担这个证明。实现若让 `open` 自行提交，这条用例会以两种形态之一失败——插入关联行时触发外键违例（项目行尚未提交），或回滚后关联行仍然存在；出现其中任何一种都说明实现有误。
- [ ] Add: 用一个最小的 Spring 上下文断言 `wdata.scheduler.enabled=false` 时关联存储的 Bean 存在而 `SchedulerProjectSynchronizer` 的 Bean 不存在。
- [ ] No owner-doc update required for this phase（所有者文档在 Phase 5 统一更新）。
- [ ] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

Exit Criteria:

- [ ] `grep -rn "wdata_scheduler_project" services/wdata-server/src/main/java/tech/wdata/project` 输出为空。
- [ ] `backend-verify` 与 `backend-postgres-it` 在本阶段结束时都 exit=0。

## Phase 2 — 调度器侧改走契约

Targets: `services/wdata-server/src/main/java/tech/wdata/scheduler/SchedulerProjectSynchronizer.java`、`services/wdata-server/src/main/java/tech/wdata/project/`（`ProjectLinkTargets` 的实现）、`services/wdata-server/src/test/java/tech/wdata/scheduler/`
Skill: `none`

- [ ] Add: `ProjectLinkTargets` 的实现类放在 `tech.wdata.project`，只含“契约”一节列出的四条针对 `att_project` 的查询、加锁与回写，不含任何关联表的 SQL。
- [ ] Fix: `claimPending`、`claimUnknown`、`link` 严格按“契约”一节的对照表改经 `ProjectLinkTargets` 与关联存储，删除 4 条直接读写 `att_project` 的 SQL；`Attempt` 记录、`matches`、`reason`、`create`、`reconcile` 的判定与原因取值不变。
- [ ] Fix: `claimPending` 的三个分支逐字落实——取不到项目行锁试下一个；取到锁且更新恰好 1 行即认领并结束本轮；取到锁但更新影响 0 行也试下一个（与原语句过滤 `PENDING` 等价，不是本轮返回空）。候选遍历不设数量上限。
- [ ] Add: 用替身做一条编排单测（不连库）——两个候选里第一个取到了项目行锁但关联行更新影响 0 行时，认领落到第二个；全部取不到锁时返回空；第一个就认领成功时不尝试第二个。替身只用于这段纯编排，事务语义由下面的真实库用例证明。
- [ ] Add: 真实 PostgreSQL 上的集成测试——两个 `PENDING` 项目里较老的一个被别的事务锁住时，认领落到较新的那个。
- [ ] Add: 真实 PostgreSQL 上的集成测试——关联行改为 `LINKED` 因远端编号唯一约束而失败时不回写 `att_project.code`，断言状态为 `FAILED`、`reason` 为 `REMOTE_CODE_CONFLICT`、`code` 为空；现有 `code` 不一致时记 `LOCAL_CODE_CONFLICT` 且不回写。
- [ ] Proof: 现有三条用例不改断言并通过——`concurrentClaimsIssueAtMostOneAttempt`、`deleteHoldingProjectLockPreventsClaimAndUnknownCannotBeDeleted`、`foreignMarkerAndDuplicateRemoteCodesNeverBecomeLinked`。
- [ ] No owner-doc update required for this phase。
- [ ] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [ ] `grep -rn "att_project" services/wdata-server/src/main/java/tech/wdata/scheduler` 输出为空。
- [ ] `grep -rn "tech\.wdata\.project" services/wdata-server/src/main/java/tech/wdata/scheduler` 与 `grep -rn "tech\.wdata\.scheduler" services/wdata-server/src/main/java/tech/wdata/project` 的输出都为空。
- [ ] `backend-verify` 与 `backend-postgres-it` 都 exit=0。

## Phase 3 — 边界守卫与全量回归

Targets: `services/wdata-server/src/test/java/tech/wdata/ModuleBoundaryTest.java`（新）、`docs/context/project-context.md`
Skill: `none`

- [ ] Add: `ModuleBoundaryTest`（无门控）：从类路径读取已编译的 `.class` 文件并断言四点——`tech/wdata/project` 下没有任何类引用调度关联表的表名或 `tech.wdata.scheduler`；`tech/wdata/scheduler` 下没有任何类引用 `att_project` 前缀的表名或 `tech.wdata.project`；`tech/wdata/linkage` 下没有任何类引用 `org/springframework`、`java/sql`、`javax/sql` 或四个领域包名；`tech/wdata/datasource` 与 `tech/wdata/security` 下没有任何类引用调度关联表的表名。
- [ ] Fix: 守卫对类与包的引用同时匹配两种形式——源码里的点分形式（`tech.wdata.scheduler`）与 `.class` 常量池里的斜杠形式（`tech/wdata/scheduler`）；只匹配点分形式会漏掉真正的 import。
- [ ] Proof: 守卫会拒绝两类违规，各做一次并还原——反例一，临时在 `ProjectService` 里加回一条含关联表表名的字符串常量；反例二，临时在 `ProjectService` 里加一个对 `tech.wdata.scheduler.SchedulerProjectGateway` 类型的真实引用（例如方法内的 `SchedulerProjectGateway.class`；只写 import 而不使用类型不会进 `.class` 文件）。两次 `mvn verify` 都应因 `ModuleBoundaryTest` 失败而 exit 非 0；还原后再次 exit=0。三次的输出都写进报告。
- [ ] Fix: `docs/context/project-context.md` 的后端 Build 与 Unit tests 两行同步无门控用例的实际数量。
- [ ] Proof: `backend-verify` exit=0；`backend-postgres-it` exit=0 且 PostgreSQL 集成测试全部真实运行并通过，真实 DS 2 项与真实数据源 1 项跳过——跳过不是通过，在报告里如实写明。
- [ ] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [ ] `ModuleBoundaryTest` 在 `mvn verify` 里真实运行并通过；它对表名型与 import 型两类人为违规都确实失败。
- [ ] `project` 主代码对 `wdata_scheduler_project`、`scheduler` 主代码对 `att_project`、两个包之间任何方向的 import，三项 `grep` 的行数都是 0。

## Phase 4 — 真实 Admin 会话验证

Targets: `scripts/verify-project-scheduler-contract.mjs`（新）、`docs/testing/2026/12-07.md`（测试记录）
Skill: `none`

- [ ] Add: `scripts/verify-project-scheduler-contract.mjs`——启动隔离 Admin（复用 `_tmp/continew-admin-wi3` 的可运行 jar，登录与验证码处理沿用 `scripts/verify-websocket-handshake.mjs` 的做法，不修改那个脚本）与 `wdata-server`（`mvn package` 的可运行 jar，`WDATA_DS_ENABLED=false`）；两者各用一个数据库，都在隔离 PostgreSQL 容器里，Admin 另用隔离 Redis。对库里的数据做断言或改动一律经 `docker exec -i wdata-p2-local-20261204 psql -U postgres -d <库>`（宿主机没有 `psql`）。以真实登录取得会话令牌后经 w-data 的 REST 接口断言：(a) 创建项目后库里恰有一条 `PENDING` 关联行，列表与详情接口里该项目的 `schedulerStatus` 都是 `PENDING`，详情的 `schedulerCanRecheck` 为 true；(b) `PENDING` 下调用 recheck 返回 409 与文案“当前关联状态无需重新核验”；(c) 在一次性库里把该关联行改为 `FAILED` 后详情显示 `FAILED`，recheck 成功且状态变为 `UNKNOWN`；(d) `UNKNOWN` 下删除项目返回 409 与文案“调度项目已关联或结果待确认，暂不能删除”，把关联行改回单条 `PENDING` 且 `code` 为空后删除成功；(e) 两个服务的日志里没有凭据——对 Admin 的日志文件（路径经 `WDATA_ADMIN_LOG_PATHS` 取得）与 `wdata-server` 写在 `_tmp/` 下的日志文件，按本次运行注入的数据库口令、Admin 登录口令与会话令牌的字面值检索，零命中才算通过。脚本结束时清理自己启动的进程，并把两个容器恢复为停止。
- [ ] Proof: 仓库根运行 `node scripts/verify-project-scheduler-contract.mjs`，exit=0 且 (a) 至 (e) 全部通过；运行后没有残留进程，两个容器为停止状态。
- [ ] Add: `docs/testing/2026/12-07.md` 写入本次探针测试记录（命令、结果、未覆盖项），并写明覆盖边界——只用超级管理员会话；项目管理员与普通成员的权限分支由 `ProjectRolePostgresTest` 的真实库用例 `onlyProjectAdministratorsCanRequestAQueryOnlySchedulerRecheck` 覆盖。
- [ ] No owner-doc update required for this phase（测试记录在 `docs/testing/`，所有者文档在 Phase 5 更新）。
- [ ] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [ ] `admin-session-verify` exit=0；测试记录已写入并写明覆盖边界。
- [ ] 脚本结束后工作树里没有残留的运行产物（日志与临时文件都在被忽略的 `_tmp/` 下）。

## Phase 5 — 文档对齐与日志

Targets: `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/design/project-management.md`、`docs/context/codebase-map.md`、`docs/context/project-context.md`、`docs/logs/`（路线图专用日志，按写入当日命名）、`docs/logs/index.md`
Skill: `none`

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [ ] Fix: `docs/architecture/module-boundaries.md`——包间 import 的边改为现状（两个领域包各增加一条到 `tech.wdata.linkage` 的边，彼此仍无 import）；依赖表补 `tech.wdata.linkage` 一行并更新 `project`、`scheduler` 两行；“调度关联的跨包事实”改为按契约描述（哪一侧读写哪张表、经哪个方法）；“登记在册的偏离”改写为解耦后的状态，删掉“由 M3-WI35 承接”“解耦落地之前保持有效”“AI 不自行改代码”三处过渡表述；把 `ProjectService.delete` 直接读取 `da_datasource_project_rel` 登记为已知偏离。
- [ ] Fix: `docs/architecture/integration-and-transaction-patterns.md`——Local-First 第 1 条、Idempotency 与 Unknown-Result 各条里点名类和方法的句子改为契约后的写法（事务边界、加锁顺序、“只查询不重发”的事实不变）；Test Ownership 表补上新增用例。
- [ ] Fix: `docs/design/project-management.md`——核对其中的描述没有被这次改动改变的类名或方法名；有则做最小更新，没有则在报告里写明无需更新。
- [ ] Fix: `docs/context/codebase-map.md`——补 `tech.wdata.linkage`、新增的测试与脚本；后端应用一行的包列表、搜索提示与脆弱文件行同步。
- [ ] Fix: `docs/context/project-context.md`——后端一行的业务包列表补上 `linkage`；后端验证两行的用例数与 `scripts/verify-project-scheduler-contract.mjs` 的登记。
- [ ] Add: 路线图专用日志追加 `AI decision:` 条目（契约落位的取舍、契约里暴露行锁语义的残余、认领影响 0 行时继续下一候选的取舍、被否决的备选）与一条 `Verification:` 状态行。
- [ ] Proof: `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个键均 exit=0。
- [ ] Proof: `git status --porcelain` 列出的路径只落在 `services/wdata-server/`、`scripts/` 与 `docs/` 之下——`apps/` 与 `integrations/` 无改动，不改前端与 Admin 覆盖层。
- [ ] `docs/logs/` updated（路线图专用日志）。
- [ ] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。

## Execution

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

## Verification

## Closure

## Deferred But Adjudicated

### `ProjectService.delete` 直接读取数据源域的表

- Classification: `watch-only residual`
- Why Not Blocking Closure: 与本计划消除的偏离同类，但方向是 `project` 读 `datasource` 的表 `da_datasource_project_rel`（删除保护里统计有效的数据源分配），而所有者文档写 `project` 不依赖 `datasource`。本计划的范围是 WI35 点名的两个包与 `wdata_scheduler_project`。
- Successor Required: `no`（重开事件：所有者决定如何处置时——立一个工作项，或在所有者文档里登记为允许的例外；本计划先把它写进 `module-boundaries.md` 的已知偏离）

### 测试代码对另一领域表的直接访问

- Classification: `watch-only residual`
- Why Not Blocking Closure: 守卫只检查主代码；`scheduler` 与 `project` 的测试仍直接读写另一领域的表造数与断言，并在 `SchedulerProjectPostgresTest` 里 import 项目包的类。
- Successor Required: `no`（重开事件：测试的组织方式需要随包边界调整时）

### 认领由一条连接语句改为两步

- Classification: `accepted residual`
- Why Not Blocking Closure: `claimPending` 从“一条带 `SKIP LOCKED` 的连接语句”变为“列出全部候选、逐个取项目行锁”，按“契约”一节的对照表语义等价，但不是同一段 SQL；等价性由真实 PostgreSQL 用例证明（并发认领、删除持锁阻止认领、跳过被锁的较老候选），影响 0 行的分支由替身做的编排单测证明，样本是单机隔离库。时效上的差异：候选集合以列举瞬间的快照为准，列举之后才提交的候选本轮不会被认领，由下一轮认领。成本上的差异：原语句带 `LIMIT 1`，新做法每轮取回全部 `PENDING` 行（软删项目留下的行不会自动清除）再逐个试锁；原查询同样要扫描候选，单机研究平台的规模下这点差异没有测量过。
- Successor Required: `no`（重开事件：多实例部署下出现重复认领或认领遗漏的报告时，或 `PENDING` 行的积压大到影响每轮认领的耗时测量时）
