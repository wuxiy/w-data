# Integration and Transaction Patterns

## Purpose

记录 `w-data` 的外部集成——DolphinScheduler 项目关联及 PostgreSQL、Doris 数据源连接——在本地优先、幂等、未知结果归属与事务边界上的做法。目标态的统一任务运行、单写准入、迟到提交与 fencing 规则以 `docs/architecture/system-architecture.md` §6 为准，本文件不重复。

## Current Integrations

- **DolphinScheduler 项目关联（可选）**：`wdata.scheduler.enabled`（环境变量 `WDATA_DS_ENABLED`）为 `true` 时装配 `DolphinSchedulerProjectGateway` 与 `SchedulerProjectSynchronizer`；关联表存储 `JdbcSchedulerProjectLinks` 不以该开关为条件，始终装配。关闭时项目照常创建，关联记录保持 `PENDING`，页面显示“待关联”。
- **轮询节奏**：`WdataApplication` 带 `@EnableScheduling`。`SchedulerProjectSynchronizer.runOnce` 默认每 15 秒执行一次（可由 `wdata.scheduler.poll-ms`、`wdata.scheduler.initial-delay-ms` 调整），先做可用性探测（`gateway.checkAvailable()`），每轮最多认领 1 个待创建项目，并对最多 10 条 `UNKNOWN` 记录做对账；同一条 `UNKNOWN` 记录两次核对之间至少间隔 30 秒。
- **协议封装**：DS 的 HTTP 细节只在 `DolphinSchedulerProjectGateway`——令牌经 `token` 请求头发送，连接超时 3 秒、读超时 8 秒、不跟随重定向；`SchedulerProjectGateway` 接口只暴露 `targetId`、`checkAvailable`、`create`、`get`、`find`。`WDATA_DS_TARGET_ID` 是稳定的 DS 实例标识，关联表以它区分远端目标。
- **PostgreSQL 数据源连接**：`PgDatasourceConnector` 以只读连接执行连接测试（`SELECT 1`）与元数据读取；只允许连接 `WDATA_DATASOURCE_ALLOWED_HOSTS` 名单内的主机与端口（名单为空时全部拒绝），并发连接上限为 8。

### Doris 数据源集成

Doris 契约与范围以 `docs/design/datasource-management.md` 为准。连接器按数据源类型分派，复用主机端口允许名单、连接并发上限、只读、超时、结果及扫描上限和异常脱敏要求。MySQL Connector/J 使用属性式连接配置，TLS 的 `disable`、`require`、`verify-full` 分别映射 `DISABLED`、`REQUIRED`、`VERIFY_IDENTITY`。

使用 JDBC catalog 对应 Doris 配置库：列举 catalog 后精确限制配置库；表和列读取将库作为 catalog，并以返回行的 catalog、表名和普通表类型进行精确过滤。转义元数据 pattern，不能依赖 schema 参数约束 catalog。主键未知返回 null，不以模型键或 JDBC 空结果推断关系主键。外部元数据读取在本地事务之外，返回前沿用项目权限、有效关联和数据源版本复核；超限与异常返回明确错误。对不可区分的隐藏和不存在对象只报告没有可见结果。

## Local-First Rule

1. **先落库再发远端请求。** `ProjectService.create` 在同一个本地事务中写入 `att_project`、成员与项目角色，以及一条默认 `PENDING` 的 `wdata_scheduler_project` 记录（经 `SchedulerProjectLinks.open` 写入，加入调用方的事务，调用方回滚时一并回滚）。
2. **尝试之前登记未知态。** `SchedulerProjectSynchronizer.claimPending()` 在事务内按 `created_at, project_id` 列出全部 `PENDING` 候选，逐个经 `ProjectLinkTargets.tryLockActiveCode` 以 `FOR UPDATE SKIP LOCKED` 锁住未删除的项目行，再把关联行改为 `UNKNOWN` 并写入 `target_id`、`attempt_id`、`attempted_at`；更新恰好 1 行即认领并结束本轮，取不到项目行锁或更新影响 0 行（候选在列举之后已被并发认领）都试下一个候选，每轮至多认领一条。加锁顺序是先项目行、后关联行。事务提交之后才在事务外调用 `gateway.create(...)`。
3. **崩溃之后只查询，不重发。** 即使进程在状态改为 `UNKNOWN` 之后、远端请求发出之前崩溃，后续对账也只执行查询；远端始终查不到时记录保持 `UNKNOWN`（原因 `NOT_FOUND`），不会自动重新创建，需要人工核实。
4. **人工“重新核验”同样只查询。** `ProjectService.requestSchedulerRecheck` 经 `SchedulerProjectLinks.requestRecheck` 只把 `UNKNOWN` 或 `FAILED` 的记录改回 `UNKNOWN` 并清空 `checked_at`，交由 `reconcile()` 处理，不触发 `create`；只有项目管理员可发起。

## Idempotency And Deduplication

- **稳定的随机远端标识。** 每条关联记录带 `remote_key`（迁移中默认随机 UUID，全表唯一）。远端项目名是 `wd-` 加去掉连字符的 `remoteKey`，描述是 `wdata-project:` 加 `remoteKey`（见 `SchedulerProjectSynchronizer.Attempt`）；业务项目重命名不会改写远端名称。描述标记只用于识别资源，不是认证凭据，不能防止 DS 管理员篡改。
- **完整分页后精确匹配。** `DolphinSchedulerProjectGateway.find(name)` 按每页 100 条、最多 2000 条翻完全部搜索结果，校验页码与总数一致，只保留名称精确相等的条目，结果不一致时抛出 `RemoteFailure`。`SchedulerProjectSynchronizer.matches()` 再核对名称、描述标记与正整数 `code`；创建或对账成功之前都用 `gateway.get(code)` 做二次确认。
- **远端 `code` 唯一。** 迁移 `/services/wdata-server/src/main/resources/db/migration/003-scheduler-projects.sql` 对 `(target_id, remote_code)` 建立唯一索引，同一 DS 实例内一个远端项目只能被一条本地记录认领。`link()` 先经 `ProjectLinkTargets.lockActiveCode` 持有项目行锁并读回本地 `code`：本地 `code` 已有值且不等于远端编号时记录转为 `FAILED`（`LOCAL_CODE_CONFLICT`），本地 `code` 保持不变；关联行改为 `LINKED` 时若触发唯一约束冲突（`DataIntegrityViolationException`），事务回滚，记录转为 `FAILED`（`REMOTE_CODE_CONFLICT`）。只有关联行改为 `LINKED` 恰好 1 行之后才经 `ProjectLinkTargets.assignCode` 回写 `att_project.code`。
- **并发认领只产生一次尝试。** `claimPending()` 与 `claimUnknown()` 都用 `SKIP LOCKED` 行锁（前者锁项目行，后者锁关联行），状态更新以 `attempt_id` 为条件，过期的尝试不能覆盖更新的尝试。候选集合以列举瞬间的快照为准，列举之后才提交的候选由下一轮认领。

## Unknown-Result Ownership

- **创建结果不确定时保持未知。** `create()` 遇到任何运行时异常（超时、断连、响应丢失都表现为异常）、返回体与本次尝试不符、或 `get(code)` 二次确认不一致时，记录保持 `UNKNOWN`，原因分别为 `CREATE_UNCERTAIN`、`CREATE_RESPONSE_UNCONFIRMED`、`CODE_LOOKUP_MISMATCH`。代码不假设任何远端异常或 HTTP 状态能证明请求没有副作用。
- **对账只认唯一匹配。** `reconcile()` 查询远端：没有匹配时保持 `UNKNOWN`（`NOT_FOUND`）；匹配到多条，或名称、标记不符时转 `FAILED`（`NAME_OR_MARKER_CONFLICT`）；唯一匹配且 `get(code)` 确认后才 `link` 为 `LINKED`；查询不可用时保持 `UNKNOWN`（`QUERY_UNAVAILABLE`）。
- **未知或冲突状态阻止删除。** `ProjectService.delete` 只在 `att_project.code` 为空且关联记录恰为一条 `PENDING`（状态经 `SchedulerProjectLinks.statuses` 在持有项目行锁时读取）时放行，其余情况返回 HTTP `409`（“调度项目已关联或结果待确认，暂不能删除”）。任务发布功能尚未实现（见 `docs/design/project-management.md`），发布前的关联与权限复核属于目标态要求。
- **历史编号不自动认领。** 迁移 `/services/wdata-server/src/main/resources/db/migration/003-scheduler-projects.sql` 把升级时 `att_project.code` 已有值的旧项目标为 `LEGACY`；这类记录没有 `target_id`、`attempt_id` 与 `remote_code`，不会被自动创建或认领。

## Transaction And Credential Boundaries

- **远程调用在数据库事务之外。** `SchedulerProjectSynchronizer` 只在认领（`claimPending`、`claimUnknown`）与最终绑定（`link`）时开启短事务，对 DS 的 HTTP 调用都发生在 `TransactionTemplate` 之外；`link` 里把关联行改为 `LINKED` 与回写 `att_project.code` 是同一个短事务里的两步：项目行锁由 `lockActiveCode` 在事务开头取得，回写只发生在关联行改为 `LINKED` 恰好 1 行之后。`DatasourceService` 同样在事务外执行连接测试（`connector.test`）与元数据读取，并在读取之后用 `recheckMetadata` 复核项目权限、数据源关联与配置版本，版本变化时返回 `409`。撤销或移除项目管理员时的「仍启用的管理员」判定在持有项目行锁之后调用身份服务，是这条规则的一个有界例外（最坏持锁时长是其他管理员数乘以 8 秒），原因是判定必须在锁后才能挡住并发卸任。
- **没有跨库事务。** 业务服务只有一个受 Spring 管理的本地数据源；与 Admin、DS 的交互只经 HTTP，Admin 数据库、w-data 业务库与 DS 数据库之间不存在分布式或跨库事务。`PgDatasourceConnector` 对外部数据源的只读连接单独建立，不参与本地事务。
- **凭据只经环境注入。** DS 令牌（`WDATA_DS_TOKEN`）只用于组装 `token` 请求头；数据源主密钥（`WDATA_DATASOURCE_MASTER_KEY`）只用于派生 AES-GCM 密钥，密文存于 `wdata_datasource_secret`，接口只返回 `hasPassword` 布尔值；数据源密码只在连接目标数据库时使用。业务服务主代码只有一条日志语句（`SchedulerProjectSynchronizer` 的固定告警文案），不含凭据；`DatasourceModels.Input.toString()` 固定返回脱敏文本；`PgDatasourceConnector` 把驱动异常替换为固定文案后抛出，避免密码、URL 或 SQL 文本外泄。
- **任务脚本中的凭据属于目标态要求。** `wdata-server` 当前不生成 DS 任务脚本；目标方案对 `rawScript` 等位置的要求见 `docs/analysis/2026-12-01-1000-w-data-target-architecture.md`。

## Test Ownership

| 测试 | 条件 | 覆盖 |
| --- | --- | --- |
| `DolphinSchedulerProjectGatewayTest` | 无门控，本地桩 HTTP 服务器 | 创建请求的表单与令牌头、大整数 `code` 不丢精度、翻完全部页并只保留精确名称、页总数不一致与未授权时拒绝 |
| `SchedulerProjectPostgresTest` | 需 `WDATA_TEST_DB_URL`（隔离 PostgreSQL） | 先登记 `UNKNOWN` 再创建；调度不可用时保持 `PENDING`；响应丢失与重启后只对账、不重复创建；外部标记与重复 `code` 不被关联；并发认领只产生一次尝试；`UNKNOWN` 不能删除；过期尝试不覆盖新尝试；较老候选的项目行被别的事务锁住时认领落到较新的那个；远端编号冲突转 `FAILED`（`REMOTE_CODE_CONFLICT`）且不回写 `code`，本地 `code` 不一致转 `FAILED`（`LOCAL_CODE_CONFLICT`）且保留本地 `code` |
| `SchedulerProjectDolphinTest` | 需 `WDATA_TEST_DS_BASE_URL`（一次性 DS 与隔离库） | 对真实 DS 创建并确认；创建响应丢失后对账到 `LINKED` 且只创建一次 |
| `SchedulerClaimOrchestrationTest` | 无门控，不连库（替身） | `claimPending` 的候选遍历：取到项目行锁但更新影响 0 行时落到下一个候选，全部取不到锁时返回空，第一个就认领时不尝试第二个 |
| `SchedulerWiringTest` | 无门控，不连库 | `wdata.scheduler.enabled=false` 时关联存储的 Bean 存在而同步器的 Bean 不存在 |
| `ProjectRolePostgresTest` | 需 `WDATA_TEST_DB_URL`（隔离 PostgreSQL） | 与调度关联相关的两项（其余用例见该测试类）：创建项目后把事务标记为仅回滚时项目行与关联行一并回滚；只有项目管理员可发起重新核验 |
| `ModuleBoundaryTest` | 无门控，不连库 | 主代码包边界（见 `docs/architecture/module-boundaries.md`）：`project` 不引用关联表与调度包、`scheduler` 不引用项目表与项目包、`linkage` 不依赖 Spring / JDBC / 领域包、`datasource` 与 `security` 不引用关联表 |
| `/scripts/verify-project-scheduler-contract.mjs` | 隔离 Admin、业务服务（调度集成关闭）与一次性库，经隔离运行器 | 真实登录会话下：新建项目的待关联记录与接口字段、`PENDING` 下重新核验被拒、`FAILED` 下重新核验成功、`UNKNOWN` 阻止删除而 `PENDING` 可删除 |
