# qData 1.6.9 到 1.6.11 跨域版本差异记录

编写时间：2026-12-16 15:38（CST）；执行者：`s-wi52-exec-03`（M10-WI52 Phase 5）。本文比较两个固定快照的已提交对象：旧版 qData 1.6.9 为提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`（本机只读快照 `/Users/wuxi/workspace/w-project/upstreams/qdata`），新版 qData 1.6.11 为提交 `389fd38ba9356273d38a95f09754611a4df77419`（本机只读快照 `/private/tmp/wdata-qdata-v1611`）。比较只使用只读 Git 命令，不运行、构建或修改 qData；静态观察不代表运行行为等价，也不构成迁移裁定。

## 范围与方法

- 快照身份（执行前核对，两个快照的 `git --no-optional-locks -C <目录> status --porcelain` 均为空）：
  - `git -C /Users/wuxi/workspace/w-project/upstreams/qdata rev-parse HEAD` 输出 `5a455b421e07c1ac567930b6e7547e3f4c110e23`。
  - `git -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD` 输出 `389fd38ba9356273d38a95f09754611a4df77419`。
- 读取方式：两个快照都是 `--depth 1` 浅克隆，只读取各自 HEAD 的已提交对象。旧版用 `git --no-optional-locks -C /Users/wuxi/workspace/w-project/upstreams/qdata show HEAD:<快照内路径>`，新版用 `git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 show HEAD:<快照内路径>`；清单比对分别使用各自快照的 tree 对象与 blob sha。没有在快照内运行脚本、解释器或写入文件。
- 清单口径（`docs/references/qdata-1.6.11/README.md` 第 12 至 14 行）：`qdata-1.6.11-tree-diff.csv` 按 `diff.mjs` 枚举两个提交的 tree 中文件对象变化（modified / added / deleted 与 category），是文件对象变化的枚举，不代表行为变化或等价性结论；`qdata-1.6.11-content-diff.csv` 按 `content-diff.py` 先检查 tree 清单，再取两个 blob 的最长逐字节相同行后缀：`prefix-only` 仅表示差异被限制在旧文件前 30 行和新文件前 36 行，`other-text` 表示需要继续逐项审阅，新增文件单列。文件开头变化不能自动认定为版权变更，公共后缀相同也不能证明依赖或运行行为等价。
- 计数复核命令（在仓库根执行）与输出：

```sh
python3 - <<'PY'
import csv, collections
for name, field in [('tree', 'change'), ('content', 'content_change')]:
    rows = list(csv.DictReader(open(f'docs/references/qdata-1.6.11/qdata-1.6.11-{name}-diff.csv', encoding='utf-8')))
    print(name, len(rows), dict(collections.Counter(r[field] for r in rows)), dict(collections.Counter(r['category'] for r in rows)))
PY
```

```text
tree 3283 {'modified': 3282, 'added': 1} {'source-or-other': 3151, 'sql': 89, 'dependency': 43}
content 3283 {'prefix-only': 3225, 'other-text': 57, 'added': 1} {'source-or-other': 3151, 'sql': 89, 'dependency': 43}
```

由此确认：`other-text` 57、新增 1、`prefix-only` 3225、依赖类 43、SQL 类 89，与计划 `## Current Baseline` 的数字一致。逐文件清单命令为：

```sh
python3 - <<'PY'
import csv
for r in csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv', encoding='utf-8')):
    if r['content_change'] in ('other-text', 'added'):
        print(r['content_change'], r['path'], sep='\t')
PY
```

- 域归属沿用 `docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv` 与 `docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv` 所用的八个业务域口径（需要时连同模块名说明）。w-data 已交付范围为 ContiNew 基础管理底座、项目管理与 PostgreSQL / Doris 数据源管理；本记录涉及的 qData 上游文件都不在 w-data 已交付源码内，因此「是否触及 w-data 已有裁定或已交付行为」按这些文件与 w-data 的 owner doc、裁定和数据源域台账的静态关系判断，不把上游改动当成 w-data 行为变化。

## `other-text` 的 57 个文件与新增的 1 个文件

`dpp-messages*.properties` 与 `quality-messages*.properties` 两类属性文件只新增本地化键；其余 `other-text` 文件的文件头许可注释同时由旧版文本改写为新版文本。表中「变化要点」只写许可头以外的差异。新增的 `QualitySelectSql.java` 以 `package` 声明开头、没有许可头，`docs/references/qdata-1.6.11/qdata-1.6.11-license-sources.md` 第 10 行已记录它是头注统计中唯一未命中的 Java 文件。逐文件比较命令为对每一行路径分别执行上文两条 `git show HEAD:<路径>`，按行差异核对。

### 公共方言与框架接口（系统与公共能力）

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/DbDialect.java` | 新增默认方法 `usesCatalogForTableNamespace`、`metadataSchema`、`quoteIdentifier`、`supportsBracketQuotedIdentifiers`、`quoteNamespace`；`metadataSchema` 在 catalog 模式返回空值否则取连接 schema，`quoteIdentifier` 用 JDBC 引用符并转义。 | 不触及已交付行为或既有裁定；w-data 使用自有连接器，`dependency-review.md` 已有公共方言静态对照，运行等价未验证。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/DialectFactory.java` | 新增 `quoteNamespace(DbType, name)`：取方言并委托其 `quoteNamespace`，无匹配方言时原样返回。 | 不触及已交付行为或既有裁定；对应 `dependency-review.md` 命名空间工厂行的静态调用记录，运行未验证。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/AbstractDbDialect.java` | 新增 `quoteHyphenatedNamespace(name, prefix, suffix)`：只对含连字符的非空名称加指定前后分隔符并转义结束符，空值和不含连字符的名称原样返回。 | 不触及已交付行为或既有裁定；对应 `dependency-review.md` 公共引用辅助行，特殊名称与驱动行为未验证。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/DM8Dialect.java` | 新增 `metadataSchema`（`dbName` 为空时取连接用户名）与 `quoteNamespace`（双引号、连字符），表名构造与查询 SQL 改用 `quoteNamespace` / `buildTableNameByDbType`。 | 不触及已交付行为或既有裁定；达梦不在所有者裁定的 PostgreSQL / Doris 迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/DorisDialect.java` | 新增 `usesCatalogForTableNamespace=true`、`metadataSchema`、`quoteNamespace`（反引号、连字符）与 `getTableName` 委托 `buildTableNameByDbType`，表名与查询 SQL 统一引用处理。 | 不触及已交付行为或既有裁定；w-data Doris 连接器自有，`dependency-review.md` PostgreSQL / Doris 变化行只记录静态差异，未做运行等价结论。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/Kingbase8Dialect.java` | 新增 `metadataSchema`（`sid` 优先，否则连接 schema），表名构造与查询 SQL 使用 `quoteNamespace`。 | 不触及已交付行为或既有裁定；人大金仓不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/MySqlDialect.java` | 新增 `usesCatalogForTableNamespace=true`、`metadataSchema`、`quoteNamespace`（反引号转义），表名与查询 SQL 改用引用处理。 | 不触及已交付行为或既有裁定；MySQL 类型不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/Oracle12cDialect.java` | 表名构造、`buildTableNameByDbType` 与查询 SQL 改用 `quoteNamespace`。 | 不触及已交付行为或既有裁定；Oracle 不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/OracleDialect.java` | 新增 `metadataSchema`，表名构造与查询 SQL 改用 `quoteNamespace`。 | 不触及已交付行为或既有裁定；Oracle 不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/PostgreDialect.java` | 新增 `metadataSchema`（`sid` 优先，否则 `connection.getSchema()`），表名构造、`getTableName` 与查询 SQL 改用 `quoteNamespace`。 | 不触及已交付行为或既有裁定；w-data PostgreSQL 连接器自有，`dependency-review.md` 记录静态差异，运行行为未验证。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/SQLServer2008Dialect.java` | 新增 `metadataSchema`、`quoteNamespace`（方括号、连字符）、`buildTableNameByDbType` 与 `getTableName`，查询 SQL 走统一表名方法。 | 不触及已交付行为或既有裁定；SQL Server 不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/SQLServerDialect.java` | 删除重复的 `buildQuerySqlFields` / `getTableName` 覆写与 `Collectors` 导入，改为继承 `SQLServer2008Dialect` 的实现。 | 不触及已交付行为或既有裁定；SQL Server 不在迁移范围内。 |
| `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/query/AbstractDbQueryFactory.java` | 写入表名分支加入 `SQL_SERVER2008` 条件，并用 `dbDialect.quoteNamespace` 处理库名与模式名。 | 不触及已交付行为或既有裁定；`dependency-review.md` 已有方言派发与命名空间工厂静态记录，运行未验证。 |

### 研发执行与任务（数据研发与集成）

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-executor-etl/src/main/java/tech/qiantong/qdata/spark/etl/utils/db/DBUtils.java` | 复用 `DbType` 解析，替代原 Kingbase / SQL Server 拼接分支；新增 `getTableReference` 统一经 `DialectFactory.quoteNamespace` 生成带库 / 模式名的表引用。 | 不触及已交付行为或既有裁定；w-data 无旧引擎任务执行，`dependency-review.md` 命名空间工厂行已有 DBUtils 静态引用，运行未验证。 |
| `qdata-executor-etl/src/main/java/tech/qiantong/qdata/spark/etl/writer/DBWriter.java` | 写入表引用按 writer 类型与连字符条件调用 `DBUtils.getTableReference`；临时表删除使用实际 `writerOptions` 的 `dbtable`；列元数据改为取返回列集合。 | 不触及已交付行为或既有裁定；旧引擎任务配置只作历史快照，待 WI40 核对。 |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/service/etl/impl/DppEtlTaskInstanceServiceImpl.java` | 任务实例执行前校验 `attProjectApi.hasCurrentUserProjectAccess(projectId)`，不存在或无权时返回未找到提示。 | 不触及已交付行为或既有裁定；w-data 批任务未实现，项目访问语义随 WI40 / WI38 核对。 |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/service/etl/impl/DppEtlTaskServiceImpl.java` | 创建 / 保存任务的两条路径把本地多表写入包入 `try`，失败时调用 DS `deleteTask` 删除刚创建的进程定义后再抛出，清理失败记日志；启动任务校验当前用户项目访问；调度保存的 cron 经 `TaskConverter.resolveCrontab` 兜底。 | 不触及已交付行为或既有裁定；旧任务执行与 DS / SeaTunnel 配置语义不自动等价，待 WI40 核对。 |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/utils/TaskConverter.java` | 新增空 cron 兜底常量 `DEFAULT_CRONTAB`（每月 1 日 0 点）与 `resolveCrontab`，调度保存不再直接传空字符串。 | 不触及已交付行为或既有裁定；随 WI40 核对调度字段语义。 |

### 项目服务（基础管理）

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-module-att/qdata-module-att-api/src/main/java/tech/qiantong/qdata/module/att/api/project/IAttProjectApi.java` | 接口新增 `boolean hasCurrentUserProjectAccess(Long projectId)`。 | 不触及数据源已交付行为或既有裁定；数据源服务调用 `getAttProjectPage` 而非该方法（`dependency-review.md` 项目及权限行），基础管理台账 WI38 与调用方 WI40 / WI44 接续。 |
| `qdata-module-att/qdata-module-att-biz/src/main/java/tech/qiantong/qdata/module/att/service/project/impl/IAttProjectServiceImpl.java` | 实现 `hasCurrentUserProjectAccess`：未登录或项目为空返回 false；非管理员须是项目成员，管理员跳过成员关系；目标项目须存在且非管理员须为有效状态。 | 不触及数据源已交付行为或既有裁定；w-data 自有 `ProjectAccess`，项目访问语义待 WI38 / WI40 / WI44 核对。 |

### 质量服务、质量页面与新增文件（数据治理质量与元数据）

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/controller/admin/qa/DppQualityTaskEvaluateController.java` | 质量评测规则校验 / 验证数据 SQL 端点新增 `@PreAuthorize("@ss.hasPermi('da:dataSource:query')")` 权限要求。 | 不触及已交付行为或既有裁定；w-data 未实现质量评测，权限要求与端点差异由 WI42 记录。 |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/service/qa/impl/DppQualityTaskServiceImpl.java` | 调用质量服务的方法加入 `Accept-Language` 请求头、检查响应 `code` 并通过 `requireQualitySuccess` 将错误消息与代码转为 `ServiceException`；新增错误键 `dpp.quality.query.failed`。 | 不触及已交付行为或既有裁定；w-data 未实现质量域，质量服务交互待 WI42 逐项核对与运行验证。 |
| `qdata-module-dpp/qdata-module-dpp-biz/src/main/resources/i18n/dpp-messages.properties`、`qdata-module-dpp/qdata-module-dpp-biz/src/main/resources/i18n/dpp-messages_en_US.properties`、`qdata-module-dpp/qdata-module-dpp-biz/src/main/resources/i18n/dpp-messages_ja_JP.properties`、`qdata-module-dpp/qdata-module-dpp-biz/src/main/resources/i18n/dpp-messages_zh_CN.properties` | 同组各属性文件新增 `dpp.quality.query.failed` 的本地化提示（本行覆盖该组文件；共同点为该键）。 | 不触及已交付行为或既有裁定；仅质量查询失败提示，随 WI42 核对。 |
| `qdata-service-quality/docker/build.sh` | 镜像标签从 `1.6.9` 改为 `1.6.11`。 | 不触及已交付行为或既有裁定；w-data 不使用该镜像构建脚本。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/controller/quality/QualityTaskExecutorController.java` | 新增 `@ExceptionHandler(ServiceException.class)`，把带代码的业务异常转为 `AjaxResult.error(code, message)` 返回给 DPP 调用方。 | 不触及已交付行为或既有裁定；质量域未在 w-data 交付，待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/dal/dataobject/quality/ColumnExpression.java` | 引入 `QualitySelectSql.Parameters`，`toExpression(parameters)` 将条件值经 `Parameters.literal` 绑定；新增 `toExpressions(expressions, parameters)` 共用当前规则参数集。 | 不触及已交付行为或既有裁定；质量 SQL 生成变化待 WI42 运行验证。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/service/quality/impl/QualityTaskExecutorServiceImpl.java` | 任务执行按对象归属（datasource / task / tableName）校验并把失败记为规则失败；规则与实时数据查询改用 `QualitySelectSql.resolveRule` + `PreparedStatement` 参数绑定；问题数据修复路径重写，校验报表 / 规则 / 运行 / 对象一致性与可编辑列交集，拒绝 Doris 或无主键目标，用旧值条件在事务中仅更新一行并记录不含值的告警。 | 不触及已交付行为或既有裁定；质量执行与修复的行为差异待 WI42 逐项对照与运行验证。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/service/quality/impl/RuleExecutorTask.java` | 构造器接收 `DbQueryProperty`；执行前调用 `QualitySelectSql.resolveRule`，SQL 经 `Parameters.prepare` 绑定，日志改为占位标记而不是拼接 SQL。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/QualitySqlGenerator.java` | 保留无参数默认重载，新增接收 `QualitySelectSql.Parameters` 的参数化方法签名。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/CharacterValidationGenerator.java` | 各生成方法的签名透传 `Parameters`，并保留 `generateDataCheckSql` 的旧参数重载。 | 不触及已交付行为或既有裁定；质量 SQL 参数化待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/CommonGenerator.java` | `generateSql` / `generateDataSql` 接收 `Parameters` 并传给 `ColumnExpression.toExpressions`。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/CompositeUniquenessGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/DecimalPrecisionGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/EnumValidationGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/GroupFieldCompletenessGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/LengthValidationGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/NumericRangeValidationGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/enums/TimeOrderValidationGenerator.java` | 各生成方法接收 `Parameters` 并透传。 | 不触及已交付行为或既有裁定；待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/ComponentItem.java` | 默认生成方法整体接收 `Parameters` 并传给 `frag*` / `generateSql` / `generateDataSql`。 | 不触及已交付行为或既有裁定；质量 SQL 参数化待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/dialect/MySqlQuality.java` | `fragCharacter` 接收 `Parameters`，正则字面量改用 `Parameters.literal`。 | 不触及已交付行为或既有裁定；MySQL 质量 SQL 不在 w-data 支持范围，静态变化随 WI42 记录。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/dialect/Oracle12cQuality.java` | 多个生成方法接收 `Parameters`，正则 / 输入值等字面量改用 `Parameters.literal`。 | 不触及已交付行为或既有裁定；Oracle 质量 SQL 不在 w-data 支持范围，静态变化随 WI42 记录。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/dialect/OracleQuality.java` | 组合唯一性校验方法接收 `Parameters`。 | 不触及已交付行为或既有裁定；Oracle 质量 SQL 不在 w-data 支持范围，静态变化随 WI42 记录。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/dialect/QualityFragSql.java` | `fragCharacter` / `regex` / `fragEnum` / `fragDatetime` 接收 `Parameters`，正则、枚举 IN 列表与日期错误值改用 `Parameters.literal`，枚举列表改为去重后拼接参数占位。 | 不触及已交付行为或既有裁定；质量 SQL 参数化待 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/qualityDB/dialect/SQLServerQuality.java` | 多个生成方法接收 `Parameters`，PATINDEX / LIKE / 校验值改用 `Parameters.literal`，并修正标点替换字符串的引号写法。 | 不触及已交付行为或既有裁定；SQL Server 质量 SQL 不在 w-data 支持范围，静态变化随 WI42 记录。 |
| `qdata-service-quality/src/main/resources/i18n/quality-messages.properties`、`qdata-service-quality/src/main/resources/i18n/quality-messages_en_US.properties`、`qdata-service-quality/src/main/resources/i18n/quality-messages_ja_JP.properties`、`qdata-service-quality/src/main/resources/i18n/quality-messages_zh_CN.properties` | 同组各属性文件新增 `quality.error.validation.*` 本地化错误键（WHERE 语法 / 结构、表 / 列解析、WHERE 表范围、校验失败；本行覆盖该组文件）。 | 不触及已交付行为或既有裁定；本地化错误键随 WI42 核对。 |
| `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/QualitySelectSql.java`（新增文件） | 新增工具类（以 `package` 开头、无许可头）：解析并校验规则引用的表、列与 WHERE 条件结构（JSqlParser + 方言元数据），计算参数并生成 `PreparedStatement`；直接调用 `usesCatalogForTableNamespace`、`metadataSchema`、`quoteIdentifier`。 | 不触及 w-data 已交付行为或既有裁定；`dependency-review.md` 第 17 行的质量 SQL 静态引用据本项审阅改写，质量域逐项对照由 WI42 承接（数据服务侧调用方由 WI43 承接），运行行为未验证。 |
| `qdata-ui/src/views/da/asset/detail/table/preview.vue` | 动态表格列配置删除一处 `fit: false`，并将 `width: 230` 改为 `minWidth: 230`。 | 不触及已交付行为或既有裁定；资产预览页未在 w-data 交付，待 WI42 核对。 |
| `qdata-ui/src/views/da/quality/qualityTask/components/spotCheckResult.vue` | 打开对话框时增加加载中守卫并按加载结果决定是否显示；`loadData` 返回成功布尔、在 `finally` 复位加载状态、异常交给请求拦截器显示本地化失败原因；移除 `ElMessage` 导入。 | 不触及已交付行为或既有裁定；质量任务抽检结果组件未在 w-data 交付，待 WI42 核对。 |

### 数据服务

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-module-ds/qdata-module-ds-biz/src/main/java/tech/qiantong/qdata/module/ds/service/api/impl/ApiMappingEngine.java` | 表引用解析改用 `DbType` 枚举（增加 `SQL_SERVER2008` 分支），库名 / 模式名经 `DialectFactory.quoteNamespace` 引用。 | 不触及已交付行为或既有裁定；数据服务域未在 w-data 交付，待 WI43 对照与运行验证。 |
| `qdata-module-ds/qdata-module-ds-biz/src/main/java/tech/qiantong/qdata/module/ds/service/api/impl/DsApiServiceImpl.java` | SQL 解析前按数据源类型对 SQL Server / 2008 启用方括号引用选项；表引用解析同样使用 `DbType` 枚举与 `DialectFactory.quoteNamespace`。 | 不触及已交付行为或既有裁定；数据服务域未在 w-data 交付，待 WI43 对照与运行验证。 |

### 智能问数与部署脚本

| 文件（快照内相对路径） | 变化要点 | 是否触及 w-data 已有裁定或已交付行为 |
| --- | --- | --- |
| `qdata-service-ai/qdata-ai-core/src/main/java/tech/qiantong/qdata/ai/core/service/impl/DualServiceImpl.java` | `IAttProjectApi` 新接口方法在该 AI 服务实现中返回 `false`。 | 不触及已交付行为或既有裁定；智能问数未在 w-data 交付，项目访问语义待 WI44 / WI38 核对。 |
| `qdata-server/docker/build.sh` | 镜像标签从 `1.6.9` 改为 `1.6.11`。 | 不触及已交付行为或既有裁定；w-data 不使用该镜像构建脚本。 |

## `prefix-only` 的 3225 个文件抽样

`prefix-only` 只表示两个 blob 的公共后缀之前的差异被限制在旧文件前 30 行和新文件前 36 行（`docs/references/qdata-1.6.11/README.md` 第 14 行），不证明差异内容是许可头，也不证明行为等价。按计划只做有记录的抽样：以 `docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv` 的记录顺序为准，保留 `content-diff` 中 `content_change` 为 `prefix-only` 的记录后，每 25 条取第 1 条（1-based 位置 1、26、51、…、3201），共 3225 个中取 129 个样本。抽样与逐样本差异分类命令如下（只读两个快照的 HEAD 对象，不写文件）：

```bash
python3 - <<'PY'
import csv, subprocess, difflib, re, collections
OLD = '/Users/wuxi/workspace/w-project/upstreams/qdata'
NEW = '/private/tmp/wdata-qdata-v1611'
content = {r['path']: r for r in csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv', encoding='utf-8'))}
tree = list(csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv', encoding='utf-8')))
prefix_only = [r for r in tree if content.get(r['path'], {}).get('content_change') == 'prefix-only']
STRIDE = 25
samples = [prefix_only[i] for i in range(0, len(prefix_only), STRIDE)]
def show(repo, path):
    out = subprocess.run(['git', '--no-optional-locks', '-C', repo, 'show', f'HEAD:{path}'], capture_output=True, check=True).stdout
    return out.decode('utf-8-sig', errors='replace').splitlines()
kinds = collections.Counter()
names = []
for row in samples:
    c = content[row['path']]
    op, np = int(c['old_prefix_lines']), int(c['new_prefix_lines'])
    old, new = show(OLD, row['path'])[:op], show(NEW, row['path'])[:np]
    changed = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if tag != 'equal':
            changed += [l.strip() for l in old[i1:i2] + new[j1:j2] if l.strip()]
    if changed and all(re.search(r'qData-v1\.6\.(9|11)', l) for l in changed):
        kind = 'version-badge'
        names.append((row['path'], kind))
    elif changed and all(re.search(r'(Copyright|qData|LICENSE|Licen|Jiangsu|Apache|Business|Use,|subject to|requirements|logo|notices|attribution|modification|concealment|commercial|header notice|summary|rights|White-label|source code|derivative|policy\.html|This file|You may|For both|When reproducing|obtain|comply|See the LICENSE|separate|notice|shown|obligations|permission|laws|distributed)', l, re.I) or re.fullmatch(r'[#/*<!\->;\s"“”]+', l) for l in changed):
        kind = 'license-header-rewrite'
    else:
        kind = 'other'
        names.append((row['path'], kind))
    kinds[kind] += 1
print('prefix_only=', len(prefix_only), 'stride=', STRIDE, 'samples=', len(samples), 'positions=', '1..' + str((len(samples)-1)*STRIDE + 1))
print(dict(kinds))
print('prefix line pairs:', dict(collections.Counter((int(content[r['path']]['old_prefix_lines']), int(content[r['path']]['new_prefix_lines'])) for r in samples)))
print('non-license samples:', names)
PY
```

输出为：

```text
prefix_only= 3225 stride= 25 samples= 129 positions= 1..3201
{'version-badge': 1, 'license-header-rewrite': 128}
prefix line pairs: {(16, 22): 114, (17, 23): 9, (15, 21): 5, (7, 7): 1}
non-license samples: [('README.ja-JP.md', 'version-badge')]
```

抽样范围内的结论：129 个样本中，128 个样本的开头变化是许可头注释文本从旧版改写为新版（旧版版权与白标条款摘要改为新版“This file is part of qData.”声明及许可保留 / 商业授权说明，长度由旧版 16 / 17 / 15 行变为新版 22 / 23 / 21 行，具体行数对由脚本对每个样本的 `old_prefix_lines` / `new_prefix_lines` 比较），1 个样本 `README.ja-JP.md` 是第 7 行的版本徽章由 `qData-v1.6.9` 改为 `qData-v1.6.11`。样本中没有出现代码或逻辑行变化。该结论只覆盖这 129 个样本，不外推到全部 3225 个文件；未抽样的文件保持 `Deferred But Adjudicated` 的 watch-only residual。

## 依赖声明变化的 43 条

43 个依赖类文件全部为 `prefix-only`。分类命令与输出（在仓库根执行，按每个文件在 `content-diff` 中的前后缀边界比较变化行）：

```bash
python3 - <<'PY'
import csv, subprocess, difflib, re, collections
OLD = '/Users/wuxi/workspace/w-project/upstreams/qdata'
NEW = '/private/tmp/wdata-qdata-v1611'
rows = [r for r in csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv', encoding='utf-8')) if r['category'] == 'dependency']
def show(repo, path):
    out = subprocess.run(['git', '--no-optional-locks', '-C', repo, 'show', f'HEAD:{path}'], capture_output=True, check=True).stdout
    return out.decode('utf-8-sig', errors='replace').splitlines()
kinds = collections.Counter(); version_paths = []
for c in rows:
    path = c['path']
    op, np = int(c['old_prefix_lines']), int(c['new_prefix_lines'])
    old, new = show(OLD, path)[:op], show(NEW, path)[:np]
    changed = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if tag != 'equal':
            changed += [l.strip() for l in old[i1:i2] + new[j1:j2] if l.strip()]
    if any('qdata.version' in l or '"version"' in l for l in changed) and not any('Copyright' in l or 'Jiangsu' in l for l in changed):
        kind = 'version-string'; version_paths.append(path)
    elif all(re.search(r'(Copyright|qData|LICENSE|Licen|Jiangsu|Apache|Business|Use,|subject to|requirements|logo|notices|attribution|modification|concealment|commercial|header notice|summary|rights|White-label|source code|derivative|policy\.html|This file|You may|For both|When reproducing|obtain|comply|See the LICENSE|separate|notice|shown|obligations|permission|laws|distributed)', l, re.I) or re.fullmatch(r'[#/*<!\->;\s"“”]+', l) for l in changed):
        kind = 'license-header'
    else:
        kind = 'other'
    kinds[kind] += 1
print('dependency', len(rows), dict(kinds), version_paths)
PY
```

输出：

```text
dependency 43 {'version-string': 3, 'license-header': 40} ['pom.xml', 'qdata-service-ai/pom.xml', 'qdata-ui/package.json']
```

要点与所属的域：3 个文件改变的是项目版本标识——根 `pom.xml` 与 `qdata-service-ai/pom.xml` 的 `<qdata.version>` 属性以及 `qdata-ui/package.json` 的 `version` 均由 `1.6.9` 改为 `1.6.11`（覆盖根构建、AI 服务与前端构建）；其余 40 个 POM 只改写了文件头许可注释，没有改变任何 `<dependency>` 声明、依赖版本属性或构建逻辑。这些文件是各模块的构建描述，覆盖全部顶层模块、服务与前端，但没有域内依赖语义变化，不触及 w-data 已交付行为或既有裁定，也不形成需单独承接的功能差异。

## SQL 变化的 89 条

89 个 SQL 文件全部为 `prefix-only`，且全部只改写了文件头的 `--` 或 `*` 许可注释；没有任何 SQL 表结构、菜单种子、数据或升级语句的变化（部分文件的旧版许可证 URL 为 `https://community.qdata.tech/business/policy.html`，其余为 `https://docs.qdata.tech/business/policy.html`，新版本统一为 `https://docs.qdata.tech/business/policy.html`）。分类命令与输出：

```bash
python3 - <<'PY'
import csv, subprocess, difflib, re, collections
OLD = '/Users/wuxi/workspace/w-project/upstreams/qdata'
NEW = '/private/tmp/wdata-qdata-v1611'
rows = [r for r in csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv', encoding='utf-8')) if r['category'] == 'sql']
def show(repo, path):
    out = subprocess.run(['git', '--no-optional-locks', '-C', repo, 'show', f'HEAD:{path}'], capture_output=True, check=True).stdout
    return out.decode('utf-8-sig', errors='replace').splitlines()
kinds = collections.Counter()
for c in rows:
    path = c['path']; op, np = int(c['old_prefix_lines']), int(c['new_prefix_lines'])
    old, new = show(OLD, path)[:op], show(NEW, path)[:np]
    changed = []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if tag != 'equal':
            changed += [l.strip() for l in old[i1:i2] + new[j1:j2] if l.strip()]
    if changed and all(re.search(r'(Copyright|qData|LICENSE|Licen|Jiangsu|Apache|Business|Use,|subject to|requirements|logo|notices|attribution|modification|concealment|commercial|header notice|summary|rights|White-label|source code|derivative|policy\.html|This file|You may|For both|When reproducing|obtain|comply|See the LICENSE|separate|notice|shown|obligations|permission|laws|distributed)', l, re.I) or re.fullmatch(r'[#/*<!\->;\s"“”]+', l) for l in changed):
        kinds['license-header'] += 1
    else:
        kinds['other'] += 1
print('sql', len(rows), dict(kinds))
PY
```

```text
sql 89 {'license-header': 89}
```

分组计数命令与输出：

```bash
python3 - <<'PY'
import csv, collections
rows = [r for r in csv.DictReader(open('docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv', encoding='utf-8')) if r['category'] == 'sql']
def g(p):
    for x in ('sql/mysql/initialization/', 'sql/mysql/upgrade/', 'sql/dm/initialization/', 'sql/dm/upgrade/', 'docker/database/', 'docker/demo/', 'docker/dolphinscheduler/', 'sql/dolphinscheduler/'):
        if p.startswith(x): return x.rstrip('/')
    return 'other'
print(collections.Counter(g(r['path']) for r in rows), len(rows))
PY
```

```text
Counter({'sql/dm/initialization': 23, 'sql/mysql/initialization': 23, 'sql/dm/upgrade': 17, 'sql/mysql/upgrade': 17, 'docker/database': 4, 'docker/demo': 3, 'docker/dolphinscheduler': 1, 'sql/dolphinscheduler': 1}) 89
```

要点与所属的域：MySQL 23 个初始化脚本与 17 个升级脚本、达梦 23 个初始化脚本与 17 个升级脚本覆盖平台各业务域的初始化与既有版本升级（包括基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力）；`docker/database` 4 个与 `docker/demo` 3 个是容器初始化 / 演示数据脚本，`docker/dolphinscheduler` 1 个与 `sql/dolphinscheduler/upgrade` 1 个是 DolphinScheduler 相关脚本。它们对 w-data 的实际影响取决于各域台账对 SQL 基线本身的逐项对照，不因本次许可头改写而改变；不触及已交付行为或既有裁定，不形成未决项。

## 未决项与承接

1. **质量服务与质量页面整体**：新增 `QualitySelectSql.java`、质量 SQL 参数化与 WHERE / 表列校验、质量任务执行与问题数据修复路径、质量评测端点权限、错误本地化、`dpp-messages*.properties` / `quality-messages*.properties` 新键、资产预览与质量抽检页面两处变化均未在 w-data 实现，也没有运行验证。承接：WI42（数据治理、质量与元数据域对照台账）。
2. **研发执行与任务**：`DBUtils`、`DBWriter`、`DppEtlTaskInstanceServiceImpl`、`DppEtlTaskServiceImpl`、`TaskConverter` 以及 `AbstractDbQueryFactory` 的表引用 / 方言调用变化，需在目标域台账中核对，旧引擎配置与 DS / SeaTunnel 语义不自动等价。承接：WI40（数据研发与集成域对照台账）。
3. **基础管理项目访问方法**：`IAttProjectApi.hasCurrentUserProjectAccess` 与 `IAttProjectServiceImpl` 实现的成员 / 管理员 / 有效标志语义需确认。承接：WI38（基础管理域对照台账）；其在研发任务与 AI 服务中的调用行为分别随 WI40 与 WI44 核对。
4. **数据服务**：`ApiMappingEngine`、`DsApiServiceImpl` 的方言表引用与 SQL Server / 2008 方括号解析变化，以及数据服务侧对公共方言方法的调用与运行验证。承接：WI43（数据服务域对照台账）。
5. **公共方言与框架层**：`DbDialect` 新增默认方法、`DialectFactory.quoteNamespace`、`AbstractDbDialect.quoteHyphenatedNamespace`、各具体方言覆写、`SQLServerDialect` 继承简化，除 PostgreSQL / Doris 在数据源域台账的静态记录外，整体框架层对照与各类型行为未运行验证。承接：WI45（系统与公共能力域对照台账）。
6. **智能问数**：`DualServiceImpl` 为 `hasCurrentUserProjectAccess` 提供恒返回 `false` 的实现，及其对 AI 服务项目访问判断的影响。承接：WI44（智能问数域对照台账）。
7. **`qdata-ui/src/api/att/domain/domain.js` 的目录与 URL 归属事实**：文件内请求 URL 前缀全部为 `/mc/`，与所在 `api/att/` 目录及原候选域不符；Phase 4 已按请求路径的实际后端把候选域由基础管理更正为数据治理质量与元数据，依据见 `docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv` 对应行与 `docs/testing/2026/12-16.md` 的 Phase 4 节。实际后端归属与去留由 WI42 确认，本项不为此新增审阅工作。

未列出的差异（两组构建脚本的版本标签、40 个 POM 与 89 个 SQL 的许可头改写、依赖版本标识）仅是上游发布标识或许可文本，不需要 w-data 行为动作，也不作为未决项。
