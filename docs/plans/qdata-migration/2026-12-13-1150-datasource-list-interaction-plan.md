---
status: active
mission: qdata-migration
work-item: M4-WI48
verify: [backend, frontend, browser, ledger, docs]
---

# M4-WI48 数据源列表交互与项目选择筛选计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI48；`docs/design/datasource-management.md`；`docs/design/project-management.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[资产入口数据源页面](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-ui/src/views/da/datasource/index.vue)；所有者 2026-12-13 决定「希望 w-data 的列表带上多选」。
> Related: WI47（数据源列表行内启停，已交付 `bd400de`）、WI49（数据源批量删除契约与关联保护，依赖本项，数据删除先问再做）、WI50（列表接口其余的过滤、排序与分页条件）、WI51（新增、修改、详情与连接测试的请求响应语义）、WI35（`project` 与 `scheduler` 解耦，计划仍为草稿）。

## Current Baseline

- 本节的行号以 `bd400de` 为准（仓库文件）或固定提交为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。每个数字都附了得出它的命令。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，勾选 18、未勾选 34。WI47 交付后，按路线图顺序排在 WI48 之前仍未勾的 9 项（`awk '/WI48/{exit} /^- \[ \] WI[0-9]+/{print NR": "$4}' docs/roadmaps/qdata-migration-roadmap.md`）是 WI4、WI5、WI9、WI38、WI45、WI35、WI13、WI14、WI15，受阻情形与 WI47 计划的基线相同（所有者决定、参考环境、DS 实例、待所有者裁定），本计划不重复。WI48 的依赖 WI18 已勾选；WI49 依赖 WI48。
- 仓库状态（2026-12-13 核对）：主检出 `main` 与 `origin/main` 同为 `bd400de`（WI47 交付），工作区干净；`node tools/plan-status.mjs --list` 在起草本计划后为 16 份计划，14 份 active 且 deliveryReady，draft 的 2 份是 M3-WI35 与本计划。上一轮闭环审计留下两项承接：压测脚本 `/scripts/verify-e2e-under-load.sh:26` 的 `expected_tests_datasource=13`（模拟套件现为 20 项），由本计划更正；台账里未被 WI47 触碰的 72 处代码行号锚点因 WI47 改动而漂移，归 WI52，不在本计划内。
- qData 1.6.11 资产入口（只读快照 `/private/tmp/wdata-qdata-v1611`，HEAD 为固定提交，工作区干净）：
  - 主表格 `qdata-ui/src/views/da/datasource/index.vue:113-318` 有 9 个生效列（`sed -n '113,318p' … | grep -cE '^\s*<el-table-column'` 为 9），依次为编号、数据连接名称、描述、数据连接类型、创建人、创建时间、状态、备注、操作（文案在 `qdata-ui/src/locales/zh-CN/da/index.js:618-625` 与 `qdata-ui/src/locales/zh-CN/common/index.js:139`）。另有两处列被注释：多选列（`:133`）与所属项目列（`:173-183`）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 列显隐：`columns`（`:970-980`，9 项、默认全部可见）与 `getColumnVisibility`（`:982-988`）；右工具栏 `qdata-ui/src/components/RightToolbar/index.vue:28-53` 有三个工具——隐藏搜索 / 显示搜索、刷新、显隐列（带复选框的下拉，每个可配置列一项）。显隐状态只在内存里，三个文件里没有任何 `localStorage`、`sessionStorage` 或 cookie 读写（`grep -cE "localStorage|sessionStorage|Cookies|cookie|cache"` 对工具栏组件为 0）。上游资产入口自身有缺陷：`columns` 第 2、4 项的文案键拼成大写 `S` 的 `dataSourceName` 与 `dataSourceType`（`:972`、`:974`），语言包里只有小写（`qdata-ui/src/locales/zh-CN/da/index.js:619`、`:621`），这两项标签求值为 `undefined`。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 排序：只有创建时间列可排序（`sortable="custom"` 与 `:sort-orders="['descending', 'ascending']"`，`:202-203`；`grep -n sortable` 只有这 1 处），默认降序（`:1000`）。`handleSortChange`（`:1302-1306`）把 `queryParams.orderByColumn` 与 `isAsc` 设为列名与方向后重新查询；筛选区的重置不清排序（`resetQuery`，`:1289-1292`）。服务端在 `qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/dal/mapper/datasource/DaDatasourceMapper.java:49` 用白名单 `id`、`create_time`、`update_time`，未知列名抛「非法的排序字段」，排序字段为空时不拼接 `ORDER BY`（服务端没有默认排序）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 批量选择：多选列在资产入口与研发入口都是注释（`qdata-ui/src/views/da/datasource/index.vue:133`、`qdata-ui/src/views/dpp/datasource/index.vue:143`），工具栏的批量修改与删除按钮也是注释（`:92-103`、`:102-113`）。`handleSelectionChange`（`:1295-1299`）只把勾选行的编号收进 `ids` 并维护 `single`、`multiple`，从渲染出来的模板走不到它。所有者 2026-12-13 决定 w-data 的数据源列表要实现行多选。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 项目选择：表单里的「所属项目」是一个只读输入框加「选择项目」按钮（`:549-567`），点开标题为「项目选择」的对话框（`:827-932`）。筛选区有项目名称输入（占位「请输入项目名称」，`:840-848`）、负责人下拉（选项来自 `deptUserTree()`，即 `GET /system/user/userDeptTree` 返回的全部启用用户，`:849-864`、`:1157-1161`）以及查询、重置按钮（`:869-880`）。表格 5 列（`:882-916`）：多选、编号、项目名称、负责人（显示昵称）、联系方式（负责人电话）；分页（`:917-923`）。`handleQueryProject` 回到第一页后查询，`resetQueryProject` 把页码、每页条数（10）、名称、负责人复位后查询（`:1213-1224`）。上游有三处缺陷：对话框请求的分页参数没有绑定到后端（后端固定取第 1 页 120 条）、取消后不回滚已改动的项目名称显示、切页后勾选被清空。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 研发入口（`qdata-ui/src/views/dpp/datasource/index.vue`）的列表列、排序、多选注释与项目对话框逻辑与资产入口相同；差别是它的列显隐用 `columnVisible` 加深度监听实现、没有上述标签缺陷，且项目对话框在默认菜单参数下走不到。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- w-data 现状：
  - 数据源列表 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx` 用的是手写表格：9 个表头（`:156-164`：编号、数据源名称、描述、类型、创建人、创建时间、状态、备注、操作），固定的上一页 / 下一页与「共 N 条」（`:251-262`），查询参数固定每页 10 条（`:68`）。文件里没有引用 `useListTable`、`DataTable` 或 `TableToolbar`（`grep -c -E 'useListTable|DataTable|TableToolbar'` 为 0）。`listDataSources`（`apps/web/src/lib/api/datasource.ts:48-50`）没有排序参数；服务端 `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java:34-41` 的列表只收名称、类型与分页，`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java:92` 的 `list` 固定按 `ORDER BY d.create_time DESC,d.id DESC`（`:108`）。
  - 工作台已有的标准列表设施：`apps/web/src/hooks/use-list-table.ts` 把分页与列显隐状态接进 TanStack Table（`:52`、`:77`、`:93`），不含排序与行选择状态；`apps/web/src/components/data-table.tsx` 是共享的表格渲染（不自带排序表头与选择列，只给选中行加底色 `:116`；empty态标题 `:45`；末尾接分页 `:140`）；`apps/web/src/components/table-toolbar.tsx` 是工具栏（操作区、刷新、标题为「显示的列」的列显隐下拉 `:62`、可隐藏列取 `getCanHide()` `:46`、重置 `:82-84`、全屏）；`apps/web/src/components/table-pagination.tsx` 提供每页条数（10、20、30、40、50，`:14`）、「共 N 条，第 x / y 页」（`:94`）与跳页，上一页 / 下一页带 `aria-label`，经 `apps/web/src/components/ui/pagination.tsx:32-44` 以 `nativeButton={false}` 的按钮渲染成 `<a>`，Base UI 给这类元素加 `role="button"`，可访问角色是按钮而不是链接（`apps/web/src/components/pagination-arrow.tsx:18-34`）。使用面：`grep -rl useListTable apps/web/src | wc -l` 为 16，`grep -rl TableToolbar apps/web/src | wc -l` 为 17。列显隐不持久化（`grep -rn -i -E 'column|table' apps/web/src/lib/preferences` 为 0）。
  - 排序与行选择的先例：全工作台没有任何页面做交互式排序（`grep -rn -E 'manualSorting|SortingState|onSortingChange|getToggleSortingHandler|getIsSorted' apps/web/src` 为 0）；13 个列表与选择器界面把固定的 `sort` 参数发给后端（`grep -rl 'sort: DEFAULT_SORT' apps/web/src | wc -l` 为 13），写法如 `apps/web/src/routes/(main)/(app)/tenant/management/-components/tenant-list.tsx:29` 的 `DEFAULT_SORT = 'createTime,desc'`（`:106`）。行选择的先例是 `apps/web/src/routes/(main)/(app)/user/message/-components/message-list.tsx`：在 `useListTable` 之上自持 `selected: ReadonlySet<string>`（`:168`）与当前页编号的 ref（`:249`），全选框带半选态（`:63-71`），选择列 `id: 'select'`（`:89-95`）。
  - 项目选择现状：`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx` 的「所属项目」是内嵌的复选框列表（`:361-420`）：只显示项目名称，没有筛选；勾选框在缺少平台分配权限、缺少项目级分配权限或已选满 100 个时禁用（`:83-85`、`:377-379`）；已分配但不在当前项目列表里的项目显示为「项目 {编号}（未显示在当前项目列表）」且可移除（`:396-409`）；列表经 `use-datasource-projects.ts` 无限加载。台账 `pages.csv:65` 把「项目选择对话框」整体记为有意不同。
  - 项目与人员接口：`currentProjects(page)`（`apps/web/src/lib/api/project.ts:90-92`）只带分页访问 `GET /wdata/projects/current`，控制器只收分页参数并调用 `projects.list(principal, null, null, page, size, true)`（`services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java:51-56`）。服务方法 `ProjectService.list`（`services/wdata-server/src/main/java/tech/wdata/project/ProjectService.java:36-78`）其实已支持按名称模糊匹配（`:66-69`）与按负责人筛选（`:70-73`）；`currentOnly` 为真时只列启用的项目且不要求 `att:project:list`（`:38-40`、`:48-50`）。项目记录只有 `managerId`（`apps/web/src/lib/api/project.ts:25-41`）；负责人姓名与电话经 `lookupPeople`（`:156-165`）取自 `GET /wdata-identity/users/lookup`（`integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java:117-127`，一次最多 100 个编号，电话脱敏）。该目录接口要求具备项目类权限之一（`:143-153`），白名单里没有任何 `da:dataSource:*`。项目列表页用 `lookupPeople` 显示负责人姓名与电话、用 `PersonPicker` 做负责人筛选（`apps/web/src/routes/(main)/(app)/basic/project/-components/project-list.tsx:57-62`、`:166-175`；`apps/web/src/routes/(main)/(app)/basic/project/-components/person-picker.tsx:8-62`）。
  - 约束：`docs/architecture/module-boundaries.md:38` 写明在 M3-WI35 完成之前，涉及 `project` 与 `scheduler` 两个包的改动按 `docs/context/ai-autonomy-policy.md` 的受保护区域处理。本计划在 `project` 包里只改控制器的参数透传，不改 `ProjectService`、`ProjectAccess`、`ProjectRoleService`。
  - 会受影响的测试（命令与结果）：
    - `grep -n "getByRole('cell').first()" apps/web/e2e/*.ts`：2 处，`apps/web/e2e/datasource-doris.spec.ts:284`、`:295`，靠第一列单元格取数据源编号。
    - `grep -n -E "下一页|上一页|共 30 条|name: '重置'" apps/web/e2e/datasource.spec.ts`：命中 `:212-225` 一组，按按钮定位翻页并断言查询参数等于 `{ page, size, name, datasourceType }`。
    - `grep -n "getByRole('checkbox'" apps/web/e2e/datasource*.ts`：11 处——`apps/web/e2e/datasource.spec.ts:12`、`:13`、`:71`、`:96`，`apps/web/e2e/datasource-permissions.spec.ts:531`、`:533`、`:534`、`:544`、`:554`、`:577`，`apps/web/e2e/datasource-doris.spec.ts:215`，都依赖表单里的项目复选框。
    - 夹具 `apps/web/e2e/datasource-fixture.ts:118-121` 对 `/api/wdata/projects/current` 只返回一个项目、不处理查询参数；没有 `/api/wdata-identity/users/lookup` 与 `/api/wdata-identity/users` 的替身，这类请求会被兜底规则中止。
    - `grep -rl -i datasource apps/web/tests | wc -l` 为 0：没有单元测试渲染数据源列表或表单。
  - 验证基线（WI47 交付时，`docs/testing/2026/12-13.md:22-25`）：后端 `mvn verify` 74 项（跳过 2 项）加 Doris 真实 7 项；模拟套件 20 项；权限套件 15 项；Doris 套件 1 项。
- 台账现状（`docs/references/qdata-1.6.11/ledgers/datasource/`）：WI48 承接 21 行页面条目，状态均为 `未实现`（`列表列：创建时间（可排序）` 一行为 `部分实现`）——资产入口 `pages.csv:46`（项目弹窗：项目名称搜索输入）、`:47`（项目弹窗：负责人下拉筛选）、`:48`（项目弹窗：查询/重置按钮）、`:54`（列表列：创建时间（可排序））、`:59`（项目弹窗列：编号）、`:61`（项目弹窗列：负责人）、`:62`（项目弹窗列：负责人电话）、`:88`（getColumnVisibility）、`:90`（getProjectOptions）、`:95`（handleQueryProject）、`:96`（resetQueryProject）、`:102`（handleSelectionChange）、`:103`（handleSortChange），以及研发入口的同名条目 `:165`、`:166`、`:167`、`:178`、`:180`、`:181`、`:194`、`:206`（备注写「由 WI48 承接」）。`pages.csv:173`、`:199`、`:200`、`:207`、`:220` 五行是研发入口里状态为 `待核对`、承接 WI40 的条目，不属于本计划。`apis.csv:2`（`GET /da/dataSource/list`）为 `部分实现`，备注写「接口差异由 WI50 承接，交互排序由 WI48 承接」。`已实现并验证` 的判定在 `/scripts/qdata-reference/ledger.mjs:457-471`（证据行须含台账项目名、`1.6.11` 或固定提交与通过字样，且不含「失败」「未通过」「不通过」「未能通过」「未验证」或任何带 fail 的英文），`:601-611` 要求页面里每个具名处理函数至少被一条 behavior 或 action 行的证据或备注引用。

## Goals

- 数据源列表接入工作台标准的列表设施，并具备：列显隐（含重置）、创建时间的升序 / 降序排序、行多选（所有者 2026-12-13 决定）。
- 服务端为上述交互补两个小契约：数据源列表的排序参数；当前项目列表的可选名称与负责人筛选。
- 数据源表单的项目选择具备：项目名称搜索、负责人筛选、查询 / 重置，以及编号、负责人、联系方式的资料展示；分配权限门控、100 个上限与「未显示在当前项目列表」项目的移除保持不变。
- 以隔离实例上的后端测试、模拟接口浏览器用例和真实后端浏览器用例证明上述行为，并据此更新 21 行台账、owner doc 与验证基线，更正压测脚本的预期条数。

## Non-Goals

- 不做任何批量操作：批量删除与批量修改归 WI49，且数据删除路径须先取得所有者批准。本计划的多选只产出选中状态。
- 不补列表接口的其余过滤条件与其余排序列（上游配置、IP、端口、计数、大小、描述、创建时间及 ID 集合过滤，`id` 与 `update_time` 排序）——归 WI50。
- 不改新增、修改、详情与连接测试的请求响应语义——归 WI51。
- 不把项目选择从表单内嵌区块改成对话框：`pages.csv:65` 把对话框形态记为有意不同，路线图条目只点名筛选、查询重置与资料展示。
- 不做右工具栏的搜索栏显隐切换，不改操作列的布局（`pages.csv:5`、`:6`、`:57` 为已实现待验证，不属于本计划的行）。
- 不扩大人员目录接口的权限白名单，不改 Admin 覆盖层；不改 `project` 包的服务与权限代码。
- 不新增权限码、菜单或数据库迁移；不运行 qData 原应用，不据此声称上游运行等价。

## Task Route

- Type: `app-layer design change`（两个列表接口的小幅契约扩展与权限判定不变）加实现。
- Owner Docs: `docs/design/datasource-management.md`（列表与项目选择的行为基线）、`docs/design/project-management.md`（当前项目列表的筛选）、`docs/requirements/qdata-capability-preservation.md`、`docs/design/app-overview.md`；先核对 `docs/context/codebase-map.md`、`apps/web/AGENTS.md`、`docs/guides/runtime-environment.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，执行阶段记 `Skill: none`，方法以仓库内先例为准（`tenant-list.tsx` 的列表结构、`message-list.tsx` 的行选择、`project-list.tsx` 的负责人显示与筛选）；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：切片处于 partially stale 与 plan-first，本计划的基线已按实时仓库核对需求、owner doc、代码地图路由与涉及代码。受保护区域只做必要且最小的事：`project` 包里只在控制器透传两个筛选参数，权限判定与查询条件复用现有服务方法；真实 Admin 会话下的验证由两条真实后端套件承担。若执行中发现必须修改 `ProjectService`、`ProjectAccess`、`ProjectRoleService`、`IdentityClient`、Admin 覆盖层或连接器，停止该项并按 `docs/context/ai-autonomy-policy.md` 取得人工确认。

## Infrastructure And Config Prereqs

- 一次性隔离资源与前置同 WI47：`backend` 键与 `browser` 键的两条真实栈命令都经 `/scripts/isolated-doris-stack.sh`，运行器新建唯一标识的 PostgreSQL、Redis、Doris 容器与合成账号，只绑定回环地址，结束时清理；不启动、停止或清理任何预存容器。凭据由运行器在运行时生成并经环境注入，不写入仓库、计划、日志或测试产物。
- 前置：Docker 在运行且本地已有 `postgres:16-alpine`、`redis:7.2.17`、`apache/doris:all-in-one-4.1.5` 三个镜像；JDK 17 与 JDK 21；仓库根的 Node 用 `fnm exec --using=22`；`apps/web` 内 `pnpm --version` 输出 `12.9.1`；`WDATA_E2E_BROWSER` 指向系统 Chrome；Admin 可运行包在默认路径；5173 空闲。各 Playwright 套件串行运行，不与 `pnpm check` 并发。
- 顺序：先跑 `backend`（其 `mvn verify` 重新生成业务服务可运行包），再跑 `browser` 的两条真实栈命令。
- 索引纪律：全程保持真实 Git 索引为空（不 `git add`、不暂存）。`/tools/commit-plan.mjs:106-108` 会拒绝清单外的暂存路径，以及工作区与索引不一致的清单内路径。
- 执行者可以分两段：第一位执行 Phase 1 与 Phase 2，第二位执行 Phase 3 与 Phase 4；协调者派发时在 `## Execution` 记录实际句柄，换人时把前一行改写为 `Previous executor`。
- 验证键绑定（仓库根执行；凡用 Node 的命令以 `fnm exec --using=22` 前缀运行）：
  - `backend`: `bash scripts/isolated-doris-stack.sh --backend`
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`
  - `browser`: 依次执行，全部 exit=0 才记 pass：`cd apps/web && pnpm e2e:typecheck`；`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`cd apps/web && pnpm e2e:diagnostics`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`
  - `ledger`: `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource`；先核对 `git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD` 为固定提交且 `status --porcelain` 为空。快照缺失或不符时停止并报告，不回退到 1.6.9 快照；不在快照内运行脚本或写入文件。
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；乱码检查按 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 用临时索引，不碰真实索引：先删除旧的 `_tmp/age-docs.index`，再执行 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs` 与 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`；随后以 `git diff --cached --name-only` 确认真实索引仍为空，并在输出里核对 `Scanned N docs files` 覆盖本次新增的文档（`bd400de` 上为 136，加上本计划与本次新增的文档）。`docs` 键的各条命令分别执行并各自记录退出码；乱码检查没有打印扫描行就不算执行过，查明原因后重跑。

## Phase 1 — 服务端：列表排序参数与当前项目筛选

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java`、`services/wdata-server/src/test/java/tech/wdata/project/ProjectPostgresTest.java`（或同目录新增的测试类）、`docs/design/datasource-management.md`、`docs/design/project-management.md`
Skill: none

- [x] Add: `GET /wdata/datasources` 增加可选参数 `sort`。缺省或空白时按 `createTime,desc`；只接受 `createTime,asc` 与 `createTime,desc` 两个取值；其余取值返回 400「分页或筛选条件无效」。排序语句随方向变为 `ORDER BY d.create_time <方向>, d.id <方向>`，与租户、删除标记、名称和类型筛选及分页共同计算。服务方法保留现有的四参数重载并委托给带排序参数的实现。
- [x] Decision: 排序参数取 `sort=createTime,<asc|desc>`，沿用工作台 13 个列表与选择器界面已有的写法（如 `tenant-list.tsx:29` 的 `createTime,desc`），不复制 qData 的 `orderByColumn` 与 `isAsc`；白名单只放 `createTime`，因为界面上只有这一列可排序（qData 的白名单另有 `id` 与 `update_time`，留给 WI50 随其余排序列一起对照）；服务端保留明确的默认排序（qData 服务端没有默认排序，全靠前端传参）。剩余风险：台账的接口行仍是语义对应、形状不同，在其 note 写明。
- [x] Add: `GET /wdata/projects/current` 增加可选参数 `name`（长度超过 128 返回 400，按名称模糊匹配）与 `managerId`，控制器把它们传给现有的 `projects.list(principal, name, managerId, page, size, true)`。两个参数缺省时行为与现在逐字相同：仍只列启用的项目、不要求 `att:project:list`、只列调用者有项目查询权限的项目。
- [x] Proof: 在 `DatasourceServicePostgresTest` 增加用例（直接改写 `create_time` 造出不同的创建时间）：缺省顺序为创建时间降序、同时间按编号降序；`createTime,asc` 为升序且同时间按编号升序；`createTime,desc` 与缺省相同；非法取值（未知列、未知方向、多列、带空格的大小写变体）返回 400；排序与名称、类型筛选及分页组合后顺序与计数正确。
- [x] Proof: 为当前项目列表增加用例（放进 `ProjectPostgresTest` 或同目录新增测试类）：按名称筛选只返回匹配的项目；按负责人筛选只返回该负责人的项目；两者组合；名称命中但已停用的项目不出现；名称命中但调用者不是成员的项目不出现；不具 `att:project:list` 的成员仍能调用；名称超过 128 字符返回 400；不带筛选参数时结果与改动前相同。
- [x] Proof: `backend` 键通过，`mvn verify` 的总数与跳过数如实记录（跳过的只能是需要 DolphinScheduler 实例的 2 项）。

Exit Criteria:

- [x] 两个接口的契约写进 owner doc（现在时）：`docs/design/datasource-management.md` 写排序参数的取值、默认与非法取值；`docs/design/project-management.md` 写当前项目列表的两个筛选参数。
- [x] `docs/logs/`：本阶段的决定随 Phase 4 的日志条目一并记录，不单独写入。

## Phase 2 — 数据源列表：标准列表设施、列显隐、排序与行多选

Targets: `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx`、新增的 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx`、`apps/web/src/lib/api/datasource.ts`、`apps/web/e2e/datasource-fixture.ts`、`apps/web/e2e/datasource.spec.ts`、`apps/web/e2e/datasource-null-compat.probe.ts`
Skill: none

- [x] Fix: 列表改用 `useListTable`、`DataTable`、`TableToolbar` 与 `TablePagination`（做法参照 `tenant-list.tsx`），替换手写表格与分页。筛选区保持现状：名称、类型、查询、重置，切换类型或重置回到第一页；查询请求带 `page`、`size`、`name`、`datasourceType` 与 `sort`。
- [x] Add: 列定义依次为选择列、编号、数据源名称、描述、类型、创建人、创建时间、状态、备注、操作。状态列继续渲染 WI47 的 `DataSourceStatus`；操作列的按钮与权限条件、请求期间禁用该行写操作按钮的规则都不变，按钮仍直接放在单元格里（不收进下拉菜单）。
- [x] Add: 列显隐经 `TableToolbar` 的「显示的列」下拉控制，默认全部可见，可用「重置」恢复默认；不持久化（与 qData 及工作台其他列表一致）。选择列与操作列不可隐藏。使用自定义表头的列（创建时间）要把列名经 `columnLabels` 传给 `TableToolbar`（`apps/web/src/components/table-toolbar.tsx:65-68` 对非字符串表头取 `columnLabels[column.id]`，不传就在下拉里显示列的内部标识）。
- [x] Decision: 选择列与操作列不可隐藏，与 qData 不同（qData 的显隐下拉里也有操作列）。理由：隐藏操作列会让行内操作无处可去，工作台其他列表的惯例也是操作列不参与显隐。上游资产入口里名称列与类型列的标签缺陷不照搬。
- [x] Add: 创建时间表头可点击，在降序与升序之间切换（默认降序，两态，同 qData 的 `sort-orders`），并显示当前方向；排序在服务端完成；切换排序回到第一页；筛选区的重置不改排序（同 qData 的 `resetQuery`）。
- [x] Decision: 排序表头做成列表自己的表头控件，自持排序状态，不启用 TanStack Table 的排序特性。理由：`useListTable` 被 16 个文件使用，为一张表改共享钩子会波及全部列表；全工作台目前没有交互式排序的先例，等第二个需要排序的列表出现再提炼共享组件。
- [x] Add: 行多选（所有者 2026-12-13 决定）：每行一个复选框，表头的全选框带半选态，作用于当前页；选中的编号保存在列表状态里；工具栏区域显示「已选 N 项」。翻页、改筛选或改排序时清空选中；列表刷新后，已不在当前页的编号从选中集合里去掉。本计划不提供任何批量操作（归 WI49）。
- [x] Decision: 选中状态只在当前页内有效，查询条件变化即清空。理由：qData 的表格没有跨页保留勾选的配置，翻页后勾选同样丢失；跨页累积会让之后的批量操作作用在用户看不见的行上。
- [x] Decision: 行多选是有意增强。qData 1.6.11 的多选列是注释掉的，按需求「保留可达的能力」本不必实现；所有者明确要求 w-data 的列表带多选，为 WI49 的批量删除铺路。台账 `pages.csv:102` 与 `:206` 记为已实现并验证，并在 note 写明上游未渲染多选列与所有者决定。
- [x] Add: 模拟夹具 `installFixture` 的列表替身按 `sort` 返回不同顺序的数据，并支持多页数据，供排序、分页与多选用例使用；现有选项与记录的请求保持可用。
- [x] Fix: 受影响的既有模拟用例按新结构改写而不放宽断言：翻页改按带 `aria-label` 的分页控件定位（可访问角色是按钮）并断言 `aria-disabled`；查询参数的断言加入 `sort`；条数文案按「共 N 条，第 x / y 页」断言；加载与错误状态按 `DataTable` 的呈现断言。用例名与所验证的行为保持不变。
- [x] Proof: 在 `datasource.spec.ts` 增加用例，每条断言请求参数与界面状态：
  - 列显隐：隐藏一列后该列表头与单元格消失，其余列仍在；重新显示后恢复；重置回到默认。
  - 选择列与操作列不在「显示的列」下拉里。
  - 排序：初始请求带 `sort=createTime,desc`；点击创建时间表头后请求变为 `createTime,asc` 且回到第一页，行顺序随之变化；再点回到降序；在第二页切换排序后回到第一页；筛选区重置后排序保持不变。
  - 多选：勾选一行后「已选 1 项」；全选后「已选 N 项」且全选框为选中；部分勾选时全选框为半选；翻页后选中清空；筛选或排序变化后选中清空。
  - 分页：切换每页条数后请求的 `size` 随之变化；上一页、下一页可用与禁用状态正确。
  - WI47 的 7 条行内启停用例与 3 条主键探针在新结构下保持通过。
- [x] Proof: `pnpm e2e:typecheck` 通过；`frontend` 键通过；模拟套件以 `--list` 与实际运行核对条数并记录。

Exit Criteria:

- [x] 列表的九个数据列、筛选、行内操作、行内启停与分页在新结构下行为不变；列显隐、排序、多选三种新交互都有断言。
- [x] `apps/web/AGENTS.md` 无需更新时写明 `No owner-doc update required`。
- [x] `docs/logs/`：本阶段的决定随 Phase 4 的日志条目一并记录，不单独写入。

## Phase 3 — 表单里的项目选择：筛选、查询重置与资料展示

Targets: `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx`、新增的 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx`、`apps/web/src/lib/api/project.ts`、`apps/web/e2e/datasource-fixture.ts`、`apps/web/e2e/datasource.spec.ts`
Skill: none

- [x] Add: 新增接口函数按条件查询当前项目：带 `page`、`size`、`name` 与 `managerId` 访问 `GET /wdata/projects/current`。现有的 `currentProjects(page)` 与页头的项目切换不动。
- [x] Add: 把表单里「所属项目」的复选框列表抽成内嵌的选择组件（仍是表单里的区块，不是对话框），分三部分：
  - 已选项目：逐项显示项目名称并可移除；已分配但不在当前项目列表里的项目仍显示为「项目 {编号}（未显示在当前项目列表）」且可移除（规则同 `datasource-form.tsx:396-409`）。组件记住已加载过的项目名称（编号到名称的映射）：已选项目被筛掉或在别的页上时仍按名称显示，只有从未取得名称的编号才用后面这种写法。
  - 筛选区：项目名称输入、负责人（沿用项目列表页的人员搜索选择器 `PersonPicker`）、查询与重置。查询把筛选条件交给服务端并回到第一页；重置清空名称与负责人并回到第一页、每页 10 条（同 qData 的 `resetQueryProject`）。
  - 候选表格：选择框、编号、项目名称、负责人、联系方式五列，服务端分页（默认每页 10 条）；负责人姓名与电话经 `lookupPeople` 取得，电话按 Admin 的脱敏结果显示。
- [x] Add: 选择规则与现在的复选框列表相同：缺少平台分配权限时整个区块不可操作并保留现有提示；项目缺少项目级 `da:dataSource:assign` 时该行的选择框禁用；已选满 100 个时其余行的选择框禁用。打开或翻页时，已选的项目在候选表格里呈选中态。选中状态在翻页与筛选之间保留，直到表单保存或关闭。
- [x] Add: 人员目录不可用时降级：负责人与联系方式两列显示「—」，负责人筛选不可用并给出提示；项目名称搜索仍可用。
- [x] Decision: 保持表单内嵌区块，不改成 qData 的对话框。理由：`pages.csv:65` 把对话框形态记为有意不同，路线图条目只点名筛选、查询重置与资料展示；改形态是另一项范围决定。备选「改成对话框」留待所有者提出时另立。
- [x] Decision: 负责人筛选用人员搜索选择器，不用 qData 那种列出全部启用用户的下拉。理由：工作台没有「全部用户」的接口，项目列表页的负责人筛选就是这个控件（`project-list.tsx:82-118`）；控件样式按需求采用 ContiNew 体系。
- [x] Decision: 选中状态跨页、跨筛选保留，已选项目单独列出并可移除。理由：qData 切页后勾选被清空、取消后不回滚显示，都是上游缺陷；内嵌区块是表单的一部分，勾选必须留到保存为止。先例是 `apps/web/src/routes/(main)/(app)/system/role/-components/role-user-add-drawer.tsx` 的跨页保留。
- [x] Decision: 人员目录接口的权限白名单不扩大。只有数据源权限、没有任何项目类权限的操作者看不到负责人资料、也不能按负责人筛选（`WdataIdentityController.java:143-153` 的白名单）；这类操作者本来也不是任何项目的管理员，无法分配项目。扩大白名单会改变谁能读到用户目录，需要所有者决定，记入 `## Deferred But Adjudicated`。
- [x] Add: 模拟夹具增加 `/api/wdata/projects/current` 的筛选与分页替身（记录查询参数，按名称与负责人过滤，返回带 `managerId` 的完整项目字段），以及 `/api/wdata-identity/users/lookup` 与 `/api/wdata-identity/users` 的替身。
- [x] Fix: 受影响的既有模拟用例按新结构改写而不放宽断言：原先按复选框名称勾选项目的步骤改为在候选表格里按行勾选，解除分配改为移除已选项目；用例名与所验证的行为保持不变。
- [x] Proof: 在 `datasource.spec.ts` 增加用例，每条断言请求参数与界面状态：
  - 筛选与查询重置：输入名称后查询，请求带 `name` 并回到第一页；选择负责人后查询，请求带 `managerId`；重置后请求不带 `name` 与 `managerId`、`page` 为 1、`size` 为 10。
  - 资料列：候选表格显示编号、项目名称、负责人与联系方式；人员查询失败时两列显示「—」且负责人筛选不可用。
  - 选择：勾选后出现在已选项目里并从那里移除；翻页后已选仍在且呈选中态；无项目级分配权限的行选择框禁用；已选满 100 个时其余行禁用；缺少平台分配权限时区块不可操作。
  - 已选项目的名称保持：在第二页选中一个项目后翻回第一页，或用筛选把它筛掉，已选项目里仍显示它的名称而不是「未显示在当前项目列表」。
  - 「未显示在当前项目列表」的项目出现在已选项目里且可移除。
  - 保存请求的 `projectIds` 等于已选项目的编号集合。
- [x] Proof: `frontend` 键通过；模拟套件以 `--list` 与实际运行核对条数并记录。

Exit Criteria:

- [x] 项目选择的筛选、查询重置、资料列与选择规则都有断言；表单其余字段的用例保持通过。
- [x] `apps/web/AGENTS.md` 无需更新时写明 `No owner-doc update required`。
- [x] `docs/logs/`：本阶段的决定随 Phase 4 的日志条目一并记录，不单独写入。

## Phase 4 — 真实后端回归适配、台账与文档

Targets: `apps/web/e2e/datasource-permissions.spec.ts`、`apps/web/e2e/datasource-doris.spec.ts`、`/scripts/verify-e2e-under-load.sh`、执行当日的测试记录与日志文件（见下方两项 Add 的说明）、`docs/logs/index.md`、`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、`docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`、`docs/roadmaps/qdata-migration-roadmap.md`
Skill: none

- [x] Fix: 更正压测脚本 `/scripts/verify-e2e-under-load.sh:26` 的 `expected_tests_datasource` 为模拟套件的最终条数，并同步第 6 行的注释。
- [x] Fix: 权限套件保持串行、状态前后衔接，仍沿用 `member-api.ts` 的接口辅助、`afterEach` 的失败处理与 WI47 定下的断言约定（提示只用 `getByText` 定位并断言可见，不对含服务端提示的元素用 `toContainText`，直接调用接口只断言状态码，真实口令经 `fillPasswordSafely` 填写）。按新结构改写受影响的步骤而不放宽断言：
  - 用例 2（列表与按钮）与用例 15（权限收回）按新表格结构断言行内按钮与开关。
  - 用例 4（项目复选框）改为在候选表格里断言：P2 可选、P1 的选择框禁用、P3 不出现（按名称搜索也不出现）。
  - 用例 5（分配与解除）改为经候选表格分配 P2、经已选项目移除来解除。
  - 用例 6（越权分配）保留「界面上 P1 不可选、直接调用返回 403」的断言。
- [x] Fix: Doris 套件按新结构改写受影响的步骤而不放宽断言：新增表单里经候选表格选中项目；取数据源编号的步骤不再依赖第一列单元格（`datasource-doris.spec.ts:284`、`:295`），改为明确定位编号列；其余断言不变。
- [x] Add: 真实后端证据（经浏览器或接口，按实际写明）：
  - 排序：经接口以 `sort=createTime,asc` 与 `createTime,desc` 查询，顺序相反；非法取值返回 400；界面上点击创建时间表头后列表顺序随之变化。
  - 当前项目筛选：成员按名称搜索只返回匹配的项目；按负责人筛选只返回该负责人的项目；P3 始终不出现；界面上成员在候选表格里看到 P1 与 P2，搜索 P3 无结果。
  - 行多选：界面上勾选两行后显示「已选 2 项」，翻页后清空。
  - 列显隐：界面上隐藏与恢复一列。
- [x] Add: 测试记录追加到执行当日的 docs/testing/YYYY/MM-DD.md 末尾（不改既有行——已有台账行引用了 WI47 记录的行号），写明日期、环境、场景、观察与预期、是否需要跟进，以及各套件的实际条数与退出码。供台账引用的证据行须满足 `/scripts/qdata-reference/ledger.mjs:457-471`：含台账项目名、`1.6.11` 或固定提交与通过字样，并且该行不含「失败」「未通过」「不通过」「未能通过」「未验证」或任何带 fail 的英文。证据须与该行声明的行为相称：区分浏览器证据与接口证据。本项目名很多，资产入口 13 行与研发入口 8 行各写一条证据行即可，但每条都要包含对应行的完整项目名。
- [x] Add: 更新 WI48 承接的 21 行台账：状态改为 `已实现并验证`，写目标落点、目标证据（代码位置与测试记录的最终行号，写法参照 `types.csv` 第 6、16 行）与说明。`handleSelectionChange` 两行注明上游未渲染多选列、按所有者 2026-12-13 的决定实现、批量操作归 WI49；`handleSortChange`（`pages.csv:103`）注明参数形状有意不同，研发入口的同名行 `:207` 归 WI40、不动；`getProjectOptions` 两行注明负责人筛选改用人员搜索选择器；`项目弹窗…` 各行的 note 注明 w-data 是表单内嵌区块而不是对话框（`pages.csv:65`）；研发入口 8 行另注明研发入口不另建、交互由资产入口承担、不声称研发入口独立可达或上游运行等价。改写 behavior 行的 note 时保留 `getColumnVisibility`、`getProjectOptions`、`handleQueryProject`、`resetQueryProject`、`handleSelectionChange`、`handleSortChange` 这些词。`apis.csv:2` 保持 `部分实现`（其余过滤条件归 WI50），note 注明排序参数与交互排序已由 WI48 交付。运行 `--write` 重新生成总览统计块，再运行 `ledger` 键。台账行写完后若测试记录再有改动，复核行号。
- [x] Add: owner doc 与基线同步（现在时）：`docs/design/datasource-management.md` 写列表的列显隐、排序、多选与项目选择的筛选和选择规则；`docs/design/project-management.md` 的当前项目列表一节带上筛选参数；`docs/design/app-overview.md` 的数据连接页面说明补列显隐、排序与多选；`docs/design/feature-inventory.md` 的数据源一行按现状更新；`docs/context/project-context.md` 验证命令表里三条套件的条数与说明；`docs/context/codebase-map.md` 的 Tests 行、涉及文件的核实日期，以及数据源列表改用共享列表设施的说明；`docs/guides/runtime-environment.md` 仅在命令或前置变化时更新，否则写明无需更新。
- [x] Add: 日志写入执行当日的带路线图后缀的文件 docs/logs/YYYY/MM-DD-qdata-migration.md（依据 `docs/guides/application-development-workflow.md` 的 Project Bindings；同日已有则追加），并在 `docs/logs/index.md` 加索引行。内容为所有者决定（数据源列表实现行多选）、本计划的 AI 决定（排序参数形状与服务端默认排序、列显隐的范围、排序表头不提炼共享组件、选中状态只在当前页有效、项目选择保持内嵌区块、负责人筛选的控件、选中状态跨页保留、目录权限白名单不扩大）、重复或返工、记录评估（是否需要 bug note 与 durable lesson，否定结论也要写）与验证状态一行；计划进度与验证细节不重复写入。
- [x] Fix（协调者在载荷快照前完成；执行者不改路线图文件、不勾这一项）: `docs/roadmaps/qdata-migration-roadmap.md` 的 `## Current Baseline`——「已实现」与「注」里的清单补上本项，「未接入」一句按现状核对。协调者完成更正后勾选本项，并在 `--snapshot` 之前重跑 `docs` 键。
- [x] Proof: 依次运行 `backend`、`frontend`、`browser`、`ledger`、`docs` 五个键并记录退出码、各套件实际条数、后端总数与跳过数；运行 `node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md`，要求 `receipt integrity: PASS`（此时尚无验证回执与闭环回执，“not delivery-ready”的各行属预期）。`pnpm e2e:diagnostics` 属于 `browser` 键，它守住的是共用辅助与探针；两条真实后端套件自身的失败路径靠断言约定、`afterEach` 与只断言状态码来守，测试记录如实写明这一范围。

Exit Criteria:

- [x] 列表的列显隐、排序、行多选与项目选择的筛选、查询重置、资料列、选择规则，在模拟套件与真实后端上都有证据；服务端的排序参数与当前项目筛选有后端测试与真实后端证据；没有用跳过或模拟结果代替真实链路。
- [x] 21 行台账、`apis.csv:2` 的 note、owner doc、验证基线与测试记录相互一致；`ledger` 键通过。
- [x] `docs/logs/` 已按决定条目更新，记录评估已写。
- [x] 压测脚本的预期条数与模拟套件的实际条数一致。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验：审计者须不同于执行者与草案评审者，由协调者派发，配对回执写入 `## Closure`。它不设复选框——计划正文的复选框计入载荷摘要，而审计只能在快照与验证之后进行。

## Execution

- Previous executor: s-wi48-exec-01（Phase 1 与 Phase 2）
- Executor: s-wi48-exec-02
- 协调者更正（2026-12-13，载荷快照之前，Phase 1 与 Phase 2 勾选之后）：第一位执行者在 Phase 2 发现分页的上一页 / 下一页经 Base UI 的按钮渲染，可访问角色是按钮而不是链接，基线与 Phase 2 对应条目的措辞已按此更正；同一条执行备注里的三个相对路径改为仓库根路径。两处都只改事实表述，不改范围与验收标准。
- 协调者补充（2026-12-13，载荷快照之前，Phase 4 勾选之后）：（1）台账 `pages.csv:65`（项目选择对话框，有意不同）的目标描述仍写「复选框区块（无限加载）」，已因本次交互过时；协调者只把它的目标描述、证据与说明改为现状（表单内嵌的选择区块，筛选、分页表格多选与已选项目；不另建对话框），状态保持有意不同。该行不在本计划点名的 21 行之内，这是协调者认定的同一交付内的描述更正，交闭环审计判断。（2）台账条目里「`handleSortChange` 两行」的说法与归属不符——研发入口的那一行归 WI40，已改为只指资产入口的第 103 行；执行者原本就只改了第 103 行，实际改动不受影响。（3）执行者为让台账校验通过，把第 27、146 行越界的代码锚点 `:425` 改为 `:362`（只改行号，其中第 146 行归 WI40），已在 Phase 4 的备注里说明。本次改动同样会让台账里未被触碰的其余代码行号锚点继续漂移，与 WI47 闭环审计的发现同类，仍由 WI52 承接。
- Phase 1（2026-12-13，s-wi48-exec-01）：完成 `GET /wdata/datasources` 的 `sort` 参数与 `GET /wdata/projects/current` 的 `name`/`managerId` 透传，新增 `DatasourceServicePostgresTest` 2 项排序用例与 `ProjectCurrentFilterPostgresTest` 1 项当前项目筛选用例，两份 owner doc 契约已更新；`bash scripts/isolated-doris-stack.sh --backend` 退出码 0（`mvn verify`：`Tests run: 77, Failures: 0, Errors: 0, Skipped: 2`，仅 `SchedulerProjectDolphinTest` 2 项跳过；`DorisDatasourceConnectorLiveTest`：`Tests run: 7, Failures: 0, Errors: 0, Skipped: 0`）。
- Phase 2（2026-12-13，s-wi48-exec-01）：`datasource-list.tsx` 迁移至共享列表设施（`useListTable`、`DataTable`、`TableToolbar`、`TablePagination`），新增模块级静态列定义与上下文 `datasource-columns.tsx`（避免 TanStack Table v9 `flexRender` 因列定义重建而卸载 `DataSourceStatus`），更新 `apps/web/src/lib/api/datasource.ts`、`apps/web/e2e/datasource-fixture.ts` 与 `apps/web/e2e/datasource.spec.ts`；未修改任何共享表格组件或钩子。`apps/web/AGENTS.md`：No owner-doc update required。验证：`pnpm --version` 为 `12.9.1`，`pnpm check` 退出码 0（21 文件、196 项通过），`pnpm e2e:typecheck` 退出码 0，`playwright.datasource.config.ts` `--list` 为 26 项（2 文件）、实际运行 26/26 通过（退出码 0）。注：`PaginationLink` 经 `Button(nativeButton={false})` 在 `<a>` 上附加 `role="button"` 与 `aria-disabled`，定位器使用 `a[data-slot="pagination-link"][aria-label="上一页|下一页"]`。
- Phase 3（2026-12-13，s-wi48-exec-02）：在 `apps/web/src/lib/api/project.ts` 新增 `listCurrentProjects`（原 `currentProjects` 与页头项目切换未改动）并为 `searchPeople`/`lookupPeople` 增加向后兼容的可选请求参数（支持 `handleForbiddenLocally` 与 `silent`）；新增内嵌组件 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx` 并接入 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx`（三部分：已选项目与名称保持、名称/负责人筛选与查询重置、五列服务端分页候选表格与人员目录降级；查询配置 `staleTime: DETAIL_STALE_TIME_MS` 与 `refetchOnMount: 'always'` 以避免重新打开抽屉读取陈旧缓存）；更新 `apps/web/e2e/datasource-fixture.ts` 与 `apps/web/e2e/datasource.spec.ts`（适配 3 处既有项目勾选/移除并新增 6 项用例）。`apps/web/AGENTS.md`：No owner-doc update required。验证：`pnpm --version` 为 `12.9.1`，`pnpm check` 退出码 0（21 文件、196 项通过），`pnpm e2e:typecheck` 退出码 0，`playwright.datasource.config.ts` `--list` 为 32 项（2 文件）、实际运行 32/32 通过（退出码 0）。
- Phase 4（2026-12-13，s-wi48-exec-02）：更新 `/scripts/verify-e2e-under-load.sh` 预期条数与注释为 32；适配 `apps/web/e2e/datasource-permissions.spec.ts`（16 项，P2 以普通成员为负责人创建，新增排序、当前项目按名称/负责人筛选、列显隐与 12 条跨两页行多选清空证据）与 `apps/web/e2e/datasource-doris.spec.ts`（候选表格选项目与 `[data-field="id"]` 编号定位）；在 `docs/testing/2026/12-13.md` 末尾追加第 33–42 行（既有 1–32 行未动；资产入口 13 行引用第 41 行，研发入口 8 行引用第 42 行）；更新 `docs/references/qdata-1.6.11/ledgers/datasource/pages.csv` 中 WI48 承接的 21 行（WI40 承接的 173、199、200、207、220 五行保持未动；另因 Phase 3 抽取项目选择器使 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx` 缩至 420 行，仅把第 27、146 行的越界代码锚点 `:425` 改为 `:362`，不改其状态与归属；研发入口 `handleSortChange` 第 207 行属 WI40 故仅资产入口第 103 行与第 54 行注明排序参数形状差异）、`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv` 第 2 行与 `docs/references/qdata-1.6.11/ledgers/datasource/README.md` 统计块；同步 `docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/logs/2026/12-13-qdata-migration.md` 与 `docs/logs/index.md`；`docs/guides/runtime-environment.md` 无需更新（命令与前置均未变化）；未改路线图文件且保留协调者路线图项未勾。验证：`backend` 退出码 0（`mvn verify` 77 项、跳过 2 项；`DorisDatasourceConnectorLiveTest` 7 项）；`frontend` 退出码 0（`pnpm` 12.9.1，21 文件 196 项）；`browser` 五条均退出码 0（`e2e:typecheck` 0；模拟套件 32 项；`e2e:diagnostics` 全部 PASS；隔离栈探针 9/9 + 权限套件 16 项，此前首跑遇 Doris 合成对象瞬态 `ERROR 1105` 退出码 2 且清理已核对，重跑通过；隔离栈 Doris 套件 1 项）；`ledger` 与 `docs` 键均通过。
- 返修（2026-12-13，s-wi48-exec-02，首轮闭环审计后）：修复 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx` 的人员搜索失败处理（按 `ApiError` 状态区分：无目录权限或接口返回 403 时表单会话内持续降级；其他失败只清空已选负责人、关闭选择框并提示可重试，不禁用负责人筛选，重置亦恢复；人员查询自身的其他失败在重置时重新发起查询；负责人与联系方式两列只取决于人员查询结果），同步 `docs/design/datasource-management.md` 第 50 行；`apps/web/e2e/datasource-fixture.ts` 增加 `peopleSearchMode`，`apps/web/e2e/datasource.spec.ts` 新增 3 项用例（模拟套件 32 → 35 项），`/scripts/verify-e2e-under-load.sh`、`docs/context/project-context.md` 与 `docs/context/codebase-map.md` 的条数随之更正；`apps/web/e2e/datasource-permissions.spec.ts` 给普通成员设置合成手机号，并在用例 4 按真实人员目录实返值逐格断言负责人与联系方式；`docs/testing/2026/12-13.md` 第 38、41、42 行原地更正并追加第 44–45 行返修重跑结果（第 1–32 行未动，证据行仍为第 41、42 行）；`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv` 中指向该组件的 20 处锚点按内容重新定位，第 47、90、166、194 行说明同步；`docs/logs/2026/12-13-qdata-migration.md` 更正重复模式的说法并补记返修，`docs/logs/index.md` 同步；新增 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 并登记于 `docs/lessons/README.md`。验证：`frontend` 退出码 0（21 文件、196 项）；`pnpm e2e:typecheck` 退出码 0；模拟套件 35 项、隔离栈探针 9/9 加权限套件 16 项、Doris 套件 1 项、`pnpm e2e:diagnostics` 全部 PASS，均退出码 0；`ledger` 与 `docs` 键通过（乱码检查 `Scanned 138 docs files`）；后端本轮未改动，未重跑。
- 协调者补充（2026-12-13，返修轮之后、重新冻结载荷之前）：执行者提请裁定 `refetchOnMount` 的重复是否另立经验。协调者裁定不另立经验，改为在 `apps/web/AGENTS.md` 的硬约束里写明「全局默认 `refetchOnMount: false`，每次打开都必须拿到新数据的查询要显式写 `'always'` 并保留打开、关闭、更新、重开的回归」——该文件是每次改动 `apps/web` 前必读的，比只留在缺陷记录里更能在下一次被看到；裁定与理由记入 `docs/logs/2026/12-13-qdata-migration.md`。Phase 2、Phase 3 退出标准里「`apps/web/AGENTS.md` 无需更新」的记载是当时的判断，因返修揭示的这条规则而改变。本轮之后协调者在重新冻结的载荷上重跑五个验证键，并请同一审计者做第 2 轮审计。
- 协调者更正（2026-12-13，第 2 轮闭环审计之后、再次冻结载荷之前）：第 2 轮审计通过并指出返修新写的经验记录里有一句证据写反了，协调者复测属实后只改文档，不改代码：经验 04 里 owner doc 锚点的两组对调（漂移的 29 处指向第 21、25、29、30 行，因第 9 行插入一段而下移两行；未漂移的 28 处指向原地改写的第 5 行），以及列表文件的范围补上第 107 行（31 处在第 145–207 行、4 处在第 107 行）；测试记录第 44 行把「须在交付前修复」的裁定归回协调者（首轮审计是通过的）；本计划 Deferred 条目写明本次造成的漂移数量。审计者留下的三条不阻断小项（人员查询失败后的提示与已应用筛选的显示、`refetchOnMount` 检查脚本尚无路线图承接、沿用首轮的几处界面细节）不在本轮更正范围，记入交付说明。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi48-2026-12-13-1150-datasource-list-interaction-plan-1-bd0760d4 to s-wi48-review-01
- 2026-12-13：iteration 1，共识 passes draft review #review-wi48-2026-12-13-1150-datasource-list-interaction-plan-1-bd0760d4
  独立评审（只读）结论 passes draft review：无 P0、P1；与 WI49、WI50、WI51 的边界干净，WI48 标题点名的七项都有实现条目与证据，共享列表设施、选择先例、受保护区域与人员目录降级的陈述准确。P2 三项——基线里复选框断言的检索命令范围写宽了（`apps/web/e2e/*.ts` 是 13 处，其中两处与数据源无关；`datasource*.ts` 才是 11 处）；创建时间列改用自定义排序表头后，列显隐下拉要经 `columnLabels` 传入列名，否则显示列的内部标识；已选项目在翻页或被筛掉后不应退化成「未显示在当前项目列表」，组件要记住已加载过的项目名称。
  协调者修订：三项复核属实后全部采纳。检索命令收窄为 `apps/web/e2e/datasource*.ts`；Phase 2 的列显隐条目写明经 `columnLabels` 传入自定义表头列的列名；Phase 3 写明组件记住已加载过的项目名称，并为此增加一条模拟用例。修订后请同一评审者只看改动行做第 2 轮确认。
- dispatch review #review-wi48-2026-12-13-1150-datasource-list-interaction-plan-2-497ce0f0 to s-wi48-review-01
- 2026-12-13：iteration 2，共识 passes draft review #review-wi48-2026-12-13-1150-datasource-list-interaction-plan-2-497ce0f0
  独立评审（只读，同一评审者第 2 轮，窄范围）结论 passes draft review：第 1 轮的三项 P2 均已核实解决（收窄后的检索命令重跑为 11 处；`columnLabels` 的要求与出处相符；已选项目名称保持的规则与现有 `missingIds` 的处理及「未显示在当前项目列表」可移除的用例一致），改动行里没有新问题。

## Closure Findings

返修依据：2026-12-13 的首轮闭环审计通过，留下四项 P2 与五项 P3。其中一项是本次交付引入的在世缺陷（人员搜索失败后的降级态不可恢复），一项让 Phase 4 的退出标准「资料列在真实后端上有证据」并不完全属实。按计划指南「已确认的在世缺陷必须修复，不能降格为后续项」，在交付前返修；审计指出的三处措辞一并更正。台账行号锚点漂移（归 WI52）与前端权限白名单镜像（归 WI51）不在返修范围内，维持首轮审计的处置。

### 人员搜索失败后的降级态

- [x] Fix: `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx` 里人员搜索失败后的处理要区分两种情形。「无权访问人员目录」（没有目录权限，或接口返回 403）：表单会话内持续降级，行为同现在。「其他失败」（网络、超时、服务端错误）：可恢复——只清空已选的负责人并关闭选择框，不禁用负责人筛选，再次打开即可重试，重置之后同样恢复。负责人与联系方式两列的取值只取决于人员查询本身的结果，不因人员搜索失败而变成「—」。
- [x] Fix: `docs/design/datasource-management.md` 的项目选择一段按上述行为更新。
- [x] Proof: 模拟套件增加用例：人员搜索失败后负责人筛选仍可再次打开并重试成功；失败不改变已查询到的负责人与联系方式；重置清除失败状态；没有目录权限时仍是持续降级。`frontend` 键与模拟套件通过。

### 真实后端对负责人与联系方式的直接断言

- [x] Fix: `apps/web/e2e/datasource-permissions.spec.ts` 用例 4 对候选表格的负责人与联系方式两列直接断言，取值来自真实人员目录——至少一行按值断言负责人姓名与联系方式。给普通成员设置合成电话时在创建用户的夹具里加入，并确认目录返回的是脱敏后的形式。断言沿用既有约定：不对可能含服务端内容的元素使用 `toContainText`，只断言目录接口实返的值。
- [x] Proof: 权限套件经隔离栈通过；测试记录里真实后端证据的表述与实际断言一致。

### 记录与措辞更正

- [x] Fix: `docs/testing/2026/12-13.md` 第 41 行里「在接口与浏览器分别验证」一句改为按实际断言逐项写明哪些是浏览器证据、哪些是接口证据，并补上本轮返修后各套件的重跑结果。
- [x] Fix: 本计划 `## Deferred But Adjudicated` 里「台账里漂移的代码行号锚点」一项的 `Successor Required` 改为 `yes`（WI52），与同类条目的写法一致。
- [x] Fix: `docs/logs/2026/12-13-qdata-migration.md` 里「本次执行未出现跨会话重复模式」的说法更正：`refetchOnMount` 的返修与 `docs/bugs/02-datasource-detail-stale-project.md` 是同一根因（全局默认值）所致，属于重复；并补记本轮返修。
- [x] Add: 按 `docs/guides/lesson-writing.md` 新增下一条编号的经验，并在 `docs/lessons/README.md` 登记：台账证据里的代码行号锚点会随被引用文件的改动而漂移，而 `/scripts/qdata-reference/ledger.mjs:438-453` 只校验路径存在与行号不越界；连续两次交付（WI47 约 72 处、WI48 169 处）的漂移都是闭环审计者事后数出来的，其中还有指向已迁到别的文件的代码的锚点。判定规则：改动了被台账引用的文件，交付前就要用一条覆盖全集的命令列出指向这些文件的锚点并按内容重新定位，校验器通过不能当作锚点有效的证据。按指南写明是否已值得提升为检查脚本。日志的记录评估随之更新。
- [x] Proof: `docs` 与 `ledger` 键通过；`node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md` 为 `receipt integrity: PASS`。

## Verification

- payload 8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f base=bd400de7021a4e136a720999801fb25435b00eb6 paths=["apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/lib/api/project.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/design/project-management.md","docs/logs/2026/12-13-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectCurrentFilterPostgresTest.java"]
- pass backend wi48coord exit=0 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f
- pass frontend wi48coord exit=0 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f
- pass browser wi48coord exit=0 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f
- pass ledger wi48coord exit=0 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f
- pass docs wi48coord exit=0 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f
- payload 7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76 base=bd400de7021a4e136a720999801fb25435b00eb6 paths=["apps/web/AGENTS.md","apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/lib/api/project.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/design/project-management.md","docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md","docs/lessons/README.md","docs/logs/2026/12-13-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectCurrentFilterPostgresTest.java"]
- pass backend wi48coord2 exit=0 payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76
- pass frontend wi48coord2 exit=0 payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76
- pass browser wi48coord2 exit=0 payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76
- pass ledger wi48coord2 exit=0 payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76
- pass docs wi48coord2 exit=0 payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76
- payload e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab base=bd400de7021a4e136a720999801fb25435b00eb6 paths=["apps/web/AGENTS.md","apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/lib/api/project.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/design/project-management.md","docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md","docs/lessons/README.md","docs/logs/2026/12-13-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectCurrentFilterPostgresTest.java"]
- pass backend wi48coord3 exit=0 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab
- pass frontend wi48coord3 exit=0 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab
- pass browser wi48coord3 exit=0 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab
- pass ledger wi48coord3 exit=0 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab
- pass docs wi48coord3 exit=0 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab

## Closure

- dispatch audit #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-1-32d42b03 to s-wi48-audit-01
- accepted #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-1-32d42b03: 独立闭环审计通过（冷启动审计者，非两位执行者与草案评审者）：实时代码与计划目标及决定一致，project 包仅控制器透传与新增测试类有改动，共享列表钩子与组件未改；载荷摘要复算一致，30 个路径整文件归属，无占位令牌与调试输出；审计自跑五个验证键均 exit=0（后端 77 项跳过 2 项加 Doris 真实 7 项、前端 21 文件 196 项、模拟套件 32 项、诊断全部 PASS、权限 9/9 加 16 项、Doris 1 项、台账 PASS、文档 137 份 0 份疑似乱码），后端首跑在 Doris 合成对象阶段遇瞬态 ERROR 1105（退出码 2，清理已核对）后按约定重跑一次通过；0 项 P0、0 项 P1、4 项 P2 不阻断且各有承接——WI51 承接三项：真实后端套件未直接断言负责人与联系方式两列的渲染、前端 DIRECTORY_PERMISSIONS 镜像后端目录白名单而无耦合校验、人员搜索一次失败后降级态在表单会话内不可恢复；WI52 承接一项：未被本次触碰的台账行里 169 处行号锚点因本次改动漂移（含 WI47 当日验证的 5 行，需按内容重新定位）；协调者记录的更正与执行者的实现偏离均判定合法，台账第 65 行的状态未变，属交付内的描述更正而非范围变更 payload=8968e4789c82f7b2214c54702117389e6b6e7e4624d4a13ee06c6c7dcd118b5f ownership=whole-files
- dispatch audit #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-2-7b820565 to s-wi48-audit-01
- accepted #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-2-7b820565: 第 2 轮独立闭环审计通过（同一审计者 s-wi48-audit-01，非两位执行者与草案评审者）：返修十项逐一核实——人员搜索的非 403 失败可恢复、403 与无目录权限持续降级（三项新模拟用例通过），权限套件用例 4 按真实人员目录实返值逐格断言负责人与联系方式，三处措辞更正属实，指向项目选择组件的 20 处台账锚点已按内容重新定位，条数 35 已同步，协调者写入 apps/web/AGENTS.md 的规则与不另立经验的裁定合法；载荷摘要复算一致，33 个路径整文件归属，无占位令牌与调试输出；后端五个源文件与首轮通过的重跑逐字节相同（blob 哈希一致），本轮未重跑后端而沿用该结果，其余四键自跑均 exit=0（前端 21 文件 196 项、模拟套件 35 项、诊断全部 PASS、权限 9/9 加 16 项、Doris 1 项、台账 PASS、文档 138 份 0 份疑似乱码），本轮未出现 ERROR 1105；0 项 P0、0 项 P1；承接维持不变：WI51 承接前端 DIRECTORY_PERMISSIONS 镜像后端白名单而无耦合校验；WI52 承接未被触碰的台账行里 169 处行号锚点漂移（返修后复数与首轮相同）与一项新增 P2——经验 04 场景一节把 owner doc 锚点的归因写反：漂移的 29 处在第 21、25、29、30 行（内容下移两行），未漂移的 28 处在第 5 行（原地改写，锚点仍指向同一段落） payload=7c9d74060670971577db787df80f838f0fdefb2cbe92af16909562586d254f76 ownership=whole-files
- dispatch audit #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-3-71baf997 to s-wi48-audit-01
- accepted #audit-wi48-2026-12-13-1150-datasource-list-interaction-plan-3-71baf997: 第 3 轮独立闭环审计通过（同一审计者 s-wi48-audit-01，非两位执行者与草案评审者）：四处文档更正经复测属实——经验 04 的 owner doc 锚点句（漂移 29 处在第 21、25、29、30 行，依次 1、7、14、7，因第 9 行插入一段而下移两行；第 5 行 28 处为原地改写，不算漂移）与列表文件范围（31 处在第 145–207 行、4 处在第 107 行），测试记录第 44 行把裁定归回协调者，Deferred 条目写明本次造成的 169 处（代码 140、owner doc 29；候选 205）由 WI52 承接，日志补记重复；自第 2 轮以来只有经验 04、测试记录、日志与本计划四个文件有改动，代码、测试、夹具、台账与脚本的输入未变；载荷摘要复算一致，33 个路径整文件归属；本轮自跑 ledger 与 docs 两键均 exit=0（台账 PASS、文档门禁无发现、138 份 0 份疑似乱码），backend 键沿用第 1 轮通过的重跑、frontend 与 browser 两键沿用第 2 轮的自跑（后端源文件 blob 哈希不变，其余输入自第 2 轮运行以来未改动）；0 项 P0、0 项 P1、无新增 P2；两条新增 P3 小项不设承接（经验 04 第 12 行仍并列引用第 2 轮已更正的 37，并把第 107 行也写成已迁到 datasource-columns.tsx；日志记下经验 02 模式再现而未写提升处置），沿用的三条小项按协调者安排记入交付说明；承接不变：WI51 承接前端 DIRECTORY_PERMISSIONS 镜像，WI52 承接 169 处行号锚点漂移；提示：审计期间主检出另有一会话在改动 README.md、assets/ 与 docs/logs/2026/12-13.md（不在本载荷内、本审计未触碰），提交前须再核对摘要且不得把这三项带入提交 payload=e387ad34cbc362d84a8ade949a38afdb1e9b3a461cb271ba2f3b70b7268bf8ab ownership=whole-files

## Deferred But Adjudicated

### 批量操作

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 批量删除与批量修改不在本计划内；数据删除路径按 `docs/context/ai-autonomy-policy.md` 须先取得所有者批准，由 WI49 承接（依赖本项）。
- Successor Required: `yes`（WI49）

### 列表接口的其余过滤条件与排序列

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 上游的配置、IP、端口、计数、大小、描述、创建时间及 ID 集合过滤，以及 `id`、`update_time` 排序，由 WI50 逐项对照后决定；本计划只交付界面用到的创建时间排序。
- Successor Required: `yes`（WI50）

### 项目选择对话框形态

- Classification: `watch-only residual`
- Why Not Blocking Closure: `pages.csv:65` 把对话框形态记为有意不同；本计划按路线图条目只补筛选、查询重置与资料展示。若所有者希望改成对话框，属于新的范围决定。
- Successor Required: `no`（重开事件：所有者提出要对话框形态时另立工作项）

### 人员目录接口的权限白名单

- Classification: `watch-only residual`
- Why Not Blocking Closure: `WdataIdentityController.java:143-153` 的白名单只含项目类权限，只有数据源权限的操作者看不到负责人资料、不能按负责人筛选；这类操作者无法分配任何项目，影响限于浏览。扩大白名单会改变谁能读到用户目录，需要所有者决定。
- Successor Required: `no`（重开事件：所有者决定是否让数据源权限也能读取人员目录）

### 交互式排序的共享组件

- Classification: `optimization candidate`
- Why Not Blocking Closure: 本计划的排序表头是数据源列表自己的控件；全工作台此前没有交互式排序的先例，等第二个需要排序的列表出现再提炼共享组件。
- Successor Required: `no`（重开事件：第二个列表需要交互式排序时）

### 台账里漂移的代码行号锚点

- Classification: `watch-only residual`
- Why Not Blocking Closure: 数据源台账未被 WI47 触碰的行里有 72 处代码行号锚点因 WI47 的改动而漂移，已由 WI47 的闭环审计交给 WI52；本计划的改动又让未被触碰的行里 169 处锚点漂移（代码文件 140 处、owner doc 29 处；候选 205 处，列出脚本见 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`），同样由 WI52 承接。
- Successor Required: `yes`（WI52）
