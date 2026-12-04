status: new
processed: done

# w-data 项目扫描记录

> 来源类型：AI 对实时仓库的只读扫描（目录结构、源码、配置、测试门控与本机工具链实测），不是人工需求说明或原型。扫描结论由 AGE 技术基线计划消费，沉淀为 `docs/context/` 与 `docs/architecture/` 的基线内容。

## 仓库布局

| 位置 | 内容 |
| --- | --- |
| `apps/web` | 从固定 ContiNew Admin 基线复制并扩展的 React 工作台，包名 `continew-ui`、版本 `5.0.0-SNAPSHOT` |
| `/services/wdata-server` | 独立 Spring Boot 业务服务（`tech.wdata:wdata-server:0.1.0-SNAPSHOT`）与 Liquibase 业务迁移 |
| `/integrations/continew-admin` | ContiNew Admin 的 5 个重放补丁（`0001`–`0005`）与身份、菜单覆盖层（`overlay/`） |
| `/scripts` | Admin 干净目录重放脚本与基础底座回归脚本 |
| `/experiments` | 隔离 PoC 的 compose、探针脚本与证据文件（`ds-project-link`、`ds-zeta-observability`），只读参考 |
| `docs/` | AGE 文档体系：context、architecture、design、requirements、guides、roadmaps、plans、analysis、references、logs 等 |

## 技术栈与固定上游基线

### 固定上游基线

- qData 开源版 1.6.9：提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`，是业务、字段、菜单与 UX 的对照来源（见 `THIRD_PARTY_NOTICES.md`）。
- w-continew 控制仓：提交 `d4268bc8f97bb90c98198c86f601b744fb70a6e8`（来源：`docs/design/project-management.md` 的固定基线说明）。
- ContiNew Admin：提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`。`/scripts/prepare-continew-admin.sh` 用 `git archive` 把该提交导出到空目录，依次重放 5 个补丁，再复制覆盖层。
- ContiNew Starter / Spring Boot：Admin 实际消费 `top.continew.starter:continew-starter:3.0.0`、Spring Boot 4.1.1、Java 17（来源：`docs/design/project-management.md`）；业务服务的 parent 与 Spring Boot 插件版本与此一致，见 `/services/wdata-server/pom.xml`。

### 前端栈（`apps/web`，来源 `apps/web/package.json`）

- 运行与构建：React `^19.3.1`、Vite `8.0.5`、TypeScript `^7.0.2`、Tailwind CSS `^4.3.3`、shadcn/ui（base-nova 风格）。
- 路由、数据与状态：TanStack Router（文件路由）、TanStack Query、TanStack Table、zustand、zod。
- 质量与测试：oxlint、oxfmt、Vitest `^5.1.0`、`@playwright/test` `^1.65.1`。
- 约束：`engines.node` 为 `^22.0.0`，`packageManager` 为 `pnpm@12.9.1`。

### 后端栈（`/services/wdata-server`，来源 `pom.xml` 与源码）

- 框架：parent `top.continew.starter:continew-starter:3.0.0`，`java.version` 17，`spring-boot-maven-plugin` 4.1.1。
- 依赖：`spring-boot-starter-webmvc`、`spring-boot-starter-jdbc`、`spring-boot-starter-liquibase`、`spring-boot-starter-validation`、`postgresql`，测试依赖 `spring-boot-starter-test`（JUnit Jupiter）；无 ORM。
- 业务包：`tech.wdata.project`、`tech.wdata.datasource`、`tech.wdata.scheduler`、`tech.wdata.security`。
- 数据迁移：`/services/wdata-server/src/main/resources/db/changelog.xml` 登记 `001-project.sql` 至 `005-datasource.sql` 五个 SQL 文件。

## 入口清单

- 前端配置与路由：`apps/web/package.json`、`apps/web/vite.config.ts`、`apps/web/.env.development`、`apps/web/.env.production`、`apps/web/src/routeTree.gen.ts`（自动生成）、`apps/web/src/navigation/route-info.ts`。
- 前端请求与接口：`apps/web/src/lib/http.ts`（统一请求封装）、`apps/web/src/lib/api/project.ts`、`apps/web/src/lib/api/datasource.ts`。
- 前端 w-data 页面：`apps/web/src/routes/(main)/(app)/basic/project`、`apps/web/src/routes/(main)/(app)/asset/datasource`（各含 `route.tsx` 与同级 `-components/`）。
- 后端入口与配置：`/services/wdata-server/pom.xml`、`/services/wdata-server/src/main/java/tech/wdata/WdataApplication.java`、`/services/wdata-server/src/main/resources/application.yml`。
- Admin 集成入口：`/scripts/prepare-continew-admin.sh`、`/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java`、`/integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/db.changelog-wdata-postgresql.yaml`。
- 回归脚本：`/scripts/verify-continew-foundation.mjs`（只读）、`/scripts/verify-continew-notice.mjs`（会创建并删除测试数据）。

## 测试分层与环境变量门控

| 层 | 位置与命令 | 依赖 | 门控 / 跳过规则 |
| --- | --- | --- | --- |
| 前端静态检查与单测 | `apps/web`：`pnpm check` 依次执行 `pnpm fmt:check`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` | 无外部服务 | 无门控 |
| 前端 w-data 浏览器回归 | `apps/web`：`pnpm e2e:project`（配置 `apps/web/playwright.project.config.ts`）；`pnpm exec playwright test -c playwright.datasource.config.ts`（配置 `apps/web/playwright.datasource.config.ts`） | 自行启动 `127.0.0.1:5173` 的 Vite 开发服务器；四份用例文件都以 `page.route` 拦截并模拟接口，不需要真实后端 | `WDATA_E2E_BASE_URL` 覆盖地址，`WDATA_E2E_BROWSER` 指定浏览器可执行文件；存在间歇性失败（`docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6） |
| 前端上游浏览器回归 | `apps/web`：`pnpm e2e`（配置 `apps/web/playwright.config.ts`） | 需要真实 ContiNew Admin 后端：`apps/web/e2e/auth.setup.ts` 以真实登录生成会话状态 | 后端地址取 `VITE_API_BASE_URL` 或 Vite 配置读取的 docker 测试端口文件 |
| 后端无门控单测 | `/services/wdata-server`：`JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` | 无 | `DatasourceSecretsTest` 3 项、`PgDatasourceConnectorTest` 5 项、`IdentityClientTest` 2 项、`DolphinSchedulerProjectGatewayTest` 3 项（本地桩 HTTP 服务器），共 13 项 |
| 后端 PostgreSQL 集成测试 | 同上 | 已执行本项目迁移的隔离 PostgreSQL | 启用条件是 `WDATA_TEST_DB_URL` 非空，连接同时读取 `WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`。`ProjectPostgresTest` 1 项、`ProjectRolePostgresTest` 8 项、`SchedulerProjectPostgresTest` 8 项、`DatasourceServicePostgresTest` 15 项、`DatasourceSnapshotPostgresTest` 4 项，共 36 项；未设置时跳过 |
| 后端真实 DolphinScheduler 测试 | 同上 | 一次性 DS 实例与隔离 w-data 库 | 启用条件是 `WDATA_TEST_DS_BASE_URL` 非空，同时读取 `WDATA_TEST_DS_TOKEN` 与上述 PostgreSQL 三变量。`SchedulerProjectDolphinTest` 2 项；未设置时跳过 |
| 后端真实数据源连接测试 | 同上 | 显式提供的一次性 PostgreSQL 源（含 `fixture` schema 夹具） | 启用条件是 `WDATA_TEST_SOURCE_PASSWORD` 非空，同时读取 `WDATA_TEST_SOURCE_HOST`、`WDATA_TEST_SOURCE_PORT`、`WDATA_TEST_SOURCE_DATABASE`、`WDATA_TEST_SOURCE_USER`。`PgDatasourceConnectorLiveTest` 1 项；未设置时跳过 |
| 基础底座回归脚本 | `/scripts/verify-continew-foundation.mjs`、`/scripts/verify-continew-notice.mjs` | 隔离 Admin | `WDATA_ADMIN_URL`、`WDATA_ADMIN_TOKEN`、`WDATA_ADMIN_TENANT_ID`；公告脚本另需 `WDATA_CONFIRM_ISOLATED_TEST=1` |

测试项数量取自本次 `mvn verify` 的真实输出。浏览器回归与回归脚本在本次扫描中均未运行。

## 本机工具链注意事项

- Node：本机为 v24.3.0，高于 `engines.node` 声明的 `^22.0.0`；本次安装与构建命令仍全部 exit=0，`apps/web` 下没有 `.npmrc`。`docs/guides/runtime-environment.md` 要求 Node 22。
- pnpm：PATH 上最先命中的独立 pnpm 是一个固定执行 10.33.0 的启动垫片，pnpm 按 `packageManager` 自动切换版本。因此在 `apps/web` 内 `pnpm --version` 输出 `12.9.1`，在仓库根目录、`/services/wdata-server` 等没有 `packageManager` 声明的位置输出 `10.33.0`。前端命令一律在 `apps/web` 内执行，并核对版本为 `12.9.1`。
- `corepack pnpm`：本机执行 `corepack pnpm --version` exit=1（`MODULE_NOT_FOUND`，corepack 缓存中没有 pnpm 12.9.1）。`docs/guides/runtime-environment.md` 里的 `corepack pnpm` 写法在本机不可用，改用 `pnpm`。
- JDK：本机默认 `java` 是 Zulu 1.8.0_422，`mvn -v` 显示 Maven 默认运行时同为 Java 1.8；`/usr/libexec/java_home -v 17` 指向 GraalVM 17.0.12。后端命令必须以 `JAVA_HOME=$(/usr/libexec/java_home -v 17)` 前置执行。
- Maven：Apache Maven 3.9.16。
- Playwright 浏览器：`@playwright/test` 1.65.1 的 `browsers.json` 要求 chromium 与 chromium-headless-shell 的版本为 1255，本机缓存只有 1200。两条 w-data 回归套件可用 `WDATA_E2E_BROWSER` 指向系统 Chrome（本机 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，版本 158.0.8127.108），或先执行 `pnpm exec playwright install chromium`。

## 本次扫描实际运行的命令与退出码

| 工作目录 | 命令 | 退出码 | 结果摘要 |
| --- | --- | --- | --- |
| `apps/web` | `pnpm --version` | 0 | `12.9.1` |
| `apps/web` | `pnpm install --frozen-lockfile` | 0 | 489 个包，锁文件一致，无变更 |
| `apps/web` | `pnpm typecheck` | 0 | `tsc --noEmit` 通过 |
| `apps/web` | `pnpm lint` | 0 | `oxlint` 检查 479 个文件，0 警告 0 错误 |
| `apps/web` | `pnpm fmt:check` | 0 | `oxfmt --check` 检查 491 个文件，格式正确 |
| `apps/web` | `pnpm test` | 0 | Vitest 18 个测试文件 182 项全部通过 |
| `apps/web` | `pnpm build` | 0 | Vite 8.0.5 生产构建通过（含大于 500 kB 分块的提示） |
| `/services/wdata-server` | `JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` | 0 | 52 项测试：13 项通过、0 失败、39 项跳过（缺少隔离 PostgreSQL / DolphinScheduler / 真实数据源环境变量）；跳过不计为通过 |
| `apps/web` | `corepack pnpm --version` | 1 | 工具链探针，非验证项：`MODULE_NOT_FOUND` |

另有无退出码记录的工具链探针：`node --version` 输出 v24.3.0；仓库根目录 `pnpm --version` 输出 10.33.0；`java -version` 输出 1.8.0_422；`/usr/libexec/java_home -v 17` 输出 GraalVM 17.0.12 的路径；`mvn -v` 输出 Maven 3.9.16。

运行后 `git status --short` 在 `apps/`、`/services/` 下只显示一处既有的已跟踪修改：`apps/web/AGENTS.md`，修改时间为 2026-12-04 22:33:30（早于本次扫描），内容是文档链接改指 `docs/design/project-management.md`。本次扫描没有产生新的已跟踪变更，`pnpm build` 重新生成的 `routeTree.gen.ts` 与已提交内容一致。
