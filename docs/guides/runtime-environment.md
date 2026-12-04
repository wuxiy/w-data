# 运行环境与部署配置指南

本指南说明 w-data 独立身份服务（ContiNew Admin 适配副本）、业务服务（`wdata-server`）、React 工作台、PostgreSQL 集成测试、DolphinScheduler 项目关联及基础底座回归脚本的构建、运行与配置方式。

## 前置条件

准备 Java 17 及以上、Maven、Node 22、pnpm 12.9.1、PostgreSQL、Redis 和一个有权创建对象的 Admin 独立数据库账号。不要把密码写入仓库。

## 准备与启动独立身份服务（ContiNew Admin）

以下命令使用 `/scripts/prepare-continew-admin.sh` 从固定 Admin 提交生成**新的空目录**，依次重放 PostgreSQL 驱动、禁用生产环境 Snail Job、PostgreSQL MyBatis 方言和分页、公告通知方式查询、截断响应的日志保护补丁，最后复制 w-data 覆盖层；不会改动传入的 Admin 仓库（原 w-continew 工作区不作为写入目标）：

```bash
./scripts/prepare-continew-admin.sh \
  /path/to/w-continew/projects/continew-admin \
  /path/to/empty/continew-admin-wdata

cd /path/to/empty/continew-admin-wdata
mvn -pl :continew-server -am -Pfat-jar package
```

启动 Admin 时按其配置提供独立 PostgreSQL、Redis 和相应凭据，并设置：

```text
SPRING_DATASOURCE_URL=jdbc:postgresql://<host>:5432/<admin_db>?stringtype=unspecified
SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver
SPRING_DATASOURCE_USERNAME=<admin_db_user>
DB_PWD=<从安全渠道注入>
REDIS_HOST=<host>
REDIS_PORT=6379
REDIS_PWD=<从安全渠道注入>
SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml
SERVER_ADDRESS=127.0.0.1
```

注意事项：

- 必须指定 `SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml`；只运行上游默认入口不会应用 w-data 变更。
- 覆盖层的 PostgreSQL 入口包含上游 PostgreSQL 脚本、项目菜单种子和旧调度菜单停用变更；准备脚本还会设置 PostgreSQL 方言和分页类型。
- 固定 ID 与现有自定义菜单冲突时迁移会失败，应先解决冲突，不要覆盖已有菜单。
- 首次部署后，通过 Admin 的角色菜单管理为需要的角色授权项目菜单与按钮权限；新的权限不会自动授给普通角色。
- Admin 必须启用租户隔离，覆盖层对缺失租户、令牌租户与会话租户不一致的请求拒绝服务。

## 业务服务与工作台

### 业务服务（`wdata-server`）

预先创建独立业务 schema 与拥有该 schema 的业务账号，确保其不具备读取 Admin 用户表的权限。也可以为业务服务使用独立数据库。启动业务服务时设置：

```text
WDATA_DB_URL=jdbc:postgresql://<host>:5432/<business_db>?currentSchema=wdata
WDATA_DB_USER=<business_db_user>
WDATA_DB_PASSWORD=<从安全渠道注入>
WDATA_IDENTITY_BASE_URL=http://127.0.0.1:8000
WDATA_PORT=8100
WDATA_BIND_ADDRESS=127.0.0.1
```

业务服务默认只监听回环地址；跨容器或跨主机部署需按网络设计设置监听地址，并使用经过验证的 TLS 和可信服务地址。业务服务启动时由自己的 Liquibase 维护业务表；Admin 使用自己的迁移。构建及启动：

```bash
cd services/wdata-server
mvn verify
java -jar target/wdata-server-0.1.0-SNAPSHOT.jar
```

### React 工作台

以下命令在 `apps/web` 内执行，先确认 `pnpm --version` 输出 `12.9.1`（等于 `package.json` 的 `packageManager`）；版本要求与本机工具链的注意事项见 `docs/context/project-context.md`。

前端复制件的开发代理把 `/api/wdata/` 转发业务服务，把其他 `/api/` 请求转发 Admin。运行前按需设置 `VITE_WDATA_API_BASE_URL`、`VITE_API_BASE_URL`；生产构建默认使用同源 `/api`，反向代理应保持相同路由，并限制业务服务和身份服务的直接访问。如显式覆盖生产 API 地址，须确认目标属于自己的部署环境。

```bash
cd apps/web
pnpm install --frozen-lockfile
pnpm check
pnpm dev
```

项目状态失败回退的隔离浏览器回归测试为 `pnpm e2e:project`；浏览器按 Playwright 配置提供。

## PostgreSQL 集成测试

PostgreSQL 集成测试只在设置 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD` 后运行；测试库必须是已经执行本项目迁移的隔离库。未设置时该测试会跳过。

## DolphinScheduler 项目关联配置

DS 默认关闭；启用前配置以下环境变量：

- `WDATA_DS_ENABLED=true`
- `WDATA_DS_BASE_URL`（例如 `http://127.0.0.1:12345/dolphinscheduler`）
- `WDATA_DS_TARGET_ID`
- `WDATA_DS_TOKEN`

安全与标识约束：

- 令牌只通过运行环境安全注入，所用 DS 身份需要项目创建和查询权限。
- `TARGET_ID` 是稳定的 DS 实例标识，指向不同 DS 实例时必须使用不同值；不能更换 DS 地址却沿用同一标识。
- 关闭集成时项目仍可创建，关联状态保持“待关联”。

## 基础底座回归脚本

`/scripts/verify-continew-foundation.mjs`（只读回归脚本）和 `/scripts/verify-continew-notice.mjs`（公告回归脚本）可复用：

- 使用前提供隔离 Admin 的 `WDATA_ADMIN_URL`、测试管理员的 `WDATA_ADMIN_TOKEN` 和数字 `WDATA_ADMIN_TENANT_ID`。
- 公告脚本会创建并删除测试数据，还要求显式设置 `WDATA_CONFIRM_ISOLATED_TEST=1`。
- 不要对生产数据运行写入测试，也不要将令牌写入仓库。
