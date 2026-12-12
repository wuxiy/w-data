# WI18 Doris 元数据契约草案

本材料供独立设计评审，不表示计划 Phase 1 完成，也不构成人工批准的新鲜度证据。目标范围和未完成验证以 [WI18 计划](../plans/qdata-migration/2026-12-12-1000-doris-datasource-plan.md)为准。

## 独立隔离实例补充观察

2026-12-12，执行者 `01a26a22-d4ff-7972-96c8-de4e744606ac` 新建一次性 Doris 容器，镜像 `apache/doris:all-in-one-4.1.5`，摘要 `sha256:7c9c0348659d3229c667246926bb8cc72d0593cef9945126c5cf8fda92fcebab`，回环端口，`enable_file_cache = false`；FE 返回 `doris-4.1.5-release-917b20be838`。JDK 17 和 Connector/J 9.7.0，创建合成库、两列键表、另一库同名表、隐藏表和视图；受限账号只被授予两个表和视图的 SELECT。凭据在进程内随机生成。容器停止并确认删除。

该次临时 JDBC 探针执行 21 个断言且全部通过：四组 `databaseTerm=CATALOG/SCHEMA` 与 `useInformationSchema=false/true` 组合均读取到授权表与三列，看不到未授权表，读取隐藏表和向授权表写入均被拒绝；错误密码被拒绝。四组中受限账号均可查看授权表 `SHOW CREATE TABLE`，视图元数据可见，复合 UNIQUE 和 AGGREGATE 模型的 JDBC `getPrimaryKeys` 均为零行。这里的 21 项是探针断言数，不是计划要求的完整测试数量；此临时探针并非仓库中可复跑的契约测试，不能代替计划要求的新测试类。

尚未证明跨库同名表过滤、错误库、含引号名称、不可达、空表、PRIMARY 模型、会话变量、各模型 SHOW CREATE 拒绝路径、应用权限或 PostgreSQL 回归。本次未向受限账号授予另一库表权限，故不能声称跨库过滤经过验证。目标服务、上游运行和两系统授权等价均未得到本次实测证明。

后续新建独立容器运行仓库内探针：`bash docs/plans/qdata-migration/wi18-doris-probe/run.sh`，结果 34 个断言通过、进程退出 0，容器清理通过。四种 JDBC 组合均将受限账户可访问的两个库内同名表分别读取为三列和两列，授权空表与视图查询返回零行，隐藏表元数据不可见且 SELECT / INSERT 拒绝；错误密码和连接不存在库被拒绝。此结果证明受测 JDBC 元数据参数按库区分两组表列，不证明平台服务端实现或权限链。每种组合另观察到 UNIQUE / AGGREGATE JDBC 主键零行、授权表 SHOW CREATE 成功和视图元数据一行，这些是探针输出观察值而非断言。

第一轮尝试创建包含反引号的库返回 SQLState HY000 并中止；第二轮保留该失败观察后继续，未创建含反引号的表，无法判断失败原因及该名称类型的元数据处理。脚本打印的 `quoted database supported=false` 仅表示本次创建失败，不能推广为产品不支持。PRIMARY 模型、所有键模型的 SHOW CREATE 拒绝路径、错误 schema、不可达、TLS、PostgreSQL 与完整应用链路仍未覆盖。脚本用于该次真实探针，不能代替计划指定的 JUnit、迁移或端到端测试，也不是计划 Phase 3 的生产级隔离栈运行器。

第三次独立容器运行同一脚本的扩充版本，58 个断言通过、退出 0，容器清理通过。四种 JDBC 模式均对名称含反引号的授权表读到两列，均断言复合 UNIQUE 和 AGGREGATE 的 JDBC 主键零行、视图元数据可见、授权表 SHOW CREATE 成功、隐藏表 SHOW CREATE 被拒绝。库名含反引号的创建仍失败且原因未知；因此这是对表名而非该库名的验证。58 项属于扩充版探针结果，前述 34 项属于历史版本，不累加为不同场景的覆盖数。

第四次使用再扩充脚本运行新容器：62 个断言通过、退出 0，清理通过。四组均断言三列名称、顺序及可空标志符合建表定义；输出类型观察为 `INT`、`INT`、`VARCHAR`，类型本身未作断言。`getTables` 同时提供正确 catalog 与错误 schema 时，CATALOG 模式返回一表；SCHEMA 模式提供错误 schema 返回零表。这是输出观察，不能以错误 schema 在 CATALOG 模式中作为隔离过滤。日志中的断言、观察及前三次结果不能累加为覆盖数。

第五次扩充探针在新 Doris 容器完成 67 个断言、退出 0，清理通过；新增断言覆盖上述两种模式的错误 schema 行为和回环不可达端点。各轮结果不能累加。

第六次扩充探针在新容器完成 79 个断言、退出 0，清理通过。四组均断言 DUPLICATE 表的 JDBC 主键返回零行，受限用户的 DUPLICATE 和 AGGREGATE 表 SHOW CREATE 成功。尝试创建 `PRIMARY KEY` 模型表失败，失败原因未经确认，不证明该版本完全不支持任何 PRIMARY 模型或语法。Connector/J `sslMode=REQUIRED` 连接此默认实验实例失败，SQLState 为 `08001`；未配置服务端证书或排查细因，不证明其他 TLS 部署不可用，也不能从该结果推导生产 TLS 配置。

第七次独立容器运行同一探针扩充版：79 个断言通过、退出 0，清理通过；受限会话能查询到一行 `sql_mode` 变量，但尝试设置 MySQL 兼容变量 `show_compatibility_56` 失败，具体原因未知，因此没有该变量启用后的主键观测；不能据此推断其他 Doris 兼容变量不可用。

后续新容器使用管理员对两项建表失败做固定关键词脱敏诊断，79 个断言通过、退出 0，清理通过。含反引号库名的错误为 SQLState `HY000`、错误码 `1105`，命中 `incorrect` 指示；PRIMARY KEY 语句为同一 SQLState 和错误码，命中 `mismatched` 和 `primary` 指示，提示该语句存在语法匹配问题。两项均未命中所列权限指示词；这些是有限关键词观察，不是服务端错误分类证明，不能排除其他原因，也不能推导其他语法或版本的支持情况。未记录原始异常消息。

独立 PostgreSQL 隔离探针：`bash docs/plans/qdata-migration/wi18-doris-probe/run-postgres.sh`，新建回环容器 `postgres:16-alpine`，服务版本 16.16，PostgreSQL JDBC 42.7.14，合成对象及进程随机密码；8 个断言通过、退出 0，容器清理通过。默认 `public`、含连字符和双引号的 schema、含双引号与通配符的表名、两 schema 内同名表的列隔离、多列主键与空表的 JDBC 调用通过。这是直接 JDBC 测试，使用隔离管理员连接，未验证应用 PostgreSQL 连接器、普通用户权限、默认以外的部署参数或产品链路。

## 裁定前的契约候选

独立预审指出：现有列接口的布尔字段扩展到 nullable 会改变公开协议；是否采用须由用户基于实际兼容性证据裁定。以下为待验证候选，不是已接受设计，也不能视为既有契约已满足。

1. 维持当前 PostgreSQL 的 `primaryKey` 真 / 假行为。Doris 仅在有可靠关系主键证据时提供真或假；本次模型键不能证明关系主键，故返回明确的 JSON `null` 表示未知。模型键不是关系主键，不把 JDBC 空结果或 `SHOW CREATE` 中的模型键翻译为 `false` 或 `true`。若 API 序列化配置会省略 null，须先调整或明确以契约测试保证字段存在。
2. 工作台列类型改为 `boolean | null`，分别显示“是”“否”“未知”；不能沿用真值判断，因为 `null` 会被显示为“否”。在源类型上线之前同步前后端并覆盖三种值；测试还须验证 PostgreSQL 仍返回布尔值。对仓库外调用方这是返回类型扩展，旧消费者可能把 null 误判为 false 或无法解析；需要确认发布顺序和外部消费者范围，仓库静态搜索不能证明外部消费者不存在。
3. 保留现有 `schema` 请求参数并候选映射到连接所配置的 Doris database；服务仍只允许配置的单个命名空间，调用前后执行现有项目权限、关联和版本复核。采用哪种 JDBC databaseTerm、命名空间引用与转义方式，必须以跨库、非法名称及无权限对象的隔离测试确定；不能据本次结果断言其正确。
4. 保持 PostgreSQL 现有普通表边界；Doris 表 / 视图是否支持须在证据齐备后定稿，不从“视图可见”推导为已支持。元数据权限错误应脱敏返回错误；目标系统将隐藏与不存在对象都表现为空时，不向调用者声称对象存在或不存在，记录可见性边界。

### 三端点待验证的具体映射

| 平台端点 | 当前 PostgreSQL | Doris 候选与验收条件 |
| --- | --- | --- |
| schemas | JDBC `getSchemas()` 结果与已配置 schema 精确相等才返回 | `CATALOG` 候选为 `getCatalogs()` 中精确匹配配置库；`SCHEMA` 候选为 `getSchemas()` 的 `TABLE_SCHEM` 精确匹配配置库。先验证可见库、错误库、特殊字符及连接目标，不能返回其他库。 |
| tables | JDBC `getTables(null, schemaPattern, null, [TABLE])`，二次精确核对 schema 及类型 | `CATALOG` 候选为 `getTables(database, null, null, [TABLE])` 并精确核对 `TABLE_CAT`；`SCHEMA` 候选为 `getTables(null, escapedDatabasePattern, null, [TABLE])` 并核对 `TABLE_SCHEM`。需要两个均可见的库中同名表、转义和类型实测。 |
| columns | JDBC `getColumns(null, schemaPattern, tablePattern, null)`，精确核对 schema 和表名；另取主键信息 | 两模式分别在 catalog 或 schema 位置传入配置库，转义元数据 pattern 并逐行核对库名和表名；字段类型、长度、精度、可空、注释、顺序、默认值及主键未知均须验证并明确未知语义。 |

连接失效、拒绝访问及元数据异常必须返回脱敏错误；成功返回空集只表达当前账户没有可见结果，无法区分隐藏和不存在。对于不存在的库、表和空表，要分别验证实际结果并在契约中写明；不能把查询失败转换为空集。真实 JSON、null 是否序列化、旧版和新版客户端行为以及 PostgreSQL true / false 必须分别回归。TLS 各模式和证书、权限撤销并发、支持与不支持的 Doris 模型、异常路径仍未完成验证。

## 备选与取舍

- 将全部 Doris 列标为非主键：最小改动，但与 JDBC 空值无法判断的观察冲突，拒绝。
- 将 Doris 模型键直接当作关系主键：有展示价值，但语义未经证明，拒绝。
- 主键未知时整个列接口报错：不会误报，但阻止用户发现其余真实列；在调用方能正确处理 null 的条件下优先允许列发现。
- 新增单独状态字段或版本化接口：可做更明确的扩展，却增加协议及迁移成本；如果消费者不能安全处理 null，应重新评估此方案，不能靠强转掩盖不兼容。

## 消费者与未决

静态搜索显示服务端列模型的 `Boolean` 已允许 null，但现有 PostgreSQL 构造结果为布尔值；控制器直接返回该模型。工作台 `DataSourceColumn` 声明布尔值，列展示当前以真值分支渲染；现有模拟浏览器例只覆盖 true。服务层在远程读取前检查项目和有效关联，返回前再次核查项目、关联与数据源版本；这些是代码观察，尚非本计划隔离应用实测。

兼容性探针分别验证两个边界：

- 在 `services/wdata-server` 运行 `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -Dtest=DatasourceNullSerializationProbeTest test`：1 项通过、0 跳过。测试以独立 Spring MVC MockMvc、夹具控制器及项目实际 `ColumnInfo` / `Result` 类型断言 `primaryKey` 的 null、true、false 都被输出为 JSON。此测试未加载完整应用上下文或真实数据库，因此不能证明生产应用实际序列化配置或 PostgreSQL 接口返回。
- 在 `apps/web` 使用符合项目版本的 pnpm 12.9.1、系统 Chrome，执行 `WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ./node_modules/.bin/playwright test -c playwright.datasource-null-compat.config.ts --reporter=list`：1 项通过、退出 0。它在真实生产构建页面拦截并模拟 null 的 HTTP 响应，确认当前工作台主键列显示“否”。模拟接口不是实际后端响应，也不能证明外部调用方兼容。首次普通沙箱运行因回环监听 EPERM 而未执行，随后在允许本地监听的环境运行通过。

真实应用响应中 null 是否保留、真实 PostgreSQL 的 true / false 接口行为、所有旧版或外部客户端及部署先后兼容性均待验证；探针执行时等待用户裁定。用户随后同意返回 JSON null 并显示“未知”，先部署支持三态的工作台，再开放 Doris。以下结论以探针执行时点为准，实施契约见[数据源管理](../design/datasource-management.md)。

Connector/J 9.7.0 本地 POM 声明 GPL v2 with Universal FOSS Exception v1.0；项目第三方声明中未找到 MySQL Connector/J。实际引入版本、分发义务、第三方声明和许可适用性须在加入依赖前核实，不能只因本地 POM 声明就推定合规。

独立设计评审应核查：nullable 扩展的消费者与序列化兼容性；上游字段要求和未知状态的可接受性；库 / schema 的精确过滤、视图边界及隐藏对象语义；授权复核与失败路径；许可和全部剩余真实实例证据。缺失证据保持未完成，不能把本草案当作完整 Phase 1 验收或解除 partially stale 门控。
