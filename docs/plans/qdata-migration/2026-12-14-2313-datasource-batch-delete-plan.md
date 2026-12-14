---
status: active
mission: qdata-migration
work-item: M4-WI49
verify: [backend, frontend, browser, ledger, docs]
---

# M4-WI49 数据源批量删除契约与关联保护计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI49；`docs/design/datasource-management.md`；`docs/requirements/qdata-capability-preservation.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[数据源控制器](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java#L192)。
> Related: WI48（行多选，已交付 `badc02e`）、WI50（列表查询契约，已交付 `813bf7f`）、WI17（研发侧入口不另建、删除保持先解除分配，已交付 `fbcdd1c`）、WI21（删除数据源前的任务引用检查；台账 `pages.csv:80`、`:109` 与 `apis.csv:16` 在本项之后仍由它承接）、WI40（研发入口页面条目）、WI51（新增、修改、详情与连接测试的请求响应语义）、WI52（台账行号锚点重新定位）。

## Current Baseline

- 本节的行号以 `813bf7f` 为准（仓库文件）或固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令；标注「读码」的是从源码推断、未运行验证的结论。
- 批准与既有裁定：
  - 数据删除在 `docs/context/ai-autonomy-policy.md:70` 属 `ask first`（`:79` 写明规划或实现前须人工批准），路线图条目也写「在获得删除行为所需批准后实施」。所有者 2026-12-14 指示「开始WI49」，看过计划的核心设计后又答复「按照计划来」；两句原话与批准覆盖的四项（批量删除端点、工具栏「批量删除」入口、整批成功或整批失败并保持「先解除分配才能删除」、任务引用检查仍归 WI21）记在 `docs/logs/2026/12-14-qdata-migration.md:5`。
  - 所有者 2026-12-07 裁定「删除数据源保持先解除分配」（`docs/logs/2026/12-07-qdata-migration.md:34`），并把删除前的任务引用检查归 WI21（同文件 `:44`；分析见 `docs/analysis/2026-12-07-1040-datasource-import-export-and-task-reference.md:73`）。
  - 所有者 2026-12-13 决定数据源列表实现行多选，「为 WI49 批量删除铺路」（`docs/logs/2026/12-13-qdata-migration.md:5`）。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，勾选 20、未勾选 32。按路线图顺序排在 WI49（第 53 行）之前仍未勾的 9 项（`awk '/WI49/{exit} /^- \[ \] WI[0-9]+/{print NR": "$4}' docs/roadmaps/qdata-migration-roadmap.md`）是 WI4、WI5、WI9、WI38、WI45、WI35、WI13、WI14、WI15，其中 WI4、WI5、WI9、WI14、WI38、WI45、WI35 的受阻原因写在路线图各自条目或对应计划里（所有者决定预留、原实验服务器待指认、需要 qData 参考环境、依赖 WI9、随所属域的功能项再做、计划仍是草案等所有者批准），WI15 与 WI4 的范围重叠待决记在 `docs/logs/2026/12-07-qdata-migration.md:34`；WI13 的受阻原因此前会话有记录，本次没有在仓库里找到出处，不在此转述。本计划不重复这些项。WI49 的依赖 WI48 已勾选。
- 仓库状态（2026-12-14 核对）：起草前主检出 `main` 与 `origin/main` 同为 `813bf7f`，工作区干净；`fnm exec --using=22 node tools/plan-status.mjs --list` 在起草本计划前为 17 份计划（active 16、draft 1 为 M3-WI35），起草后为 18 份。`git ls-files docs | wc -l` 为 183，其中乱码检查扫描的文本扩展名文件为 141，加上本计划后为 142。
- qData 1.6.11 删除链路（只读快照 `/private/tmp/wdata-qdata-v1611`，HEAD 为固定提交且 `status --porcelain` 为空）：
  - 端点：`qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java:192-198` 的 `DELETE /da/dataSource/{ids}`（`@PathVariable Long[] ids`，仅调 `removeDaDatasource`）与 `:214-220` 的 `DELETE /da/dataSource/{ids}/{type}`（调 `removeDaDatasourceDppOrDa`）；两者都要求 `da:dataSource:remove`。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 服务（`qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/service/datasource/impl/DaDatasourceServiceImpl.java:443-462`，类级事务在 `:119`）：`removeDaDatasource`（`:443-447`）不做任何检查，直接批量逻辑删除并留下孤儿关联行；`removeDaDatasourceDppOrDa`（`:449-462`）先对整个编号集合做研发任务引用检查（`checkTaskIdInDatasource`，`:451`，命中抛文案为 `删除失败,数据源被项目引用!` 的异常），再物理删除这些数据源的全部项目关联（`:455-459`），最后逻辑删除数据源（`:461`）——全程不读取 `type`。整批全有或全无。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 前端：`grep -rn "delDaDatasource\|removeDppOrDa" qdata-ui/src` 显示两个页面都只引入不调用 `delDaDatasource`，实际删除都走 `removeDppOrDa(row.id, type)`（`qdata-ui/src/views/da/datasource/index.vue:1525`、`qdata-ui/src/views/dpp/datasource/index.vue:1717`），即上游界面只发单编号。行内删除按钮在 `:297-304`，`handleDelete` 在 `:1519-1532`（确认文案 `是否确认删除数据源编号为"{id}"的数据项？`，成功后刷新并提示「删除成功」，文案在 `qdata-ui/src/locales/zh-CN/da/index.js:606-607`）。工具栏批量修改与批量删除按钮在模板里是注释（`:92-103`），多选列也是注释（`:133`）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 上游缺陷：资产侧删除按钮的权限种子是小写 `da:datasource:remove`（`docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv:178`），而页面与后端检查的是 `da:dataSource:remove`（研发侧种子 `:309` 是驼峰），前后端比较都区分大小写。w-data 统一用 `da:dataSource:remove`，不照搬。
- w-data 现状：
  - 后端单条删除：`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java:68-72` 的 `DELETE /wdata/datasources/{id}`（`@PathVariable("id") long id`）调 `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java:329-343` 的 `delete(Principal, long)`，在同一事务内依次：要求 `da:dataSource:remove`；取有效关联快照（`projectIdsFor`，`:497-501`，只看 `valid_flag='1'`），非空即 409「请先取消数据源的项目分配」；锁行读取（`source`，`:487-495`，`id <= 0` 返回 400「数据源编号无效」，查不到返回 404「数据源不存在或无权访问」）；未分配时非超级管理员且不是创建者返回 403「未分配的数据源仅允许创建者管理」（`:529-533`）；锁后复核关联，非空即 409「项目分配已变化，请刷新后重试」；物理删除密文行；软删除主记录（`del_flag='1'` 并更新 `update_by`、`updater_id`、`update_time`、`version`）。有效关联存在时任何人都不能删，不级联删除关联。关联行的写入点 `applyProjects`（`:535`）在持有数据源行锁时才写。
  - 单编号路径变量现状（读码）：`01`、`+1` 会被解析成 1 并照常删除；`abc` 与溢出由框架返回类型不匹配的 400，响应体不是 `Result`；权限校验先于编号检查，无权限者请求 `/0` 得到 403。
  - 后端没有批量端点先例：`grep -rn "@DeleteMapping" services/wdata-server/src/main/java` 只有 4 处（`DatasourceController.java:68`、`ProjectController.java:77`、`:108`、`:139`），都是单个 `long` 路径变量；逗号编号只出现在列表筛选的 `parseIds`（`DatasourceService.java:231-246`，上限 100）。
  - 既有后端删除测试都在 `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`（`grep -c '^    @Test'` 为 27）：已分配时删除返回 409（`:250-263`）、未分配的数据源只有创建者或超级管理员能删（`:290-301`）、软删后的记录在各筛选下不可见（`:764-911`）。没有用例覆盖缺 `da:dataSource:remove` 的 403、404、`id <= 0` 的 400、审计字段的写入值与锁后复核分支（`grep -rn "项目分配已变化" services/wdata-server/src/test` 为 0 命中），也没有 MockMvc 层的 DELETE 请求（`grep -rn "MockMvcRequestBuilders.delete" services/wdata-server/src/test` 为 0 命中）。该类里已有的交错用例（`:345-436`）是在连接器 mock 的回调里改库，删除路径不经过连接器；没有 mock 钩子的路径另有先例：`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java:230-262` 的 `PausingJdbc` 用闭包在 JDBC 层暂停读线程（它在 `queryForObject` 的重写里暂停，只对不带 `FOR UPDATE` 的 `SELECT d.*` 触发，而删除路径的关联快照走 `queryForList`，所以新测试类自带的副本要把暂停条件改成匹配关联快照那条 SQL）；等待对方会话进入锁等待也有先例——`services/wdata-server/src/test/java/tech/wdata/project/ProjectRolePostgresTest.java:155-163` 轮询 `pg_stat_activity` 的 `wait_event_type='Lock'`（`grep -rn "pg_locks\|pg_stat_activity" services/wdata-server/src/test` 为 1 命中）。
  - 前端：`apps/web/src/lib/api/datasource.ts:70-72` 的 `deleteDataSource(id)` 访问 `DELETE /wdata/datasources/{id}`；列表 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx` 用共享的 `DeleteConfirmDialog`（`:340-347`，标题「删除数据连接」，描述「确定删除数据连接“名称”吗？」），行内「删除」按钮只在 `canRemove`（`:92`，`da:dataSource:remove`）为真时渲染，并在该行状态变更进行中（`pendingStatus`，列表 `:83`）时禁用（`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx:152`、`:177`）；WI48 的选中状态 `selected` 在 `:78`，只在当前页有效（`:168-187`），每页最多 50 条（`apps/web/src/components/table-pagination.tsx:14`），工具栏「已选 N 项」在 `:258-263`，没有任何批量动作消费它。`apps/web/src/components/delete-confirm-dialog.tsx:69-81` 的行为是成功后失效查询、提示「删除成功」并关闭，失败时对话框保持打开、错误由请求层提示；请求进行中「取消」与确认按钮禁用（`:103-107`）。
  - 工作台惯例（`grep -rn "http\.del\b" apps/web/src`，共 28 处）：16 处带 JSON 请求体（15 处是 `{ ids }`，部门、字典、通知、角色、用户、消息等 Admin 模块；1 处是裸数组），10 处把编号或键放在路径里（项目、数据源等，其中有的是两个路径变量或字典 code、会话编号），2 处无编号。工具栏批量删除的先例只有 `apps/web/src/routes/(main)/(app)/user/message/-components/message-list.tsx:306-309`（按钮「删除 (N)」，无选中时禁用）与 `:342-354`（描述「确定删除选中的 N 条消息吗？」，成功后清空选中）。字面「批量删除」在 `apps/web/src` 没有任何按钮（`grep -rn "批量删除" apps/web/src` 只命中 `apps/web/src/lib/api/file.ts:86` 的注释）。
  - e2e 替身 `apps/web/e2e/datasource-fixture.ts` 没有 DELETE 分支：`DELETE /api/wdata/datasources/…` 落到 `:401-402` 被中止；三个数据源套件里没有一条用例点击过「删除」或打开过删除确认框。真实后端权限套件 `apps/web/e2e/datasource-permissions.spec.ts` 的成员角色故意不含删除权限（`ROLE_A_MENUS`，`:56-69`），用例 2 只断言行内「删除」按钮不存在（`:462`）。压测脚本 `/scripts/verify-e2e-under-load.sh:26` 的 `expected_tests_datasource` 为 35。
  - 验证基线（`docs/context/project-context.md:52-54`）：后端 `mvn verify` 80 项（`grep -rc '^    @Test' services/wdata-server/src/test/java` 求和为 80）；模拟套件 35 项（`apps/web/e2e/datasource.spec.ts` 32 项加主键探针 3 项）；权限套件 17 项；Doris 套件 1 项。
- 台账现状（`docs/references/qdata-1.6.11/ledgers/datasource/`，`grep -n -o "WI49" …/*.csv` 命中 4 行）：`apis.csv:14`（`DELETE /da/dataSource/{ids}`）与 `:16`（`DELETE /da/dataSource/{ids}/{type}`）为 `部分实现`，备注写「批量删除契约及关联保护由 WI49 承接」，`:16` 的承接工作项是 WI21；`pages.csv:79`（`delDaDatasource`）、`:80`（`removeDppOrDa`）、`:109`（`handleDelete`）为 `部分实现`，其中 `:80` 与 `:109` 的备注同时列着「批量」与「任务引用检查」两个缺口；`:6`（更多菜单：删除按钮）为 `已实现待验证`；`:102` 与 `:206`（`handleSelectionChange`）为 `已实现并验证`，备注里写着「批量操作归 WI49」。`pages.csv:125` 与 `:213` 是研发入口的删除条目，归 WI40。台账里没有工具栏批量按钮的行。总览统计块现为 `apis.csv` 已实现并验证 2、部分实现 9，`pages.csv` 已实现并验证 26、已实现待验证 88、部分实现 3。这些行的代码行号锚点多数已漂移（如 `DatasourceService.java:195`、`datasource-list.tsx:240`），本计划只重新定位自己触碰的行。
- owner doc 现状（`docs/design/datasource-management.md`）：`:5` 的功能清单写「删除」，`:30` 写「先解除全部分配才能删除；任务引用检查由 WI21 承接」，`:42` 写未分配的数据源只有创建者或超级管理员能删，`:48` 写「暂不提供批量操作」，`:52` 写「项目关联仍存在时禁止删除数据源」，`:56` 写已验证边界。
- 台账里被本次会改动的文件引用的行号锚点数（以 `813bf7f` 为准，按文件统计）：`datasource-list.tsx` 55、`DatasourceController.java` 13、`DatasourceService.java` 25、`datasource-management.md` 67、`apps/web/src/lib/api/datasource.ts` 9（都在第 48 到 65 行）；`apps/web/e2e/datasource.spec.ts` 的 36 处引用（分布在 `pages.csv` 的 34 行）都按测试标题写成 `::标题`。计数命令：对基线提交的各 csv 执行 `grep -o -E "(^|[^A-Za-z])<文件名>:[0-9]+" | wc -l`（要求数字前不是字母，否则会把 qData 的 `DaDatasourceController.java` 这类同后缀文件也数进去），以及 `grep -o "datasource\.spec\.ts::" *.csv | wc -l`。

## Goals

- 补齐删除契约：`DELETE /wdata/datasources/{ids}` 接受逗号分隔的多个编号（至多 100 个），单个编号的请求地址与成功响应不变，规范编号的各失败状态码与消息不变；整批成功或整批失败，在一个事务内完成。
- 关联保护按批执行：批次里任一数据源仍有有效项目分配即整批拒绝（409），任一编号不存在、跨租户或已删除即整批拒绝（404），任一未分配的数据源不是调用者创建（且调用者不是租户超级管理员）即整批拒绝（403）；失败时任何记录都不被删除，锁后复核保证并发新增的分配也拦得住。
- 工作台数据连接列表提供工具栏「批量删除」：有删除权限时渲染，无选中或选中里有状态变更进行中的记录时禁用；确认后一次请求删除当前页选中的数据源；行内删除流程不变。
- 以真实 PostgreSQL 后端测试、模拟接口浏览器用例和真实后端隔离栈用例证明上述行为，并更新台账里涉及删除的行、owner doc、验证基线与日志。

## Non-Goals

- 不实现删除数据源前的任务引用检查——所有者 2026-12-07 决定归 WI21；台账 `apis.csv:16`、`pages.csv:80`、`:109` 因此保持 `部分实现`。
- 不做级联删除项目关联，不改变「先解除分配才能删除」的规则——所有者 2026-12-07 裁定。
- 不实现 qData 的 `{type}` 参数与研发侧入口的删除语义（上游服务本身不读取 `type`，研发入口按 WI17 不另建）。
- 不做工具栏「批量修改」（上游是注释，所有者没有要求）。
- 不新增权限码、菜单或数据库迁移；不改 `project` 包（含 `ProjectService` 的删除保护）、`scheduler` 包、Admin 覆盖层与连接器；不改共享的 `apps/web/src/components/delete-confirm-dialog.tsx`。
- 不改新增、修改、详情与连接测试接口（WI51），不改列表查询契约（WI50 已交付）。
- 不运行 qData 原应用，不据此声称上游运行等价。

## Task Route

- Type: `app-layer design change`（数据删除路径的契约扩展与界面入口）加实现。
- Owner Docs: `docs/design/datasource-management.md`（删除与关联保护的行为基线）、`docs/design/app-overview.md`；`docs/requirements/qdata-capability-preservation.md` 无需更新（本项不改变能力保留的判定规则与台账方法）；核对 `docs/context/codebase-map.md`、`docs/context/project-context.md`、`apps/web/AGENTS.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，执行阶段记 `Skill: none`；方法沿用 `DatasourceService.java` 的单条删除、`delete-confirm-dialog.tsx` 与 `message-list.tsx` 的批量删除先例；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：数据删除是 `ask first`，所有者已于 2026-12-14 批准开始本项并确认设计（`docs/logs/2026/12-14-qdata-migration.md:5`）。`docs/context/project-context.md:87` 与 `:89` 对删除路径的两条硬停条件（既无测试也无 owner doc）由 Phase 1 的测试与 owner doc 同步满足。`docs/context/ai-autonomy-policy.md:70` 列出的第三项必需证据「隔离库迁移与备份恢复演练」本次已实际执行：2026-12-15 在仓库根运行 `bash scripts/verify-datasource-liquibase.sh`，在带标签的一次性 PostgreSQL 容器上新库安装、005 升级、注入故障回滚、重试与重启、降级守卫与 `pg_dump` 后的隔离恢复共 29 项断言通过，退出码 0，容器已按标签清理，结果见测试记录 `docs/testing/2026/12-15.md`（本项不新增迁移、不改库表形状，批量删除作用的表与约束都在演练覆盖的路径上）；整批失败时事务回滚、任何记录都不被删除的后端用例仍是批量化风险的补充证据。受保护区域一律不碰；执行中发现必须修改 `project` 包、`IdentityClient`、Admin 覆盖层或迁移时停止并取得人工确认。

## Infrastructure And Config Prereqs

- 一次性隔离资源与前置同 WI50：`backend` 键与 `browser` 键的两条真实栈命令经 `/scripts/isolated-doris-stack.sh` 运行，新建唯一标识的 PostgreSQL、Redis、Doris 容器与合成账号，绑定回环地址，结束时清理；不触碰任何预存容器。所有删除都只作用于隔离实例里由用例创建的合成记录；凭据由运行器经环境注入，不写入仓库、计划、日志或测试产物。
- 前置：Docker 运行且本地已有三个镜像；JDK 17 与 JDK 21；仓库根的 Node 用 `fnm exec --using=22`；`apps/web` 内 `pnpm --version` 为 `12.9.1`；`WDATA_E2E_BROWSER` 指向系统 Chrome；5173 空闲。各 Playwright 套件串行运行，不与 `pnpm check` 并发。
- 顺序：先跑 `backend`（重新生成业务服务可运行包），再跑 `browser` 的两条真实栈命令。
- 索引与工作区纪律：全程保持真实 Git 索引为空（不 `git add`），乱码检查使用 `_tmp/age-docs.index` 临时索引并在用后删除。`apps/web/pnpm-lock.yaml` 不在交付范围内：跑完前端键后核对 `git status`，若被改写则用 `git checkout -- apps/web/pnpm-lock.yaml` 还原并在执行备注里写明。
- 取载荷快照之前的检查：`git diff --check` 无告警；对每个未跟踪的新文件执行 `git diff --no-index --check /dev/null <文件>`，退出码为 1 且无输出才算干净（交付工具在暂存后会以 `git diff --cached --check` 拒绝带行尾空白或末尾空行的文件）。
- 低漂移落点（避免台账里未被触碰的行号锚点继续漂移）：`datasource-list.tsx` 被引用的 55 处锚点里有 50 处在第 82 行之后、最大行号是 250，所以第 81 行的 `deleting` 状态只原地替换（一行换一行），第 134 行的行内删除回调原地改写，新增的状态与处理函数放在第 250 行之后、第 269 行 `return (` 之前，工具栏按钮插在 `actions` 片段里（第 258 到 263 行之间），确认框在第 340 行之后改写；图标并入第 4 行的 `lucide-react` 引入，第 19 行的 `deleteDataSource` 原地改名，不新增 import 行；`DatasourceController.java` 只原地改第 68 到 72 行；`DatasourceService.java` 的新方法放在类末尾、既有方法只做原地改写（`delete(Principal, long)` 的委托改写会让 `pages.csv` 里指向它第 357 行的那 1 处锚点上移，按 Lesson 04 记录）；`docs/design/datasource-management.md` 原地改写第 5、30、42、48、52、56 行，不新增行；`apps/web/src/lib/api/datasource.ts` 的新函数放在第 72 行之后；`apps/web/e2e/datasource.spec.ts` 的新用例追加在文件末尾，用例标题保持稳定（台账证据按 `::标题` 引用）。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`）：
  - `backend`: `bash scripts/isolated-doris-stack.sh --backend`
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`
  - `browser`: 依次执行，全部 exit=0 才记 pass：`cd apps/web && pnpm e2e:typecheck`；`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`cd apps/web && pnpm e2e:diagnostics`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`
  - `ledger`: `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource`（先核对快照 HEAD 为固定提交且工作区干净）。`ledger` 键只证明台账结构与引用格式，锚点内容另行核对并记录数量（见 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`）。
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；临时索引乱码检查 `rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`，核对 `Scanned N docs files`（`813bf7f` 上为 141，加上本计划与本次新增的文档）且真实索引为空。

## Phase 1 — 服务端：批量删除契约与关联保护

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、新增的测试类 `DatasourceBatchDeletePostgresTest`（放在 `/services/wdata-server/src/test/java/tech/wdata/datasource/` 目录，夹具写法参照同目录的 `DatasourceServicePostgresTest.java`）、`docs/design/datasource-management.md`
Skill: none

- [x] Add: `DatasourceController#delete` 改为 `@DeleteMapping("/{ids}")`，路径变量 `ids` 为 `String`，原样交给服务层。
- [x] Add: `DatasourceService` 新增 `delete(Principal, String ids)`，既有 `delete(Principal, long id)` 改为把编号转成字符串后委托（`id <= 0` 仍返回 400「数据源编号无效」）。执行顺序：
  - 要求 `da:dataSource:remove`；
  - 解析编号串：按 `split(",", -1)` 拆分，原始分片数不超过 100，每片匹配 `[1-9][0-9]{0,18}` 且能解析为 `long`，去重后按升序处理；空串、空白、`0`、负数、前导零、正号、非数字或溢出返回 400「数据源编号无效」；
  - 在一个事务内：取全部编号的有效关联快照（`valid_flag='1'`，按 `datasource_id, project_id` 升序）；非空即 409——去重后只请求一个编号时消息为「请先取消数据源的项目分配」，请求多个编号时为「请先取消数据源的项目分配：名称1、名称2」（名称只取本租户、已分配的那些数据源，按编号升序排列，最多列 5 个，超出写「等 N 个」；一个名称都取不到时回退为不带名称的消息）；
  - 按编号升序锁行读取（`FOR UPDATE OF d`，`del_flag='0'`）；取到的行数少于请求数即 404「数据源不存在或无权访问」；
  - 关联快照为空的前提下，调用者不是租户超级管理员时，任一行的 `creator_id` 不等于调用者即 403「未分配的数据源仅允许创建者管理」；
  - 锁后复核全部编号的有效关联，非空即 409「项目分配已变化，请刷新后重试」；
  - 逐个（升序）物理删除密文行并软删除主记录，语句与单条删除相同（`del_flag='1'` 并更新 `update_by`、`updater_id`、`update_time`、`version`）。
  任一步失败即整批回滚，不删除任何记录。
- [x] Decision: 端点形状取上游的 `{ids}` 路径变量，不采用 Admin 模块的 JSON 请求体 `{ ids }`。理由：w-data 业务服务现有的删除都是单编号路径，批量是它的自然扩展；与台账 `apis.csv:14` 的上游端点一一对应；路径变量的校验可以复用列表筛选 `ids` 已有的规则。重复请求不改变数据：已删除的编号再删返回 404。
- [x] Decision: 编号串解析放在服务层权限校验之后（沿用 WI50 对 `port` 的做法）。理由：无权限的调用者先得到 403，与改动前权限校验先于编号检查的顺序一致；不触碰受保护的 `ApiExceptionHandler`，非数字与溢出也得到 `Result` 封装的 400。
- [x] Decision: 规范编号的单编号请求（无前导零、无符号、无空白）地址、成功响应以及 409、403、404、400 的状态码与消息不变；此前会被解析成数字的 `01`、`+1`、`" 1"` 现在返回 400「数据源编号无效」，这是有意的收紧，与列表筛选的 `ids` 规则一致。
- [x] Decision: 整批成功或整批失败，不做「跳过不满足条件的、删除其余」。理由：上游也是整批全有或全无；删除不可逆，部分成功会让用户难以判断哪些已删。
- [x] Decision: 保持「先解除分配才能删除」，不级联删除项目关联。依据所有者 2026-12-07 的裁定；上游删除已分配的数据源会连带物理删除关联，这一点记为有意不同。
- [x] Decision: 多编号请求被关联保护拒绝时，消息里列出被拦下的数据源名称。理由：列表不显示所属项目，整批被拒后用户需要知道该去解除哪些；名称只来自本租户已分配的记录，403 与 404 不带名称。
- [x] Decision: 不实现任务引用检查，`{type}` 参数也不设。依据所有者 2026-12-07 的决定（归 WI21）与 WI17（研发入口不另建）；上游服务本身不读取 `type`。
- [x] Proof: 新增测试类 `DatasourceBatchDeletePostgresTest`（真实 PostgreSQL，同时构造 PostgreSQL 与 Doris 两种数据源），用例覆盖：
  - 批量删除成功：全部软删除、密文行全部删除、审计字段与 `version` 写入正确、逐个 `get` 返回 404、名称与连接可重新登记；请求里含重复编号时按去重后的结果处理；
  - 批次里有一个已分配：返回 409，消息按编号升序列出名称，批次里未分配的数据源也一个都没删，密文都还在；单编号请求的消息不带名称；批次里混入跨租户、不存在或已软删除的编号时，它们的名字不出现在消息里；
  - 批次里有不存在、跨租户或已软删除的编号：返回 404，其余记录未删；
  - 批次里有他人创建的未分配数据源：非超级管理员返回 403 且未删任何记录，超级管理员可删；
  - 缺 `da:dataSource:remove` 返回 403，编号串非法时仍先返回 403；
  - 非法编号串（`abc`、`0`、`-1`、`01`、`+1`、`" 1"`、`1,,2`、超过 100 个、溢出）返回 400「数据源编号无效」；
  - 锁后复核（同步方式用 JDBC 层的闭包暂停，参照 `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java:230-262` 的 `PausingJdbc`；它是那个测试类的私有内部类，新测试类自带一份，并把暂停条件改为匹配关联快照那条 SQL）：删除线程取到空的关联快照后暂停，主线程写入一条有效关联并提交，再放行；断言删除返回 409「项目分配已变化，请刷新后重试」，数据源与密文都还在；
  - standalone MockMvc（注册 `ApiExceptionHandler`）：`DELETE /wdata/datasources/1,2` 透传并返回 `Result` 封装；单编号请求的 409、404、403、400 与非法编号串的 400 逐项断言 `success`、`code`、`msg`。
- [x] Proof: `backend` 键通过，如实记录 `mvn verify` 总数、跳过数（只能是需要 DolphinScheduler 实例的 2 项）与 Doris 真实连接测试数。

Exit Criteria:

- [x] `docs/design/datasource-management.md` 写明删除契约（现在时）：单条与批量共用的地址、编号串规则与上限、检查顺序与各失败的状态码和消息、整批原则、软删除与密文删除、不做级联与不做任务引用检查的依据；第 5 行的功能清单、第 48 行的「暂不提供批量操作」与第 56 行的已验证边界随之更正。
- [x] `docs/logs/`：本阶段的 AI 决定随 Phase 4 的日志条目一并记录，不单独写入。

## Phase 2 — 工作台：批量删除入口与确认

Targets: `apps/web/src/lib/api/datasource.ts`、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx`、`apps/web/e2e/datasource-fixture.ts`、`apps/web/e2e/datasource.spec.ts`、`/scripts/verify-e2e-under-load.sh`
Skill: none

- [x] Add: `apps/web/src/lib/api/datasource.ts` 新增 `deleteDataSources(ids: string[])`，以逗号连接各编号后访问 `DELETE /wdata/datasources/{ids}`（请求选项与现有删除相同）；`deleteDataSource(id)` 改为调用它，发出的地址不变。
- [x] Add: 列表工具栏在「已选 N 项」之后增加按钮「批量删除」（带垃圾桶图标）：`canRemove` 为真时才渲染；`selected` 为空，或选中的记录里有状态变更正在进行的（该编号在 `pendingStatus` 里）时禁用。点击后打开删除确认框。
- [x] Add: 删除确认框统一为一个：状态由「待删除的数据源列表」驱动。行内「删除」按钮放入一条记录，对话框文案不变（「确定删除数据连接“名称”吗？」）；「批量删除」放入当前页选中的记录，标题「删除数据连接」，文案「确定删除选中的 N 项数据连接吗？」。确认后一次请求删除全部记录；成功后清空选中、失效列表查询并提示「删除成功」；失败时对话框保持打开，服务端消息由请求层提示，行与选中状态不变；请求期间「取消」与确认按钮禁用，确认按钮显示「删除中」。
- [x] Decision: 按钮文案用「批量删除」而不是消息页的「删除 (N)」。理由：行内已有「删除」按钮，工具栏需要不同的可访问名称；数量已由旁边的「已选 N 项」给出。无删除权限时不渲染（与行内「删除」按钮、新增按钮的规则一致），而不是渲染后禁用。
- [x] Decision: 选中里有状态变更进行中的记录时禁用「批量删除」。理由：与行内删除按钮的既有规则一致（`docs/design/datasource-management.md:46`），避免一次删除与一次启停同时作用于同一条记录。
- [x] Decision: 批量删除只作用于当前页的选中记录。依据 WI48 的决定（选中状态只在当前页有效）；每页最多 50 条，低于服务端 100 个编号的上限。
- [x] Add: 模拟夹具 `installFixture` 增加 DELETE 替身：匹配 `/api/wdata/datasources/<编号串>`，记录请求路径；删除模式分三种——正常（从列表数据里移除这些记录并返回成功）、保持（请求挂起直到 `releaseDelete`）、按给定状态码与消息返回失败；控制对象提供已记录的删除请求、`setDeleteMode` 与 `releaseDelete`。
- [x] Proof: 在 `datasource.spec.ts` 末尾增加 8 条用例（模拟套件由 35 项增至 43 项）。批量删除的界面状态逐项对应：
  - 无选中时禁用；选中后可用；选中里有状态变更进行中的记录时禁用，该变更结束后恢复（用状态替换身的保持模式）；
  - 没有 `da:dataSource:remove` 时不渲染「批量删除」；
  - 打开对话框显示「确定删除选中的 N 项数据连接吗？」，取消后不发请求、选中不变；
  - 请求进行中：「取消」与确认按钮禁用，确认按钮显示「删除中」；放行后完成；
  - 确认后请求 `DELETE /api/wdata/datasources/<逗号连接的编号>`，成功提示出现，行消失，「已选 0 项」；
  - 被拒（409）：服务端消息可见，对话框保持打开，行仍在，选中不变；
  - 行内删除：对话框显示名称，确认后请求单编号地址，行消失；
  - 行内删除取消：不发请求。
- [x] Fix: `/scripts/verify-e2e-under-load.sh:26` 的 `expected_tests_datasource` 改为模拟套件的最终条数，并同步第 6 行的注释。
- [x] Proof: `pnpm e2e:typecheck` 通过；`frontend` 键通过；模拟套件以 `--list` 与实际运行核对条数并记录。

Exit Criteria:

- [x] 行内删除、行内启停、列显隐、排序、分页与项目选择的既有用例不放宽断言且全部通过；上面枚举的八条界面状态都有断言。
- [x] `apps/web/AGENTS.md` 无需更新时写明 `No owner-doc update required`。
- [x] `docs/logs/`：本阶段的决定随 Phase 4 的日志条目一并记录，不单独写入。

## Phase 3 — 真实后端证据

Targets: `apps/web/e2e/datasource-permissions.spec.ts`、执行当日的测试记录（同日为 `docs/testing/2026/12-14.md`，只能在第 35 行之后追加，因为 `apis.csv:2` 引用的是它的第 14 行；跨日则新建当日文件）
Skill: none

- [x] Add: 在权限套件末尾新增两条串行用例（套件由 17 项增至 19 项），临时记录一律在 `try ... finally` 里清理，清理错误不抛出而是收集后断言（沿用套件里 `cleanupErrors` 的写法）；沿用既有断言约定（直接调用接口只断言状态码，服务端提示只用 `getByText` 定位并断言可见，不对含服务端内容的元素用 `toContainText`）：
  - 用例 18（接口与无权限界面）：由管理员创建两条停用的临时 PostgreSQL 数据源与一条停用的临时 Doris 数据源，并把其中一条分配给临时项目。普通成员直接调用批量删除返回 403；界面上勾选一行后没有「批量删除」按钮。管理员把已分配的那条放进批次：返回 409，逐个读取确认批次里的记录都还在；批次里混入不存在的编号：返回 404，记录都还在；最后批量删除两条未分配的记录成功，逐个读取返回 404。清理时先解除分配再删除。
  - 用例 19（有权限的界面）：由管理员创建三条停用、未分配的临时数据源（其中一条是 Doris），并把一条停用的临时数据源分配给临时项目，全部在 `finally` 里清理（先解除分配再删除）。管理员经浏览器登录后：勾选两条临时数据源，点击「批量删除」，对话框显示「确定删除选中的 2 项数据连接吗？」，确认后两行消失并显示「已选 0 项」；对第三条临时数据源点击行内「删除」，对话框显示其名称，确认后该行消失；对已分配的那条点击行内「删除」，确认后出现服务端消息「请先取消数据源的项目分配」且该行仍在。
- [x] Add: 在执行当日的测试记录末尾追加本项记录与供台账引用的证据行，写明日期、环境、各场景的观察与预期、各套件实际条数与退出码。证据行须满足 `/scripts/qdata-reference/ledger.mjs:457-471`：含对应台账项目的完整名称、`1.6.11` 或固定提交与通过字样，且不含「失败」「未通过」「不通过」「未能通过」「未验证」或任何带 fail 的英文；按接口证据与浏览器证据分别写明。
- [x] Proof: `browser` 键的两条真实栈命令通过，权限套件以 `--list` 与实际运行核对为 19 项。

Exit Criteria:

- [x] 批量删除的成功路径、三种整批拒绝（409、404、403）与两种界面入口在真实后端隔离栈上都有通过证据；没有用跳过或模拟结果代替真实链路。

## Phase 4 — 台账与文档对齐

Targets: `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、`docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/logs/2026/12-14-qdata-migration.md`、`docs/logs/index.md`、`docs/roadmaps/qdata-migration-roadmap.md`
Skill: none

- [x] Add: 更新台账里涉及删除的行（证据行指向测试记录，模拟用例的代码证据按 `::标题` 引用）：
  - `apis.csv:14`（`DELETE /da/dataSource/{ids}`）改为 `已实现并验证`，目标端点写 `DELETE /wdata/datasources/{ids}`；备注写明批量规则与整批原则，以及有意不同之处（不做级联，已分配的须先解除分配；上游该端点不做任何检查并留下孤儿关联）。
  - `apis.csv:16`（`DELETE /da/dataSource/{ids}/{type}`）保持 `部分实现`：备注改为批量与关联保护已由 WI49 交付，上游服务不读取 `type`、w-data 不设该参数，任务引用检查仍由 WI21 承接。
  - `pages.csv:6`（更多菜单：删除按钮）与 `:79`（`delDaDatasource`）改为 `已实现并验证`，写目标落点、证据与说明。
  - `pages.csv:80`（`removeDppOrDa`）与 `:109`（`handleDelete`）保持 `部分实现`：备注改为批量删除与关联保护已由 WI49 交付并给出证据行，任务引用检查仍由 WI21 承接，与 `apis.csv:16` 同步；`:80` 注明不区分 `type`，`:109` 注明工具栏批量删除是按所有者 2026-12-13 的决定实现、上游该按钮是注释。
  - `pages.csv:102` 与 `:206` 的备注把「批量操作归 WI49」改为批量删除已由 WI49 交付，状态不变。`pages.csv:125` 与 `:213` 归 WI40，不动。
  - 运行 `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --write --domain datasource` 刷新统计块，再跑 `ledger` 键；用同一命令加 `--summary` 核对承接：预期的统计变化是 `apis.csv` 已实现并验证 2 变 3、部分实现 9 变 8，`pages.csv` 已实现并验证 26 变 28、已实现待验证 88 变 87、部分实现 3 变 2，其余不变。
- [x] Add: 锚点核对按 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 预防清单里的内联 `node -e` 脚本执行，第一个参数取基线 `813bf7f`，第二个参数取台账目录 `docs/references/qdata-1.6.11/ledgers/datasource`，覆盖本次改动的全部文件；本计划触碰的台账行按内容重新定位，未触碰行的漂移记录候选数、实际漂移数与逐文件明细（归 WI52）。
- [x] Add: 同步文档（现在时）：`docs/design/app-overview.md:29` 的数据连接页面说明补上删除与批量删除；`docs/design/feature-inventory.md:23` 去掉「批量删除见路线图 M4-WI49」并反映现状；`docs/context/project-context.md:52-54` 同步后端测试总数、模拟套件 43 项与权限套件 19 项；`docs/context/codebase-map.md` 的 Tests 行同步条数与核实日期；`docs/guides/runtime-environment.md` 仅在命令或前置变化时更新，否则在执行备注中写明无需更新。
- [x] Add: `docs/logs/2026/12-14-qdata-migration.md` 的 M4-WI49 条目已有协调者写入的所有者决定（第 5 行），在其下补记本计划的 AI 决定（端点形状、解析位置与单编号的收紧、整批原则、保持先解除分配、拒绝消息带名称、按钮文案与禁用规则、批量只作用于当前页、不做任务引用检查）、重复或返工、记录评估（是否需要 bug note 与 durable lesson，否定结论也要写）与验证状态一行，并更新 `docs/logs/index.md` 里该文件的说明。若执行已跨日，`docs/logs/2026/12-14-qdata-migration.md` 仍然不动（日志只追加），其余内容写进当日带路线图后缀的新文件，条目开头用一行指向 `docs/logs/2026/12-14-qdata-migration.md:5` 的所有者决定。
- [x] Fix（协调者在载荷快照前完成；执行者不改路线图文件、不勾这一项）: 更新 `docs/roadmaps/qdata-migration-roadmap.md` 的 `## Current Baseline`——「已实现」与「注」里的清单补上本项。协调者完成更正后勾选本项，并在 `--snapshot` 之前重跑 `docs` 键。
- [x] Proof: 依次运行 `backend`、`frontend`、`browser`、`ledger`、`docs` 五个键并记录退出码、后端总数与跳过数、各套件实际条数；运行 `fnm exec --using=22 node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-14-2313-datasource-batch-delete-plan.md`，要求 `receipt integrity: PASS`（此时尚无验证回执与闭环回执，“not delivery-ready”的各行属预期）。

Exit Criteria:

- [x] 台账里涉及删除的行、owner doc、验证基线与测试记录相互一致；`ledger` 与 `docs` 键通过。
- [x] 压测脚本的预期条数与模拟套件的实际条数一致。
- [x] `docs/logs/` 已按决定条目更新，记录评估已写。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验，不设复选框。

## Execution

- Executor: s-wi49-exec-01

### Phase 1 执行记录（2026-12-15）

- 实际改动（Skill: none）：
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`：第 68 到 72 行原地改写，`@DeleteMapping("/{ids}")`，路径变量 `ids` 为 `String` 并原样交给服务层；文件仍为 109 行，其余行号与内容不变。
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`：既有 `delete(Principal, long)`（第 329 到 331 行）改为 `delete(principal, Long.toString(id))` 委托，`id <= 0` 经编号串校验仍返回 400「数据源编号无效」；新增 `delete(Principal, String ids)`（第 624 行）、`parseDeleteIds`（第 646 行）、`assignmentsFor`（第 662 行）与 `unassignMessage`（第 671 行），全部放在类末尾、三个静态异常工厂之前，未新增 import；文件由 637 行变为 686 行。执行顺序与计划一致：要求 `da:dataSource:remove` → 解析编号串（`split(",", -1)`，原始分片至多 100 个，每片匹配既有常量 `POSITIVE_ID_PATTERN` 且能解析为 `long`，`TreeSet` 去重升序）→ 同一事务内取全部编号的有效关联快照（一条带 `LEFT JOIN da_datasource` 的查询，按 `datasource_id, project_id` 升序）→ 非空即 409 → 按升序逐个 `source(principal, id, true)` 锁行（缺行即 404）→ 复用 `requireOwnerWhenUnassigned` 做归属校验 → 锁后复核关联 → 逐个物理删除密文行并软删除主记录（语句与单条删除相同）。
  - 新增 `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java`（8 项）：`batchDeleteSoftDeletesEverySourceAndRemovesEveryCiphertext`、`assignedSourceRejectsTheWholeBatchAndNamesOnlyThisTenantsAssignedSources`、`missingForeignOrDeletedSourceRejectsTheWholeBatch`、`unassignedSourceCreatedBySomeoneElseIsDeletedOnlyByItsCreatorOrSuperAdmin`、`removePermissionIsCheckedBeforeTheIdString`、`invalidIdStringsReturn400AndOneHundredPartsIsTheUpperBound`、`assignmentAddedAfterTheFirstSnapshotIsCaughtAfterLocking`、`controllerPassesTheCommaJoinedIdsAndWrapsEveryOutcomeInResult`。锁后复核用例自带一份 `PausingJdbc`，在 `queryForList(String, SqlParameterSource)` 的重写里按关联快照那条 SQL 的前缀暂停；并发写入经真实的 `service.update` 分配项目并提交后放行。
  - `docs/design/datasource-management.md`：原地改写第 5、30、42、48、52、56 行，文件仍为 58 行；删除契约（地址、编号串规则与上限、检查顺序与各失败的状态码和消息、整批原则、软删除与密文删除、不做级联与不做任务引用检查的依据）写在第 52 行，第 56 行的已验证边界指向 Phase 3 新建的 `docs/testing/2026/12-15.md`。
- 七项 Decision 的落地位置：端点形状、解析位置、单编号收紧、整批原则与拒绝消息带名称写入 owner doc 第 52 行；不做级联与不做任务引用检查写入第 30 行与第 52 行。
- 边界说明（计划未展开的细节，按计划文字取严格读法）：409 消息超过 5 个名称时渲染为「请先取消数据源的项目分配：名称1、…、名称5等 N 个」（N 为被拦下的数据源总数）；检查顺序为关联 409 → 存在性 404 → 归属 403，批次里同时有已分配与不存在的编号时返回 409。
- 验证（`backend` 键）：`bash scripts/isolated-doris-stack.sh --backend` 退出码 0。`mvn verify` 共 88 项、0 失败、0 错误、跳过 2 项（仅真实 DolphinScheduler 的 `SchedulerProjectDolphinTest`），较基线 80 项多出的 8 项即新测试类；`DatasourceBatchDeletePostgresTest` 8 项全部通过，`DorisDatasourceConnectorLiveTest` 在 `verify` 内 7 项通过、无跳过，随后单独运行 7 项通过、无跳过。运行器输出 `WI18 cleanup verified`，按标签核对无残留容器，宿主锁已清理；本次未出现瞬态 `ERROR 1105`。业务服务可运行包由本次运行重新生成。
- 计数口径：只统计本次运行写出的 16 份 surefire 报告（时间戳 2026-12-15 00:29 到 00:30），目录里 2026-12-13 的旧报告（文件名带 `-ordinary_no_env`、`-missing_env` 后缀）不计入。
- 迭代方式与区分度核对（不属于验证键）：起草用例时用一个仅绑定回环地址、用完即删的一次性 PostgreSQL 容器单独跑新测试类与两个既有数据源测试类（8、27、6 项全部通过，容器已按标签核对无残留）；随后做了一次变异核对——临时去掉锁后复核那一行，`assignmentAddedAfterTheFirstSnapshotIsCaughtAfterLocking` 由通过变为报错（删除未被拒绝），还原后该行与基线副本逐字节一致。

### Phase 2 执行记录（2026-12-15）

- 实际改动（Skill: none）：
  - `apps/web/src/lib/api/datasource.ts`：第 70 到 72 行原地改写，`deleteDataSource(id)` 改为调用 `deleteDataSources([id])`；新增 `deleteDataSources(ids)`（第 75 到 77 行），以 `ids.map(encodeURIComponent).join(',')` 拼接后访问 `DELETE /wdata/datasources/{ids}`，请求选项不变。单个编号时地址与改动前逐字相同。
  - `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx`：第 4 行的 `lucide-react` 引入并入 `Trash2`，第 19 行原地改名为 `deleteDataSources`，未新增 import 行；第 81 行原地替换，`deleting` 改为「待删除的数据源列表加入口标记」（`{ sources: DataSource[]; batch: boolean } | null`，一行换一行）；第 134 行原地改写为 `setDeleting({ sources: [source], batch: false })`；工具栏按钮插在 `actions` 片段里「已选 N 项」之后（第 261 到 272 行），`canRemove` 为真才渲染，`disabled` 取「没有选中或选中的编号里有 `pendingStatus` 中的编号」；删除确认框在第 352 到 366 行改写为列表驱动，行内入口文案不变，批量入口文案「确定删除选中的 N 项数据连接吗？」，`action` 请求成功且来自批量入口时清空选中，失效查询、成功提示、失败保持打开与请求期间禁用按钮均沿用共享的 `DeleteConfirmDialog`（未改该组件）。文件由 350 行变为 369 行，第 250 行仍是 `<TableToolbar`，第 250 行之前只有上述四处一行换一行的原地改写。
  - `apps/web/e2e/datasource-fixture.ts`：新增 `DeleteMode`（正常、保持、按给定状态码与消息返回）；DELETE 替身匹配 `/api/wdata/datasources/<编号串>`、记录请求路径，控制对象新增 `deletes`、`setDeleteMode` 与 `releaseDelete`；单行模式的列表分支在记录删光后返回空列表（此前直接展开 `rows[0]`）。
  - `apps/web/e2e/datasource.spec.ts`：只在文件末尾追加 8 条用例（第 1124 到 1306 行），既有 32 条用例一字未改。标题依次为：批量删除按钮：无选中时禁用，选中后可用，选中含状态变更进行中的记录时禁用并在结束后恢复；没有删除权限时不渲染批量删除按钮；批量删除确认框显示选中数量，取消后不发请求且选中不变；批量删除请求进行中禁用取消与确认并显示删除中，放行后完成；批量删除确认后请求逗号连接的编号，成功后行消失并清空选中；批量删除被服务端以 409 拒绝时提示服务端消息，对话框保持打开且行与选中不变；行内删除确认框显示名称，确认后请求单编号地址且不影响其余选中；行内删除取消后不发请求。
  - `/scripts/verify-e2e-under-load.sh`：第 26 行 `expected_tests_datasource` 改为 43，第 6 行注释同步为 `datasource 43`。
- 三项 Decision 的落地位置：按钮文案、无权限不渲染、选中含状态变更进行中时禁用、只作用于当前页写入 owner doc 第 48 行。
- 与计划的偏离（形态，不是行为）：计划要求把新增的状态与处理函数放在第 250 行之后、`return (` 之前。工具栏的 `actions` 是渲染时立即求值的常量，写在它之后的 `const` 在求值时处于暂时性死区，无法被按钮的 `disabled` 与 `onClick` 引用；因此没有另立具名的状态或处理函数，而是把禁用条件与「取当前页选中记录」直接写成按钮 JSX 里的内联表达式（该片段在第 250 行之后）。低漂移的意图（第 250 行锚点不动、不新增 import 行）照常满足。
- 边界说明（计划未展开）：从「批量删除」进入且只选中一条时，同样显示「确定删除选中的 1 项数据连接吗？」，行内入口才显示名称；行内删除成功后不清空其余选中；请求里的编号按当前页的显示顺序拼接（模拟用例先勾选编号较大的记录，断言路径为 `/api/wdata/datasources/32,31`）。
- `apps/web/AGENTS.md`：`No owner-doc update required` — 本次没有新增或改动验证命令、套件运行方式与前置条件，批量删除的交互归 owner doc `docs/design/datasource-management.md`。
- 验证：`pnpm e2e:typecheck` 退出码 0。`frontend` 键在 `apps/web` 内 `pnpm --version` 为 `12.9.1`，`pnpm check` 退出码 0（`oxfmt --check` 全部通过、`oxlint` 0 warnings 0 errors、`tsc --noEmit` 通过、Vitest 21 个文件 196 项通过、生产构建通过）；跑完后 `git status --short apps/web/pnpm-lock.yaml` 为空，锁文件未被改写。模拟套件 `pnpm exec playwright test -c playwright.datasource.config.ts` 的 `--list` 为 43 项（2 个文件），实跑 `43 passed (1.3m)`，退出码 0。
- 返工（一次，不构成重复）：模拟套件首跑 42 通过、1 失败，失败的是 409 用例里「对话框打开时行仍在」的断言——确认框打开时表格被标记为 `aria-hidden`，`getByRole('row')` 找不到行；改为按 `tbody tr` 与 `[role="checkbox"]` 定位并补上两个复选框仍为选中的断言后重跑 43 项全部通过。该次修正发生在首跑 `frontend` 键之后，五个键在 Phase 4 的 Proof 里对最终状态重跑。

### Phase 3 执行记录（2026-12-15）

- 实际改动（Skill: none）：
  - `apps/web/e2e/datasource-permissions.spec.ts`：第 3 行引入 `BrowserContext` 与 `Response` 类型，第 38 行的头注释改为 19 条并补上 WI49；在用例 17 之后追加（第 1265 到 1587 行）：常量 `ABSENT_ID`（取 64 位整数的最大值作「不存在的编号」，顺序号发不到这里）、跟踪管理员页的模块变量 `adminPage` 与一个追加的 `afterEach`（失败时同样丢弃管理员页的页面内容）、辅助函数 `createTempProject`、`createTempSource`、`cleanupTempRecords` 与 `deleteOf`，以及用例 18（第 1360 行）与用例 19（第 1462 行）。既有 17 条用例与既有 `afterEach` 一字未改。
  - 用例 18「批量删除契约：无删除权限的成员被拒且界面无入口，已分配或不存在的编号使整批被拒，未分配的整批删除成功」：管理员创建临时项目、一条已分配的停用 PostgreSQL 数据源、一条未分配的停用 PostgreSQL 数据源与一条停用的临时 Doris 数据源；成员（此时只有查询类角色）直接调用批量删除返回 403，界面上勾选一行后没有「批量删除」按钮；管理员把已分配的那条放进批次返回 409 并逐个读取确认记录都在，批次混入不存在的编号返回 404 并逐个读取确认记录都在，最后批量删除两条未分配的记录返回 200、逐个读取为 404。临时记录在 `finally` 里先解除分配再删除，清理错误只收集并在 `finally` 之后断言。
  - 用例 19「删除界面：有删除权限时批量删除两条成功，行内删除成功，已分配的行内删除被拒并提示服务端消息」：管理员创建临时项目、三条停用未分配的临时数据源（其中一条是 Doris）与一条已分配的停用数据源；另开浏览器上下文，经 `loginViaUiAs` 以管理员登录后勾选两条点击「批量删除」，对话框显示「确定删除选中的 2 项数据连接吗？」，确认后请求返回 200、两行消失并显示「已选 0 项」；对第三条点击行内「删除」，对话框显示其名称，确认后返回 200 且该行消失；对已分配的那条点击行内「删除」，确认后返回 409、出现服务端消息「请先取消数据源的项目分配」且该行仍在；最后逐个读取确认三条已删为 404、已分配的为 200。登录后把 `state.admin` 换成浏览器里的会话，清理沿用同一会话。
  - `docs/testing/2026/12-15.md`：按跨日规则新建执行当日的测试记录（第 14 到 17 行是供台账引用的证据行）；`docs/testing/2026/12-14.md` 未动。
- 说明：真实栈上的 403 证据是「缺 `da:dataSource:remove` 的成员」，计划用例 18 即如此定义；「非创建者删除未分配数据源」的归属 403 需要另一个带删除权限的非超级管理员账号，真实栈上没有，由 PostgreSQL 集成测试覆盖。用例 19 里「已分配的行仍在」的断言按 `tbody tr` 定位——确认框保持打开时表格被标记为 `aria-hidden`，`getByRole('row')` 找不到行。
- 验证（首轮，`WDATA_E2E_BROWSER` 指向系统 Chrome）：`pnpm e2e:typecheck` 退出码 0；`pnpm e2e:diagnostics` 全部 PASS（reporter 输出 88 行、测试产物 5 个文件含 4 份 `error-context.md`），退出码 0；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`：`--list` 为 19 项（1 个文件），实跑项目关联探针 `9/9 checks passed.`、权限套件 `19 passed (59.0s)`，退出码 0，`WI18 cleanup verified`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'` 首跑在「Doris synthetic objects」阶段遇到瞬态 `ERROR 1105 (HY000)`（`WI18 SQL diagnostic`，退出码 2，尚未进入测试），核对按运行器标签无残留容器（计数为 0）、宿主锁已清理后重跑一次，`1 passed (26.1s)`，退出码 0，`WI18 cleanup verified`。
- 最终状态的五个键结果写在 Phase 4 的执行记录里。

### Phase 4 执行记录（2026-12-15）

- 实际改动（Skill: none）：
  - `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`：第 14 行（`DELETE /da/dataSource/{ids}`）由 `部分实现` 改为 `已实现并验证`，目标端点写 `DELETE /wdata/datasources/{ids}`，证据为 `DatasourceController.java:68`、`DatasourceService.java:624`、owner doc 第 52 行与测试记录第 14 行，备注写明编号串规则、检查顺序、整批原则与两处有意不同；第 16 行（`DELETE /da/dataSource/{ids}/{type}`）保持 `部分实现`（承接 WI21），备注改为批量与关联保护已由 WI49 交付、w-data 不设 `type`，锚点同步到新位置。
  - `docs/references/qdata-1.6.11/ledgers/datasource/pages.csv`：第 6 行（更多菜单：删除按钮）与第 79 行（`delDaDatasource`）由 `已实现待验证`、`部分实现` 改为 `已实现并验证`，写目标落点、证据与说明；第 80 行（`removeDppOrDa`）与第 109 行（`handleDelete`）保持 `部分实现`，备注改为批量删除与关联保护已由 WI49 交付并给出证据行，任务引用检查仍由 WI21 承接，第 80 行注明不区分 `type`，第 109 行注明工具栏批量删除按所有者 2026-12-13 的决定实现、上游该按钮是注释；第 102、206 行（`handleSelectionChange`）只把「批量操作归 WI49」改为「批量删除已由 WI49 交付」，状态不变；第 125、213 行未动。按校验器的规则，`::标题` 形式的测试引用写在备注列，`wdata_evidence` 列只放「路径:行号」。
  - `docs/references/qdata-1.6.11/ledgers/datasource/README.md`：经 `--write` 刷新统计块，`apis.csv` 已实现并验证 2→3、部分实现 9→8，`pages.csv` 已实现并验证 26→28、已实现待验证 88→87、部分实现 3→2，与计划预期一致。
  - 文档同步（现在时）：`docs/design/app-overview.md:29` 补上行内删除与工具栏批量删除；`docs/design/feature-inventory.md:23` 去掉「批量删除见路线图 M4-WI49」并写进行内删除与工具栏批量删除；`docs/context/project-context.md:52` 同步后端 88 项（86 通过、2 跳过），`:54` 同步模拟套件 43 项与权限套件 19 项，两处都补上 `docs/testing/2026/12-15.md`；`docs/context/codebase-map.md` 的 Tests 行同步三个条数、补上新测试类并把核实日期改为 2026-12-15，Frontend app 与 Frontend API 两行核对后更新日期并在接口说明里补上 `deleteDataSources`；`docs/guides/runtime-environment.md` 经通读核对，命令与前置均无变化，无需更新。
  - 日志：新建 `docs/logs/2026/12-15-qdata-migration.md`（条目开头一行指向 `docs/logs/2026/12-14-qdata-migration.md:5` 的所有者决定，记录 AI 决定、返工、已立经验的重复再现与记录评估），`docs/logs/index.md` 加上该文件的索引行并在 12-14 那一行补上 M4-WI49 所有者决定的说明；`docs/logs/2026/12-14-qdata-migration.md` 未动。
  - 测试记录：`docs/testing/2026/12-15.md` 新建，第 14 到 17 行是供台账引用的证据行（接口证据与浏览器证据分开写）。
- 返工（一次，不构成重复）：`ledger` 键首跑报 13 处差异——我把 `::标题` 引用放进了 `wdata_evidence` 列，而 `/scripts/qdata-reference/ledger.mjs:438-453` 要求该列的每个 token 都是「路径:行号」；把这类引用移到备注列后 `--write`、`--summary`、`--check` 全部通过。
- Lesson 04 锚点核对（基线 `813bf7f`，目录 `docs/references/qdata-1.6.11/ledgers/datasource`，用经验 04 预防清单的内联脚本计数，再逐个打开被引用行与基线比对）：
  - 未触碰台账行：**候选数 158 处（分布在 147 行）、内容相对基线已变 37 处、实际漂移数 1 处、已重新定位数 0 处（归 WI52）**。37 处内容变化里 36 处是原地改写（owner doc 第 5 行 28 处、第 30 行 7 处，控制器第 70 行 1 处），锚点仍落在同一段落或同一条语句上；真正的漂移是 `pages.csv:120` 引用的 `DatasourceService.java:357`（既有单条删除改为委托后上移 12 行）。
  - 逐文件明细：`docs/design/datasource-management.md` 候选 66 / 内容已变 35 / 漂移 0；`datasource-list.tsx` 候选 51（50 行）/ 0 / 0；`apps/web/src/lib/api/datasource.ts` 候选 7 / 0 / 0；`DatasourceService.java` 候选 23（22 行）/ 1 / 1（`apis.csv` 7、`fields.csv` 3、`menus.csv` 9、`pages.csv` 4）；`DatasourceController.java` 候选 11 / 1 / 0。受影响的未触碰行里没有 `已实现并验证` 的行。计划基线里 `DatasourceController.java` 的 36 处把 qData 的 `DaDatasourceController.java` 也数了进去，按预防清单脚本的实际候选是 13 处（台账改动前）。
  - 本次触碰的 8 个台账行里原有的 8 处代码锚点全部按内容重新定位。
- 五个键最终实测结果（对最终状态依次运行，全部串行，`WDATA_E2E_BROWSER` 指向系统 Chrome）：
  - `backend`：`bash scripts/isolated-doris-stack.sh --backend` — exit=0；`mvn verify` 88 项（86 通过、0 失败、0 错误、跳过 2 项真实 DolphinScheduler），`DorisDatasourceConnectorLiveTest` 7 项通过、跳过 0，`WI18 cleanup verified`。
  - `frontend`：`cd apps/web && pnpm --version && pnpm check` — `pnpm` 12.9.1，exit=0（`oxfmt --check` 511 文件、`oxlint` 499 文件 0 warnings 0 errors、`tsc --noEmit` 通过、Vitest 21 文件 196 项通过、生产构建通过）；`apps/web/pnpm-lock.yaml` 未被改写。
  - `browser`（五条命令全部 exit=0）：`pnpm e2e:typecheck`；`playwright.datasource.config.ts` `--list` 43 项（2 文件）、实跑 43 passed (1.3m)；`pnpm e2e:diagnostics` PASS（reporter 输出 88 行、测试产物 5 个文件含 4 份 `error-context.md`）；隔离栈探针加权限套件 `9/9 checks passed.`、`--list` 19 项（1 文件）、`19 passed (52.6s)`、`WI18 cleanup verified`；隔离栈 Doris 套件 `1 passed (25.1s)`、`WI18 cleanup verified`。
  - `ledger`：快照 `/private/tmp/wdata-qdata-v1611` HEAD=`389fd38ba9356273d38a95f09754611a4df77419` 且工作区干净；`ledger.mjs --check --domain datasource` exit=0，`--summary` 报告没有缺承接编号的行。
  - `docs`：`check-doc-timeliness.mjs` 63 docs 无发现 exit=0；`check-doc-references.mjs` 75 active docs（local=538, external=83, example=54）exit=0；临时索引 `_tmp/age-docs.index` 下 `check-docs-garbled.mjs --blocking` 扫描 144 个 docs 文件（Candidate=0, Likely garbled=0）exit=0；临时索引用后已删除，`git diff --cached --name-only` 为空，真实 Git 索引保持为空。
- 空白与落盘核对：`git diff --check` 退出码 0；三个新文件（新测试类、测试记录、当日日志）与计划文件的 `git diff --no-index --check /dev/null <文件>` 均为退出码 1 且无输出，均以单个换行结束。
- 协调者补充（2026-12-15，执行完成之后、冻结载荷之前）：（1）协调者逐个审阅了交付差异：服务端的检查顺序、消息与事务范围，前端的按钮渲染与禁用条件、统一的确认框，两个真实后端用例与八个模拟用例的断言，台账八个行的状态与证据锚点（`DatasourceController.java:68`、`DatasourceService.java:624`、`datasource-management.md:52`、`apps/web/src/lib/api/datasource.ts:70` 与 `:75`、测试记录第 14 到 17 行逐行落在所述声明上），以及统计块的变化；执行者报告的七处偏离都只是形态而非行为，判定合法。（2）协调者更正本计划基线里的一处数字：`DatasourceController.java` 被引用的行号锚点是 13 处而不是 36 处，原计数命令没有要求数字前不是字母，把 qData 的 `DaDatasourceController.java` 也数了进去（经验 02 的同一模式，由执行者的锚点核对暴露）；以基线提交重新按边界计数，五个文件依次是 55、13、25、67、9。
- 未修改 `docs/roadmaps/qdata-migration-roadmap.md`，未勾选协调者项，未写 `## Verification`、`## Closure` 回执，未改 `- Executor` 行。

### 返修记录（2026-12-15，首轮闭环审计之后）

- 实际改动（Skill: none，只改文档与台账备注，代码与测试未动）：
  - `docs/testing/2026/12-15.md`：只在文件末尾追加「隔离库迁移与备份恢复演练（首轮闭环审计返修）」一节（第 42 到 54 行），被台账引用的第 14 到 17 行行号未动；第 9 行的验证范围概述原地改为精确口径（真实后端隔离栈上验证的是整批成功、已分配 409、不存在 404、缺删除权限 403 与两个界面入口；归属 403、锁后复核与非法编号串只在真实 PostgreSQL 集成测试里验证）；第 16 行的「单位编号」改为「单个编号」，行号与「通过」字样不变。
  - `docs/design/datasource-management.md`：第 56 行原地改写为同一精确口径，第 52 行的「单位编号」改为「单个编号」；文件仍为 58 行，仍是原来的六处一行换一行。
  - `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`：第 14 行备注里的「单位编号」改为「单个编号」，状态、证据列与其余各列不变；`--write` 之后 `README.md` 的统计块内容未变。
  - 本计划：`## Task Route` 门控段里「对本项不适用」的表述改为「本次已实际执行」，写明命令、结果与测试记录所在；Phase 1 执行记录里 `DatasourceService.java` 的行数更正为 686（基线 637 行，净增 49 行）；Phase 2 执行记录里的「单位编号」改为「单个编号」。
  - `docs/logs/2026/12-15-qdata-migration.md`：补记返修说明（P2 的来由、协调者裁定、演练结果与同轮的措辞更正）和返修部分的记录评估，并把「缩短 12 行」更正为「旧方法体缩了 12 行、后续行号上移，文件净增 49 行」、「单位编号」更正为「单个编号」；`docs/logs/index.md` 里该文件的说明补上这次返修。
- 隔离库迁移与备份恢复演练：在仓库根运行 `bash scripts/verify-datasource-liquibase.sh`，退出码 0，29 项断言全部通过（各阶段累计：新库安装 5、005 快照 9、注入故障回滚 14、重试与重启 23、降级守卫与隔离恢复 29），脚本输出 `isolated PostgreSQL removed`。运行前按标签 `wdata.migration` 查询无容器；运行后按标签与名称前缀 `wi18-` 查询均无残留容器，脚本临时目录已删除，工作区里的业务服务可运行包未被改写（脚本在私有副本里打包），预存容器未被触碰。
- 验证：`ledger` 键 — 快照 `/private/tmp/wdata-qdata-v1611` HEAD=`389fd38ba9356273d38a95f09754611a4df77419` 且工作区干净，`ledger.mjs --check --domain datasource` exit=0，`--summary` 报告没有缺承接编号的行；`docs` 键 — `check-doc-timeliness.mjs` 63 docs 无发现 exit=0，`check-doc-references.mjs` 75 active docs（local=538, external=83, example=54）exit=0，临时索引 `_tmp/age-docs.index` 下 `check-docs-garbled.mjs --blocking` 扫描 144 个 docs 文件（Candidate=0, Likely garbled=0）exit=0，临时索引用后已删除，`git diff --cached --name-only` 为空。`backend`、`frontend`、`browser` 三个键本轮没有重跑：返修不涉及代码与测试，上一次通过的结果对应的是同一份代码。
- 空白与落盘核对：`git diff --check` 退出码 0；四个新文件（新测试类、测试记录、当日日志与本计划）的 `git diff --no-index --check /dev/null <文件>` 均为退出码 1 且无输出，均以单个换行结束；`apps/web/pnpm-lock.yaml` 无改动。
- 未修改 `## Verification`、`## Closure`、`## Draft Review Record` 与路线图文件，未改 `- Executor` 行。
- 协调者补充（2026-12-15，返修之后、重新冻结载荷之前）：（1）执行者在返修的记录评估里提请裁定是否为「计划把受保护区域的必需证据判为不适用」立一条经验；协调者按 `docs/guides/lesson-writing.md` 的四条标准裁定立项，自己写了 `docs/lessons/05-plans-must-not-waive-required-evidence-in-protected-areas.md` 并登记，日志的记录评估补了一条裁定；这是首次出现，暂不并入评审提示词。（2）协调者复核了返修差异：演练一节追加在测试记录末尾，被台账引用的第 14 到 17 行行号未动；owner doc 仍为 58 行；`apis.csv` 只有第 14 行备注的措辞变化；返修不涉及代码与测试。（3）第 2 轮闭环审计通过并指出经验 05 的一处证据缺口：经验把「写明第三项不适用及理由」归于第 1 轮草案评审的修改建议，而仓库里的评审记录只记了「评审指出没有处置」，评审者的原始报告没有入库；协调者把自己在第 1 轮收到的修改建议原意补进 `## Draft Review Record` 的第 1 轮结论行，经验 05 改为引用该记录，并把对评审提示词的引述更正为原话（它说的是 backlog 或 context 被放宽，没有点名受保护区域的必需证据）。只改文档，不改代码与测试。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-1-0986c0a2 to s-wi49-review-01
- 2026-12-14：iteration 1，共识 needs revision #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-1-0986c0a2
  独立评审（只读）结论 needs revision：0 项 P0、1 项 P1、6 项 P2、9 项 P3。P1：`pages.csv:80` 与 `:109` 升为已实现并验证，与它们自己列出的「任务引用检查」缺口及 WI21 的承接矛盾。P2：单编号请求「各失败状态码和消息都不变」说得过满（`01`、`+1` 现在会照常删除，权限校验先于编号检查）；锁后复核分支没有证明；「五种界面状态」没有枚举且请求进行中的禁用没有断言；批量按钮没有对齐行内「状态变更进行中」的禁用规则；受保护区域的「备份恢复演练」没有处置（评审者的修改建议原意是：在 Task Route 门控里写明「隔离库迁移与备份恢复演练」不适用及理由，依据是不改库表形状、不新增迁移）；所有者批准只留在计划自述里。P3：单编号的计数口径、名称排序与回退、披露边界、Lesson 04 的脚本参数与低漂移落点、owner doc 第 5 与第 56 行、追加位置的理由、`finally` 内不抛出、幂等性措辞、上游文案的引号与标点、`http.del` 的归类、受阻项的写法。
  协调者修订：全部采纳——只升级 `pages.csv:6` 与 `:79`，`:80`、`:109`、`apis.csv:16` 保持部分实现并写明统计块的预期变化；编号串解析移到服务层权限校验之后并把 `01`、`+1`、`" 1"` 写成有意的收紧；补锁后复核的双事务用例；枚举八条界面状态并补请求进行中的用例（模拟套件 43 项）；批量按钮在选中里有状态变更进行中的记录时禁用；写明备份恢复演练不适用的理由与替代证据；所有者决定先写入日志第 5 行；逐条更正 P3。请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-2-14f5b4de to s-wi49-review-01
- 2026-12-14：iteration 2，共识 passes draft review #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-2-14f5b4de
  独立评审（只读，同一评审者第 2 轮，窄范围）结论 passes draft review：第 1 轮的 1 项 P1、6 项 P2、9 项 P3 全部已解决；改动行上新发现 2 项 P2 与 5 项 P3（不阻断，建议激活前改掉）——「低漂移落点」对 `datasource-list.tsx` 自相矛盾（55 处锚点里 50 处在第 82 行之后，最大行号 250）；锁后复核用例没有写明同步方式，而 `DatasourceSnapshotPostgresTest.java` 已有 JDBC 层闭包暂停的先例 `PausingJdbc`，基线漏了它；锚点计数未附命令；跨日时「把条目整体写到新文件」会被读成搬走所有者决定；日志的 User decision 缺「改动的锚点」；WI13 的受阻原因在仓库里没有出处；`project-context.md` 的模拟套件条数漏写。
  协调者修订：7 项全部采纳——列表文件的新状态与处理函数改放到第 250 行之后、`return (` 之前，第 81 行与第 134 行原地改写；锁后复核改用 `PausingJdbc` 式的闭包暂停并写明新测试类自带一份，基线补上该先例；锚点计数附命令；跨日时 12-14 的日志不动、新文件条目指向第 5 行；日志的 User decision 补上「更新 `docs/design/datasource-management.md`」；WI13 与 WI15 的受阻原因改为「此前会话有记录、仓库内未找到出处」；验证基线同步补上模拟套件 43 项。请同一评审者做第 3 轮窄范围复核。
- dispatch review #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-3-0c92fded to s-wi49-review-01
- 2026-12-14：iteration 3，共识 passes draft review #review-wi49-2026-12-14-2313-datasource-batch-delete-plan-3-0c92fded
  独立评审（只读，同一评审者第 3 轮，窄范围）结论 passes draft review：第 2 轮的 7 项均已解决；并更正评审者前两轮报告里的两处数字——测试树里等待对方会话进入锁等待有 1 处先例（`ProjectRolePostgresTest.java:155-163`），`datasource.spec.ts` 的标题引用是 36 处（分布在 `pages.csv` 的 34 行）；另建议补上列表文件 import 行的处理、`PausingJdbc` 的行号范围与暂停条件、WI15 的出处。
  协调者修订：逐条复核属实后全部写进基线与落点说明；评审者声明接受的范围是「读到的文本加上述更正」，不需要第 4 轮。协调者把计划翻为 `active`。

## Closure Findings

返修依据：2026-12-15 首轮独立闭环审计（`#audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-1-1baa7c63`）通过，留下 1 项 P2 与 6 项 P3。P2：数据删除在 `docs/context/ai-autonomy-policy.md:70` 的必需证据里有一项「隔离库迁移与备份恢复演练」，本计划以「不改库表形状、不新增迁移」把它判为不适用，理由成立，但这等于由 AI 放宽了所有者确认过的证据要求，而所有者的「按照计划来」早于这条处置的写入。协调者裁定：不等所有者事后追认，把演练在隔离库上实际执行、以执行结果作为该项证据；整批失败时事务回滚的后端用例仍作为批量化风险的补充证据。P3 里的三处记录措辞一并更正；其余 P3（当前页无选中行时的前端防御、核对脚本头部的载荷前缀、`List.of()` 的可读性）不阻断，前一项归 WI21 在下次触碰删除路径时处理，后两项不设承接。

### 隔离库迁移与备份恢复演练

- [x] Add: 在仓库根运行 `bash scripts/verify-datasource-liquibase.sh`（一次性 PostgreSQL 容器：新库安装、005 升级、注入故障回滚、重试与重启、降级守卫与 `pg_dump` 后的隔离恢复），记录断言数与退出码，核对容器已按标签清理；结果写入 `docs/testing/2026/12-15.md`，并把本计划 `## Task Route` 门控段里「对本项不适用」的表述改为「已实际执行」。
- [x] Fix: 更正记录措辞——`docs/design/datasource-management.md` 第 56 行与 `docs/testing/2026/12-15.md` 第 9 行的验证范围概述改为精确口径（真实隔离栈上的 403 是缺删除权限；归属 403、锁后复核与非法编号串只在 PostgreSQL 集成测试里验证）；「单位编号」改为「单个编号」（owner doc 第 52 行、`apis.csv` 第 14 行备注、测试记录第 16 行、本计划 Phase 2 执行记录、`docs/logs/2026/12-15-qdata-migration.md`）；计划 Phase 1 执行记录里 `DatasourceService.java` 的行数更正为 686，日志里「缩短 12 行」更正为「旧方法体缩了 12 行、后续行号上移，文件净增 49 行」。
- [x] Proof: `ledger` 与 `docs` 键通过；`git diff --check` 与各新文件的 `git diff --no-index --check /dev/null <文件>` 无空白符告警。
- [x] Add（协调者）: 按 `docs/guides/lesson-writing.md` 新增经验 `docs/lessons/05-plans-must-not-waive-required-evidence-in-protected-areas.md` 并登记于 `docs/lessons/README.md`——受保护区域的必需证据不得由计划判为不适用，豁免须有所有者针对该项的明确确认；日志的记录评估随之更新。

## Verification

- payload 0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670 base=813bf7f13984c1b78e18de708bfd86a8e349662b paths=["apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/2026/12-15-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-14-2313-datasource-batch-delete-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-15.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java"]
- pass backend wi49coord1 exit=0 payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670
- pass frontend wi49coord1 exit=0 payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670
- pass browser wi49coord1 exit=0 payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670
- pass ledger wi49coord1 exit=0 payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670
- pass docs wi49coord1 exit=0 payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670
- payload b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd base=813bf7f13984c1b78e18de708bfd86a8e349662b paths=["apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/lessons/05-plans-must-not-waive-required-evidence-in-protected-areas.md","docs/lessons/README.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/2026/12-15-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-14-2313-datasource-batch-delete-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-15.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java"]
- pass backend wi49coord2 exit=0 payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd
- pass frontend wi49coord2 exit=0 payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd
- pass browser wi49coord2 exit=0 payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd
- pass ledger wi49coord2 exit=0 payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd
- pass docs wi49coord2 exit=0 payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd
- payload 2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd base=813bf7f13984c1b78e18de708bfd86a8e349662b paths=["apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/lessons/05-plans-must-not-waive-required-evidence-in-protected-areas.md","docs/lessons/README.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/2026/12-15-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-14-2313-datasource-batch-delete-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-15.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java"]
- pass backend wi49coord3 exit=0 payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd
- pass frontend wi49coord3 exit=0 payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd
- pass browser wi49coord3 exit=0 payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd
- pass ledger wi49coord3 exit=0 payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd
- pass docs wi49coord3 exit=0 payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd

## Closure

- dispatch audit #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-1-1baa7c63 to s-wi49-audit-01
- accepted #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-1-1baa7c63: passes closure audit——闭环审计者 s-wi49-audit-01 为冷启动独立会话，区别于草案评审者 s-wi49-review-01 与执行者 s-wi49-exec-01。载荷重算与计划 payload 行逐字一致，23 个路径均为整文件归属，工作区无其余改动、真实索引为空；五个验证键由审计者独立重跑全部 exit=0（backend：mvn verify 88 项、86 通过、跳过 2 项，DorisDatasourceConnectorLiveTest 7 项，DatasourceBatchDeletePostgresTest 8 项；frontend：pnpm check 通过、锁文件未改写；browser 五条命令：模拟套件 43 项、诊断全部 PASS、探针 9/9 与权限套件 19 项、Doris 套件 1 项；ledger：PASS；docs：63 与 75 个文档、乱码检查扫描 144 个文件）；Lesson 04 锚点独立复算为候选 158、已变 37、漂移 1（pages.csv:120 → DatasourceService.java:357，归 WI52）、重新定位 0，与记录一致；0 项 P0、0 项 P1、1 项 P2（数据删除受保护区域「备份恢复演练不适用」的处置实质成立但缺所有者明确确认的记录，承接 WI21）、6 项 P3。payload=0d6a656c30783c9c525e120ea97e25d5f3192e306be842c5004c65732d002670 ownership=whole-files
- dispatch audit #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-2-496c936d to s-wi49-audit-01
- accepted #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-2-496c936d: passes closure audit（第 2 轮窄范围）——闭环审计者仍为 s-wi49-audit-01，区别于草案评审者 s-wi49-review-01 与执行者 s-wi49-exec-01。载荷重算为 b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd，25 个路径均为整文件归属，真实索引为空、锁文件未改写、空白符检查无告警；相对第 1 轮，9 个代码与测试文件的修改时间与 inode 变更时间逐秒未变，backend、frontend、browser 沿用第 1 轮独立结果，ledger 与 docs 由审计者在新载荷上重跑 exit=0（台账 PASS、统计分布不变；63 与 75 个文档、乱码检查扫描 145 个文件）；备份恢复演练由审计者独立重跑 bash scripts/verify-datasource-liquibase.sh：退出码 0、五阶段累计断言 5 / 9 / 14 / 23 / 29、isolated PostgreSQL removed、无残留容器与临时目录、工作区可运行包与预存容器未被触碰，第 1 轮 P2 就此消解；返修逐项属实（owner doc 第 56 行与测试记录第 9 行为精确口径、单个编号替换 5 处、行数更正为 686，台账引用的测试记录第 14、15、17 行逐字节未变、第 16 行只改措辞）；新增 1 项 P3（经验 05 把「建议写明不适用及理由」归于第 1 轮草案评审，而计划里的评审记录只支持「评审指出没有处置、协调者修订时写成不适用」，规则与清单不受影响，不设承接）。payload=b8b5f2ac54b8a104f79a20ad425d2dbed6931ef744ad54b9ae5d471f8a00e2cd ownership=whole-files
- dispatch audit #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-3-490c42f4 to s-wi49-audit-01
- accepted #audit-wi49-2026-12-14-2313-datasource-batch-delete-plan-3-490c42f4: passes closure audit（第 3 轮窄范围）——闭环审计者仍为 s-wi49-audit-01，区别于草案评审者 s-wi49-review-01 与执行者 s-wi49-exec-01。载荷重算为 2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd，25 个路径均为整文件归属，frontmatter 完好，## Closure 依次为派发 1、接受 1、派发 2、接受 2、派发 3，## Verification 三组回执各绑定对应摘要；相对第 2 轮只有计划与经验 05 两个文件有改动，9 个代码与测试文件的修改时间与 inode 变更时间逐秒未变，backend、frontend、browser 沿用此前独立结果，ledger 与 docs 由审计者在新载荷上重跑 exit=0（台账 PASS、统计分布不变；63 与 75 个文档、乱码检查扫描 145 个文件）；两处文档更正属实：计划第 275 行补入评审者修改建议原意并注明是协调者的转录，经验 05 场景段改为引用该记录、根因第 3 条的引述与 plan-audit-prompt.md 第 37 行原话相符，第 2 轮 P3 与引述偏差就此消解；回执脚本失误已核实无残留：修复前副本首行为派发行且含 5 条提前写入的 pass 行，修复后 02:44:38 的载荷快照即为 2780e551，验证开始时入库的计划与当前只差第 3 轮载荷行与 5 条 pass 行，pass 行在全部运行结束（02:52:49）之后写入（02:53:04）；新增 1 项 P2（回执由脚本写入，违反 Hard Rule 11 与闭环审计提示的「不得用脚本写计划内容」，已自纠且对本轮结论无影响，由本回执留痕，建议在交付日志条目里补记）与 1 项 P3（草案评审记录的注释行被原地改写而非追加，未提交前可接受，不设承接）。payload=2780e5519758dbbe2149b7d3f6dc90821da83cc7de52719940dbdc18c16e72cd ownership=whole-files

## Deferred But Adjudicated

### 删除数据源前的任务引用检查

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: w-data 目前没有数据研发任务，检查没有对象；所有者 2026-12-07 决定随任务功能实现。台账 `apis.csv:16`、`pages.csv:80`、`:109` 因此保持 `部分实现`。
- Successor Required: `yes`（WI21）

### 级联删除项目关联

- Classification: `watch-only residual`
- Why Not Blocking Closure: 上游删除已分配的数据源会连带物理删除关联；w-data 按「先解除分配才能删除」的规则整批拒绝，这是所有者 2026-12-07 裁定的有意不同。
- Successor Required: `no`（重开事件：所有者希望允许直接删除已分配的数据源时）

### 工具栏批量修改

- Classification: `watch-only residual`
- Why Not Blocking Closure: 上游模板里该按钮是注释，所有者没有要求；本项只交付批量删除。
- Successor Required: `no`（重开事件：所有者提出需要批量修改时另立工作项）

### 未被本项触碰的台账行号锚点漂移

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本项改动 `DatasourceController.java`、`DatasourceService.java`、`datasource-list.tsx` 与 owner doc，未被触碰的台账行里指向它们的行号锚点会继续漂移（WI47、WI48、WI50 已累计留下同类漂移）；核对脚本与计数口径见 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`。
- Successor Required: `yes`（WI52）
