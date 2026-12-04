# w-data 改造研究与实施方案

> **历史方案**：用户后续确定了 AgentScope、DolphinScheduler、Doris 和 PostgreSQL 等目标；请以 [w-data 目标架构与改造方案](2026-12-01-1000-w-data-target-architecture.md) 为准。本文保留供追溯。

> 调研日期：2026-12-01；状态：方案，尚未实施或验收。用途：个人研究探索，不以商业交付为目标。

## 1. 结论与范围

建议以 **w-continew 当前锚定的 ContiNew Admin 为新底座，逐域迁移 qData；以 SeaTunnel 3.1.0 Zeta 新增数据同步执行路径**。旧版 qData 作为独立的功能对照和过渡环境保留，直至相应功能、数据和权限完成迁移验证。

这里有一个会改变工作量判断的事实：qData README 提到 SeaTunnel，但在本次固定快照中，完整文件树 4,140 个路径没有 SeaTunnel 相关文件名，GitHub 代码索引搜索只命中三份 README；已核实的数据集成实现是 Quartz/DataX 及 DolphinScheduler/Spark。**当前没有足够证据证明存在可直接升级的 SeaTunnel 组件**。索引检索不等于所有文件内容的完整扫描，若将来取得厂商部署包或发现其他分支中的实现，应先重新确定现状。

验收目标分两层：

1. 首个可用版本：新底座可登录，能管理数据源、创建并执行 MySQL → PostgreSQL 批量任务，查看状态与日志，并通过故障与对账测试。
2. 完整改造：按功能域迁移 qData 的研发、建模、治理、资产、服务和智能分析；每个域通过权限、数据、页面和任务对照后，才视为完成替换。首个可用版本不等于全平台迁移完成。

当前假设没有需要保留的真实 qData 生产数据；如果后续出现历史数据或长期运行任务，先按第 4、6 节单独迁移，不能直接套用新环境初始化流程。

## 2. 已核实的基线

| 对象 | 实际基线 | 对方案的影响 |
| --- | --- | --- |
| w-data | 现有 Git 仓库 `main`，提交 `f51bc928e1218fe75cf994946ac2a80e7846e234`，已有 `origin` 和 Apache-2.0 LICENSE；调研前无应用代码 | 不能直接在仓库根目录执行 `git clone ... .` 或覆盖现有历史。 |
| qData | [develop 固定快照](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)，提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`；根 POM 为 1.6.9、Java 8、Spring Boot 2.5.15；前端 Vue 3 / Element Plus | 不只是更换 Maven parent：认证、Servlet/Validation 等 Jakarta API、配置、SQL 方言、页面和接口都要适配。并非所有 `javax.*` 都应机械替换。 |
| w-continew | 控制仓提交 `d4268bc8f97bb90c98198c86f601b744fb70a6e8`；Admin gitlink `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`；Starter gitlink `bb7c4390f62b324556362b6287fead2f23b6c144` | w-continew 是版本和补丁控制仓，不是可直接引入的业务 JAR；应消费其锚定的 Admin 源码及 Admin 实际声明的 Starter 构件。 |
| Admin 实际消费链 | Admin 为 `5.0.0-SNAPSHOT`，parent 为 `top.continew.starter:continew-starter:3.0.0`；本机对应构件 POM 为 Spring Boot 4.1.1、Java 17 字节码。前端是 React 19 | 以 Admin POM 和锁定版本构建；新业务页使用现有 React 前端，旧 Vue 页在过渡期独立运行。 |
| Starter 跟踪工作树 | 被跟踪的 Starter 开发线为 `3.1.0-SNAPSHOT`、Spring Boot 4.1.2、Java 21 字节码，超前于 Admin 所消费的 3.0.0；这是上游跟踪状态，不是 Admin 的实际依赖 | 不把跟踪工作树版本当作构建依赖，也不直接复制仍指向 2.17.0 的 `custom/services/_template`。 |
| 本地 Admin 补丁 | 当前子模块工作树比 gitlink 多一个本地提交 `70b00a7`，对应仓库已登记的 PostgreSQL 驱动补丁；`bootstrap.sh` 不自动重放补丁 | 保留现有工作树；新环境先识别补丁是否已应用，再在隔离副本受控重放，不能把 gitlink 与已补丁工作树混为一谈。 |
| SeaTunnel | Apache 官网列出 [3.1.0](https://seatunnel.apache.org/download/) 为 2026-11-17 正式发布；2.3.13 为 2.3 线版本 | 先验证 3.1.0；若指定连接器或调度链失败，再用 2.3.13 做对照。两者目前均未与本项目完成联调。 |

qData 的数据集成页面当前列出 `SPARK`、`FLINK`、`DATAX`；新增页默认 Quartz/DataX 且 Flink 选项被禁用。[节点定义](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/views/dpp/task/integratioTask/data.js) · [新增页](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/views/dpp/task/integratioTask/add/add.vue)。[DataX 执行器](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/service/etl/task/DppEtlTaskDataIntegrationRunner.java)生成配置、运行进程，并在成功后处理 Redis 中的 ID/时间增量游标。[MySQL Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-mysql.yml)注明轻量模式不含 DolphinScheduler 和 Spark；这与 README 对默认组件的描述存在差异。

调研期间 w-continew 控制仓从 `d12795a` 更新到 `d4268bc`；本方案以上表的最终版本为基线。已重新读取新 Admin gitlink 的 POM 并执行版本集状态检查，结果为 0 个警告。

## 3. 目标架构

```text
新 React 页面 → ContiNew Admin + w-data 业务模块 → SeaTunnel Zeta REST → 数据源/目标库
                    │           │                        │
                    │           └→ w-data 业务表          └→ 独立状态/检查点
                    └→ 用户、角色、权限、菜单、审计

旧 Vue 页面 → 原 qData 服务 → Quartz → DataX ───────────→ 旧任务目标
                           └→ DolphinScheduler → Spark → 旧任务目标
```

新旧系统在过渡期各自登录、各自保存业务配置；不共享 token、不伪造身份 Header、不双写同一业务表或任务目标。每迁移一个功能域，都明确旧域何时停止写入、新域何时开始写入，以及回滚时由谁写入。最终各域迁完后移除旧运行链路；在此之前，两个独立入口是过渡形态，不宣称已经统一身份。

### 3.1 底座接入

- `w-data` 保留自己的 Git 历史；实施时将 qData 和 w-continew 分别放入 `upstreams/qdata`、`upstreams/w-continew` 子模块，以 gitlink 固定可复现提交。qData 作为对照源码；业务迁移代码归 w-data 管理，保留来源和许可证声明。
- 在隔离的 w-continew 副本中递归初始化其子模块，按现有补丁文件重放 PostgreSQL 驱动补丁。先校验补丁是否已经应用，失败则停止，不自动覆盖本机工作树。
- 新增 `modules/data-integration` Maven 模块，采用 Admin 实际消费的 Starter 3.0.0 及其依赖版本，代码放入 `top.continew.admin.wdata` 包空间，以纳入现有组件扫描；检查 Mapper 扫描和权限注解实际生效。业务模块可依赖 Admin 的系统/公共模块，但不依赖 `continew-server`，避免循环依赖。
- 保持 w-continew 上游代码为基线；在 w-data 保存一份可重放补丁，仅为隔离副本的 `continew-server/pom.xml` 增加业务模块依赖。构建顺序为 Admin 系统/公共模块、w-data 业务模块、Admin 服务；补丁、依赖解析、构建顺序及版本集都要在新机器验证。项目变动涉及超过 8 个文件，以及一个独立 SeaTunnel 引擎进程。
- 使用 ContiNew 的 Sa-Token、用户/角色、菜单、权限、Liquibase 和审计。将 qData 的 Spring Security `@PreAuthorize`、Redis 会话、项目成员权限和数据范围逐项映射，禁止仅凭共同的 `Authorization` 请求头认定会话互通。
- 新平台元数据默认使用 PostgreSQL，与 w-continew 的现有部署方向一致；旧 qData 继续使用其支持的 MySQL。新业务表与 ContiNew 表通过 Liquibase 管理：在 `deploy/` 保存组合清单，包含 w-continew 现有 PostgreSQL changelog 和业务模块自己的 changelog，启动时显式指定该清单。先针对实际 SQL 完成方言适配和回归，不把 qData 源库整体切换到 PostgreSQL。当实际部署目标不同，重新校验数据库选择。
- 在 `apps/w-data-ui` 保留固定版本的 ContiNew React UI 源码副本与锁文件，在此逐页承接新功能；升级上游时根据上次引用的 Admin 提交做三方比对，不覆盖本地页面。复杂的 qData Vue 页面在对应新页面验收前保留原入口。登录状态、菜单权限、错误提示、分页和表单校验需分别验证；不先做全站 UI 重写。

### 3.2 SeaTunnel 接入

- 独立部署 **SeaTunnel 3.1.0 Zeta + Java 17**；w-continew 与引擎各自使用适合的运行环境。[官方部署文档](https://seatunnel.apache.org/docs/3.1.0/getting-started/locally/deployment/)要求 Java 11 或 17，发行包需单独安装所需连接器和数据库驱动。固定镜像/发行包、连接器和驱动版本及校验值，不使用 `latest`。
- 首期只提供手动执行的 MySQL → PostgreSQL 批任务；使用 Java 业务模块内的一个 Zeta 客户端调用 [REST API](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/rest-api-v2/)：`POST /submit-job`、`GET /job-info/:jobId`、`POST /stop-job`。该 API 只管理 Zeta 任务，不管理原生 Spark/Flink 任务。
- 保存任务定义版本、源/目标、配置摘要、运行实例和 SeaTunnel jobId；不把明文密码写入版本库或普通日志。启动前验证连接器可用与配置合法，失败返回可读错误。
- 对一次运行生成并持久化稳定的运行标识和拟提交 jobId；重复点击先按该运行标识查询，不重复提交。请求超时而结果不明时先按 jobId 查询，仍无法确定则标记“待核实”，禁止自动重投，避免同一目标被重复写入。需用真实引擎验证指定 jobId 和查询行为。
- 首期不引入新调度服务。保留旧 Quartz/DataX 与 DolphinScheduler/Spark；新链路的周期/DAG 调度在后续接入现有 DolphinScheduler，使用官方的 worker 本地执行 SeaTunnel 客户端模式，并确认其与实际 DS 版本兼容。worker 需要可访问的 `SEATUNNEL_HOME`、配置、插件、驱动、JDK 和网络；它不等同于直接调用 Zeta REST。[官方集成说明](https://seatunnel.apache.org/docs/3.1.0/tools/dolphinscheduler-integration/)。
- 新增 CDC 时使用有主键的 MySQL 表作为输入，先测全量快照、持续增删改、重启恢复和 PostgreSQL 主键 upsert；对不支持的转换和目标明确拒绝，不静默降级。

## 4. 任务和数据迁移原则

旧任务只读导出，保留节点、字段映射、过滤条件、执行器、调度、增量模式和目标表信息。SeaTunnel 作业是新定义，不直接把 DataX JSON 当作原生配置。

Apache [x2seatunnel](https://seatunnel.apache.org/docs/3.1.0/tools/x2seatunnel/) 可辅助将 DataX JSON 转成 HOCON；它只转换配置，不证明字段、默认值、转换节点或运行语义等价。转换报告可能含连接凭据，只允许脱敏结果入库。对不支持的节点标记为“保留旧任务”，禁止强行转换。

增量任务不得把 qData Redis 游标当成 SeaTunnel checkpoint：先记录旧任务最后成功的 ID 或时间窗口、源端位点与目标快照；暂停旧任务并确认没有运行实例；新任务写入隔离目标完成记录数、主键、内容、边界窗口和增删改对账。达到一致后，再由人工选择切换时点并保证只有一个写入方。发生问题时停止新任务，按快照、旧游标和已确认的目标状态恢复旧任务；不假定可逆向读取 SeaTunnel 的内部状态。

SeaTunnel checkpoint/savepoint 和引擎运行状态需要独立持久化和恢复验证；不能只回滚镜像。数据端的一致性按实际连接器和故障场景验证，**不默认承诺端到端 exactly-once**。例如官方 MySQL sink 的 exactly-once 默认关闭，启用还依赖 XA 等条件。[官方说明](https://seatunnel.apache.org/docs/3.1.0/connectors/sink/Mysql/)

## 5. 分阶段实施与验收

每个阶段交付后均保留前一阶段可运行路径；未达到对应验收条件，不将其标为完成。

| 阶段 | 具体交付 | 必须通过的验收 |
| --- | --- | --- |
| 1. 固定并复现基线 | 两个上游子模块、版本记录、受控补丁重放；隔离启动原 qData 与 ContiNew；采集实际依赖及样例任务 | 干净目录可复现版本；登录和主要页面可打开；确认补丁未重复应用；记录启动日志与未取得的组件。 |
| 2. 新底座 | 建立 `modules/data-integration`，接入 Admin、PostgreSQL、菜单、数据源管理与 React 最小页面 | 重新构建可启动；登录、菜单授权、无权限拒绝、数据源增删改查和连接失败均符合预期；旧系统仍可独立使用。 |
| 3. SeaTunnel 批量闭环 | 3.1.0 Zeta、指定版本 JDBC 驱动；创建、提交、查询、停止、日志；MySQL → PostgreSQL 样例 | 样本包含空值、中文、大整数、decimal、时间与时区；对账主键、行数与字段值；引擎不可达、错误配置、提交超时、重复点击均有明确结果且不重复写。 |
| 4. CDC 和调度 | MySQL CDC → PostgreSQL；持久化状态；在实际 DS 版本上接入官方客户端执行方式 | 验证快照期间写入、增删改、断网和重启恢复；周期/DAG 调度与停止状态可追踪；旧 DataX/Spark 任务不受影响。 |
| 5. 业务域迁移 | 先数据研发/编排，再元数据/建模，再质量/治理、资产/API，最后 AI；逐域迁移后端和 React 页面 | 对每域逐项核对菜单、接口、操作、权限、数据和错误路径；旧域停止写入后新域才成为唯一写入方，域内不留未验收功能。 |
| 6. 收口 | 对全平台功能清单、历史数据及任务逐项对照；完成迁移的域停止旧入口与旧执行器 | 登录、功能、任务、权限、报表与数据对账全部通过，并验证备份恢复；仍依赖旧实现的项目明确保留，不称全量替换完成。 |

阶段 1 为实现后续工作的可运行参照，不是声称已经完成的验证。`SeaTunnel 3.1.0` 的版本选择是候选，不是兼容性结论。实际机器资源、源和目标种类、存量任务规模未提供，无法可靠估算全部工期；涉及 Boot 跨代与 Vue → React 的全平台迁移，工作量显著高于单个依赖升级。

## 6. 验证与回滚

实施时新增的 `scripts/verify.sh` 统一执行业务模块测试、Admin 构建测试、React 检查与针对固定版本容器的集成测试；测试报告必须区分通过、失败和因依赖不可用而跳过。至少覆盖：

1. **构建与复现**：记录 w-data、w-continew、其 Admin/Starter gitlink、qData commit、补丁及 Maven 实际解析出的 Starter；在干净目录重建，不能依赖开发机已有未声明的 SNAPSHOT。
2. **认证和权限**：匿名访问、普通用户越权、管理员授权、项目范围和数据范围；旧 token 不能用于新系统。复制代码时检查分页、响应格式及异常映射。
3. **引擎契约**：正常提交、状态变化、失败、停止、引擎不可达、请求超时、jobId 查询与重复提交；核对日志/状态是否与真实引擎一致。
4. **数据正确性**：分别验证空表、大字段、中文、NULL、数值精度、主键冲突、时间边界、时区、增量窗口、更新和删除。3.x 中部分带时区字段的映射发生变化，须按实际连接器验证。[不兼容变更](https://seatunnel.apache.org/docs/3.1.0/introduction/concepts/incompatible-changes/)
5. **恢复与降级**：在隔离环境模拟读写中断、数据库或引擎重启，核对任务状态、数据和源位点；验证检查点保留、恢复及旧任务回切。备份数据库、任务定义、游标和引擎状态，并执行一次实际恢复。
6. **前端**：在浏览器验证登录、数据源配置、任务提交、运行状态及权限拒绝；不得只用编译成功代替页面验证。
7. **规模边界**：同一批量任务分别用 N 和 10N 条合成数据执行，记录耗时、Zeta 进程内存、源/目标数据库负载和结果对账；CDC 同时观察积压与 binlog 保留时间。单节点不足时先定位瓶颈，再决定是否扩容，不预先引入集群。

回滚以“当前唯一写入方 + 已备份的数据和游标”为前提：新版本异常时先停止新调度与新执行实例，核对目标已写入状态，再决定恢复旧任务或从备份恢复；只回滚应用代码或容器不能撤销已写入的数据。没有真实数据时直接重建隔离测试环境。

为区分问题来源，保留三组对照：

| 对照 | 固定条件 | 要回答的问题 |
| --- | --- | --- |
| 原 qData / 新 SeaTunnel | 使用同一批源数据、等价字段与过滤条件，写入两个隔离目标；选择两条链均实际支持的 MySQL → MySQL 任务 | 行数、主键、字段值、增量边界是否一致；不同即回查配置与转换语义，而不是直接归因于引擎。 |
| 原 ContiNew / 增加 w-data 模块 | 相同底座提交、数据库和账号，分别运行未加载与已加载业务模块的版本 | 登录、菜单、权限和既有系统功能是否因业务模块或补丁发生回归。 |
| SeaTunnel 3.1.0 / 2.3.13 | 仅当 3.1.0 的目标场景失败时，使用相同数据及等价配置，并分别安装对应版本连接器 | 失败是否随引擎版本变化；版本变化也可能伴随配置差异，不能仅凭一次对照判定根因。 |

## 7. 仓库与许可证边界

建议的目标目录，仅在实施获授权后创建：

```text
w-data/
├── upstreams/qdata/                 # 固定 qData 提交，参考源码
├── upstreams/w-continew/            # 固定控制仓提交，含嵌套子模块
├── apps/w-data-ui/                  # 固定版本的 ContiNew React UI 副本与新页面
├── modules/data-integration/        # 新业务模块及测试
├── patches/continew-admin/          # w-data 对 Admin 的最小补丁
├── deploy/                          # 本地环境、引擎与连接器配置
├── scripts/                         # 复现与验收入口
└── docs/                            # 方案、版本记录、迁移与验证报告
```

qData 的 [LICENSE](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/LICENSE) 包含 Apache-2.0 之外的 qData 附加条件，并对标识、署名、重新包装等提出要求；其源码文件头也有相关声明。个人非商业用途不应被当作自动免除这些条件。研究环境保留原标识、版权和许可证；复制文件保留来源及声明，w-data 根 LICENSE 不能替代上游各自许可证。如需移除标识、将 qData 展示为另一产品或对外分发，先核对对应条款并取得必要的作者确认或授权。ContiNew Starter 另有 LGPL-3.0，保持只读，分发前单独核对适用义务。

## 8. 尚未验证与阻断条件

- 本次以 Git 对象树和 GitHub 只读源码完成研究；没有获得完整厂商部署包，没有运行 qData、ContiNew 或 SeaTunnel 联调，也没有验证 3.1.0 连接器行为。由此产生的构建、兼容和数据一致性结论均须以第 5、6 节的实测为准。
- 实施需要可访问公开 GitHub、Maven 仓库和容器镜像仓库；本地需要 Docker、相应 JDK、Node/pnpm 及数据库。qData 官方 [Docker Compose 指南](https://docs.qdata.tech/qData/deploy/docker-compose-deployment.html)的完整部署包需要按其说明获取提取码，仓库中的相关 DataX/Spark 目录不是已确认齐全的运行包；若无法取得，按源码构建并单独记录缺失组件。首期不依赖外部 AI API 密钥。
- qData README 与源码快照对 SeaTunnel 的描述不一致；如厂商部署包确实包含已运行的 SeaTunnel，应先记录其版本、提交方式、连接器与 checkpoint，再重新制定升级路径。
- w-continew 上游使用开发线，升级时要一起检查 Admin 实际 parent、前端依赖、补丁能否重放及依赖解析；不能把 README 的旧版本说明当作当前事实。
- 若希望迁移的 qData 页面或任务无法由新框架/连接器等价承载，保留旧路径，列出差异与替代实现，不把这一域标为完成。
- 最小替代方案是继续原样运行 qData，只在外部手工运行 SeaTunnel；成本较低，但不满足更换底座和平台内统一管理的目标，因此不作为推荐方案。
