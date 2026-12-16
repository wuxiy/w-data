---
status: active
mission: qdata-migration
work-item: M4-WI51
verify: [backend, frontend, browser, ledger, docs]
---

# M4-WI51 数据源新增、修改、详情与连接测试契约对齐计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI51；`docs/design/datasource-management.md`；`docs/requirements/qdata-capability-preservation.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[数据源控制器](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java#L155)。
> Related: WI50（列表查询契约，已交付 `813bf7f`）、WI49（批量删除，已交付 `e6031d1`）、WI48（项目选择区块；其闭环审计把「前端权限白名单镜像无耦合校验」交给本项）、WI40（研发入口的表单与详情条目、表列与列清单端点）、WI52（与本计划同批执行；台账行号锚点重新定位）、WI21（任务引用检查）。

## Current Baseline

- 本节的行号以 `e6031d1` 为准（仓库文件）或固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令。
- 所有者 2026-12-15 指示：「继续做WI51 和WI52，可以完成几个功能后再验证和审计。现阶段主要是做功能。」本计划与 M10-WI52 同批执行，评审、验证与闭环审计按批次安排，见下方「交付编排」。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，勾选 21、未勾选 31。WI51 在第 55 行，依赖 WI18 已勾选。
- 仓库状态（2026-12-15 核对）：起草前主检出 `main` 与 `origin/main` 同为 `e6031d1`，工作区干净；`fnm exec --using=22 node tools/plan-status.mjs --list` 在起草前为 18 份计划（active 17、draft 1 为 M3-WI35），起草本计划与 WI52 计划后为 20 份。`git ls-files docs | wc -l` 为 187，乱码检查扫描的文本扩展名文件为 145。
- qData 1.6.11 事实（只读快照 `/private/tmp/wdata-qdata-v1611`，HEAD 为固定提交且 `status --porcelain` 为空）：<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 端点（`qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java:155-179`、`:222-229`）：`GET /{id}`（`da:dataSource:query`）、`POST`（`da:dataSource:add`）、`POST /testConnection`（`da:dataSource:add`，返回布尔值）、`PUT`（`da:dataSource:edit`，编号在请求体）、`GET clientsTest/{id}`（要求 `da:dataSource:remove`，用已保存的配置测试）。请求 VO `DaDatasourceSaveReqVO.java:50-104` 没有任何 `@NotBlank` 或 `@NotNull`（`grep -c -E "@NotBlank|@NotNull" <该文件>` 为 0），必填全靠前端与服务层；数据源表没有租户列（`DaDatasourceDO.java` 里 `grep -c -i tenant` 为 0）。密码经前端 AES 加密后放进 `datasource_config` JSON，详情原样返回（`DaDatasourceRespVO.java:61-63`）。
  - 重复校验（`qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/service/datasource/impl/DaDatasourceServiceImpl.java:378-409`）分两条并各有文案：同名抛「已存在同名数据源，请修改数据源名称」，类型、主机、端口与库、命名空间、账号的组合相同抛「已存在相同连接信息的数据源，请勿重复创建」（`qdata-module-da/qdata-module-da-biz/src/main/resources/i18n/da-messages_zh_CN.properties:88-89`）；校验不分租户。
  - 连接测试（同服务 `:323-339`）测的是请求体里的配置，不读库，任何异常都转成 `false`，不返回原因。
  - 前端提交流程（`qdata-ui/src/views/da/datasource/index.vue:1473-1513`、`:1437-1472`）：新增时先测连接，未通过则弹「数据源校验未通过，确认继续新增吗？」，确认后以停用状态保存；修改时前端不测，服务端在状态为启用时强制测试。
- w-data 现状：
  - 服务端：`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java:51`（详情）、`:56`（新增）、`:61`（修改）、`:81`（`POST /test`）；`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java:248-251`（`get`）、`:253-283`（`create`）、`:285-327`（`update`）、`:362-387`（`test`）、`:591-602`（`validate`）。唯一性只靠数据库唯一约束兜底：`create` 与 `update` 捕获 `DataIntegrityViolationException` 后统一返回 409「数据源名称或连接配置已存在」（`:280-281`、`:324-325`），同名与相同连接无法区分。保存为启用时服务端一律重测连接；修改时类型、数据库与 Schema 不可改（`checkImmutable`，`:541-544`）；更换主机、端口、账号或 SSL 模式必须重输密码（`checkPasswordTarget`，`:546-550`）；密码只写不回显，详情返回 `hasPassword`（`apps/web/src/lib/api/datasource.ts:26-34`）。连接的唯一索引是 `da_datasource_active_connection_uq`，键为租户、类型、`lower(ip)`、端口、配置里的 `dbname`、`sid`、`username`，只对未删除的行生效（`services/wdata-server/src/main/resources/db/migration/006-doris-datasource.sql:6-9`）。
  - 前端表单 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx`：字段依次为数据源名称（`:219`）、类型（`:229`）、主机地址（`:245`）、端口（`:256`）、账号（`:268`）、密码（`:278`）、数据库名（`:294`）、Schema（`:306`）、SSL 模式（`:318`，选项文案在 `:325-327`）、状态（`:331`）、描述（`:347`）、所属项目、备注（`:363`）。`runTest`（`:135-144`）吞掉错误，失败只显示固定文案「连接测试未通过，请检查连接信息或网络。可确认后停用保存。」（`:378`），服务端返回的原因不展示。
  - 行内测试 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx:107-108` 成功提示「连接测试通过」，失败提示「连接测试未通过，请检查连接信息或网络」，同样不显示服务端原因。
  - 详情抽屉 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx:19-40` 有 18 行：编号、名称、类型、主机、端口、账号、密码（`hasPassword` 为「已设置」或「未设置」，`:27`）、数据库名、Schema（Doris 不显示，`:29`）、SSL 模式（原样显示取值，`:30`）、描述、所属项目、状态、备注、创建人、创建时间、更新人、更新时间。
  - 权限白名单镜像：`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx:32` 的 `DIRECTORY_PERMISSIONS`（6 个权限码，用于 `:143` 判断能否读人员目录）与 `integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java:143-153` 的白名单是两处独立手写，没有任何测试比对。人员目录的接口函数就在 `apps/web/src/lib/api/project.ts`（`searchPeople` 在 `:164`，`lookupPeople` 在 `:168`）。
  - 测试缺口：`grep -rn -E "import static .*MockMvcRequestBuilders\.(post|put)" services/wdata-server/src/test/java/tech/wdata/datasource/` 为 0 命中（该目录的测试都用静态导入，只导入了 `get`、`patch`、`delete`）——新增、修改、连接测试三个端点的入参校验与响应封装在控制器层没有任何用例；`test` 的新增分支（无编号时要求新增权限与密码）、`get` 的 `hasPassword=false` 与项目编号过滤、`projectIds` 的上限与重复也都没有服务层用例。前端三个数据源套件里，行内「测试连接」的点击、表单测试失败文案、详情抽屉除所属项目与描述外的各行、`hasPassword=false` 都没有断言（`grep -rn -E "未设置|hasPassword: false" apps/web/e2e services/wdata-server/src/test` 为 0 命中）。连接器对失败路径返回的都是固定文案、驱动异常被吞成固定句子（`services/wdata-server/src/main/java/tech/wdata/datasource/PgDatasourceConnector.java:162-165`，`PgDatasourceConnectorTest.java:75-86` 有用例），但 `ApiExceptionHandler` 会原样透传任何 `ResponseStatusException` 的 reason，控制器层没有断言。
  - 验证基线（`docs/context/project-context.md:52-54`）：后端 `mvn verify` 88 项（`grep -rc '^    @Test' services/wdata-server/src/test/java` 求和为 88）；模拟套件 43 项（`apps/web/e2e/datasource.spec.ts` 40 项加主键探针 3 项）；权限套件 19 项；Doris 套件 1 项；Vitest 21 个文件。
- 台账现状（`docs/references/qdata-1.6.11/ledgers/datasource/`）：
  - `apis.csv` 第 10（详情）、11（新增）、12（`testConnection`）、13（修改）、17（`clientsTest`）行为 `部分实现`，备注末句写「新增、修改、详情与测试的请求响应业务语义由 WI51 逐项核对，凭据和权限按既有裁定」（`grep -n -o "WI51" …/*.csv` 只命中这 5 行）。第 18、19 行（表清单与列清单）的承接是 WI40 至 WI44、WI25，不属于本计划。
  - `pages.csv` 状态为 `已实现待验证` 的共 87 行（`awk -F',' 'NR>1 && $6=="已实现待验证"' … | wc -l`）。其中属于本计划的 41 行：资产入口的新增/修改字段 11 行（第 10、11、12、13、14、15、21、22、24、26、27 行）、详情字段 11 行（第 28、29、30、31、32、39、40、42、43、44、45 行）、入口与行为 17 行（第 2、3、4、5、57、63、64、74、75、76、77、78、104、105、106、107、108 行）、对话框的取消与重置 2 行（第 98、99 行）。研发入口的同名条目承接 WI40，不属于本计划。
  - 这些行引用的代码行号多数已漂移：`apis.csv` 第 10 至 13、17 行引用的 `DatasourceService.java:114`、`:119`、`:151`、`:211` 与 `pages.csv` 第 74 至 78 行引用的 `apps/web/src/lib/api/datasource.ts:52`、`:56`、`:65` 现在落在别的内容上（`menus.csv` 第 2 至 6 行引用的 `DatasourceService.java:93` 同样如此，那些行不属于本计划）。以「台账行最后一次提交时被引用行的内容」为基线比较（只读脚本：对每行取 `git blame --line-porcelain`，再比较 `git show <提交>:<路径>` 的第 N 行与当前第 N 行，比较前两边都去掉首尾空白并把连续空白压成一个），本计划的 46 行里有 33 行带漂移的锚点（`apis.csv` 5 行、`pages.csv` 28 行；对话框的取消与重置两行即第 98、99 行都带漂移锚点）；未触碰行的漂移由 WI52 承接，本计划只更新自己触碰的行的证据。

## Goals

- 新增与修改在落库前按本租户未删除的记录预检重复，并分原因提示：同名返回 409「已存在同名数据源，请修改名称」，连接组合相同返回 409「已存在相同连接信息的数据源」；并发写入仍由数据库唯一约束兜底。
- 连接测试失败时，表单内与行内的提示在固定文案之外显示服务端返回的原因。
- 详情抽屉的 SSL 模式显示与表单选项一致的中文标签。
- 前端权限白名单镜像有与后端白名单比对的单元测试。
- 新增、修改、详情、连接测试在控制器层与服务层有逐项用例，表单字段、详情各行与测试入口在模拟接口与真实后端上都有断言，据此把 `apis.csv` 第 10、11、12、13、17 行与 `pages.csv` 的 41 行定到与证据相称的状态。
- owner doc 写明新增、修改、详情、连接测试的契约及其与 qData 的有意不同。

## Non-Goals

- 不复制 qData 的接口形状：`datasource_config` JSON 串、布尔状态、请求体编号、返回布尔值的连接测试都不采用（路线图条目写明「不要求复制旧版接口形状」）。
- 不改变凭据与权限的既有裁定：密码只写不回显并单独加密保存、连接测试要求独立权限、保存为启用时服务端重测连接。
- 不迁移 qData 的其他数据源类型及其专有字段（OSS 的 KeyID 等、Kafka 与 HDFS 的 config 参数、`useSSL` 配置）。
- 不改表清单与列清单端点（`apis.csv` 第 18、19 行归 WI40 至 WI44、WI25），不改研发入口的表单与详情条目（归 WI40）。
- 不处理人员查询非 403 失败后「已应用筛选」的显示（WI48 闭环审计留下的不阻断小项，当时未设承接），记入 `## Deferred But Adjudicated`。
- 不重新定位台账里未触碰行的行号锚点（归 WI52），不改 Admin 覆盖层（白名单本体不动）。

## Task Route

- Type: `app-layer design change`（两个写接口的重复预检与提示、界面提示）加实现。
- Owner Docs: `docs/design/datasource-management.md`（新增、修改、详情、连接测试的行为基线）、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`；`docs/requirements/qdata-capability-preservation.md` 无需更新（本项不改变能力保留的判定规则）；核对 `docs/context/project-context.md`、`docs/context/codebase-map.md`、`apps/web/AGENTS.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，执行阶段记 `Skill: none`；方法沿用 `DatasourceService.java` 既有的校验与错误写法、`apps/web/src/components` 的提示组件与 `apps/web/tests` 既有单元测试的写法；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：本项不触碰 `ask first` 的受保护区域（不改删除路径、不新增迁移、不改 Admin 覆盖层），`docs/context/project-context.md:87` 与 `:89` 两条硬停条件不触发。受保护区域一律不碰；执行中发现必须修改 `project` 包、`IdentityClient`、Admin 覆盖层或迁移时停止并取得人工确认。

## Infrastructure And Config Prereqs

- 一次性隔离资源与前置同 WI49：`backend` 键与 `browser` 键的两条真实栈命令经 `/scripts/isolated-doris-stack.sh` 运行，新建唯一标识的 PostgreSQL、Redis、Doris 容器与合成账号，绑定回环地址，结束时清理；不触碰任何预存容器；凭据由运行器经环境注入，不写入仓库、计划、日志或测试产物。
- 前置：Docker 运行且本地已有三个镜像；JDK 17 与 JDK 21；仓库根的 Node 用 `fnm exec --using=22`；`apps/web` 内一律用 `fnm exec --using=22 pnpm …`（`pnpm --version` 为 `12.9.1`）；`WDATA_E2E_BROWSER` 指向系统 Chrome；5173 空闲。各 Playwright 套件串行运行，不与 `pnpm check` 并发。
- 索引与工作区纪律：全程保持真实 Git 索引为空（不 `git add`），乱码检查使用 `_tmp/age-docs.index` 临时索引并在用后删除；`apps/web/pnpm-lock.yaml` 若被改写则用 `git checkout -- apps/web/pnpm-lock.yaml` 还原。新建文件以单个换行结束，不得有行尾空白（交付工具在暂存后才做这项检查）。
- 交付编排（所有者 2026-12-15 决定按批次验证与审计）：
  - 本计划与 M10-WI52 的计划合并派发一次独立评审；先执行本计划，再执行 WI52（WI52 要在本计划的代码定稿之后重新定位台账锚点）；两项都完成后，协调者在同一个工作树上运行两份计划的全部验证键，一次独立闭环审计覆盖两份计划，然后连续两笔提交并一起推送。推送仍只发生在审计通过之后。
  - 两笔提交的路径清单互不相交。本计划的路径清单只含它独占的文件：`services/` 下的源码与测试、`apps/web` 下的源码、单元测试与端到端用例（含 `apps/web/AGENTS.md`）、`/scripts/verify-e2e-under-load.sh`、`docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md` 与本计划。与 WI52 共用的文件——数据源台账目录下的全部文件、`docs/roadmaps/qdata-migration-roadmap.md`、执行当日的测试记录与日志、`docs/logs/index.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`——不在本计划的路径清单里，随 WI52 那笔提交入库；本计划对这些文件的更新照常完成，不得改动或回退 WI52 写下的内容。
  - 本计划那一笔提交因此不含它的台账与记录更新。前提有四条，缺一则不交付：同一次审计覆盖两份载荷；本计划的闭环接受回执写明这些共用文件绑在 WI52 的载荷哈希下；两笔提交的说明各自交代（本计划的说明写明台账行、测试记录、日志与验证基线的更新随 WI52 的提交入库，WI52 的说明写明它携带了这些内容）；WI52 的交付被阻断时不推送本计划的那笔提交。这是对 `docs/guides/roadmap-goal-execution.md:58`（工作树里的未提交改动一次只属于一个计划）的一次有所有者指示的偏离，写进日志。
  - 路线图的勾选时点：路线图文件在 WI52 的载荷里，而交付工具只对「本计划自己的复选框」做归一化（`tools/commit-plan.mjs:48-50`）。所以批次末尾第一次取快照之前，协调者先勾选路线图的 WI51 与 WI52 两个复选框并更新 `## Current Baseline` 的概述，再取两份快照；审计不通过时撤销勾选并重新来过。
  - 执行期间开发者自行运行所需的测试（后端隔离栈、模拟套件、单元测试），把结果写进执行记录；带载荷哈希的正式验证回执与闭环审计在批次末尾统一进行。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`；批次末尾与 WI52 的键一起运行）：
  - `backend`: `bash scripts/isolated-doris-stack.sh --backend`
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`
  - `browser`: 依次执行，全部 exit=0 才记 pass：`cd apps/web && pnpm e2e:typecheck`；`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`cd apps/web && pnpm e2e:diagnostics`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`
  - `ledger`: `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource`（先核对快照 HEAD 为固定提交且工作区干净）。`ledger` 键只证明台账结构与引用格式，锚点内容另行核对（`docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`）；被引用行的内容由 WI52 的锚点检查脚本核对，绑在 WI52 的 `ledger` 键里。
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；临时索引乱码检查 `rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`，核对 `Scanned N docs files` 且真实索引为空。
- 台账证据写法：`wdata_evidence` 列只放「路径:行号」（校验器要求），按测试标题的引用写在备注列；`已实现并验证` 的行须引用 `docs/testing/` 记录的具体行，该行含台账项目的完整名称、`1.6.11` 或固定提交与通过字样，且不含「失败」「未通过」「不通过」「未能通过」「未验证」或任何带 fail 的英文（`/scripts/qdata-reference/ledger.mjs:457` 起的判定）。本项的功能里有「连接测试失败原因」，证据行一律改用「连接测试被服务端以 502 拒绝时显示服务端原因：通过」这类措辞。

## Phase 1 — 服务端：重复预检与控制器层契约

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/` 目录下新增的测试类 `DatasourceFormContractPostgresTest`（夹具写法参照同目录的 `DatasourceServicePostgresTest.java`）
Skill: none

- [x] Add: `create` 与 `update` 在连接测试之前做重复预检（`create` 在项目权限校验之后、`update` 在 `prepareEdit` 与项目权限校验之后，这样无权限的调用者不能借预检探测名称），两条预检都只看本租户未删除的记录，`update` 排除自身：
  - 名称（按写入时的 `trim()` 结果）已被占用：409「已存在同名数据源，请修改名称」；
  - 连接组合与唯一索引 `da_datasource_active_connection_uq` 的键相同（类型、主机忽略大小写、端口、库、命名空间、账号）已被占用：409「已存在相同连接信息的数据源」。预检的 SQL 条件逐项照抄该索引的表达式。
- [x] Decision: 预检的范围取本租户未删除的记录，而不是 qData 的全表。理由：w-data 的唯一索引与列表都按租户隔离，跨租户同名同连接是允许的。
- [x] Decision: 两条文案相对 qData 的「已存在同名数据源，请修改数据源名称」与「…请勿重复创建」是有意改写：修改时也会触发同一条提示，去掉「创建」字样。
- [x] Decision: 保留数据库唯一约束作为兜底，`DataIntegrityViolationException` 仍返回原有的「数据源名称或连接配置已存在」。理由：预检与写入之间可能有并发写入，兜底文案覆盖这种无法事先区分的情形。
- [x] Proof: 新增测试类 `DatasourceFormContractPostgresTest`（真实 PostgreSQL，PostgreSQL 与 Doris 两种记录都造）：
  - 新增时同名、连接组合相同（主机仅大小写不同）各自返回 409 与对应消息；Doris 记录同样适用；跨租户同名同连接可以新增；类型、主机、端口、库、命名空间、账号六个键各差一个值时预检不报 409（把预检的谓词锁在索引的键上）；
  - 修改时改成他人占用的名称或连接返回对应消息，保持自己的名称与连接不变可以保存；
  - standalone MockMvc（注册 `ApiExceptionHandler`）：新增、修改、`POST /test` 的入参不合法时返回 `Result` 封装的 400；合法的新增返回 `{"success":true,"data":{"id":…}}`；缺 `da:dataSource:add` 或 `da:dataSource:edit` 时对应端点返回 403；`POST /test` 的连接失败响应（502 或 503）的消息等于连接器的固定文案，不含驱动原文；
  - `test` 的新增分支：无编号时缺新增权限返回 403、缺密码返回 400「请输入数据源密码」；有编号但缺修改权限返回 403；
  - `get`：密文行被直接删掉时 `hasPassword` 为 `false`；调用者对某个已分配项目没有查询权限时，该项目编号不出现在 `projectIds` 里；
  - `projectIds` 超过 100 个、含重复、含非法编号时返回 400。
- [x] Proof: 开发期间运行 `backend` 键通过，如实记录 `mvn verify` 总数、跳过数与 Doris 真实连接测试数。

Exit Criteria:

- [x] 两条重复预检、六个键的对照与兜底文案都有用例，控制器层的三个端点有入参校验、响应封装与固定文案的断言。

## Phase 2 — 工作台：测试失败原因、SSL 标签与白名单耦合校验

Targets: `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx`、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx`、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx`、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx`、`apps/web/src/lib/api/datasource.ts`、`apps/web/src/lib/api/project.ts`、`apps/web/tests` 下新增的单元测试、`apps/web/e2e/datasource-fixture.ts`、`apps/web/e2e/datasource.spec.ts`、`/scripts/verify-e2e-under-load.sh`
Skill: none

- [x] Add: 连接测试失败的原因可见。表单内 `runTest` 与行内测试在失败时读取服务端返回的消息：有消息时在固定文案之外原样显示（表单里作为独立一行，行内作为错误提示的正文），没有服务端消息（网络错误等）时保持现有固定文案。成功提示不变。区分的办法是错误对象是否带着 HTTP 状态（`apps/web/src/lib/http.ts:49-60` 的 `ApiError`）：带状态的是服务端返回的消息，不带的是请求层自己生成的兜底文案。
- [x] Decision: 服务端消息原样显示、不做加工。理由：业务服务的连接器与凭据服务返回的是脱敏后的固定文案，用户需要据此区分「目标不在允许名单」「连接繁忙」与「连接或元数据读取失败」；qData 只返回布尔值，这是 w-data 有意保留的信息。边界由 Phase 1 的控制器层用例守住（连接失败响应的消息等于固定文案）。
- [x] Add: SSL 模式的三个中文标签（「不启用」「加密连接」「验证服务器证书和主机名」）收成一处导出的映射，表单选项与详情抽屉的「SSL 模式」行共用。
- [x] Add: `DIRECTORY_PERMISSIONS` 从项目选择组件移到 `apps/web/src/lib/api/project.ts` 并导出，组件改为引用；新增单元测试读取 `integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java` 里 `requireDirectoryPermission` 方法体内的权限码字面量（限定在方法体内，排除 `*:*:*`），断言与 `DIRECTORY_PERMISSIONS` 的集合相等。
- [x] Decision: 用测试比对两处白名单，而不是改 Admin 覆盖层或引入共享常量。理由：覆盖层是受保护区域，读源码文本的测试不触碰它，又能在任何一端改动时失败。
- [x] Add: 模拟夹具 `installFixture` 增加：详情记录的 `hasPassword` 可配置、`failTest` 与 `failSave` 可带自定义状态码与消息。
- [x] Proof: 新增单元测试（放 `apps/web/tests`，命名与写法参照同目录既有文件）：白名单集合相等（含对方多一项或少一项时会失败的对照）；SSL 标签映射覆盖三个取值；测试失败原因的取值（带状态的服务端消息取消息，不带状态的兜底文案取固定文案）。
- [x] Proof: 在 `apps/web/e2e/datasource.spec.ts` 增加用例（每条断言界面状态或请求；已有的同类断言不重复造，可并入既有用例）：
  - 新增抽屉依次显示 13 个字段，默认类型 PostgreSQL、端口 5432、Schema `public`、SSL「不启用」、状态「停用」；
  - 编辑抽屉的类型、数据库名、Schema 禁用，密码为空并提示留空以保留原密码；
  - 取消关闭抽屉后再次打开：新增是干净的默认表单，编辑回填原值（对话框的取消与重置两行）；
  - 表单内测试失败时显示固定文案与服务端原因；行内测试失败时提示里出现服务端原因；测试成功时的提示不变；
  - 保存被拒时显示服务端消息（同名与相同连接两条）；
  - 详情抽屉逐行显示 18 行的标签与取值：SSL 模式显示中文标签，密码在 `hasPassword` 为真与为假时分别显示「已设置」与「未设置」，Doris 记录不显示 Schema 行，描述与备注为空时显示「—」；
  - 没有 `da:dataSource:test` 时，表单与行内都没有「测试连接」，状态里的「启用」不可选。
- [x] Fix: `/scripts/verify-e2e-under-load.sh:26` 的 `expected_tests_datasource` 改为模拟套件的最终条数，并同步第 6 行的注释。
- [x] Proof: 开发期间运行 `pnpm e2e:typecheck`、`frontend` 键与模拟套件通过，以 `--list` 与实际运行核对条数并记录。

Exit Criteria:

- [x] `apps/web/AGENTS.md` 无需更新时写明 `No owner-doc update required`。

## Phase 3 — 真实后端证据与台账

Targets: `apps/web/e2e/datasource-permissions.spec.ts`、`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、执行当日的测试记录 docs/testing/YYYY/MM-DD.md（同日已有文件则只在末尾追加）
Skill: none

- [x] Add: 在权限套件末尾新增串行用例（套件由 19 项增至 21 项），临时记录在 `try ... finally` 里清理，清理错误收集后在 `finally` 之后断言；沿用既有断言约定（直接调用接口只断言状态码，服务端提示只用 `getByText` 定位并断言可见，不对含服务端内容的元素用 `toContainText`）：
  - 用例 20（重复与提示）：管理员创建一条临时数据源后，界面上以同名新增、以相同连接新增（主机仅大小写不同），各自出现对应的服务端消息且没有发出成功的保存；直接调用接口确认两种情况都返回 409；清理临时记录。
  - 用例 21（详情与测试原因）：界面上逐行断言临时 PostgreSQL 与 Doris 记录的详情抽屉（类型、主机、端口、账号、密码、数据库名、Schema 行的有无、SSL 中文标签、描述、所属项目、状态、备注），在表单里用错误密码做连接测试、被服务端以 502 拒绝后出现服务端原因，行内测试成功时出现成功提示；清理临时记录。
- [x] Add: 更新 `apis.csv` 第 10、11、12、13、17 行：逐项写明与 qData 的对照结论——保留的有意不同（密码不回显并单独加密、布尔状态改为字符串状态、展开字段代替配置 JSON、路径编号、连接测试要求独立权限并以错误响应代替布尔值、保存为启用时服务端重测、类型与库与 Schema 不可改）与本计划补齐的语义（重复提示分原因、测试失败原因可见），状态改为 `已实现并验证`，证据指向代码位置与测试记录的证据行；第 17 行注明 `clientsTest` 由行内「测试连接」承担、权限码有意不同。
- [x] Add: 更新 `pages.csv` 的 41 行：状态改为 `已实现并验证`，`wdata_evidence` 写当前代码位置与测试记录的证据行，备注保留原有的上游差异说明。运行 `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --write --domain datasource` 刷新总览统计块（预期 `pages.csv` 已实现待验证 87 行减少 41、已实现并验证 28 行增加 41；`apis.csv` 已实现并验证 3 行增加 5、部分实现 8 行减少 5），用 `--summary` 与 `--check` 核对。
- [x] Add: 在执行当日的测试记录末尾追加本项记录与证据行：按接口证据与浏览器证据分别写，每条证据行列出它覆盖的台账项目的完整名称，并满足 `## Infrastructure And Config Prereqs` 里的台账证据写法。另附一张逐行的证据对照表（46 行各由哪个真实后端用例或哪条模拟用例支撑）；只有模拟证据的行，在备注里照既有做法注明证据类型。
- [x] Add: 本计划的代码与用例定稿后，用 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 预防清单里的脚本（基线 `e6031d1`）数一遍未触碰台账行里新增的漂移，写进执行记录，供 WI52 接续。

Exit Criteria:

- [x] 新增、修改、详情、连接测试的成功路径、重复拒绝与权限拒绝在真实后端隔离栈上都有通过证据；没有用跳过或模拟结果代替真实链路。

## Phase 4 — 文档对齐与记录

Targets: `docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、执行当日的日志文件 docs/logs/YYYY/MM-DD-qdata-migration.md、`docs/logs/index.md`
Skill: none

- [x] Add: `docs/design/datasource-management.md` 写明四个契约（现在时）：新增与修改的字段规则、重复预检的两条提示与兜底、连接测试的权限矩阵（表单内测试、行内测试各自要求的权限码与请求体）与失败响应、详情响应的逐字段来源（`hasPassword`、`projectIds` 的过滤规则）；并列出与 qData 的有意不同及其依据。
- [x] Add: `docs/design/app-overview.md` 的数据连接页面说明与 `docs/design/feature-inventory.md:23` 按现状更新。
- [x] Add: `docs/context/project-context.md` 的验证命令表同步后端测试总数与各套件条数；`docs/context/codebase-map.md` 同步条数与核实日期。
- [x] Add: 在执行当日的日志文件写入本项条目并同步 `docs/logs/index.md`：所有者决定（2026-12-15「继续做WI51 和WI52，可以完成几个功能后再验证和审计。现阶段主要是做功能」）、本计划的 AI 决定（重复预检的范围与文案、兜底保留、测试失败原因原样显示、SSL 标签映射、白名单用测试比对、交付编排与路径归属——含对指南「未提交改动一次只属于一个计划」的偏离）、重复或返工、记录评估（是否需要 bug note 与 durable lesson，否定结论也要写）与验证状态一行。

Exit Criteria:

- [x] 台账、owner doc、验证基线与测试记录相互一致；`docs/logs/` 已按决定条目更新，记录评估已写。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验，不设复选框。

## Execution

- Executor: s-wi51-exec-01
- Phase 1: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 的 `create`（项目权限校验后、连接测试前）与 `update`（`prepareEdit` 与项目权限校验后、连接测试前）新增 `checkDuplicate`，预检条件逐项照抄 `da_datasource_active_connection_uq`（本租户、未删除、类型、`lower(ip)`、端口、`dbname`、`sid`、`username`，`update` 加 `id<>:id`），同名 409「已存在同名数据源，请修改名称」、连接相同 409「已存在相同连接信息的数据源」，`DataIntegrityViolationException` 兜底文案不变。
- Phase 1: 新增测试类 `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceFormContractPostgresTest.java`（8 项）：新增同名与同连接（主机仅大小写不同）各 409 与对应消息（PostgreSQL 与 Doris）、跨租户同名同连接可新增、六键各差一值不报 409、修改占用他人名称/连接各 409 且保持自身可保存、并发写入落在唯一索引时兜底文案「数据源名称或连接配置已存在」（连接器回调在预检与写入之间注入冲突行）、standalone MockMvc 三个端点入参不合法 400 `Result` 封装、合法新增返回 `{"success":true,"data":{"id":…}}`、缺 `da:dataSource:add`/`edit` 各 403、`POST /test` 失败响应消息等于连接器固定文案（502「数据源连接或元数据读取失败」、503「数据源连接繁忙，请稍后重试」）且不含驱动原文、`test` 新增分支缺新增权限 403/缺密码 400「请输入数据源密码」/有编号缺修改权限 403、`get` 密文行删除后 `hasPassword=false` 与无项目查询权限的项目编号被过滤、`projectIds` 超 100/重复/非法各 400。
- Phase 1: `backend` 键 `bash scripts/isolated-doris-stack.sh --backend` 退出码 0（本日两次重跑，无 Doris 瞬态 `ERROR 1105`）：`mvn verify` 共 96 项（0 失败、0 错误、跳过 2 项真实 DolphinScheduler 用例；较基线 88 项新增 8 项即本测试类），随后 `DorisDatasourceConnectorLiveTest` 7 项全部通过、无跳过；运行器输出 `WI18 cleanup verified`，无残留容器。第一次运行因测试注入行缺少 `sslMode` 违反 `da_datasource_config_check` 失败（96 项中 1 失败），修正注入行后重跑通过，属测试夹具返工一次。
- Phase 2: 连接测试失败原因可见——`apps/web/src/lib/api/datasource.ts` 导出 `testFailureReason`（`ApiError` 带 HTTP 状态时取服务端消息、否则 null）与 `dataSourceSslModeLabels`；`datasource-form.tsx` 失败时在固定文案下另起一行显示服务端原因（`testReason` 状态随表单变更与成功清除）；`datasource-list.tsx` 行内失败 toast 以 description 显示服务端原因；`datasource-detail.tsx` 的「SSL 模式」行改用共享标签映射；表单 SSL 选项与详情行共用同一映射。
- Phase 2: `DIRECTORY_PERMISSIONS` 从 `datasource-project-picker.tsx` 移到 `apps/web/src/lib/api/project.ts` 导出；新增单元测试 `apps/web/tests/datasource-directory-permissions.test.ts` 读取覆盖层 `WdataIdentityController.java` 的 `requireDirectoryPermission` 方法体（花括号配平定位），断言其权限码字面量（排除 `*:*:*`）与 `DIRECTORY_PERMISSIONS` 集合相等且数量一致——任一侧多一项或少一项都会失败；覆盖层文件只读未改。
- Phase 2: 新增单元测试 `apps/web/tests/datasource-ssl-labels.test.ts`（映射恰覆盖三个取值与三个标签）与 `apps/web/tests/datasource-test-failure-reason.test.ts`（带状态取服务端消息，不带状态取 null）；`apps/web/e2e/datasource-fixture.ts` 增加 `detailRow` 覆盖（含 `hasPassword`）、详情 GET 泛化到任意行编号（Doris 行可断言）、`failTest`/`failSave` 支持 `{status,msg}` 并新增 `setTestFailure`/`setSaveFailure` 运行时切换。
- Phase 2: `apps/web/e2e/datasource.spec.ts` 新增 7 条用例（新增抽屉 13 字段与默认值、取消重开恢复默认/回填、表单与行内测试失败显示服务端原因且成功提示不变、保存被拒显示同名与相同连接两条服务端消息、详情 PG 全 18 行与 Doris 17 行且空备注「—」、`hasPassword=false` 与空描述备注占位、无测试权限时表单与行内无测试连接且启用不可选），并入既有编辑用例两条断言（类型禁改、密码占位「留空以保留原密码」）。`--list` 为 50 项（2 文件），实跑 50 passed（1.6m）退出码 0。
- Phase 2: `/scripts/verify-e2e-under-load.sh` 第 26 行 `expected_tests_datasource` 43→50，第 6 行注释同步。`pnpm e2e:typecheck` 退出码 0；`frontend` 键 `pnpm check` 退出码 0（oxfmt 514 文件、oxlint 0 warnings 0 errors、`tsc --noEmit`、Vitest 24 个文件 201 项全部通过、生产构建通过），跑后 `apps/web/pnpm-lock.yaml` 无改动。执行中的两次返工：详情行定位器改用 `dl > div` + `hasText`（`filter({ has })` 的内层定位器根在 dialog 上时解析为空，经最小 HTML 复现确认）、所属项目断言改为夹具补齐项目乙与时间断言放宽为四位年份（本机 Chrome 为 en-US locale）。`apps/web/AGENTS.md`：No owner-doc update required。
- Phase 3: `apps/web/e2e/datasource-permissions.spec.ts` 新增用例 20（重复与提示）与 21（详情与测试原因），套件 19→21 项；执行中三次用例返工：用例 20 先由管理员把成员平台角色从用例 15 换成的 roleB 恢复为 roleA（该套件用例 15 的撤权持续到末尾，本用例需要新增权限）、用例 21 断言的主机值按服务端小写规范化改写、行内测试临时记录改用真实目标账号（原账号在目标库不存在）。`browser` 键全部通过：`pnpm e2e:typecheck` exit=0；模拟套件 `--list` 50 项（2 文件）、实跑 50 passed（1.4m）exit=0（代码定稿后重跑一次）；`pnpm e2e:diagnostics` 全部 PASS；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` 实跑探针 9/9 与权限套件 21 passed（1.2m）exit=0、`WI18 cleanup verified`；Doris 套件 `1 passed (29.8s)` exit=0、`WI18 cleanup verified`。另有一次权限套件运行因执行器未在同一命令里设置 `WDATA_E2E_BROWSER` 而失败（Playwright 默认 chromium 未安装），按环境事实重跑通过，与产品代码无关。
- Phase 3: 台账更新与校验——`apis.csv` 第 10、11、12、13、17 行与 `pages.csv` 41 行状态改为 `已实现并验证`，`wdata_evidence` 重新定位到当前代码行并引用 `docs/testing/2026/12-16.md` 的证据行（第 16-19、23-26 行）；`ledger.mjs --write` 刷新统计块：`apis.csv` 已实现并验证 3→8、部分实现 8→3；`pages.csv` 已实现并验证 28→69、已实现待验证 87→46（与计划预期一致）；`--summary` 报告「状态有承接方但未写工作项编号的行：（无）」；`--check` exit=0。测试记录 `docs/testing/2026/12-16.md` 含接口证据 4 行、浏览器证据 4 行、46 行逐行证据对照表（其中 pages 第 11、27、99 行注明证据类型以模拟为主）与分套件实测结果。
- Phase 3: 未触碰台账行漂移交接（基线 `e6031d1`，经验 04 预防清单脚本 + 逐候选行内容比较）：候选 153 处（分布在 136 行）、实际漂移 115 处，逐文件为 datasource-list.tsx 47、datasource-form.tsx 34、datasource-project-picker.tsx 20、datasource.ts 6、DatasourceService.java 5、project.ts 3；全部留给 WI52 重新定位。这是台账行号锚点漂移的重复出现（WI47、WI48、WI49 之后第四次），已按计划在日志记为重复模式。
- Phase 4: `docs/design/datasource-management.md` 第 7 行并入字段规则与重复预检两条提示及兜底、第 44 行并入连接测试权限矩阵与失败响应及详情逐字段来源（两处均原地改写，文件总行数保持 58，被未触碰台账行引用的第 5、9、21、25、29、30、50、52 行逐行与基线核对内容未变，未引入新漂移）；`docs/design/app-overview.md` 与 `docs/design/feature-inventory.md` 数据连接两行按现状更新；`docs/context/project-context.md` 验证命令表同步（Vitest 24 文件 201 项、`mvn verify` 96 项、模拟套件 50 项、权限套件 21 项）并加 12-16 记录引用；`docs/context/codebase-map.md` Frontend app/API/Tests 三行同步条数与核实日期 2026-12-16；新建 `docs/logs/2026/12-16-qdata-migration.md`（所有者决定、AI 决定含批次交付偏离、五次返工与浏览器环境变量遗漏、台账漂移第四次重复、记录评估与验证状态）并同步 `docs/logs/index.md`。
- Coordinator: 2026-12-16 冻结前的两处措辞更正（不改变事实）——`docs/context/project-context.md` 的后端一行原写「96 项全部通过，2 项真实 DolphinScheduler 跳过」，改为「96 项、94 通过，2 项真实 DolphinScheduler 跳过」；`docs/design/feature-inventory.md` 数据源一行里的「…已由 M4-WI51 交付并验证」是历史叙述，改为现在时的能力描述。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。本计划与 M10-WI52 的计划由同一位评审者、同一个审计者在各自的派发中评审与审计。

- dispatch review #review-wi51-2026-12-15-2345-datasource-form-contract-plan-1-47a011a2 to s-wi51-review-01
- 2026-12-16：iteration 1，共识 needs revision #review-wi51-2026-12-15-2345-datasource-form-contract-plan-1-47a011a2
  独立评审（只读，与 WI52 的计划合并派发）结论 needs revision：基线行号与计数复算全部成立，设计点核对无误（预检位置、Vitest 读取另一模块的源码、常量移到 project.ts、用例条数自洽）；1 项与 WI52 共有的 P1——交付编排没有规定路线图复选框的勾选时点，路线图在 WI52 的载荷里而工具只归一化本计划自己的复选框，按指南「通过即勾」会让 WI52 的摘要不收敛。P2 五项——测试缺口的核对命令证伪不了结论（测试都用静态导入）；预检谓词与唯一索引的键没有对照测试；锚点漂移的交接缺数量；台账行的状态升级缺逐行证据对照表；「服务端消息原样显示」的凭据边界没有落到控制器层的断言。P3 八项——「硬停条件不适用」的措辞易被误读为放宽、`:93` 一处锚点的归属写错、对话框取消与重置两行漏列、字面量提取要限定在方法体内、证据行不得含「失败」、两条文案相对 qData 是有意改写、有承接方的残余项分类不贴切、两处全称断言缺命令。
  协调者修订：全部采纳——写明勾选时点与 WI51 那笔提交的四条前提；把承接范围更正为 `pages.csv` 41 行（入口与行为实为 17 行，另补上取消与重置 2 行）、连同 `apis.csv` 共 46 行；核对命令改为匹配静态导入；补六个键各差一值的对照用例与 `POST /test` 固定文案的控制器层断言；补漂移数量的交接项与逐行证据对照表；逐条更正 P3。请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi51-2026-12-15-2345-datasource-form-contract-plan-2-68838757 to s-wi51-review-01
- 2026-12-16：iteration 2，共识 needs revision #review-wi51-2026-12-15-2345-datasource-form-contract-plan-2-68838757
  独立评审（只读，同一评审者；宿主运行时关停曾中断这次复核，续跑后完成）结论 needs revision：第 1 轮的修订项全部核实解决，计数自洽（41 = 11 + 11 + 17 + 2；统计块预期 87 − 41 与 28 + 41、3 + 5 与 8 − 5 均正确）。1 项 P2——承接范围扩到 46 行后，同一段的漂移行数仍是旧范围的 31，补入的第 98、99 行都带漂移锚点，应为 33 行（`apis.csv` 5 行、`pages.csv` 28 行）。1 项 P3——`ApiError` 实际定义在 `apps/web/src/lib/http.ts:49`，第 28 到 40 行是消息常量。
  协调者修订：全部采纳——漂移行数改为 33 行并写明比较方法，`ApiError` 的位置改为 `:49-61`。协调者复算：按 `tokenizeCell` 的切分规则对这 46 行逐个比较，漂移行 33（`apis.csv` 5 行、`pages.csv` 28 行），与评审一致。请同一评审者做第 3 轮窄范围复核。
- dispatch review #review-wi51-2026-12-15-2345-datasource-form-contract-plan-3-fb8d155c to s-wi51-review-01
- 2026-12-16：iteration 3，共识 passes draft review #review-wi51-2026-12-15-2345-datasource-form-contract-plan-3-fb8d155c
  独立评审（只读，同一评审者，窄范围）结论 passes draft review：P2-A1 与 P3-A1 均已解决，漂移行数与其第 2 轮的独立复算逐项一致，回执格式合规。一条不阻断的提示——`ApiError` 类的闭括号在 `apps/web/src/lib/http.ts:60`，第 61 行是空行。协调者随即把范围改为 `:49-60`（评审者已说明这一处无需再评审）。

## Verification

- payload c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8 base=e6031d1fd780df3000c4638c930af1df323b2418 paths=["apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/lib/api/project.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx","apps/web/tests/datasource-directory-permissions.test.ts","apps/web/tests/datasource-ssl-labels.test.ts","apps/web/tests/datasource-test-failure-reason.test.ts","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/plans/qdata-migration/2026-12-15-2345-datasource-form-contract-plan.md","scripts/verify-e2e-under-load.sh","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceFormContractPostgresTest.java"]
- pass backend wi51wi52coord1 exit=0 payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8
- pass frontend wi51wi52coord1 exit=0 payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8
- pass browser wi51wi52coord1 exit=0 payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8
- pass ledger wi51wi52coord1 exit=0 payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8
- pass docs wi51wi52coord1 exit=0 payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8

## Closure

- dispatch audit #audit-wi51-2026-12-15-2345-datasource-form-contract-plan-1-c7ea5cb0 to s-wi51-audit-01
- accepted #audit-wi51-2026-12-15-2345-datasource-form-contract-plan-1-c7ea5cb0: passes closure audit——闭环审计者 s-wi51-audit-01 为冷启动独立会话，区别于草案评审者 s-wi51-review-01 与执行者 s-wi51-exec-01。重算载荷 c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8 与计划 payload 行逐字一致，19 个路径与工作树改动恰合且均为整文件归属、与 WI52 的 30 个路径零交集，真实索引为空、锁文件未改写；独立重跑五个验证键全部 exit=0（backend：mvn verify 96 项、0 失败、0 错误、跳过 2 项，DorisDatasourceConnectorLiveTest 7 项；frontend：pnpm 12.9.1、oxfmt 514 文件、oxlint 0 warnings 0 errors、Vitest 24 文件 201 项；browser：e2e:typecheck exit=0、模拟套件 50 passed、diagnostics 全部 PASS、关联探针 9/9 与权限套件 21 passed、Doris 1 passed，清理核对无残留容器；ledger：PASS；docs：timeliness 63、references 75 active docs、乱码扫描 150 份 0 疑似）；抽核六项契约与用例逐条对应、重复预检 SQL 与唯一索引六键一致、POST /test 固定文案、白名单测试限定方法体、46 行台账升级与 46 行证据对照表逐行对应、页面/台账/文档口径一致；受保护区域（project、IdentityClient、Admin 覆盖层、迁移）未动，仅合成数据与测试凭据占位，9 个预存容器保持退出状态；与 WI52 共用、不在本计划路径清单内的文件（数据源台账、路线图、测试记录、日志、日志索引、验证基线）绑在 WI52 的载荷 e49a4ffb694aa14df662c886c7e0747043492858d27b83b6a58dc39f78c8ec98 下；0 项 P0、0 项 P1、0 项 P2。payload=c10042bc088c0686afde0ddb721ab88c291aad1ebeda885e5c5ae3a1e44eccd8 ownership=whole-files

## Deferred But Adjudicated

### 表清单与列清单端点

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: `apis.csv` 第 18、19 行的差异（其他域的调用、模型列优先分支、上游环境权限等价）不属于本项的四个契约。
- Successor Required: `yes`（WI40 至 WI44、WI25，见各行备注）

### 研发入口的表单与详情条目

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: `pages.csv` 里研发入口的同名条目按 WI17 的裁定不另建入口，其独立可达性未验证。
- Successor Required: `yes`（WI40）

### 人员查询失败后「已应用筛选」的显示

- Classification: `watch-only residual`
- Why Not Blocking Closure: 项目选择区块在人员查询非 403 失败时提示目录不可用并丢弃负责人筛选，触发器仍显示上次选中的负责人；WI48 的闭环审计评为不阻断且当时未设承接，与四个契约无关。
- Successor Required: `no`（重开事件：所有者提出该处的显示需要调整时）

### 台账里未触碰行的行号锚点漂移

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 本计划改动 `DatasourceService.java`、表单与详情组件后，未被触碰的台账行里指向它们的行号锚点会继续漂移；本计划只更新自己触碰的 46 行的证据，并在代码定稿后数一遍新增的漂移。
- Successor Required: `yes`（WI52，与本计划同批执行并在其后重新定位）
