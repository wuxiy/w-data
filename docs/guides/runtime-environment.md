# 运行环境与部署配置指南

本指南说明 w-data 独立身份服务（ContiNew Admin 适配副本）、业务服务（`wdata-server`）、React 工作台、PostgreSQL 集成测试、DolphinScheduler 项目关联、基础底座回归脚本及消息 WebSocket 握手探针的构建、运行与配置方式。

## 前置条件

准备 JDK 17 及以上（构建 Admin 需要 JDK 21 及以上）、Maven 3.9、Node 22、pnpm 12.9.1、PostgreSQL、Redis 和一个有权创建对象的 Admin 独立数据库账号。不要把密码写入仓库。

## 准备与启动独立身份服务（ContiNew Admin）

以下命令使用 `/scripts/prepare-continew-admin.sh` 从固定 Admin 提交生成**新的空目录**，依次重放 PostgreSQL 驱动、禁用生产环境 Snail Job、PostgreSQL MyBatis 方言和分页、公告通知方式查询、截断响应的日志保护补丁，最后复制 w-data 覆盖层；不会改动传入的 Admin 仓库（原 w-continew 工作区不作为写入目标）：

```bash
./scripts/prepare-continew-admin.sh \
  /path/to/w-continew/projects/continew-admin \
  /path/to/empty/continew-admin-wdata

cd /path/to/empty/continew-admin-wdata
mvn -pl :continew-server -am -Pfat-jar verify
```

构建门禁与产物：

- 构建 Admin 需要 JDK 21 及以上，执行前把 `JAVA_HOME` 指向它（macOS 用 `/usr/libexec/java_home -v 21`）：validate 阶段的 Checkstyle 门禁依赖的字节码版本是 Java 21，JDK 17 下构建在该阶段失败。产物仍是 Java 17 字节码。
- `-Pfat-jar verify` 一轮同时完成测试与打包：validate 阶段的 Enforcer、Spotless 与 Checkstyle，单元测试，verify 阶段的 SpotBugs 与 JaCoCo 覆盖率检查，以及可运行包 `continew-server/target/continew-admin.jar`。默认（thin-jar）构建只产出拆分目录，不产出可运行包。
- 覆盖层的 Java 源码重放后位于同一模块，同样受这些门禁约束。修改覆盖层源码后需要格式化时，在重放产物里执行 `./mvnw -pl :continew-server spotless:apply`，把结果回写到仓库的 `/integrations/continew-admin/overlay/`，再重放一遍；不要直接修改重放产物。

构建与启动 Admin 都使用 JDK 21 及以上。在 `continew-server` 目录下启动可运行包，按其配置提供独立 PostgreSQL、Redis 和相应凭据，并设置：

```bash
cd continew-server
java -jar target/continew-admin.jar
```

```text
PROFILES_ACTIVE=dev
SERVER_ADDRESS=127.0.0.1
SERVER_PORT=<端口，dev 默认 8000>
SPRING_DATASOURCE_URL=jdbc:postgresql://<host>:5432/<admin_db>?stringtype=unspecified
SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver
SPRING_DATASOURCE_USERNAME=<admin_db_user>
DB_PWD=<从安全渠道注入>
REDIS_HOST=<host>
REDIS_PORT=6379
REDIS_PWD=<从安全渠道注入>
REDIS_DB=<库索引>
SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml
```

`ACCESS_TOKEN_JWT_SECRET` 与 `REFRESH_TOKEN_SECRET` 在 dev 配置里有内置的开发值，dev 下不设；只有非 dev 配置才必须提供。

注意事项：

- 必须指定 `SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml`；只运行上游默认入口不会应用 w-data 变更。
- 覆盖层的 PostgreSQL 入口包含上游 PostgreSQL 脚本、项目菜单种子和旧调度菜单停用变更；准备脚本还会设置 PostgreSQL 方言和分页类型。
- 固定 ID 与现有自定义菜单冲突时迁移会失败，应先解决冲突，不要覆盖已有菜单。
- 首次部署后，通过 Admin 的角色菜单管理为需要的角色授权项目菜单与按钮权限；新的权限不会自动授给普通角色。
- Admin 必须启用租户隔离，覆盖层对缺失租户、令牌租户与会话租户不一致的请求拒绝服务。

### 在隔离实例上运行握手探针

消息 WebSocket 的握手契约见 `docs/design/continew-foundation.md`。握手探针与浏览器回归只对隔离实例运行，端口约定为：Admin `127.0.0.1:18100`，断线注入代理 `127.0.0.1:18123`，浏览器回归的开发服务器 `localhost:5173`（必须在 dev 配置的刷新 Cookie 来源白名单内）；端口被占用时命令直接失败，不改用其他端口。

1. 按上文构建并以 dev 配置启动 Admin（`PROFILES_ACTIVE=dev`、`SERVER_ADDRESS=127.0.0.1`、`SERVER_PORT=18100`），把标准输出与错误输出重定向到 Admin 工作目录 `logs` 下的一个文件。首次启动由 Liquibase 建表并写入初始化数据。
2. 关闭登录验证码（只作用于该隔离实例），两步的顺序不能反：先在 Admin 数据库执行 `UPDATE sys_option SET value='0' WHERE code='LOGIN_CAPTCHA_ENABLED';`，再删除 Redis 中该选项的缓存键 `OPTION:LOGIN_CAPTCHA_ENABLED`（先用 `--scan --pattern '*LOGIN_CAPTCHA_ENABLED*'` 核对实际键名）。
3. 在仓库根目录运行握手探针：

   ```bash
   node scripts/verify-websocket-handshake.mjs
   ```

   需要环境变量 `WDATA_ADMIN_URL`（如 `http://127.0.0.1:18100`）、`WDATA_ADMIN_LOG_PATHS`（本次运行全部 Admin 日志所在的目录）、`E2E_USERNAME` 与 `E2E_PASSWORD`（上游初始化数据里的开发账号，即 `apps/web/e2e/helpers.ts` 中二者的默认值），缺任一 exit=2；可选的 `WDATA_ADMIN_ALLOWED_ORIGIN` 覆盖探针全部请求携带的 Origin（默认 `http://localhost:5173`）；租户 ID 取登录响应，响应不含时取可选的 `WDATA_ADMIN_TENANT_ID`。令牌由脚本自行登录取得，结束时自行登出使其失效；全部用例通过 exit=0，任一用例失败 exit=1，登录失败 exit=2。用例 2 扫描 `WDATA_ADMIN_LOG_PATHS` 下的全部日志文件；复跑时重启 Admin 并清空日志，使检查范围只含本次运行（上一轮被拒的 `?token=` 用例会把当时的令牌留在日志里）。
4. 在 `apps/web` 内运行浏览器回归（同一组环境变量，另加指向系统 Chrome 的 `WDATA_E2E_BROWSER`）：

   ```bash
   pnpm exec playwright test -c playwright.websocket.config.ts
   ```

   配置以 `pnpm exec vite --host localhost --port 5173 --strictPort` 启动开发服务器并把 `VITE_API_BASE_URL` 指向断线注入代理，由用例在测试内启动代理，不复用已存在的服务器。业务服务未运行时开发代理会对 `/api/wdata/` 打印连接失败，与用例无关。

### 在隔离实例上运行数据源项目关联探针

数据源项目关联的行为契约见 `docs/design/datasource-management.md` 的“入口与项目语义”一节。探针 `/scripts/verify-datasource-association.mjs` 只对隔离环境运行，前提是 Admin 与业务服务都按前文启动、业务服务指向一次性业务库，且登录验证码已按上文两步关闭。

在仓库根目录运行：

```bash
node scripts/verify-datasource-association.mjs
```

必需环境变量：`WDATA_ADMIN_URL`（如 `http://127.0.0.1:18100`）、`WDATA_BUSINESS_URL`（如 `http://127.0.0.1:8100`）、`E2E_USERNAME` 与 `E2E_PASSWORD`（上游初始化数据里的开发账号，即 `apps/web/e2e/helpers.ts` 中二者的默认值）、`WDATA_PROBE_SQL_COMMAND`（JSON 数组形式的一条命令前缀，它从标准输入读 SQL、把结果按行输出且不带表头与行数，例如 `["docker","exec","-i","<PostgreSQL 隔离容器>","psql","-U","postgres","-d","<一次性业务库>","-tA","-v","ON_ERROR_STOP=1"]`）。可选的 `WDATA_ADMIN_ALLOWED_ORIGIN` 覆盖探针全部请求携带的来源（默认 `http://localhost:5173`）；可选的 `WDATA_ADMIN_TENANT_ID` 在登录响应不含租户编号时兜底。缺任一必需变量 exit=2。

九个检查全部通过 exit=0；任一检查失败 exit=1，脚本此时仍会解除残留关联、删除自己创建的合成数据源与项目，并报告清理结果与残留编号；前置失败（环境变量缺失、登录失败、服务不可达、SQL 通道自检失败——`SELECT 1` 不是 `1`，或 `da_datasource_project_rel` 所在的模式不是恰好一个）exit=2。脚本只新建并删除自己的合成项目与数据源，不碰其他数据；不打印令牌、口令与主密钥，结束时登出使令牌失效。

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

业务服务默认只监听回环地址；跨容器或跨主机部署需按网络设计设置监听地址，并使用经过验证的 TLS 和可信服务地址。业务服务启动时由自己的 Liquibase 维护业务表；Admin 使用自己的迁移。业务服务以 JDK 17 构建与运行，与 Admin 的构建要求（JDK 21 及以上）不同。构建及启动：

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

项目状态失败回退的隔离浏览器回归测试为 `pnpm e2e:project`：每次运行先执行生产构建，再由预览服务器在 `127.0.0.1:5173` 提供页面，接口全部由用例模拟，不需要真实后端；浏览器经 `WDATA_E2E_BROWSER` 指定，未设置时用 Playwright 自带的浏览器，5173 被占用时命令直接失败。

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
- 消息 WebSocket 握手探针 `/scripts/verify-websocket-handshake.mjs` 自行登录取得令牌，不创建、不删除业务数据；用法与环境变量见上文“在隔离实例上运行握手探针”。
- 不要对生产数据运行写入测试，也不要将令牌写入仓库。
