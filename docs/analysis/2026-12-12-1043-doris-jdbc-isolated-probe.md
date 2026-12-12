# Doris JDBC 隔离探针

## 范围与环境

2026-12-12，在本机 OrbStack 的一次性容器中使用官方镜像 `apache/doris:all-in-one-4.1.5`，仅暴露本机回环端口，使用合成库、表、用户及数据。JDK 17、MySQL Connector/J 9.7.0；无真实业务数据。探针检查连接、表列映射、键模型及单表最小读取权限，不代表全版本兼容或迁移完成。

首次默认配置的容器中，BE 在 `disk_used_percentage` → `BlockFileCache` 后台监控路径发生浮点异常，容器退出，不能查询运行时版本或元数据。与 [Doris issue 65545](https://github.com/apache/doris/issues/65545) 所述 inode 统计为零触发除零的调用栈相似；本次未采集原容器的 inode 值，不能确认相同根因。[官方文档](https://doris.apache.org/docs/4.x/admin-manual/config/be-config/)说明 4.1.5 默认启用 BE file cache，[all-in-one 文档](https://doris.apache.org/community/developer-guide/all-in-one-image/)支持通过 `BE_CONFIG_EXTRA` 追加 BE 配置。第二个新容器设置 `enable_file_cache = false` 后运行；`SHOW BACKEND CONFIG` 确认该值为 false，`SHOW BACKENDS` 显示 Alive=true。该结果支持绕过缓存路径的方案，不证明具体除零原因。

## 实测

- `SHOW FRONTENDS` 报 `doris-4.1.5-release-917b20be838`。`SELECT VERSION()` 和 JDBC 产品版本均返回 MySQL 兼容版本 `5.7.99`，JDBC 产品名为 MySQL，不能以它识别 Doris 产品版本。
- 创建单副本、单桶的合成数据库和表；`UNIQUE KEY(id)` 表插入一行后 `SELECT COUNT(*)` 为 1。`SHOW CREATE TABLE` 确认该键模型和列定义。
- 默认 `databaseTerm=CATALOG` 下，`getCatalogs()` 返回合成库，`getSchemas()` 无行；`getTables()` 和 `getColumns()` 在 TABLE_CAT 返回库名，TABLE_SCHEM 为 null，三列的名称、类型、可空性及顺序符合定义。传入不存在的 schema 参数仍返回合成表，说明此配置下 schema 参数不能作为库过滤条件。
- `databaseTerm=SCHEMA` 下，`getSchemas()` 返回合成库，表元数据的 TABLE_CAT 为 `def`、TABLE_SCHEM 为库名；传入不存在的 schema 时未返回目标表。以上是该驱动版本和本次连接配置的观察。
- 对 `UNIQUE KEY`、`DUPLICATE KEY`、`AGGREGATE KEY` 三张合成表，`getPrimaryKeys()` 和 `getIndexInfo()` 均返回零行。Doris 的模型键不能因 JDBC 结果为空就判为不存在；本次未验证所有索引类型、约束或其他驱动版本。
- 仅在一张合成表授予 SELECT 的临时用户可以读取该表；读取另一张未授权表、对授权表 INSERT、建表均被拒绝。该用户通过 `getTables()` 只看到授权表。该结果仅覆盖本次权限与对象配置。

## 清理与限制

已删除实验用户和合成数据库。删除后 `SHOW GRANTS FOR` 报用户不存在，`SHOW DATABASES LIKE` 未返回合成库，BE 仍显示 Alive=true。容器保留由协调者清理。关闭 file cache 改变了实验配置，不能据此证明默认配置、外部 catalog、其他版本或生产环境可用；未对上游根因做调试器级确认。
