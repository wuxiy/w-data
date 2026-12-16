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

### 用隔离全栈运行真实后端套件

在仓库根目录通过 `/scripts/isolated-stack.sh` 启动一次性环境并运行命令。前提是隔离容器 `wdata-p2-local-20261204`、`wdata-p2-local-redis-20261204` 均已停止，Admin 与业务服务的可运行包已构建，5173、18100、8100 端口空闲，并可找到 JDK 21 与 JDK 17。Admin 包默认位于被忽略目录下的 continew-admin-wi3/continew-server/target/continew-admin.jar，可用 `WDATA_ADMIN_JAR` 覆盖；浏览器可用 `WDATA_E2E_BROWSER` 指定。

```bash
bash scripts/isolated-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'
```

运行器导出 `WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME`、`E2E_PASSWORD`、`E2E_MEMBER_USERNAME`、`E2E_MEMBER_PASSWORD`、`WDATA_E2E_TARGET_HOST`、`WDATA_E2E_TARGET_PORT`、`WDATA_E2E_TARGET_DATABASE`、`WDATA_E2E_TARGET_SCHEMA`、`WDATA_E2E_TARGET_USERNAME`、`WDATA_E2E_TARGET_PASSWORD` 和 `WDATA_PROBE_SQL_COMMAND`；凭据在运行时生成或从环境读取。启动前以主机级目录锁互斥；如果锁残留，先人工核对持有进程及隔离资源的实际状态，再决定是否移除，不能自动抢锁。PostgreSQL 就绪等待默认最多 60 秒，可用 `WDATA_PG_READY_TIMEOUT_SECONDS` 设置 1 至 300 秒。运行器退出时先停止本次所运行命令的进程树，再按所记录的进程号停止服务、删除一次性数据库及角色、清理使用过的 Redis 库并停止其启动的两个容器；清理失败返回非零并提示检查隔离资源，前置条件不满足时退出码为 2。进程树只在命令仍在运行时才需要处理，也就是运行器收到 TERM、INT 或 HUP 被中断的时候：运行器先取一次进程表快照，核对命令进程仍是自己的直接子进程（编号已属于别的进程的不处理，并报告清理失败），算出以它为根的全部后代并记下各自的启动时间，然后只对这些进程发 TERM、最多等 5 秒，对仍存活且启动时间未变的升级 KILL，最后确认全部退出。停止业务服务与 Admin 前同样核对其编号仍是运行器的直接子进程。运行器不按进程名、端口或全局模式查找进程，不影响无关进程；Playwright 以 detached 方式启动、自成一个会话与进程组的浏览器进程也是 Playwright 进程的子进程，同样在清理之列。这条保证有两处覆盖不到：命令在清理开始前已经自己退出时，它留下的后代无法再可靠识别，运行器不处理；某个被跟踪的进程在两次快照之间既派生子进程又自己退出时，那个子进程同样无法识别。启动时间只精确到秒，核对与发信号之间也有极短的间隔，同样属于残余。这两类残留与不可捕获的强制终止、宿主崩溃留下的资源一样，需要人工核对后处理。为避免凭据随错误输出落盘，Admin 和业务服务的原始控制台输出不写入运行器日志。普通成员套件须通过运行器执行，WI17 探针也可单独经运行器执行。

运行器的清理、锁与日志脱敏由替身测试覆盖，它不接真实 Docker：在仓库根运行 `bash scripts/test-isolated-stack.sh`，临时目录建在系统临时目录下，结束后由脚本自行删除。替身测试动态验证的是进程树的停止、无关进程不受影响、各处清理失败与锁的归属；进程号复用的防护（发信号前比对启动时间）、停止两个服务前的进程号核对、命令起跑时的延后信号与清理期间忽略 HUP 没有动态场景，只按构造成立（测试记录“修复一”里写的是三点，即后三项）。运行器另有两处已知的小瑕疵，留给复用它的后续工作项处理：启动两个服务进程时没有延后信号，信号恰好落在起跑与记录进程号之间时，清理不知道那个 JVM；建库失败的提示写“详见日志”，但数据库的输出已被有意丢弃，日志里不会有细节。

普通成员套件与探针不把口令、服务端消息带进 reporter 输出、测试产物与日志，这一点由泄漏回归守住：在 `apps/web` 内运行 `pnpm e2e:diagnostics`（设置 `WDATA_E2E_BROWSER`；它用运行时生成的合成哨兵与回环桩服务，不需要后端、不占 5173，但与其他 Playwright 套件共用同一个测试产物目录，不得并发）。Playwright 在用例失败时会把页面的可访问性快照写进测试产物，其中可能有密码框的值与页面上的服务端消息；没有受支持的配置项可以关掉这份产物（1.65.1 的源码里有一个未写入文档的环境变量 `PLAYWRIGHT_NO_COPY_PROMPT`，能关掉整页快照，但关不掉断言失败时附在错误上的快照）。权限套件不依赖它，靠 `afterEach` 在失败时丢弃附在错误上的快照并关闭页面——页面关闭后框架取不到页面，整页快照也就不会生成。改动 `apps/web/e2e/member-api.ts`、`apps/web/e2e/safe-diagnostics.ts`、`apps/web/playwright.permissions.config.ts` 或 `/scripts/verify-datasource-association.mjs` 后要重跑泄漏回归，它对重新引入泄漏的实现会失败。

### 在隔离实例上运行数据源项目关联探针

数据源项目关联的行为契约见 `docs/design/datasource-management.md` 的“入口与项目语义”一节。探针 `/scripts/verify-datasource-association.mjs` 只对隔离环境运行，前提是 Admin 与业务服务都按前文启动、业务服务指向一次性业务库，且登录验证码已按上文两步关闭。

在仓库根目录运行：

```bash
node scripts/verify-datasource-association.mjs
```

必需环境变量：`WDATA_ADMIN_URL`（如 `http://127.0.0.1:18100`）、`WDATA_BUSINESS_URL`（如 `http://127.0.0.1:8100`）、`E2E_USERNAME` 与 `E2E_PASSWORD`（上游初始化数据里的开发账号，即 `apps/web/e2e/helpers.ts` 中二者的默认值）、`WDATA_PROBE_SQL_COMMAND`（JSON 数组形式的一条命令前缀，它从标准输入读 SQL、把结果按行输出且不带表头与行数，例如 `["docker","exec","-i","<PostgreSQL 隔离容器>","psql","-U","postgres","-d","<一次性业务库>","-tA","-v","ON_ERROR_STOP=1"]`）。可选的 `WDATA_ADMIN_ALLOWED_ORIGIN` 覆盖探针全部请求携带的来源（默认 `http://localhost:5173`）；可选的 `WDATA_ADMIN_TENANT_ID` 在登录响应不含租户编号时兜底。缺任一必需变量 exit=2。

九个检查全部通过 exit=0；任一检查失败 exit=1，脚本此时仍会解除残留关联、删除自己创建的合成数据源与项目，并报告清理结果与残留编号；前置失败（环境变量缺失、登录失败、服务不可达、SQL 通道自检失败——`SELECT 1` 不是 `1`，或 `da_datasource_project_rel` 所在的模式不是恰好一个）exit=2。脚本只新建并删除自己的合成项目与数据源，不碰其他数据；不打印令牌、口令与主密钥，也不输出服务端返回的 `msg`、`code` 与 SQL 通道的标准输出、标准错误——失败时只报告方法与路径、HTTP 状态码或退出码，探针自定义错误以外的异常一律替换成固定文字；结束时登出使令牌失效。

### 在隔离实例上运行调度契约探针

项目与调度关联的行为契约见 `docs/design/project-management.md` 的“DolphinScheduler 项目关联”一节与 `docs/architecture/integration-and-transaction-patterns.md`。探针 `/scripts/verify-project-scheduler-contract.mjs` 只对隔离环境运行，前提与数据源项目关联探针相同（隔离 Admin、指向一次性业务库的业务服务、登录验证码已关闭），业务服务以调度集成关闭（`WDATA_DS_ENABLED=false`）运行。它只在隔离运行器里运行：

```bash
bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-project-scheduler-contract.mjs'
```

必需环境变量与数据源项目关联探针相同（`WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME`、`E2E_PASSWORD`、`WDATA_PROBE_SQL_COMMAND`），由运行器注入；缺任一 exit=2。这个模式与关联探针共用同一套隔离栈，只运行这一个探针、不运行 Playwright 套件，运行器核对的汇总行是 `4/4 checks passed.`。它使用的业务服务可运行包由 `--backend` 模式的构建产生，须在其之后运行。

四个检查依次是：新建项目后库里恰有一条待关联（`PENDING`）记录，列表与详情的 `schedulerStatus` 都是 `PENDING`，详情的 `schedulerCanRecheck` 为 true；`PENDING` 下调用重新核验被拒（409）；把关联记录经 SQL 改为关联冲突（`FAILED`）后详情显示 `FAILED`，重新核验成功且详情变为结果待确认（`UNKNOWN`）；`UNKNOWN` 下删除项目被拒（409），把关联记录改回 `PENDING` 且项目的 `code` 为空后删除成功。四项全部通过 exit=0 并输出 `4/4 checks passed.`；任一失败 exit=1，脚本此时会把关联记录改回 `PENDING` 并删除自己创建的合成项目。它只新建并删除自己的合成项目，只改动该项目自己的关联记录；登录与 SQL 通道自检是前置条件，不计入四项。

脚本不输出口令与令牌：运行期间的全部输出只留在内存里，结束前先检索其中不含登录口令与会话令牌的字面值，通过才一次性写出，命中则 exit=1 且只输出一条固定的自检失败提示。它只用超级管理员会话；项目管理员与普通成员的权限分支由 `ProjectRolePostgresTest` 的真实库用例覆盖。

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

## Doris 数据源与隔离回归

先升级工作台以识别主键的未知值，再开放 Doris 登记。旧客户端可能把 JSON null 误认为“否”。在业务服务的 `WDATA_DATASOURCE_ALLOWED_HOSTS` 中按现有策略配置允许的 FE 查询地址与端口（通常为 9030），使用只具备目标表 SELECT 权限的账号。Doris 仅填写一次库名，不要求另填 Schema。平台支持的 TLS 配置与发现范围见[数据源管理](../design/datasource-management.md)。

升级前暂停写入，备份业务库并保留对应主密钥。Liquibase 变更 006 扩展类型约束和活动连接唯一索引。存在 Doris 记录时禁止直接切回只支持 PostgreSQL 的版本，旧约束无法表达该数据。若需恢复，先另存升级后的完整库，保留待核对的增量，在新空库用 pg_restore 恢复升级前的备份。核对迁移记录、连接配置、密文和项目关联，确认增量处置后再切换到恢复库；不得通过删除 Doris 记录降级。

在仓库根使用 Node 22、Docker、JDK 17 和 Maven。浏览器验证另需已构建的 Admin 可运行包、JDK 21、指定版本 pnpm、Chrome 和空闲的 5173 端口。未安装 Playwright 浏览器时通过环境变量 `WDATA_E2E_BROWSER` 指定本机 Chrome。运行器仅创建一次性容器和合成账号，通过环境注入连接信息；传入已有数据库目标时拒绝运行。官方镜像 `apache/doris:all-in-one-4.1.5` 在本机隔离验证关闭 BE 文件缓存，避免[探针记录](../analysis/2026-12-12-1043-doris-jdbc-isolated-probe.md)中的缓存异常。此参数仅用于实验。

```bash
bash scripts/verify-datasource-liquibase.sh
bash scripts/test-isolated-doris-stack.sh
bash scripts/isolated-doris-stack.sh --backend
bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'
bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'
bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-project-scheduler-contract.mjs'
```

第一条命令用独立构建运行应用实际的 Liquibase 入口，检验空库、旧库升级、故障注入和恢复。后端模式在隔离库顺序应用 SQL 以准备 JUnit 环境，执行 Maven 验证并单独运行 Doris 真实测试。浏览器两条命令串行执行，使用后端构建产物与独立 Admin。最后一条是调度契约探针，与关联探针共用同一套隔离栈，只运行这一个探针、不运行 Playwright 套件（见下文“在隔离实例上运行调度契约探针”）。运行器只放行这几种命令：未列入的参数在动 Docker 之前被拒绝。所有测试结束后核对清理结果。若提示清理失败或残留锁，须核对本次运行标识、进程与容器归属，不要清理其他实例。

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
