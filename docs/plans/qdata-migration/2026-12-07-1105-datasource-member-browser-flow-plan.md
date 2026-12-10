---
status: active
mission: qdata-migration
work-item: M4-WI19
verify: [web-check, e2e-typecheck, suite-scope, runner-faults, mock-datasource, real-stack-e2e, e2e-diagnostics, backend-verify, datasource-ledger, reference-baseline, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-07-1105-datasource-member-browser-flow-plan 普通成员经真实后端使用数据源的浏览器全流程验证

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI19（所有者 2026-12-07 裁定“拆分并收窄”，记录在 `docs/logs/2026/12-07-qdata-migration.md`）；对照分析 `docs/analysis/2026-12-07-1040-datasource-import-export-and-task-reference.md`（经独立事实核查）
> Related: WI17（数据源项目关联，交付了隔离全栈上的接口探针）；WI21（承接删除数据源前的任务引用检查）；WI15（并发撤权与多节点）

## Current Baseline

- 所有者的裁定有三句：WI19 只做“普通成员经真实后端使用数据源的浏览器全流程验证”；数据源导入导出按有意不同结案；删除数据源前的任务引用检查归 WI21。连带要落定的文件：路线图两行（已改写）、设计文档、特性清单、台账里指向导入导出的 12 行与指向任务引用检查的 2 行。
- 台账里指向导入导出的 12 行与指向任务引用检查的 2 行（`docs/references/qdata-1.6.9/ledgers/datasource/`）：`menus.csv` 第 7、8 行（2341、2342 导出、导入，未映射）与第 14、15 行（2528、2529，未映射）；`apis.csv` 第 8 行（`POST /da/dataSource/export`）与第 9 行（`POST /da/dataSource/importData`），未实现；`pages.csv` 第 110 至 115 行（handleExport、handleImport、importTemplate、submitFileForm、handleFileUploadProgress、handleFileSuccess），未实现；`apis.csv` 第 16 行（`DELETE /da/dataSource/{ids}/{type}`，部分实现，`owner_ledger` 为 WI19）；`pages.csv` 第 80 行（接口函数 `removeDppOrDa`，部分实现，备注写着 WI19）。五份 CSV 与总览里提到 WI19 的只有这 14 行与总览“留给各工作项的未决项”里的 WI19 一条。现在的分布：`menus.csv` 已映射 9、未映射 4、有意不同 1；`apis.csv` 已实现并验证 7、部分实现 1、未实现 3、有意不同 9、归属其他域 9；`fields.csv` 保留 28、经验证映射 5；`pages.csv` 已实现并验证 23、已实现待验证 32、部分实现 4、未实现 36、有意不同 14、归属其他域 10；`types.csv` 已实现并验证 1、未实现 22；`--summary` 列出 19 行没有工作项编号的行。
- 所有者文档里要跟着改的三处：`docs/design/datasource-management.md` 第 5 行把“导入导出”列在尚未实现的部分里，第 18 行的对照表写着“任务引用检查由 WI19 承接”，第 35 行把“普通成员真实浏览器全流程”列在未验证边界；`docs/design/feature-inventory.md` 第 23 行写着“其他数据源类型、导入导出与任务引用检查未迁移，见路线图 M4-WI18 至 M4-WI19”。
- 对照分析里与本计划直接相关的三条事实：qData 的数据源导入导出在固定快照里从界面上走不通（两个页面的模板没有接入口，脚本里的路径与控制器对不上，导入模板借用的是用户模板），后端导出把含密码密文的整列连接配置原样写出、导入不做名称、类型与配置的校验；任务引用检查查的是研发任务节点参数里的数据源编号，而 w-data 现在没有数据研发任务。
- 授权模型（`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`，均经命令核对）：分配与解除关联时，对涉及的每个项目要求平台的查询与分配权限码、项目级的查询与分配权限码，并且是项目管理员——否则返回 403“需要关联项目的管理员权限”（`checkProjects`，337 至 345 行）；未分配的数据源只有创建者与超级管理员能修改、删除（349 行）；发现 Schema、表、字段时要求项目成员身份、项目级的 `da:dataSource:query` 与有效关联，数据源停用或未分配时返回 404（`metadata`，257 至 270 行）。平台权限码 7 个（list、query、add、edit、remove、test、assign），没有导出与导入的权限码。
- 项目可见性（`services/wdata-server/src/main/java/tech/wdata/project/ProjectService.java` 第 51 至 65 行）：非超级管理员只看得到自己有效成员、所任角色含 `att:project:query` 的项目，且自己要有平台的 `att:project:query`，否则一个也看不到。项目级权限码共 14 个，其中与数据源有关的是 `da:dataSource:query` 与 `da:dataSource:assign`；每个项目创建时生成系统项目管理员角色 `gly`，拥有全部 14 个，负责人自动获得。
- 生效时机：业务服务每个请求都实时查库并调用 Admin 的 `/wdata-identity/me`，没有任何缓存；Admin 在改角色权限、给用户派角色或摘角色之后刷新在线用户的会话上下文。所以撤销平台权限、项目角色或成员身份对已登录的会话立即生效。
- 工作台的权限门控（`apps/web/src/routes/(main)/(app)/asset/datasource/-components/`）：列表没有 `da:dataSource:list` 时显示“没有查看数据连接的权限。”；行内的测试连接要求 test 与 edit，详情与表结构要求 query，编辑要求 edit，删除要求 remove，页头“新增数据连接”要求 add（`datasource-list.tsx:52-53、107-117、165-189`）。表单里所属项目的复选框在缺少平台 `da:dataSource:assign`、或缺该项目级 `da:dataSource:assign` 时禁用，项目列表取自 `/wdata/projects/current`（`datasource-form.tsx:79、339、351-355`）。表结构抽屉的项目下拉只列该数据源已分配、且当前用户有项目级 `da:dataSource:query` 的项目（`datasource-metadata.tsx:156-158`）。当前项目只保存在内存里，为空时数据源页照常可用。
- 在 Admin 里准备普通成员的途径（源码在工作树被忽略目录 `_tmp/continew-admin-wi3/` 下，是固定提交加重放补丁与覆盖层）：创建角色 `POST /system/role`；给角色授菜单 `PUT /system/role/{id}/permission`（菜单编号列表）；创建用户 `POST /system/user`，必填用户名、昵称、口令（RSA 公钥加密后传输）、性别、所属部门编号、角色编号列表（`UserReq.java:54-120`）；改用户的角色 `PATCH /system/user/{id}/role`；删除用户与角色是批量删除接口，请求体为编号列表。超级管理员按角色编码 `super_admin` 判定；默认租户编号 0，登录响应里的租户编号就是它。会挡住自动化登录的只有登录验证码——种子默认开启（`main_data.sql:221`），关闭要两步、顺序不能反；口令有效期种子是 0（永不过期），没有“首次登录必须改密”的开关，连续输错口令 5 次锁 5 分钟。
- 覆盖层的菜单种子（`integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/`）：编号 900000000000000001 至 025 共 25 行。数据资产目录 …017、数据连接菜单 …018，按钮 …019 list、…020 query、…021 add、…022 edit、…023 remove、…024 test、…025 assign；基础管理目录 …001、项目管理菜单 …002，按钮 …003 list、…004 query、…005 add、…006 edit、…007 remove、…008 成员列表、…009 添加成员、…010 移除成员、…011 分配成员角色、…012 至 …016 项目角色。上游种子里没有任何角色被授予这些菜单，普通角色要显式授权。
- 业务侧的项目成员与角色接口（`services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java`，前缀 `/wdata/projects`）：加成员 `POST /{id}/members`；移除成员 `DELETE /{id}/members/{userId}`；建项目角色 `POST /{id}/roles`（权限码列表）；给成员派角色 `PUT /{id}/members/{userId}/roles`（角色编号列表）；删除项目角色 `DELETE /{id}/roles/{roleId}`。授予或收回的项目权限不能超过操作者自己具备的。
- 业务服务连接数据源目标时只连允许名单里的主机与端口（`WDATA_DATASOURCE_ALLOWED_HOSTS`，形如 `host:port`，空名单拒绝一切连接，`PgDatasourceConnector.java:173、194`），连接后强制只读，只读取元数据；目标库账号有连接库、使用模式的权限即可，列表与字段走 JDBC 元数据。凭据操作需要 `WDATA_DATASOURCE_MASTER_KEY`。
- 浏览器测试基础设施（`apps/web`）：真实后端的套件已有先例 `playwright.websocket.config.ts`——开发服务器固定 `localhost:5173`（刷新 Cookie 的白名单要求），经环境变量把 `VITE_API_BASE_URL` 指向隔离后端，`reuseExistingServer: false`，trace、video、截图全关，reporter 只用 list，浏览器经 `WDATA_E2E_BROWSER` 指定。默认配置 `playwright.config.ts` 用 `testIgnore` 排除五类文件（57 至 72 行）；默认真实后端套件只做过 `--list` 核对（29 条），没有执行。模拟用例 `e2e/datasource.spec.ts` 里的中文语义定位（按钮名、字段标签、复选框、下拉）与 `e2e/helpers.ts` 的界面登录流程可以直接用于真实后端。`e2e:typecheck` 覆盖 `apps/web/e2e/tsconfig.json` 的 include 列出的内容——`e2e/` 下的全部用例与四份点名的 Playwright 配置，新增配置要加进这个列表。
- 隔离环境：WI17 把“两个允许的容器 + 一次性 Admin 库与业务库 + Admin + 业务服务”的启动与清理跑通了（`docs/testing/2026/12-07.md`），但那次的生命周期脚本留在被忽略的目录里、没有入库，带环境的验证键要靠复制它来重跑。两个容器现在处于停止状态；WI3 留下的 Admin 构建在 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`。
- 验证基线 `docs/context/project-context.md`：“Run app locally”一行是范围有限的已验证——工作台开发服务器对真实后端的启动仍未验证；“E2E / integration tests”一行记着默认真实后端套件只核对过清单。`docs/design/datasource-management.md` 第 35 行把“普通成员真实浏览器全流程”列为未验证。

## Goals

- 一条可重复的命令，在一个命令里拉起隔离全栈（Admin、业务服务、工作台开发服务器、真实连接目标），跑完普通成员的数据源浏览器全流程并清理干净；闭环审计者与后续工作项不经聊天就能重跑。
- 全流程覆盖：菜单与按钮随平台权限变化、新增、项目分配与解除、越权被拒、他人未分配数据源的保护、元数据发现的项目范围、撤销项目授权与平台权限后立即生效。
- 范围裁定落到设计文档、特性清单与台账；验证基线与未验证边界据实更新。

## Non-Goals

- 不做数据源导入导出，不做任务引用检查（所有者已裁定）；不建研发侧入口。
- 除 Phase 4 中经所有者授权的数据源详情刷新修复外，不改产品代码；其他缺陷按 Phase 4 的规则处置。
- 不执行默认真实后端套件（只核对新用例不在它的清单里）；不做并发撤销多名管理员与多节点验证（WI15）；不启动 DolphinScheduler 或 Doris 容器。
- 不重构 WI17 的探针与握手探针；不合并两处登录代码。

## Task Route

| 要做的事 | 先读 |
| --- | --- |
| 裁定与事实 | `docs/logs/2026/12-07-qdata-migration.md`（末尾两条所有者决定）、`docs/analysis/2026-12-07-1040-datasource-import-export-and-task-reference.md` |
| 授权模型与设计文档 | `docs/design/datasource-management.md`、`docs/design/roles-and-permissions.md`、`docs/design/project-management.md`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/main/java/tech/wdata/project/` |
| 台账 | `docs/references/qdata-1.6.9/ledgers/datasource/README.md`、同目录五份 CSV、`scripts/qdata-reference/ledger.mjs` |
| 工作台改动 | `apps/web/AGENTS.md`、`apps/web/playwright.websocket.config.ts`、`apps/web/playwright.config.ts`、`apps/web/e2e/`（helpers、selectors、datasource.spec.ts）、数据源页面组件 |
| Admin 侧接口 | `_tmp/continew-admin-wi3/continew-system/src/main/java/top/continew/admin/system/controller/`、同模块 `model/req/`、`integrations/continew-admin/overlay/` 下的菜单种子与 `/wdata-identity/me` |
| 隔离环境 | `docs/guides/runtime-environment.md`、`docs/testing/2026/12-07.md`、`scripts/verify-datasource-association.mjs`（登录、RSA 加密、来源头的写法）、被忽略目录里的 `_tmp/wi17-phase4-env.sh`（上一次的生命周期脚本，可参照，不直接交付） |
| 记录与提交 | `docs/guides/testing-writing.md`、`docs/guides/log-writing.md`、`docs/guides/doc-maintenance-checklist.md`、`docs/guides/plan-authoring-and-execution.md` |
| 证据的要求 | `docs/lessons/`、`docs/skills/common/universal-claim-verification-prompt.md` |

## Infrastructure And Config Prereqs

- 前端：在 `apps/web` 内执行，`pnpm --version` 必须是 12.9.1；浏览器经 `WDATA_E2E_BROWSER` 指向系统 Chrome；端口 5173、18100、8100 必须空闲（5173 用 localhost，刷新 Cookie 的白名单只认它）。
- 后端：JDK 17 构建并运行 `services/wdata-server`；运行 Admin 的构建需要 JDK 21 及以上；Admin 的可运行包按 `docs/guides/runtime-environment.md` 准备（`scripts/prepare-continew-admin.sh` 重放并构建）。
- 隔离 PostgreSQL 与 Redis 只用容器 `wdata-p2-local-20261204` 与 `wdata-p2-local-redis-20261204`；凭据经 `docker inspect` 读入变量；每个阶段结束时两个容器恢复为停止。
- 运行时生成、只经环境传递的东西：一次性 Admin 库、业务库、目标库与各自的角色及口令；普通成员的口令；`WDATA_DATASOURCE_MASTER_KEY`。管理员账号是 `apps/web/e2e/helpers.ts` 里 `E2E_USERNAME` 与 `E2E_PASSWORD` 的默认值。任何口令、令牌、密钥都不写入文件、不回显；工具输出里显示层脱敏的占位值不得写回任何文件。
- qData 快照经 `QDATA_SNAPSHOT_DIR` 提供，只当数据读取。
- 业务服务不改产品代码，构建产物沿用现有源码构建：`mvn verify` 产出业务服务的可运行包；前端仅按 Phase 4 修复数据源详情。

## 验证键定义

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `web-check` | `cd apps/web && pnpm check` | exit=0 |
| `e2e-typecheck` | `cd apps/web && pnpm e2e:typecheck` | exit=0 |
| `suite-scope` | `cd apps/web && pnpm exec playwright test --list` 与 `cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts --list` | 两次都 exit=0；默认套件仍是 29 条且不含 `datasource-permissions.spec.ts` 与 `safe-diagnostics.spec.ts`；新配置恰为 Phase 3 表里的 11 条 |
| `runner-faults` | `bash scripts/test-isolated-stack.sh` | exit=0；模拟清理失败、就绪超时、日志脱敏及两实例同时起跑，证明后者无副作用、首个完成后可再次运行、异常退出后按安全策略恢复锁；被中断时停止本次命令的整棵进程树且无关进程不受影响；失败不得误报成功 |
| `mock-datasource` | `cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts` | exit=0；包含新增详情刷新、加载和失败态回归 |
| `real-stack-e2e` | 仓库根：`bash scripts/isolated-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` | exit=0；WI17 的探针九个检查全过（同一次环境里的回归）；新套件 11 条全部通过；命令结束后两个容器停止、三个端口空闲、没有残留的一次性库与角色 |
| `e2e-diagnostics` | `cd apps/web && WDATA_E2E_BROWSER=… pnpm e2e:diagnostics` | exit=0；权限套件的密码填写失败、服务端异常消息、失败时写入测试产物的页面快照三条泄漏路径与 WI17 探针的五个场景全部通过；驱动先核对四条设计内的失败确实发生、至少三份 `error-context.md` 被写出，再确认 reporter 输出与测试产物里没有运行时生成的哨兵；不需要后端，不占 5173 |
| `backend-verify` | `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify` | exit=0；52 项里 13 项通过、39 项跳过（本计划不改后端，作为基线守卫） |
| `datasource-ledger` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/ledger.mjs --check --domain datasource` | exit=0 |
| `reference-baseline` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/build.mjs --check` | exit=0 |
| `doc-timeliness` | `node tools/check-doc-timeliness.mjs` | exit=0 |
| `doc-references` | `AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md,docs/testing/2026/12-07.md" node tools/check-doc-references.mjs` | exit=0 |
| `doc-garbled` | 复制真实索引到 `_tmp/garbled-check.index`，`GIT_INDEX_FILE` 指向该副本并 `git add -A -- docs` 后运行 `node tools/check-docs-garbled.mjs --blocking` | exit=0；扫描数量覆盖本次新增与改动的文档文件；真实索引保持为空 |
| `roadmap-structure` | `node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` | exit=0 |

路线图的 WI19 复选框与 Evidence 由协调者在载荷快照之前写入，不是执行者的勾选项。`real-stack-e2e` 里 WI17 的探针需要 `E2E_USERNAME`、`E2E_PASSWORD` 与 `WDATA_PROBE_SQL_COMMAND`，由运行器一并导出。

## Phase 1 — 范围裁定的落实

Targets: `docs/design/datasource-management.md`、`docs/design/feature-inventory.md`、`docs/references/qdata-1.6.9/ledgers/datasource/` 下的 `README.md`、`menus.csv`、`apis.csv`、`pages.csv`
Skill: `none`

- [x] Fix: `docs/design/datasource-management.md`——范围一段的“尚未实现”去掉导入导出（只剩 Doris 与其他类型、任务引用检查）；“入口与项目语义”的对照表增加一行“数据源导入导出（后端端点与按钮权限存在，界面未接线）”，w-data 一侧写有意不迁移，并写明缘由（基线里从界面走不通；导出会把含密码密文的整列连接配置原样写出、导入不做校验，与密钥受限保存的要求相悖；将来如有批量配置或备份的需要，按 w-data 的规则另立需求）；“删除数据源”一行里的“任务引用检查由 WI19 承接”改为“由 WI21 承接，随数据研发任务的功能实现”。
- [x] Fix: `docs/design/feature-inventory.md` 的数据源一行——未迁移的只剩其他数据源类型（见路线图 M4-WI18）；补一句数据源导入导出有意不迁移，对照见 owner doc；任务引用检查随任务功能（M4-WI21）实现。
- [x] Fix: 台账 12 行改 `有意不同`，备注写明依据 `docs/design/datasource-management.md`：`menus.csv` 第 7、8、14、15 行；`apis.csv` 第 8、9 行；`pages.csv` 第 110 至 115 行（这六行的备注保留“模板未接线、路径不一致、模板借用”的事实）。各行的 qData 侧证据与其他列不动。
- [x] Fix: 台账 2 行改指向 WI21：`apis.csv` 第 16 行的 `owner_ledger` 由 WI19 改为 WI21，备注里“任务引用检查由 WI19 承接”同步；`pages.csv` 第 80 行备注里的 WI19 改为 WI21。
- [x] Fix: 总览 `README.md` 的“留给各工作项的未决项”：删去 WI19 一条；增加 WI21 一条，写明任务引用检查对应 `apis.csv` 的 `DELETE /da/dataSource/{ids}/{type}` 行与 `pages.csv` 的 `removeDppOrDa` 行。
- [x] Add: 统计块用 `node scripts/qdata-reference/ledger.mjs --write --domain datasource` 重新生成。
- [x] Proof: `datasource-ledger` 键 exit=0；`--summary` 打印的分布是——`menus.csv` 已映射 9、有意不同 5；`apis.csv` 已实现并验证 7、部分实现 1、未实现 1、有意不同 11、归属其他域 9；`fields.csv` 保留 28、经验证映射 5；`pages.csv` 已实现并验证 23、已实现待验证 32、部分实现 4、未实现 30、有意不同 20、归属其他域 10；`types.csv` 已实现并验证 1、未实现 22；没有工作项编号的行仍是 19 条（`apis.csv` 1 条、`pages.csv` 18 条）。
- [x] Proof: 全集命令，结果写进报告：五份 CSV 与总览里 `grep -c "WI19"` 各自为 0；`grep -c "有意不同"` 在 `menus.csv` 是 5、`apis.csv` 是 12、`pages.csv` 是 20。`apis.csv` 的状态列为有意不同的是 11 行，另有一行的备注含该词；字面行数与状态统计口径不同。
- [x] No owner-doc update required for this phase（本阶段改的就是所有者文档）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

Exit Criteria:

- [x] `datasource-ledger` 与 `reference-baseline` 两个键 exit=0，`--summary` 的分布与上面列出的逐项相等。
- [x] 设计文档、特性清单与台账对导入导出与任务引用检查的说法一致，台账里不再把 WI19 写成待办。

## Phase 2 — 隔离全栈运行器

Targets: `scripts/isolated-stack.sh`（新）
Skill: `none`

- [x] Add: `scripts/isolated-stack.sh`——用法是在仓库根运行它、后面跟要运行的命令；零外部依赖的 bash 脚本（只用 docker、openssl、curl、node、java），把隔离全栈的启动、环境变量导出与清理收进一次调用。脚本里不含任何凭据。行为约定：
  - 前置核对，任一不满足就 exit=2 并说明原因：两个容器存在且处于停止；Admin 的可运行包存在（环境变量 `WDATA_ADMIN_JAR` 指定，未设时取 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`）；业务服务的可运行包存在（`services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar`）；端口 5173、18100 与 8100 空闲。
  - 启动：两个容器；一次性 Admin 库与角色；一次性业务库、角色与模式 `wdata`；一次性目标库、只读角色（能连接该库、使用该模式、查询两张合成表）、模式与两张合成表（供元数据发现用）；Admin（dev 配置，`127.0.0.1:18100`，首次启动由 Liquibase 建表，之后按两步关闭验证码）；业务服务（`127.0.0.1:8100`，`WDATA_DS_ENABLED=false`，运行时生成的主密钥，`WDATA_DATASOURCE_ALLOWED_HOSTS` 只含目标库的宿主地址与映射端口）。进程号记在变量里。
  - 等两个服务就绪后，带着下列环境变量在仓库根运行传入的命令，命令的退出码就是脚本的退出码：`WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME` 与 `E2E_PASSWORD`（环境里已有就沿用，否则取 `apps/web/e2e/helpers.ts` 里二者的默认值）、`E2E_MEMBER_USERNAME` 与 `E2E_MEMBER_PASSWORD`（运行时生成）、`WDATA_E2E_TARGET_HOST`、`WDATA_E2E_TARGET_PORT`、`WDATA_E2E_TARGET_DATABASE`、`WDATA_E2E_TARGET_SCHEMA`、`WDATA_E2E_TARGET_USERNAME`、`WDATA_E2E_TARGET_PASSWORD`、`WDATA_PROBE_SQL_COMMAND`（指向一次性业务库，形态与 `docs/guides/runtime-environment.md` 里写的一致）；`WDATA_E2E_BROWSER` 原样透传。
  - 清理（正常退出、启动中途失败或可捕获的中断时执行）：按进程号停止业务服务与 Admin；删除三个一次性库与三个角色；清空用过的 Redis 库索引；停止两个容器；删除标记文件。不可捕获的强制终止或宿主崩溃可能残留资源；保留无凭据的锁持有者及资源标识，人工确认进程已结束并核对资源归属后再解除锁和清理，不自动删除无法安全判断的锁。日志写到被忽略目录下。
- [x] Decision: 运行器只负责环境，账号、角色、项目与数据源的建立和清理由用例经接口完成——用例最清楚自己要什么数据，Playwright 的进程里本来就能做 RSA 加密与登录；运行器保持通用，WI18、WI35 的真实实例验证可以直接复用。备选：把准备写进运行器——每加一个场景就要改运行器，且 bash 里做 RSA 加密与 JSON 请求要再引一段 Node。
- [x] Decision: 运行器入库，而不是像 WI17 那样留在被忽略的目录——带环境的验证键要由协调者与闭环审计者各自在冻结载荷上重跑，脚本不入库就得靠口头传递它的位置；入库的脚本没有凭据、只操作两个允许的容器。备选：沿用 WI17 的做法——那次闭环审计的第一条 P3 就是“证据文件随清理删除、无法复核”。
- [x] Decision: 业务库按运行环境指南的形状准备（独立模式 `wdata`，连接串带 `currentSchema`）；目标库用同一个 PostgreSQL 容器里的另一个一次性库——业务服务本来就连着这个容器映射出来的宿主端口，允许名单里只有它。
- [x] Proof: 在一次完整的调用上记录：前置核对、启动耗时、三个端口与容器状态；传入一个只打印环境变量名的命令时，输出的变量名恰是上面列出的那些（不输出值）。
- [x] Proof: 故意在前置不满足时运行（例如先让 8100 被一个自起的进程占用），脚本 exit=2 且没有启动任何容器；随后释放端口。
- [x] No owner-doc update required for this phase（运行指南在 Phase 5 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `bash scripts/isolated-stack.sh true` exit=0，结束后两个容器停止、三个端口空闲、没有残留的一次性库与角色。
- [x] 脚本里检索不到任何口令、令牌或密钥的字面值；`bash -n` 通过。

## Phase 3 — 普通成员的浏览器套件

Targets: `apps/web/playwright.permissions.config.ts`（新）、`apps/web/e2e/datasource-permissions.spec.ts`（新）、`apps/web/e2e/tsconfig.json`、`apps/web/playwright.config.ts`、`apps/web/package.json`、`apps/web/AGENTS.md`
Skill: `none`

- [x] Add: `apps/web/playwright.permissions.config.ts`——照 `playwright.websocket.config.ts` 的形态：`testMatch` 只选 `datasource-permissions.spec.ts`；`baseURL` 固定 `http://localhost:5173`；webServer 用 `pnpm exec vite --host localhost --port 5173 --strictPort`，环境里设 `VITE_API_BASE_URL` 取自 `WDATA_ADMIN_URL`、`VITE_WDATA_API_BASE_URL` 取自 `WDATA_BUSINESS_URL`；`reuseExistingServer: false`；trace、video、截图全关，reporter 只用 list；浏览器经 `WDATA_E2E_BROWSER` 指定；单 worker、串行。配置文件在没有环境变量时也要能加载（`--list` 不需要环境）：缺 `WDATA_ADMIN_URL` 或 `WDATA_BUSINESS_URL` 时，用例在准备阶段直接失败并说明“经 `scripts/isolated-stack.sh` 运行”。新配置加进 `apps/web/e2e/tsconfig.json` 的 include。
- [x] Add: `apps/web/e2e/datasource-permissions.spec.ts`，用例串行、状态前后衔接。准备与清理都经接口、以管理员身份进行：登录（RSA 加密口令，照 `scripts/verify-datasource-association.mjs` 的写法），之后每个请求带 `Authorization` 与 `X-Tenant-Id`。建立：
  - 平台角色 A“数据源操作员”：菜单 …017、…018 与按钮 …019、…020、…021、…022、…024、…025（不给删除），另加 …001、…002、…003、…004（项目页与项目查询）；平台角色 B“数据源只读”：…017、…018、…019、…020。
  - 普通成员用户 M（口令取 `E2E_MEMBER_PASSWORD`），起初持角色 A；所属部门编号取自部门树接口（`/system/dept` 的 tree 端点）里第一个节点的编号。
  - 项目 P1、P2、P3，负责人是管理员。P1 里 M 是成员、任自定义角色 R1（权限码 `att:project:query` 与 `da:dataSource:query`）；P2 里 M 是成员、任系统项目管理员角色 `gly`；P3 里 M 不是成员。
  - 数据源 D_t（启用，指向目标库，经 `WDATA_E2E_TARGET_*` 取连接信息），分配给 P1 与 P3；数据源 D_u（停用，不分配），由管理员创建。
  - 用例里新建的数据源统一带前缀，清理时按前缀先解除关联再删除；随后移除成员、删除 R1 与三个项目、先删除用户 M 再删除角色 A 与 B（Admin 拒绝删除仍有用户关联的角色）。清理失败时报告残留的名称。
- [x] Add: 11 条用例，与下表一致（“直接调用”指用成员的会话经页面上下文之外的请求客户端调用业务接口）：

  | 序号 | 用例 | 预期 |
  | --- | --- | --- |
  | 1 | 登录与菜单 | M 用界面登录成功；侧栏有“数据资产 → 数据连接”与“基础管理 → 项目管理”，没有系统管理菜单 |
  | 2 | 列表与按钮 | 数据连接列表渲染；行内有测试连接、详情、表结构、编辑，没有删除；页头有“新增数据连接” |
  | 3 | 新增 | 新增一个不分配项目的数据源：主机与端口填目标库的（在允许名单里），口令填一个错误的；保存时自动测试连接失败，只能确认停用并保存；列表出现该行，状态为停用 |
  | 4 | 项目复选框 | 新增抽屉的所属项目里 P2 可勾选、P1 禁用、P3 不出现 |
  | 5 | 分配与解除 | 编辑第 3 条建的数据源，分配到 P2 保存成功；再编辑去掉 P2 保存成功；详情的项目列表相应变化 |
  | 6 | 越权分配 | 对 P1：界面上的复选框禁用；直接调用修改接口（请求体取该数据源当前的值，只把项目列表换成 P1），返回 403 |
  | 7 | 元数据发现的项目范围 | 打开 D_t 的“表结构”，项目下拉只有 P1；选 P1 后 Schema、表、字段依次加载出目标库里的合成对象；直接调用按 P3 的发现接口，返回 404 |
  | 8 | 撤销项目授权即时生效 | 管理员把 M 移出 P1 后，M 刷新“表结构”，P1 不再可选；直接调用按 P1 的发现接口，返回 404 |
  | 9 | 他人未分配的数据源 | M 编辑 D_u 并保存，被服务端拒绝（403），界面出现错误提示；D_u 的详情仍是原值 |
  | 10 | 自己未分配的数据源 | M 修改第 3 条建的数据源（此时未分配）的名称并保存成功 |
  | 11 | 平台权限收回即时生效 | 管理员把 M 的平台角色换成 B，M 刷新后“新增数据连接”“测试连接”“编辑”消失，详情与表结构仍在；直接调用新增接口，返回 403 |

  两条衔接与状态码的依据：第 3 条建的数据源由第 5、6、10 条复用，连接属性此后不再改动；`ProjectAccess.require` 先查项目、再查成员身份（不是成员返回 404“项目不存在或无权访问”），最后查项目授权（返回 403），数据源的归属规则与平台权限缺失也都是 403。

- [x] Fix: `apps/web/playwright.config.ts` 的默认套件 `testIgnore` 加上 `datasource-permissions.spec.ts`，注释写明它由 `playwright.permissions.config.ts` 对真实后端运行。
- [x] Fix: `apps/web/package.json` 增加 `e2e:permissions`（`playwright test -c playwright.permissions.config.ts`）；`apps/web/AGENTS.md` 讲浏览器回归的那一段补一句这条套件的运行方式。
- [x] Proof: `suite-scope` 键——默认套件仍是 29 条、不含新用例；新配置 `--list` 恰为 11 条。
- [x] Proof: `web-check` 与 `e2e-typecheck` 两个键 exit=0（新文件按仓库的格式化规则整理）。
- [x] No owner-doc update required for this phase（运行指南在 Phase 5 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `web-check`、`e2e-typecheck`、`suite-scope` 三个键 exit=0。
- [x] 用例文件里的准备与清理只经接口进行；用例不打印令牌与口令。

## Phase 4 — 执行、缺陷处置与记录

Targets: `docs/testing/2026/12-07.md`（追加一节）、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx`、`apps/web/e2e/datasource.spec.ts`、`apps/web/e2e/datasource-permissions.spec.ts`、`apps/web/e2e/member-api.ts`、`apps/web/e2e/safe-diagnostics.ts`、`apps/web/e2e/safe-diagnostics.spec.ts`、`apps/web/e2e/safe-diagnostics.check.mjs`、`apps/web/playwright.config.ts`、`apps/web/package.json`、`apps/web/AGENTS.md`、`scripts/isolated-stack.sh`、`scripts/test-isolated-stack.sh`、`scripts/verify-e2e-under-load.sh`、缺陷记录
Skill: `hunt`、`build-web-apps:frontend-testing-debugging`、`build-web-apps:react-best-practices`（异步缓存根因、浏览器验证及 React 实现）；复用已有 Playwright 套件。

- [x] Fix: 所有者于 2026-12-09 授权修复详情抽屉显示已解除项目的问题。重现证据：解除请求返回 200，同一会话直读接口的项目列表为空；此前打开过的详情查询在关闭时被标记失效，重新打开时无 GET，仍展示旧项目。全局 `refetchOnMount: false` 阻止了这个非活跃查询重挂载时重取。沿用仓库已有详情查询策略，仅调整数据源详情；刷新过程中及刷新失败时不得把旧项目列表呈现为当前结果，不改全局查询策略。
- [x] Proof: 在 `apps/web/e2e/datasource.spec.ts` 增加回归，通过 `cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts` 红绿验证；覆盖先打开详情、编辑解除分配后重新打开，以及延迟响应期间与失败时不误示旧值。真实后端用例 5 已在旧实现失败，保留其断言并在修复后重跑全套。新测试属于既有模拟套件，不改默认与权限套件的 29/11 条构成。
- [x] Add: 按 `docs/guides/bug-fix-writing.md` 记录诊断、根因、修复与验证；在 `docs/logs/2026/12-09-qdata-migration.md` 与日志索引记录用户授权和计划调整。
- [x] Fix: 独立预审发现运行器清理失败可能仍返回成功、数据库就绪等待无界且记录完整调用参数；核实并修正清理错误传播与日志，增加有界等待。共享副作用前原子取得单实例锁并持有至清理结束；明确持有者身份及异常退出后的安全释放策略，未取得锁立即失败且不能清理其他实例资源。以 `scripts/test-isolated-stack.sh` 在隔离替身中进行故障与并发验证。权限套件的清理须验证列表和删除响应，残留或清理失败不得视为通过；真实全栈须在最终运行器和用例上重跑。
- [x] Proof: 部分启动、部分建库、子命令失败及中断只清理本次创建或启动的资源；一项清理失败仍尝试其余项，最终非零并保留不含凭据的定位信息。单次容器与 HTTP 探针有界，覆盖服务提前退出；替身测试覆盖资源归属、退出码、尝试顺序及已有运行容器不停止。合成哨兵用于检查成功、启动、SQL、子命令及清理失败时运行器自身输出、日志及受控替身产物无敏感参数或口令（含数据库错误回显）；任意调用方子命令自身输出由调用方负责。
- [x] Fix: 模拟数据源套件从 5 项增至 8 项后，同步 `scripts/verify-e2e-under-load.sh` 的预期；执行 `bash scripts/verify-e2e-under-load.sh`，验证 project 3 条、datasource 8 条各三轮，在 `docs/context/project-context.md` 区分旧版 5 项与新版 8 项的验证范围。
- [x] Fix: 独立候选审计发现中断时仅终止命令的直接子进程，可能遗留 Node 或浏览器后代。先复现，再安全停止并等待本次进程树，避免影响无关进程；用非 exec 多层后代、端口与延迟写哨兵进行故障回归，并重跑最终真实全栈。
- [x] Fix: 合成哨兵证实权限套件的密码填写失败与服务端异常消息会进入 reporter 和测试产物；消除这两条泄漏路径，并检查真实套件中同轮调用的 `scripts/verify-datasource-association.mjs` 对服务端消息的输出，避免敏感内容进入输出。合成哨兵故障回归须先在旧实现失败、修复后通过，不输出真实凭据。
- [x] Add: 用运行器执行 Phase 3 的套件，命令即 `real-stack-e2e` 键的命令；把每条用例的预期与观察记进 `docs/testing/2026/12-07.md` 新增的一节（当日第二份记录，一级标题点明是 WI19），结构照既有各节：基本信息、环境（库名、端口、版本，不含凭据）、运行命令、11 条用例的对照表、WI17 探针的回归结果、清理核对、验证范围、是否需要后续跟进。这份记录经 `doc-references` 键点名扫描，反引号里的路径必须真实存在。
- [x] Decision: 执行中确认的产品缺陷——停下来报告，不在本计划之外改产品代码。界面与服务端不一致但服务端行为正确（例如按钮可见而保存被拒）记为观察；服务端放行了应当拒绝的操作、或拒绝了应当允许的操作，是缺陷：由协调者决定纳入本计划（追加 Fix 项）还是登记 `docs/bugs/` 并立工作项。用例对这类行为先按设计文档的规则写断言，不为了通过而放宽。
- [x] Proof: `real-stack-e2e` 键 exit=0——WI17 的探针九个检查全过，新套件 11 条全部通过（运行器或用例变更后重跑）。
- [x] Proof: 清理核对写进测试记录：两个容器停止、三个端口空闲、没有残留的一次性库与角色、用过的 Redis 库索引为空（运行器变更后重核）。
- [x] Decision: 执行中发现第三条泄漏路径，协调者裁定纳入凭据泄漏那条 Fix，不另立工作项——Playwright 1.65.1 在用例失败时把页面的可访问性快照（含密码框的值与页面上的服务端消息）写进测试产物 `error-context.md`，没有配置开关；它与前两条路径的目标相同（敏感内容不进 reporter 与测试产物），而且每次失败都会真实发生，留着它等于没有关掉这条 Fix。处置：用例失败时在 `afterEach` 丢弃附在错误上的页面快照并关闭页面——代价是失败时不再保留页面现场，排查失败时只有错误消息与测试源码，协调者接受这个代价（与配置里关闭 trace、video、截图是同一取舍）；接口客户端与登录辅助抽到 `apps/web/e2e/member-api.ts`（搬移前后逐字节相同），泄漏回归落在 `apps/web/e2e/safe-diagnostics.spec.ts` 与 `apps/web/e2e/safe-diagnostics.check.mjs`，并立为验证键 `e2e-diagnostics`。运行器另外补的三处——发信号前核对目标仍是本次的子进程、处理 SIGHUP、关闭命令起跑时的信号窗口——都属于进程树那条 Fix 的“避免影响无关进程”，留在它的范围内。权限用例里管理员口令的字面量回退与“任何口令不写入文件”相悖，一并去掉。备选：把第三条路径与运行器的三处补强登记为后续工作项——它们各自使本计划的两条 Fix 不成立，不能延后。
- [x] `docs/logs/` updated — 记录所有者授权及计划调整。

Exit Criteria:

- [x] `real-stack-e2e` 键 exit=0；测试记录里 11 条用例的预期与观察逐项对应，WI17 探针的回归结果在记录里。

## Phase 5 — 文档对齐与最终证明

Targets: `docs/guides/runtime-environment.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/design/datasource-management.md`、`docs/logs/2026/12-07-qdata-migration.md`、`docs/logs/index.md`
Skill: `none`

- [x] Add: `docs/guides/runtime-environment.md` 增加一小节“用隔离全栈运行真实后端套件”（现在时）：运行器的前置条件、它导出的环境变量名、用法、清理保证；写明普通成员套件经它运行，WI17 的探针也可以经它运行。
- [x] Fix: `docs/context/project-context.md` 的验证命令表：“Run app locally”一行改为已验证——隔离全栈上 Admin、业务服务与工作台开发服务器（指向真实后端）的启动经运行器实测通过，指向测试记录；“E2E / integration tests”一行补上普通成员套件的命令与实测条数，并注明它必须经运行器运行。
- [x] Fix: `docs/context/codebase-map.md` 的 Tests、Config、Scripts 三行补上新的用例、配置与运行器。
- [x] Fix: `docs/design/datasource-management.md` 的“限制与未验证边界”：把“普通成员真实浏览器全流程”从未验证之列移出，写明已验证的范围（平台权限对菜单与按钮的作用、项目分配与解除、越权与归属保护、元数据发现的项目范围、撤销即时生效）并指向测试记录；并发撤销多名管理员、多节点仍留在未验证之列。
- [x] Add: 路线图专用日志追加条目：`AI decision:` 若干条（导入导出按有意不同结案与任务引用检查归 WI21 的落实方式；运行器入库且只管环境；用例里账号、角色与项目的矩阵；缺陷处置规则）与一条 `Verification:` 状态行。`docs/logs/index.md` 的当日一行相应补写。
- [x] Proof: 验证键定义表里的全部键（原十三个，加执行期补充的泄漏回归 `e2e-diagnostics`）在最终代码与文档上全部 exit=0（`real-stack-e2e` 的结果取自最终用例上的运行；之后所覆盖的产品代码、用例或运行器有改动就重跑）。
- [x] Proof: `git status --porcelain` 列出的路径只落在 `apps/web/e2e/`、`apps/web/playwright.permissions.config.ts`、`apps/web/playwright.config.ts`、`apps/web/package.json`、`apps/web/AGENTS.md`、`scripts/isolated-stack.sh`、`scripts/test-isolated-stack.sh`、`scripts/verify-e2e-under-load.sh`、`scripts/verify-datasource-association.mjs`、`docs/` 以及数据源详情组件 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx`；`services/` 没有任何改动。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。

Exit Criteria:

- [x] 验证键定义表里的全部键 exit=0；改动范围与上一条 Proof 一致；日志条目齐备。

## Execution

- Previous executor: s-wi19-exec-01（中断）
- Previous executor: s-wi19-exec-02（中断）
- Previous executor: s-wi19-exec-03（中断）
- Executor: s-wi19-exec-04

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。


- dispatch review #review-r2-20261207-2026-12-07-1105-datasource-member-browser-flow-plan-1-2b36de56 to s-wi19-review-01
- 2026-12-07：iteration 1，共识 fail #review-r2-20261207-2026-12-07-1105-datasource-member-browser-flow-plan-1-2b36de56
  独立评审（冷启动会话，只读）结论 needs revision：无 P0。P1 一项——用例 3 的预期依赖计划没有写明的输入：新增保存时自动测试连接，只有测试失败才会出现“停用并保存”，而计划没有说普通成员填的是会让测试失败的连接信息。P2 两项——用例 7、8、9 没写状态码，且真实值容易猜错（不是项目成员时 `ProjectAccess.require` 返回 404 而不是 403）；用例 6 的直接调用没写请求体约束（缺必填项或改了类型、库、Schema 会先得到 400）。P3 两项——部门接口没有点名；清理要先删用户再删角色（Admin 拒绝删除仍有用户关联的角色）。基线断言逐条复核全部相符：台账里提到 WI19 的 14 行与总览一条、所有者文档里要改的两处、当前分布与 19 行、授权模型与生效时机的行号、前端门控、默认套件 29 条（评审者实测）、两个容器停止；11 条用例除第 3 条外逐条推演成立。
  协调者修订：用例 3 写明主机与端口填目标库的（在允许名单里）、口令填一个错误的，并注明该数据源由第 5、6、10 条复用；用例 7、8 写明 404，用例 9 写明 403，并在表后写明状态码的依据；用例 6 写明请求体取当前值、只改项目列表；部门编号写明取自部门树的第一个节点；清理顺序改为先删用户再删角色。P3 两项全部采纳。
- dispatch review #review-r2-20261207-2026-12-07-1105-datasource-member-browser-flow-plan-2-920a2c35 to s-wi19-review-01
- 2026-12-07：iteration 2，共识 passes draft review #review-r2-20261207-2026-12-07-1105-datasource-member-browser-flow-plan-2-920a2c35
  独立评审（同一评审者第 2 轮，只读）结论 passes draft review：无 P0 至 P2。第 1 轮的 P1 一项、P2 两项、P3 两项全部核实已解决；修订句逐条对照代码相符——用例 3 的路径（自动测试经连接器真实连接，口令错误返回 502，前端据此弹出“停用并保存”）、用例 6 的 403、用例 7 与 8 的 404、用例 9 的 403、用例 10 在连接属性不变且停用时改名保存成功；顺手核实了口令策略种子与默认租户编号。P3 两条不阻断：用例 3 的错误口令路径会走到真实连接阶段，耗时受连接超时约束；格式检查在协调者写入本轮回执之前处于“最新派发待结论”的中间态。没有核实的：运行器与 11 条用例尚不存在，`real-stack-e2e` 与 `suite-scope` 只能在执行期验证。

- dispatch review #review-wi19-amend-20261209-1-a83b17c2 to s-wi19-review-02
- 2026-12-09：iteration 1，共识 needs revision #review-wi19-amend-20261209-1-a83b17c2
  修复范围与最终范围证明冲突（P1）；基础条件、日志、回归证明、重跑触发与方法选择需对齐（P2），均由本计划承接。评审者在阅读部分材料后才执行机械门禁，未按评审提示要求先运行；如实记录。协调者已按意见修订。
- dispatch review #review-wi19-amend-20261209-2-2fb3cd41 to s-wi19-review-02
- 2026-12-09：iteration 2，共识 passes draft review #review-wi19-amend-20261209-2-2fb3cd41
  独立增量评审确认各项问题已处理；协调者采纳非阻断建议，将模拟套件增加为独立验证键，冻结载荷上重跑。
- dispatch review #review-wi19-safety-20261209-1-e741ac29 to s-wi19-review-02
- 2026-12-09：iteration 1，共识 needs revision #review-wi19-safety-20261209-1-e741ac29
  独立预审后的安全补充需明确互斥、部分失败清理、敏感信息失败路径、操作超时及阶段范围；协调者已依反馈细化。此次派发记录在评审完成后补记，如实披露。
- dispatch review #review-wi19-safety-20261209-2-45b917ca to s-wi19-review-03
- 2026-12-09：iteration 2，共识 passes draft review #review-wi19-safety-20261209-2-45b917ca
  新的独立评审会话确认主要问题已覆盖；采纳非阻断建议，限定强制终止后的恢复边界及哨兵范围。本会话继承协调上下文，且先阅读部分材料再运行机械门禁，两项方法偏差如实登记。

## Verification

- payload 4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64 base=37f43c9ad83ebcaba9bd114de8999214083b8a53 paths=["apps/web/AGENTS.md","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/e2e/member-api.ts","apps/web/e2e/safe-diagnostics.check.mjs","apps/web/e2e/safe-diagnostics.spec.ts","apps/web/e2e/safe-diagnostics.ts","apps/web/e2e/tsconfig.json","apps/web/package.json","apps/web/playwright.config.ts","apps/web/playwright.permissions.config.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx","docs/bugs/02-datasource-detail-stale-project.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/guides/runtime-environment.md","docs/lessons/03-leak-claims-need-real-failures-and-output-scans.md","docs/lessons/README.md","docs/logs/2026/12-09-qdata-migration.md","docs/logs/2026/12-11-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-07-1105-datasource-member-browser-flow-plan.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-1.6.9/ledgers/datasource/apis.csv","docs/references/qdata-1.6.9/ledgers/datasource/menus.csv","docs/references/qdata-1.6.9/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-07.md","scripts/isolated-stack.sh","scripts/test-isolated-stack.sh","scripts/verify-datasource-association.mjs","scripts/verify-e2e-under-load.sh"]
- pass runner-faults coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass web-check coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass e2e-typecheck coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass suite-scope coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass mock-datasource coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass e2e-diagnostics coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass backend-verify coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass real-stack-e2e coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass datasource-ledger coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass reference-baseline coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass doc-timeliness coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass doc-references coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass doc-garbled coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64
- pass roadmap-structure coord-20261211-0146 exit=0 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64

## Closure

- dispatch audit #audit-r1-20261211-2026-12-07-1105-datasource-member-browser-flow-plan-1-6492f041 to s-wi19-audit-01
- accepted #audit-r1-20261211-2026-12-07-1105-datasource-member-browser-flow-plan-1-6492f041: passes closure audit——独立冷启动会话 s-wi19-audit-01 复算载荷哈希与 34 个路径一致，逐文件核对整文件归属（services/ 零改动，产品侧只有数据源详情组件，交付文件不引用未交付的 WI18 分析），14 个验证键在冻结载荷上全部亲自重跑 exit=0，清理核对通过，运行器安全声明经读码与替身测试核对属实，泄漏回归的红绿表与留存证据逐项一致；无 P0 与 P1，一条 P2（测试记录里 Vite ws proxy EPIPE 的观察没有后续跟进结论）与若干 P3 已交协调者，快照后不便改动的更正记在此处：验证键共 14 个（测试记录与 12-11 日志写成十三个），doc-garbled 在最终载荷上扫描 119 个文档（测试记录写 118），scripts/test-isolated-stack.sh 最后修改于 01:40:09、晚于执行者的 runner-faults 运行，由协调者 01:46 的重跑与本次重跑覆盖。 payload=4890698bf80c3b15ee3bbace1a1c133b8531eb2dfe135af2361c3c92c9322a64 ownership=whole-files

## Deferred But Adjudicated

### 数据源导入导出

- Classification: `watch-only residual`
- Why Not Blocking Closure: 所有者裁定按有意不同结案；设计文档、特性清单与台账在 Phase 1 写明依据。
- Successor Required: `no`（重开事件：出现批量配置或备份的真实需求时，按 w-data 的规则另立需求与工作项）

### 删除数据源前的任务引用检查

- Classification: `watch-only residual`
- Why Not Blocking Closure: 所有者裁定归 WI21；w-data 现在没有数据研发任务，检查没有对象；台账两行在 Phase 1 改指向。
- Successor Required: `yes`（WI21）

### 默认真实后端套件的完整执行

- Classification: `watch-only residual`
- Why Not Blocking Closure: 它的 29 条用例以上游开发账号为前提，其中一部分依赖系统管理菜单；本计划只核对新用例不在它的清单里，并把工作台开发服务器对真实后端的启动验证掉。
- Successor Required: `no`（重开事件：默认套件的账号前提被重新界定，或有工作项需要它作为回归）

### 并发撤销多名管理员与多节点

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划只验证单个普通成员的撤销即时生效；并发与多节点需要另外的环境与设计。
- Successor Required: `yes`（WI15）
