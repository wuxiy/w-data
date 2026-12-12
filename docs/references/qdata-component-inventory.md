# qData 底层组件清单

> 盘点日期：2026-12-01。
>
> 盘点对象：[qData 开源版 develop 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)，根 POM 声明版本 1.6.9。
>
> 本文是 1.6.9 历史盘点，不证明 1.6.11 组件或运行行为相同；新版固定源码与依赖声明见 [1.6.11 对照材料](qdata-1.6.11/README.md)。本文不决定升级目标，也不声称已在本机运行验证。版本是源码声明、镜像标签或文档版本，具体口径见各行。

## 一、先区分三个概念

1. **平台数据库**：保存 qData 系统、配置、业务元数据等；仓库提供 MySQL 和达梦两种方案。
2. **调度器数据库**：完整部署中 DolphinScheduler 使用独立的 PostgreSQL，不能据此说 qData 平台主库已支持 PostgreSQL。
3. **业务数仓/目标库**：由任务配置选择的外部数据源；qData 提供数仓分层、模型和发布管理，并未在本次 Compose 清单中固定内置一个默认物理数仓。

源码中模型物化按请求指定数据源生成并执行建表；数据库类型枚举包含 Doris、Hive、ClickHouse 等。**类型枚举表示存在适配入口，不代表每一种都已在开源版端到端验证。**[模型物化源码](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-module-dp/qdata-module-dp-biz/src/main/java/tech/qiantong/qdata/module/dp/service/model/impl/DpModelMaterializedServiceImpl.java) · [数据源类型](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/constants/DbType.java)

```text
qData 页面和服务
  ├─ 平台数据：MySQL 或 DM8；缓存 Redis；消息 RabbitMQ
  ├─ 本地调度：Quartz → DataX → 所选源库 / 目标库
  ├─ 工作流调度：DolphinScheduler → Spark → 所选源库 / 目标库
  │                    ├─ 调度元数据库 PostgreSQL
  │                    └─ 协调 ZooKeeper
  ├─ 文件与计算设施：HDFS / YARN（Hadoop）
  └─ 质量错误明细 MongoDB；血缘能力 Neo4j；文件预览 kkFileView
```

该图只表示已发现的主要用途；各模式是否启动以及服务是否真实可用仍需实测。

## 二、数据库、缓存与消息

| 组件 | 源码/配置中的版本 | 主要用途 | 范围或边界 |
| --- | --- | --- | --- |
| MySQL | 镜像标签 `8.0` | qData 平台业务数据与配置 | MySQL 部署方案；镜像只固定到 8.0，实际补丁版本及 digest 未知。 |
| 达梦 DM8 | 镜像标签 `mixed` | qData 平台业务数据库 | DM 部署方案，与 MySQL 主库方案二选一；精确版本未知。 |
| PostgreSQL | 镜像标签 `15.2.0` | DolphinScheduler 自身数据库 | 完整/本地源码模式；不是 qData 主库兼容性证据。 |
| Redis | 镜像标签 `6-alpine` | 缓存、会话及部分任务增量游标 | 轻量与完整 Compose 均配置；实际补丁版本未知。 |
| RabbitMQ | 镜像标签 `3.12-management` | 应用和任务消息；Spark 任务日志等 | 轻量与完整 Compose 均配置；标签未固定补丁版本。 |
| MongoDB | 镜像标签 `4.4` | 数据质量错误明细 | 轻量与完整 Compose 均配置；质量服务的 Compose 健康依赖包含 MongoDB。源码中也有条件启用配置，不能泛化为所有自定义部署必需。 |
| Neo4j | 镜像标签 `4.4.40` | 表、任务与数据血缘 | 轻量与完整 Compose 均配置；实际业务使用取决于对应模块和配置。 |

来源：[基础设施 Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-base-mysql.yml) · [qData 服务依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-qdata-mysql.yml) · [调度组件 Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-dolphinscheduler.yml) · [质量明细写入](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/service/quality/impl/RuleExecutorTask.java)

## 三、调度、集成与计算

| 组件 | 源码/配置中的版本 | 主要用途 | 范围或边界 |
| --- | --- | --- | --- |
| Quartz | POM 未显式固定；按 Spring Boot 2.5.15 BOM 推定 `2.3.2`，实际解析待核对 | 内嵌轻量调度、本地任务 | 数据集成新增页默认选择 Quartz + DataX；不是独立调度服务器。 |
| DolphinScheduler | Compose 使用 `DS_TAG=latest`，实际镜像版本未知；官方手工部署文档示例为 `3.2.2` | 工作流编排和任务调度 | `all/local` 配置包含 API、Alert、Master、Worker；不能把文档版本当作容器实际版本。 |
| DataX | 未在源码固定运行包版本；需 Python 3 | 本地离线数据同步与基础清洗 | 当前源码有本地执行器及插件配置，原部署包中的实际 DataX 版本和插件需另行核对。 |
| Spark | Compose 镜像 `3.5.6`；根 POM Java 依赖 `3.4.4` | 分布式批处理/ETL | `all/local` 配置启动；镜像运行版本与客户端编译依赖不一致，不能合并为一个数字。 |
| Hadoop / HDFS / YARN | Compose 镜像 `3.3.6`；根 POM Java 依赖 `3.0.0` | HDFS 存储与 YARN 资源管理 | Compose 列出 NameNode、DataNode、ResourceManager、NodeManager；这些服务均属于 `light/all/local`。 |
| ZooKeeper | Compose 镜像 `3.7.1` | DolphinScheduler 协调 | `all/local` 配置包含；轻量 profile 不包含该服务。 |
| Flink | 文件树出现 `flink-1.17.2放这里` 占位名称，未证明运行版本 | 部分实时计算、Flink SQL/CDC 相关适配 | 有相关配置和源码；数据集成新增页禁用 Flink，未在已检查 Compose 中发现独立 Flink 服务。 |
| SeaTunnel | 未找到可核实的既有运行版本 | README 描述为同步引擎 | 固定提交文件树无相关名称，代码索引除 README 外未发现集成；并未证明发行包中不存在，需取得对应包再确认。 |
| Python | 官方源码启动指南要求 `3.x`，精确版本未固定 | 启动 DataX | 属于 DataX 执行环境。 |

来源：[Quartz POM](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-quartz/pom.xml) · [Spring Boot 2.5.15 BOM](https://central.sonatype.com/artifact/org.springframework.boot/spring-boot-dependencies/2.5.15) · [Spark Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-spark.yml) · [Hadoop Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-hadoop.yml) · [DolphinScheduler 官方部署说明](https://docs.qdata.tech/qData/deploy/manual-deployment/scheduler-deployment.html) · [Flink 选项源码](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/views/dpp/task/integratioTask/add/add.vue#L191)

## 四、应用服务与运行框架

| 组件 | 源码声明或构建配置 | 说明 |
| --- | --- | --- |
| qData 主服务 | qData `1.6.9`；Java `8`；Spring Boot `2.5.15` | 主服务镜像 Dockerfile 使用 Temurin 8 JRE。 |
| qData 质量服务 | qData `1.6.9`；Java `8`；Spring Boot 插件 `2.5.15` | 独立服务；Dockerfile 使用 Temurin 8 JRE。 |
| qData AI 服务 | qData `1.6.9`；Java `17`；Spring Boot `3.5.8` | 独立服务；Dockerfile 使用 Temurin 17 JRE，不能与主服务笼统视为同一运行基线。 |
| Spring Framework / Security | 主根 POM 分别声明 `5.3.33` / `5.7.12` | 主应用框架与认证；AI 服务另有独立声明，实际依赖以解析结果为准。 |
| MyBatis-Plus | 主应用不同模块分别声明 `3.5.2`、`3.5.3`；AI POM 属性为 `3.5.15` | 是依赖声明，实际各服务生效版本需 Maven 依赖树确认。 |
| Dynamic Datasource | 主应用模块声明 `4.3.0` | 多数据源适配。 |
| Druid | 主根 POM 声明 `1.2.23`；AI POM 属性为 `1.2.27` | 数据库连接池；以服务实际依赖解析结果为准。 |
| Quartz | 同第三节，BOM 推定 `2.3.2` | Java 库，与独立的 DolphinScheduler 区分。 |
| Spring AI / Spring AI Alibaba | AI POM 声明 `1.1.0` / `1.1.2.2` | AI 服务依赖；实际模型服务需另行配置。 |
| Vue / Element Plus / Vite | `^3.5.21` / `2.7.6` / `5.3.2` | qData 现有前端；未发现前端 lock 文件，Vue 范围不等于实际安装的精确版本。 |
| Nginx | Compose 镜像标签 `1.24.0` | 前端静态资源及入口；`light/all`。 |
| kkFileView | Compose 镜像标签 `latest` | 文件预览；实际版本未固定，`light/all`。 |
| Node.js / Maven | 官方源码启动文档分别要求 `18+` / `3.6+` | 开发/构建工具，区别于运行容器；以实际锁定工具链为准。 |

来源：[qData 根 POM](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/pom.xml) · [AI POM](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-service-ai/pom.xml) · [主服务通用依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-common/pom.xml) · [MyBatis 依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-mybatis/pom.xml) · [前端依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/package.json) · [源码启动文档](https://docs.qdata.tech/qData/deploy/build-from-source.html)

## 五、数据库驱动与外部集成

这些是源码中的客户端或适配能力，不代表 qData 默认会部署对应服务。使用哪些源/目标库，需按实际任务选择：

| 集成对象 | 已发现的声明 | 说明 |
| --- | --- | --- |
| MySQL JDBC | `8.0.33` | MySQL 驱动，与 MySQL 服务端版本分开核对。 |
| 达梦 JDBC | `8.1.3.62` | 达梦驱动声明，与 DM8 服务端版本分开核对。 |
| Oracle JDBC | `21.1.0.0` | 外部数据源驱动声明。 |
| Kingbase JDBC | `8.6.0` | 外部数据源驱动声明。 |
| SQL Server JDBC | `12.10.1.jre8` | 外部数据源驱动声明。 |
| Kafka | Java client `3.0.0` | 客户端依赖；未据此认定 Compose 默认部署 Kafka。 |
| Elasticsearch | Java REST client `7.14.0` | 客户端依赖；未据此认定 Compose 默认部署 Elasticsearch。 |
| 文件存储 | x-file-storage `2.2.1`；阿里云 OSS SDK `3.16.1` | 文件能力及可选云对象存储适配，是否启用看配置。 |
| AI 与向量服务 | 声明 OpenAI、Ollama、DashScope、Weaviate 等集成依赖 | 是否连接外部模型/向量服务取决于配置；源码依赖不代表已部署这些服务。 |
| 外部数仓/分析库 | 类型枚举包含 Doris、Hive、ClickHouse 等 | 版本由实际连接的数据源决定；本次 Compose 未发现默认部署 Doris/Hive 的镜像。 |

来源：[数据库驱动 POM](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-mybatis/pom.xml) · [通用客户端依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-common/pom.xml) · [文件存储依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-framework/qdata-file/pom.xml) · [AI 集成依赖](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-service-ai/qdata-ai-core/pom.xml)

## 六、部署模式对照

这是固定提交中 Compose 的**配置集合**，不等于经裁剪验证的最小依赖：

| 模式 | Compose 配置启动的主要组件 |
| --- | --- |
| `light` | qData 主服务、质量服务、AI 服务；MySQL 或 DM8；Redis、RabbitMQ、MongoDB、Neo4j、Nginx、kkFileView；Hadoop 的 HDFS/YARN 服务。 |
| `all` | `light` 中的上述组件，加上 DolphinScheduler、其 PostgreSQL 和 ZooKeeper、Spark。 |
| `local` | 面向本地源码启动的相关基础组件，包含 DolphinScheduler、其 PostgreSQL/ZooKeeper、Spark 和 Hadoop；服务组成以各 Compose 的 profile 为准。 |
| `demo` | 额外示例数据源，不等同于平台主库。Compose 中名为 `mysql57` 的示例服务引用 `mysql:8.0` 镜像，不能按服务名推断为 MySQL 5.7。 |

源码和文档存在差异：README 提到轻量默认 SeaTunnel/Zeta 和 DolphinScheduler Standalone，而固定提交 Compose 的 `light` 未配置二者，却包含 Hadoop。请以实际准备部署的版本、镜像 digest、运行包和任务配置再次核实；不能仅凭 README 或 `latest` 决定当前运行版本。[MySQL Compose 入口](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-mysql.yml) · [Hadoop Compose](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/docker/docker-compose-hadoop.yml) · [README](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/README.zh-CN.md)

## 七、当前无法确认的事项

- DolphinScheduler `latest`、DataX 运行包、Flink、kkFileView、DM8 `mixed` 的确切运行版本。
- qData 官方完整部署包是否另含 SeaTunnel、私有驱动或已修改的调度器及其具体版本。
- MyBatis 等 Maven 冲突的最终解析结果，以及前端没有 lock 文件时实际安装的版本。
- 具体接入哪些业务数据库/数据仓库，以及各连接器的可用性。
- 本次没有启动容器、运行 Maven 依赖树、访问部署包或执行任务；以上清单是源码与文档盘点，不是运行验证结果。
