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

使用 JDBC catalog 对应 Doris 配置库：列举 catalog 后精确限制配置库；表和列读取将库作为 catalog，并以返回行的 catalog、表名和普通表类型进行精确过滤。转义元数据 pattern，不能依赖 schema 参数约束 catalog。主键未知返回 null，不以模型键或 JDBC 空结果推断关系主键。外部元数据读取在本地事务之外，返回前沿用项目权限、有效关联和数据源版本复核；超限与异常返回明确错误。对不可区分的隐藏和不存在对象只报告没有可见结果。只读是默认；唯一例外是建模物化的那一条建表语句，它经 `withWriteConnection` 发送，契约见下面的「建模物化」一条。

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
- **建模物化：建表语句只发一次，结果不明时停在「创建中」。** `ModelMaterializationService` 把一条物化记录（表 `dp_model_materialized`）对应一次「把一个逻辑模型作为一个表建进一个 Doris 数据源」的尝试，状态沿用 qData 的五个取值。做法与调度项目关联同构：
  - **语句只由模型生成。** `Ddl` 从模型启用的字段生成恰一条 `CREATE TABLE`（主键列在最前，重复键表，按首列哈希分桶一个桶，单副本）；标识符限定为字母、数字和下划线，注释转义引号与反斜杠并去掉控制字符。不接受用户 SQL，不建表结构以外的东西（默认值不进语句）。
  - **先登记再发送。** 开始一次尝试时在一个短事务里把记录从「未创建」或「失败」改成「创建中」并保存这次要执行的语句（更新以状态为条件，恰好 1 行才算认领），事务提交之后才在事务外做存在性预检与执行。所以一条「创建中」的记录不可能被重试再次认领，建表语句不会被第二次发送。
  - **预检与执行都经数据源域。** 存在性预检（`DatasourceService.tableShape`，只读）与执行（`DatasourceService.createTable`）都带当前项目，由数据源域按与元数据发现相同的规则判定（平台的数据源查询权限、项目成员身份与项目角色、项目有效、数据源启用且已分配给该项目），并在发送前后各复核一次。数据源域只接受针对该数据源所配置库的、恰一条不带其他语句的 `CREATE TABLE`，库名与表名由它自己核对。
  - **结果分类。** 驱动明确报告超时或连接中断（语句已发出后的连接异常）才算结果未知；数据库返回的错误、以及连接根本没建立起来，都算「失败」——Doris 的建表对客户端是原子的，返回错误即表未建成。失败的原因只用固定文案加数据库错误代码，不带驱动原文（原文可能含用户名、主机或 SQL）。
  - **落定。** 目标表已存在：记「已存在」，不执行、不发布。执行成功后按列名与类型核对目标表，一致才记「成功」并把模型置为已发布、记下数据源；不一致记「失败」。执行结果未知、或执行成功但核对没能完成（复核时被拒绝）：保持「创建中」，提示先核对。
  - **核对只读。** 「核对」只读取目标表：不存在退回「未创建」（此后才能重试）；存在且列一致记「成功」并发布；存在但不一致记「失败」。被数据源域拒绝时原样返回，记录保持「创建中」。核对按模型当前的字段比对。
  - **租户内唯一。** 同一租户里一个（数据源，表名）只有一条有效记录（部分唯一索引）。两个租户把同一个物理库登记成各自的数据源时，后到的一方预检会看到表已存在，只得到「已存在」。
- **进程内异步执行与单飞约束（采集、质量执行）。** 元数据采集与质量执行都在业务服务进程内异步运行，没有调度引擎：
  - **先落运行记录，再交给执行器。** 触发请求在鉴权通过后写运行记录（采集写 `mc_task_instance`、质量写 `dpp_quality_log`，状态为运行中），并把触发人与当前项目记在该行上（w-data 新增的两列）；提交之后执行器只认这一条记录。触发时的判定与读目标数据源的请求相同：调用者能在当前项目里发现每个稽查对象的数据源（平台的数据源查询权限、项目成员身份与项目角色、有效的项目关联），否则 403 / 404。
  - **执行不带用户的访问令牌。** 执行器读目标数据源只经数据源域不带调用者的内部方法，判定集合恰好是「数据源启用，且仍分配给运行记录上记载的项目」，执行前后各核对一次；运行期间撤销触发人的权限不中断已在进行的运行，数据源被停用或移出项目则该次运行（质量：涉及其数据源的规则）落定为失败。
  - **同一记录同时只跑一次，由数据库约束保证。** 「运行中」状态上的部分唯一索引（采集按任务、质量按任务）挡住第二个触发，重复触发返回 409；触发前先把早于本进程启动时刻的「运行中」行落定为已中断（状态 3），否则遗留行会一直占着这个位置。中断判定按进程启动时刻，只在单副本下准确。
  - **结果逐条落库。** 质量执行的每条规则核对完就写自己的结果行与问题行（同一个短事务），一条规则出错只把这一条记为失败，其余规则照常，整次运行记失败；运行行在全部规则处理完后落定。采集在发现之后比对并一次落定。
  - **崩溃之后不重跑。** 进程重启时正在进行的运行停在「运行中」，下一次查看或触发时落定为已中断，不自动重跑；数据源域的只读查询没有副作用，所以中断不留需要核对的远端状态。
- **历史编号不自动认领。** 迁移 `/services/wdata-server/src/main/resources/db/migration/003-scheduler-projects.sql` 把升级时 `att_project.code` 已有值的旧项目标为 `LEGACY`；这类记录没有 `target_id`、`attempt_id` 与 `remote_code`，不会被自动创建或认领。
- **只读查询入口：结果未知就是没有副作用。** `DatasourceService.select` 的结果分「已完成 / 被拒绝 / 结果未知」三种；结果未知只出现在驱动明确报告超时或语句发出后连接中断。只读语句没有副作用——这一点的依据是语句规则：规则拒绝的文本不发往数据库，发往数据库的恰是一条 `SELECT` 或 `WITH`；PostgreSQL 上另有只读事务兜底，Doris 上驱动的多语句开关只是客户端设置、不是防线，所以在 Doris 上「没有副作用」完全靠语句规则。调用方按失败处理，不自动重发，也没有需要登记的未知态。语句与片段规则、行数与尺寸上限、超时与数据范围见 `docs/design/datasource-management.md` 的「供其他域借用的发现能力」。`select` 走自己的执行路径（语句超时 30 秒、套接字超时 40 秒），不复用元数据发现的 5 秒超时；执行前后的授权复核与元数据发现相同（数据源版本变化返回 `409`）。

## Transaction And Credential Boundaries

- **远程调用在数据库事务之外。** `SchedulerProjectSynchronizer` 只在认领（`claimPending`、`claimUnknown`）与最终绑定（`link`）时开启短事务，对 DS 的 HTTP 调用都发生在 `TransactionTemplate` 之外；`link` 里把关联行改为 `LINKED` 与回写 `att_project.code` 是同一个短事务里的两步：项目行锁由 `lockActiveCode` 在事务开头取得，回写只发生在关联行改为 `LINKED` 恰好 1 行之后。`DatasourceService` 同样在事务外执行连接测试（`connector.test`）与元数据读取，并在读取之后用 `recheckMetadata` 复核项目权限、数据源关联与配置版本，版本变化时返回 `409`。撤销或移除项目管理员时的「仍启用的管理员」判定在持有项目行锁之后调用身份服务，是这条规则的一个有界例外（最坏持锁时长是其他管理员数乘以 8 秒），原因是判定必须在锁后才能挡住并发卸任。
- **物化同样遵守。** `ModelMaterializationService` 只在认领（改为「创建中」）、插入记录与落定（改状态、发布模型）时开短事务；存在性预检、建表执行与执行后的列核对都在 `TransactionTemplate` 之外，且都在请求线程里同步完成，没有后台任务。`PgDatasourceConnector.withWriteConnection` 是数据源域唯一的写连接入口：主机名单、校验与并发许可与只读连接相同，但不强制只读，并让 SQL 异常到达调用方——只有调用方知道失败的语句有没有可能改变目标。
- **没有跨库事务。** 业务服务只有一个受 Spring 管理的本地数据源；与 Admin、DS 的交互只经 HTTP，Admin 数据库、w-data 业务库与 DS 数据库之间不存在分布式或跨库事务。`PgDatasourceConnector` 对外部数据源的只读连接单独建立，不参与本地事务。
- **凭据只经环境注入。** DS 令牌（`WDATA_DS_TOKEN`）只用于组装 `token` 请求头；数据源主密钥（`WDATA_DATASOURCE_MASTER_KEY`）只用于派生 AES-GCM 密钥，密文存于 `wdata_datasource_secret`，接口只返回 `hasPassword` 布尔值；数据源密码只在连接目标数据库时使用。业务服务主代码只有一条日志语句（`SchedulerProjectSynchronizer` 的固定告警文案），不含凭据；`DatasourceModels.Input.toString()` 固定返回脱敏文本；`PgDatasourceConnector` 把驱动异常替换为固定文案后抛出，避免密码、URL 或 SQL 文本外泄。
- **建表用的是已登记数据源的凭据（所有者 2026-12-17 决定）。** 物化不另存连接信息，账号有没有建表权限由登记数据源时决定；没有权限时记录记「失败」，原因是固定文案「数据源账号没有执行建表的权限」。`DorisDatasourceConnector.executeCreateTable` 丢弃驱动的异常文本，只返回「已执行 / 被拒绝 / 结果未知」与一句固定原因（可带数据库错误代码）；物化记录上保存的是生成的建表语句与这句原因，不含凭据。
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
| `DorisCreateTableExecutionTest` | 无门控，不连 Doris（替身连接） | 建表结果的分类：成功；超时与发送后的连接异常算结果未知；数据库答错算被拒绝且原因不含驱动原文（含按文本识别的权限不足与表已存在）；连接打不开算未发送；名单外主机在连接前被拒；非 Doris 连接器拒绝建表 |
| `DdlTest` | 无门控，不连库 | 语句的形状（主键在前、注释转义、停用字段不进语句、无主键时首列作键）、字段类型到 Doris 类型的映射、不能用作标识符的名称被拒、列核对如何点名差异 |
| `ModelMaterializationPostgresTest` | 需 `WDATA_TEST_DB_URL`（隔离 PostgreSQL），数据源域为替身 | 状态机：成功并发布；已存在不执行不发布；被拒绝记失败；结果未知停在创建中且重试被拒；列不一致记失败；发送后的异常不能记为失败；发送前被拒绝记未执行；核对的三种落定与被拒绝时保持创建中；重试只在未创建或失败时发送；租户内唯一；权限 |
| `ModelingMaterializationDorisLiveTest` | 隔离运行器 `--backend-tests 'ModelingMaterial*DorisLiveTest'` 或 `--backend`（一次性 Doris，账号与库由运行器建立；建表账号另有 `DROP_PRIV`，每个用例结束后删掉自己建的表，所以同一套栈里再跑一遍也成立） | 真实 Doris：模型建成表、列的类型与精度核对一致、模型置为已发布并记下数据源；另一个租户遇到同名表只得到「已存在」；只能看的账号记「失败」且信息里不含用户名与口令；同一张表建两次第二次被拒为已存在；针对别的库的语句被拒 |
| `/scripts/verify-project-scheduler-contract.mjs` | 隔离 Admin、业务服务（调度集成关闭）与一次性库，经隔离运行器 | 真实登录会话下：新建项目的待关联记录与接口字段、`PENDING` 下重新核验被拒、`FAILED` 下重新核验成功、`UNKNOWN` 阻止删除而 `PENDING` 可删除 |
