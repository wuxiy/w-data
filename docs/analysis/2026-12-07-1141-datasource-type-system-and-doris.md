# qData 数据源类型体系与 Doris 接入的对照

> 调查日期：2026-12-07；2026-12-11 经独立事实核查并更正。对象：qData 固定快照（提交 5a455b421e07c1ac567930b6e7547e3f4c110e23）里的数据源类型体系与 Doris 的接法、w-data 的对应现状，以及 Doris 官方的镜像与接入事实，为路线图 M4-WI18 的范围裁定提供事实。承接工作项：`docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI18；逐项台账见 `docs/references/qdata-1.6.9/ledgers/datasource/README.md`。证据是静态源码（快照内相对路径加行号、仓库代码）、Doris 官方文档（2026-12-07 与 2026-12-11 查询）与本机的只读查询；没有启动 Doris，运行态表现未经核验。事实由一次只读调查取得，协调者重查过一遍并更正了一处（见“版本与镜像”一节的内核参数）；2026-12-11 另由一个独立会话核查，把 qData 侧与 w-data 侧的陈述逐条对照源码、官方表述逐页打开核对，分三轮按其结论更正：第一轮 11 处，第二轮 4 处（其中两处是核查者第一轮报错、它第二轮追查后自己纠正的），第三轮 1 处（各方言查哪类系统目录的分组）。影响最大的一处是“界面能选的类型”：下拉选项来自后端字典并按状态过滤，快照的初始化数据只启用了 8 个；其余是连接测试失败的路径、取主键的依据、行号与措辞。本文只澄清事实与取舍，结论待所有者裁定。

## 结论

- qData 的 23 个类型常量里只有 12 个接了连接与元数据的实现。字典 `datasource_type` 登记了 15 个值，下拉只显示状态启用的行（快照的初始化数据里启用 8 个；Kafka 与 PostgreSQL 也在停用之列，启停由数据决定、管理员可以改）。登记的 15 个里，FTP、HDFS、Hive、Phoenix、OSS 这 5 个没有方言，走不通：建数据源时取不到方言而空指针，服务层把它捕获成连接测试失败（静态读代码的结论，qData 没有实际运行），记录只能以停用状态保存，没有元数据。Kafka 只有连接测试。
- Doris 在 qData 里没有专属驱动：走 MySQL 协议与 MySQL 驱动，元数据查 `information_schema`，主键靠解析建表语句。
- w-data 的数据源只支持 PostgreSQL，写死分布在迁移脚本、服务、入参模型、连接器与前端表单五处；没有连接器抽象，元数据全部经 JDBC `DatabaseMetaData` 读取。
- 现有连接器取主键的办法（JDBC 的 `getPrimaryKeys`）在 Doris 上能否取到结果取决于版本，没有在真实实例上验证：MySQL 驱动默认发 `SHOW KEYS`，开启 `useInformationSchema` 时查 `information_schema.statistics`；Doris 官方对后者的系统表页写明“仅为兼容 MySQL 行为而设，恒为空”，而官方仓库的 PR #66732（2026-08-14 合入 master）让 `information_schema` 里的 `statistics`、`key_column_usage`、`table_constraints` 三张表开始返回数据，`SHOW KEYS` 则要打开会话变量才变成 MySQL 兼容的输出，4.1.5 是否包含没有核实。Doris 只有一层 Database，而 w-data 的配置约束与连接唯一索引都带着 Schema。
- 接入 Doris 要改数据库约束与外部集成的连接器，并新增驱动依赖；自治策略把数据源连接器列为先有计划的外部集成，验收要求真实隔离实例上的契约测试。
- 哪些源库类型需要接入是 WI20 的人工决策：所有者文档写明“接入的源库”由人决定，现在没有定论。
- 环境：官方 all-in-one 镜像把 1 个 FE 与 1 个 BE 放在一个容器里，官方称约 20 秒可用；本机 Docker 虚拟机是 8 核、16 GB、x86_64。本机直连 Docker Hub 超时，标签的存在已由镜像代理的探测确认，镜像能否拉取未验证。

## qData 侧事实

路径均相对快照根；`database/` 指 qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/。

### 类型枚举与字典

- `DbType` 枚举有 23 个常量（database/constants/DbType.java 第 34 至 222 行）。枚举只有库名、描述、URL 模板与三个 SQL 片段六个字段，没有默认端口；23 个里 18 个的 URL 是 `${host}:${port}` 模板，另 5 个（OTHER、REDIS、RABBITMQ、FTP、OSS_ALIYUN）的 URL 是空串。按字典值精确匹配换算，匹配不上抛异常（294 至 301 行）。
- 方言注册表只登记了 12 个常量（database/dialect/DialectRegistry.java 第 33 至 44 行）：MariaDB、MySQL、Oracle 12c、Oracle、PostgreSQL、SQL Server 2008、SQL Server、DM8、OTHER、Kingbase8、Kafka、Doris。其余 11 个常量没有登记：Hive、HDFS、Phoenix、ClickHouse、MongoDB、OSCAR、DB2、Redis、RabbitMQ、FTP、OSS。
- 字典 `datasource_type` 有 15 个值。语言文件（qdata-ui/src/locales/zh-CN/dict/index.js 第 197 至 211 行，en-US 与 ja-JP 的键一致）只翻译标签；下拉选项来自后端字典接口（qdata-ui/src/utils/dict.js 第 46 至 63 行的 `useDict`），并按状态过滤（qdata-module-system/qdata-module-system-biz/src/main/resources/mapper/system/SysDictDataMapper.xml 第 64 行的 `where status = '0'`）。快照的初始化数据（sql/mysql/initialization/V1.6.9初始化.sql 第 229138 至 229624 行）共 15 行：8 行启用（Kingbase8、DM8、Oracle、MySql、Oracle11、Doris、SQL_Server、SQL_Server2008），7 行停用（Kafka、Hive、HDFS、OSS-ALIYUN、FTP、Phoenix、PostgreSQL）；docker init、latest、V1.6.0 至 V1.6.9 与 DM 的脚本数据相同，没有脚本改写过这些状态。已部署实例上的启停由数据决定，管理员可以改，静态只能看初始化脚本。

| 分组 | 常量 | 数量 |
| --- | --- | --- |
| 字典里登记了，且登记了方言 | DM8、Doris、Kafka、Kingbase8、MySQL、Oracle、Oracle 12c、PostgreSQL、SQL Server、SQL Server 2008 | 10 |
| 字典里登记了，但没有登记方言 | FTP、HDFS、Hive、OSS、Phoenix | 5 |
| 字典里没有，登记了方言 | MARIADB（库名是“2”）、OTHER（库名是“8”） | 2 |
| 字典里没有，也没有登记方言 | ClickHouse、MongoDB、OSCAR、DB2、Redis、RabbitMQ | 6 |

表里与全文的 OSS 指常量 `OSS_ALIYUN`（库名 OSS-ALIYUN）；“字典里登记了”只说明字典表里有这个值，界面上能否选到还取决于该行是否启用。

### 按类型分派

- 建查询的入口是 `AbstractDataSourceFactory.createDbQuery`（database/datasource/AbstractDataSourceFactory.java 第 40 至 66 行）：先做按类型的必填校验，按库名取常量，除 Kafka 外都先建 JDBC 数据源，再查方言；查不到就抛“该数据库类型正在开发中”（54 至 56 行；文案在 qdata-server/src/main/resources/i18n/messages_zh_CN.properties 第 71 行）。没登记方言的 11 个常量走不到这一步：建数据源时（第 71 与 73 行）调用的属性类方法 `DbQueryProperty.trainToJdbcUrl()`（database/constants/DbQueryProperty.java 第 244 至 250 行）先取方言再调用它，方言为空，在第 250 行空指针；工厂里那个检查地址是否为空的同名方法（第 78 至 82 行）在全快照里没有调用者。服务层把异常捕获成失败（`clientTest` 第 624 至 637 行、`testDatasourceConnection` 第 318 至 333 行），界面上看到的是连接测试失败，之后可以确认并以停用状态保存。这些常量没有元数据。这是静态读代码的结论，qData 没有实际运行。
- 必填校验（`DbQueryProperty.viald`，database/constants/DbQueryProperty.java 第 99 至 159 行）：12 个关系型常量要求主机、账号、口令、端口；Redis、Hive、HDFS、Kafka、RabbitMQ 只要求主机与端口；FTP 另要求账号与口令；OSS 要求连接配置里含 keyId、keySecret、bucket、endpoint；OTHER 直接抛不支持。MARIADB、CLICK_HOUSE、MONGODB 不在校验分支里。
- 连接测试的通用实现是取一个连接并调用 `isValid`（database/dialect/AbstractDbDialect.java 第 112 至 119 行）；DM8 与 SQL Server 2008 的方言各自覆盖了这个方法（database/dialect/DM8Dialect.java 第 400 行、database/dialect/SQLServer2008Dialect.java 第 671 行）。方言的表与字段元数据不用 JDBC 接口，而是拼接 SQL（基类见同文件 48 至 57 行）：只有 MySQL 一系（MariaDB 继承 MySQL 方言）与 Doris 查 `information_schema`；PostgreSQL 与 Kingbase8 查 `pg_` 开头的系统目录，两个 SQL Server 方言查 `sys.` 视图，Oracle、Oracle 12c 与 DM8 查 `all_`、`dba_`、`sys.user_` 这类自家目录视图；生成 Flink DDL 时另有一处用 JDBC 的 `getPrimaryKeys`（database/query/AbstractDbQueryFactory.java 第 1054 至 1055 行）。
- Kafka 是唯一连接测试不走 JDBC 的类型（database/dialect/KafkaDialect.java 第 106 至 133 行）：用管理客户端建一个临时主题再删掉，三处超时都是 10 秒（109 至 111 行）。它的表、字段与库名查询方法都直接返回空（同文件 60 至 63、80 至 83、95 至 103 行），所以 Kafka 数据源只有连接测试。
- 文件类方言接口 `FileDialect` 在快照里没有任何实现类（全仓库检索 `implements FileDialect` 零命中）。
- 保存与测试的服务层入口（qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/service/datasource/impl/DaDatasourceServiceImpl.java）：连接测试在 318 行，经 624 行的 `clientTest` 建查询；保存前依次做配置校验（358 行）、判重（372 行）、启用时必须连通（412 行）；表与字段的查询在 658 与 682 行。

### Doris

- 枚举项（DbType.java 第 162 至 167 行）：库名 `Doris`，URL 是 `jdbc:mysql://${host}:${port}/${dbName}` 加一组参数（含 `useSSL=false`）。没有 Doris 专属驱动，用的是 MySQL 驱动：`mysql:mysql-connector-java:8.0.33`（qdata-framework/qdata-mybatis/pom.xml 第 46 至 49 行）与 `com.mysql:mysql-connector-j:8.0.33`（qdata-executor-etl/pom.xml 第 103 至 107 行）。
- 元数据 SQL（database/dialect/DorisDialect.java）：字段查 `information_schema.columns`（97 至 109 行），表查 `information_schema.tables` 且只取 `BASE TABLE`（496 至 499 行），库用 `SHOW DATABASES`，并注明 Doris 默认只有 Database 一层、只支持一级（529 至 537 行）。
- 主键不走 JDBC：`getPkColumnNames` 返回 `SHOW CREATE TABLE`（149 至 152 行），调用方用正则 `(UNIQUE|PRIMARY) KEY\s*\(([^)]+)\)` 从建表语句里解析键列（database/query/AbstractDbQueryFactory.java 第 307 至 325 行）。正则只认 UNIQUE 与 PRIMARY 两种键，不含 AGGREGATE。
- 选 Doris 时的表单落在通用分支（见下一节的显示条件）：主机、端口、账号、口令、数据库名，没有 Schema，也没有配置参数组。
- 快照源码目录下的 pom 里没有 PostgreSQL 驱动依赖（检索 pom 零命中，构建输出目录除外）；PostgreSQL 的方言登记了，但它运行时用什么驱动连通，静态看不出来；MariaDB 同样登记了方言（继承 MySqlDialect）而没有驱动依赖（全部 53 个 pom 里 mariadb 零命中）。

### 表单

新增与修改共用一个表单（qdata-ui/src/views/da/datasource/index.vue），修改时类型禁改（361 行）。字段按类型显隐：

| 分组 | 字段 | 显示条件（行号） |
| --- | --- | --- |
| 主机、端口 | ip、port | 类型不是 OSS（373） |
| 账号、口令 | username、password | 类型不是 Kafka、HDFS、OSS（385 至 392） |
| OSS 组 | keyId、keySecret、bucket、endpoint、domain | 类型是 OSS（416 至 467） |
| 数据库名 | dbname | 类型不是 Kafka、HDFS、FTP、OSS（468 至 476） |
| Schema | sid | 类型是 Oracle、Oracle11、Kingbase8、MongoDB、SQL_Server、SQL_Server2008、PostgreSQL（486 至 499） |
| 配置参数 | config（JSON 文本） | 类型是 Kafka 或 HDFS（509 至 530 行） |

- 只有 Hive 把口令改为非必填（`handleDatasourceChange`，1158 至 1165 行）。显隐条件里的 `MongoDB` 不在字典里，界面上选不到。
- 提交时口令先在前端加密，再与其他字段拼成连接配置 JSON（1436 至 1438、1468 至 1470 行）；新增先调连接测试（1479 行），失败后可以确认并以停用状态保存（1488 至 1496 行）。

### 驱动依赖

- 登记了方言的关系型类型对应的驱动都在 qdata-framework/qdata-mybatis/pom.xml：MySQL（47 行）、达梦 `DmJdbcDriver18`（54 行）、Oracle `ojdbc8`（61 行）、金仓 `kingbase8`（74 行）、SQL Server `mssql-jdbc`（81 行）与 `jtds`（87 至 88 行，供 2008 版）；qdata-executor-etl/pom.xml 重复声明了同一组。
- Kafka 客户端 `kafka-clients` 在 qdata-framework/qdata-common/pom.xml 第 251 行；OSS SDK `aliyun-sdk-oss` 在 qdata-framework/qdata-file/pom.xml 第 61 行。
- 快照源码目录下的 pom 里没有 Phoenix、ClickHouse、Hive JDBC 的驱动依赖；MongoDB 驱动只出现在 AI 服务的排除项与质量模块里，与数据源连接无关。

## w-data 现状

### 写死 PostgreSQL 的位置

- 按字面量检索的全集（在后端主代码 `services/wdata-server/src/main` 与前端 `apps/web/src` 里检索 `PostgreSQL`）共 9 行，其中一行是连接器的类注释：迁移脚本第 6 行；`services/wdata-server/src/main/java/tech/wdata/datasource/` 下的 `DatasourceModels.java` 第 19 行、`DatasourceService.java` 第 116 与 416 行、`PgDatasourceConnector.java` 第 25 行；前端 `apps/web/src/lib/api/datasource.ts` 第 9 行与表单组件 `datasource-form.tsx` 第 39、218、222 行。迁移脚本是 `services/wdata-server/src/main/resources/db/migration/005-datasource.sql`。此外三个后端测试类（`DatasourceSnapshotPostgresTest.java` 第 189 行、`DatasourceServicePostgresTest.java` 第 409 行、`PgDatasourceConnectorLiveTest.java` 第 12 行）、模拟用例 `apps/web/e2e/datasource.spec.ts`（第 6 行）、WI17 的探针 `scripts/verify-datasource-association.mjs`（第 263 行）与 WI19 新增的普通成员套件 `apps/web/e2e/datasource-permissions.spec.ts`（第 199 行）里各有 1 行；行号是 2026-12-11 核查时的。
- 不带字面量、但同样只按 PostgreSQL 写的地方：
  - 迁移脚本：`datasource_type` 的检查约束只允许一个值（第 6 行）；连接配置的检查约束要求恰好是 dbname、sid、username、sslMode 四个键，Schema 非空，SSL 模式取三个值之一，且不允许其他键（25 至 37 行）；连接唯一索引由主机、端口、数据库名、Schema、账号组成（42 至 45 行）。
  - 服务：读取配置的四个键（`SOURCE_FIELDS`，`DatasourceService.java` 第 34 至 36 行），新增与修改时按同样四个键重建配置（117 至 118、156 至 158 行）；编辑时类型、数据库、Schema 不可改（371 至 374 行）；改主机、端口、账号、SSL 模式要重输口令（376 至 380 行）；校验要求数据库与 Schema 不超过 63 个字符、SSL 模式在三个值之内（415 至 424 行）。
  - 入参模型：类型是只匹配一个值的正则（`DatasourceModels.java` 第 19 行），Schema 必填（23 行），SSL 模式是三值正则（26 行）；返回给前端的数据源记录里也有 Schema 与 SSL 模式两个字段（34 至 37 行，字段在 35 行）。
  - 连接器：`PgDatasourceConnector` 是具体类，没有连接器接口，只有包内供测试注入的连接提供者接口（`PgDatasourceConnector.java` 第 41 至 44 行）；用 PostgreSQL 专用的数据源类建连接并设置 SSL 模式（`open` 方法，178 至 192 行）。
  - 前端：表单的类型下拉只有一个选项（`datasource-form.tsx` 第 215 至 223 行），默认端口 5432、Schema `public`、SSL 模式 `disable`（39 至 46 行），前端校验要求 Schema 非空（84 至 98 行）。

### 连接器的操作与约束

- 操作四项（`PgDatasourceConnector.java`）：测试（57 至 67 行）、Schema 列表（69 至 78 行）、表列表（80 至 100 行，只保留 TABLE 类型）、字段列表（102 至 143 行，主键取自 `getPrimaryKeys`）。三项元数据操作经 JDBC `DatabaseMetaData`；连接测试执行 `SELECT 1`（59 至 62 行）。
- 约束：只连允许名单里的宿主与端口（172 至 174 行，不在名单返回 403）；连接与数据源都设只读（151、185 行）；连接、套接字、登录、查询超时 3 至 5 秒，取消信号 2 秒（186 至 190 行）；并发许可 8 个，占满返回 503（32、147 至 149 行）；结果上限 5000、扫描上限 20000，超出返回 422（28 至 29、154 至 155 行）；驱动异常统一换成固定文案返回 502，避免泄露口令与地址（156 至 157 行）。
- 测试（`services/wdata-server/src/test/java/tech/wdata/datasource/`）：连接器单元测试不依赖环境；真实数据源的用例由环境变量 `WDATA_TEST_SOURCE_PASSWORD` 门控（`PgDatasourceConnectorLiveTest.java` 第 13 行）；带隔离库的用例由 `WDATA_TEST_DB_URL` 门控（`DatasourceSnapshotPostgresTest.java` 第 54 行、`DatasourceServicePostgresTest.java` 第 40 行）。
- 依赖：`services/wdata-server/pom.xml` 里唯一的数据源驱动是 PostgreSQL（22 行）；这个 pom 没有 Spotless 或 Checkstyle 门禁。

### 治理约束

- 自治策略把“数据源连接器”列在先有计划的外部集成里（`docs/context/ai-autonomy-policy.md` 第 73 行），验收要求集成契约的所有者文档、真实隔离实例上的契约测试，以及未知结果与重复请求的故障测试。
- 设计文档的范围一段写明 Doris 与其他类型尚未实现（`docs/design/datasource-management.md`）；模块边界把 datasource 包的职责记为 PostgreSQL 数据源管理（`docs/architecture/module-boundaries.md` 第 21 行）；集成约定里记着只读连接、允许名单、并发 8（`docs/architecture/integration-and-transaction-patterns.md` 第 12 行）与凭据只经环境注入（同文件第 39 行）。
- 需求文档对数据源的要求是保留条件字段、项目选择与连接测试，密钥改为受限保存、不复制明文凭据（`docs/requirements/qdata-capability-preservation.md` 第 79、90 行）；第 131 行记着 2026-12-02 官方下载页把 Doris 4.1.5 列为最新候选、整套版本组合未验证。
- 接入哪些源库由人决定：`docs/architecture/project-vision.md` 第 36 行，以及路线图的 WI20。
- 台账：`types.csv` 里 22 行未实现的类型常量都写着由 WI18 承接；`pages.csv` 有 15 行指向 WI18（第 8、11、16 至 20、23、34 至 38、41、52 行）。

## Doris 的接入事实

### 版本与镜像

- 官方下载页（https://doris.apache.org/download ）：4.1.5 标为 Latest，4.0.8 标为 Stable，维护分支是 4.1 与 4.0；二进制架构有 x64（avx2）、x64（no avx2）、ARM64。所有者暂定的候选 4.1.5 是最新线而不是稳定线；版本最终由 WI20 锁定。
- 官方 all-in-one 镜像（https://doris.apache.org/community/developer-guide/all-in-one-image ）：标签形态是 `apache/doris:all-in-one-<版本>`，另有 `-full` 变体；一个容器里是 1 个 FE 加 1 个 BE，官方称约 20 秒可用；示例命令（用的是 4.1.3）发布 9030、8030、8040 三个端口，并写明这个镜像是由官方的 FE、BE、Meta Service（`ms-<版本>`）三个组件镜像组装的；FE 堆默认 2048 MB，BE 侧 JVM 1024 MB，BE 内存上限 40%；默认账号是 root、口令为空；默认不持久化，容器删除后数据即消失。
- 内核参数：官方写明 `vm.max_map_count` 不是带命名空间的参数、容器内改不了，“所以这个镜像跳过了 start_be.sh 对它的检查”，只有处理较大量数据的测试才可能需要在宿主机上调高（建议值 2000000）。本机 Docker 虚拟机（OrbStack）里这个值是 262144（在允许的 PostgreSQL 容器里只读查询）。调查报告最初把它记成“宿主机必须先调到 2000000”，协调者重查官方页面后更正。
- 本机环境（只读查询）：Docker 虚拟机 8 核、16 GB、x86_64；本地没有 Doris 镜像；守护进程经 OrbStack 的代理访问外网、没有配置镜像加速地址；命令行直连 Docker Hub 与 Hub 接口都超时。2026-12-11 的核查经三个 Registry 镜像代理匿名探测 manifest，确认 `all-in-one-4.1.5`、`all-in-one-4.1.5-full`、`fe-4.1.5`、`be-4.1.5` 都存在（linux/amd64 与 linux/arm64；`all-in-one-4.1.5` 在三处的摘要一致），没有拉取任何层；本机直连 Docker Hub 仍然超时，镜像能否拉取要到执行时才知道。
- 分体的 FE、BE 镜像 `fe-4.1.5`、`be-4.1.5` 存在（同上探测）。

### 端口

来源：官方集群规划页（https://doris.apache.org/docs/3.x/install/preparation/cluster-planning ）。

| 组件 | 端口 | 默认值 | 用途 |
| --- | --- | --- | --- |
| FE | http_port | 8030 | FE 的 HTTP 服务 |
| FE | rpc_port | 9020 | Thrift 服务（BE 到 FE、FE 之间） |
| FE | query_port | 9030 | MySQL 协议查询端口 |
| FE | edit_log_port | 9010 | FE 之间的元数据日志 |
| BE | be_port | 9060 | Thrift 服务（接收 FE 请求） |
| BE | webserver_port | 8040 | BE 的 HTTP 服务 |
| BE | heartbeat_service_port | 9050 | 心跳服务 |
| BE | brpc_port | 8060 | BRPC（FE 与 BE、BE 之间） |

### JDBC 与元数据

- 官方 MySQL 协议页（https://doris.apache.org/zh-CN/docs/4.x/connection-integration/mysql-proto ）：Doris 在 9030 端口提供 MySQL 协议服务；兼容 MySQL 5.7 及以上客户端；Java 推荐 MySQL JDBC Connector 5.1.49 及以上；URL 参数示例含 `useSSL=false` 与 `allowPublicKeyRetrieval=true`（MySQL 8 驱动通常需要）；root 账号默认无口令。
- 主键：Doris 官方对 `information_schema.key_column_usage` 与 `information_schema.statistics` 的系统表页都写明“仅为兼容 MySQL 行为而设，恒为空”（引号里是译文；4.x 的页面：https://doris.apache.org/docs/4.x/admin-manual/system-tables/information_schema/key_column_usage/ 与 https://doris.apache.org/docs/4.x/admin-manual/system-tables/information_schema/statistics/ ）。MySQL 驱动的 `getPrimaryKeys` 不查 `key_column_usage`：本机 Maven 仓库里 Connector/J 5.1.47 的源码发的是 `SHOW KEYS`，开启 `useInformationSchema` 时查 `information_schema.statistics`（后一点来自核查者对五个版本的只读检查，qData 用的 8.0.33 不在其中）。所以按官方文档，开启 `useInformationSchema` 的路径预计取不到结果，默认的 `SHOW KEYS` 路径在 Doris 上的返回没有核实。另外官方仓库的 PR #66732（https://github.com/apache/doris/pull/66732 ）已于 2026-08-14 合入 master，说明里写的是两件事：`information_schema` 里的 `statistics`、`key_column_usage`、`table_constraints` 三张表此后无条件返回数据（此前恒为空）；`SHOW KEYS` 与 `SHOW INDEX` 只在打开新增的会话变量 `enable_mysql_compatible_index_metadata`（默认关闭）时才变成 MySQL 兼容的输出，默认输出不变。它是否包含在 4.1.5 里没有核实。qData 的做法是不走 JDBC，看建表语句。
- 只读账号：官方权限里有 `SELECT_PRIV`（库表读）、`SHOW_VIEW_PRIV`（查看视图定义）、`ADMIN_PRIV`、`GRANT_PRIV` 等（https://doris.apache.org/docs/3.x/sql-manual/sql-statements/account-management/GRANT-TO ）；旧写法 `READ_ONLY` 会被转换成 `SELECT_PRIV`；授权写法示意如 `GRANT SELECT_PRIV ON ctl1.db1.* TO 'user'@'%'`；页面上的原例是 `GRANT SELECT_PRIV, ALTER_PRIV, LOAD_PRIV ON ctl1.db1.tbl1 TO 'jack'@'192.8.%';`。
- 没有核实的：`getPrimaryKeys` 在真实 Doris 4.1.5 上各条路径的返回（默认的 `SHOW KEYS`、开启 `useInformationSchema`、会话变量 `enable_mysql_compatible_index_metadata`），4.1.5 是否包含 PR #66732，Connector/J 的 `getSchemas` 与 `getTables` 在 Doris 上的确切返回（把 Database 对应到 Schema 之后各级下拉怎么对应）、AGGREGATE 与 DUPLICATE 模型的键如何界定、读视图定义是否需要 `SHOW_VIEW_PRIV`、只读账号在 4.1.5 上的实际可见范围。这些要在真实实例上验证后才能定设计。

## 需要所有者裁定的事项

### WI18 的类型范围

路线图上 WI18 的标题是“以真实隔离 Doris 验证连接、权限和元数据，并接入 Doris 及其他数据源类型”，台账把 22 个未实现的类型常量与 15 行页面行为都挂在它名下。按“一个工作项不跨多份计划”的规则，22 个类型做不完一个工作项；而哪些源库类型真的要接入，是 WI20 的人工决策。三个取舍：

- **方案甲，WI18 只做 Doris，连接器改成按类型分派的结构。** 内容：引入连接器接口与按类型的选择，PostgreSQL 迁到这个结构下，新增 Doris 一种类型（MySQL 协议与驱动、主键取法、没有 Schema 一层的建模），在真实隔离 Doris 上验证连接、权限与元数据；其余 21 个类型不在 WI18 内——路线图新立一个排在 WI20 之后的后续工作项，台账里相应的行改指向它，等 WI20 定了接入哪些源库再决定做哪些。连带处置：路线图改写 WI18 一行、新增一行；qData 里本来就走不通的 5 个类型（FTP、HDFS、Hive、Phoenix、OSS）与只能测连接的 Kafka 在后续工作项里由所有者决定是按有意不同结案还是实现，WI18 不动它们的状态。理由：Doris 是近期唯一确定要用的新类型（WI21 的批任务以它为目标）；不为尚未决定要接的类型提前投入；符合所有者“当前以实际功能开发为主”的优先级。后果：WI20 之前工作台只有 PostgreSQL 与 Doris 两种类型。
- **方案乙，WI18 做 Doris 与 MySQL。** 两者同走 MySQL 协议、同一个驱动；MySQL 的元数据按驱动的通用行为应当能经 JDBC 接口原样读到（含主键），这一点没有在仓库里验证。增量主要是一份真实 MySQL 实例的隔离验证，那需要再授权一个本机的 MySQL 容器。其余同方案甲。适合已经确定要接 MySQL 源库的情况。
- **方案丙，WI18 扩成 qData 能用的关系型类型全部。** MySQL、MariaDB、Oracle、SQL Server（两版）、达梦、金仓：每种各有驱动依赖（Oracle 驱动的许可、达梦与金仓驱动的取得方式都要核对）与各自的真实实例验证环境，要拆成多个工作项依次做，且多数类型在 WI20 定源库之前可能用不上。

推荐方案甲。若已确定近期要接 MySQL 源库，选方案乙。

### 实例的形态（协调者的拟定做法，供否决）

所有者已授权在本机 Docker 里启动隔离的 Doris（FE 与 BE），版本暂取 4.1.5，只用于隔离验证，验证完停止并删除。拟定做法：用官方 all-in-one 镜像起一个容器（里面是 1 个 FE 加 1 个 BE），只把 9030 端口发布到本机回环地址，不挂载卷；不改 Docker 虚拟机的内核参数，按现状启动。遇到下列情况就停下来请示：镜像拉不下来（本机直连 Docker Hub 超时）；BE 因 `vm.max_map_count` 起不来；需要分体的 FE、BE 两个容器。

## 对路线图的影响

WI18 的标题与台账指向需要按所有者的选择改写；方案甲与方案乙都要新增一个后续工作项（排在 WI20 之后，因为依赖它定下的源库范围）。改写路线图由所有者确认。

## 未确定的事项

- 运行态全部未验证：镜像拉取、启动耗时、`vm.max_map_count` 是否影响元数据量很小的验证、只读账号的可见范围、各级元数据在 JDBC 接口上的返回形状。
- `all-in-one-4.1.5` 等标签的存在已由镜像代理的 manifest 探测确认，但 Docker Hub 自己的页面在本机打不开，镜像也还没有实际拉取过。
- Doris 4.1.x 各版本的兼容性变更没有逐条读；4.1.5 是最新线而不是稳定线（稳定线是 4.0.8）。
- qData 的 PostgreSQL 方言登记了，但快照里没有 PostgreSQL 驱动依赖，它运行时如何连通静态看不出来；这不影响 w-data，只说明 qData 的类型清单不能当作“都能用”。
- 官方仓库议题 apache/doris#31206 报告过驱动在 Doris 上找不到主键；对应的 PR #66732 已于 2026-08-14 合入 master，4.1.5 是否包含没有核实。
- MySQL 驱动加入 w-data 的许可与声明（`THIRD_PARTY_NOTICES.md`）要在计划里核对。

## 相关文件

- `docs/roadmaps/qdata-migration-roadmap.md`（M4-WI18、M4-WI20）
- `docs/references/qdata-1.6.9/ledgers/datasource/README.md`、同目录的 `types.csv` 与 `pages.csv`
- `docs/design/datasource-management.md`、`docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/context/ai-autonomy-policy.md`
- `docs/requirements/qdata-capability-preservation.md`、`docs/architecture/project-vision.md`
- `docs/analysis/2026-12-07-1040-datasource-import-export-and-task-reference.md`（数据源域的上一项对照）
