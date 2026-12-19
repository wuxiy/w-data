# Project Context

## Purpose

本文件提供 AI 代理在开展实质工作前所需的最短静态基线：项目身份、文档新鲜度、技术栈与真实验证命令。

原地更新，不创建带日期的副本。

本文件刻意**不**记录“当前正在做什么”。进行中的工作通过扫描 `docs/plans/` 下未完成的计划获取。

## Companion Context Files

本文件是 AI 入口。以下 `docs/context/` 配套文件按需阅读——协调会话先加载本文件，再路由到对应配套文件：

| File | When to read |
| --- | --- |
| `ai-autonomy-policy.md` | 修改代码、数据模型或产品行为前——自主度级别、受保护区域、评审者可用性 |
| `codebase-map.md` | 定位代码、跨模块修改或进入不熟悉区域时——入口清单、常见变更路由、脆弱文件 |

当事实冲突或权威文档不明确时，先读 `docs/guides/doc-organization.md`（Source-Of-Truth Precedence 与 Legacy Or Stale-Docs Mode）。

## Project Identity

- Project name: w-data
- Product type: 个人研究用数据平台：以 ContiNew Admin 为底座，参照固定 qData 开源版 1.6.11 逐步迁移数据平台能力；当前已实现 ContiNew 基础管理底座、项目管理、PostgreSQL 与 Doris 数据源管理，分类及逐项对照以实际证据为准，不是完整数据中台
- Primary users: 个人研究者（单机研究环境，非生产部署）
- Documentation freshness: `partially stale`

> 项目所有者决定保持 `partially stale`：仍须按切片核实其需求、owner doc、codebase-map 路由与涉及代码是否为 fresh；改为 `fresh` 只能由人工进行，AI 不得自行标记。

**Freshness gating:**

- 若新鲜度为 `stale` 或 `unknown`，AI 仅可调研、审计与起草对齐文档，不得在基线重建或人工确认预期行为前实现产品行为。
- 若新鲜度为 `partially stale`，AI 仅可实现其需求、owner doc、codebase-map 路由与涉及代码区域已核实为 fresh 的切片；否则按 `plan-first` 或 `research-only` 处理。
- AI 不得在无人工确认或经人工批准的 owner-doc 证据时将文档标记为 `fresh`。

## Current Technical Baseline

- Frontend stack: `apps/web`（包名 `continew-ui`，版本 `5.0.0-SNAPSHOT`）——React `^19.3.1`、Vite `8.0.5`、TypeScript `^7.0.2`、TanStack Router / Query / Table、Tailwind CSS `^4.3.3`、shadcn/ui（base-nova 风格）、zustand、zod；oxlint + oxfmt；Vitest `^5.1.0`、`@playwright/test` `^1.65.1`；`engines.node` `^22.0.0`、`packageManager` `pnpm@12.9.1`。
- Backend stack: `/services/wdata-server`（`tech.wdata:wdata-server:0.1.0-SNAPSHOT`）——parent `top.continew.starter:continew-starter:3.0.0`、Spring Boot 4.1.1、Java 17、Spring WebMVC + Spring JDBC + Liquibase + Validation + PostgreSQL 驱动与 MySQL Connector/J（Doris），无 ORM；业务包为 `project`、`datasource`、`scheduler`、`security`、`modeling`，另有它们之间的中立契约包 `linkage`（`project` 与 `scheduler` 互不 import，经它传递数据与加锁）。独立身份服务是固定提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9` 的 ContiNew Admin，经 `/scripts/prepare-continew-admin.sh` 重放补丁与覆盖层构建，消费 Starter 3.0.0 / Spring Boot 4.1.1 / Java 17，依赖 PostgreSQL 与 Redis；DolphinScheduler 项目关联为可选集成，默认关闭。
- Database/model source: PostgreSQL。业务表由 `/services/wdata-server/src/main/resources/db/changelog.xml` 登记的 `/services/wdata-server/src/main/resources/db/migration/` 下编号 SQL 维护（建模批次起持续追加，以 changelog.xml 登记为准）；Admin 的表与菜单种子由覆盖层入口 `/integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/db.changelog-wdata-postgresql.yaml` 维护。

## Verification Commands

| Purpose | Command |
| --- | --- |
| Install dependencies | `cd apps/web && pnpm install --frozen-lockfile`（实测 exit=0） |
| Run app locally | 已验证：经隔离运行器在隔离实例启动 Admin、业务服务与指向真实后端的工作台开发服务器，再运行关联探针与权限套件；现状为关联探针 9 项、权限套件 26 项。现用命令见下行「E2E / integration tests」，步骤与记录见 `docs/guides/runtime-environment.md` 与 `docs/testing/2026/12-17.md`。 |
| Typecheck / compile check | `cd apps/web && pnpm typecheck`（实测 exit=0）；`cd apps/web && pnpm e2e:typecheck`（实测 exit=0）；后端编译由下方 `mvn verify` 覆盖 |
| Build | `cd apps/web && pnpm build`（实测 exit=0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify`（实测 exit=0） |
| Lint / static check | `cd apps/web && pnpm fmt:check`（实测 exit=0）；`cd apps/web && pnpm lint`（实测 exit=0） |
| Unit tests | `cd apps/web && pnpm check`（Vitest 28 个文件、239 项通过，2026-12-19 以 `pnpm exec vitest run` 实测 exit=0；整条 `pnpm check` 链以批次末的 `web` 验证为准）；后端使用 `bash scripts/isolated-doris-stack.sh --backend`，隔离环境 `mvn verify` 加 Doris 真实用例：最近一次完整运行是建模批次末（2026-12-18，201 项、199 通过、2 项真实 DolphinScheduler 跳过，随后单独运行 `DorisDatasourceConnectorLiveTest` 7 项与 `ModelingMaterializationDorisLiveTest` 4 项全部通过）；治理批次（采集与元数据、资产、质量）的用例以 `--backend-tests '<类名模式>'` 逐组在隔离栈上运行，逐组的命令与退出码见批次单 `docs/plans/qdata-migration/2026-12-18-1210-governance-feature-batch-plan.md` 的各切片小结，完整运行是批次末的 `backend` 验证。详见 `docs/testing/2026/12-14.md`、`docs/testing/2026/12-15.md`、`docs/testing/2026/12-16.md` 与 `docs/testing/2026/12-17.md`。 |
| 后端 PostgreSQL 与 Doris 集成测试 | `bash scripts/isolated-doris-stack.sh --backend` 新建隔离实例，按 `changelog.xml` 的顺序应用全部迁移（现为 001–023），并运行 PostgreSQL 用例与 Doris 真实连接测试（含建模物化在真实 Doris 上的建表）。另以 `bash scripts/verify-datasource-liquibase.sh` 验证应用实际 Liquibase 升级与恢复。条件和结果见 `docs/guides/runtime-environment.md`、`docs/testing/2026/12-13.md` 与 `docs/testing/2026/12-14.md`。 |
| E2E / integration tests | `cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts` 使用模拟接口，50 项通过。真实权限和 Doris 套件通过 `/scripts/isolated-doris-stack.sh` 串行运行，分别为 26 项和 1 项；隔离实例、环境变量、命令和边界见 `docs/guides/runtime-environment.md`、`docs/testing/2026/12-13.md`、`docs/testing/2026/12-14.md`、`docs/testing/2026/12-15.md`、`docs/testing/2026/12-16.md` 与 `docs/testing/2026/12-17.md`。 |
| 调度契约探针（真实 Admin 会话） | `bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-project-scheduler-contract.mjs'` 新建隔离实例（隔离 Admin、以 `WDATA_DS_ENABLED=false` 运行的业务服务、一次性库），只运行这一个探针、不运行 Playwright 套件。实测 exit=0：探针输出 `4/4 checks passed.`，运行器输出的子进程汇总行恰为 `node 4/4 checks passed.` 一行；须在 `--backend` 之后运行，5173 端口须空闲。条件和结果见 `docs/guides/runtime-environment.md` 与 `docs/testing/2026/12-17.md`。 |
| 隔离运行器的替身测试 | `bash scripts/test-isolated-doris-stack.sh`（不接真实 Docker，覆盖放行判定、期望汇总行、各模式（含治理浏览器套件）的派发以及清理、锁与日志脱敏；45 项，2026-12-19 实测 exit=0）。结果见 `docs/testing/2026/12-17.md` 与批次单的切片小结。 |
| 隔离后端指定用例 | `bash scripts/isolated-doris-stack.sh --backend-tests '<类名模式>'`（建模批次切片 1 新增的放行模式：只起一次性数据库并按 changelog.xml 顺序应用全部迁移，派发 `mvn -Dtest=<模式> test`；模式至多 80 个字符，只接受字母、数字与 `* , . # [ ] $`，其余一律拒绝；使用后端锁 `/private/tmp/wdata-wi18-backend.lock`，与 `--backend` 互斥）。 |
| 建模浏览器套件 | `WDATA_ADMIN_JAR=<含建模菜单的 Admin 包> bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'`（设置 `WDATA_E2E_BROWSER`。一条串行用例，真实 Admin、业务服务与一次性 Doris，运行器提供可建表的 Doris 账号。须设 `WDATA_ADMIN_JAR`：运行器默认的 Admin 包 `_tmp/continew-admin-wi3/…` 早于建模菜单，不设时超级管理员的侧栏里没有「数据建模」，套件在登录后失败；Admin 包按 `docs/guides/runtime-environment.md` 重放覆盖层后以 JDK 21 构建）。结果见 `docs/testing/2026/12-17.md`。 |
| 治理浏览器套件 | `WDATA_ADMIN_JAR=<含治理菜单的 Admin 包> bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.governance.config.ts'`（设置 `WDATA_E2E_BROWSER`。四条串行用例，真实 Admin、业务服务、一次性 PostgreSQL 与 Doris：管理员走通采集 → 立即采集 → 最新与定版元数据 → 注册资产与预览 → 数据查询 → 质量任务与执行 → 日志、问题数据与抽查 → 资产质量页签；不在项目里的操作员与没有治理权限的访客的边界。须设 `WDATA_ADMIN_JAR`：运行器默认的 Admin 包早于治理菜单，不设时侧栏里没有「数据治理」；Admin 包按 `docs/guides/runtime-environment.md` 重放覆盖层后以 JDK 21 构建。业务服务包须是当前代码，命令前先 `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -DskipTests package`）。逐轮的命令与退出码见批次单切片 15 的小结。 |
| qData 台账锚点检查 | `fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain modeling && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain modeling`（先在环境设置 `QDATA_SNAPSHOT_DIR` 指向 1.6.11 干净快照，见 `docs/references/qdata-1.6.11/README.md`；`--domain` 取 `docs/references/qdata-1.6.11/ledgers/` 下的域目录，两个域都要跑；台账结构、锚点与台账行号锚点漂移检查：有差异、漂移、越界或无法核对条目时 exit=1，无时 exit=0 并报告核对数；对未提交的台账行只查行号越界，内容核对靠交付前人工复核；`anchors.mjs --print` 逐条列出写入时内容与建议行号供重新定位；核对记录见 `docs/testing/2026/12-16.md`） |
| qData 候选依据工具 | `fnm exec --using=22 node scripts/qdata-reference/evidence.mjs --tables` 与 `--ui`（同样需 `QDATA_SNAPSHOT_DIR`；只读列出 185 张表与 730 个前端文件的候选依据，不写文件，快照前置不符时 exit=2；核对记录见 `docs/testing/2026/12-16.md`） |
| 历史 E2E 记录 | 前端两条 w-data 模拟接口套件对生产包运行：每次运行先执行生产构建，再由预览服务器在 `127.0.0.1:5173` 提供页面，接口全部由用例模拟，不需要后端。两条套件已在系统 Chrome（经 `WDATA_E2E_BROWSER` 指定）下运行并通过全部用例（project 3 项、datasource 8 项，当时实测 exit=0）：`cd apps/web && pnpm e2e:project`、`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`。普通成员真实后端套件由仓库根的 `bash scripts/isolated-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` 执行，同次 WI17 探针 9 项、浏览器 11 项通过；须设置 `WDATA_E2E_BROWSER`，只在隔离环境执行，清理与边界见 `docs/testing/2026/12-07.md`。运行器的替身故障测试在仓库根运行 `bash scripts/test-isolated-stack.sh`（不接真实 Docker，当时实测 exit=0），普通成员套件与数据源项目关联探针的泄漏回归在 `apps/web` 内运行 `pnpm e2e:diagnostics`（设置 `WDATA_E2E_BROWSER`，当时实测 exit=0），两者都不需要后端。默认真实后端套件（`cd apps/web && pnpm exec playwright test`，需真实 Admin）经 `testIgnore` 排除 datasource 与 project 三条 spec 的 w-data 模拟用例——它们已由上述两条模拟套件对生产包覆盖；套件构成只做 `--list` 核对（29 条），不在此环境执行。稳定性验证在 `apps/web` 内把原样命令连续独立运行 10 轮，每轮重新构建并启动预览服务器（当时实测均 exit=0，每轮全部用例通过：datasource 每轮 5 项、project 每轮 3 项）：`bash -c 'export WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; for i in $(seq 1 10); do echo "round $i"; pnpm e2e:project || exit 1; done'` 与 `bash -c 'export WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; for i in $(seq 1 10); do echo "round $i"; pnpm exec playwright test -c playwright.datasource.config.ts || exit 1; done'`；旧版（数据源 5 项）加压验证在仓库根目录运行 `bash scripts/verify-e2e-under-load.sh`（设置 `WDATA_E2E_BROWSER`；16 个忙循环下两条套件各 3 次独立冷启动运行，按套件核对报告条数 project 3、datasource 5，当时实测 exit=0、6 个运行全部通过）。数据源套件扩至 8 项后，按相同命令和 15 秒门限重验：首次六轮功能全通过，但项目首轮 18.537 秒超限，整体 exit=1；第二次独立运行六轮全部通过（project 每轮 3 项、datasource 每轮 8 项），最长分别为 5.039 秒与 3.916 秒，负载进程已清理。约束：5173 端口被占用时两条套件命令直接失败，不改用其他端口，也不复用已有的服务器；五条 Playwright 套件共用 5173 端口，任何两条不得并发；两条模拟套件每次运行都会构建并写入构建输出目录，不得与 `pnpm check` 并发。消息 WebSocket 的两条真实后端命令（前提：隔离 Admin 在运行并已关闭登录验证码，环境变量与端口约定见 `docs/guides/runtime-environment.md`；当时实测均 exit=0）：仓库根目录的 `node scripts/verify-websocket-handshake.mjs`（握手探针，7 个用例）与 `cd apps/web && pnpm exec playwright test -c playwright.websocket.config.ts`（浏览器回归，1 项）。后端：设置 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`（指向已执行本项目迁移的隔离库）等 `WDATA_TEST_*` 变量后运行 `mvn verify`，变量与测试的对应关系见 `docs/input/project-scan.md` |

历史测试数量与命令保留供比较。当前套件内容已变化，历史压力与稳定性记录不代表本次重测。

**工具链注意事项：**

- pnpm 版本须等于 `apps/web/package.json` 的 `packageManager`（`pnpm@12.9.1`）：在 `apps/web` 内执行 `pnpm --version` 并确认输出 `12.9.1`。本机 PATH 上的 pnpm 入口固定为 10.33.0，依赖 pnpm 按 `packageManager` 自动切换版本，在仓库根目录或其他目录执行会得到 10.33.0。本机 `corepack pnpm` 不可用（缓存缺少 12.9.1，报 `MODULE_NOT_FOUND`）。
- 后端命令需 JDK 17+；本机默认 Java 与 Maven 默认运行时均为 8，执行 Maven 前必须把 `JAVA_HOME` 指向 JDK 17（macOS 用 `/usr/libexec/java_home -v 17`）。
- 构建 Admin（`/integrations/continew-admin` 的重放产物）需要 JDK 21 及以上：validate 阶段的 Checkstyle 门禁依赖的字节码版本是 Java 21，JDK 17 下在该阶段失败；产物仍是 Java 17 字节码。执行前把 `JAVA_HOME` 指向 JDK 21（macOS 用 `/usr/libexec/java_home -v 21`），步骤见 `docs/guides/runtime-environment.md`。
- Playwright（`@playwright/test` 1.65.1）需要版本 1255 的 chromium；本机未安装时用 `WDATA_E2E_BROWSER` 指向系统 Chrome，或先在 `apps/web` 执行 `pnpm exec playwright install chromium`。
- Node 版本以 `engines.node`（`^22.0.0`）为准。

## Optional Layers Currently In Use

仅勾选本项目实际维护的可选层：

- [ ] `docs/discussions/`
- [ ] `docs/audits/`
- [x] `docs/testing/`
- [x] `docs/skills/`
- [x] `docs/analysis/`
- [ ] `docs/retrospectives/`
- [x] `docs/lessons/`
- [x] `docs/references/`
- [x] `docs/input/`

## AI Block Conditions

遇到以下任一情况，AI 必须停止并等待人工输入：

- 验证命令全部为占位符且无法从项目推断
- 改动涉及支付或数据删除路径，而既无测试覆盖也无描述预期行为的 owner doc
- 没有任何需求或 owner doc 描述改动预期行为——禁止在真空中实现（是否存在的判断依据是 `docs/requirements/` 与 `docs/design/`，不是本文件的某个字段）
- 改动项目、数据源或 DolphinScheduler 远端资源的删除路径，而没有测试与 owner doc
- 改动 `IdentityFilter`、`IdentityClient` 或 Admin 身份覆盖层的跨应用身份与租户校验，而没有真实 Admin 会话验证
- 改动凭据处理（`WDATA_DATASOURCE_MASTER_KEY` 加密、DolphinScheduler 令牌、允许连接主机名单）
- 更换固定上游基线（ContiNew Admin 固定提交、补丁集、qData 基线提交）

以上为 `AGENTS.md`、`docs/context/ai-autonomy-policy.md`、事实源冲突规则与计划 / 闭环审计规则之外，本项目专属的硬停条件。

对于不影响用户可见行为、契约、受保护区域或闭环证据的局部歧义，可将假设写入相关文档并按自主度策略推进，同时显式标明待人工复核的假设。

## Notes For AI Agents

- 若本文件为空或过时，在大规模实现前先更新上下文。
- **当前进行中的工作**：查看 `docs/plans/` 下未完成的计划，不在本文件维护。
- AI 自主度默认为 `implement`，受上方文档新鲜度与 `ai-autonomy-policy.md` 受保护区域门控；工作项级自主度标签维护在路线图，不在本文件。
- AI 可依据真实仓库证据修正事实性上下文，但不得在无人工确认时将过时文档标为 `fresh` 或放宽受保护区域。
- 若验证命令尚未替换为真实可执行命令，不得报告验证通过。
- 测试与实验只使用隔离数据库、隔离容器与合成数据，不修改外部 w-continew 工作区、服务器既有容器或真实业务源。
- 凭据与密钥只经运行环境注入，不写入仓库、日志或计划文件。
- 修改 `apps/web` 前先阅读 `apps/web/AGENTS.md`。
