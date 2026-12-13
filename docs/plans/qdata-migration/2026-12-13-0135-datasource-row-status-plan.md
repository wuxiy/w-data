---
status: active
mission: qdata-migration
work-item: M4-WI47
verify: [backend, frontend, browser, ledger, docs]
---

# M4-WI47 数据源列表行内启停计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI47；`docs/design/datasource-management.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[资产入口数据源页面](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-ui/src/views/da/datasource/index.vue)。
> Related: WI18（Doris 数据源接入，已交付 `919be2e`）、WI19（普通成员真实后端套件与隔离运行器）、WI21（删除数据源前的任务引用检查）、WI48（列显隐、排序与批量选择）、WI51（新增、修改、详情与连接测试的请求响应语义）。

## Current Baseline

- 本节的行号以 `919be2e` 为准（仓库文件）或固定提交为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。每个数字都附了得出它的命令。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，其中勾选 17、未勾选 35（同式分别以 `[x]`、`[ ]` 计数）。按路线图顺序排在 WI47 之前的未勾项各被既有决定或环境挡住（`awk '/WI47/{exit} /^- \[ \] WI[0-9]+/{print NR": "$4}' docs/roadmaps/qdata-migration-roadmap.md`，共 9 行）：WI4（所有者决定预留，现阶段不接入）、WI5（原实验服务器待所有者指认）、WI9（需 qData 参考环境）、WI38 与 WI45（所有者 2026-12-07 决定随所属域的功能项再做，不作为当前的选择对象）、WI35（计划为 draft，等所有者批准契约设计与 DS 证据来源）、WI13（需 DolphinScheduler 实例，启动这类容器前须问所有者）、WI14（deps: WI9）、WI15（与 WI4 的范围重叠待所有者决定，见 `docs/logs/2026/12-07-qdata-migration.md`）。WI47 的依赖 WI18 已勾选。
- 仓库状态（2026-12-13 核对）：主检出 `main` 与 `origin/main` 同为 `919be2e`（WI18 交付），其前一笔 `2defc7a` 为 WI46；`node tools/plan-status.mjs --list` 为 15 份计划，13 份 active 且 deliveryReady，draft 的 2 份是 M3-WI35 与本计划。对照基线是 qData 1.6.11 固定提交；1.6.9 的证据不自动证明新版行为。
- qData 1.6.11 资产入口的行内启停（只读快照 `/private/tmp/wdata-qdata-v1611`，HEAD 为上述固定提交，工作区干净）：
  - 状态列 `qdata-ui/src/views/da/datasource/index.vue:211-230` 是绑定 `validFlag` 的 `el-switch`，带按行的加载状态（`:1431` 的 `statusLoadingMap`）。该列模板内没有权限指令（`sed -n '211,230p' … | grep -c hasPermi` 为 0）：开关对能看见列表的用户一律可点，权限只由后端把关。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - `handleStatusChange`（`:1608-1653`）：先弹确认（`qdata-ui/src/locales/zh-CN/da/index.js:608`），确认后调用 `editDatasourceStatus`（`qdata-ui/src/api/da/dataSource/dataSource.js:151-159`，`GET /da/dataSource/editDatasourceStatus/{id}/{status}`）；成功提示「{text}成功」（`:614`）；启用失败时弹警告框，标题「数据连接」、正文「数据连接启动失败,请查看数据库连接信息」（`:611-612`），停用失败走默认错误提示；取消或出错都把开关拨回（`:1645`）；结束后页面仍激活则刷新列表（`:1647-1651`）。研发入口 `qdata-ui/src/views/dpp/datasource/index.vue:221-240` 与 `:1800` 是同构拷贝。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 后端 `qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java:200-211` 要求 `da:dataSource:edit`；`DaDatasourceServiceImpl.java:1184-1193` 启用前先做连接测试，不通抛 `da.error.datasource.test.required`（`da-messages_zh_CN.properties:90`「当前数据源未测试通过，不能启用」），否则只更新 `valid_flag`。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- w-data 现状：
  - 列表的状态列是文字（`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx:184`）。`grep -n 'valid_flag' services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 共 8 处，写 `da_datasource.valid_flag` 的只有 `:133`（新增）与 `:177`（修改）两处，即状态只能随整表保存；控制器没有 `PATCH`（`grep -c PatchMapping …/DatasourceController.java` 为 0），`apps/web/src/lib/api/datasource.ts` 的 8 个导出函数里没有状态变更函数。
  - 既有规则：经表单启用要求 `da:dataSource:test` 并重测连接（`DatasourceService.java:125-128`、`:157-160`）；未分配的数据源仅创建者或租户超级管理员可改（`:365-369`）；已分配的要求对全部已分配项目具备查询与分配权限及项目管理员身份（`:263-273`、`:355-363`）；`da_datasource.version` 自 `005-datasource.sql:15` 起存在；配置与密文同快照读取（`:311-321`）、解密（`:303-309`）。
  - 项目访问检查的三种结果：`services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java:33-58` 的 `require` 对非成员或不存在的项目返回 404「项目不存在或无权访问」（`:44`、`:51`），对缺少项目授权的成员返回 403「没有项目操作权限」（`:54`）；`DatasourceService.checkProjects`（`:355-363`）再对不是项目管理员的成员返回 403「需要关联项目的管理员权限」。`ProjectAccess.java:19` 写明改动类调用须持有项目行锁。
  - 修改的加锁次序（`DatasourceService.java:162-171`）：事务内先读已分配的项目编号（升序），经带锁的访问检查锁住这些 `att_project` 行，再锁数据源行（`FOR UPDATE`），然后重读分配并比对版本号，不一致返回 409。`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java:133-180` 用读后暂停的竞态对 `METADATA`、`TEST`、`UPDATE` 三种操作证明“新凭据不送到旧目标、提交前发现版本变化返回 409”，`:113-131` 证明非成员在解密之前被拒。
  - 连接器失败一律脱敏：`PgDatasourceConnector.java:160-165` 返回 502「数据源连接或元数据读取失败」，`:153` 返回 503「数据源连接繁忙，请稍后重试」；`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceSecrets.java:93` 在主密钥缺失时也返回 503「数据源凭据服务不可用」；Doris 连接器把连接交给同一个策略对象（`DorisDatasourceConnector.java:25`、`:109-111`）。`services/wdata-server/src/main/java/tech/wdata/project/ApiExceptionHandler.java:13-17` 把 `ResponseStatusException` 映射为同状态码的 `Result(false, code, reason, null)`，`:19-23` 把请求体校验失败映射为 400「表单字段无效，请检查后重试」。
  - 平台权限码 7 个：list、query、add、edit、remove、test、assign（`integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/datasource-menu.sql:8-14`）。
  - 仓库内先例：项目状态是 `PATCH /wdata/projects/{id}/status`，请求体 `{ validFlag }`（`services/wdata-server/src/main/java/tech/wdata/project/ProjectController.java:81-84`、`ProjectModels.java:22`、`apps/web/src/lib/api/project.ts:104-105`）；行内组件 `apps/web/src/routes/(main)/(app)/basic/project/-components/project-status.tsx` 是受控 `Switch`（无权限或请求中禁用、失败回拨），没有确认框，并经 `onPendingChange` 让 `apps/web/src/routes/(main)/(app)/basic/project/-components/project-list.tsx` 在请求期间禁用该行的详情、编辑、成员与删除按钮（`:191`、`:201`、`:212`、`:222`）。`http.patch` 已存在（`apps/web/src/lib/http.ts:464`），`reportError` 对已提示过的错误不重复提示（`:101-107`），`Switch` 与 `AlertDialog` 在 `apps/web/src/components/ui/`，确认框做法见 `apps/web/src/components/delete-confirm-dialog.tsx`。工作台没有路由级 keep-alive（`grep -rn -i -E 'keepalive|keep-alive|KeepAlive' apps/web/src` 只命中 `http.ts:225` 的 fetch 选项），qData 的「keepalive 激活判断」没有对应物。
  - 表单里「启用」选项在无测试权限时禁用并提示「启用数据连接需要连接测试权限。」（`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx:343-347`）；编辑时密码不是必填，标签是「密码」而不带星号（`:282`）。
- 测试现状：模拟接口套件 `cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts --list` 为 13 条（2 个文件，其中 `apps/web/e2e/datasource.spec.ts` 10 条）；普通成员真实后端套件 11 条（`apps/web/e2e/datasource-permissions.spec.ts`，`--list`）；Doris 真实链路 1 条（`apps/web/e2e/datasource-doris.spec.ts`，单条超时 120 秒，见 `apps/web/playwright.doris.config.ts:34`）。依赖状态列文字的断言共 2 处（`grep -n -E "toContainText\('(停用|启用)'\)" apps/web/e2e/*.ts`）：`datasource-doris.spec.ts:261`、`datasource-permissions.spec.ts:503`。Doris 编辑表单的不可改断言（类型、数据库名禁用，密码为空）只在 `datasource-doris.spec.ts:256-258`（`grep -n -E "数据源类型 \*.*toBeDisabled" apps/web/e2e/*.ts` 只此 1 处）。后端隔离集成测试在 `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`（连接器为 Mockito 替身，`:302-327` 是现有的启用规则用例）。
- 两条真实后端套件的夹具事实：
  - 权限套件是串行、状态前后衔接的 11 条（文件头 `:38` 注明条数）。成员 M 的平台角色 A 含 list、query、add、edit、test、assign（`:53-66`），角色 B 只有 list 与 query（`:67`）。D_t 启用、分配到 P1 与 P3（`:300-315`）；D_u 停用、未分配、由管理员创建（`:316-332`）。M 在 P1 只有查询角色、在 P2 是项目管理员。用例 3 新建 M1（口令错误，Schema 为 `wi19_member`），用例 5 把它分配到 P2 又解除，用例 8 把 M 移出 P1（`:617`），用例 10 把 M1 改名（`:662`），用例 11 把 M 的平台角色换成 B（`:673`）。清理 `cleanupViaApi`（`:335`）按前缀 `wi19_e2e_`（`:49`）解除分配后删除。
  - Doris 套件以超级管理员登录，`verifyProjectScope`（`datasource-doris.spec.ts:66`）为普通成员建只有 list 与 query 的平台角色（`:90`），依次验证非成员 404、成员 403、项目管理员 200，最后撤销成员资格（`:149`）。
  - 泄漏防护的既有约定：真实口令用 `fillPasswordSafely` 填写，失败只用 `responseFailure` 构造错误，`afterEach` 用 `discardPageContentOnFailure` 丢弃页面快照（`apps/web/e2e/safe-diagnostics.ts:4-10`、`:26-34`；直接调用接口只断言状态码）。对含服务端提示的界面元素只用 `getByText('固定文案')` 定位并断言 `toBeVisible()`，不用 `toContainText`（后者失败时会把收到的整段文字写进报告）。`pnpm e2e:diagnostics` 只重放共用辅助（`apps/web/e2e/member-api.ts`、`apps/web/e2e/safe-diagnostics.ts`）与 WI17 探针的三条泄漏路径，不执行两条真实后端套件自身的失败路径。
- 基线实跑（协调者在 `919be2e` 上，2026-12-13 01:40 至 01:44）：`backend` 键 exit=0，`mvn verify` 68 项（0 失败、0 错误、跳过 2）、Doris 真实 7 项无跳过，运行器约 1.5 分钟、清理已核对；`pnpm e2e:typecheck`、模拟套件 13 项与 `pnpm e2e:diagnostics` 均 exit=0。
- 台账现状（`docs/references/qdata-1.6.11/ledgers/datasource/`）：WI47 承接 6 行，状态均为 `未实现`——`apis.csv:15`（`GET /da/dataSource/editDatasourceStatus/{id}/{status}`，`owner_ledger` 为 WI47）与 `pages.csv:55`（列表列：状态（行内开关））、`:66`（列表行内状态开关（validFlag））、`:81`（editDatasourceStatus）、`:117`（handleStatusChange，资产入口）以及 `:219`（研发入口的 handleStatusChange，备注写「当前目标无相应交互，由 WI47 承接」）；逐行状态见 `grep -n 'WI47' docs/references/qdata-1.6.11/ledgers/datasource/*.csv`。另有 `pages.csv:174`、`:185` 两行是研发入口的列表列与开关，状态 `待核对`、承接 WI40，不属于本计划。`已实现并验证` 的判定在 `/scripts/qdata-reference/ledger.mjs:457-471`：须引用 `docs/testing/` 或 `docs/logs/` 的具体行，该行含台账项目名、`1.6.11` 或固定提交与通过字样，且不含「失败」「未通过」「不通过」「未能通过」「未验证」，也不含不区分大小写的 `FAIL`（任何带 fail 的英文子串都算）。`:601-611` 要求页面里每个具名处理函数至少被一条 behavior 或 action 行的证据或备注引用。现有台账引用了 `docs/testing/2026/12-13.md` 第 14、15 行（WI18）。
- 环境事实（2026-12-13 只读核对）：Docker 29.8.2 在运行；运行器使用的镜像是 `postgres:16-alpine`、`redis:7.2.17` 与 `apache/doris:all-in-one-4.1.5`（`/scripts/isolated-doris-stack.mjs:149-153`），本地均已具备；5173 空闲，无残留锁。PATH 上的 Node 是 24.3.0，Node 22.23.5 经 `fnm exec --using=22` 取得（该前缀下 `pnpm --version` 为 12.9.1）。Admin 可运行包在 `_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`，系统 Chrome 在 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`。隔离运行器只放行 `--backend`、探针、探针加权限套件、Doris 套件四种命令（`/scripts/isolated-doris-stack.mjs:243`），后端模式按 `00[1-6]` 准备隔离库（`:280-284`）。交付工具拒绝索引里有清单外的暂存路径，或清单内路径在工作区与索引不一致（`/tools/commit-plan.mjs:106-108`）。
- 文档现状：`docs/design/feature-inventory.md:23` 仍写数据源「仅支持 PostgreSQL」，`:25` 写「SeaTunnel、Doris、AgentScope 尚未接入」，都与 WI18 交付后的现状不符。`docs/design/datasource-management.md:42` 只写了新增与修改保存为启用时重新测试连接。路线图 `## Current Baseline` 的「已实现」一句没有提到 WI18、WI19 与 WI46，「未接入」一句仍写着「SeaTunnel、Doris、AgentScope」（`sed -n '105,106p' docs/roadmaps/qdata-migration-roadmap.md`）。

## Goals

- 数据连接列表的状态列成为行内开关，PostgreSQL 与 Doris 共用一条路径：确认、请求中、成功与失败反馈、失败回拨、刷新列表，行为对照 qData 1.6.11 的 `handleStatusChange`。
- 新增服务端状态变更契约：权限、归属与项目管理员身份、启用前用已存凭据做真实连接测试、与修改相同的加锁次序和并发校验；新增与修改表单里的状态字段行为不变。
- 以隔离实例上的后端测试、模拟接口浏览器用例和真实后端浏览器用例证明上述行为，并据此更新 6 行台账、owner doc 与验证基线。

## Non-Goals

- 不改新增、修改表单与详情里的状态呈现（WI51）；不做列显隐、排序、批量选择与项目选择筛选（WI48）；不做批量删除（WI49）；不改列表接口的过滤、排序、分页（WI50）。
- 不新增权限码，不改菜单种子，不新增或改写数据库迁移；沿用 `da_datasource.valid_flag` 与 `version`。
- 不另建研发入口（所有者 2026-12-07 裁定方案甲）；研发入口的列表列与开关两行台账归 WI40。
- 不改连接器、主密钥、允许连接主机名单、跨应用身份与租户校验、删除规则；不运行 qData 原应用，不据此声称上游运行等价。
- 不复制 qData 的接口形状：用 `PATCH` 与请求体代替改变状态的 GET。

## Task Route

- Type: `app-layer design change`（新增接口契约与权限判定）加实现。
- Owner Docs: `docs/design/datasource-management.md`（本切片的行为基线）、`docs/requirements/qdata-capability-preservation.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`；先核对 `docs/context/codebase-map.md`、`apps/web/AGENTS.md`、`docs/guides/runtime-environment.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，执行阶段记 `Skill: none`，方法以仓库内先例为准（`project-status.tsx`、`project-list.tsx`、`delete-confirm-dialog.tsx`、`apps/web/e2e/member-api.ts`、`apps/web/e2e/safe-diagnostics.ts`）；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：切片处于 partially stale 与 plan-first，本计划的基线已按实时仓库核对需求、owner doc、代码地图路由与涉及代码。受保护区域只经由既有入口触达，不修改其实现：项目权限经 `ProjectAccess` 的现有调用（带锁与不带锁两种），连接器经既有 `test`，解密经 `DatasourceService` 现有的 `secretSnapshot` 与 `decrypt`（与修改时启用走同一路径，不改 `DatasourceSecrets`）。真实 Admin 会话下的权限验证由权限套件与 Doris 套件承担。若执行中发现必须修改这些受保护区域的实现，停止并按 `docs/context/ai-autonomy-policy.md` 取得人工确认。

## Infrastructure And Config Prereqs

- 一次性隔离资源：`backend` 键与 `browser` 键的两条真实栈命令都经 `/scripts/isolated-doris-stack.sh`，运行器新建唯一标识的 PostgreSQL、Redis、Doris 容器与合成账号，只绑定回环地址，结束时清理；不启动、停止或清理任何预存容器。凭据由运行器在运行时生成并经环境注入，不写入仓库、计划、日志或测试产物。
- 前置：Docker 在运行且本地已有 `postgres:16-alpine`、`redis:7.2.17`、`apache/doris:all-in-one-4.1.5` 三个镜像；JDK 17（`/usr/libexec/java_home -v 17`）与 JDK 21；仓库根的 Node 用 `fnm exec --using=22`；`apps/web` 内 `pnpm --version` 输出 `12.9.1`；`WDATA_E2E_BROWSER` 指向系统 Chrome；Admin 可运行包在默认路径；5173 空闲。各 Playwright 套件串行运行，不与 `pnpm check` 并发。
- 顺序：先跑 `backend`（其 `mvn verify` 重新生成 `services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar`），再跑 `browser` 的两条真实栈命令。
- 索引纪律：全程保持真实 Git 索引为空（不 `git add`、不暂存）。`/tools/commit-plan.mjs:106-108` 会拒绝清单外的暂存路径，以及工作区与索引不一致的清单内路径。
- 验证键绑定（仓库根执行；凡用 Node 的命令以 `fnm exec --using=22` 前缀运行）：
  - `backend`: `bash scripts/isolated-doris-stack.sh --backend`
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`
  - `browser`: 依次执行，全部 exit=0 才记 pass：`cd apps/web && pnpm e2e:typecheck`；`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`cd apps/web && pnpm e2e:diagnostics`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`
  - `ledger`: `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource`；先核对 `git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD` 为固定提交且 `status --porcelain` 为空。快照缺失或不符时停止并报告，不回退到 1.6.9 快照；不在快照内运行脚本或写入文件。
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；乱码检查按 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 用临时索引，不碰真实索引：先删除旧的 `_tmp/age-docs.index`，再执行 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs` 与 `GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`；随后以 `git diff --cached --name-only` 确认真实索引仍为空，并在输出里核对 `Scanned N docs files` 覆盖本次新增的文档（起草时为 135，比 `919be2e` 的 134 多出的 1 个就是本计划）。`docs` 键的各条命令分别执行并各自记录退出码；乱码检查没有打印扫描行就不算执行过，查明原因后重跑。

## Phase 1 — 服务端状态变更契约

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java`、`docs/design/datasource-management.md`
Skill: none

- [x] Add: `PATCH /wdata/datasources/{id}/status`，请求体 `{"validFlag":"0"|"1"}`（入参记录与 `ProjectModels.StatusInput` 同形同校验），返回 `Result<Void>`。请求体不合法时返回 400「表单字段无效，请检查后重试」；服务方法内同样校验状态值只取 `0` 或 `1`，不只依赖控制器的校验注解（与 `DatasourceService.validate` 的做法一致）。服务方法命名沿用 `ProjectService.changeStatus`。
- [x] Add: 事务之前的判定按以下顺序，任一步不通过即返回、不解密、不连接、不写入：
  - 要求 `da:dataSource:edit`，否则 403。
  - 在同一数据库快照内读取本租户未删除的数据源与其密文；不存在或属于其他租户时 404「数据源不存在或无权访问」。
  - 归属：未分配的数据源仅创建者或租户超级管理员可改（403「未分配的数据源仅允许创建者管理」）；已分配的要求对全部已分配项目具备查询与分配权限及项目管理员身份，沿用 `checkProjects` 的三种结果——非成员 404、缺项目授权的成员 403「没有项目操作权限」、不是项目管理员 403「需要关联项目的管理员权限」。这一步先于连接测试，无权者不能触发连接。
  - 目标状态与当前相同：不测试、不写入、不递增版本，按成功返回。
  - 启用：要求 `da:dataSource:test`（403），用密文解密出的密码对已保存的连接做真实连接测试；连接器或凭据服务返回的错误原样透出（脱敏后的 502、503 或 422），不写入。
  - 停用不做连接测试。
- [x] Add: 写入在事务内进行，加锁次序与 `DatasourceService.update` 相同，避免与并发的修改、项目角色变更互相等待：先读已分配的项目编号（升序）并经带锁的访问检查锁住这些 `att_project` 行；再锁数据源行；然后复核归属与管理员身份仍成立、项目分配自读取后未变、版本号未变，有变化返回 409「数据源或项目分配已变化，请刷新后重试」或对应的 403、404；最后只改 `valid_flag` 与审计字段（`update_by`、`updater_id`、`update_time`）并把 `version` 加 1，不改名称、连接配置、密文与项目关联。
- [x] Decision: 接口形状取 `PATCH …/status` 加请求体，不复制 qData 的 `GET …/editDatasourceStatus/{id}/{status}`。理由：用 GET 改变状态会被预取、缓存与日志重放；同形端点已在项目状态上使用；路线图的 WI51 条目已写明不要求复制旧版接口形状。剩余风险：台账的接口行是语义对应、形状不同，在其 note 写明。
- [x] Decision: 目标状态与当前相同时按幂等成功处理。理由：这种请求只来自重复点击或过期列表，重测连接不增加信息；备选「一律重测」会让一次已完成的启用因瞬时连接问题报错。服务端仍先做权限与归属判定。这与新增、修改表单保存为启用时一律重测的既有规则并存，owner doc 须把两者写清楚。
- [x] Proof: 在 `DatasourceServicePostgresTest` 增加用例（连接器为替身，沿用 `status`、`sample`、`principal`、`ciphertext` 等既有辅助），每条断言 HTTP 状态码与库内状态：
  - 无 `test` 权限启用 → 403，连接器未被调用。
  - 启用时连接不通（替身抛 502）→ 502，`valid_flag` 仍为 `0`，`version` 未变。
  - 启用成功 → `valid_flag` 为 `1`，`version` 加 1，连接器收到的密码等于创建时输入的密码（证明用的是库内密文的解密结果）。
  - 停用成功 → `valid_flag` 为 `0`，`version` 加 1，连接器未被调用。
  - 他人未分配的数据源：启用与停用均 403，超级管理员可以停用。
  - 已分配到操作者不是成员的项目 → 404；已分配到操作者只有查询角色的项目 → 403；两种情形下启用时连接器都未被调用。
  - 其他租户 → 404。
  - 连接测试期间版本号被改 → 409，状态未变。
  - 连接测试期间项目管理员身份被收回 → 403，状态未变。
  - 目标状态与当前相同 → 成功，连接器未被调用，`version` 未变。
  - 启用与停用后名称、连接配置、密文字节与项目关联均与操作前相同。
  - 以上启用、停用、权限与归属各至少有一条用例的数据源是 Doris 类型，启用时分派到 Doris 连接器，连接不通时不写入。
- [x] Proof: 在 `DatasourceSnapshotPostgresTest` 把状态变更纳入两处既有证明：`runRotationRace` 增加状态变更的操作（从停用启用：连接测试用的是读取时的旧目标与旧口令，随后返回 409；从启用停用：不做网络操作，返回 409）；`nonMemberIsRejectedBeforeCredentialDecryption` 增加状态变更（404，且没有发生解密）。
- [x] Proof: 请求体不是 `0` 或 `1` 时返回 400（经控制器的校验与直接调用服务方法两种途径各验证一次）。

Exit Criteria:

- [x] 上述用例在 `backend` 键下真实运行并通过，无跳过冒充通过；`mvn verify` 的总数与跳过数如实记录，跳过的只能是需要 DolphinScheduler 实例的 2 项。
- [x] `docs/design/datasource-management.md` 写入状态变更契约（现在时），与实现逐条一致，并区分两种规则：新增与修改保存为启用时一律重新测试连接；行内状态变更只在从停用变为启用时用已存凭据测试，目标状态与当前相同时不测试也不写入。
- [x] `docs/logs/`：本阶段的决定随 Phase 3 的日志条目一并记录，不单独写入。

## Phase 2 — 工作台行内开关与模拟接口回归

Targets: `apps/web/src/lib/api/datasource.ts`、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx`、新增的 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-status.tsx`、`apps/web/e2e/datasource-fixture.ts`、`apps/web/e2e/datasource.spec.ts`
Skill: none

- [x] Add: `changeDataSourceStatus(id, validFlag)`，经 `http.patch` 调用 `/wdata/datasources/{id}/status`，请求选项含 `handleForbiddenLocally` 与 `silent`（反馈由行内组件自己呈现，403 不交给全局处理）。
- [x] Add: 行内组件 `DataSourceStatus`（做法参照 `project-status.tsx`）：受控 `Switch`，可访问名称为「{数据源名称}状态」；没有 `da:dataSource:edit` 时禁用但仍显示状态；请求进行中该行禁用并显示目标状态，其他行不受影响。
- [x] Add: 交互流程对照 qData 的 `handleStatusChange`：
  - 点击开关先弹确认框（`AlertDialog`），标题「启用数据连接」或「停用数据连接」，正文「确认要启用数据连接“{名称}”吗？」或「确认要停用数据连接“{名称}”吗？」，按钮「取消」与「启用」或「停用」。确认前开关保持原状态，取消不发请求；点击确认后确认框立即关闭，请求随后的进行、成功与失败都由行内开关与提示条表达（不像 `DeleteConfirmDialog` 那样把对话框留到请求结束）。
  - 确认后发出请求；成功时提示「数据连接已启用」或「数据连接已停用」，并使 `['datasources']` 查询失效以刷新列表。
  - 失败时开关回到原状态，同样刷新列表。停用失败用错误提示显示服务端业务提示（经 `reportError`，缺省「状态修改失败」）。启用失败按服务端状态码区分：502、503、422（连接测试未通过或凭据服务不可用）弹警告框，标题「数据连接」，正文先写「数据连接启动失败，请查看数据库连接信息」，服务端提示另起一段附在后面，按钮「确定」；其余状态码与停用失败相同。
- [x] Add: 请求进行中，列表禁用该行的「测试连接」「编辑」「删除」按钮（做法参照 `project-list.tsx` 的 `onPendingChange`），「详情」与「表结构」保持可用。成功与失败的提示经逐次 `mutate` 的回调发出，组件卸载后不再弹提示。
- [x] Decision: 确认框出现期间开关保持原状态（qData 是先拨过去、取消再拨回）。理由：结果等价而少一次闪动，与 `DeleteConfirmDialog` 的做法一致。
- [x] Decision: 启用失败的提示按服务端状态码区分，不照搬 qData「凡启用失败都提示查看连接信息」。理由：目标服务端能给出准确的业务原因（归属、权限、并发冲突），把「查看数据库连接信息」用于这些原因会误导；连接不通时仍使用 qData 的原文。
- [x] Decision: 有修改权限而没有测试权限时，点击启用只以提示条显示「启用数据连接需要连接测试权限。」，不弹确认框、不发请求；停用仍可操作。理由：与表单禁用「启用」选项的既有规则一致；qData 没有独立的测试权限，无对应行为。备选「照常发请求由服务端拒绝」会让用户确认之后才看到权限错误。服务端的判定不依赖这一点。
- [x] Fix: 列表的状态列由文字改为该组件（替换 `datasource-list.tsx:184` 的文字单元）。
- [x] Add: 模拟夹具 `installFixture` 增加状态变更路由 `PATCH /api/wdata/datasources/{id}/status`，记录请求的方法、路径与请求体，支持成功、被拒（可配置状态码与业务提示）与挂起三种模式，成功后列表返回更新后的 `validFlag`；另支持指定权限集合与两行数据（PostgreSQL 与 Doris 各一行）。
- [x] Proof: 在 `datasource.spec.ts` 增加用例，每条断言请求的方法、路径、请求体与界面状态：
  - 启用：确认后确认框立即关闭，发出一次 `PATCH`，请求体为 `{"validFlag":"1"}`，出现成功提示，列表请求次数加 1，开关为选中。
  - 取消：没有请求，开关与提示都不变。
  - 停用：请求体为 `{"validFlag":"0"}`，成功提示，开关为未选中。
  - 停用被拒（403 并带业务提示）：开关回到选中，出现含该业务提示的错误提示，没有成功提示。
  - 启用时连接不通（502）：出现上述警告框（固定文案与服务端提示各断言一次），关闭后开关为未选中。
  - 启用被拒（403 并带业务提示）：出现含该业务提示的错误提示，不弹警告框，开关回到未选中。
  - 请求挂起：该行开关禁用并显示目标状态，该行的测试连接、编辑、删除按钮禁用，另一行的开关与按钮可用；放行后恢复。
  - 没有修改权限：开关可见且禁用（`toBeDisabled`）；以 `{ force: true }` 点击后没有确认框也没有请求（禁用的控件用普通点击只会等到超时）。
  - 有修改权限、没有测试权限：点击启用只出现权限提示，没有确认框与请求；停用可用。
  - PostgreSQL 与 Doris 两类行走同一条路径（夹具按类型各出一行，至少各覆盖一次停用与启用）。
- [x] Proof: `pnpm e2e:typecheck` 通过；`frontend` 键通过；模拟套件以 `--list` 与实际运行核对条数并记录。

Exit Criteria:

- [x] 模拟套件全部通过，新增用例数与总条数记入测试记录；成功、取消、被拒、连接不通、请求中与权限不足六种界面状态都有断言。
- [x] `apps/web/AGENTS.md` 无需更新时写明 `No owner-doc update required`（没有新增目录或套件）。
- [x] `docs/logs/`：本阶段的决定随 Phase 3 的日志条目一并记录，不单独写入。

## Phase 3 — 真实后端验证、台账与文档

Targets: `apps/web/e2e/datasource-permissions.spec.ts`、`apps/web/e2e/datasource-doris.spec.ts`、`apps/web/playwright.doris.config.ts`、执行当日的测试记录与日志文件（见下方两项 Add 的说明）、`docs/logs/index.md`、`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、`docs/design/datasource-management.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`、`docs/roadmaps/qdata-migration-roadmap.md`
Skill: none

- [x] Add: 权限套件保持串行、状态前后衔接，仍沿用 `member-api.ts` 的接口辅助与 `afterEach` 的失败处理，准备与清理仍经接口、以管理员身份进行。按下列次序插入新用例并顺延编号、更新文件头 `:38` 的条数说明（共 15 条）：
  - 用例 2 增加：各行的状态开关可见，D_t 的为选中、D_u 的为未选中。
  - 用例 3 把 `:503` 对行内「停用」文字的断言改为开关状态断言（未选中）。
  - 新用例（排在原用例 8 之前，此时 M 仍是 P1 的成员但只有查询角色）：D_t 行内停用 → 确认「停用」→ 请求返回 403 → 开关回到选中，出现「没有项目操作权限」；成员直接调用同一请求也是 403。
  - 原用例 8（把 M 移出 P1）增加：此后成员直接调用 D_t 的停用请求返回 404。
  - 新用例（排在原用例 9 之后）：D_u 初始为停用，行内点击开关即请求启用 → 返回 403 → 开关保持未选中，出现「未分配的数据源仅允许创建者管理」；成员直接调用停用请求同样 403。
  - 新用例（排在原用例 10 之后，M1 已改名为 `state.m1Renamed`）：M1 的口令是错误的，行内启用 → 确认「启用」→ 服务端真实连接不通 → 出现启用失败警告框（只以 `getByText` 断言固定文案）→ 关闭后开关为未选中；列表接口里它的 `validFlag` 仍为 `0`。
  - 新用例（接上一条）：经编辑把 M1 的口令改为正确值——密码框用 `getByLabel('密码', { exact: true })` 与 `fillPasswordSafely` 填写，状态保持停用后保存（不触发连接测试）→ 行内启用成功（请求体 `{"validFlag":"1"}`、200、开关选中）→ 行内停用成功（`{"validFlag":"0"}`、200、开关未选中）。
  - 原用例 11（平台权限收回为只读，仍为最后一条）增加：各行的开关均禁用（`toBeDisabled`，以 `{ force: true }` 点击后没有确认框）；成员直接调用 M1 的状态接口返回 403。
  - 两条真实后端套件里，凡是界面上显示的服务端提示只用 `getByText('固定文案')` 定位并断言 `toBeVisible()`，不对含服务端提示的元素用 `toContainText`；直接调用接口只断言状态码；真实口令一律经 `fillPasswordSafely` 填写。
- [x] Add: Doris 真实链路用例保留 `:253-260` 经编辑表单停用的步骤与其中的不可改断言（类型、数据库名禁用，密码为空），只把 `:261` 的文字断言换成开关状态（未选中），其后的 `schemas` 接口 404 断言不变；在此基础上增加：
  - `verifyProjectScope` 里，另建一个含 list、query、edit、test、assign 的平台角色（菜单编号 `900000000000000019`、`900000000000000020`、`900000000000000022`、`900000000000000024`、`900000000000000025`；项目检查会先校验平台级的查询与分配权限，缺 assign 时项目管理员也会被拒），并把创建普通成员时的角色换成它；原来的只读角色照旧创建并保留，供最后的界面断言使用。成员资格与 `schemas` 接口的四步断言不变。在授予项目管理员角色并确认 `schemas` 接口 200 之后、撤销成员资格之前，以成员身份直接调用状态接口：停用 200，此时 `schemas` 接口 404；启用 200（服务端以成员身份真实连接 Doris），`schemas` 接口恢复 200。此前的非成员阶段补一次停用调用（404）、仅有成员资格的阶段补一次（403）；撤销成员资格之后补一次（404）。
  - 管理员经行内开关：Doris 行启用（选中，`schemas` 接口 200）→ 停用（未选中，404）→ 再启用（选中）；PostgreSQL 行停用再启用。
  - 经接口新建一条口令错误的停用 Doris 数据源（用户名不同于正确的那条，以满足 `006-doris-datasource.sql:6-9` 的连接唯一索引；名称不与筛选用例里的名称重叠），放在筛选断言之后并刷新页面再操作：成员（有 edit、test 与 assign，但不是创建者）直接调用启用 → 403；管理员在界面上点开关启用 → 出现启用失败警告框（只断言固定文案）→ 关闭后开关为未选中，接口确认 `validFlag` 仍为 `0`。
  - 最后把成员的平台角色换回只读角色，在同一个页面上先清空本地与会话存储（或经界面退出管理员），再以成员身份经界面登录：PostgreSQL 与 Doris 两行的开关都可见且禁用（`toBeDisabled`，以 `{ force: true }` 点击后没有确认框）。
  - 用例标题同步；单条超时按实际耗时调整（`apps/web/playwright.doris.config.ts:34`），调整后的数值写进测试记录。
- [x] Add: 测试记录写入执行当日的 docs/testing/YYYY/MM-DD.md（起草日即 docs/testing/2026/12-13.md）。写入已存在的 `docs/testing/2026/12-13.md` 时只追加在文件末尾，不改既有行——WI18 的台账行引用了本文件第 14、15 行的行号。内容写明日期、环境、场景、观察与预期、是否需要跟进，以及各套件的实际条数与退出码。供台账引用的证据行须满足 `/scripts/qdata-reference/ledger.mjs:457-471`：含台账项目名（`列表列：状态（行内开关）`、`列表行内状态开关（validFlag）`、`editDatasourceStatus`、`handleStatusChange`、`GET /da/dataSource/editDatasourceStatus/{id}/{status}`）、`1.6.11` 或固定提交与通过字样，并且该行不含「失败」「未通过」「不通过」「未能通过」「未验证」，也不含任何带 fail 的英文（例如写「连接不通时拒绝启用」而不写「启用失败」）。证据须与该行声明的行为相称：区分浏览器证据与接口证据、PostgreSQL 与 Doris，不把接口证据写成浏览器证据。
- [x] Add: 更新 WI47 承接的 6 行台账：状态、目标落点、目标证据（代码位置与测试记录的最终行号，写法参照 `types.csv` 第 6、16 行）与说明。接口行注明语义对应、形状有意不同，并清空 `owner_ledger`；`pages.csv:117` 与 `:219` 的 `handleStatusChange` 行注明工作台没有路由级 keep-alive、激活判断无对应物，`:219` 另注明研发入口不另建、交互由资产入口的同名实现承担，不声称研发入口独立可达或上游运行等价（与 `pages.csv:121`、`:211`、`:212` 的写法一致）；改写这两行的 note 时保留 `handleStatusChange` 一词。运行 `--write` 重新生成总览统计块，再运行 `ledger` 键。台账行写完后若测试记录再有改动，复核行号。
- [x] Fix: `docs/design/feature-inventory.md:23` 仍写「仅支持 PostgreSQL」、`:25` 仍写「SeaTunnel、Doris、AgentScope 尚未接入」，都与 WI18 交付后的现状不符；本计划更新这两行（数据源支持 PostgreSQL 与 Doris、含行内启停；尚未接入的是 SeaTunnel、AgentScope 以及面向同步与物化的 Doris 写入链路）。
- [x] Add: owner doc 与基线同步（现在时）：`docs/design/datasource-management.md` 的范围与配置权限两节体现行内启停（Phase 1 写入的契约在此复核）；`docs/design/app-overview.md` 的数据连接页面说明补行内启停；`docs/context/project-context.md` 验证命令表里三条套件的条数与说明；`docs/context/codebase-map.md` 的 Tests 行、涉及文件的核实日期，以及把新增组件与两条真实后端套件的断言约定补进脆弱文件一行的说明；`docs/guides/runtime-environment.md` 仅在命令或前置变化时更新，否则写明无需更新。
- [x] Add: 日志写入执行当日的带路线图后缀的文件 docs/logs/YYYY/MM-DD-qdata-migration.md（起草日即 docs/logs/2026/12-13-qdata-migration.md，依据 `docs/guides/application-development-workflow.md` 的 Project Bindings），并在 `docs/logs/index.md` 加索引行；不改也无视同日无后缀文件里别的协调者记下的 WI18 决定。内容为本计划的 AI 决定（接口形状、幂等、确认期间保持原状态、按状态码区分启用失败提示、无测试权限时的提示）、重复或返工、记录评估（是否需要 bug note 与 durable lesson，否定结论也要写）与验证状态一行；计划进度与验证细节不重复写入。
- [x] Fix（协调者在载荷快照前完成；执行者不改路线图文件、不勾这一项）: `docs/roadmaps/qdata-migration-roadmap.md` 的 `## Current Baseline` 按现状更正三处——「已实现」补上 WI18、WI19、WI46 与本项；其后的「注」里经 AGE 闭环的清单改为 WI3、WI6、WI8、WI17、WI18、WI19、WI39、WI46 与本项（前 8 项即 `node tools/plan-status.mjs --list` 里 deliveryReady 为 true 的 8 项，本项在闭环之后计入）；「未接入」改为 SeaTunnel、AgentScope 以及面向同步与物化的 Doris 写入链路。协调者完成更正后勾选本项，并在 `--snapshot` 之前重跑 `docs` 键，使纳入载荷的路线图文件受文档检查覆盖。
- [x] Proof: 依次运行 `backend`、`frontend`、`browser`、`ledger`、`docs` 五个键并记录退出码、各套件实际条数、后端总数与跳过数；运行 `node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md`，要求 `receipt integrity: PASS`（此时尚无验证回执与闭环回执，“not delivery-ready”的各行属预期）。`pnpm e2e:diagnostics` 属于 `browser` 键，它守住的是共用辅助与探针；两条真实后端套件自身的失败路径靠上面的断言约定、`afterEach` 与只断言状态码来守，测试记录如实写明这一范围。

Exit Criteria:

- [x] PostgreSQL 与 Doris 在真实隔离实例上的行内启停与启用时的连接验证都有浏览器证据（管理员经开关停用与启用，口令错误的启用被拒并回拨）。权限方面：只读成员的开关禁用在两类数据源上都有浏览器证据；成员被拒后的回拨在 PostgreSQL 上有浏览器证据（归属与项目授权两类）；Doris 的归属与项目授权拒绝另有真实后端的接口证据（非成员 404、仅有成员资格 403、项目管理员 200、撤销后 404）。模拟套件覆盖交互反馈；没有用跳过或模拟结果代替真实链路。
- [x] 6 行台账、owner doc、验证基线与测试记录相互一致；`ledger` 键通过。
- [x] `docs/logs/` 已按决定条目更新，记录评估已写。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验：审计者须不同于执行者与草案评审者，由协调者派发，配对回执写入 `## Closure`。它不设复选框——计划正文的复选框计入载荷摘要，而审计只能在快照与验证之后进行。

## Execution

- Executor: s-wi47-exec-01
- Owner-doc checks: `apps/web/AGENTS.md` — No owner-doc update required（未新增目录或套件）；`docs/guides/runtime-environment.md` — 无需更新（命令与前置均未变化）；`apps/web/playwright.doris.config.ts` 单条超时保持 120000 ms（实测耗时 23.9s）。
- 协调者更正（2026-12-13，写入验证回执之前）：Phase 3 的退出标准原有第四个复选框「独立闭环审计…完成」，执行者按计划留空。计划正文的复选框计入载荷摘要，而审计只能在快照与验证之后进行，届时再勾会改变摘要、使验证与审计回执里的哈希失效；因此把它改为阶段末尾的说明文字，审计要求本身不变，仍由 `## Closure` 的配对回执证明。这是起草时的结构疏漏，不涉及范围与验收标准。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi47-2026-12-13-0135-datasource-row-status-plan-1-f2bea629 to s-wi47-review-01
- 2026-12-13：iteration 1，共识 fail #review-wi47-2026-12-13-0135-datasource-row-status-plan-1-f2bea629
  独立评审（只读）结论 needs revision：P0 两项——基线把 `pages.csv:219` 写成待核对、归 WI40，实际为未实现、由 WI47 承接（WI47 共承接 6 行）；Phase 3 的真实后端场景按原文不可执行（D_u 初始为停用，行内只能触发启用；D_t 在成员被移出 P1 之后返回 404 而非 403；没有写明在串行用例里的插入位置）。P1 三项——Phase 1 的写入事务没有按修改的次序先锁项目行再锁数据源行，也没有把状态变更纳入快照并发测试；Phase 3 的退出标准声称了没有对应证明步骤的 Doris 权限与归属拒绝的浏览器证据，且替换 `datasource-doris.spec.ts:253-261` 会删掉 WI18 的 Doris 编辑表单断言；真实后端用例有泄漏缺口（真实口令须用 `fillPasswordSafely`，含服务端提示的警告框不能用 `toContainText` 断言，`pnpm e2e:diagnostics` 只覆盖共用辅助与探针）。P2 三项、P3 一项——Phase 2 的界面状态（确认框在确认后立即关闭、请求中的行是否禁用操作按钮、401 与卸载后的提示）、owner doc 的两处一致性（`feature-inventory.md:25`、`datasource-management.md:42` 对 PATCH 的说明）、前置与检查脚本的几处不准确（`postgres:16-alpine`、禁用字样含「不通过」与不区分大小写的 `FAIL`、乱码检查用临时索引）。
  协调者修订：逐项复核属实后全部采纳。基线改为 6 行并写明 `pages.csv:219` 的处置；Phase 3 写明权限套件的串行插入位置（D_t 的 403 排在移出 P1 之前，D_u 的行内操作是启用、停用只走接口，M1 的场景排在改名之后，权限收回仍为最后一条）；Phase 1 写明加锁次序、三种访问检查结果、服务内的状态值校验，并把状态变更加入快照并发测试；Doris 套件保留 `:253-260` 的编辑表单断言，增加成员经接口的状态变更与只读成员的界面断言，退出标准按实际证据面改写；写明 `fillPasswordSafely`、`getByText` 断言与泄漏回归的真实覆盖范围；补齐 Phase 2 的三项界面状态、两处 owner doc、三处前置更正。另补入协调者在 `919be2e` 上实跑验证键得到的事实，以及评审未提及但核对中发现的两处：路线图 `## Current Baseline` 的陈旧句子（列为协调者在快照前完成的一项），`commit-plan.mjs` 对暂存状态的拒绝（写入索引纪律）。
  派发经过：首轮派发后宿主机在 01:46 前后被休眠，评审者三次在写最终报告时连接中断，09:28 机器唤醒后同一评审者凭已有上下文交出上述报告；期间协调者只在基线上实跑了验证键，没有改动计划的范围。
- dispatch review #review-wi47-2026-12-13-0135-datasource-row-status-plan-2-08663799 to s-wi47-review-01
- 2026-12-13：iteration 2，共识 fail #review-wi47-2026-12-13-0135-datasource-row-status-plan-2-08663799
  独立评审（只读，同一评审者第 2 轮）结论 needs revision：第 1 轮的 9 项里 8 项确认解决，第 4 项部分解决；新发现 3 项。P0 一项——修订时给 Doris 套件的普通成员新建的「操作员」平台角色只有 list、query、edit、test，漏了 assign；项目检查先校验平台级的查询与分配权限，项目管理员经状态接口的 200 断言会全部变成 403。P2 一项——路线图 `## Current Baseline` 的更正项漏了紧随其后的「注」（经 AGE 闭环的清单同样陈旧），也没有写明协调者在快照前完成更正、勾选该项并重跑 `docs` 键。P3 一项——禁用的开关要用 `{ force: true }` 点击才能断言点击无效，切换成员登录前先清空存储，`pages.csv:219` 的备注补「不声称研发入口独立可达或上游运行等价」，两处多余的右括号。
  协调者修订：三项全部采纳。操作员角色补上 assign 并写明五个菜单编号与缘由；协调者项改为更正三处（含「注」里的闭环清单，取 `plan-status --list` 里 deliveryReady 为 true 的 8 项），写明协调者完成更正后勾选该项并在快照前重跑 `docs` 键；补上强制点击、清空存储、`pages.csv:219` 的备注措辞（与第 121、211、212 行一致），改正两处括号。
- dispatch review #review-wi47-2026-12-13-0135-datasource-row-status-plan-3-5c1c463a to s-wi47-review-01
- 2026-12-13：iteration 3，共识 passes draft review #review-wi47-2026-12-13-0135-datasource-row-status-plan-3-5c1c463a
  独立评审（只读，同一评审者第 3 轮，窄范围）结论 passes draft review：第 2 轮的 3 项均已核实解决，没有新发现；新补的事实（五个菜单编号与权限码的对应、deliveryReady 为 true 的 8 项、台账第 121、211、212 行的措辞）逐项核对无误。残余风险四项：Doris 套件的单条超时可能在执行中需要调整（计划已写明按实际耗时调整并记录）；`pnpm e2e:diagnostics` 只覆盖共用辅助与探针，两条真实后端套件的泄漏防护靠执行时遵守断言约定、并由闭环审计核实；协调者须在快照前完成路线图概览的更正、勾选该项并重跑 `docs` 键；没有运行 qData 参考环境，上游运行等价与研发入口独立可达保持未声称。

## Verification

- payload a276419e20d5a5addf8136af85c5962c353dae1595a969cbc49937b23ec4f8e1 base=919be2e48754e6e6551b98ca8084afe847f252d3 paths=["apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-status.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-13-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java"]
- payload 4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a base=919be2e48754e6e6551b98ca8084afe847f252d3 paths=["apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-permissions.spec.ts","apps/web/e2e/datasource.spec.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-status.tsx","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-13-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java"]
- pass backend wi47coord exit=0 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a
- pass frontend wi47coord exit=0 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a
- pass browser wi47coord exit=0 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a
- pass ledger wi47coord exit=0 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a
- pass docs wi47coord exit=0 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a

## Closure

- dispatch audit #audit-wi47-2026-12-13-0135-datasource-row-status-plan-1-5c72b67d to s-wi47-audit-01
- accepted #audit-wi47-2026-12-13-0135-datasource-row-status-plan-1-5c72b67d: independent audit verified PG/Doris status contract, UI/E2E leak rules, 6 ledger rows, owner docs, and full 5-key rerun (backend 74/2 skipped + 7 live Doris, frontend 21/196, mock 20, diagnostics PASS, permissions 9/9+15, Doris 1, ledger PASS, docs 136/0 garbled); 0 P0/P1, 2 P2 minors routed to WI48/WI51 payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a ownership=whole-files
- accepted #audit-wi47-2026-12-13-0135-datasource-row-status-plan-1-5c72b67d: 更正上一行的承接方：两项 P2 分别为（1）数据源台账未被本次触碰的行里约 70 处代码行号锚点因本次改动漂移，由 WI52 承接；（2）scripts/verify-e2e-under-load.sh 仍预期模拟套件 13 项而实际为 20 项，由 WI48 承接；上一行写的 WI51 为笔误，其余结论不变。payload=4e699ec148da69b87cae908d8236f2c22f678ba70aaef43418668477eabf397a ownership=whole-files

## Deferred But Adjudicated

### 研发入口的列表列与开关

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 所有者 2026-12-07 裁定不另建研发入口（方案甲）；研发入口的列表列与开关两行台账（`pages.csv:174`、`:185`）状态为 `待核对`、承接 WI40，本计划不改。研发入口的 `handleStatusChange` 行（`:219`）由 WI47 承接，在 Phase 3 随本计划处置。
- Successor Required: `no`（那两行的逐项对照由 WI40 承接；重开事件：所有者改变入口裁定）

### qData 的「keepalive 激活判断」

- Classification: `watch-only residual`
- Why Not Blocking Closure: 工作台没有路由级 keep-alive，离开页面即卸载组件，请求完成后对已卸载组件的本地状态更新不产生界面影响；列表刷新经查询失效完成，不依赖页面是否激活。
- Successor Required: `no`（重开事件：工作台引入路由级 keep-alive 或多页签缓存）

### 列显隐、排序、批量选择与批量删除

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 分别由 WI48、WI49 承接，路线图已立工作项。
- Successor Required: `yes`（WI48、WI49）

### 新增与修改表单里的状态字段

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 表单的状态字段与请求响应语义由 WI51 逐项核对；本计划保持其行为不变，既有套件里经表单停用的断言原样保留并由本次回归覆盖。
- Successor Required: `yes`（WI51）
