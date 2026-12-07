---
status: active
mission: qdata-migration
work-item: M4-WI17
verify: [backend-verify, backend-postgres-it, real-session-verify, datasource-ledger, reference-baseline, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-07-0930-datasource-entry-semantics-closure-plan 数据源两个入口项目语义的裁定落实

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI17；所有者 2026-12-07 的裁定（方案甲，记录在 `docs/logs/2026/12-07-qdata-migration.md`）；对照分析 `docs/analysis/2026-12-07-0440-datasource-entry-project-semantics.md`
> Related: WI39（数据源域对照台账，本计划更新它的行）；WI18、WI19、WI40（承接落定之后仍未实现的部分）

## Current Baseline

- 所有者的裁定是方案甲，四句话：不建研发侧入口，“项目内能用哪些数据源”继续由有效关联与项目级授权决定；`dpp_assigned` 不再作为行为依据，删除休眠的守卫和它的测试，列先保留；删除数据源保持先解除分配；qData 独立的数据源项目关联接口（7 个端点）不迁。所有者只答复了这一项：台账里其余没有承接工作项的行、WI35 的契约设计、各项环境仍待所有者决定，不在本计划里代为裁定。
- 两个入口的事实以对照分析为准，这里只列本计划用到的三条：qData 的两个入口是同一页面的两份拷贝，差异来自菜单查询参数 type（资产 0、研发 1）；`dpp_assigned` 在 qData 里只有前端在写，后端不据此授权；w-data 没有研发侧入口。
- 守卫在 `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 的 `applyProjects`（353 至 376 行）里，占 356 至 362 行：修改数据源时，如果被移除的项目里有一条有效关联的 `dpp_assigned` 为 `1`，就返回冲突“研发模块创建的项目关联不能从此处移除”。`applyProjects` 的调用方两处，新增与修改。全集命令 `git grep -nE "dpp_assigned|dppAssigned" -- services apps integrations experiments scripts` 现在命中 3 处：守卫、建表脚本 `services/wdata-server/src/main/resources/db/migration/005-datasource.sql` 第 72 行（列定义，默认 `0`，取值 `0` 或 `1`）、被替换的测试。主代码里没有任何路径把该列写成 `1`。
- 测试：`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java` 有 15 项，按 `WDATA_TEST_DB_URL` 门控；被替换的测试在 202 至 215 行（`developmentOwnedProjectAssociationCannotBeRemovedFromTheAssetView`）。全仓库 `@Test` 共 52 处：无门控 13、按 `WDATA_TEST_DB_URL` 门控 36（五个测试类，4 + 15 + 1 + 8 + 8）、按 `WDATA_TEST_DS_BASE_URL` 门控 2、按 `WDATA_TEST_SOURCE_PASSWORD` 门控 1。该测试名在仓库里被引用 4 处：测试自身与台账 3 处（`fields.csv` 第 34 行、`pages.csv` 第 58 行与第 89 行）。
- 关联的现行规则（不变）：修改时对“已有关联与新选关联”的并集逐个检查——平台的查询与分配权限、项目级的查询与分配权限、项目管理员身份（`checkProjects`，337 至 345 行）；所以解除关联与建立关联是同一条规则。删除要求数据源没有有效关联（`delete`，176 至 187 行）。项目创建时负责人自动成为成员并获得项目管理员角色；新建数据源时可以同时分配项目。
- 台账（`docs/references/qdata-1.6.9/ledgers/datasource/`）里受裁定影响的行共 25 行，其中 11 行要改状态，14 行只改备注或证据：

  | 台账 | 行 | 现在 | 目标 |
  | --- | --- | --- | --- |
  | `menus.csv` | 9（2513 数据连接，研发入口） | 未映射 | 有意不同 |
  | `menus.csv` | 10 至 13（2524 至 2527 四个按钮） | 已映射 | 状态不变，备注改写 |
  | `menus.csv` | 14、15（2528、2529 导出、导入） | 未映射 | 状态不变（WI19），备注补一句 |
  | `apis.csv` | 4（`GET /da/dataSource/dpp/list`） | 未实现 | 有意不同 |
  | `apis.csv` | 16（`DELETE /da/dataSource/{ids}/{type}`） | 部分实现，`owner_ledger` 为空 | 状态不变，`owner_ledger` 写 WI19，备注改写 |
  | `apis.csv` | 24 至 30（`/da/dataSourceProjectRel` 的 7 个端点） | 未实现 | 有意不同 |
  | `pages.csv` | 58（项目弹窗多选列） | 有意不同 | 状态不变，备注去掉测试引用 |
  | `pages.csv` | 71（接口函数 `listDaDatasourceByProjectCode`） | 未实现 | 有意不同 |
  | `pages.csv` | 80（接口函数 `removeDppOrDa`） | 部分实现 | 状态不变，备注写明 WI19 |
  | `pages.csv` | 89（处理函数 `selectable`） | 有意不同 | 状态不变，行为与备注改写 |
  | `pages.csv` | 97、104（处理函数 `getList`、`handleAdd`） | 已实现并验证 | 状态不变，备注改写 |
  | `fields.csv` | 34（`da_datasource_project_rel.dpp_assigned`） | 经验证映射 | 保留 |
  | `fields.csv` 第 4 行、`types.csv` 第 6 行 | — | — | 状态不变；`wdata_evidence` 里引用的 `DatasourceService.java:423`（`validate` 方法）随删除位移 |

  台账总览 `README.md` 有四处要跟着改：范围与边界里研发入口那一句、状态取值里菜单一行、未决项里的 WI17 一条与 WI19 一条、需要所有者裁定的行（4 组）。
- 台账校验脚本 `scripts/qdata-reference/ledger.mjs` 的两条约束：`STATUS_SETS.menus` 只有已映射、部分映射、未映射、待所有者裁定四个取值，没有“有意不同”——菜单被裁定为有意不另建时没有可写的终态（写成已映射是不实的迁移声明，留在未映射则一直像有待办）；`--summary` 现在列出 26 行“状态有承接方但没写工作项编号”的行（`apis.csv` 8 行：`editDatasourceStatus` 端点与关联控制器 7 个端点；`pages.csv` 18 行），其中关联控制器 7 行随本裁定有了结论。现在的分布：`menus.csv` 已映射 9、未映射 5；`apis.csv` 已实现并验证 7、部分实现 1、未实现 11、有意不同 1、归属其他域 9；`fields.csv` 保留 27、经验证映射 6；`pages.csv` 已实现并验证 23、已实现待验证 32、部分实现 4、未实现 37、有意不同 13、归属其他域 10；`types.csv` 已实现并验证 1、未实现 22。
- 所有者文档：`docs/design/datasource-management.md` 第 5 行把“研发侧入口”列在尚未实现的部分里，全文没有两个入口的对照，也没有提这条守卫；第 15 行写着“共享数据源的修改与分配要求操作者有所有涉及项目的管理权限”；第 21 行把“普通成员真实浏览器全流程”列在未验证边界。`docs/design/feature-inventory.md` 第 23 行写着“研发侧入口……未迁移，见路线图 M4-WI17 至 M4-WI19”。`docs/design/project-management.md` 没有与数据源关联相关的表述。需求文档 §5.1 的数据源行要求“保留数据源与项目的关联语义”，方案甲下仍然成立。
- 隔离环境：容器 `wdata-p2-local-20261204`（PostgreSQL 16）与 `wdata-p2-local-redis-20261204`（Redis 7.2）现在都处于停止状态，允许启动；宿主端口动态分配，凭据经 `docker inspect` 读取。WI3 留下的 Admin 构建 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar` 存在，晚于它生成的源文件 0 个（被忽略目录下除构建产物与日志外）。端口 18100 与 8100 空闲。本机没有 `psql`，对库执行 SQL 一律经容器内的客户端。WI3 的 Admin 库 `admin_wi3` 是否仍在没有核对（容器停止），本计划不依赖它。
- 业务服务的身份校验：`IdentityFilter` 读取 `Authorization` 与 `X-Tenant-Id`，经 Admin 的 `/wdata-identity/me` 核实；超级管理员或持有 `*:*:*` 的请求直接通过权限检查。业务服务启动时由自己的 Liquibase 建表；业务迁移脚本里没有带模式名的语句。Admin 的 `/wdata-identity/me` 返回当前用户的编号，可以用来填项目的负责人。
- 验证基线 `docs/context/project-context.md`：“Run app locally”一行写着未执行验证；“Unit tests”一行是 `mvn verify` 的 52 项中 13 项通过、39 项跳过；“E2E / integration tests”一行末尾只有一句后端梗概（设置 `WDATA_TEST_*` 变量后运行 `mvn verify`，对应关系见 `docs/input/project-scan.md`），表里没有带一次性库准备步骤与实测数字的后端 PostgreSQL 集成测试专用行。

## Goals

- 方案甲落到代码、所有者文档与台账：守卫移除并有回归测试；设计文档写明 w-data 与 qData 两个入口的对应和有意不同之处；台账里受影响的行按裁定定状态，待所有者裁定的清单相应缩短。
- 这次权限行为的改动具备策略要求的三项证据：所有者文档、后端权限回归、真实 Admin 会话验证。

## Non-Goals

- 不建研发侧入口，也不建项目内的数据源视图；不删除 `dpp_assigned` 列，不改任何迁移脚本。
- 不改删除规则，不实现任务引用检查与导入导出（WI19），不接入其他数据源类型（WI18），不迁移独立的数据源项目关联接口。
- 不裁定台账里其余 19 行没有承接工作项的行（三组）。
- 不做普通成员的真实浏览器全流程，不启动工作台开发服务器（WI19）。
- 不重构握手探针 `scripts/verify-websocket-handshake.mjs`（它属于受保护区域的脚本），不改需求文档。
- 不启动、不停止上述两个容器之外的任何容器；不触碰任何现有服务与真实业务源。

## Task Route

| 要做的事 | 先读 |
| --- | --- |
| 裁定与对照事实 | `docs/logs/2026/12-07-qdata-migration.md`（所有者裁定）、`docs/analysis/2026-12-07-0440-datasource-entry-project-semantics.md` |
| 守卫、关联规则与测试 | `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`、`docs/design/datasource-management.md`、`docs/design/project-management.md` |
| 自治策略与证据要求 | `docs/context/ai-autonomy-policy.md`（受保护区域表第一行、“存疑从严”） |
| 台账 | `docs/references/qdata-1.6.9/ledgers/datasource/README.md`、同目录五份 CSV、`scripts/qdata-reference/ledger.mjs` |
| 隔离环境的启动、登录与一次性库 | `docs/guides/runtime-environment.md`、`docs/testing/2026/12-05.md`（WI3 的环境一节）、`scripts/verify-websocket-handshake.mjs`（登录、公钥加密与来源头的写法）、`scripts/verify-continew-notice.mjs`（取当前用户的端点） |
| 业务接口与入参 | `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectModels.java`、`services/wdata-server/src/main/java/tech/wdata/security/IdentityFilter.java` |
| 记录与提交 | `docs/guides/testing-writing.md`、`docs/guides/log-writing.md`、`docs/guides/doc-maintenance-checklist.md`、`docs/guides/plan-authoring-and-execution.md` |
| 证据的要求 | `docs/lessons/02-universal-claims-need-full-population-check.md`、`docs/skills/common/universal-claim-verification-prompt.md` |

## Infrastructure And Config Prereqs

- JDK 17 编译并运行 `services/wdata-server`（`JAVA_HOME=$(/usr/libexec/java_home -v 17)`）；运行 Admin 的构建需要 JDK 21 及以上（`/usr/libexec/java_home -v 21`）。
- 隔离 PostgreSQL 与 Redis 用上面两个容器；端口在启动后用 `docker port` 读取；凭据由 `docker inspect` 读入 shell 变量，不回显、不落盘。
- 一次性库、角色与口令在运行时生成（如 `openssl rand`），只经同一次 shell 调用里的环境变量传给 Maven 或服务进程，不写入任何文件。宿主机上执行 SQL 的方式是 `docker exec -i wdata-p2-local-20261204 psql -U postgres -d <库> -v ON_ERROR_STOP=1`，SQL 从标准输入送入。
- PostgreSQL 集成测试的库必须是已经执行本项目迁移的隔离库，测试本身不跑 Liquibase：按编号顺序对一次性空库执行 `services/wdata-server/src/main/resources/db/migration/` 下的 `001` 至 `005` 五个 SQL。
- 探针的登录账号是上游初始化数据里的开发账号，即 `apps/web/e2e/helpers.ts` 里 `E2E_USERNAME` 与 `E2E_PASSWORD` 的默认值，运行时从环境注入；`WDATA_DATASOURCE_MASTER_KEY` 运行时生成（32 字节随机数的 Base64）。工具输出里显示层脱敏的占位值不得写回任何文件。
- 每个需要容器的阶段结束时把两个容器恢复为停止，并删除本阶段创建的一次性库与角色。停止自己启动的进程只按启动时记下的进程号，不按名字批量结束进程。
- qData 快照经 `QDATA_SNAPSHOT_DIR` 提供，只当数据读取：不在其中运行任何脚本或工具，不向其中写文件。

## 裁定与落实的对应

| 裁定 | 落实 |
| --- | --- |
| 不建研发侧入口 | 设计文档写明与 qData 两个入口的对应；菜单 2513、研发侧列表端点与它的接口函数行改 `有意不同` |
| `dpp_assigned` 不再作为行为依据，删除休眠的守卫和它的测试，列先保留 | 删守卫；测试换成断言“带标记的关联也能解除”；字段行改 `保留`；主代码不再读写该列 |
| 删除数据源保持先解除分配 | 代码不动；设计文档写明这是与 qData 的有意不同之处；真实会话里验证仍有关联时删除被拒 |
| 独立的数据源项目关联接口不迁 | 7 个端点行改 `有意不同`，从待裁定清单移出 |

## 验证键定义

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `backend-verify` | `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` | exit=0；无门控 13 项通过，其余 39 项跳过 |
| `backend-postgres-it` | 启动 PostgreSQL 容器，建一次性库与角色，按编号顺序执行 `001` 至 `005` 五个 SQL；同一次 shell 调用里设 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD` 后运行同 `backend-verify` 的命令；随后删除一次性库与角色并停止容器 | exit=0；surefire 报告里按 `WDATA_TEST_DB_URL` 门控的五个测试类 tests=36、failures=0、errors=0、skipped=0（`DatasourceServicePostgresTest` 为 15 项，含替换后的测试）；真实 DS 2 项与真实数据源 1 项仍跳过 |
| `real-session-verify` | 隔离 Admin 与业务服务按 Phase 4 启动后，仓库根运行 `node scripts/verify-datasource-association.mjs`（环境变量见 Phase 4） | exit=0；Phase 4 列出的九个检查全部通过 |
| `datasource-ledger` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/ledger.mjs --check --domain datasource` | exit=0 |
| `reference-baseline` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/build.mjs --check` | exit=0 |
| `doc-timeliness` | `node tools/check-doc-timeliness.mjs` | exit=0 |
| `doc-references` | `AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md,docs/testing/2026/12-07.md" node tools/check-doc-references.mjs` | exit=0 |
| `doc-garbled` | 复制真实索引到 `_tmp/garbled-check.index`，`GIT_INDEX_FILE` 指向该副本并 `git add -A -- docs` 后运行 `node tools/check-docs-garbled.mjs --blocking` | exit=0；扫描数量覆盖本次新增的文档文件；真实索引保持为空 |
| `roadmap-structure` | `node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` | exit=0 |

路线图的 WI17 复选框与 Evidence 由协调者在载荷快照之前写入，不是执行者的勾选项。

## Phase 1 — 移除守卫并换测试

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`
Skill: `none`

- [x] Fix: 移除守卫——`applyProjects` 里 356 至 362 行的计数查询、判断、冲突返回与它的右花括号。方法只保留两件事：把被移除项目的有效关联置为无效，为新选的项目写入或恢复关联。`checkProjects`、`delete` 与其余代码不动。
- [x] Fix: 测试 `developmentOwnedProjectAssociationCannotBeRemovedFromTheAssetView` 换成 `projectAssociationIsRemovedRegardlessOfLegacyMarker`，沿用该类的辅助方法、随机租户与清理。安排与原测试相同：建项目、新增带该项目关联的数据源、把这条关联的 `dpp_assigned` 直接更新为 `1`。断言四条：修改时不再带该项目，不抛异常；详情的项目列表为空；库里这条关联的 `valid_flag` 为 `0`、`dpp_assigned` 仍为 `1`（标记原样保留）；再次修改带回该项目，关联恢复为有效。
- [x] Decision: 换测试而不是只删——所有者裁定的原话是删除守卫和它的测试；只删会让“标记列不作为行为依据”这条规则没有任何回归保护，下一次有人按标记加限制时没有测试会失败。新测试断言的正是裁定本身，不引入新产品行为。残余风险：新测试的名字与断言由执行者落实，闭环审计核对它们与裁定逐条对应。
- [x] Proof: `backend-verify` 键 exit=0。
- [x] Proof: `backend-postgres-it` 键 exit=0；替换后的测试名出现在 surefire 报告里，状态是通过。
- [x] Proof: `grep -rn "dpp_assigned" services/wdata-server/src/main` 只命中建表脚本一处；`grep -rn "研发模块创建的项目关联\|developmentOwnedProjectAssociation" services/wdata-server` 零命中。
- [x] No owner-doc update required for this phase（设计文档在 Phase 2 更新，那时行为与文档在同一次交付里一致）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

Exit Criteria:

- [x] `backend-verify` 与 `backend-postgres-it` 两个键在最终代码上 exit=0；surefire 报告的数字与“验证键定义”一致。
- [x] 主代码里 `dpp_assigned` 只剩建表脚本的列定义。

## Phase 2 — 所有者文档

Targets: `docs/design/datasource-management.md`、`docs/design/feature-inventory.md`
Skill: `none`

规范文档用现在时描述当前基线：不写日期、不叙述裁定的经过，经过在日志与对照分析里。

- [x] Fix: `docs/design/datasource-management.md` 的范围一段，把“研发侧入口”从尚未实现的部分里去掉（尚未实现的只剩 Doris 与其他类型、导入导出、任务引用检查）。
- [x] Add: `docs/design/datasource-management.md` 新增一节，写明 w-data 只提供资产侧入口、有意不另建研发侧入口，“项目内能用哪些数据源”由有效的项目关联加项目级授权决定；用一张对照表逐项写明与 qData 的对应与有意不同之处：研发入口菜单与按项目过滤的列表（不另建入口，项目内按已授权项目发现 Schema、表、字段）；在研发入口新增数据源（新增时可以同时分配项目，不区分关联由谁建立）；研发侧新增的关联不能从资产侧解除（建立与解除是同一条规则：对涉及的每个项目都要求平台的查询与分配权限、项目级的查询与分配权限、项目管理员身份）；删除数据源（先解除全部分配才能删除，qData 是任务引用检查后级联删除关联）；独立的数据源项目关联接口（不迁移）。同一节写明 `dpp_assigned` 列保留、默认 `0`、主代码不读不写、不作为行为依据。取舍的来由指向对照分析。
- [x] Fix: `docs/design/feature-inventory.md` 的数据源一行：未迁移的部分改为其他数据源类型、导入导出与任务引用检查，见路线图 M4-WI18 至 M4-WI19；补一句研发侧的数据连接入口有意不另建，对照见 owner doc。
- [x] Decision: 需求文档不改——§5.1 数据源行要求“保留数据源与项目的关联语义”，方案甲保留关联与项目级授权，变化的只是不再区分关联由哪个入口建立；有意不同之处写在设计文档这一处。
- [x] Proof: `doc-timeliness` 键 exit=0。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] 两份文档里不再出现“研发侧入口……尚未实现 / 未迁移”的说法；数据源设计文档里能查到上表五项对照。

## Phase 3 — 台账与总览

Targets: `scripts/qdata-reference/ledger.mjs`、`docs/references/qdata-1.6.9/ledgers/datasource/` 下的 `README.md`、`menus.csv`、`apis.csv`、`pages.csv`、`fields.csv`、`types.csv`
Skill: `none`

- [x] Fix: `scripts/qdata-reference/ledger.mjs` 的 `STATUS_SETS.menus` 加入 `有意不同`（排在未映射之后、待所有者裁定之前）；总览“状态取值”里菜单一行同步，并补一句“经所有者确认不另建的条目写 `有意不同`，在 `note` 写明依据”。菜单行写 `有意不同` 时 `note` 必须非空，由既有的行规则检查。
- [x] Decision: 扩展菜单台账的取值集合，而不是把 2513 写成已映射或留在未映射——已映射会被统计成已迁移的菜单，与事实不符（Hard Rule 13）；未映射表示还有待办，而所有者已经裁定不建。接口、页面、类型三份台账本来就有这个取值，菜单台账缺它。备选：在总览里登记特例而不改集合——那样这一行会永久停留在自相矛盾的状态里。连带影响：后续七个域的菜单台账也可以用这个取值，它们的总览各自由自己的工作项交付。
- [x] Fix: “当前基线”表里的 25 行逐行改到位。各行的目标内容：
  - `menus.csv` 第 9 行改 `有意不同`，备注写明研发入口有意不另建、权限码 `da:dataSource:list` 由资产入口（2336 行）承担、依据 `docs/design/datasource-management.md`；第 10 至 13 行状态不变，备注由“w-data 无研发入口菜单”改为研发入口有意不另建、权限由资产入口按钮承担、页面与行为的逐项对照归 WI40；第 14、15 行状态不变，备注补一句研发入口有意不另建、导入导出在资产入口由 WI19 承接。
  - `apis.csv` 第 4 行与第 24 至 30 行改 `有意不同`；第 4 行备注写明研发入口有意不另建，第 24 至 30 行备注把“是否收窄未指派工作项，列入总览未决项交所有者裁定”改为“有意不迁移”，依据都写 `docs/design/datasource-management.md`。第 16 行状态不变，`owner_ledger` 写 WI19，备注写明删除保持先解除分配是有意不同之处、`{type}` 随研发入口不另建而不适用、任务引用检查由 WI19 承接。
  - `pages.csv` 第 71 行改 `有意不同`，备注写明对应 `apis.csv` 的 `GET /da/dataSource/dpp/list` 行、研发入口有意不另建、依据 `docs/design/datasource-management.md`；第 58、89 行去掉对被替换测试的引用，行为与备注写明 w-data 不按关联来源限制，只按分配权限禁用；第 80 行备注写明 WI19 承接任务引用检查；第 97、104 行备注里属于研发入口形态的分支注明有意不另建，备注里现有的 Playwright 测试引用原样保留（这两行是 `已实现并验证`，检查要求有落在测试文件里的引用）。
  - `fields.csv` 第 34 行改 `保留`，备注写明列保留、默认 `0`、主代码不读不写、不作为行为依据，并引用替换后的测试。
  - `fields.csv` 第 4 行与 `types.csv` 第 6 行的 `wdata_evidence` 里，`DatasourceService.java` 的行号改为删除后 `validate` 方法所在行，以删除后的文件现算。
- [x] Fix: 总览 `README.md`：范围与边界里研发入口那一句改为研发入口有意不另建（依据写设计文档），页面与行为的逐项对照仍归 WI40；未决项里删去 WI17 一条，WI19 一条补上 `DELETE /da/dataSource/{ids}/{type}` 行的任务引用检查；“需要所有者裁定的行”删去关联控制器一组，剩三组。
- [x] Add: 统计块用 `node scripts/qdata-reference/ledger.mjs --write --domain datasource` 重新生成，不手写数字。
- [x] Proof: `datasource-ledger` 键 exit=0；`--summary` 打印的分布是——`menus.csv` 已映射 9、未映射 4、有意不同 1；`apis.csv` 已实现并验证 7、部分实现 1、未实现 3、有意不同 9、归属其他域 9；`fields.csv` 保留 28、经验证映射 5；`pages.csv` 已实现并验证 23、已实现待验证 32、部分实现 4、未实现 36、有意不同 14、归属其他域 10；`types.csv` 不变——“状态有承接方但未写工作项编号”的行 19 条（`apis.csv` 1 条、`pages.csv` 18 条），与总览里逐行列出的三组逐条对应。
- [x] Proof: 全集命令三条，结果写进报告：五份 CSV（`menus.csv`、`apis.csv`、`pages.csv`、`fields.csv`、`types.csv`）里 `grep -c "WI17"` 各自为 0；`git grep -n "developmentOwnedProjectAssociation"` 只命中本计划自身（计划原文不改；代码、台账与日志里没有残留）；`grep -no "DatasourceService.java:[0-9]*"` 在这五份 CSV 里列出的每个行号都用 `sed -n` 核对过指向的内容。
- [x] Proof: 取值扩展有效——把整个台账目录（五份 CSV、`scope.json`、`README.md`；校验脚本的入口要从域目录读 `scope.json`）复制到 `_tmp/` 下，`LEDGER_ROOT` 只在这里设置，在副本上做两个反例：把一条菜单行的状态改成集合外的值；把一条菜单行改成 `有意不同` 但清空备注。各运行一次 `--check`，两次都 exit=1 并打印对应差异。
- [x] No owner-doc update required for this phase（依据的设计文档已在 Phase 2 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `datasource-ledger` 与 `reference-baseline` 两个键 exit=0，`--summary` 的分布与上面列出的逐项相等。
- [x] 台账里没有任何单元格再引用被替换的测试名，也没有把 WI17 写成待办。

## Phase 4 — 真实 Admin 会话验证

Targets: `scripts/verify-datasource-association.mjs`（新）、`docs/testing/2026/12-07.md`（新）、`docs/guides/runtime-environment.md`、`docs/design/datasource-management.md`（补验证记录的指针）
Skill: `none`

守卫是项目关联上的权限行为。它所在的类不在策略表点名的四个组件里，按“存疑从严”仍按第一行处理：`plan-first`，证据三项齐备——所有者文档（Phase 2；项目角色模型见 `docs/design/project-management.md`，不需要改）、后端权限回归（Phase 1 的 `backend-postgres-it`，含跨租户、越权、撤销授权、仅创建者可改未分配数据源等既有用例）、真实 Admin 会话验证（本阶段）。

- [x] Add: `scripts/verify-datasource-association.mjs`，零依赖的 Node 脚本，只对隔离环境运行。接口约定：
  - 必需的环境变量：`WDATA_ADMIN_URL`（如 `http://127.0.0.1:18100`）、`WDATA_BUSINESS_URL`（如 `http://127.0.0.1:8100`）、`E2E_USERNAME`、`E2E_PASSWORD`、`WDATA_PROBE_SQL_COMMAND`（JSON 数组，给出一条命令的前缀：它从标准输入读 SQL、把结果按行输出且不带表头与行数，文档里的取值是 `docker exec -i wdata-p2-local-20261204 psql -U postgres -d <一次性业务库> -tA -v ON_ERROR_STOP=1`）。另有两个非必需变量：`WDATA_ADMIN_ALLOWED_ORIGIN`、`WDATA_ADMIN_TENANT_ID`。缺任一必需变量 exit=2。
  - 退出码：全部检查通过 exit=0；任一检查失败 exit=1；前置失败（环境变量缺失、登录失败、服务不可达、SQL 通道自检失败——`SELECT 1` 不是 `1`，或 `da_datasource_project_rel` 所在的模式不是恰好一个）exit=2。
  - 按顺序做九个检查，每个检查打印预期与观察到的行为，并输出一行汇总：

    | 序号 | 检查 | 预期 |
    | --- | --- | --- |
    | 1 | 登录 Admin，取当前用户编号 | 登录成功，拿到访问令牌、租户编号与用户编号 |
    | 2 | SQL 通道自检 | `SELECT 1` 返回 `1`；从 `information_schema.tables` 查 `da_datasource_project_rel` 所在的模式，恰好一个，之后的 SQL 都带上这个模式名 |
    | 3 | 新建项目，负责人是当前用户 | 成功 |
    | 4 | 新增一个停用的数据源并关联该项目（口令运行时随机生成） | 成功；详情的项目列表恰为该项目 |
    | 5 | 把这条关联的 `dpp_assigned` 置为 `1` | SQL 更新恰好影响 1 行；读回 `dpp_assigned` 为 `1`、`valid_flag` 为 `1` |
    | 6 | 关联仍在时删除数据源 | 被拒（冲突），数据源仍在——删除保持先解除分配 |
    | 7 | 修改数据源，不再带该项目 | 成功；详情的项目列表为空；读回 `dpp_assigned` 仍为 `1`、`valid_flag` 为 `0` |
    | 8 | 删除数据源，再删除项目 | 都成功 |
    | 9 | 不带 `Authorization` 调用修改接口 | 被拒（未认证） |

  - 约束：不打印令牌、口令与主密钥；结束时登出；任一检查失败后同样执行清理（先解除残留的关联，再删数据源与项目）并报告清理结果——退出码按失败的检查记为 1，有残留时另外打印残留的数据源与项目编号。登录、公钥加密与来源头的写法参照握手探针。
- [x] Decision: 探针自己置标记并断言置位成功，而不是由操作者另跑一条 SQL——没有标记的真实会话验证在这次改动前后都能通过，构成不了这次改动的证据；置位由探针断言（恰好 1 行、读回为 `1`），这条命令单独 exit=0 才说明“带标记的关联在真实会话里也能解除”。备选：两段式（先出编号、人工执行 SQL、再验证）——验证键会依赖一段不在命令里的手工步骤，闭环审计者重跑时可能只跑了后半段。
- [x] Decision: 新探针自带登录代码，不从握手探针里抽共享模块——握手探针是受保护区域（Admin 身份覆盖层与凭据传输）列在代码仓库地图里的脚本，重构它不在这次裁定的范围里，按策略要先问所有者；重复的是读公钥、加密口令、登录约百行。残余风险：两处登录代码将来要同步改；把两处合并作为建议单独提给所有者，不在本计划里做。
- [x] Add: 启动隔离环境（做法以 `docs/guides/runtime-environment.md` 与 WI3 记录的环境一节为准）：启动两个容器；新建一次性 Admin 库（不沿用 WI3 的 `admin_wi3`）与一次性业务库及角色，两个库各归自己的一次性角色所有；业务库按运行环境指南的形状准备——独立模式 `wdata` 归一次性角色所有，`WDATA_DB_URL` 带 `?currentSchema=wdata`；用 JDK 21 以 dev 配置启动 Admin（`127.0.0.1:18100`，Redis 库索引取一个 `DBSIZE` 为 0 的索引并记录，日志重定向到被忽略目录下的文件），首次启动由 Liquibase 建表；验证码两步的顺序不能反——先在 Admin 库把 `LOGIN_CAPTCHA_ENABLED` 改为 `0`，再删除 Redis 里该选项的缓存键并核对；用 JDK 17 启动业务服务（`WDATA_PORT=8100`、`WDATA_BIND_ADDRESS=127.0.0.1`、`WDATA_IDENTITY_BASE_URL` 指向 Admin、`WDATA_DB_URL`、`WDATA_DB_USER`、`WDATA_DB_PASSWORD` 指向一次性业务库与角色、`WDATA_DS_ENABLED=false`、运行时生成的 `WDATA_DATASOURCE_MASTER_KEY`），由它的 Liquibase 建表。两个服务都只在回环地址监听。
- [x] Proof: `real-session-verify` 键 exit=0，九个检查全部通过；把输出（不含任何凭据）记进测试记录。
- [x] Add: `docs/testing/2026/12-07.md`（当日第一份记录，新建文件），一级标题点明是 WI17 的真实隔离 Admin 会话验证；按 `docs/guides/testing-writing.md` 与 WI3 记录的结构写：基本信息、环境（库名、端口、版本，不含凭据）、启动与清理的命令（凭据位置写占位说明）、九个检查的预期与观察到的对照表、运行产物、验证范围（只覆盖超级管理员这一个账号经 HTTP 接口的流程；没有启动工作台，没有普通成员与浏览器，这两项由 WI19 承接）、是否需要后续跟进。这份记录经 `doc-references` 键点名扫描，反引号里的路径必须真实存在，不把快照里的路径写进反引号。
- [x] Fix: `docs/guides/runtime-environment.md` 增加一小节“在隔离实例上运行数据源项目关联探针”（现在时）：前置是 Admin 与业务服务都按前文启动、验证码已关闭；所需环境变量、退出码、脚本会新建并删除自己的合成数据、只对隔离环境运行。
- [x] Fix: `docs/design/datasource-management.md` 的“限制与未验证边界”补一句已验证的范围并指向 `docs/testing/2026/12-07.md`；“普通成员真实浏览器全流程”仍留在未验证之列。
- [x] Add: 清理并核对——停止业务服务与 Admin 进程，删除两个一次性库与一次性角色，清空本次用过的 Redis 库索引，把两个容器恢复为停止；用 `docker ps` 与端口检查确认，结果记进测试记录。`admin_wi3` 与 WI3 留下的其他状态不动。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

Exit Criteria:

- [x] `real-session-verify` 键 exit=0；测试记录里九个检查的预期与观察逐项对应。
- [x] 两个容器处于停止状态，一次性库、角色与 Redis 库索引已清理，18100 与 8100 端口空闲。

## Phase 5 — 文档对齐与最终证明

Targets: `docs/context/codebase-map.md`、`docs/context/project-context.md`、`docs/logs/2026/12-07-qdata-migration.md`、`docs/logs/index.md`
Skill: `none`

- [x] Fix: `docs/context/codebase-map.md` 的 Scripts 一行补上数据源项目关联探针及其用途。
- [x] Fix: `docs/context/project-context.md` 的验证命令表：“Run app locally”一行改为范围有限的已验证——在隔离环境启动 Admin 与业务服务、经真实登录会话调用数据源项目关联接口的探针实测 exit=0，指向测试记录；工作台开发服务器对真实后端的启动仍未验证。新增一行“后端 PostgreSQL 集成测试”，写明启用条件、一次性库要先执行 `001` 至 `005`、实测数字（36 项真实运行并通过，另 3 项跳过），并注明跳过不是通过。
- [x] Add: 路线图专用日志追加条目：`AI decision:` 若干条（换测试而不是只删；菜单台账的取值集合加 `有意不同`；两行保持部分实现并交给 WI19；探针自己置标记；不重构握手探针；验证范围只覆盖超级管理员）与一条 `Verification:` 状态行。`docs/logs/index.md` 的当日一行相应补写。
- [x] Proof: 九个验证键在最终代码与文档上全部 exit=0（`backend-verify`、`backend-postgres-it`、`real-session-verify` 的结果取自 Phase 1 与 Phase 4 在最终代码上的运行；之后代码有改动就重跑）。
- [x] Proof: `git status --porcelain` 列出的路径只落在 `services/wdata-server/src/main/java/tech/wdata/datasource/`、`services/wdata-server/src/test/java/tech/wdata/datasource/`、`scripts/verify-datasource-association.mjs`、`scripts/qdata-reference/ledger.mjs` 与 `docs/` 之下。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。

Exit Criteria:

- [x] 九个验证键 exit=0；改动范围与上一条 Proof 一致；日志条目齐备。

## Execution

- Executor: s-wi17-exec-01

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r2-20261207-2026-12-07-0930-datasource-entry-semantics-closure-plan-1-61511c69 to s-wi17-review-01
- 2026-12-07：iteration 1，共识 passes draft review #review-r2-20261207-2026-12-07-0930-datasource-entry-semantics-closure-plan-1-61511c69
  独立评审（冷启动会话；除通过后把 frontmatter 翻为 active 外只读）结论 passes draft review：无 P0、P1。基线断言逐条用只读命令复核全部相符——守卫与测试的行号、测试计数 52 = 13 + 36 + 2 + 1、被替换测试名的 4 处引用、台账受影响的 25 行与 `--summary` 实跑出的 26 行、所有者文档的行号、隔离环境的现状；按 `ledger.mjs` 的行规则、总览检查与 `--summary` 的口径把 Phase 3 末态逐条推演，目标分布与 19 行待裁定清单全部相容；对五份 CSV 穷举研发入口、`dpp_assigned`、被替换测试与 WI17 的提及行，计划清单无遗漏；策略归类、探针九个检查的证据力、菜单台账的取值扩展与格式检查均通过。P2 两项——两个复选项的类型标签 Remove、Replace 不在指南的五个标签之内；基线里“表里没有带隔离库运行 PostgreSQL 集成测试的命令”过宽，验证基线那一行末尾有一句后端梗概。P3 五项——探针的 SQL 通道没有提模式；反例副本要含 `scope.json`；`pages.csv` 第 71 行只写了改状态；行号核对的全集没有点名五份 CSV；“尽力清理”语义偏软。没有核实的：Maven、探针与容器都没有运行；`admin_wi3` 是否仍在。
  协调者修订（评审结论之后落盘，都是评审点到的收窄，不改阶段、复选框数量与验证键）：两个复选项改标 Fix；基线那句改为“只有一句后端梗概……没有带一次性库准备步骤与实测数字的专用行”；探针的 SQL 通道自检加一步模式发现（`da_datasource_project_rel` 所在的模式恰好一个才继续，之后的 SQL 带模式名），业务库按运行环境指南的形状准备（独立模式、连接串带 `currentSchema`）；反例副本写明含 `scope.json` 与 `README.md`；`pages.csv` 第 71 行写明备注内容；行号核对点名五份 CSV；探针失败时同样执行清理并报告结果与残留编号。

## Verification

- pass backend-verify final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass backend-postgres-it final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass real-session-verify final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass datasource-ledger final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass reference-baseline final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass doc-timeliness final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass doc-references final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass doc-garbled final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- pass roadmap-structure final-20261207 exit=0 payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327
- payload 7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327 base=d8642b95e5b4c5cda6ff7aeb49c0e31096727d19 paths=["docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/guides/runtime-environment.md","docs/logs/2026/12-07-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-07-0930-datasource-entry-semantics-closure-plan.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-1.6.9/ledgers/datasource/apis.csv","docs/references/qdata-1.6.9/ledgers/datasource/fields.csv","docs/references/qdata-1.6.9/ledgers/datasource/menus.csv","docs/references/qdata-1.6.9/ledgers/datasource/pages.csv","docs/references/qdata-1.6.9/ledgers/datasource/types.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-07.md","scripts/qdata-reference/ledger.mjs","scripts/verify-datasource-association.mjs","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java"]
## Closure

- dispatch audit #audit-a1-20261207-2026-12-07-0930-datasource-entry-semantics-closure-plan-1-1431c2a5 to s-wi17-audit-01
- accepted #audit-a1-20261207-2026-12-07-0930-datasource-entry-semantics-closure-plan-1-1431c2a5: passes closure audit——闭环审计者 s-wi17-audit-01 为冷启动独立会话，区别于草稿评审者 s-wi17-review-01 与执行者 s-wi17-exec-01。载荷重算与计划里的 payload 行逐字一致；九个验证键由审计者独立重跑全部 exit=0（无门控一轮 52 项中 13 通过、39 跳过；带一次性隔离库的一轮门控的五个测试类 36 项全部通过、另 3 项跳过；探针 9/9；台账 `--summary` 的分布与 19 行待裁定清单逐项相等；Phase 3 的两个反例由审计者复做均被拒绝）。主代码相对基线只删了守卫 7 行，新测试在守卫存在时必然失败，探针第 5、7 两个检查是这次改动的判别性证据；五份 CSV 相对基线恰好 25 行变化，与计划逐格一致，没有裁定之外的行，也没有别处枚举菜单台账状态而未同步的文档；设计文档、特性清单、运行环境指南、验证基线、仓库地图、测试记录、日志与路线图的改动逐项核实属实，协调者快照前的五处更正逐条属实，记录评估是经过考虑的否定结论。环境清理后两个容器停止、端口空闲、没有残留的一次性库与角色。P3 三条不阻断并在此如实记录：测试记录里的动态端口与 Admin 一次性库名、角色名所依赖的就绪标记已随清理删除，审计者只复核了其中的子集；记录写运行两次而只列了一套库名；执行者留在被忽略目录里的生命周期脚本有一处写法晦涩（不在载荷内）。payload=7d1076528636518f2597741b2a4790d898e6fc5c3166f87d185d50e24b9c3327 ownership=whole-files
## Deferred But Adjudicated

### 项目内的数据源视图

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 所有者裁定的是不另建研发侧入口；项目内按已授权项目发现 Schema、表、字段已经具备，“项目内数据源列表”视图没有立过需求。
- Successor Required: `no`（重开事件：WI19 做普通成员真实浏览器全流程时，如果普通成员在项目内找不到可用数据源的入口，另立工作项请所有者决定）

### 研发入口页面其余行为的逐项对照

- Classification: `watch-only residual`
- Why Not Blocking Closure: 入口不另建已经落定在设计与台账里；研发入口页面与资产页面之间的逐项差异由数据研发与集成域的台账对照。
- Successor Required: `yes`（WI40）

### 任务引用检查与数据源导入导出

- Classification: `watch-only residual`
- Why Not Blocking Closure: 不在所有者这次裁定的四句话里；台账里对应的行保持指向 WI19。
- Successor Required: `yes`（WI19）

### 普通成员的真实浏览器全流程

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划的真实会话验证只覆盖超级管理员一个账号经接口的流程；设计文档把它留在未验证之列。
- Successor Required: `yes`（WI19）

### 台账里其余 19 行没有承接工作项的行

- Classification: `watch-only residual`
- Why Not Blocking Closure: 所有者只答复了 WI17 这一项；行内状态开关、项目选择弹窗的搜索与列、列表交互三组仍列在总览的待裁定清单里，不代所有者立工作项。
- Successor Required: `no`（重开事件：所有者对这三组作出裁定）
