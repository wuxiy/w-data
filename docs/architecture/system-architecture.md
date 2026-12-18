# w-data 系统架构设计

> 本文为目标架构设计；当前已实施的范围见[基础管理底座](../design/continew-foundation.md)、[项目管理](../design/project-management.md)和[数据源管理](../design/datasource-management.md)，目标组件尚未完成联调。部分调度、日志和故障行为见 [DS / Zeta 验证](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)。
>
> 范围：以 [qData 固定源码及组件清单](../references/qdata-component-inventory.md)为功能参照，以 w-continew 为基础建设 w-data。本文明确模块、运行契约和数据归属；[目标架构与改造方案](../analysis/2026-12-01-1000-w-data-target-architecture.md)保留版本证据、迁移步骤及具体连接器风险。本文对部署和任务运行的细化优先于旧方案中不一致的表述。

## 1. 定位与设计决定

用户已确定：**w-continew 底座、AgentScope AI、SeaTunnel 数据集成、DolphinScheduler 任务调度、Doris 数据仓库、PostgreSQL 业务数据库；现阶段不新增消息队列**。w-data 面向个人研究，目标是逐步保留 qData 的数据集成、研发、元数据、建模、质量、治理、资产、数据服务及 AI 能力；首条集成链路成功不等于完整替换。

补充要求：前端可按 w-continew 风格重写，但必须以 qData 开源版成熟的数据模型、菜单、表单、字段和 UX 为对照基线；执行器替换带来的不等价项须逐项说明。实施方案及源码清单见 [qData 能力保留需求](../requirements/qdata-capability-preservation.md)。

本次推荐以下系统形态：

1. **一个 ContiNew Admin 应用，加一个按领域组织的 w-data 业务应用**。业务应用依赖与当前 Admin 实际消费版本对齐的 ContiNew Starter，复用 Admin 身份、菜单和基础能力；不会为每个领域拆出独立服务。这遵循 w-continew 控制仓（`external:w-continew/docs/design.md`）的外挂优先与上游补丁纪律。跨应用认证和授权是先决验证项，不假定共享 Redis/JWT 即可安全互通。
2. **DolphinScheduler 统一编排数据任务，SeaTunnel Zeta 执行数据集成，Doris 存放选定的分析数据**。SQL 开发、质量等任务是否能由 DS 对应任务类型承接，按具体语义验证；SeaTunnel 并不自动替代所有 Spark/Flink 计算。
3. **PostgreSQL 保存平台业务事实**，DS 自管调度数据库；业务应用保留定义、授权和运行关联，但不直接写 DS 内部表。外部系统继续作为可配置数据源存在。
4. AI 是 w-data 应用内的 AgentScope 业务模块；模型通过受限工具访问获授权的数据，不能获得调度或数据库管理权限。Java 版是建议，具体模型和部署方式尚未由用户确定。
5. **现阶段不新增 RabbitMQ、Kafka 等消息队列**。任务运行采用 DS / Zeta 查询、Worker 登记及 PostgreSQL 持久关联；日志归档、故障对账和跨尝试单写准入仍是实现及验收条件。[隔离验证与边界](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)

### 1.1 版本和源码边界

| 对象 | 核对基线 | 含义 |
| --- | --- | --- |
| qData | `389fd38ba9356273d38a95f09754611a4df77419`，POM 1.6.11 | 功能参考；固定源码中原有 DataX/Quartz 和 DS/Spark 路径，未证明已有可直接升级的 SeaTunnel 实现。 |
| w-continew | `d4268bc8f97bb90c98198c86f601b744fb70a6e8`；Admin gitlink `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`；Starter gitlink `bb7c4390f62b324556362b6287fead2f23b6c144` | 当前 Admin 工作树含 PostgreSQL 补丁 `70b00a7`，实施时按补丁重放，不将工作树额外提交误写为 gitlink。Admin 实际消费 Starter 3.0.0，跟踪中的 Starter 开发版本不是其实际依赖。 |
| SeaTunnel / Doris | **3.1.0 / 4.1.5** | 截至 2026-12-01 官方下载页分别列为最新发布和 Latest；Doris 另标 4.0.8 为 Stable。遵循用户要求的最新版，兼容性待验证。[SeaTunnel](https://seatunnel.apache.org/download/) · [Doris](https://doris.apache.org/download/) |
| DS / PostgreSQL / AgentScope | 建议 DS `3.4.3`、PostgreSQL `18.7`、AgentScope **Java** `2.0.5` | 用户已选组件，未确定这些具体版本或 AgentScope 语言；这些只是联调候选。实施前重新核对版本并锁定完整制品。 |

## 2. 系统上下文与部署边界

[查看可审核的系统架构图](system-architecture-diagram.md)（含可缩放图片及可编辑源文件）。

```mermaid
flowchart LR
    U["用户 / 数据开发者"] --> UI["React 工作台"]
    UI --> ADMIN["ContiNew Admin\n登录、用户、角色、菜单"]
    UI --> DATA["w-data 业务应用\n项目、研发、治理、运行、AI"]
    DATA -->|"核验身份与系统权限\n方案待实测"| ADMIN
    ADMIN --> PG[("PostgreSQL\n平台数据库")]
    DATA --> PG
    ADMIN --> REDIS[("Redis")]
    DATA --> DS["DolphinScheduler\n工作流、定时、实例"]
    DS --> DSPG[("PostgreSQL\nDS 独立数据库")]
    DS --> WORKER["受信 DS Worker\nSeaTunnel 启动器"]
    WORKER -->|"登记和获取许可"| DATA
    WORKER --> ZETA["SeaTunnel Zeta"]
    SRC[("外部源数据库 / 文件等")] --> ZETA
    ZETA --> DORIS[("Doris FE + BE")]
    DATA -->|"受授权查询与建模"| DORIS
    DATA -->|"AgentScope"| MODEL["模型服务\n本地或外部"]
    ZETA --> STATE[("checkpoint / savepoint\nMapStore / WAL")]
```

图中 PostgreSQL 可先使用同一实例的 `wdata` 与 `wdata_scheduler` 两个独立数据库和账号。Admin 管理自己的表及变更；w-data 管理自己的业务表、Liquibase 变更和授权边界，推荐使用独立 schema，具体 schema 配置需与现有 Admin 验证。应用之间通过受验证的身份/权限接口交互，不跨服务直接修改对方业务表；两库之间没有跨库事务。Redis 用于已确认的底座能力，是否由 w-data 访问取决于选定的认证方案。

**外部业务应用的身份边界**：同域代理仅负责路由，不自动完成鉴权。首选研究使用 Admin 提供或经补丁增加的服务端身份与权限校验能力，由 w-data 对项目及数据权限再次授权；会话失效、权限撤销和租户切换必须立即或按明确失效策略生效。若采用共享会话/令牌方案，也必须验证签名、密钥、过期、注销、缓存和租户隔离，不能以共用 Redis 作为证明。身份接口、动态菜单和权限透传未实测；不能验证时该架构的登录闭环不可验收。确需侵入 Admin 时遵循 w-continew 的可重放补丁原则；已有 Admin/Starter 及其工作树不由本设计修改。

个人研究环境可先用单实例 Admin、w-data、PostgreSQL、Redis、DS、Zeta，以及 Doris 1 FE + 1 BE；这是部署形态建议，不是高可用方案。持久卷、连接器/JDBC 驱动、资源与版本约束详见[目标方案](../analysis/2026-12-01-1000-w-data-target-architecture.md)。若内存不足可分机验证，不能仅凭官方最低资源参考承诺整套环境能同时运行。

## 3. 业务能力地图

下表的“目标模块”是业务边界，并不表示 qData 当前每个菜单均已具备完整实现。迁移时以固定源码的菜单、API、权限和数据逐项建立功能台账。

| 能力 | qData 中已发现的线索 | w-data 目标及归属 |
| --- | --- | --- |
| 平台与项目 | `system`、`att` 用户/项目/目录等 | Admin 管用户、角色、菜单；w-data 管项目、成员关系及数据域，按租户和项目授权。 |
| 数据源与采集 | `da` 数据源/发现，`dpp` ETL | 数据连接模块保存连接和凭据引用；任务设计模块定义源、转换、目标，SeaTunnel 执行集成。 |
| 数据研发 | `dpp` 任务、节点、SQL、日志、调度 | 保存任务版本、SQL 和 DAG；DS 承担可验证的任务编排，运行模块呈现统一状态。 |
| 元数据与血缘 | `mc` 表、列、任务；原 Neo4j 血缘能力 | 发现和版本化技术元数据；维护表、列、任务关系。血缘存储由业务库 PostgreSQL 的 `lineage_edge` 承接（一跳上下游查询接口与供任务域调用的登记契约，见替代原型验证与 `docs/design/asset-management.md`），来源与完整性随任务域接入逐项验证。 |
| 数仓与模型 | `dm` 主题域/分层，`dp` 模型/物化 | 管理主题域、分层、模型、DDL 与物化；Doris 承载已发布的目标表及分析数据。 |
| 标准、质量与治理 | `dg` 标准、分级、脱敏；`dpp` 质量任务 | 管数据标准、质量规则/结果、分级及脱敏策略。质量问题数据由业务库 PostgreSQL 的 `dpp_evaluate_error_data` 承接（JSONB 行数据加按核对记录的索引，见替代原型验证），不引入 MongoDB。 |
| 资产与服务 | `da` 资产、申请，`ds` API 与认证 | 目录、资产、申请审批、共享和数据 API；使用独立授权、审计及调用限制。 |
| AI | `qdata-service-ai`、`qdata-module-ai` | AgentScope 承接问数及已确认的对话/研发辅助能力；每项对照原服务验收。 |

原 qData 的 RabbitMQ、MongoDB、Neo4j、Hadoop、Spark、Flink、kkFileView 等仍列入[组件盘点](../references/qdata-component-inventory.md)。w-data 现阶段不新增消息队列；原 qData 对 RabbitMQ 的其他用途仍须逐项梳理和验收，不以本次 DS / Zeta 测试认定全部用途已替代。其他组件的版本与替代策略尚未逐项确定；过渡期保留原有能力和配置。质量明细与血缘两项已定：MongoDB 的 `quality_error_data` 与 Neo4j 血缘由 PostgreSQL 替代（表形状、访问路径、数据量与耗时的原型证据见 `docs/analysis/2026-12-18-1500-quality-detail-and-lineage-postgres-prototype.md`），其余组件仍按上句处理。

## 4. 模块、接口和数据依赖

这里的**模块（Module）**是对外提供一组内聚能力的边界，不等同于 Maven 模块或独立进程；**接口（Interface）**同时包括操作、授权、顺序、错误和不变量。初始所有 w-data 领域模块可在一个业务应用中运行，表中能力可以随实现合并，避免为 CRUD 建大量浅层模块。

| 模块 | 对外接口与调用者应知道的规则 | 模块内部承担的复杂度 |
| --- | --- | --- |
| 项目与访问 | 创建/查询项目、成员及授权；每次资源操作携带可信租户、项目和主体 | 系统身份与项目权限的映射、权限撤销、审计；默认拒绝无法核验的权限。 |
| 数据连接与发现 | 注册/测试数据源、发现对象、按权限读取元数据；返回资源 ID 而非密码 | 驱动、方言、连接池、凭据引用、网络错误、表/列与真实物理资源映射。连接测试成功不代表具备 CDC 权限。 |
| 任务设计与发布 | 编辑集成、SQL、工作流和规则，校验并发布不可变版本；发布不等于运行 | 配置校验、敏感配置分离、DS 定义与版本发布；将受支持的集成定义编译为固定版本 SeaTunnel 配置。 |
| 任务运行 | 按 §6 启动、查询、停止、恢复；调用者可见受理、未知和终态 | 幂等、调度关联、目标准入、状态收集、停止与恢复，对外不暴露底层调用次序。 |
| 数仓与模型 | 创建/审查模型，生成或执行受控 Doris DDL，查询已授权模型 | Doris 方言、主键/分桶/副本、物化、数据类型与时区；变更有版本和审计，不能默认影响已有表。 |
| 元数据、标准与质量 | 发现对象、版本化模式、维护分类/标准、执行规则、读取质量结果和血缘 | 元数据与已发布模型的关系、采集差异、血缘来源及规则结果；未知血缘要明确标记。 |
| 资产与数据服务 | 发布/检索资产、申请与授权、管理可调用 API | 资源目录、访问审批、数据 API 的授权、配额和审计；资产发布不自动授予数据访问权。 |
| 智能分析 | 创建会话、提问、获取过程与结果；不能授权时拒绝执行 | AgentScope、模型接口、身份上下文、元数据检索、安全 SQL 执行和会话归属。 |

依赖方向：页面 → 应用接口 → 领域模块；项目权限是各模块共同的授权前置条件；任务设计可调用数据连接/模型，任务运行引用已发布定义；智能分析调用受约束的数据查询能力。模块内部共享明确的领域标识，不相互直接修改私有表或把 DS/SeaTunnel API 的细节传到页面。

### 4.1 接缝及适配器

- **进程内依赖**：任务定义校验、状态归并和 ID 转换等纯逻辑直接组合，通过模块接口测试，不预先建立每层接口。
- **本地可替代依赖**：PostgreSQL 尽量以真实 PostgreSQL 测试容器覆盖事务、唯一约束和 SQL；必要时使用替身测试纯编排，不能以替身证明 PG 事务语义。不存在为每张表创建一套 Repository 接口的要求。
- **外部依赖**：DS 和 Zeta 为第三方远程系统；任务运行模块内部各有窄接缝（Seam），实际协议 Adapter 与可控失败测试 Adapter 两种实现分别服务真实运行和故障测试。DS Worker 上受限启动器是可信内部调用的 Adapter，不对页面暴露。Doris 必须有真实实例契约测试，模拟器不能证明数据可见性和权限。
- **自有跨进程依赖**：Admin 与 w-data 之间的身份/权限边界需要明确服务端契约及真实传输 Adapter，测试时可使用受控替身。接缝只放在真实边界，不提前建设多引擎插件注册、动态策略 DSL 或通用微服务平台。

**删除测试**：若删除“任务运行”模块，幂等、目标占用、停止和对账会散落到页面、定时回调和各任务实现，因而该模块有深度；若某个内部 Adapter 删除后复杂性没有扩散，且没有真实替身需要，就删除该抽象。

## 5. 领域对象与事实源

| 领域对象 | 关键身份和约束 | 事实源 |
| --- | --- | --- |
| 项目 / 授权主体 | 租户、项目、成员或受控服务主体；定时任务不能依赖用户在线会话 | Admin 负责系统身份；w-data PG 负责项目关系和任务授权。 |
| 数据源 / 物理目标 | 数据源配置是逻辑引用；目标冲突键需要映射到已核验的集群、库、schema、表 | w-data PG 保存配置与映射；真实表结构和权限以源/目标系统为准。相同物理表的多个别名必须归一；无法确定时不声称隔离成立。 |
| 任务与版本 | 任务可编辑，发布后版本不可变；手动/定时运行必须引用明确版本和授权 | w-data PG 是业务定义事实源；DS 是已部署工作流/计划的事实源，双方保留发布映射及差异。 |
| 工作流运行 `workflowRun` | 一次手动或定时触发，可含多个节点；记录触发身份、版本、幂等键和 DS workflow instance ID | w-data PG 保存业务意图及映射；DS 保存工作流调度事实。 |
| 节点运行 `nodeRun` / 尝试 | 工作流中的一次节点执行及重试；记录 DS task instance ID、实际引擎 job ID、目标集和状态证据 | DS 是节点调度事实源；SeaTunnel 是其作业执行事实源；各节点单独准入，不能将 workflow ID 与 task ID 混为一谈。 |
| 保存状态 | checkpoint、savepoint、复制槽及目标事务各自独立 | SeaTunnel / PostgreSQL 源库 / Doris 各自维护；平台保存关联、校验结果和恢复资格，不伪造恢复点。 |
| 数仓数据与模型 | 发布的模型定义和目标数据分开管理 | 模型定义为 w-data PG 事实；分析数据及加载事务为 Doris 事实。 |
| AI 会话 | 用户、租户、项目、会话、消息及权限范围 | Agent 会话状态可存平台 PG；每次读取及工具调用重新核权，模型输出不是事实源。 |

运行页是**带最后确认时间的聚合视图**，显示业务状态、DS 状态、引擎状态、停止意图及阻塞原因；记录已确认的终态，远端历史过期不应抹去它。聚合不等于实时，远端不可查询时不可编造最终结果。

## 6. 核心设计：统一任务运行模块

### 6.1 三种接口比较

以下是对同一运行模块的三种设计比较，不是三套同时实施的服务：

| 方案 | 调用示意 | 深度、局部性和接缝 |
| --- | --- | --- |
| 极简入口 | `start(intent)` / `control(runId, action)` / `get(selector)`；定时激活也编码成 intent | 入口少，状态机集中；但调用方需要识别 intent 类型、action 组合及授权规则，通用参数容易成为隐性协议。 |
| 灵活扩展 | 稳定运行契约 + 调度/执行器内部 Adapter 和能力声明 | 更利于未来接入有相同语义的其他执行器；当前只有一个选定引擎，预先引入策略 DSL、插件注册或大量可选能力会增加接口和验证成本。 |
| 常用调用者优先 | `start(taskVersion, requestKey)` / `get(runId)` / `stop(runId)` / `resume(oldRunId, requestKey)`；定时 Worker 有独立可信激活入口 | 具名操作稍多，但人工调用不接触引擎、动作组合或远程协议；恢复前置条件与 UNKNOWN 必须公开。内部使用真实与测试 Adapter，暂不做通用引擎框架。 |

**推荐第三种，并借鉴第二种的窄内部接缝。** 操作命名是概念契约，非现成 API；实现前再匹配 ContiNew 标识及接口规范。其深度来自把授权、幂等、准入和对账藏在 Implementation 内，而不是减少方法数量。Worker 激活接口属于受信内部边界，不能由 UI 冒用。

### 6.2 面向调用者的契约

| 操作 | 输入和可观察结果 | 不变量 / 失败语义 |
| --- | --- | --- |
| 启动 | 已发布任务版本、项目、客户端持久化的随机 `requestKey`；返回稳定 `workflowRunId` 与“已受理” | 同主体、项目和 key 的同内容请求返回同一运行，不同内容冲突；超时重查或使用同一 key 重试。受理不等于 DS 已启动或数据成功。 |
| 查询 | `runId`；历史列表可另有只读分页 | 返回聚合状态、最后确认时间、阻塞原因、停止意图和可用操作；关联的引擎 ID 按权限呈现。ID 不是授权凭证。 |
| 停止 | 目标运行 ID；重复请求幂等 | 先保存停止意图，阻止新节点获得许可；返回“已受理/停止待确认”。已写入数据不自动回滚，工作流停止需对所有活跃节点分别对账。 |
| 恢复 | 来源运行、已验证恢复点与新 `requestKey` | 创建新运行并关联来源；只在旧写入已安全终止、恢复点和源位点有效、目标一致性方案可用时开放，否则拒绝并显示原因。 |

业务状态建议为 `ACCEPTED`、`BLOCKED`、`RUNNING`、`STOPPING`、`SUCCEEDED`、`FAILED`、`CANCELLED` 和 `UNKNOWN`。`UNKNOWN` 表示无法证明远端结果，可保留最后确认状态和停止意图；它既不是失败也不是可安全重试。批处理节点需 SeaTunnel 真实终态与**该次运行**目标可见性证据；包装脚本先验证后向 DS 返回成功，再由平台结合 DS 终态更新工作流，避免循环等待。目标已有任意数据或 CLI 返回码不能单独证明本次成功。CDC 的 `RUNNING` 代表持续运行，不代表同步完成，也不作为等待正常结束的批量 DAG 前置节点。

状态转换遵循以下约束；工作流聚合状态与节点状态分别记录：

| 转换 | 触发与边界 |
| --- | --- |
| `ACCEPTED → BLOCKED / RUNNING` | 目标冲突时进入 `BLOCKED`；确认引擎或其他任务执行开始后进入 `RUNNING`。短任务也可能在下次观察时已结束。 |
| `ACCEPTED / BLOCKED / RUNNING → STOPPING` | 持久化停止意图并停止发放新许可；不能以接收停止请求直接推断远端已结束。 |
| 非终态 → `UNKNOWN` | DS 启动、许可、引擎提交或终态证据不确定；保留最后确认状态与停止意图，经证据核实后才转换为对应状态。 |
| 非终态 → `SUCCEEDED / FAILED / CANCELLED` | 分别由工作流、节点及目标的充分证据共同确认；调度失败但引擎已写入时同时呈现数据事实，不能暗示回滚。已确认终态不会因远端历史过期而撤销。 |

### 6.3 手动、定时及节点执行

```mermaid
sequenceDiagram
    participant U as 页面/调用者
    participant W as w-data 运行模块
    participant P as PostgreSQL
    participant D as DolphinScheduler
    participant S as 受信 Worker 启动器
    participant Z as SeaTunnel Zeta
    participant T as Doris
    U->>W: 启动已发布版本 + requestKey
    W->>P: 保存运行意图与幂等键
    W-->>U: 已受理 + workflowRunId
    W->>D: 发起工作流（携带关联键）
    Note over W,D: 超时即待核实；不得盲目重发
    D->>S: 调度 Shell 节点
    S->>W: 受认证激活 + DS 实例信息
    W->>P: 校验授权；登记节点、原子获取目标准入并发放许可
    W-->>S: 单次提交许可 / 拒绝
    S->>Z: 最多尝试一次提交 SeaTunnel 作业
    Z->>T: 写入已授权的目标表
    S->>Z: 等待并核实作业终态
    S->>T: 核实该次写入可见性
    S-->>D: 经验证的节点结果
    W->>D: 对账调度状态
    W->>Z: 对账执行状态
    W->>P: 保存关联、证据与已确认终态
```

1. 手动触发先落库，再请求 DS；定时触发由 DS 依据已发布计划发起，不依赖在线用户。Worker 登记时根据受验证的发布映射创建或关联业务运行，并以项目内受控服务主体复核授权。以 DS 集群与 workflow instance ID 的组合作为唯一关联，防止同一 DAG 多节点各自创建一个父运行；节点及其尝试另行记录。对已由 DS 生成但启动器未执行的实例，平台需通过可验证的 DS 查询补录或标记异常，不能只等回调。
2. DS `startParams` 可作为关联信息，但尚未证明能按关联键可靠反查已接收实例，也不等于远程幂等；DS 响应丢失时必须对账，无法确认就保持 `UNKNOWN`，不自动再启动。[DS 启动接口源码](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/controller/ExecutorController.java)
3. Worker 使用受限机器身份；服务端核对 DS 项目、工作流版本、实例、任务及计划，租户、项目和授权主体从平台的发布映射推导。实例 ID 是关联信息而非认证凭据。DS 管理员、工作流编辑者和 Worker 属于明确的信任边界；若不可信人员可在同一 Worker 编辑任意 Shell、读取机器凭据，须隔离 Worker 或先验证实例级凭据，否则不能提供该安全保证。
4. DS 内置实例变量**可能被更高优先级参数覆盖**。禁止用户/上游参数占用 `system.*` 等保留名，并与可信 DS 接口核对；参数传播、校验与重放均为联调门槛。[内置参数](https://github.com/apache/dolphinscheduler/blob/3.4.3/docs/docs/en/guide/parameter/built-in.md) · [参数优先级](https://github.com/apache/dolphinscheduler/blob/3.4.3/docs/docs/en/guide/parameter/priority.md)
5. 首期针对单 DS + 专用 Zeta，候选使用 `8000000000000000000 + taskInstanceId` 生成 SeaTunnel job ID，并持久化双向映射；合法范围、冲突与恢复均须实测。默认关闭 DS 自动重试与绕过平台的重跑；若重试复用 task instance ID，该映射不能为新尝试产生新 job ID，须先验证 DS 的实际行为并重新设计映射，不能盲目开放。此值超过 JavaScript 安全整数，前端和内部 JSON 用十进制字符串，后端校验 `long` 并按对应 SeaTunnel API 契约发送。多 DS、多 Zeta 和非受控作业不在此映射保证范围。

**隔离 PoC 发现**：DS standalone 运行中重启后，同一工作流自动产生新 task instance，即使配置 `failRetryTimes=0`。实验登记器仅按 task ID 去重时对前后两次均发放许可；未观察到双写。正式实现必须跟踪同一节点各次尝试，并在旧尝试结果及迟到提交风险未消除前保持目标单写准入；具体见[验证记录](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md#ds-运行中重启与重复许可)。

### 6.4 单写准入、取消和不确定性

- 对目标真实资源建立持久单写准入，冲突域跨任务、项目及别名；多目标按确定顺序原子申请，任一冲突则整体拒绝，动态目标无法提前确定时不提供该保证。登记节点、核验停止意图、建立唯一映射和发放一次许可在 PG 事务内完成；远程调用始终在事务之外。
- 此准入只约束经过该模块的执行者。迁移时必须通过 DS 权限、Worker 访问控制、Doris 写入账号和旧链路隔离覆盖全部实际写入方；直接提交 SeaTunnel、DS 原生 SQL 写任务或外部工具写表均可能绕过。允许写入的 SQL/质量等任务也必须经过同一准入并验证其提交与停止语义，无法做到时只开放只读或明确不提供该表的单写保证。权限和实际物理资源身份无法验证时，不得声称全局单写。
- 一次许可仅表示平台未重复发放，**不证明网络只投递一次，也不自动实现端到端 exactly-once**。启动器不得透明重试；需验证同一 job ID 冲突行为。许可发出后查不到 job、Worker 失联或超时，都不能证明任务不会迟到提交。
- 停止先于许可时禁止发许可；许可已发出后，持续记录停止意图并对账。只有能证明旧 Worker 已隔离、在途提交不可能再生效、引擎作业与目标事务已终止，或具备经验证的执行/写入 fencing，才释放目标占用。否则保持 `UNKNOWN`/`STOPPING` 和占用，不按 TTL 解锁；这会牺牲可用性，可能需要人工排查。若已提交则呈现实际结果，取消不代表数据回滚。
- 对账只修复事实映射和状态，不自行另建调度入口。确认引擎终态应及时落库；SeaTunnel 查询不到信息时可能只返回 job ID，不能将其解释为未提交。[SeaTunnel REST API](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/rest-api-v2/)
- 隔离 PoC 中，Zeta 默认配置下完成任务的状态在实例重启后变为未知；启用持久 MapStore 后，新任务的终态可在受控重启后查询。Zeta 默认混合日志时按 job ID 查询可为空，须明确独立日志配置及 DS/Zeta 的日志采集和保留；DS Worker 日志文件缺失时日志接口返回错误。不能依靠 API 可用性推断日志完整。[验证记录](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)

### 6.5 CDC、状态和恢复

PostgreSQL CDC 的复制用户、publication、slot、WAL 和表的更新/删除语义需要按连接器验证；Doris 唯一键、删除、2PC、label、时区及目标可见性需要显式配置。单节点 Doris 的 `replication_num=1` 无副本冗余。分别持久化 Zeta checkpoint/savepoint 与 Hazelcast MapStore/WAL；源复制槽失效后不得从旧 checkpoint 盲目续跑，应隔离目标、重建状态和全量快照并对账。

CDC 停止的候选顺序是：落停止意图 → 在引擎侧完成保存/停止 → 确认终态 → 再结束 DS Shell，以减少 CLI 退出钩子与保存动作竞争。**savepoint 保存成功不证明 checkpoint 恢复链可用。** SeaTunnel 3.1.0 的 `--restore` 路径会沿用旧 job ID；`--restore-with-checkpoint` 与新 ID 组合仍需实测，停止后 checkpoint 保留、复制槽及目标事务也须验证。未通过前恢复入口保持不可用，不悄然重新建全量任务。[状态与恢复](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/state-storage-and-recovery/) · [恢复分支源码](https://github.com/apache/seatunnel/blob/3.1.0/seatunnel-core/seatunnel-starter/src/main/java/org/apache/seatunnel/core/starter/seatunnel/command/ClientExecuteCommand.java)

## 7. 智能分析与安全边界

```text
用户提问 → 身份/项目授权 → 读取获授权的元数据 → AgentScope 生成 SQL
        → SQL 解析与对象/行列权限校验 → Doris 受限只读查询 → 结果和审计
```

- 请求入口捕获可信的用户、租户、项目并显式传递到异步上下文，工具执行时及历史会话读取时重新鉴权；不能假定 ThreadLocal 自动跨 Reactor 线程传播。
- 数据库侧使用与主体相匹配的受限身份和行列策略，或经验证隔离的租户视图；共享只读账号、表白名单或提示词本身不能隔离同表租户数据。共享连接池必须验证身份切换与复位。[Doris 数据授权](https://doris.apache.org/docs/4.x/admin-manual/auth/authorization/data/)
- 查询工具限制可用表/视图、单条只读 SQL、行数和耗时。对嵌套 SQL、CTE、跨库、UDF 等无法安全验证的情况拒绝，明确拒绝 `SELECT INTO OUTFILE` 等带副作用语法；模型无权执行任意 DDL、申请调度许可或读取密码。[Doris SELECT](https://doris.apache.org/docs/4.x/sql-manual/sql-statements/data-query/SELECT/)
- 模型、元数据及工具返回均视为不可信内容，不以模型指令改变授权。外部模型的数据发送范围、模型提供方和凭据管理待用户选择；未配置模型时显示不可用，其他能力继续工作。日志保留请求、授权、SQL 摘要及失败原因，不记录凭据与完整敏感数据。

## 8. 迁移、验收与回滚门槛

所有阶段都是待做的设计，验收必须使用固定版本、可复现测试数据和实际组件；假模型与测试替身的结果不代表真实模型或引擎能力。

| 阶段 | 可交付能力 | 通过门槛 / 未通过处理 |
| --- | --- | --- |
| 0. 基线与权限 PoC | 干净环境重放 w-continew 版本和补丁，验证 Admin 与外挂应用登录、菜单、租户与权限 | 同一用户会话、项目隔离、权限撤销及退出生效；Starter/BOM 和 Java/Boot 兼容。失败则暂不迁移业务，不将不可信身份头当作认证。 |
| 1. 项目与数据源 | 项目、成员、数据源、凭据引用及元数据发现 | PG 方言和迁移、隔离、驱动测试通过；不触碰原 qData 数据。 |
| 2. 手动批集成 | DS → Worker → SeaTunnel → Doris 演示链路 | 同一幂等键、响应丢失、重复派发、目标占用、按本次运行证明 Doris 可见；失败保持旧链路。 |
| 3. 定时与停止 | 周期计划、DAG 节点、停止、日志和对账 | 受信计划/服务主体核验，DS 变量覆盖防护，延迟 Worker 和未确认状态安全；失败不得盲目重试或解锁。 |
| 4. CDC 恢复 | PG 增删改同步、故障重启与恢复 | checkpoint/slot/2PC、savepoint 与恢复身份约束、丢槽处理和 Doris 对账全部通过；失败保持隔离目标和旧链路。 |
| 5. AI 与数仓 | 模型管理、授权问数与会话 | AgentScope Java、当前 Boot 与模型兼容；跨租户、越权 SQL、异步上下文和模型不可用测试通过。 |
| 6. 功能逐域迁移 | 研发、元数据、治理、质量、资产、服务等 | qData 菜单、API、权限、任务、数据和历史逐项对照；暂不能替换的组件及原因保留在台账。 |

数据切换先备份并保留源库、目标隔离表、旧任务配置及映射；验证前旧环境独立运行，新旧链路切换时禁止同目标双写。应用回滚并不撤销已写入 Doris 的数据；恢复或回切前先确认远端作业及写入者安全终止。qData DataX 游标不等于 SeaTunnel checkpoint，不能把旧断点直接当新状态。

## 9. 验证与消融设计

| 验证 | 设计方法与预期证据 |
| --- | --- |
| 模块黑盒 | 通过启动/查询/停止/恢复接口测试幂等、跨权限查询、版本快照、聚合状态、失败与未知；测试应能在内部重构后继续成立。 |
| 并发与故障注入 | 同物理目标不同任务/别名并发；DS 接收后响应丢失；Worker 获许可后延迟、重复或重启；提交与停止交叉；历史过期；跨节点停止。检查是否错误双写、误报成功或释放占用。 |
| 真实契约 | 使用实际 DS、Zeta、Doris 和 PG 验证内置参数传播/覆盖、实例关联、单次提交、job ID、按本次运行的 Doris 可见性、停止与恢复；受控替身只用于产生边界时序。 |
| CDC 对账 | 执行插入、更新、删除，比较源与目标主键、数值、时间和记录；注入连接中断、进程重启、slot 失效、目标事务未决，并检查恢复点和重放。2PC 配置本身不是一致性证明。 |
| 安全 | 租户 A/B 同表数据、权限撤销、伪造 DS 参数、受信 Worker 边界、SQL 嵌套/CTE/导出与异步上下文；检查访问被拒绝、数据不泄露。 |
| 机制消融 | 在隔离环境分别关闭目标准入、持久运行关联、对账或授权校验；用相同故障/越权场景观察可见差异，证明机制必要性。不可在真实数据环境关闭安全控制。 |
| 规模与资源 | 对相同批量分别测试 N 和 10N，记录吞吐、延迟、冲突率、CPU/内存、WAL 和恢复时间；N、SLO 与可用硬件由实施时确定，不预先承诺数值。 |

本系统尚未进行正式实现、完整组件集成、负载、安全或消融测试。隔离 PoC 已覆盖部分 DS / Zeta 批任务、状态、日志和故障，覆盖范围与失败项见[验证记录](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)；性能和其他能力仍以未来实测为准。

## 10. 尚需确定的问题

1. AgentScope Java 还是其他语言、模型提供方及是否允许向外部模型发送数据。
2. DolphinScheduler、PostgreSQL、AgentScope 的最终版本和实际硬件预算；用户要求最新的 SeaTunnel/Doris 在实施前再次核对。
3. 跨应用身份/菜单/权限的可行方案，DS 工作流和 Worker 的隔离程度；该项是实施门槛，不在本文中假定已通过。
4. 要接入的源数据库、批/CDC 表、敏感数据范围，及任务目标表之间实际物理身份与可见性证明方式。
5. 原 qData 的消息用途及 Hadoop、Spark、Flink、kkFileView 等能力的迁移方案与优先级（MongoDB 与 Neo4j 已由 PostgreSQL 替代，见 §3）；w-data 现阶段不新增消息队列，过渡期保持原功能可回退。
6. qData 和 ContiNew 的许可证及保留声明要求按实际使用和分发方式核对；个人研究用途不自动消除许可义务。
