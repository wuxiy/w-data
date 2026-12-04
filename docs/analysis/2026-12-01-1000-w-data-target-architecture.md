# w-data 目标架构与改造方案

> 日期：2026-12-01；2026-12-02 补充隔离 PoC。状态：用户确定了主要组件方向；本文为待实施的设计，完整版本组合尚未联调。有限 DS / Zeta 批任务验证见[实验记录](2026-12-02-1000-ds-zeta-observability-validation.md)。
>
> 本方案替代此前的 [qData 改造初步方案](2026-12-01-0900-qdata-continew-seatunnel-plan.md)；[底层组件清单](../references/qdata-component-inventory.md)记录的是原项目现状，不是目标部署清单。
>
> 系统架构、模块接口和任务运行安全边界已进一步细化为 [w-data 系统架构设计](../architecture/system-architecture.md)。本文保留版本与迁移细节；两者如有不同，以系统架构设计为准。

## 1. 已确定的方向

- **平台底座**：以 w-continew 所跟踪的 ContiNew Admin / Starter 为基础，逐步迁移 qData 业务功能。
- **AI**：用 AgentScope 承载原 qData AI 服务能力。
- **数据集成**：引入最新正式版 SeaTunnel，使用其 Zeta 引擎。
- **任务调度**：DolphinScheduler 负责数据任务的统一调度和编排。
- **数据仓库**：使用最新正式版 Apache Doris。
- **业务数据库**：使用 PostgreSQL 保存平台业务数据；Doris 保存选定的分析数据。
- **消息队列**：现阶段 w-data 底层不新增消息队列；任务状态、日志及断线对账按 DS / Zeta 查询、Worker 登记与 PostgreSQL 持久关联设计，并完成相应验收。[隔离验证](2026-12-02-1000-ds-zeta-observability-validation.md)

目标是保留并逐步迁移 qData 的数据集成、数据研发、建模、元数据、质量、治理、资产、数据服务和 AI 功能。首个数据链路打通只代表相应功能可用，不代表全平台迁移完成。个人研究用途，先采用可恢复的单机形态；隔离 PoC 不代表正式系统已实施或部署。

前端按 w-continew 风格重写，同时保留 qData 开源版成熟的数据模型、菜单、表单、字段和交互流程；具体对照清单、迁移规则及分阶段验收见 [qData 能力保留实施方案](../requirements/qdata-capability-preservation.md)。

## 2. 版本基线与证据

以下“最新”按 **2026-12-01** 的官方发布信息核对；正式实施时重新核对发行版和镜像 digest，再将可复现版本记录在仓库中，禁止用浮动的 `latest` 作为验收版本。

| 对象 | 本方案基线 | 依据与状态 |
| --- | --- | --- |
| qData | `1.6.9`，提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23` | 固定参考源码；当前未证明其既有 SeaTunnel 实现，按新接入处理。 |
| w-continew | 控制仓 `d4268bc8f97bb90c98198c86f601b744fb70a6e8`；Admin gitlink `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`；Starter gitlink `bb7c4390f62b324556362b6287fead2f23b6c144` | Admin 实际消费 Starter `3.0.0`、Spring Boot `4.1.1`、Java 17 字节码；当前子模块工作树额外有 PostgreSQL 补丁提交 `70b00a7`。不把跟踪的 Starter dev 版本当作 Admin 实际依赖。 |
| AgentScope | **建议 Java 版 `2.0.5`** | 用户已确定 AgentScope；Java 版是本方案推荐的实现语言，尚非用户指定版本，也未验证与当前 Boot 4 的兼容性。[Java 发布页](https://github.com/agentscope-ai/agentscope-java/releases/tag/v2.0.5) |
| SeaTunnel | **`3.1.0`** | 用户指定最新版；[官方下载页](https://seatunnel.apache.org/download/)列为 2026-11-17 发布。 |
| DolphinScheduler | **建议 `3.4.3`** | 截至本次调研的最新正式版候选；用户已确定使用该组件，具体版本仍以实施前核对和兼容测试为准。[发布页](https://github.com/apache/dolphinscheduler/releases/tag/3.4.3) |
| Doris | **`4.1.5`** | 用户指定最新版；[官网](https://doris.apache.org/download/)标为 Latest，另将 4.0.8 标为 Stable。这里遵循用户指定的 Latest，并不宣称兼容性已验证。 |
| PostgreSQL | **建议 `18.7`** | 用户指定 PostgreSQL，未指定必须最新主版本。w-continew 文档曾记录 18.4 环境验证，18.7 本次未实测；官网当前最新主版本是 19.0。18.7 是同一主版本的候选补丁，仍须验证。[官方版本表](https://www.postgresql.org/support/versioning/) |

最脆弱的前提是：**SeaTunnel 3.1.0、DolphinScheduler 3.4.3、Doris 4.1.5、PostgreSQL 18.7 及 AgentScope Java 2.0.5 能在本项目中协同工作**。官方分别支持相关能力不等于这个组合已通过测试；任一关键验证失败，保持旧路径和数据，记录具体失败，不私自把用户指定的最新版替换为旧版。

## 3. 总体架构与职责

```text
React 页面 ─ ContiNew Admin ─ PostgreSQL / Redis（基础身份和会话）
     │               ↑
     │       待验证的身份与权限接口
     └──── w-data 业务应用 ─ PostgreSQL（平台业务库）
                     ├─ AgentScope Java ─ 模型服务（本地或外部）
                     │       └─ 受权限约束的 Doris 查询工具
                     └─ DolphinScheduler API ─ DS 元数据库（独立 PostgreSQL 库）
                               │
                         DS Worker / Shell 任务
                               │
                         SeaTunnel 客户端与小型启动脚本
                               │
                         SeaTunnel Zeta 集群
                          ├─ PostgreSQL / 其他源数据
                          └─ Doris FE + BE（分析数仓）
```

- **ContiNew Admin**：用户、角色、菜单及底座身份能力；**w-data 外挂业务应用**：项目、业务权限、任务定义、数据源元数据、数据资产、界面与审计。两者的认证及权限传递需先验证；应用通过 API 调用 DS，不直接修改 DS 元数据表。
- **DolphinScheduler**：唯一的数据任务调度入口，负责手动触发、周期调度、工作流依赖和调度实例状态。新系统不另用 Quartz、SnailJob 或自建定时器执行同一数据任务；旧 qData 环境在迁移期可继续独立运行。
- **SeaTunnel Zeta**：执行数据接入、转换、批量同步和 CDC；自身维护 job 与 checkpoint，不承担工作流编排。
- **PostgreSQL**：保存平台用户、项目、配置、任务定义、业务运行记录、Agent 会话信息等。初期一个 PostgreSQL 实例使用两个独立数据库和账号：`wdata` 给平台，`wdata_scheduler` 给 DS；不是跨库事务。
- **Doris**：保存明确选择进入数仓的数据集和分析模型，不自动复制全部平台配置、账号或 DS 元数据。数据源也可以是用户配置的其他外部系统。
- **AgentScope**：处理对话、工具调用与模型交互；不自行成为调度器、数据真相源或免授权 SQL 执行器。

## 4. 平台底座与仓库边界

现有 `w-data` 已有 Git 历史和远端；不在根目录覆盖克隆。实施时以 `upstreams/qdata`、`upstreams/w-continew` 固定引用原项目及控制仓，w-continew 的 Admin/Starter 嵌套子模块按 gitlink 初始化；个人业务代码、配置和可重放补丁由 w-data 维护。

上游 Admin 源码和 w-continew 已有工作树保持可还原；在隔离副本确认已有补丁状态后重放其 PostgreSQL 驱动补丁。遵循 w-continew 的外挂优先原则，w-data 业务应用依赖与 Admin 实际消费版本对齐的 Starter 3.0.0；跨应用认证、注销和权限同步必须先验证，不能假定共享 Redis 或 JWT 即可互通。需要侵入 Admin 的改动保存为可重放补丁。新 React 界面以固定 Admin 版本为来源建立 w-data 副本，明确后续上游差异的合并方式。

PostgreSQL 中按领域管理业务表和 Liquibase 变更；DS 使用独立数据库和官方初始化脚本。平台、DS、CDC、Doris 写入及只读查询使用各自最小权限账号与连接池，不让 AI、DS 或 CDC 使用数据库超级用户。**qData 原有 MySQL/DM SQL 需要逐表、逐查询转换为 PostgreSQL 方言，不能假定切换 JDBC 地址即可完成。**

## 5. DolphinScheduler 与 SeaTunnel 的集成契约

### 5.1 一条调度入口

1. w-data 保存业务任务定义与修订版本，通过 DS 3.4.3 API 创建、发布工作流及定时计划。手动运行也是触发 DS 的单次工作流；平台不另外直调 SeaTunnel 提交相同任务。
2. DS Worker 使用内置 Shell 任务调用 w-data 的小型启动脚本，读取 worker 内可访问的 SeaTunnel 客户端与配置，再向 Zeta 集群提交任务。应用以 SeaTunnel REST 查询或停止已知 job，不把 REST 查询当作第二个调度入口。SeaTunnel 客户端和 Zeta 服务端各自需要可用、版本匹配的连接器和 JDBC 驱动；本次 PoC 的 FakeSource 文件引用还要求服务端可读客户端声明的相同绝对路径，其他资源分发方式须逐一验证。[验证记录](2026-12-02-1000-ds-zeta-observability-validation.md)
3. w-data 持久化项目、业务任务版本、DS workflow/task instance ID、SeaTunnel job ID、尝试次数及状态映射；任务配置只保存凭据引用和脱敏摘要。DS 是调度状态来源，SeaTunnel 是数据任务执行状态来源，平台记录关联和可查询的业务视图。
4. 批处理使用同步等待结果的客户端模式；不能使用 `--async` 后把“提交成功”当作数据写入成功。脚本不能只透传 CLI 退出码：必须确认 SeaTunnel 终态为 `FINISHED` 且存在**该次运行**在 Doris 的可见性证据，才向 DS 返回成功；已有任意数据不足以证明本次成功。取消、失败和未知状态均不得触发下游。CDC 是长期运行任务，由 DS 启动和管理，不作为等待其正常结束的普通 DAG 前置节点，也不通过周期任务反复启动。

DS 3.4.3 原生 SeaTunnel 插件本质也是执行本地 CLI，但它不返回引擎 job ID，`others` 也不主动解析 DS 内置变量，因此建议用 Shell 任务加小型脚本建立身份关联；关联机制的安全性仍需实测。原生插件文档列出的已验证版本仍是 SeaTunnel 2.3.1–2.3.3。隔离 PoC 已验证 DS 3.4.3 Shell + SeaTunnel 3.1.0 的合成批任务；原生插件、Doris 和 CDC 并未验证。[DS 插件文档](https://github.com/apache/dolphinscheduler/blob/3.4.3/docs/docs/en/guide/task/seatunnel.md) · [验证记录](2026-12-02-1000-ds-zeta-observability-validation.md)

### 5.2 任务身份、取消与凭据

- Shell 任务通过 DS 内置的 `system.task.instance.id` 将数字实例 ID 传给启动脚本；在单 DS、专用 Zeta 集群的研究范围内，SeaTunnel job ID 取 `8000000000000000000 + taskInstanceId`，由 `--set-job-id` 传入。此 ID 超过 JavaScript 安全整数范围，前端与 w-data 内部 JSON 使用十进制字符串；后端使用 `long` / PostgreSQL `bigint` 并校验范围，由 Java 后端按 SeaTunnel API 的 `long` 契约生成请求，避免经过 JavaScript 数值转换。脚本使用受限服务身份调用 w-data 内部运行登记接口：平台在 PostgreSQL 原子创建实例与 job ID 映射、建立双向唯一约束，只有首次登记且 job ID 未冲突时发放一次提交许可。许可发出后出现网络中断，记录进入待核实状态，不自动再次发放；定时任务与手动任务走同一流程。重复派发未取得许可时只能受控等待或返回非成功，不能直接返回 0。DS 的变量替换、数字范围、引擎接受和恢复后的唯一性均是上线前硬门槛；如不能可靠关联，停止该阶段，不做未经验证的重复提交。
- DS 取消 Worker 子进程不保证取消 Zeta 作业，且同步 SeaTunnel 客户端收到退出信号时默认可能触发远端取消。对 CDC，用户停止时先持久化停止意图并阻止新许可，再请求 Zeta 保存恢复点并停止、确认状态后才结束 DS Shell，避免进程退出与保存动作竞争；异常信号仍需对账。若许可已经发放，即使当前查不到 job 也只显示“取消待确认”；除确认引擎及目标事务终态外，还需证明旧 Worker 和在途请求无法迟到提交，或有经验证的 fencing，才可释放目标占用。否则保持待确认并排查，不按 TTL 自动释放。定期对账 DS 与 SeaTunnel 状态，处理 worker 失败或直接在 DS 操作造成的孤儿任务。
- 新任务默认关闭自动重试；具备明确幂等策略且经过故障对账后才开启。除了实例 ID 去重，平台还需在 PostgreSQL 对相同逻辑运行和目标表建立单写入方准入：前次任务终态未确认时，新的定时实例、重试或重复点击均不得提交；不得以超时自动释放准入，因为远端仍可能写入。SeaTunnel 查询可能只返回 job ID，历史也可能过期：平台必须及时保存已确认的终态；无明确终态时一律记为未知，不能据此推断未提交。
- DS 内置实例变量可被更高优先级参数覆盖，必须禁止用户覆盖保留参数，并核对 Worker 服务身份及 DS 项目、工作流、节点实例的关联；实例 ID 不是认证凭据。DS 启动响应丢失后，关联参数不等于远程幂等，未经验证的情况下不得盲目重发。详情见[运行模块契约](../architecture/system-architecture.md#6-核心设计统一任务运行模块)。
- DS 会记录任务参数及完整生成的 Shell 脚本；**不得把明文密码放进 rawScript、DS 的 environmentConfig、`-i` 参数、任务日志或仓库**。首条本地研究链路使用无密钥 HOCON 模板，由 Worker 执行用户读取受限凭据文件或容器安全环境；验证切换用户后的可访问性，并检查 DS 临时文件、日志与 SeaTunnel 日志后再验收。多数据源凭据管理复用 ContiNew 已有加密能力，动态注入机制需先验证，不预设新增密钥服务。
- DS 3.4.3 单机模式默认内存 H2，重启会清空元数据；必须显式使用 `wdata_scheduler` PostgreSQL 库并初始化 schema。DS 文档要求的 JDK 与 SeaTunnel 客户端分别核对；按官方文档先以 **DS/Worker JDK 11、Zeta JDK 17** 作为候选，验证跨进程客户端通信及插件后锁定。[DS standalone 文档](https://github.com/apache/dolphinscheduler/blob/3.4.3/docs/docs/en/guide/installation/standalone.md) · [SeaTunnel 安装文档](https://seatunnel.apache.org/docs/3.1.0/getting-started/locally/deployment/)

### 5.3 qData 调度接口升级

qData 固定源码使用 `/process-definition` 和 `/start-process-instance` 等旧接口；DS 3.4.3 对应工作流接口采用 `/workflow-definition` 和 `/start-workflow-instance` 等命名。不能原样复用旧封装或只替换一个路径；按项目、工作流创建/版本/发布、定时、启动、停止、日志、实例和历史记录逐项映射并做契约测试。[qData 旧接口](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/httpClient/constants/QianTongDCApiType.java) · [DS 3.4.3 控制器](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/controller/WorkflowDefinitionController.java)

## 6. PostgreSQL → SeaTunnel → Doris

首批用隔离的演示业务表验证，不将平台所有元数据默认同步到 Doris：

1. 先运行 PostgreSQL 表到 Doris 的一次性批量同步，使用独立目标表；确认字段、主键、数量、内容、时区及小数精度。
2. 再启用 PostgreSQL CDC：配置 `wal_level=logical`、具备最小权限的复制用户、publication、replication slot 和 WAL 容量监测。首批含更新/删除的表按连接器默认要求使用 `REPLICA IDENTITY FULL`；publication 必须包含主键和所需字段。`wal_level` 修改需要重启数据库，不能在已有实例上未经确认直接操作。
3. 对包含更新/删除的演示表，Doris 使用 Unique Key 模型；明确启用 `sink.enable-delete`。需要 checkpoint/2PC 时明确启用 `sink.enable-2pc` 并为作业配置唯一 label，两个选项默认并非自动开启。单 BE 研究环境生成、物化和恢复的表使用 `replication_num=1`；此配置没有副本冗余，不作为生产形态。
4. 分别持久化 SeaTunnel checkpoint/savepoint 与 Hazelcast IMap/MapStore（含 WAL），二者不是同一份状态。单机可按官方 HDFS 文件系统插件的本地文件模式使用持久卷，无需额外启动 HDFS 服务；将 MapStore 路径从临时目录移至持久卷。首期恢复路径候选 `--restore-with-checkpoint`：保存旧 `sourceJobId`，为新 DS 实例登记新的 `actualJobId` 并通过 `--set-job-id` 提交；取消后需显式配置并实测 checkpoint 保留。savepoint 保存成功不证明 checkpoint 恢复可用；恢复点、复制槽与目标事务须分别验证。SeaTunnel 3.1.0 的 `--restore` savepoint 路径会沿用旧 job ID、忽略新 ID，不能套用上述映射，在单独设计并验证前不开放。**2PC 开关不是端到端一致性的证明**；以重复执行、断网、重启和结果对账为准。[恢复源码](https://github.com/apache/seatunnel/blob/3.1.0/seatunnel-core/seatunnel-starter/src/main/java/org/apache/seatunnel/core/starter/seatunnel/command/ClientExecuteCommand.java)
5. 检测源表结构变更、WAL 积压和复制槽失效；对无法自动安全传播的 DDL、TRUNCATE、类型变化，停止或告警并按表处理，不宣称全部自动兼容。复制槽已失效时不盲目从旧 checkpoint 重启：先确认槽归属并停止作业，再按连接器指引重建槽、使用全新状态重新快照到隔离目标，对账通过后才切换。
6. 固定 `sink.datetime-timezone` 与 Doris 会话时区并验证跨时区、夏令时和精度；检查 Zeta Worker 能访问 Doris FE 重定向的 BE 地址，避免 FE 可达但 Stream Load 失败。

SeaTunnel 官方有 PostgreSQL CDC 和 Doris Sink 文档，但对本项目版本组合还未实测；官方 cookbook 与 connector 参考中部分 URL/表名写法存在差异，以固定版本 connector 校验和端到端结果为准。[PostgreSQL CDC](https://seatunnel.apache.org/docs/3.1.0/connectors/source/PostgreSQL-CDC/) · [Doris Sink](https://seatunnel.apache.org/docs/3.1.0/connectors/sink/Doris/) · [状态恢复](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/state-storage-and-recovery/)

## 7. AgentScope 替换 AI 服务

推荐以 **AgentScope Java 2.0.5** 作为 w-data 外挂业务应用中的 AI 模块，复用 ContiNew 身份体系和 PostgreSQL；这不需要为了 AI 再引入 Python 服务。跨应用身份上下文和权限传递仍需先验证。它是对用户所选 AgentScope 的实现建议，不代表 Java 与 Python 的全部能力完全一致。Spring Boot 4 / Jackson / Reactor / SSE 的实际兼容性需先验证。

- 使用 `io.agentscope:agentscope-bom:2.0.5`，按需引入核心库、模型提供方扩展和 JDBC 扩展；会话信息持久化于平台 PostgreSQL。长期工作区、多 Agent、MCP 和向量库不作为首条链路的前提。
- 首批保留问数功能：按用户项目权限读取已授权的 Doris 元数据 → 生成 SQL → 展示 SQL → 通过只读查询工具执行 → 返回结果或图表。原 qData 的对话历史、图表与数据开发辅助等功能逐项对照迁移。
- 模型身份、访问地址和密钥由用户后续配置；未配置模型时展示清晰不可用状态，其他数据任务不受影响。开发测试使用可复现的假模型，不能将假结果标为真实模型能力。
- 在请求入口从可信服务端捕获用户、租户、项目身份，明确传入 AgentScope 异步执行上下文；工具执行时再次鉴权，会话读取也校验归属，不假定线程切换后 ThreadLocal 自动保留身份。
- 将 ContiNew 身份映射至 Doris 的受限用户/角色与行列权限，或仅允许查询经验证隔离的租户视图；共享连接池不得跨身份复用权限状态。只读账号、表白名单和提示词本身不能阻止同表跨租户读数。
- 对工具执行实施表/视图允许列表、SQL 解析、单语句检查、查询超时及行数限制；嵌套查询、CTE、跨库对象和外部函数等不能安全判定时一律拒绝，明确拒绝 `SELECT INTO OUTFILE` 等导出语法。授权变更立即生效，历史会话读取也重新鉴权；无法确认权限或 SQL 安全时不执行。[Doris 数据权限](https://doris.apache.org/docs/4.x/admin-manual/auth/authorization/data/) · [SELECT 语法](https://doris.apache.org/docs/4.x/sql-manual/sql-statements/data-query/SELECT/)
- 记录请求、授权结果、SQL 摘要、耗时和失败原因；不在普通日志记录凭据、完整敏感数据或模型密钥。向外部模型发送数据前，以实际模型服务配置界定数据范围。

官方支持 Java 17 及以上，核心库可独立用于 Java 应用；并提供模型扩展和 JDBC 状态存储。[AgentScope 快速开始](https://java.agentscope.io/v2/en/docs/quickstart) · [JDBC 扩展](https://github.com/agentscope-ai/agentscope-java/blob/v2.0.5/agentscope-extensions/agentscope-extensions-jdbc/README.md)

## 8. 原 qData 组件的过渡处理

| 原组件/能力 | 目标与过渡 |
| --- | --- |
| Spring Boot 2 / 原系统权限 | 新业务逐域迁至 w-continew；旧系统在对应功能验收前作为独立参照运行，不共享 token 或双写业务表。 |
| DataX / Quartz | SeaTunnel / DolphinScheduler 承接数据集成和调度；旧任务先只读盘点，不能将 DataX JSON 或 Redis 游标当作 SeaTunnel checkpoint。 |
| 原 AI 服务 | 逐项由 AgentScope 模块承接；旧服务在问数、会话和关联功能对照通过前不视作完成替换。 |
| Spark / Flink / Hadoop | 不视为 SeaTunnel、DS 或 Doris 的天然前置；原功能和任务未对照前保留原环境与配置。新栈未覆盖且仍需使用的部分继续纳入版本升级与兼容验证，不擅自删除或断言都能替换。 |
| Redis | 按 w-continew 现有认证和缓存依赖保留，使用兼容版本并与 PostgreSQL、DS 分别验证。 |
| RabbitMQ | w-data 现阶段不新增消息队列；原 qData 的其他消息用途尚未逐项验证，保留过渡期原功能与配置，迁移时逐项确定承接方案和验收结果。 |
| MongoDB / Neo4j / kkFileView | 尚未指定这些组件的目标版本或替代方式；保留过渡期原功能和配置，逐项验证后决定。 |

既有真实任务如需迁移，先导出配置、记录源位点和目标快照，在隔离目标进行新旧对照；切换前停止旧写入，校验唯一写入方。新旧系统的认证和业务数据不直接互换。

## 9. 分阶段交付与验收

| 阶段 | 独立可用的结果 | 最低验收 |
| --- | --- | --- |
| 1. ContiNew + PostgreSQL | 新底座可登录、管理项目和数据源，旧 qData 独立可用 | 干净目录可重放版本与补丁；登录、菜单、权限、项目隔离、PostgreSQL 初始化和备份恢复通过。 |
| 2. DolphinScheduler 接入 | 新平台能创建工作流、手动触发、查看实例；DS 数据重启后保留 | DS 3.4.3 与 PostgreSQL 联调；工作流创建、发布、启动、暂停、历史及错误路径通过；旧任务不受影响。 |
| 3. SeaTunnel 批量入 Doris | 经 DS 启动一条 PostgreSQL → Doris 批任务 | 一次运行、定时、DAG、字段和结果对账；DS/SeaTunnel job ID 可关联；下游节点启动时 Doris 数据已 VISIBLE 且可查询；失败、超时、重复点击和取消均无未识别的重复写。 |
| 4. CDC 持续同步 | 全量快照加增量，持续把指定业务表同步到 Doris | 运行中插入、更新、删除；网络/进程中断、checkpoint 恢复、复制槽丢失告警、停止和重启；源目标主键与字段对账。 |
| 5. AgentScope 问数 | 在已有授权数据上完成对话、SQL 展示和受控查询 | 假模型和真实配置分别测试；鉴权、SQL 拦截、跨租户拒绝、SSE、会话恢复与模型故障降级通过。 |
| 6. 其余业务域逐项迁移 | 研发、元数据、建模、质量、治理、资产、API 服务逐域可用 | 每域以 qData 固定快照的菜单、操作、接口、权限、数据和错误路径为清单；未迁移功能继续保留旧入口。 |
| 7. 替换收口 | qData 对应能力、任务和数据均完成对照，才移除相应旧路径 | 全域功能、数据一致性、权限、恢复和资源消耗通过；保留未被新栈覆盖的原功能并明确列出。 |

每个阶段以其实际完成的功能独立交付；计划中的组件、页面和测试涉及 8 个以上文件及多个独立进程。不得把上述计划条目当作已实现功能。

## 10. 关键验证、消融与回滚

### 10.1 对照与故障注入

| 测试 | 验证内容 |
| --- | --- |
| 底座对照 | 固定同一 w-continew 基线，分别运行未接入和接入 w-data 的版本，对照登录、权限、租户、系统菜单及原有功能。 |
| 批量同步对照 | qData 旧执行器和新 SeaTunnel 对同一份源快照分别写隔离目标；比较行数、主键、字段值和时间窗口。无法等价转换的节点留在旧路径。 |
| 调度对照 | DS 单次与定时运行同一配置，核对业务记录、DS 实例、Zeta job ID、日志和目标数据；覆盖 worker 退出、任务取消、网络超时和重复触发。 |
| CDC 对照 | 在指定源表执行快照期间写入、更新、删除、重放、断网和重启；核对 Doris Unique Key、删除传播、label、源 LSN 和数据一致性。 |
| AI 消融 | 相同数据与模型输入，对比不开启查询工具、开启但拒绝越权、授权后执行三种结果；验证工具调用、授权控制和真实查询分别起作用。 |
| 压力与恢复 | 同一任务分别处理 N / 10N 合成数据，记录耗时、内存、WAL 积压与对账；实际执行 PG、DS、Doris 和 SeaTunnel 状态备份恢复。 |

正常、错误、越权、空表、特殊字符、小数、时区和停止后恢复均须覆盖。需要真实模型服务时才配置用户授权的模型账户；GitHub、Maven 与镜像仓库用于获取公开依赖；PostgreSQL、DS、Doris、源数据账号均以本地受限凭据配置，不进入 Git 或日志。

### 10.2 回滚与依赖故障

- **AI 或模型服务故障**：禁用 AI 入口或返回不可用，不影响任务调度和数仓读写。
- **DS 或 Zeta 故障**：保留业务定义和实例映射；未确认执行状态时禁止自动重复提交。只有对已验证幂等任务才重试。
- **CDC 错误**：停止新链路并确认远端任务停止；保留源位点、旧游标、PG 数据、Doris 隔离目标和 checkpoint，按已验证的快照/恢复流程回切。应用回滚不能撤销已写入 Doris 的数据。
- **版本不兼容**：冻结失败版本组与日志，旧 qData 参考环境保持可运行；不以静默降级覆盖用户选定的最新 SeaTunnel 或 Doris。

## 11. 资源和许可证边界

本地研究目标是单机 Doris 1 FE + 1 BE、单节点 Zeta、DS standalone（PostgreSQL 持久化）、PostgreSQL 和 Redis。Doris 单容器镜像默认不持久化；需挂载 FE 的 `/opt/apache-doris/fe/doris-meta` 和 BE 的 `/opt/apache-doris/be/storage`，并与 PostgreSQL、DS 和 SeaTunnel 状态一同验证容器重建恢复。Doris 官方开发/测试参考分别列 FE 最低 8 GB、BE 最低 16 GB；这是官方参考而非本机实测下限，还未计其他服务。资源不足时需要限制负载或分机验证，不应承诺全部服务能在任意小机器同时运行。[Doris 环境参考](https://doris.apache.org/docs/4.x/install/preparation/env-checking/) · [单容器持久化](https://doris.apache.org/community/developer-guide/all-in-one-image/)

qData 具有 Apache-2.0 之外的附加条件；迁移时保留其标识、版权、许可证和来源信息，涉及重新包装或分发时核对相应授权。ContiNew Starter 为 LGPL-3.0，保持上游代码及许可证边界。方案未对仓库可公开或可改品牌作出法律结论。

## 12. 尚未决定或验证

- AgentScope 的 Java 版及版本、DolphinScheduler 3.4.3、PostgreSQL 18.7 是建议；用户只明确了产品方向，尚未确认这些版本。
- 用户尚未指定模型提供方、是否外发数据、哪些真实数据源，以及 MongoDB / Neo4j / kkFileView 等的具体升级版本或替代产品；原 qData 的其他消息用途仍需梳理。w-data 现阶段不新增消息队列。
- 已在独立服务器容器中进行有限的 DS / Zeta 合成批任务和故障验证，见[验证记录](2026-12-02-1000-ds-zeta-observability-validation.md)；没有迁移业务数据或验证 Doris、AgentScope、正式 w-data 与完整版本组合。
