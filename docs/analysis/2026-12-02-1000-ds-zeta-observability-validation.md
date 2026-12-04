# DS / Zeta 无消息队列验证

> 验证时间：2026-12-02。范围是隔离单机环境中的真实 DolphinScheduler Shell、SeaTunnel Zeta 与 PostgreSQL 登记原型，不包含正式 w-data、真实 Doris 写入或 CDC。
>
> 目标：验证 w-data 当前设计中的 DolphinScheduler、SeaTunnel Zeta 查询和 Worker 登记，能否满足任务状态、日志及断线后的可恢复观察；以此判断是否需要额外消息队列。验证不涉及生产数据或真实 Doris 写入。

## 结论与决策建议

**针对本次验证的批任务状态、日志查询和短时断线对账，建议暂不为这条链路新增消息队列。** DS 与 Zeta 的查询接口配合持久登记，可以发现无人在线时的定时任务，并在查询方恢复后重建关联；实验也证明默认配置存在状态和日志缺口，不能只因为接口可调用就认定现有设计已满足要求。

**用户决定（2026-12-02）：w-data 底层现阶段不新增消息队列。** 这项选型不改变下列验收条件，也不等于本次实验已覆盖 qData 的所有消息用途。

正式实现前必须补齐以下条件：

1. **持久化关联与已确认终态**，主动发现 DS 中未登记的实例。请求结果不明、Zeta 只返回 job ID 或历史过期时，显示 `UNKNOWN`，不得推断未提交或安全结束。
2. **保护重复写入**。DS 运行中重启后，同一工作流自动产生新 task instance；实验原型只按 task ID 去重，因而发出了两次许可。正式实现必须记录同一节点的各次尝试，在旧尝试未确认终止前保持目标资源的跨任务单写准入，并验证 Worker 隔离、迟到提交和 fencing。
3. **明确日志和状态持久化**。Zeta 默认混合日志时按 job ID 查询可能为空，默认状态配置下重启曾丢失已完成作业状态。应配置并验证作业独立日志和持久 MapStore，按保留要求采集或归档 DS 与 Zeta 日志。
4. **接受并设计登记服务不可用时的行为**。本次已登记任务继续执行，但停机期间新调度的任务无法登记并失败；需要恢复后对账和受控重试。若要求登记服务长时间不可用时仍可靠接收、缓存和回放大量事件，或有多个独立消费者，再依据具体要求评估消息队列及持久发件箱。

这些结果只支持本次范围内的暂缓引入建议。qData 的其他应用消息、Spark 日志等用途尚未逐项验证，不能据此决定全面移除 RabbitMQ；引入 MQ 本身也不能解决日志归档、未知远端副作用或目标表单写问题。

## 环境与隔离

- 测试主机：用户提供的隔离测试服务器；实测 CentOS 7、x86_64，16 CPU、31 GiB 内存，检查时约 17 GiB 可用、根分区约 36 GiB 空闲。
- 检查时已有 PostgreSQL、Redis、Kafka、RabbitMQ 等服务。使用独立临时目录、新建隔离网络和带独立标识的容器/卷；不修改、不重启现有容器和数据。
- 实测 DolphinScheduler 3.4.3 standalone、SeaTunnel 3.1.0 Zeta、隔离 PostgreSQL 18.4；DS 使用服务器已有 JDK 8.0.412，Zeta 使用 Java 17 容器。业务登记与调度状态各用独立测试数据库；这些版本不等于已验证目标建议的 PostgreSQL 18.7 / JDK 11。
- 下载方式：从镜像取得 Apache 官方二进制包，用 Apache 官方公布的 SHA-512 校验。任务使用可复现的合成数据；不接入实际业务源。
- 测试容器设置了 CPU、内存限制，使用少量合成数据，不向公网暴露测试接口。故障注入只作用于本次测试资源。
- 实验结束后，4 个测试容器经直接检查均已停止，独立测试数据卷和远端目录中的日志均予以保留；停止前后其他运行容器的名称均为 13 个且列表一致，这项检查不代表已对现有服务做健康检查。目录位于 `/tmp`，不保证跨系统清理或重启长期保留。

实测 Java 17 为 `17.0.21`；容器镜像 ID 分别为 PostgreSQL `sha256:77adef0f455dbfddbe70e501ded6b5ea439472e0bbb9447fe37ed18cff875e32`、Java `sha256:9459aef4c5cc7f7b761cb5bcffa63dbe8efd8e6712551c04340890da4c4053d1`。下载包 SHA-512：DS `63030cca0acdcaa6f0c52061af172b1ae94336a7e2d1b37acf2c12d3fafe07cefddee45b3e4b0e6ed203674790007a24edffde7a256203e6508d0d33277b9949`；SeaTunnel `ca855b7934c375146cdaec9ff0f86e030350210b1391c4fbebea10d472008046b4ca7d05bc4decd5fd2e5f8e57bcde22de79f26ad21bf2d00efbc018c5b613d8`。

## 验收矩阵

| 编号 | 场景 | 必须记录或核验的证据 | 结果 |
| --- | --- | --- | --- |
| O01 | 手动批任务 | 业务运行、DS workflow/task 实例、Zeta job ID 的关联及最终状态；提交受理与执行成功分开 | 通过：修正连接器路径后，DS `SUCCESS`、Zeta `FINISHED`，实例及 job ID 可关联 |
| O02 | 定时触发 | 没有在线用户时，登记和查询仍可发现新的 DS 实例 | 通过本次链路：工作流 7、8 均登记、完成并能查到状态及日志 |
| O03 | Worker 登记及重复 | 真实 Shell 节点携带实例身份，持久登记；重复登记不能再次获得提交许可 | 部分通过：同一 task 重放被拒；新 task ID 可再获许可，身份可信性与目标准入未实现 |
| O04 | DS 任务日志 | Shell 输出有编号、中英文和长行的标记；分页读取还原顺序并核对完整性 | 部分通过：编码修正后 40/40 中文标记按顺序分页读取；长行未测 |
| O05 | Zeta 作业状态与日志 | 以 job ID 查询运行及终态；核对引擎侧日志和 DS Shell 日志各自覆盖范围 | 有条件通过：低速作业观察到 `UNKNOWN → RUNNING → FINISHED`；启用作业独立日志后可读实际日志；默认配置见下文 |
| O06 | 登记服务暂时离线 | 登记后任务在离线期间完成，恢复查询并重建关联 | 通过限定场景：工作流 5 离线期间完成，恢复后记录、DS 与 Zeta 终态可查；并非正式 w-data 故障测试 |
| O07 | 登记成功但响应丢失 | PostgreSQL 已落库而 Worker 未收到许可时，不自动补发；状态为待核实 | 通过该故障场景：真实 Shell 未收到响应后退出，数据库记录存在，重复请求返回 409，Zeta 结果未知 |
| O08 | 运行中 DS 中断 | 中断测试实例并核对各次尝试及许可 | 发现风险：工作流 9 重启前后产生 task 9、10，两者均获得许可；未单独验证 Worker 故障 |
| O09 | Zeta 查询/连接中断 | 按已知 job ID 对账；查不到或结果不明时为 `UNKNOWN` | 通过限定场景：停止时查询超时；启用 MapStore 后重启，job 4 终态和独立日志仍可查 |
| O10 | 历史或日志不可用 | 区分已持久化终态、缺失日志与不可恢复证据 | 部分通过：隐藏日志文件时 DS 返回 `10103`，恢复文件后可读；历史清理及 Worker 单独不可达未测 |
| O11 | 登记不可用时定时运行 | 发现期间触发实例并核对日志与状态 | 得到限制：工作流 6 正常定时触发，但登记不可用而失败；恢复后该 task 的登记不存在 |

仅当测试确实经过 **DS 真实 Shell → Worker 登记 → SeaTunnel 真实 Zeta** 链路时，才称为端到端实测。登记服务为实验原型，其认证、代码和性能不等同于正式 w-data；故障模拟器的结果不得替代真实组件测试。一个或多个验证未通过时，说明缺口和可能需要的日志归档、持久化或事件机制，不以引入 MQ 自动解决问题。

## 已核查的接口事实

以下为固定版本源码与文档核查，不是运行验证：

- DS 3.4.3 提供工作流实例查询、按工作流查询节点及按节点 ID 分页读取日志；日志参数是 `skipLineNum` 与 `limit`。[工作流接口](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/controller/WorkflowInstanceController.java) · [日志接口](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/controller/LoggerController.java)
- DS 日志服务根据节点实例中的主机和日志路径请求日志；因此工作进程或其日志不可用时的行为必须实测，不能把日志 API 当作独立持久日志库。[日志服务源码](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/service/impl/LoggerServiceImpl.java)
- Zeta 3.1.0 提供查询作业与日志的 REST 接口；历史不应被假定无限保留，查询只返回 job ID 时无法推断该作业未运行。[Zeta REST API](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/rest-api-v2/)
- DS 启动接口接受 `startParams`，但这不证明能够按平台请求键可靠查询或去重；丢失响应后的处理需实际验证。[DS 启动接口](https://github.com/apache/dolphinscheduler/blob/3.4.3/dolphinscheduler-api/src/main/java/org/apache/dolphinscheduler/api/controller/ExecutorController.java)

## 实测记录

- 已启动隔离 PostgreSQL 18.4、DS 3.4.3、Zeta 3.1.0 和登记原型；DS 使用服务器已有的 JDK 8，Zeta 使用已有 Java 17 镜像。由于测试容器的 CPU 指标异常触发负载保护，仅测试环境的相关阈值调整为 1.0，容器 CPU/内存限制仍生效。DS 的 `sudo.enable=false` 也只用于此隔离实验，不代表已验证生产 Worker 的用户隔离。
- 手动工作流 `1`、节点 `1` 由真实 DS Shell 调用登记原型，登记的 Zeta job ID 为 `8000000000000000001`。DS 返回的前 300 行日志中包含 40 条互不重复的 `POC_LOG_001`–`040` 标记，但原始中文标记变为替换字符。
- 首次 Zeta 提交失败：客户端声明 `file:/opt/st-client/connectors/connector-fake-3.1.0.jar`，服务端没有这个相同绝对路径。DS 工作流和任务最终为 `FAILURE`；Zeta 查询未提供可确认的终态。随后让两个容器均能读取相同绝对路径并重跑成功，不能把这个故障认作消息队列问题。
- 使用独立的 PostgreSQL 登记原型直接测试：首次登记返回 200；重复返回 409。模拟提交数据库后丢弃 HTTP 响应时，调用方得到空响应、登记记录仍存在；再次请求返回 409。此项验证登记原型的该条路径，不代表真实 Worker 的故障恢复已通过。
- 修正 Zeta 的客户端连接器路径可见性，并为 DS JVM 显式设置 UTF-8 后，工作流 `2` / 节点 `2` 成功，Zeta job `8000000000000000002` 返回 `FINISHED`；DS 日志以 20 行为一页读取，40 条中文标记按顺序完整出现。DS 容器重建后先前工作流 `1` 的失败状态及日志仍可查询，前提是测试数据库和日志目录保留、Worker 地址未变化。
- 真实 DS 工作流 `3` / 节点 `3` 调用登记接口时，原型在 PG 提交后故意丢弃响应。Shell 记录 `POC_REGISTRATION_UNCERTAIN_NO_SUBMISSION` 并以失败退出；登记表仍有该节点，重复请求返回 409；按 job ID 查询 Zeta 仅能得到未知状态。
- 对已成功的 job `8000000000000000002` 调用 Zeta `/logs/{jobId}?format=json` 返回 `[]`，但系统混合日志文件包含该 job ID。将 `log4j2.properties` 的 `rootLogger.appenderRef.file.ref` 改为 `routingAppender` 后，新 job 4 的列表返回对应文件，正文约 26 KiB，包含 job ID 和 `FINISHED`。小日志验证不等于所有日志均可永久保存。[Zeta 日志配置](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/logging/)
- 默认发行包的 `hazelcast.yaml` 没有为 `engine*` 配置 MapStore。重启测试 Zeta 后，先前已完成的 job 2 查询只返回 job ID，状态未知；挂载目录本身不足以证明状态已持久化。启用下方 MapStore 并持久化对应目录后，新 job 4 重启前后均返回 `FINISHED`。这只验证单节点受控停止与重启，不证明断电、集群容错或 CDC checkpoint 恢复。
- 低速合成作业对应工作流 10 / task 11 / job `8000000000000000011`，轮询实际观察到 `UNKNOWN → RUNNING → FINISHED`。`UNKNOWN` 是查询没有返回可确认状态时的呈现，不是对 Zeta 实际状态的断言。
- 登记后关闭登记服务：工作流 5 / task 5 仍成功，恢复服务后按 task ID 查询登记返回 HTTP 200。工作流 6 在服务停机期间由 DS 定时触发，任务失败，日志记录 `POC_REGISTRATION_UNCERTAIN_NO_SUBMISSION`；服务恢复后该 task 的登记返回 404。这里知道服务当时已停止；一般网络超时或空查询仍可能对应已提交事务。
- 两个正常定时实例工作流 7、8 在查询方未查询期间运行，恢复后核实两者均登记并为 DS `SUCCESS`、Zeta `FINISHED`，各有 40 条中文日志标记。
- 暂时隐藏 task 5 的日志文件，DS `/log/detail` 返回 `code=10103` 和文件不存在；恢复文件后 40 条标记重新可读。DS 日志服务依据 task 对应的 Worker 地址和日志路径获取内容，不能将接口视为独立持久日志库。

### DS 运行中重启与重复许可

工作流 9 的节点配置为 `failRetryTimes=0`。task 9 登记了 job `8000000000000000009`，在提交前等待时重启整个 DS standalone；重启后，原 task 显示 `NEED_FAULT_TOLERANCE`，同一工作流产生 task 10，并登记另一个 job `8000000000000000010`。最终 task 10 / 工作流为 `SUCCESS`，新 Zeta job 为 `FINISHED`；旧 job 的查询结果为 `UNKNOWN`。

这证明仅按 task instance ID 唯一约束无法阻止故障转移后的第二次许可；**没有观测到两个作业实际同时提交或双写**。登记原型没有实现架构中的目标资源锁、延迟提交隔离或可验证 fencing，所以本次风险还不能称为已解决。standalone 将 Master、Worker、API 放在同一实例，不能作为独立 Worker 故障或集群高可用验证。

### 本次验证的 Zeta MapStore 配置

本次单机验证在现有 `hazelcast:` 节点下追加以下配置，`/tmp/seatunnel` 挂载到本实验专用持久卷。部署时应核对实际发行包、状态目录、权限和存储可靠性；该配置不替代 checkpoint/savepoint：

```yaml
map:
  "engine*":
    map-store:
      enabled: true
      initial-mode: EAGER
      write-delay-seconds: 0
      factory-class-name: org.apache.seatunnel.engine.server.persistence.FileMapStoreFactory
      properties:
        type: hdfs
        namespace: /tmp/seatunnel/imap
        clusterName: wdata-observe
        storage.type: hdfs
        fs.defaultFS: file:///
```

官方文档说明日志正文接口默认最多返回 **64 MiB 尾部**并提示截断；本次没有构造大日志核验该行为。历史任务与日志均受保留和清理策略影响，不能把一次查询当作归档。[Zeta REST 日志大小限制](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/rest-api-v2/) · [日志保留](https://seatunnel.apache.org/docs/3.1.0/engines/zeta/logging/)

## 复现与后续验收

实验资产见 [ds-zeta-observability](../../experiments/ds-zeta-observability/README.md)，脱敏 API 状态快照见[实验数据](../../experiments/ds-zeta-observability/evidence-2026-12-02.json)。`compose.yaml`、Shell、登记原型及探针保留了本次测试逻辑；测试数据库和密钥只在服务器隔离目录，不进入仓库。复现前需准备对应的官方发行包、JDK、初始化数据库、专用凭据及上述 Zeta 配置；本目录并非开箱即用的生产部署。

后续应优先验证真实 w-data 登记与跨尝试目标锁、Worker 身份、独立 Worker 故障和迟到提交；再验证日志归档、保留期、网络分区、DS 启动响应丢失，以及真实 PostgreSQL → SeaTunnel → Doris 批任务和 CDC 恢复。若上述验收未通过，不应将本次 PoC 作为上线依据。
