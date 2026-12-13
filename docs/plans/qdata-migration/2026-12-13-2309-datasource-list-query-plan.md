---
status: active
mission: qdata-migration
work-item: M4-WI50
verify: [backend, frontend, browser, ledger, docs]
---

# M4-WI50 数据源列表接口过滤、排序与分页条件对齐计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI50；`docs/design/datasource-management.md`；`docs/requirements/qdata-capability-preservation.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[数据源列表接口](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/dal/mapper/datasource/DaDatasourceMapper.java#L47)。
> Related: WI48（数据源列表交互与项目选择筛选，已交付 `badc02e`，已交付 `sort=createTime,asc|desc`）、WI49（数据源批量删除契约与关联保护，数据删除先问再做，待所有者批准）、WI51（新增、修改、详情与连接测试的请求响应语义）、WI52（跨领域分类复核与未触碰台账行锚点修复）。

## Current Baseline

- 本节的行号以 `aa3599c` 为准（仓库文件）或固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，勾选 19、未勾选 33。按路线图顺序排在 WI50 之前仍未勾的 10 项（`awk '/WI50/{exit} /^- \[ \] WI[0-9]+/{print NR": "$4}' docs/roadmaps/qdata-migration-roadmap.md`）是 WI4、WI5、WI9、WI38、WI45、WI35、WI13、WI14、WI15 与 WI49（其中 WI49 涉及数据删除，须先取得所有者批准）。WI50 的依赖 WI18 已勾选。
- 仓库状态（2026-12-13 核对）：主检出 `main` 与 `origin/main` 同为 `aa3599c`，工作区干净；`fnm exec --using=22 node tools/plan-status.mjs --list` 在起草本计划前为 16 份计划（15 份 active 且 deliveryReady，draft 1 份为 M3-WI35），起草本计划后为 17 份（active 15、draft 2）。`git ls-files docs | wc -l` 为 180（其中 `check-docs-garbled.mjs --blocking` 扫描文本扩展名文件为 138，加上本计划后为 139）。
- qData 1.6.11 `GET /da/dataSource/list` 现状（只读快照 `/private/tmp/wdata-qdata-v1611`，`git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD` 为固定提交，`status --porcelain` 为空）：
  - 入口：`qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java:84-90` 经 `DaDatasourceServiceImpl#getDaDatasourcePage`（`:245-248`）直接委派给 `DaDatasourceMapper#selectPage`（`:47-68`）；权限为 `da:dataSource:list`，无租户或数据权限拦截（`grep -rn "TenantLine\|tenant" qdata-framework/qdata-mybatis/src qdata-module-da/qdata-module-da-biz/src` 为 0 命中），仅由 `@TableLogic` 过滤 `del_flag = 0`。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 11 个过滤条件（`DaDatasourceMapper.java:53-63`、`DaDatasourcePageReqVO.java:40-86` 及继承自 `qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/core/domain/BaseEntity.java:74` 的 `createTime`）：`datasourceName`（`likeIfPresent`，无通配符转义）、`datasourceType`（按逗号拆 `inIfPresent`）、`datasourceConfig`（整段 JSON 字符串 `eqIfPresent`，无 JSON 属性提取）、`ip`（`eqIfPresent`）、`port`（`eqIfPresent`）、`listCount`（`eqIfPresent`，DDL 标注「预留」，`grep -rn -E "setListCount\(|setSyncCount\(|setDataSize\(" qdata-module-da` 为 0 命中）、`syncCount`（`eqIfPresent`，同上）、`dataSize`（`eqIfPresent`，同上）、`description`（`eqIfPresent`）、`createTime`（单点精确等值 `eqIfPresent`，非日期范围）、`idList`（`inIfPresent`）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 3 个可排序列（`DaDatasourceMapper.java:49`）：白名单 `id`、`create_time`、`update_time`；`LambdaQueryWrapperX#orderBy`（`:146-211`）支持逗号分隔多列排序，`orderByColumn` 为空时不拼 `ORDER BY`（服务端无默认排序）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 分页（`PageParam.java:41-60`、`BaseMapperX.java:63-79`、`MybatisPlusConfig.java:66`）：`pageNum`（默认 1）、`pageSize`（默认 120，虽标 `@Max(100)` 但控制器入参未标 `@Valid` 且 MyBatis-Plus 分页插件 `setMaxLimit(-1L)`；`-1` 表示不分页全量返回）。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
  - 前端实际发送情况：`grep -rl -w "listDaDatasource" qdata-ui/src` 共 11 个文件（2 个 API 定义文件 + 9 个调用方），实际发送的仅 `pageNum`、`pageSize`、`datasourceName`、`datasourceType`（部分调用方传逗号分隔多值）、`orderByColumn`、`isAsc`（另有 `projectCode`/`projectId`/`validFlag` 在 `/list` 后端不生效）；资产页 `qdata-ui/src/views/da/datasource/index.vue:29-76` 搜索区仅渲染名称输入与类型单选下拉；`datasourceConfig`、`ip`、`port`、`listCount`、`syncCount`、`dataSize`、`description`、`createTime`、`idList` 在全仓 UI 调用方中均无非空值发送。<!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- w-data 现状：
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java:34-42` 的 `GET /wdata/datasources` 当前接收 `name`、`datasourceType`、`page`（默认 1）、`size`（默认 10）、`sort`。
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java:35,89-123` 当前校验 `page >= 1`、`1 <= size <= 100`、`page * size <= 1_000_000`、`name.length() <= 128` 与 `sort` 白名单（仅 `createTime,asc`、`createTime,desc`，缺省为 `createTime,desc`）；`name` 使用转义后的 `ILIKE`；`datasourceType` 仅接受单个值 `PostgreSQL` 或 `Doris`（`!type.isEmpty()` 时即校验，纯空白 `" "` 返回 400）；写入 `da_datasource` 时 `ip` 禁止空白并转小写保存，`description` 原样保存不 `trim()`（`:482,486,493-495,506,509`）。`ApiExceptionHandler.java:12-24` 仅处理 `ResponseStatusException` 与 `MethodArgumentNotValidException`，不处理 `MethodArgumentTypeMismatchException`。
  - 表结构 `services/wdata-server/src/main/resources/db/migration/005-datasource.sql` 与 `006-doris-datasource.sql`：`da_datasource` 含 `id`（BIGINT）、`tenant_id`、`datasource_name`（VARCHAR 128）、`datasource_type`（CHECK `PostgreSQL`/`Doris`）、`datasource_config`（JSONB，键恰为 `dbname`/`sid`/`username`/`sslMode`，密码独立存于 `wdata_datasource_secret`）、`ip`（VARCHAR 253，唯一索引按 `lower(ip)`）、`port`（INTEGER `1..65535`）、`list_count`/`sync_count`/`data_size`（BIGINT DEFAULT 0，`grep -rn -i -E "list_count|sync_count|data_size|listCount|syncCount|dataSize" services/wdata-server/src/main` 仅命中 `005-datasource.sql:10-12`，主代码零读写、`Datasource` 响应不返回）、`description`（VARCHAR 512）、`create_time`/`update_time`（TIMESTAMPTZ）、`del_flag`（`'0'`/`'1'`）。Doris 另有约束 `dbname = sid`。
  - 前端 `apps/web/src/lib/api/datasource.ts:58` 是工作台内 `/wdata/datasources` 的唯一调用方（`grep -rn -E "/wdata/datasources" apps/web/src` 仅命中该文件）；列表页 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx` 仅传 `page`、`size`、`name`、`datasourceType`、`sort`。
  - 既有测试：`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java:716-758` 的 `listRejectsInvalidSortValuesViaServiceAndController` 当前把 `"id,desc"` 和 `"updateTime,asc"` 列为非法排序值（WI50 扩展白名单后需相应更新）；模拟套件 `playwright.datasource.config.ts` 共 35 项（`pnpm exec playwright test -c playwright.datasource.config.ts --list`：`apps/web/e2e/datasource.spec.ts` 32 项 + `apps/web/e2e/datasource-null-compat.probe.ts` 3 项；`grep -c "expect.poll(lastQuery)" apps/web/e2e/datasource.spec.ts` 为 16 处）；真实后端权限套件 `apps/web/e2e/datasource-permissions.spec.ts` 有 16 项（`grep -c -E "^\s*test\("`，用例 15 后 `member` 仅具 `roleB` 读权限，用例 16 在 `:932-950` 验证 `sort=createTime,asc|desc` 与非法排序 400）；Doris 套件 `apps/web/e2e/datasource-doris.spec.ts` 有 1 项。
  - 台账现状：`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv:2`（`GET /da/dataSource/list`）是五张台账里唯一点名 WI50 的行（`grep -rn "WI50" docs/references/qdata-1.6.11/ledgers/datasource/` 仅命中该行），当前状态为 `部分实现`，备注写「仍缺上游配置、IP、端口、计数、大小、描述、创建时间及 ID 集合过滤以及其余排序列，接口差异由 WI50 承接」。

## Goals

- 对照 qData 1.6.11 `GET /da/dataSource/list` 的全部 11 个过滤条件、3 个排序列与分页规则，在 `GET /wdata/datasources` 补齐适合 PostgreSQL 与 Doris 实际数据模型的过滤与排序条件：逗号分隔多值 `datasourceType`、`ip`、`port`、`description`、`createTime`（单点与闭区间）、`ids`，以及 `sort` 的 `id`/`createTime`/`updateTime` 三列升降序。
- 对有意不照搬的三类上游行为（`datasourceConfig` 整串过滤、`listCount`/`syncCount`/`dataSize` 预留列过滤、`pageSize=-1` 或 `9999` 无界分页）做出明确裁定并写入 owner doc 与台账。
- 在真实 PostgreSQL 数据库测试与真实后端隔离栈（覆盖 PostgreSQL 与 Doris 两种数据源记录）逐项验证上述过滤、排序、分页边界与租户/软删除隔离，不破坏既有前端列表交互与 35 项模拟用例。
- 更新 `apis.csv:2` 为 `已实现并验证`、重算台账统计块并同步 owner doc、验证基线、测试记录、日志与路线图基线。

## Non-Goals

- 不改动前端数据连接列表页的搜索区与表格交互：qData 1.6.11 资产页搜索区也只有名称与类型两个控件，且表格只有创建时间可排序；不向界面堆砌上游都没有的搜索框。
- 不实现批量删除或任何删除路径改动——归 WI49（须先取得所有者批准）。
- 不改动新增、修改、详情、连接测试或元数据发现接口——归 WI51。
- 不修改 `project` 包（含 `ApiExceptionHandler.java`）、`scheduler` 包、Admin 覆盖层、权限码、菜单或数据库迁移。
- 不实现 `datasourceConfig` 整串 JSON 过滤、`listCount`/`syncCount`/`dataSize` 预留列过滤、或 `pageSize=-1` 无界查询。
- 不运行 qData 原应用，不据此声称上游运行等价。

## Task Route

- Type: `app-layer design change`（数据源列表接口的查询契约扩展，权限与数据边界不变）加实现。
- Owner Docs: `docs/design/datasource-management.md`、`docs/requirements/qdata-capability-preservation.md`；核对 `docs/context/codebase-map.md`、`docs/context/project-context.md`、`docs/guides/runtime-environment.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 仅安装了 `common/`，执行阶段记 `Skill: none`；方法沿用 `DatasourceService.java` 与 `DatasourceServicePostgresTest.java` 既有模式；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：切片处于 partially stale 与 plan-first，基线已按实时仓库与 1.6.11 只读快照核对。不触碰 `project`、`scheduler`、`IdentityClient`、Admin 覆盖层与连接器；若执行中发现必须触碰受保护区域，停止并取得人工确认。

## Infrastructure And Config Prereqs

- 一次性隔离资源与前置同 WI48：`backend` 键与 `browser` 键的两条真实栈命令经 `/scripts/isolated-doris-stack.sh` 运行，新建唯一标识的 PostgreSQL、Redis、Doris 容器与合成账号，绑定回环地址，结束时清理；不触碰任何预存容器；凭据由运行器经环境注入，不写入仓库、计划、日志或测试产物。
- 前置：Docker 运行且本地已有三个镜像；JDK 17 与 JDK 21；仓库根的 Node 用 `fnm exec --using=22`；`apps/web` 内 `pnpm --version` 为 `12.9.1`；`WDATA_E2E_BROWSER` 指向系统 Chrome；Admin 可运行包在默认路径；5173 空闲。各 Playwright 套件串行运行，不与 `pnpm check` 并发。
- 顺序：先跑 `backend`（重新生成业务服务可运行包），再跑 `browser` 的真实栈命令。
- 索引纪律：全程保持真实 Git 索引为空（不 `git add`），乱码检查使用 `_tmp/age-docs.index` 临时索引。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`）：
  - `backend`: `bash scripts/isolated-doris-stack.sh --backend`
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`
  - `browser`: 依次执行，全部 exit=0 才记 pass：`cd apps/web && pnpm e2e:typecheck`；`cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`cd apps/web && pnpm e2e:diagnostics`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`
  - `ledger`: `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource`（先核对快照 HEAD 为固定提交且工作区干净）。`ledger` 键只证明台账结构与引用格式，锚点内容另行核对并记录数量（见 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`）。
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；临时索引乱码检查 `rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`，核对 `Scanned N docs files`（`aa3599c` 为 138，加上本计划至少为 139）且真实索引为空。

## Phase 1 — 服务端列表契约补齐与真实 PostgreSQL 逐项验证

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java`、`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`、`docs/design/datasource-management.md`
Skill: none

- [x] Add: 在 `DatasourceModels` 文件**末尾**新增不可变查询记录 `ListQuery(String name, String type, String ip, String port, String description, String createTime, String ids, int page, int size, String sort)`（追加在末尾以避免 `:16`、`:19`、`:34`、`:39` 既有台账行锚点漂移），在 `DatasourceService` 新增 `list(Principal principal, ListQuery query)` 实现，并保留既有 4/5/6 参数重载委托给它，保持向后兼容。
- [x] Add: `DatasourceController#list`（`GET /wdata/datasources`）新增可选查询参数 `ip`（`String`）、`port`（`String`，避免未覆盖 `MethodArgumentTypeMismatchException` 时返回非 `Result` 响应体或静默吞掉重复参数）、`description`（`String`）、`createTime`（`String`）、`ids`（`String`），与既有的 `name`、`datasourceType`、`page`（默认 1）、`size`（默认 10）、`sort` 一起封装为 `ListQuery` 传入服务层。
- [x] Add: 在 `DatasourceService#list` 实现以下过滤、排序与分页规则（全部与 `d.tenant_id = :tenant AND d.del_flag = '0'` 组合计算，仍校验 `da:dataSource:list`）：
  - `datasourceType`：`null` 或空串（`isEmpty()`）忽略；非空时先校验原始长度 `<= 128`，再使用 `split(",", -1)` 拆分（不 `trim` 分片），校验原始分片数 `<= 10` 且每片必须属于 `{"PostgreSQL", "Doris"}`（含纯空白如 `" "`、空片段如 `"PostgreSQL,"`、`",Doris"`、`"PostgreSQL,,Doris"`、带空白如 `" PostgreSQL "` 或 `"PostgreSQL, Doris"`、或未知类型一律返回 400「数据源类型无效」），去重后生成 `AND d.datasource_type IN (:types)`。
  - `ip`：先校验原始长度（`ip != null && ip.length() > 253` 返回 400「分页或筛选条件无效」，与 `name` 一致前置在判空白之前）；`null` 或空白忽略；非空白时直接绑定 `ip.toLowerCase(Locale.ROOT)`（不 `trim()`，与写入校验及 qData `eqIfPresent` 对齐），生成 `AND lower(d.ip) = :ip`（与 `da_datasource_active_connection_uq` 的大小写不敏感主机名语义一致）。
  - `port`：空或空白忽略；非空白时须匹配纯数字正则 `[1-9][0-9]{0,4}` 且解析后的整数满足 `1 <= value <= 65535`（拒绝 `abc`、`+5432`、`0`、`65536`、溢出值、前后空白以及重复 `?port=5432&port=9030` 拼接成的 `"5432,9030"`），否则返回 400「分页或筛选条件无效」；生成 `AND d.port = :port`。
  - `description`：先校验原始长度（`description != null && description.length() > 512` 返回 400「分页或筛选条件无效」，前置在判空白之前）；`null` 或空白忽略；非空白时原样不 `trim()` 绑定 `:description` 生成 `AND d.description = :description`（与写入不 `trim()` 及 qData `eqIfPresent` 语义一致）。
  - `createTime`：空或空白忽略；按 `split(",", -1)` 拆分（分片不做 `trim`）：
    - 1 段：以 `OffsetDateTime.parse` 解析带时区偏移或 `Z` 的 ISO-8601 时间点，归一化至 `ZoneOffset.UTC` 并校验原值与 UTC 值的年份均在 `1..9999` 之间，以归一化后的 `OffsetDateTime` 或 `Timestamp.from(instant)` 绑定（避免 PostgreSQL JDBC 裸 `Instant` 类型错误），生成 `AND d.create_time = :createTime`；
    - 2 段：分别解析起止时间点并归一化至 `ZoneOffset.UTC`、校验原值与 UTC 值的年份均在 `1..9999` 之间，要求 `start <= end`，按上述方式绑定生成 `AND d.create_time >= :createTimeStart AND d.create_time <= :createTimeEnd`；
    - 其余（空片段、带空白、超过 2 段、格式非法、年份越界、`start > end`）一律返回 400「分页或筛选条件无效」。
  - `ids`：空或空白忽略；按 `split(",", -1)` 拆分，先校验原始分片数 `<= 100`，每片须匹配纯正整数正则 `[1-9][0-9]{0,18}` 且 `Long.parseLong` 解析为正长整型（拒绝 `0`、负数、`+1`、空白、空片段、溢出或非数字），否则返回 400「分页或筛选条件无效」；去重后生成 `AND d.id IN (:ids)`。
  - `sort`：白名单扩展为 6 个单列值：`id,asc`、`id,desc`、`createTime,asc`、`createTime,desc`、`updateTime,asc`、`updateTime,desc`；缺省或空白仍按 `createTime,desc`。SQL `ORDER BY` 全部来自白名单常量映射：`id` 为 `ORDER BY d.id <方向>`，`createTime` 为 `ORDER BY d.create_time <方向>, d.id <方向>`，`updateTime` 为 `ORDER BY d.update_time <方向>, d.id <方向>`；其余取值（含多列排序）返回 400「分页或筛选条件无效」。
  - 分页：保留 `page >= 1`、`1 <= size <= 100`、`page * size <= 1_000_000`，非法返回 400「分页或筛选条件无效」。
- [x] Decision: 有意不实现 `datasourceConfig` 整串过滤。理由：w-data 中 `datasource_config` 是 `JSONB` 且密码已分离至独立密文表，整串等值匹配脆弱且无业务入口（qData 全仓 UI 零调用）。
- [x] Decision: 有意不实现 `listCount`、`syncCount`、`dataSize` 过滤。理由：三列在 qData DDL 中均标注「预留」且全仓零写入，在 w-data 同样零读写且不在响应模型中暴露，在统计能力接入前无过滤意义。
- [x] Decision: 有意不照搬 `pageSize = -1` / `9999` 无界分页。理由：保留 `size <= 100` 与 `page * size <= 1_000_000` 可防止无界全表拉取，符合 w-data 列表接口边界。
- [x] Decision: `createTime` 参数同时接受单点 ISO-8601 时间戳（对应 qData 单点等值）与逗号分隔闭区间 `start,end`（对齐工作台范围查询习惯），要求带时区偏移或 `Z` 以避免服务器本地时区歧义；参数名 `ids` 与 `sort` 沿用 w-data 约定而非复制 qData 的 `idList`/`orderByColumn`/`isAsc`，且 `sort` 有意限定单列并由服务端固定附加 `d.id` 打破平局（上游 `orderBy` 支持逗号多列且无默认排序）。
- [x] Fix: 更新 `DatasourceServicePostgresTest#listRejectsInvalidSortValuesViaServiceAndController`：移出已合法化的 `"id,desc"` 与 `"updateTime,asc"`，保留其余非法排序值的 400 断言。
- [x] Proof: 在 `DatasourceServicePostgresTest` 新增逐项验证用例（同时构造 PostgreSQL 与 Doris 数据源记录，并包含跨租户记录与已软删除记录）：
  - 权限校验：缺失 `da:dataSource:list` 调用新 `list(principal, ListQuery)` 返回 403；
  - `datasourceType`：`""` 忽略、单值（`PostgreSQL`、`Doris`）、多值（`PostgreSQL,Doris`、`Doris,PostgreSQL`、重复项去重）；纯空白 `" "`、空片段/带空白/超限分段/未知类型返回 400「数据源类型无效」；
  - `ip` 大小写不敏感精确匹配（PostgreSQL 与 Doris 均覆盖）与原始长度超 253 字符（含超长纯空白）返回 400；
  - `port` 精确匹配（5432 与 9030）与 `abc`、`+5432`、`0`、`65536`、溢出、重复 `?port=5432&port=9030` 返回 `Result` 400「分页或筛选条件无效」；
  - `description` 原样精确匹配（含带首尾空格的合法记录不被误 `trim` 漏查）与原始长度超 512 字符 400；
  - `createTime` 单点精确匹配、非零时区偏移（如 `+08:00` 与对应 `Z` 等价匹配）、闭区间范围匹配、边界相等、以及非法格式/空片段/三段/年份越界/`start > end` 返回 400；
  - `ids` 单值、多值、去重、以及空片段/0/负数/`+1`/非数字/原始分片数超 100 返回 400；
  - 跨租户与已软删除隔离：对 `datasourceType`、`ip`、`port`、`description`、`createTime`、`ids` 均断言不泄露跨租户或已软删除记录；
  - `sort` 全部 6 个合法值（含 `update_time` 改写及同时间 `id` 打破平局）；
  - 分页边界（`page=0`、`size=0`、`size=-1`、`size=101`、`size=9999`、`page*size > 1_000_000` 返回 400；超过末页返回空 `list` 但保留真实 `total`）；
  - 多条件组合（同时传 `name`、多值 `datasourceType`、`ip`、`port`、`description`、`createTime`、`ids`、`sort`、`page`、`size`）与 standalone MockMvc 透传验证（含 `port=abc` 与重复 `port` 返回 `Result` 400 JSON）。
- [x] Proof: `backend` 键通过，如实记录 `mvn verify` 总数、跳过数（仅 DS 2 项）与 Doris 真实连接测试数。

Exit Criteria:

- [x] `docs/design/datasource-management.md` 的 `## 范围`（第 9 行）与 `## Doris 契约`（第 15 行）均已按现在时同步更新，写明全部支持的过滤参数（含 `datasourceType` 逗号多值，保持缺省或空串表示全部、其他非空值含纯空白明确拒绝）、排序白名单、分页上限与三项有意差异，两处表述一致。
- [x] `docs/logs/`：本阶段决定随 Phase 2 的日志条目一并记录。

## Phase 2 — 真实后端验证、台账与文档对齐

Targets: `apps/web/e2e/datasource-permissions.spec.ts`、执行当日的测试记录 docs/testing/2026/12-14.md、`docs/references/qdata-1.6.11/ledgers/datasource/apis.csv`、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、执行当日的日志文件 docs/logs/2026/12-14-qdata-migration.md、`docs/logs/index.md`、`docs/roadmaps/qdata-migration-roadmap.md`
Skill: none

- [x] Add: 在 `apps/web/e2e/datasource-permissions.spec.ts` 新增独立用例 17（套件由 16 项增至 17 项），验证真实隔离栈上 `GET /wdata/datasources` 的全部 WI50 契约（沿用既有断言约定——直接调用接口只断言状态码与非敏感结构字段）：由 `state.admin!` 临时创建 1 条停用的 Doris 数据源（带混合大小写 `ip`、端口 `9030`、独立 `description`）与 1 条较早的停用 PostgreSQL 数据源并在创建后 `PUT` 更新该较早 PG 源的描述，使测试集的 `updateTime` 顺序严格不同于 `id` 与 `createTime`，全部临时记录放入 `try ... finally` 清理；由 `member` 发起查询，验证 `datasourceType=PostgreSQL,Doris` 多值筛选、`ip`（大小写不敏感）、`port`、`description`、`createTime`（单点与闭区间）、`ids`、`sort=id,asc|desc`、`sort=updateTime,asc|desc`（顺序与 `createTime`/`id` 区分）、分页超页空集但保留 `total`，以及 `size=-1`、`size=9999`、`port=abc`、`port=0`、`datasourceType=MySQL`、`createTime=bad`、`ids=0`、`sort=invalid,desc` 均返回 400。
- [x] Add: 新建执行当日的测试记录 docs/testing/2026/12-14.md，写入 WI50 测试记录与供 `apis.csv:2` 引用的证据行，写明日期、环境、各条件在 PostgreSQL 与 Doris 上的观察结果、各套件条数与退出码；证据行须满足 `/scripts/qdata-reference/ledger.mjs:457-471`（含 `GET /da/dataSource/list`、`1.6.11` 或固定提交、通过字样，且不含禁止词）。
- [x] Add: 更新 `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv:2`（`GET /da/dataSource/list`）：状态由 `部分实现` 改为 `已实现并验证`，更新 `wdata_evidence`（代码位置与执行当日测试记录 docs/testing/2026/12-14.md 的新证据行号）与 `note`（说明已补齐的过滤/排序/分页、参数形状与单列排序差异，以及有意不照搬的 `datasourceConfig`、`listCount`/`syncCount`/`dataSize` 与 `pageSize=-1`/`9999`）。运行 `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --write --domain datasource` 刷新 `README.md` 统计块，再跑 `ledger` 键。按 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 运行锚点检查脚本，覆盖 `DatasourceController.java`、`DatasourceService.java`、`DatasourceModels.java`、`docs/design/datasource-management.md` 等全部被改动文件，逐行核对后记录「候选数、实际漂移数、已重新定位数」及逐文件明细（未触碰行漂移归 WI52）。
- [x] Add: 同步必改文档：`docs/design/feature-inventory.md:23` 移除「列表其余过滤与排序列见路线图 M4-WI50」并反映现状；`docs/context/project-context.md:52,54` 同步后端 `mvn verify` 总数与权限套件 17 项；`docs/context/codebase-map.md:19` 同步套件条数与核实日期；`docs/guides/runtime-environment.md` 仅在命令或前置变化时更新，否则在执行备注中写明无需更新。
- [x] Add: 新建执行当日的日志文件 docs/logs/2026/12-14-qdata-migration.md 写入 M4-WI50 日志条目并同步 `docs/logs/index.md`，记录 AI 决定、重复/返工、记录评估（bug note 与 durable lesson 均明确结论）与验证状态一行。
- [x] Fix（协调者在载荷快照前完成；执行者不改路线图文件、不勾这一项）: 更新 `docs/roadmaps/qdata-migration-roadmap.md` 的 `## Current Baseline`（「已实现」与「注」补上 WI50），完成后勾选本项并重跑 `docs` 键。
- [x] Proof: 依次运行 `backend`、`frontend`、`browser`、`ledger`、`docs` 五个键并记录退出码、后端总数与跳过数、各前端/浏览器套件实际条数；运行 `fnm exec --using=22 node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-13-2309-datasource-list-query-plan.md` 确认 `receipt integrity: PASS`。

Exit Criteria:

- [x] 列表接口的过滤（含多值类型、`ip`、`port`、`description`、`createTime`、`ids`）、排序（`id`/`createTime`/`updateTime` 升降序）与分页边界（含拒绝 `size=-1`/`9999`）在真实 PostgreSQL 与真实后端隔离栈（含 PostgreSQL 与 Doris 记录）上均有通过证据。
- [x] `apis.csv:2` 状态为 `已实现并验证`，与 owner doc、验证基线、测试记录、台账统计块一致；`ledger` 与 `docs` 键通过。
- [x] 既有前端列表交互与 35 项模拟用例无回归。
- [x] `docs/logs/` 已更新并写明记录评估。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验，不设复选框。

## Execution

- Executor: s-wi50-exec-01

### Phase 1 执行记录（2026-12-14）

- 实际改动（Skill: none）：
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java`：文件末尾追加 `ListQuery(String name, String type, String ip, String port, String description, String createTime, String ids, int page, int size, String sort)`（第 43–44 行），既有第 16、19、34、39 行未动。
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java`：`GET /wdata/datasources` 新增 `ip`、`port`、`description`、`createTime`、`ids` 五个 `String` 可选参数，与既有参数一并封装为 `ListQuery` 传入服务层。`port` 取 `String`，`port=abc` 与重复参数拼接成的 `5432,9030` 都由服务层校验并返回 `Result` 400，未改 `ApiExceptionHandler`。
  - `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`：新增 `list(Principal, ListQuery)`，既有 4、5、6 参数重载保留并委托给它。`ORDER BY` 全部来自常量白名单映射（6 个单列取值，缺省 `createTime,desc`）；`datasourceType` 先校验原始长度与分片数、按逗号拆分后去重并以 `IN (:types)` 过滤；`ip` 原始长度校验前置，以 `lower(d.ip)=:ip` 匹配且不 `trim()`；`port` 按 `[1-9][0-9]{0,4}` 且 1 到 65535；`description` 原始长度校验前置并原样精确匹配；`createTime` 经 `OffsetDateTime.parse` 归一化到 UTC（原值与 UTC 值的年份均校验在 1 到 9999），单点等值或闭区间，以 `OffsetDateTime` 绑定；`ids` 按 `[1-9][0-9]{0,18}` 与 `Long.parseLong` 校验，至多 100 个分片并去重；分页上限未变。
  - `services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java`：`listRejectsInvalidSortValuesViaServiceAndController` 移出已合法化的 `id,desc` 与 `updateTime,asc`，补入 `update_time,desc`、`id,asc,createTime,desc`、`ID,asc`、`updateTime,ASC`；新增 3 个用例，覆盖缺 `da:dataSource:list` 返回 403、六个过滤条件的合法取值与跨租户/软删除隔离、非法取值与分页边界经服务层及 standalone MockMvc、六个排序值与多条件组合及超页空集。
  - `docs/design/datasource-management.md`：第 9 行（范围）与第 15 行（Doris 契约）原地改写为现在时，文件仍为 58 行。
- 四项 Decision 的落地位置：三项有意不照搬与参数形状差异写入 owner doc 第 9 行，并随 Phase 2 写入 `apis.csv:2` 的 `note`。
- 验证（`backend` 键）：`bash scripts/isolated-doris-stack.sh --backend` 退出码 0。`mvn verify` 共 80 项、0 失败、0 错误、跳过 2 项（仅真实 DolphinScheduler 的 `SchedulerProjectDolphinTest`），较基线 77 项多出的 3 项即 `DatasourceServicePostgresTest` 由 24 项增至 27 项；随后单独运行的 `DorisDatasourceConnectorLiveTest` 7 项全部通过、无跳过。运行器输出 `WI18 cleanup verified`，按标签核对无残留容器，宿主锁与临时目录已清理；本次未出现瞬态 `ERROR 1105`。业务服务可运行包由本次运行重新生成，供 Phase 2 的两条真实栈套件使用。
- 计数口径备注：`services/wdata-server/target/surefire-reports/` 里留有 2026-12-13 的旧报告（文件名带 `-ordinary_no_env`、`-missing_env` 后缀，其中含一份 7 项报错的旧 `DorisDatasourceConnectorLiveTest` 报告），直接对目录求和会得到 110 项、7 错误的失真数字；上面的 80 项只统计本次运行写出的 15 份报告。

### Phase 2 执行记录（2026-12-14）

- 实际改动（Skill: none）：
  - `apps/web/e2e/datasource-permissions.spec.ts`：新增独立用例 17（套件由 16 项增至 17 项），由 `state.admin!` 在 `try ... finally` 中创建较早停用 PG 源与停用 Doris 源并在创建后 `PUT` 更新 PG 源描述使 `updateTime` 顺序严格不同于 `id` 与 `createTime`，由 `member` 逐项验证多值 `datasourceType`、`ip` 大小写不敏感、`port`、`description`、`createTime` 单点与闭区间、`ids`、`sort=id/updateTime` 升降序与顺序区分、超页空集保留 `total`，以及 10 个非法参数（含 `size=-1`、`size=9999`、`port=abc`、`port=0`、重复 `port`、`datasourceType=MySQL`、`datasourceType=%20`、`createTime=bad`、`ids=0`、`sort=invalid,desc`）均返回 `Result` 400（仅断言状态码与非敏感结构字段）。初版触发 3 处 `oxlint` 报错（两处多余数组展开与一处 `finally` 内 `throw`），修正后 `pnpm check` 一次通过。
  - `docs/testing/2026/12-14.md`：新建测试记录并写入供 `apis.csv:2` 引用的第 14 行证据行（满足 `ledger.mjs:457-471` 规则，不含禁止词）、五项验证键结果及 Lesson 04 锚点核对明细。
  - `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv` 与 `README.md`：更新第 2 行（`GET /da/dataSource/list`）状态为 `已实现并验证`，证据行指向 `DatasourceController.java:36`、`DatasourceService.java:117`、`DatasourceModels.java:43`、`docs/design/datasource-management.md:9` 与 `docs/testing/2026/12-14.md:14`，并经 `ledger.mjs --write` 刷新 `README.md` 统计块（`apis.csv` `已实现并验证` 1→2、`部分实现` 10→9）。
  - 同步必改文档：`docs/design/feature-inventory.md:23` 移除 WI50 限制并反映现状；`docs/context/project-context.md:52-54` 同步后端 80 项（78 通过、2 跳过）、Doris 真实 7 项与权限套件 17 项；`docs/context/codebase-map.md:17,19` 同步权限套件 17 项与核实日期 `2026-12-14`；`docs/guides/runtime-environment.md` 经通读核对，命令与前置均无变化，无需更新。
  - `docs/logs/2026/12-14-qdata-migration.md` 与 `docs/logs/index.md`：新建当日迁移日志并更新索引，记录 AI 决定、单次返工、记录评估（bug note 与 lesson 均明确为不需要）与验证状态一行。未修改 `docs/roadmaps/qdata-migration-roadmap.md`，未勾选路线图更新项。
- 五项验证键最终实测结果：
  - `backend`：`bash scripts/isolated-doris-stack.sh --backend` — exit=0；`mvn verify` 80 项（78 通过、0 失败、0 错误、跳过 2 项真实 DolphinScheduler），`DorisDatasourceConnectorLiveTest` 7 项通过、跳过 0，`WI18 cleanup verified`。
  - `frontend`：`cd apps/web && pnpm --version && pnpm check` — `pnpm` 12.9.1，exit=0（`oxfmt --check` 511 文件、`oxlint` 499 文件 0 warnings 0 errors、`tsc --noEmit` 通过、Vitest 21 文件 196 项通过、生产构建通过）。
  - `browser`（全部串行，`WDATA_E2E_BROWSER` 指向系统 Chrome）：`pnpm e2e:typecheck` exit=0；`playwright.datasource.config.ts` `--list` 35 项（2 文件）、实跑 35 passed (1.2m) exit=0；`pnpm e2e:diagnostics` PASS（88 行 reporter、5 个产物文件含 4 份 `error-context.md`）exit=0；隔离栈探针 + 权限套件 `9/9 checks passed.` + `17 passed (48.5s)` (`WI18 cleanup verified`) exit=0；隔离栈 Doris 套件 `1 passed (29.0s)` (`WI18 cleanup verified`) exit=0。
  - `ledger`：快照 `/private/tmp/wdata-qdata-v1611` HEAD=`389fd38ba9356273d38a95f09754611a4df77419` 干净；`ledger.mjs --check --domain datasource` PASS，exit=0。
  - `docs`：`check-doc-timeliness.mjs` 63 docs 无发现 exit=0；`check-doc-references.mjs` 75 active docs（local=535, external=83, example=54）exit=0；临时索引 `_tmp/age-docs.index` 下 `check-docs-garbled.mjs --blocking` 扫描 141 个 docs 文件（Candidate=0, Likely garbled=0）exit=0，真实 Git 索引保持为空。
- Lesson 04 锚点核对（基线 `aa3599c`，目录 `docs/references/qdata-1.6.11/ledgers/datasource`）：
  - 未触碰台账行：**候选数 129 处（116 行）、实际漂移数 36 处（27 行）、已重新定位数 0 处（归 WI52）**；本次触碰的 `apis.csv:2` 自身 2 处代码锚点已重新定位。
  - 逐文件明细：`docs/design/datasource-management.md` 候选 66 / 漂移 0 / 重定位 0（6 个不重复行号均与基线一致）；`DatasourceModels.java` 候选 27 / 漂移 0 / 重定位 0（4 个不重复行号均与基线一致）；`DatasourceService.java` 候选 24 / 漂移 24 / 重定位 0（`apis.csv` 8、`menus.csv` 9、`pages.csv` 4、`fields.csv` 3）；`DatasourceController.java` 候选 12 / 漂移 12 / 重定位 0（`apis.csv` 10、`pages.csv` 2）。受影响的 `已实现并验证` 未触碰行共 3 行：`apis.csv:15`（2 处）、`pages.csv:54`（1 处）、`pages.csv:103`（1 处）。
- 协调者补充（2026-12-14，执行完成之后、最终冻结载荷之前）：（1）协调者独立复核了执行者的三项量化陈述——以逐行对比基线的脚本复数未触碰行锚点（候选 129 处、实际漂移 36 处，逐文件 66/0、27/0、24/24、12/12，与执行记录一致）；核对 `apis.csv:2` 的五个证据锚点（`DatasourceController.java:36`、`DatasourceService.java:117`、`DatasourceModels.java:43`、`docs/design/datasource-management.md:9`、`docs/testing/2026/12-14.md:14`）逐行落在所述声明上；通读用例 17，确认其 `updateTime` 排序断言所依赖的数据顺序（先建 PostgreSQL、再建 Doris、最后更新 PostgreSQL）与 `id`、`createTime` 顺序不同，断言有区分度。（2）协调者更正日志 `docs/logs/2026/12-14-qdata-migration.md` 的重复模式一节：执行者写「本次执行未出现跨会话重复模式」并不准确——锚点漂移与 WI47、WI48 是同一模式第三次出现，已改为按已知模式的重复再现记录（经验 04 已覆盖，本次按预防清单核对登记）；记录评估里「不需要新增经验」的结论不变。本次更正只改文档表述，不改代码、测试与台账状态。
- 返修（2026-12-14，首轮闭环审计之后，执行者 s-wi50-exec-01）：（1）`docs/testing/2026/12-14.md` 仅去掉末尾多出的 1 个换行字节（8662 字节减为 8661 字节），现为 35 行并以单个换行符结尾，其余内容未变。（2）`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 原地替换第 7 行的 import，并把第 226 行的 `catch` 改为捕获 `DateTimeException`，文件仍为 637 行、其余行号与内容不变（`list(Principal, ListQuery)` 仍在第 117 行，`apis.csv:2` 的证据锚点不受影响）；`services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java` 的 `invalidTimes` 补入两个带符号九位年份的取值（文件由 1255 行增至 1257 行）。独立的 JDK 17 探针复现了根因：这两个取值在 `withOffsetSameInstant` 处抛出的是 `java.time.DateTimeException` 而不是 `DateTimeParseException`，旧 `catch` 接不住；改后归为 400，其余取值的行为不变。（3）重跑 `backend` 键退出码 0：本次写出的 15 份 surefire 报告合计 80 项、0 失败、0 错误、跳过 2 项（仅真实 DolphinScheduler），`DatasourceServicePostgresTest` 27 项全部通过，`DorisDatasourceConnectorLiveTest` 7 项通过且无跳过，`WI18 cleanup verified` 且无残留容器与宿主锁；`git diff --check` 退出码 0，三个新文件的 `git diff --no-index --check /dev/null <file>` 均为退出码 1 且无空白符告警，`apps/web/pnpm-lock.yaml` 干净，真实 Git 索引为空。（4）owner doc 与测试记录的内容无需随本次返修更新：`docs/design/datasource-management.md` 第 9 行已写明年份越界返回 400，`docs/testing/2026/12-14.md` 的第 14 行证据行与各项条数在重跑后不变；本次未改动 `## Verification`、`## Closure` 与路线图文件。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi50-2026-12-13-2309-datasource-list-query-plan-1-2e0a0457 to s-wi50-review-01
- 2026-12-13：iteration 1，共识 needs revision #review-wi50-2026-12-13-2309-datasource-list-query-plan-1-2e0a0457
  独立评审（只读）结论 needs revision：0 项 P0、4 项 P1、4 项 P2、1 项 P3。（1）P1：`port` 用 `Integer` 绑定与不改 `ApiExceptionHandler` 冲突，非法值返回非 `Result` 响应体且重复 `port` 参数被静默忽略；（2）P1：`description` 先 `trim` 会漏查带首尾空格记录、`ip`/`description` 未按原始长度校验、`ids`/`datasourceType` 缺原始分段上限与 `split(",", -1)`/空白规则；（3）P1：真实套件用例 16 记录的 `id`/`createTime`/`updateTime` 同序存在假绿盲区且未写明 `state.admin!` 与 `try/finally` 清理，单测漏测 `size=-1`/`9999`、缺 `list` 权限 403、非零偏移及全条件租户/软删除隔离；（4）P1：漏列 `datasource-management.md:15`、`project-context.md` 未入 Targets、`feature-inventory.md:23` 误标条件更新。（5）P2/P3：基线 `docs/` 跟踪数（180 vs 138）、`datasource.spec.ts` 条数（32 vs 35）、`DaDatasourceMapper.java:53-63` 与 `BaseEntity.java:74` 行号及命令补齐；`createTime` 避免裸 `Instant` 绑定并校验年份；`ledger` 键补 Lesson 04:58 声明并补列 `DatasourceModels.java` 及三项计数口径；补写派发行、修正 `Deferred` 分类词与三项重开事件；补注上游多列排序差异。
  协调者修订：全部 9 项复核属实后采纳，请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi50-2026-12-13-2309-datasource-list-query-plan-2-e975e614 to s-wi50-review-01
- 2026-12-14：iteration 2，共识 needs revision #review-wi50-2026-12-13-2309-datasource-list-query-plan-2-e975e614
  独立评审（只读，同一评审者第 2 轮，窄范围）结论 needs revision：第 1 轮 9 项中 8 项已解决、1 项（P1-2）部分解决；新发现 1 项 P1（`datasourceType` 改为「空或空白忽略」与既有 `DatasourceService.java:107` / `docs/design/datasource-management.md:15` 及同条款不 `trim` 规则矛盾）、1 项 P2（`ip` 仍保留 `.trim()` 且 `ip`/`description` 原始长度校验写在判空白之后可被超长纯空白绕过）、2 项 P3（第 26 行漏引 `:482,506`；`createTime` 年份校验未指明 UTC 归一化后复核）。
  协调者修订：4 项全部采纳——`datasourceType` 恢复仅 `null` 或 `isEmpty()` 忽略、纯空白 `" "` 返回 400 并同步第 94/108 行；`ip` 去掉 `.trim()` 并将 `ip`/`description` 原始长度校验前置到判空白之前；第 26 行补全行号；`createTime` 明确原值与 UTC 值均校验年份 `1..9999`。请同一评审者做第 3 轮窄范围复核。
- dispatch review #review-wi50-2026-12-13-2309-datasource-list-query-plan-3-4e707e60 to s-wi50-review-01
- 2026-12-14：iteration 3，共识 passes draft review #review-wi50-2026-12-13-2309-datasource-list-query-plan-3-4e707e60
  独立评审（只读，同一评审者第 3 轮，窄范围）结论 passes draft review：第 2 轮的 4 项发现均已逐行核实解决且未引入新问题，回执配对完整。协调者将计划翻为 `active`，并将 Phase 2 测试记录与日志文件名按执行当日更新为 `2026-12-14`（纯文本路径，待创建）。

## Closure Findings

返修依据：2026-12-14 首轮独立闭环审计（`#audit-wi50-2026-12-13-2309-datasource-list-query-plan-1-bfb5fe6f`）结论为 `rejected`，1 项 P1 阻断（`docs/testing/2026/12-14.md` 末尾多一空行导致 `commit-plan.mjs:139` 的 `git diff --cached --check` 拒绝提交）；另有 P2-2（`createTime` 带符号九位年份遇反向偏移抛 `DateTimeException` 返回 500 而非 400）本轮顺手修复，免去 WI51 承接。P2-1（`apps/web/pnpm-lock.yaml` 载荷外改动）已由协调者还原。

- [x] Fix: 删除 `docs/testing/2026/12-14.md` 第 36 行末尾空行，使文件在第 35 行后以单个 `\n` 结尾，并确认 `git diff --no-index --check /dev/null docs/testing/2026/12-14.md` 无空白符告警。
- [x] Fix: `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 的 `parseUtcTimestamp` 改为捕获 `java.time.DateTimeException`（替换 `DateTimeParseException` import，保持文件总行数与既有行号不变），在 `DatasourceServicePostgresTest.java` 的 `invalidTimes` 补入 `"+999999999-12-31T23:59:59-18:00"` 与 `"-999999999-01-01T00:00:00+18:00"`。
- [x] Proof: 跑 `backend` 键确认 80 项（跳过 2 项）与 Doris 真实 7 项通过，确认 `git diff --check` 与三个新文件的 `git diff --no-index --check /dev/null <file>` 均无空白符告警，且 `apps/web/pnpm-lock.yaml` 保持干净。

## Verification

- payload 2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78 base=aa3599c9bb64301264f164d25142a8f943f8023b paths=["apps/web/e2e/datasource-permissions.spec.ts","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-2309-datasource-list-query-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-14.md","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java"]
- pass backend wi50coord1 exit=0 payload=2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78
- pass frontend wi50coord1 exit=0 payload=2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78
- pass browser wi50coord1 exit=0 payload=2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78
- pass ledger wi50coord1 exit=0 payload=2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78
- pass docs wi50coord1 exit=0 payload=2d164f928f5164333d50b683f516da5a45a4bd6e8cdc19696251a266dd260d78
- payload a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2 base=aa3599c9bb64301264f164d25142a8f943f8023b paths=["apps/web/e2e/datasource-permissions.spec.ts","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-2309-datasource-list-query-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-14.md","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java"]
- pass backend wi50coord2 exit=0 payload=a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2
- pass frontend wi50coord2 exit=0 payload=a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2
- pass browser wi50coord2 exit=0 payload=a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2
- pass ledger wi50coord2 exit=0 payload=a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2
- pass docs wi50coord2 exit=0 payload=a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2
- payload 386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698 base=aa3599c9bb64301264f164d25142a8f943f8023b paths=["apps/web/e2e/datasource-permissions.spec.ts","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/feature-inventory.md","docs/logs/2026/12-14-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-13-2309-datasource-list-query-plan.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-14.md","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java"]
- pass backend wi50coord3 exit=0 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698
- pass frontend wi50coord3 exit=0 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698
- pass browser wi50coord3 exit=0 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698
- pass ledger wi50coord3 exit=0 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698
- pass docs wi50coord3 exit=0 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698

## Closure

- dispatch audit #audit-wi50-2026-12-13-2309-datasource-list-query-plan-1-bfb5fe6f to s-wi50-audit-01
- rejected #audit-wi50-2026-12-13-2309-datasource-list-query-plan-1-bfb5fe6f: s-wi50-audit-01 独立闭环审计（只读）结论 needs revision，1 项 P1 阻断：载荷摘要 a9066b69fdae9e4fa5d01e70a7eb245002266b892993b99ddc557641f6cd7da2 中 docs/testing/2026/12-14.md 末尾多一个空行（第 36 行），tools/commit-plan.mjs:139 的 git diff --cached --check 会以退出码 2 失败，--commit 在暂存后被拒；删除该空行即改变载荷摘要，须重新快照、重跑五个验证键并重新派发闭环审计。实现本身无阻断问题：五个验证键独立自跑 exit=0（后端 80 项 78 通过跳过 2、Doris 真实 7 项、前端 196 项、模拟套件 35 项、权限套件 17 项、Doris 套件 1 项、乱码扫描 141 个文件），未触碰台账行锚点 129 候选 36 漂移复算一致。另有 2 项 P2（apps/web/pnpm-lock.yaml 载荷外未披露改动，协调者单独处置；createTime 带符号九位年份遇反向时区偏移返回 500 而非 400，归 WI51 或随返修修复）与 1 项 P3（路线图基线预写 WI50 经 AGE 闭环）。
- dispatch audit #audit-wi50-2026-12-13-2309-datasource-list-query-plan-2-9c426125 to s-wi50-audit-01
- accepted #audit-wi50-2026-12-13-2309-datasource-list-query-plan-2-9c426125: passes closure audit（第 2 轮只读窄范围独立闭环审计，s-wi50-audit-01，0 项 P0、0 项 P1、0 项 P2、0 项 P3）。P1-1（docs/testing/2026/12-14.md 末尾空行已删、git diff --check 与三新文件 --no-index --check 均无空白符告警）、P2-1（apps/web/pnpm-lock.yaml 已还原，工作区仅余 16 个载荷路径且整文件归属干净）、P2-2（DatasourceService.java:7,226 改捕获 DateTimeException 且 637 行未变，DatasourceServicePostgresTest.java:999-1000 补入带符号九位年份用例）均逐项核实关闭；apis.csv:2 五处锚点与 Lesson 04 未触碰行 129 候选 36 漂移复算一致；独立自跑 backend（80 项 78 通过跳过 2、Doris 真实 7 项，exit=0）、ledger（exit=0）、docs（timeliness 63 docs、references 75 active docs、临时索引乱码扫描 141 文件，exit=0）全通，前端与 E2E 文件自第 1 轮未改动（沿用第 1 轮自跑通过记录及协调者 wi50coord3 五键 pass）。残余风险：36 处未触碰台账代码锚点漂移归 WI52，三项有意差异已裁定写入 owner doc 与 apis.csv:2。 payload=386983468b2015a4c0dceea65a01a34f371ee83c2b841608d5350dc24d6c4698 ownership=whole-files

## Deferred But Adjudicated

### `datasourceConfig` 整串 JSON 过滤、预留计数列过滤与无界分页

- Classification: `watch-only residual`
- Why Not Blocking Closure: w-data 中 `datasource_config` 为 `JSONB` 且密码已分离，不提供原始配置整串过滤；`list_count`、`sync_count`、`data_size` 在上游与 w-data 均为零写入的预留列；`pageSize=-1` / `9999` 无界分页违背列表接口 `size <= 100` 与 `page * size <= 1_000_000` 的防护边界。三项均已在 owner doc 与 `apis.csv:2` 记为有意不同。
- Successor Required: `no`（重开事件：需按结构化连接属性检索时另立针对具体字段的查询需求；未来接入元数据/同步统计写入方且有按统计值筛选需求时；或下游明确出现受控全量导出/拉取需求时）

### 未被 WI50 触碰的台账代码/文档行号锚点漂移

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划仅更新 `apis.csv:2`；扩展 `DatasourceService.java` 与 `DatasourceController.java` 使未被触碰的台账行里 36 处代码行号锚点漂移（`DatasourceService.java` 24 处、`DatasourceController.java` 12 处；候选 129 处，其中 `docs/design/datasource-management.md` 与 `DatasourceModels.java` 的 93 处因原地改写与末尾追加而未漂移），涉及 27 行，其中 3 行为 `已实现并验证`（`apis.csv:15`、`pages.csv:54`、`pages.csv:103`）；核对脚本与计数口径见 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`，连同 WI47、WI48 留下的漂移一并由 WI52 按内容重新定位。
- Successor Required: `yes`（WI52）
