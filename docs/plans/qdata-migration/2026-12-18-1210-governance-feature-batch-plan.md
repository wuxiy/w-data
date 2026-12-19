---
status: active
mission: qdata-migration
work-item: M7-WI27
work-items: [M7-WI27, M7-WI28, M7-WI29]
review: risk-triggered
verify: [web, runner, backend, migration, admin, browser, modeling-browser, governance-browser, ledger, docs]
---

# 2026-12-18-1210 质量治理功能批次（M7-WI27 + M7-WI28 + M7-WI29）

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 Batches 节（批次 B 质量治理）；`docs/analysis/2026-12-17-1131-fast-migration-redesign.md` §2.7 与 §7
> Related: `docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md`（批次单与竖切写法的参照）；`docs/design/datasource-management.md`（本批借用并扩展数据源能力的出处）

## Current Baseline

- w-data 在治理域没有实现：业务包 `tech.wdata.project`、`tech.wdata.scheduler`、`tech.wdata.datasource`、`tech.wdata.modeling`，以及 `tech.wdata.security` 与中立契约包 `tech.wdata.linkage`；迁移止于 `016-modeling-materialization.sql`；Admin 覆盖层的菜单种子用到编号 `900000000000000085`，「数据资产」一级菜单（`900000000000000017`，路径 `/asset`）下只有「数据连接」。
- 数据源域可借用的现状：公开服务面 `discoverable`、`discoverColumn`、`tableShape`、`createTable`（只对 Doris 开放）；连接器只读元数据，除建表外不运行 SQL。隔离运行器 `/scripts/isolated-doris-stack.mjs` 有 `--backend-tests` 模式（类名模式不超过 80 个字符）和 Doris 账号 `wi18_writer`、`wi18_viewer`。
- qData 1.6.11 治理域共 43 张表；本批涉及 17 张（字段清单以 `docs/references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv` 为准，合计 452 列）：采集与结构化元数据 9 张（`mc_task`、`mc_task_scope`、`mc_task_instance`、`mc_task_instance_log`、`mc_db`、`mc_table`、`mc_column`、`mc_table_log`、`mc_column_log`）、资产 3 张（`da_asset`、`da_asset_column`、`da_asset_project_rel`）、质量 5 张（`dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`、`dpp_quality_log`、`dpp_evaluate_log`）。`dpp_evaluate_log` 在分类基线里按源码所在包被归到数据研发与集成域，它实际是质量规则的结果表，由本批实现。
- 菜单（`docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv`）：资产地图 2329 及按钮 2330–2335、数据资产字段 2322（隐藏）及按钮 2323–2328、数据查询 2554、数据质量任务 2565 及按钮 2566–2571、质量任务日志 2563 及按钮 2564，都在「数据资产」下；「数据治理 → 元数据管理」下有采集任务 2725、采集实例 2726、最新元数据 2727 及按钮 2745–2749、定版元数据 2728（这四个菜单里只有最新元数据带权限串与按钮）。
- qData 1.6.11 的行为事实（读源码得出，位置见「对照来源」）：
  - 采集任务：表单选来源系统、数据源、采集范围（整个数据源或自定义库）、调度引擎与周期；「立即执行」经 Redis 锁后由 DolphinScheduler 或 Quartz 回调，实际采集是直接读 JDBC 元数据——逐库比对表与字段，新增与变更写版本日志，消失的表被删除；实例状态 1 运行中、2 失败、9 成功。元数据模块没有方法级权限注解。
  - 结构化元数据：`status` 0 未发布、1 已发布；「定版」是把状态切到 1，已定版不可编辑；「处理」页是手工登记与编辑表单；版本管理页签在上游是写死的演示数据。
  - 资产：卡片列表加左侧三棵分类树（业务分类、主题域、数仓分层，来自建模域）；七种资产类型（数据库表、外部 API、GIS、矢量、视频、Excel、文件）；表类型资产的详情页签是字段、预览、质量、概览，血缘页签在上游被注释掉。
  - 数据查询：页面把 SQL 交给 `executeSqlQuery`；服务端拒绝多语句、要求 select 前缀、去掉字符串字面量后整词禁用写关键字，按页查询。
  - 质量：任务 → 稽查对象（数据源与表）→ 评测规则；执行由独立服务以纯 JDBC 完成，每条规则一条核对 SQL（`totalCount`、`errorCount`）与一条明细 SQL，结果行写 `dpp_evaluate_log`，错误行写进 MongoDB 的集合 `quality_error_data`；手动执行与定时都经 DolphinScheduler 的 HTTP 任务回调；问题数据的「修复」会直接改写源业务表。质量控制器只有三个端点带权限注解。
  - 血缘：Neo4j 里只有表节点与任务节点、`TABLE_TO_TASK` 与 `TASK_TO_TABLE` 两种关系，查询是一跳的上游与下游，节点按「数据源主机端口加全限定表名」标识，没有字段级血缘。
- 对照目标锚定 qData 1.6.11；上游 v2.0.0 的信息性差分见「增量待办」。
- 批次基线：激活后的批次单所在的提交（切片 1 之前的 HEAD）；审计者按 `git diff <批次基线>..HEAD` 审全部切片。

## Goals

- M7-WI28：质量明细（MongoDB 的 `quality_error_data`）与血缘（Neo4j）的 PostgreSQL 替代原型在隔离 PostgreSQL 上验证——表形状、访问路径、数据量与耗时写进分析记录。
- M7-WI29：采集任务（新增、采集范围、立即采集、实例与日志）、结构化元数据（最新与定版、详情、手工登记与编辑、版本记录）、资产目录（从发现的表登记资产、字段、详情、数据预览）、数据查询、血缘的存储与查询接口。
- M7-WI27：质量任务（列表、新增向导的稽查对象与七类规则、执行一次、实例）、质量任务日志（每次运行的核对结果、问题数据、抽查、备注与忽略）。
- 每个切片自检后本地提交；批次末本单的验证键各跑一次、一次独立审计、一次推送。

## Non-Goals

- 不迁（没有菜单入口或在 1.6.11 里不可达）：数据发现（`da_discovery_*` 四张表）、数据分类 / 分级 / 脱敏 / 白名单页面、资产稽查（`da_asset_audit_*` 三张表，没有任何调用方）、操作申请、`mc_domain` 字典、`mc_table_column_rel_log`（没有写入方）、前端指向不存在端点的 `/da/term*` 与 `/da/apply` 接口文件。
- 不迁（随别的域或后续批次）：非表资产的六种登记表单及其表（外部 API、GIS、矢量、视频、Excel、文件）、资产导入导出、调度引擎与周期（Quartz / DolphinScheduler）、上线 / 下线开关、回调端点 `mc/taskExecutor`、`mc_task_scheduler`、第八类规则 `COMPOSITE_UNIQUENESS_VALIDATION`（向导里没有）、采集与质量日志文件的下载。
- 不做：问题数据「修复」对源业务表的写回；预览与查询的敏感脱敏；物化成功的表自动登记为资产；SQL 编辑器组件（本批用多行文本框）；逐项台账（WI42 在本域优化阶段生成并结清）；更换对照基线。

## 批次决定

已由所有者确认：批次 B 的组成与受保护面（2026-12-17 重设计 §6 与路线图 Batches 节）；对照目标锚定 1.6.11，批次 B 按已对齐的版本实现；批次之后先对 qData 当时最新的版本做对齐检查并给出是否换基线的建议，换不换由所有者决定（2026-12-18，原话「先按照对齐的版本实现批次 B，再从 qData 的最新版本检查是否需要跟最新版本对齐」，路线图 M2-WI55）。

所有者确认的四项（2026-12-18，原话「按照默认值推进」；立项时作为带默认值的待决事项提出，执行者按默认值做）：

1. 删除（受保护区域「数据删除」）：本批不提供采集任务、元数据表、资产、质量任务的删除入口，留给本域的优化阶段。
2. 血缘的交付口径（页签在上游不可达，来源是研发 / 集成任务）：交付存储、登记契约、查询接口与原型验证（M7-WI28、M7-WI29 的「血缘」按此口径勾选），页签随 M5 的第一个来源一起接入。
3. 域内可达但不在重设计表里的能力：敏感等级（菜单 2343，资产字段与元数据治理页在用）、资产标签与标签类目（菜单 2770、2763）、来源系统（菜单 2738）、审计规则库（质量向导的规则下拉）不在本批——这些表单字段与下拉在本批省略，留到本域优化阶段或所属域（基础管理）立项时定范围。
4. 问题数据「修复」（改写源业务表）：不做，只保留备注与忽略。

协调者定下的做法（执行者按此做，偏离先写进本节的 Execution 记录）：

- 包与依赖：新业务包 `tech.wdata.metadata`、`tech.wdata.asset`、`tech.wdata.quality`，端点基址分别是 `/wdata/metadata`、`/wdata/assets`（数据查询在它名下）、`/wdata/quality`。依赖方向 `quality` → `asset` → `metadata`，三者都可用 `project`、`security` 与 `datasource` 的公开服务面；`asset` 与 `quality` 可 import `modeling` 的公开只读服务面（业务分类、主题域、数仓分层、数据元与代码表的查询），不写建模域的表；其他业务包不 import 这三个包。`ModuleBoundaryTest` 扩到新包。
- 表：沿用 qData 表名并加 `tenant_id` 与审计列；Liquibase 变更集 `017` 起只追加，每个切片至多一个变更集文件，登记进 `/services/wdata-server/src/main/resources/db/changelog.xml`。新增两张 w-data 自己的表：`dpp_evaluate_error_data`（替代 MongoDB 集合）与 `lineage_edge`（血缘，qData 没有对应的关系表）。不迁的列在 Execution 的决定记录里逐表写明——没有表单来源、或只服务于调度与非本批能力的列不迁，其中包括带非空约束的来源系统编号与名称、优先级、Worker 组、重试与周期。两个原型用例只在隔离库里建表，两张新表随切片 10 与切片 13 的变更集登记。
- 租户、项目与授权：采集任务、元数据、资产、质量任务按租户管理，不带项目列。凡要读目标数据源的请求——采集、登记资产时发现表与字段、预览、数据查询、质量执行、抽查——都带当前项目，经数据源域的同一套判定（平台 `da:dataSource:query`、项目成员身份与项目角色、有效的项目关联），与元数据发现相同，不放宽。登记资产时自动写一条与当前项目的关联（`da_asset_project_rel`）。异步运行（采集、质量执行）不带用户的访问令牌，数据源域为此提供不带调用者的内部方法（发现与 `select` 各一个，不是 HTTP 端点），判定集合恰好是「数据源启用，且仍分配给实例行上记录的项目」，没有别的放宽。
- 只读查询入口（受保护区域「外部集成」，证据在批次内产出）：数据源域新增公开方法 `select(调用者, 项目, 数据源, 语句, 最大行数)`，是本批唯一读取目标数据的入口，预览、数据查询、质量核对与抽查都经它。约定：
  - 授权与发现类方法逐条相同（平台 `da:dataSource:query`、项目成员身份与项目角色、有效的项目关联）。数据范围由登记账号的权限决定：元数据发现只露出数据源登记的 schema 或库，而语句能读到该账号有权限的其他对象——PostgreSQL 把会话的搜索路径设为登记的 schema，Doris 只能访问登记的库；域文档写明这一差别，并提示用于查询与核对的数据源应登记权限合适的账号。
  - 语句规则在数据源域内执行，调用方不能绕过：恰一条语句（去掉注释后分号只能出现在末尾或没有）；首个关键字是 `SELECT` 或 `WITH`；去掉字符串字面量与注释后整词禁用 `INSERT`、`UPDATE`、`DELETE`、`MERGE`、`CREATE`、`ALTER`、`DROP`、`TRUNCATE`、`GRANT`、`REVOKE`、`CALL`、`COPY`、`EXECUTE`、`EXEC`、`INTO`、`LOCK`、`SET`，比对不区分大小写；语句长度不超过 20000 个字符。
  - 执行方式：把语句包成子查询并加行数上限（形如 `SELECT * FROM (…)` 加 `LIMIT 最大行数 + 1`），包不进去的语句在数据库里就是语法错误；以 `WITH` 开头的语句能否被包裹由切片 1 在真实 Doris 上实测，不能时不包裹执行，改用驱动或会话的行数上限，截断的判定方式随之写进域文档。`select` 走自己的执行路径，不复用元数据发现的连接参数（那里的套接字与语句超时是 5 秒）：语句超时默认 30 秒——PostgreSQL 只读事务加语句超时，Doris 会话查询超时——套接字超时大于语句超时。行数上限由调用方给出、不超过 1000；单个值超过 1 MB 时置空并标记；累计结果超过 8 MB 时停止读取并标记截断。
  - 结果三种：已完成（列名、列类型、行、是否截断）；被拒绝（违反语句规则或数据库返回错误——固定文案，最多带数据库错误代码，不带驱动原文、不回显语句）；结果未知（驱动报告超时，或语句发出后连接中断）——只读语句没有副作用，调用方按失败处理，不自动重发。
  - 数据源域不保存、不记录语句原文；错误信息与日志里不出现凭据。
  - 服务内部生成的语句（预览、核对、明细、抽查）只使用经元数据发现取得的标识符并按方言加引号。规则的过滤条件是用户输入的 WHERE 片段，它不是语句，按片段规则单独校验：去掉字符串字面量与注释后不含分号、括号配对、长度不超过 2000 个字符、整词不出现语句规则里的禁用词与 `UNION`、`INTERSECT`、`EXCEPT`、`SELECT`、`WITH`、`FROM`、`FOR`（即不允许子查询与集合运算）；片段放进被包裹的 SELECT 里，不是布尔表达式时由数据库拒绝。
- 采集：采集任务的表单是名称、数据源（当前项目内可发现的数据源）、采集范围（整个数据源或自定义 schema 列表）、负责人、描述；「立即采集」在业务服务进程内异步执行，同一任务同时只跑一个实例（数据库层面的约束保证，重复触发返回 409）。异步执行不带用户的访问令牌：触发请求在鉴权通过后写实例行，并把触发人与当前项目记在实例行上（w-data 新增的两列）；异步任务只认这一条实例行，读目标数据源前经数据源域确认该数据源仍分配给该项目且启用，否则实例落定为失败；运行期间撤销触发人的权限不中断已在进行的运行。实例状态沿用 1 运行中、2 失败、9 成功，新增 3 已中断（进程重启后遗留的「运行中」行在下一次查看或执行时落定，不自动重跑）。采集逐库比对：新表记版本 1；表注释或字段有变化的，表与变化的字段各加一个版本并写版本日志（`mc_table_log` 带产生它的实例编号；`mc_column_log` 沿用 qData 的形状不带实例编号，靠表编号与版本对应到同一次运行）；消失的表与字段按本仓库惯例做逻辑删除并记一行「删除」日志；已定版的表同样被更新，「定版」只是当前行上的状态。
- 结构化元数据：最新元数据页列出未定版与已定版的表（库树筛选、名称检索、状态开关即定版与取消定版、未定版可编辑）；「处理」是手工登记与编辑的抽屉（基本信息、技术信息、业务信息三组字段）；详情页签是基本信息、字段列表、治理信息（本批只有关联数据元）、版本记录（来自 `mc_table_log` 的真实记录，替代上游的演示数据）；定版元数据页是只读列表加版本号。
- 资产：只做表类型资产。注册入口是选数据源 → schema → 表（实时发现）后批量登记，表单字段为资产名称、类目（建模域的简单类目）、所属数仓分层、业务分类、数据分域、主题域、表类型、描述；每张表生成一个资产与一份字段快照（登记时取一次行数，统计失败留空）。详情页签是概览、字段（可编辑中文名、描述、是否必填、主键、关联数据元）、预览（前 100 行）、质量（切片 14）、血缘（按待所有者决定第 2 项）。
- 数据查询：左侧是当前项目内可发现的数据源 → schema → 表 → 字段的树，点节点把名字插进多行文本框；执行经只读查询入口（最多 1000 行），结果表格在已取回的行上分页，导出 CSV 由前端生成。
- 血缘：`lineage_edge` 一行表示「某任务读取来源表、写入目标表」，节点标识沿用 qData 的「数据源主机端口加全限定表名」，行上带来源表与目标表的显示属性快照（数据源名称与类型、库名、schema、表名）和任务的编码、名称、类型（沿用 qData 的取值：1 离线集成、2 实时、3 数据开发、4 作业）；任务的最近运行状态本批不存，将来由任务域在查询时补充。登记契约是服务接口（供任务域调用，没有 HTTP 入口）；查询接口按资产的数据源与表返回一跳的上游与下游（任务与表）。本批没有真实的登记方，接口与契约用隔离 PostgreSQL 上的合成边验证。
- 质量：任务（名称、类目、负责人、描述）→ 稽查对象（数据源、schema、表，经当前项目发现）→ 评测规则。七类规则沿用 qData 前端注册表的键与表单字段，规则名称与编码由用户填写（规则库不在本批）：
  - `DECIMAL_PRECISION_VALIDATION` 小数位数（`scale`、`skipInteger`、`ignoreNullValue`）、`CHARACTER_VALIDATION` 字符校验（正则或允许字符集）、`LENGTH_VALIDATION` 长度范围、`NUMERIC_RANGE_VALIDATION` 数值范围（含是否含边界）、`ENUM_VALIDATION` 枚举（忽略大小写）、`GROUP_FIELD_COMPLETENESS` 组合字段完整性（全部非空，或全部为空 / 全部非空）、`TIME_ORDER_VALIDATION` 时间顺序（若干条「左字段 比较 右字段」）。
  - 核对语句：`SELECT 总数, SUM(CASE WHEN 错误条件 THEN 1 ELSE 0 END) FROM 表 WHERE 过滤条件`；明细语句取满足错误条件的前 1000 行。表达式按数据源类型生成（PostgreSQL 与 Doris 各一份），忽略空值的语义与其他规则相同（忽略时空值不算错误，不忽略时空值算错误）。
  - 「执行一次」在进程内异步执行，同一任务同时只跑一次（约束保证，重复触发 409）；异步执行的授权上下文与采集相同——触发请求在鉴权通过后写运行记录，并把触发人与当前项目记在该行上（w-data 新增的两列），异步任务读目标数据源前经数据源域确认该数据源仍分配给该项目且启用。每次运行写一行 `dpp_quality_log`（成功标志沿用 0 成功、1 失败、2 运行中，新增 3 已中断，含义与采集实例相同；问题数据数是各规则问题数之和），每条规则写一行 `dpp_evaluate_log`（总数、问题数、核对时间、规则快照），错误行写 `dpp_evaluate_error_data`（行数据存 JSONB，带备注与忽略标记、修改前快照）。
  - 质量任务日志页：运行列表、详情里每条规则的核对结果、问题数据（分页）、抽查（问题数据与正常数据的 SQL 预览）、备注与忽略。
- 菜单与权限：「数据资产」下新增资产地图（`/asset/catalog`）、数据查询（`/asset/query`）、「数据质量」及数据质量任务（`/asset/quality/task`）、质量任务日志（`/asset/quality/log`）；新增一级菜单「数据治理」及「元数据管理」下的采集任务（`/governance/collection/task`）、采集实例（`/governance/collection/instance`）、最新元数据（`/governance/metadata/latest`）、定版元数据（`/governance/metadata/released`）。权限串沿用 qData 的原文：资产 `da:asset:list`、`query`、`add`、`edit`，字段 `da:assetColumn:list`、`query`、`edit`，数据查询 `da:dataQuery:list`，质量任务 `da:qualityTask:index`、`add`、`edit`、`info`、`once`，质量日志 `da:qualityLog:index`、`edit`，采集任务 `mc:task:structured:list`、`query`、`add`、`edit`，采集实例 `mc:instance:structured:list`、`mc:instance:structured:log:view`，最新元数据 `mc:metadata:table:list`、`query`、`add`、`edit`、`detail`，定版元数据 `md:released:structured:table:list`、`detail`；种子没有权限串的菜单与抽查（`da:qualityLog:spotCheck`）是 w-data 按同一命名风格新登记的。种子里两处前缀不一致的按钮权限串按所在菜单的前缀处理：字段删除按钮 `da:assetColumn:assetcolumn:remove`（本批没有删除入口，不登记）、质量日志详情按钮 `dp:qualityLog:edit`（登记为 `da:qualityLog:edit`），差异记进能力清单。qData 模块里没有方法级注解的端点，w-data 一律按上面的权限串在后端校验。菜单编号从 `900000000000000090` 起，种子写在 Admin 覆盖层的 `db/changelog/wdata/governance-menu.sql`，登记进 `db.changelog-wdata-postgresql.yaml`；菜单需要显式授予平台角色。

## Task Route

- Type: `app-layer design change`（三个新业务域的行为）+ `architecture change`（新业务包、跨包依赖、只读查询入口、两个存储替代）+ `implementation-only change`（各切片）
- Owner Docs: 新建 docs/design/metadata-management.md（切片 3 建档）、docs/design/asset-management.md（切片 7 建档）、docs/design/quality-management.md（切片 11 建档），之后每个切片更新对应段落；`docs/design/datasource-management.md`（只读查询入口写进「供其他域借用的发现能力」）；同步 `docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`（只读查询的结果分类、进程内异步执行与单飞约束）、`docs/architecture/system-architecture.md`（两个存储替代的定案）、`docs/architecture/system-baseline.md`、`docs/design/domain-design-guidelines.md`、`docs/design/app-overview.md`、`docs/design/feature-inventory.md`、`docs/design/roles-and-permissions.md`、`docs/context/codebase-map.md`、`docs/context/project-context.md`（新验证键）
- Skill Selection Basis: 切片实现遵循 `docs/guides/coding-conventions.md`；提交遵循 nop-git 技能的消息格式（切片提交不带 `AGE-Plan` 尾注）

## Infrastructure And Config Prereqs

批内长驻的开发环境由执行者用隔离运行器按需建立，只用隔离容器与合成数据；真实 PostgreSQL 与 Doris 上的契约用例自建自清（Doris 用运行器给的 `WDATA_E2E_DORIS_WRITER_*` 账号与一次性库），凭据只经环境注入。自检（L0）命令：

- 后端纯单测：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='<类名模式>'`
- 后端需要 PostgreSQL 或 Doris 的用例：`bash /scripts/isolated-doris-stack.sh --backend-tests '<类名模式>'`（不超过 80 个字符）
- 运行器改动：`bash /scripts/test-isolated-doris-stack.sh`
- 前端：`cd apps/web && pnpm typecheck && pnpm lint && pnpm exec vitest run <本片的测试文件>`；提交前 `pnpm fmt:check`

批次末验证键（L1，各跑一次，结果写进本单 Verification）：

| 键 | 命令 |
| --- | --- |
| `web` | `cd apps/web && pnpm check` |
| `runner` | `bash /scripts/test-isolated-doris-stack.sh` |
| `backend` | `bash /scripts/isolated-doris-stack.sh --backend`（隔离库 `mvn verify` 加 Doris 真实用例；本批新增的 PG 与 Doris 契约用例按环境启用，在 `mvn verify` 里运行，不再单独派发） |
| `migration` | `bash /scripts/verify-datasource-liquibase.sh`（仍然从头全量应用变更日志并做备份恢复演练，截断点随最新变更集前移） |
| `admin` | 按 `docs/guides/runtime-environment.md` 重放覆盖层到新的空目录并以 JDK 21 执行 `mvn -pl :continew-server -am -Pfat-jar verify`；运行器经 `WDATA_ADMIN_JAR` 指向新包 |
| `browser` | `WDATA_E2E_BROWSER=<浏览器> WDATA_ADMIN_JAR=<admin 键构建的包> bash /scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` |
| `modeling-browser` | `WDATA_E2E_BROWSER=<浏览器> WDATA_ADMIN_JAR=<admin 键构建的包> bash /scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'` |
| `governance-browser` | `WDATA_E2E_BROWSER=<浏览器> WDATA_ADMIN_JAR=<admin 键构建的包> bash /scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.governance.config.ts'`（切片 15 新增的套件并登记为运行器的放行命令；同样须经 `WDATA_ADMIN_JAR` 指向 `admin` 键构建的包） |
| `ledger` | `fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain modeling && fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain modeling && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`（设 `QDATA_SNAPSHOT_DIR`；本批不建治理域台账，WI42 在优化阶段生成） |
| `docs` | `fnm exec --using=22 node tools/check-doc-timeliness.mjs`、`fnm exec --using=22 node tools/check-doc-references.mjs`（带 `AGE_ALLOW_LINE_REFS=1`；`AGE_ACTIVE_DOC_FILES` 点名本单、路线图与交付时改动的其他 `docs/` 文档）、`fnm exec --using=22 node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md`、临时索引下的 `fnm exec --using=22 node tools/check-docs-garbled.mjs --blocking` |

对照来源：菜单与权限见上面的菜单种子；端点在 qData 控制器 `mc/task`、`mc/table`、`mc/db`、`mc/column`（元数据模块没有方法级权限注解）、`da/asset`、`da/assetColumn`、`da/dataSource` 的 `executeSqlQuery`、`dpp/qualityTask`、`dpp/qualityTaskEvaluate`、`dpp/qualityLog`、`dpp/evaluateLog`；页面在 qdata-ui/src/views 下的 `mc/task/structured`、`mc/instance/structured`、`meta/unreleased/structured/table`、`meta/released/structured`、`da/asset`、`da/dataQuery`、`da/quality/qualityTask`（规则注册表是规则组件目录下的 registry.js）、`da/quality/qualityTaskLog`；规则表达式在 qdata-service-quality 的 `QualityFragSql` 与 `ComponentItem`；血缘在 qdata-framework 的 `qdata-neo4j`。每个切片提交时在能力清单（切片 3 新建 docs/references/qdata-1.6.11/capabilities/quality-governance.md）增加自己的行（菜单或页面 → 实现位置 → 测试），并更新域文档的对应段落。

## Phase 1 — 只读查询入口与替代原型（M7-WI28）

Targets: `/services/wdata-server` 的 `tech.wdata.datasource`、`/scripts/isolated-doris-stack.mjs`、`docs/design/datasource-management.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/architecture/system-architecture.md`
Skill: `none`

- [x] Add: 切片 1 — 只读查询入口。按「批次决定」的约定实现 `DatasourceService.select`（语句规则、过滤片段规则、自己的执行路径与超时、行数与大小上限）与两个连接器的执行策略；契约用例——真实 PostgreSQL 与真实 Doris 上各一组：普通查询、带排序与限制的查询、以 `WITH` 开头的查询（Doris 上能否被包裹的实测结论写进域文档）；拒绝多语句、写关键字、`SELECT … INTO`、带写语句的公共表表达式、注释与字符串里的关键字不误伤；过滤片段的拒绝用例（分号、集合运算、子查询、括号不配对）；行数上限、累计大小与截断标记；超过语句超时的查询落「被拒绝」或「结果未知」，且不被元数据发现那条路径的 5 秒超时提前截断；错误信息里没有语句回显、驱动原文与凭据；调用方不在项目里或缺平台权限时 403 / 404 与发现类方法一致。契约写进两份文档。
  自检：两类后端自检。
  - 做了什么：`DatasourceService.select`（授权与发现类方法一致并在执行前后各复核一次）与 `requireFilterFragment`；包内新增 `SelectRules`（单趟扫描去掉注释与字面量后做单语句、首关键字、整词禁用词与长度校验，片段规则另含括号配对与集合运算/子查询关键字）与 `SelectOutcome` / `Selection` / `SelectExecution` 三个结果类型；两个连接器各给 `executeSelect`——一律包裹为 `SELECT * FROM (语句) AS wdata_sel LIMIT n+1`、语句超时 30 秒、套接字 40 秒、PostgreSQL 只读事务并把会话搜索路径设为登记 schema、Doris 设会话 `query_timeout`、超时与发送后连接中断落「结果未知」、其余错误落「被拒绝」（固定文案加数据库错误代码）、单值 1 MB 置空与累计 8 MB 截断标记；隔离运行器的后端夹具给 `fixture."customer_%"` 灌 3 行并新建 `wi18_doris.doris_select_rows`（1200 行、reader 可读）；纯单测 `SelectRulesTest` 7 项，真实 PostgreSQL `PgDatasourceSelectLiveTest` 6 项、真实 Doris `DorisDatasourceSelectLiveTest` 7 项（含调用方 403/404 与语句规则的 400）；契约写进 `docs/design/datasource-management.md` 的「供其他域借用的发现能力」与 `docs/architecture/integration-and-transaction-patterns.md`。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='SelectRulesTest'` exit=0（Tests run: 7, Failures: 0）；`bash scripts/isolated-doris-stack.sh --backend-tests 'SelectRulesTest,*DatasourceSelect*Test,*PrototypeTest'` exit=0（Tests run: 32, Failures: 0, Errors: 0, Skipped: 0；前两轮 exit=1：第一轮我方测试初始化顺序与「SELECT 1」误列进拒绝用例，第二轮把 1 MB 单值上限的置空误当成累计上限触发器并发现 `to_json` 应为 `::jsonb`，均为测试修正）；`bash scripts/test-isolated-doris-stack.sh` exit=0（43 项）。
  - 留给下一片：切片 2 只在隔离库建两张原型表（形状已由原型用例定下）；Doris 上包裹 `WITH` 实测可行，两个连接器一律包裹，无退路路径；`WITH` 的实测结论已写进数据源域文档；切片 9 的预览与数据查询、切片 13 的核对与抽查都经 `select`，过滤片段先经 `requireFilterFragment` 再嵌入各自生成的语句。
- [x] Add: 切片 2 — PostgreSQL 替代原型（M7-WI28）。隔离 PostgreSQL 上两组验证用例与分析记录 docs/analysis/2026-12-18-1500-quality-detail-and-lineage-postgres-prototype.md：质量明细——`dpp_evaluate_error_data` 的表形状（JSONB 行数据、按核对记录分页的索引），一次运行 10 万行问题数据的写入、按核对记录分页、按行数据里的字段值筛选、单行更新（备注与忽略）；血缘——`lineage_edge` 的表形状与唯一约束，登记 1 万条边，一跳上游与下游查询，环上的多跳查询（递归查询加深度上限，不发散）。记录数据量、语句与耗时，结论写进 `docs/architecture/system-architecture.md` 的决定行（MongoDB 与 Neo4j 由 PostgreSQL 替代）。两组用例只在隔离库里建表；两张新表的形状由本片定下，随切片 10（`lineage_edge`，变更集 `020`）与切片 13（`dpp_evaluate_error_data`，变更集 `022`）登记进变更日志。
  自检：`bash /scripts/isolated-doris-stack.sh --backend-tests '<两个原型用例类>'`。
  - 做了什么：两组带顺序的原型用例（`QualityErrorDataPrototypeTest`、`LineageEdgePrototypeTest`，每步一个 `@Test` 以便 surefire 报告给出逐操作耗时）：质量明细——表形状（JSONB 行数据 + `(tenant_id, evaluate_log_id, id)` 分页索引 + `row_data->>'city'` 表达式索引）、10 万行写入 3.907s、按核对记录分页 0.027s、按行内值筛选 0.022s、单行更新（备注、忽略、before 快照）0.025s；血缘——表形状与 `(tenant_id, source, target, task_code)` 唯一约束、1 万条边登记 0.470s、重复登记幂等（0 行生效）、一跳上下游 0.029s、环上 25 深度递归走查 0.023s（先按节点对去重再递归、`UNION` 去重、深度上限，不发散）；分析记录 `docs/analysis/2026-12-18-1500-quality-detail-and-lineage-postgres-prototype.md` 建档；`system-architecture.md` 的业务能力地图两行与尚需确定的问题第 5 条改为「MongoDB 与 Neo4j 由 PostgreSQL 替代」并指向分析记录。两张表只在隔离库建表用后即删，形状随切片 10、13 进变更集。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'SelectRulesTest,*DatasourceSelect*Test,*PrototypeTest'` exit=0（与切片 1 合并一次运行；Tests run: 32, Failures: 0, Errors: 0, Skipped: 0，其中两个原型类各 6 项；逐操作耗时取自 surefire 的 `TEST-*.xml`）。首轮运行 exit=1：我方测试里 `to_json(?)` 把行数据包成了 JSON 字符串（应为 `?::jsonb`），修正后通过。
  - 留给下一片：切片 3 起按 `017` 起追加变更集；切片 10 的 `lineage_edge` 与切片 13 的 `dpp_evaluate_error_data` 以本原型的形状登记（列名与审计列按域文档对齐，形状不变）；血缘查询接口复用「先去重再递归」的走查形状。

## Phase 2 — 元数据采集与结构化元数据（M7-WI29）

Targets: `/services/wdata-server` 的 `tech.wdata.metadata`、Admin 覆盖层、`apps/web`
Skill: `none`

- [x] Add: 切片 3 — 采集任务。迁移 `017`（`mc_task`、`mc_task_scope`、`mc_task_instance`、`mc_task_instance_log`、`mc_db`）：采集任务列表、新增与修改抽屉、详情（基本信息、实例列表、日志对话框）、「立即采集」（本片只落库记录：发现 schema 与库并写入 `mc_db`）、采集实例页；菜单种子；域文档 docs/design/metadata-management.md 建档（范围、配置与权限）；能力清单建档；`ModuleBoundaryTest` 扩到 `tech.wdata.metadata`；前端 API 客户端与路由。
  自检：两类后端自检加前端自检。
  - 做了什么：迁移 `017-metadata-collection.sql`（五张表 + 运行实例的部分唯一索引「每任务至多一条运行中」+ `mc_db` 的身份部分唯一索引「每数据源每（库，模式）一行」）并登记 changelog；`tech.wdata.metadata` 包——`CollectionTaskService`（列表筛选分页、详情带范围、新增与修改整体替换范围、立即采集、实例列表、实例日志、候选数据源）与 `CollectionRunner`（进程内单线程异步：不带用户令牌，按实例行记录的租户与项目经数据源域内部发现方法读目标库，写 `mc_db`、逐条实例日志并落定实例状态 9/2），`CollectionTaskController` / `CollectionInstanceController`（`/wdata/metadata/collection-tasks`、`/collection-instances`、`/collection-discoverables`）；数据源域新增不带调用者的 `discoverSchemasInternal`（判定集合恰好是「数据源启用且仍分配给记录的项目」）；`ModuleBoundaryTest` 加 metadata 包的表归属与两条反向 import 守卫；菜单种子 `governance-menu-001`（数据治理、元数据管理、采集任务及四条按钮、采集实例及两条按钮，id `900000000000000090`–`…099`）登记进 `db.changelog-wdata-postgresql.yaml`；域文档 `docs/design/metadata-management.md`、能力清单 `docs/references/qdata-1.6.11/capabilities/quality-governance.md` 建档；module-boundaries、roles-and-permissions、feature-inventory、domain-design-guidelines、codebase-map 同步；前端 `apps/web/src/lib/api/metadata.ts`、`/governance/collection/task` 与 `/governance/collection/instance` 两页（列表、新增/修改抽屉、详情抽屉、立即采集确认、实例列表与日志对话框、PersonPicker 复用）与 `apps/web/tests/metadata-api.test.ts`。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0（Tests run: 8, Failures: 0）；`bash scripts/isolated-doris-stack.sh --backend-tests 'ModuleBoundaryTest,MetadataPostgresTest'` 前两轮 exit=1（第一轮我方用例把平台权限集与元数据权限集混在一起、未知数据源应 404 而非 400，第二轮清理与在途异步运行竞争——先等运行落定再清数据），第三轮 exit=0（Tests run: 12, Failures: 0, Errors: 0，其中边界 8 项、元数据 4 项）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/metadata-api.test.ts`（5 项）、`pnpm fmt:check`、`pnpm exec vite build`（重新生成路由树）均 exit=0；`git status apps/web/pnpm-lock.yaml` 无变化。
  - 留给下一片：切片 4 用迁移 `018` 建 `mc_table`、`mc_column`、`mc_table_log`、`mc_column_log` 并把「立即采集」扩成逐库比对（走 `CollectionRunner` 的同一条异步路径）；真实 PostgreSQL 与 Doris 各一个「两次采集之间改一张表」的用例；发现类候选与范围行里 PostgreSQL 的库 / 模式取值已按「db_name=登记库、schema_name=登记模式（Doris 模式为空）」落定，切片 4 的比对沿用。
- [x] Add: 切片 4 — 采集落库与比对。迁移 `018`（`mc_table`、`mc_column`、`mc_table_log`、`mc_column_log`）；「立即采集」逐库比对（新增、变更、消失的表与字段，版本与日志按「批次决定」），实例的成功数、失败数与新增 / 修改 / 删除计数；真实 PostgreSQL 与 Doris 上各一个采集用例（两次采集之间改一张表）。
  自检：两类后端自检。
  - 做了什么：迁移 `018-metadata-structured.sql`（`mc_table`、`mc_column` 与两条版本日志表；`mc_table` 与 `mc_column` 各带身份部分唯一索引「租户内每库每表一行 / 每表每字段一行」）并登记 changelog；`CollectionCompare`（同事务逐表比对：新表版本 1 加「新增」表日志与随表「新增」字段日志，表注释或字段变化加版本写「变更」日志，消失的表与字段逻辑删除写「删除」日志；字段变化按注释、类型、长度、小数位、默认值、主键、可空检测）；`CollectionRunner.run` 改为先 `discoverTablesInternal` 一次拿库与表字段，范围校验（自定义库必须点名数据源登记的库）、`mc_db` 落库、比对、按计数落定实例（新增 / 变更 / 删除计数进实例行）；数据源域新增内部发现方法 `discoverTablesInternal`；隔离运行器的 PG 夹具给 `wi18_ro` 加 `CREATE ON SCHEMA fixture`（比对用例自建自清表）；`MetadataCollectionComparePostgresTest`（真实 PostgreSQL：建表 → 采集 → 改表注释与字段注释并加列 → 再采集（表版本 2、「变更」表日志、字段版本 2 与「变更」字段日志、新字段版本 1）→ 删表 → 再采集（逻辑删除 + 「删除」日志、实例删除计数 1））与 `MetadataCollectionDorisLiveTest`（真实 Doris：writer 账号建表，drop + 重建不同形状后第二次采集记「变更」、新字段记「新增」）；域文档「表与列」「限制与未验证边界」与能力清单的采集任务 / 采集实例两行更新。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'ModuleBoundaryTest,Metadata*PostgresTest,MetadataCollectionDorisLiveTest'` 前两轮 exit=1（第一轮两个新用例的 JDBC 地址少了 `?` 分隔导致连不上隔离库、切片 3 测试的清理没有带走新四张表触发外键，第二轮仍清理顺序问题），修正后 exit=0（Tests run: 18, Failures: 0, Errors: 0：边界 8、元数据 4、比对 1、Doris 1；含真实 PostgreSQL 与真实 Doris 各一条两次采集用例）；`bash scripts/test-isolated-doris-stack.sh` exit=0（43 项）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0。
  - 留给下一片：切片 5 的最新元数据页直接读 `mc_table` / `mc_column` / `mc_db`（库树来自 `mc_db` 行）；「定版与取消定版」是 `mc_table.status` 上的开关；「处理」抽屉是手工登记与编辑（登记时不经采集，直接写行）；切片 6 的版本记录读 `mc_table_log`。
- [x] Add: 切片 5 — 最新元数据页。库树筛选、名称检索、分页列表、定版与取消定版的开关；「处理」抽屉（手工登记与编辑，已定版不可编辑）；菜单种子。
  自检：两类后端自检加前端自检。
  - 做了什么：`StructuredMetadataService` / `StructuredMetadataController`（`/wdata/metadata/metadata-dbs` 库树、`metadata-tables` 的筛选分页列表 / 手工登记 / 手工修改 / 定版开关）；手工登记与修改写 `mc_table` 行并写 `mc_table_log`（产生者 `manual`、实例编号为空、类型「新增 / 变更」）；同库同名返回 409；定版只翻 `status`、不写日志；已定版不可编辑（服务端拦下）；`ModuleBoundaryTest` 不变（metadata 包已有守卫）；菜单种子 `governance-menu-002`（最新元数据 C 菜单带 list 权限与 query / add / edit / detail 四条按钮，id `900000000000000100`–`…104`；删除按钮不种）；前端 `/governance/metadata/latest` 页（库树下拉按当前项目可发现数据源解析名称、名称与状态筛选、分页列表、行内定版开关与确认、手工登记与处理抽屉）与 API 客户端扩展；`apps/web/tests/metadata-api.test.ts` 扩到 8 项；域文档加「最新元数据」一节，能力清单加最新元数据行。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Metadata*PostgresTest,MetadataCollectionDorisLiveTest,ModuleBoundaryTest'` exit=0（Tests run: 16, Failures: 0, Errors: 0：边界 8、采集 4、比对 1、Doris 1、最新元数据 2；与切片 4 合并多轮运行，过程中的修复见切片 4 小结）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/metadata-api.test.ts`（8 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0；`git status apps/web/pnpm-lock.yaml` 无变化。
  - 留给下一片：切片 6 用详情页签（基本信息 / 字段列表 / 治理信息的关联数据元 / 版本记录）与定版元数据页（只读列表加版本号）收尾元数据域；`mc_column.data_elem_id` 的关联在详情里维护，metadata 包不校验数据元存在性（不 import 建模域），前端经建模 API 只取启用数据元做候选。
- [x] Add: 切片 6 — 元数据详情与定版元数据。详情页签（基本信息、字段列表、治理信息里的关联数据元、版本记录）；定版元数据页（只读列表加版本号）；菜单种子。
  自检：两类后端自检加前端自检。
  - 做了什么：`StructuredMetadataController` 扩到详情 / 字段列表 / 版本记录 / 字段关联数据元（`PATCH metadata-columns/{id}`）与定版只读面（`released-metadata-tables` 的列表 / 详情 / 字段 / 版本记录）；前端共享详情抽屉 `metadata-detail.tsx`（基本信息 / 字段列表与治理信息 / 版本记录三页签，最新元数据页的「详情」按钮与定版页的详情共用），定版元数据页 `/governance/metadata/released`（只读列表带版本号与名称检索）；菜单种子 `governance-menu-003`（定版元数据 C 菜单 `md:released:structured:table:list` 与详情按钮，id `900000000000000105`–`…106`）；`MetadataReleasedPostgresTest`（隔离 PostgreSQL：详情与字段、版本记录真实读取、关联数据元的维护与已定版拦截、定版页未定版不可见与两类权限边界）；`apps/web/tests/metadata-api.test.ts` 扩到 10 项；域文档加「元数据详情与定版元数据」一节，能力清单加详情与定版行。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'MetadataReleasedPostgresTest,MetadataStructuredPostgresTest'` 首轮 exit=1（我方用例的空参数表少了 `id`），修正后 exit=0（Tests run: 4, Failures: 0, Errors: 0：详情与定版 2、最新元数据 2）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/metadata-api.test.ts`（10 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0。
  - 留给下一片：切片 7 的资产注册写 `da_asset` / `da_asset_column` / `da_asset_project_rel`（迁移 `019`），资产域按批次决定可 import 建模域的公开只读服务面；登记时行数经只读查询入口取一次，失败留空。

## Phase 3 — 资产目录、数据查询与血缘（M7-WI29）

Targets: `/services/wdata-server` 的 `tech.wdata.asset`、Admin 覆盖层、`apps/web`
Skill: `none`

- [x] Add: 切片 7 — 资产注册与列表。迁移 `019`（`da_asset`、`da_asset_column`、`da_asset_project_rel`）：注册对话框（选数据源 → schema → 表，表单字段按「批次决定」）与批量登记、资产地图（左侧分类树、类型与名称与状态筛选、卡片）；菜单种子；域文档 docs/design/asset-management.md 建档；`ModuleBoundaryTest` 扩到 `tech.wdata.asset`。
  自检：两类后端自检加前端自检。
  - 做了什么：迁移 `019-asset-catalog.sql`（`da_asset` 带数据源名称 / 类型快照列与「租户内每数据源每表一资产」部分唯一索引、`da_asset_column` 字段快照、`da_asset_project_rel` 登记 + 当前项目关联）并登记 changelog；`tech.wdata.asset` 包——`AssetService`（列表筛选分页、批量登记（字段快照经元数据发现、行数经只读查询入口 `SELECT COUNT(*)` 失败留空、每资产一条当前项目关联、同数据源同名表 409）、详情、修改、字段编辑（中文名 / 必填 / 主键 / 关联数据元 / 描述，`da:assetColumn:edit`））与 `AssetController`（`/wdata/assets`）；`ModuleBoundaryTest` 加 asset 包的表归属与反向 import 两条守卫；菜单种子 `governance-menu-004`（资产地图 C 菜单与 list / query / add / edit 按钮，id `900000000000000107`–`…110`；remove / export / import 不种）；域文档 `docs/design/asset-management.md` 建档，能力清单、domain-design-guidelines、roles-and-permissions 同步；前端 `/asset/catalog` 资产地图（列表、注册抽屉：数据源 → 库 → 表实时发现 → 勾选批量登记，共享表单字段 + 每表资产名）与 `apps/web/src/lib/api/asset.ts`。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'AssetPostgresTest,ModuleBoundaryTest'` 首轮 exit=1（登记把发现的数据源库名当成 PG 的 schema 传入 columns 被数据源域 404，改经 `schemas()` 取登记的模式；另有一处断言把登记注释误期望成发现备注），修正后单独重跑 `--backend-tests 'AssetPostgresTest'` exit=0（Tests run: 2, Failures: 0；同轮 ModuleBoundaryTest 10 项含 asset 守卫 2 项 exit=0）；`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0。
  - 留给下一片：切片 8 的详情抽屉（概览与字段页签）已在后续提交落地，详情入口在资产地图行上；切片 9 的预览页签与数据查询页经 `select` 读数。
- [x] Add: 切片 8 — 资产详情（概览与字段）。概览页签（基本信息、数据源与表、行数与字段数）、字段页签（列表与编辑）。
  自检：两类后端自检加前端自检。
  - 做了什么：资产详情抽屉 `asset-detail.tsx`（概览页签：基本信息、数据源与表、行数与字段数与名称 / 描述编辑；字段页签：快照列表与逐字段编辑——中文名、是否必填、主键、关联数据元编号、描述），资产地图行的「详情」按钮打开；后端 detail / columns / 编辑端点随切片 7 的服务与控制器一次交付（`AssetPostgresTest` 已覆盖详情、字段编辑与权限）。执行说明：详情抽屉的文件与地图行接线随切片 7 的提交（2251d39）一并入库——编写时两片的文件改动交织，未做部分暂存；本片提交只含本条勾选与说明，审计者按 `git diff <批次基线>..HEAD` 审全部切片时以切片 7 的提交号覆盖两片的代码。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'AssetPostgresTest'` exit=0（Tests run: 2, Failures: 0——详情与字段编辑的用例在切片 7 的重跑里一并验证）；`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0。
  - 留给下一片：切片 9 在详情抽屉加「预览」页签（前 100 行，经只读查询入口）并交付数据查询页（树、多行文本框、执行、结果表格、导出 CSV）；真实 PostgreSQL 与 Doris 上的预览与查询用例。
- [x] Add: 切片 9 — 数据预览与数据查询。资产详情的预览页签（前 100 行，经只读查询入口）；数据查询页（树、多行文本框、执行、结果表格、导出）；真实 PostgreSQL 与 Doris 上的预览与查询用例；菜单种子。
  自检：两类后端自检加前端自检。
  - 做了什么：`AssetService.preview`（`POST /wdata/assets/{id}/preview`，请求体带当前项目：取资产行上快照的数据源与表名，按方言加引号组成 `SELECT * FROM 表`，以最大行数 100 经 `DatasourceService.select` 执行，权限随详情的 `da:asset:query`，入口没有返回「已完成」时返回 400 并带入口的固定原因）与 `AssetService.query`（`POST /wdata/assets/query`，权限 `da:dataQuery:list`，`maxRows` 缺省 200、范围由数据源域判定，语句规则、超时与大小上限都在数据源域）；前端资产详情抽屉加「预览」页签，数据查询页 `apps/web/src/routes/(main)/(app)/asset/query/`（数据源 → 库 → 表 → 字段树、点节点插入加引号的名字、多行文本框、执行、前端分页的结果表格、前端生成的 CSV 导出），发现类客户端函数 `apps/web/src/lib/api/datasource.ts` 加可选的中止信号；菜单种子 `governance-menu-005`（数据查询 C 菜单 `da:dataQuery:list`，id `900000000000000111`；字段的三个权限串作为按钮登记在资产地图下，id `…112`–`…114`）；用例 `tech.wdata.asset.AssetDataQueryLiveTest` 与 `apps/web/tests/asset-api.test.ts`；域文档 `docs/design/asset-management.md` 加「数据预览与数据查询」一节，能力清单、roles-and-permissions、module-boundaries、codebase-map 同步。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'AssetDataQueryLiveTest,AssetPostgresTest,ModuleBoundaryTest'` exit=0（Tests run: 15, Failures: 0, Errors: 0：真实 PostgreSQL 与真实 Doris 的预览与查询 3、资产 2、包边界 10）。此前六轮未通过，都不是产品缺陷：两轮 exit=2 是运行器的前置阶段——一次是 Docker 刚重启后首个建容器调用超过 60 秒（`ETIMEDOUT`），一次是运行器自己的夹具 SQL 在 FE 就绪后瞬态 `ERROR 1105`（批次 A 也记过）；四轮 exit=1 是我方用例——Doris 一段起初用 `wi18_writer` 建表再 `INSERT`，该账号没有 LOAD 权限，改为读运行器现成的查询夹具 `wi18_doris.doris_select_rows`（1200 行）；随后用例的允许名单只放了 PostgreSQL 源的端点，登记 Doris 数据源时连接测试被连接器以 403 拒绝，改为两个端点都放。`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0（Tests run: 10）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/asset-api.test.ts tests/metadata-api.test.ts`（15 项）、`pnpm fmt:check`（首跑 exit=1，新测试文件未格式化，`oxfmt` 后 exit=0）、`pnpm exec vite build` 均 exit=0；`git status --short apps/web/pnpm-lock.yaml` 无变化。
  - 留给下一片：切片 10 的血缘查询按资产的数据源与表定位节点，节点标识（数据源主机端口加全限定表名）由数据源域提供；按所有者确认的口径（「批次决定」第 2 项）不带资产详情的血缘页签。本片与切片 7 的菜单种子（`governance-menu-004`、`005`）在本片自检里没有被应用——它们的 SQL 要到切片 15 重放覆盖层、以 JDK 21 构建 Admin 包时才由 Liquibase 真正执行，浏览器套件在那里给出证据。顺手改掉的一处笔误：`MetadataCollectionDorisLiveTest` 里三处夹具名「多oris」改为「Doris」。
- [x] Add: 切片 10 — 血缘存储与查询。迁移 `020`（`lineage_edge`，形状取自切片 2）；登记契约（服务接口）与上下游查询接口；按「待所有者决定」第 2 项决定是否带资产详情的血缘页签。
  自检：两类后端自检。
  - 做了什么：迁移 `020-lineage-edge.sql`（`lineage_edge`：来源与目标的节点标识与显示属性快照、任务编码 / 名称 / 类型，租户内（来源，目标，任务编码）唯一，来源与目标两个部分索引）并登记 changelog；登记契约 `tech.wdata.linkage.LineageLinks`（中立契约包里的服务接口，没有 HTTP 入口；`LineageRegistration` / `LineageTask` / `LineageEnd` 三个记录），资产域的 `LineageService` 实现它并拥有 `lineage_edge` 的 SQL（来源与目标两两成边，整次登记同事务，先解析全部节点标识再写入，重复登记只保留一行并刷新快照）；一跳上下游查询 `GET /wdata/assets/{id}/lineage?projectId=…`（权限随资产详情，带当前项目经数据源域判定）；数据源域新增 `lineageNode`（带调用者）与 `lineageNodeInternal`（不带调用者）统一生成节点标识（`主机:端口/库.模式.表`，Doris 为 `主机:端口/库.表`）；`ModuleBoundaryTest` 的资产包守卫放开 `lineage_edge`（改由资产包拥有），`linkage` 守卫加上 `modeling` / `metadata` / `asset` 三个包，新增「`lineage_edge` 只能出现在资产包」一条；域文档 `docs/design/asset-management.md` 加「血缘」一节，数据源域文档加 `lineageNode` 两条，module-boundaries 的包表与新增的「血缘登记的跨包契约」一节、system-architecture 的业务能力地图一行、能力清单同步。资产详情不带血缘页签（所有者确认的「批次决定」第 2 项：页签随 M5 的第一个来源接入）。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'AssetLineagePostgresTest,ModuleBoundaryTest'` exit=0（Tests run: 16, Failures: 0, Errors: 0：血缘 5、包边界 11；首轮即通过）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0（Tests run: 11）。本片没有前端改动，前端自检不适用。
  - 留给下一片：切片 11 起的质量域依赖方向是 `quality` → `asset` → `metadata`；质量任务登记稽查对象时复用数据源域的发现类方法；切片 15 的文档对齐要补 `docs/context/codebase-map.md` 的测试一行（本批各片新增的用例类此前没有逐个登记进去）。

## Phase 4 — 质量（M7-WI27）

Targets: `/services/wdata-server` 的 `tech.wdata.quality`、Admin 覆盖层、`apps/web`
Skill: `none`

- [x] Add: 切片 11 — 质量任务、稽查对象与列表。迁移 `021`（`dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`）：质量任务列表、新增向导的前两步（基本信息与稽查对象、规则列表骨架）、修改、详情；菜单种子；域文档 docs/design/quality-management.md 建档；`ModuleBoundaryTest` 扩到 `tech.wdata.quality`。
  自检：两类后端自检加前端自检。
  - 做了什么：迁移 `021-quality-task.sql`（三张表；稽查对象名称在任务内唯一）并登记 changelog；`tech.wdata.quality` 包——`QualityTaskService`（列表、详情带稽查对象与评测规则、新建、修改、候选数据源与字段）、`QualityTaskController`（`/wdata/quality/tasks` 及其子路径）与规则类型登记表 `QualityRules`（七个 qData 注册表键；类型专属的校验与表达式随切片 12）；任务整次保存：稽查对象与评测规则随任务整体替换，所有拒绝（数据源不在项目里 404、表或字段不可发现 400、片段不合法 400、类型不支持 400、类目缺失 400、资产不存在 400、负责人不存在 404）都在写入之前判定；资产域新增 `AssetService.exists`；`ModuleBoundaryTest` 加 quality 包的表归属与反向 import 两条守卫；菜单种子 `governance-menu-006`（「数据质量」`/asset/quality`、数据质量任务 C 菜单与 once / info / edit / add 四条按钮，id `900000000000000115`–`…120`）；域文档 `docs/design/quality-management.md` 建档，能力清单、domain-design-guidelines、roles-and-permissions、module-boundaries 同步；前端 `apps/web/src/lib/api/quality.ts` 与 `apps/web/src/routes/(main)/(app)/asset/quality/task/`（列表、两步向导、详情抽屉）、`apps/web/tests/quality-api.test.ts`。同时修掉切片 7 资产注册抽屉的一处缺陷：选表时把库名当作模式传给发现接口（Doris 二者相同，PostgreSQL 模式不同于库名时会被 404 拒绝），改为先取数据源登记的模式。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'QualityTaskPostgresTest,ModuleBoundaryTest'` exit=0（Tests run: 17, Failures: 0, Errors: 0：质量任务 4、包边界 13；首轮即通过）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0（Tests run: 13）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/quality-api.test.ts tests/asset-api.test.ts tests/metadata-api.test.ts`（19 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0；`git status --short apps/web/pnpm-lock.yaml` 无变化。菜单种子与资产注册抽屉的修正要到切片 15 才有浏览器证据。
  - 留给下一片：切片 12 在 `QualityRules` 里加七类规则各自的表单校验与 PostgreSQL / Doris 两份表达式，向导第二步加类型专属字段（`rule` 现在原样保存，只要求是对象）；切片 13 的执行、日志与切片 14 的问题数据、抽查、资产质量页签都在 `tech.wdata.quality` 内。
- [x] Add: 切片 12 — 规则向导与规则表达式。七类规则的表单、校验与规则列表的增改删；规则表达式按 PostgreSQL 与 Doris 各一份，语句生成的单元测试覆盖七类规则与忽略空值的两种取值。
  自检：两类后端自检加前端自检。
  - 做了什么：`QualityRules` 从类型登记表扩成七类规则的唯一出处——每类的表单校验（字段个数、必填、取值范围与一致性，不符合返回 400「评测规则无效」）、PostgreSQL 与 Doris 各一份的通过与失败条件（空值语义沿用 qData：带「忽略空值」的规则忽略时空值不算错误、不忽略时算错误）、核对 / 明细 / 正常数据三种语句的形状、按方言的标识符与字面量转义；`QualityTaskService` 在字段经发现确认后调用类型专属校验；前端向导第二步加类型专属字段 `rule-config.tsx`（小数位数、字符类或正则、长度、数值范围与边界、枚举值、填写策略、时间先后条件），各类型的缺省表单与时间顺序规则「检查字段 = 条件里出现的字段」的推导放在 `apps/web/src/lib/quality-rule-form.ts`，任务详情显示已保存的表单；规则列表的增改删在向导里完成并随任务整体保存（不设逐条增删的接口，见切片 11 的决定记录）。域文档 `docs/design/quality-management.md` 加「评测规则」一节（表单与校验表、表达式表、空值语义、语句形状），能力清单加一行。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='QualityRulesTest,ModuleBoundaryTest'` exit=0（Tests run: 23, Failures: 0：规则 10、包边界 13）；`bash scripts/isolated-doris-stack.sh --backend-tests 'QualityTaskPostgresTest,QualityRulesTest,ModuleBoundaryTest'` exit=0（Tests run: 27, Failures: 0, Errors: 0；首轮即通过，其中保存时拒绝不合类型表单的新用例在 `QualityTaskPostgresTest`）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/quality-api.test.ts tests/asset-api.test.ts tests/metadata-api.test.ts`（21 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0；`git status --short apps/web/pnpm-lock.yaml` 无变化。规则条件在真实 PostgreSQL 与 Doris 上的执行留到切片 13 的用例。
  - 留给下一片：切片 13 的执行用 `QualityRules` 的条件与语句形状，经 `DatasourceService.select` 执行（核对语句最大行数 1，明细语句 1000），在真实 PostgreSQL 与 Doris 上逐类验证，重点看两处只在真实库上才能确认的行为——Doris 字面量里反斜杠写两次后 `REGEXP` 收到的是单反斜杠，以及 Doris 的 `INSTR` / `CAST(… AS STRING)` 对数值与日期列的结果。
- [x] Add: 切片 13 — 执行与日志。迁移 `022`（`dpp_quality_log`、`dpp_evaluate_log`、`dpp_evaluate_error_data`，最后一张的形状取自切片 2）：「执行一次」（进程内异步、单飞约束、重复触发 409、重启后遗留运行中行落定为已中断）、核对与明细语句、日志列表与详情；真实 PostgreSQL 与 Doris 上各一组用例（七类规则各一条，含不忽略空值时空值算错误、过滤条件、行数上限）；故障用例：某条规则出错时该规则记失败、其余规则照常，整次运行记失败。
  自检：两类后端自检加前端自检。
  - 做了什么：迁移 `022-quality-execution.sql`（运行行上「运行中」状态的部分唯一索引保证同一任务只执行一次；结果表带 w-data 新增的 `task_id`、`rule_type`、`success_flag`、`fail_cause`、`row_columns`；问题数据表取切片 2 原型的形状）并登记 changelog；数据源域新增不带调用者的只读查询入口 `selectInternal`（语句规则、执行路径与 `select` 相同，判定集合是「数据源启用且仍分配给运行记录上记载的项目」，执行前后各核对一次）；`QualityLogService`（触发——鉴权后写运行记录并记下触发人与当前项目，调用者必须能在当前项目里发现每个稽查对象的数据源；日志列表与详情）与 `QualityRunner`（进程内单线程异步：每条规则核对完立即写结果行与问题行，一条规则出错只把这一条记为核对失败，整次运行记失败；遗留的运行中行落定为 `3` 已中断）；端点 `POST /wdata/quality/tasks/{id}/run?projectId=…`、`GET /wdata/quality/logs`、`GET /wdata/quality/logs/{id}`；前端任务列表的「执行一次」与确认，日志页 `apps/web/src/routes/(main)/(app)/asset/quality/log/`（列表、详情抽屉，执行中的记录自动刷新直到落定）；菜单种子 `governance-menu-007`（质量任务日志 C 菜单 `da:qualityLog:index` 与详情按钮 `da:qualityLog:edit`，id `900000000000000121`–`…122`）；域文档加「执行与日志」一节，数据源域文档补不带调用者的内部方法，`docs/architecture/integration-and-transaction-patterns.md` 补「进程内异步执行与单飞约束」（批次单 Task Route 要求的内容，采集与质量两处一并写入——此前切片 3、4 没有写，本片补上），module-boundaries 的 quality 行改为现状，能力清单加一行。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='QualityRulesTest,ModuleBoundaryTest'` exit=0（Tests run: 23）；`bash scripts/isolated-doris-stack.sh --backend-tests 'Quality*Test,ModuleBoundaryTest'` exit=0（Tests run: 39, Failures: 0, Errors: 0：执行 6、任务 4、规则 10、切片 2 的原型 6、包边界 13）。此前三轮未通过，都不是产品缺陷：一轮 exit=2 是我给的类名模式有 85 个字符、超过运行器的 80 个字符上限，在动 Docker 之前被拒；两轮 exit=1 是我方用例的期望值写错——第 11 行的名称为空，我在长度与字符两类规则上漏数了它（两类各多 1 条失败），循环里又对带过滤条件的规则要求总数为 11（实际是 5）；修正后期望与数据库逐条一致。真实 Doris 上确认了两处只有在真实库上才能确认的行为：字面量里写两次的反斜杠到 `REGEXP` 是单个 `\d`，`INSTR` 与 `CAST(… AS STRING)` 对整数列成立。`pnpm typecheck`、`pnpm lint`（首跑 2 条 `react-hooks/exhaustive-deps`，把 `refetch` 先取成变量后 exit=0）、`pnpm exec vitest run tests/quality-api.test.ts tests/asset-api.test.ts tests/metadata-api.test.ts`（22 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0；`git status --short apps/web/pnpm-lock.yaml` 无变化。菜单种子到切片 15 才有浏览器证据。
  - 留给下一片：切片 14 的问题数据（分页、备注、忽略）、抽查（问题数据与正常数据的预览，用 `QualityRules.failingStatement` / `passingStatement` 经 `selectInternal` 或带调用者的 `select`）与资产详情的质量页签（按 `asset_flag='1'` 找任务及其最近的运行）；`da:qualityLog:edit` 用于备注与忽略的写入，`da:qualityLog:spotCheck` 用于抽查。
- [x] Add: 切片 14 — 问题数据、抽查与资产质量页签。问题数据（分页、备注、忽略、修改前快照）、抽查（问题数据与正常数据的预览）；资产详情的质量页签（该资产最近的核对结果与「新建质量任务」入口）；菜单种子。
  自检：两类后端自检加前端自检。
  - 做了什么：多出一个变更集 `023-quality-evaluate-context.sql`——抽查要在运行之后重建某条规则的语句，切片 13 的结果行没有保存数据源、过滤条件与检查字段的精确列表（展示用的字段串以逗号连接，字段名本身可能含逗号），给 `dpp_evaluate_log` 追加三列可空列 `datasource_id`、`where_clause`、`rule_columns`（JSONB），`QualityRunner` 写结果行时一并写入；`QualityLogService` 加四个方法——`problems`（按核对记录分页读问题行，带列顺序）、`updateProblem`（备注与忽略标记，请求里省略的字段保持原值）、`spotCheck`（用结果行上的规则快照与上下文重建失败语句或通过语句，经带调用者的 `DatasourceService.select` 以当前项目的身份、最大行数 100 读目标）、`assetResults`（资产的质量任务与各自最近一次执行及结果）；端点 `GET /wdata/quality/logs/{id}/evaluates/{evaluateLogId}/problems`、`PATCH /wdata/quality/problems/{id}`、`GET /wdata/quality/logs/{id}/evaluates/{evaluateLogId}/spot-check`、`GET /wdata/quality/asset-results`；前端日志详情里每条核对成功的规则有「问题数据」（分页表格、逐行忽略 / 恢复与备注）与「抽查」（问题数据 / 正常数据两个预览）两个入口，资产详情加「质量」页签（质量任务与最近一次结果、「新建质量任务」带资产编号打开向导）；菜单种子新增 `governance-menu-008`（抽查按钮 `da:qualityLog:spotCheck`，id `900000000000000123`）；域文档加「问题数据与抽查」一节并补「限制与未验证边界」，资产域文档的质量页签一句、能力清单、module-boundaries 同步。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='QualityRulesTest,ModuleBoundaryTest'` exit=0（Tests run: 23）；`bash scripts/isolated-doris-stack.sh --backend-tests 'Quality*Test,ModuleBoundaryTest'` 首轮 exit=1，修正两处真实缺陷后 exit=0（Tests run: 42, Failures: 0, Errors: 0：问题数据 3、执行 6、任务 4、规则 10、切片 2 的原型 6、包边界 13）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/quality-api.test.ts tests/asset-api.test.ts tests/metadata-api.test.ts`（24 项）、`pnpm fmt:check`、`pnpm exec vite build` 均 exit=0；`git status --short apps/web/pnpm-lock.yaml` 无变化。菜单种子到切片 15 才有浏览器证据。
  - 自检抓到的两处真实缺陷（首轮 exit=1 的原因，都不是用例写错）：一是 `assetResults` 把任务编号（模型里是字符串）直接绑定到 bigint 列 `quality_id`，PostgreSQL 报 `operator does not exist: bigint = character varying`；排查时按同一写法把新写的三个包扫了一遍，又找到同在 `assetResults` 里的第二处（最近一次运行的编号绑定到 `quality_log_id`），其余字符串编号都已在 SQL 里显式 `::bigint`。二是 `updateProblem` 用 `COALESCE(:remark, remark)` 区分「传空清除」与「没传保持原值」，二者都是空值，空白备注清不掉；改为按请求给了哪些字段拼 `SET`。第一处与批次 A 切片 12、本批切片 5 是同一种错误（模型里的字符串编号绑定到 bigint 列，三次都是真实数据库抓到的）。
  - 留给下一片：切片 15 的浏览器套件走通质量页签、执行、日志与问题数据，并在真实 Admin 里应用 `governance-menu-004`–`008`；文档对齐时把「字符串编号绑定 bigint 列」这个已重复三次的模式报给协调者，由协调者决定是否按 `AGENTS.md` 硬规则 9 立 lesson（`docs/lessons/` 不在执行者的可改范围内）。

## Phase 5 — 批次收尾

Targets: `docs/`、`apps/web/e2e`、`/scripts/isolated-doris-stack.mjs`
Skill: `none`

- [ ] Add: 切片 15 — 治理浏览器套件与文档对齐。Playwright 套件（配置 apps/web/playwright.governance.config.ts，真实 Admin、业务服务、一次性 PostgreSQL 与 Doris）：有权限的管理员看得到菜单并走通 采集任务 → 立即采集 → 最新元数据 → 注册资产 → 预览与数据查询 → 质量任务（若干类规则）→ 执行 → 日志与问题数据 的主流程；不在项目里的操作员与访客的权限边界。能力清单补齐本批全部行（不迁的项也列出并写明原因）；域文档与各跨域文档对齐；运行器放行该套件。
  自检：`bash /scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.governance.config.ts'`（须设 `WDATA_ADMIN_JAR`）、前端自检、文档门禁。
  - 留给批次末：各验证键各跑一次并写进 Verification；独立审计者与执行者及评审者都不同。

Exit Criteria:

- [ ] 全部切片本地提交，每片的勾选处有三行小结（做了什么、自检命令与退出码、留给下一片的事）。
- [ ] 上述验证键各跑一次并把结果写进 Verification；失败按新提交返修，不回滚切片。
- [ ] 域文档、能力清单对齐，或写明「无需更新」的原因。

## Execution

- 协调者记录（2026-12-18，立项）：「待所有者决定」的四项在派发草案评审时向所有者提出，没有得到答复，按各项写明的默认值推进——删除不做、血缘只交付存储 / 登记契约 / 查询接口、域内其余四项能力不在本批、问题数据不改写源表。所有者在批次关闭前作出答复时，由协调者写进「批次决定」；批准删除时作为追加切片写进 Phase 4。
- Executor: s-batchB-exec-01
- 协调者派发说明（2026-12-18）：执行者从切片 1 起按序做完全部切片，每片自检后本地提交并勾选；切片 15 完成后停下，批次末的验证键、独立审计与推送由协调者负责。
- 协调者记录（2026-12-18，所有者答复）：「待所有者决定」的四项，所有者答复「按照默认值推进」，已改写进「批次决定」；执行者的做法不变。
- 协调者记录（2026-12-18，中断与暂停）：执行者在开始切片 9 时被模型的 5 小时使用上限打断（14:17，错误 1308），14:19 由同一个执行者从断点续跑；14:20 所有者要求「暂停本轮及后台任务，待后续再次启动」，协调者停掉执行者与看门狗，并清掉运行器被中断后留下的一次性容器（三个 `wi18-*` 容器，按运行器的标签与精确名称核对后删除）与锁目录，九个预存容器未被触碰。暂停时的状态：切片 1 至 8 已提交（HEAD `3fbcd56`），切片 9 的在途改动（`AssetController`、`AssetService`、资产详情抽屉与 API 客户端四个文件，加一个未跟踪的真实用例类，共 148 行）存为贮藏（说明以「batch B slice 9 in-flight」开头），工作区干净。接续办法：`git stash pop` 取回在途改动后从切片 9 继续，之后的切片与批次末步骤不变；再次启动时执行者句柄不变。
- 决定记录（切片 1）：`WITH` 包裹实测——真实隔离 Doris（4.1.5 all-in-one）上 `SELECT * FROM (WITH … SELECT …) AS wdata_sel LIMIT n` 执行成功，PostgreSQL 同样可行，两个连接器一律包裹，不启用「不包裹加驱动行数上限」的退路；结论已写进 `docs/design/datasource-management.md`。过滤片段的落点——片段随质量域生成的语句走（核对语句的片段必须在聚合前的基表上生效，包不进 `select` 的外层包装），数据源域以公开方法 `requireFilterFragment` 单独执行片段校验，质量域先校验再加括号嵌入，校验实现仍只在数据源域一份；与「批次决定」的差异仅在校验的调用方式，规则本身逐条一致。隔离运行器的夹具扩充：`fixture."customer_%"` 新增 3 行合成数据、`wi18_doris` 新增 `doris_select_rows`（1200 行）并授予 reader，替身测试 43 项不受影响。
- 决定记录（切片 2）：原型用例的耗时证据取自 surefire 报告的逐用例耗时（隔离运行器有意不透传测试进程的标准输出，运行器日志纪律不为此改动）；两张表的形状如分析记录所列——`dpp_evaluate_error_data` 是 w-data 自己的表（qData 无对应关系表），列名在本批实现时按仓库惯例对齐审计列；`lineage_edge` 的节点标识沿用 qData 的「主机:端口/库.模式.表」，多跳走查在接口实现时复用「先按节点对去重再递归 + UNION 去重 + 深度上限」的形状（原型已证 1 万条并行任务边不成环也不发散）。
- 决定记录（切片 14）：与批次单的偏离——本片多一个变更集 `023`（批次单只给本片列了菜单种子）：抽查要在运行之后重建语句，`dpp_evaluate_log` 需要数据源、过滤条件与检查字段的精确列表，切片 13 的 `022` 已随切片提交、变更集只追加，所以用一条只加可空列的 `ALTER` 补上；执行器的结果行随之多写这三列。「修改前快照」按所有者确认的口径处理：问题数据的「修复」不做，本批没有任何改写源业务数据的路径，`before_data` 列随切片 2 的形状保留但不写入（备注与忽略不改行数据，不产生「修改前」）。抽查经带调用者的 `select`（带当前项目）而不是执行时的 `selectInternal`：抽查是人发起的请求，按「凡要读目标数据源的请求都带当前项目」的批次决定走。读取问题数据随日志的 `da:qualityLog:index`，备注与忽略要 `da:qualityLog:edit`，抽查要 w-data 新登记的 `da:qualityLog:spotCheck`；资产质量页签的结果随 `da:qualityTask:index`（没有这个权限时页签显示无权提示）。忽略标记只是读侧的标记，不改核对结果里的问题数。
- 决定记录（切片 13）：qData 表里不迁的列与 w-data 的新增——`dpp_quality_log` 的 `score`（评分：本批不计算）、`path`（日志文件下载不在本批）与 `valid_flag`；`quality_id` 由 LONGTEXT 改为 BIGINT（存任务编号），`name` 由 128 放宽到 256（任务名称快照），`end_time` 改为可空（运行中的行还没有结束时间）；新增 `trigger_by`、`project_id`（与采集实例相同的两列）与状态 `3` 已中断。`dpp_evaluate_log` 的 `dimension_type` 不迁；`total` 改名 `total_count`（避免与保留字相近的列名）；新增 `task_id`、`rule_type`、`success_flag`、`fail_cause`、`row_columns`——qData 的结果表没有逐条规则的成败标记，而批次单要求「某条规则出错时该规则记失败」；结果行保存规则的完整快照，因为评测行随任务保存被整体替换、编号不是稳定引用。`dpp_evaluate_error_data` 沿用切片 2 的形状，`before_data`（修改前快照）本批保留为空：所有者确认不做问题数据的「修复」，本批没有任何改写源数据的路径，快照列留给将来的修复。`row_data` 的问题行至多保存 1000 条，问题数以核对语句的计数为准。读取日志详情的权限取 `da:qualityLog:index`（qData 的详情按钮挂的是 `dp:qualityLog:edit`，w-data 把它登记为 `da:qualityLog:edit` 并用于对问题数据的写入）——读取不要求写权限，与批次单「权限串沿用原文」不冲突，串本身没有变。没有单独的运行日志行表：运行行的 `fail_cause` 与每条规则结果行的 `fail_cause` 承载原因，原因一律是固定文案，最多带数据源域给出的数据库错误代码，不带驱动原文。
- 决定记录（切片 12）：规则表单与表达式中与 qData 的差异——字符校验沿用 qData 的四个字符类及其拼法（`validateInputWithRegex`：`0-9`、`a-zA-Z`、`\s`、`[:punct:]`，拼成 `^[类]+$`），Doris 上写成 `REGEXP(字段, '模式')`，字面量里的反斜杠写两次（Doris 的字面量把反斜杠当转义，qData 直接拼 `REGEXP_LIKE`）；长度、小数位数与字符类都先把字段转成文本再算（`CAST`），这样数值与日期列也能校验，qData 直接对原列用 `LENGTH` / `INSTR`；数值范围缺省不含边界（qData `parseBoolean` 的缺省），数值去掉多余的零（qData 用 `%f` 固定六位小数）；枚举规则不让用户选代码表（`dataElemId`，属建模域的代码字典），直接填枚举值；时间顺序规则的比较符只取 qData `COMPARISONS` 的七个取值，两侧都必须是规则的检查字段；字段组完整性的 `fillStrategy` 缺省为 1（与 qData 相同）。第八类 `COMPOSITE_UNIQUENESS_VALIDATION` 与 qData 规则库下拉不迁（批次单 Non-Goals）。生成的语句经只读查询入口执行，因此入口的语句规则对它同样生效——带反引号的 Doris 字段名里若出现禁用词（如 `update`）整条被拒，这是有意的保守取舍，记在域文档。
- 决定记录（切片 11）：qData 表里不迁的列——`dpp_quality_task` 的 `contact` 与 `contact_number`（负责人只存用户编号 `contact_id`，姓名与电话由人员目录取得，与建模域一致）、`status`（上下线开关不在本批）、`priority`、`worker_group`、`retry_times`、`retry_interval`、`strategy`、`cycle`、`delay_time`（只服务调度）、`system_job_id`、`node_id`、`node_code`、`task_id`、`task_code`（DolphinScheduler 的回写）；`dpp_quality_task_obj` 与 `dpp_quality_task_evaluate` 的 `valid_flag`、`del_flag`（两张子表随任务整体替换，不留逻辑删除标记）与评测规则的 `warning_level`、`dimension_type`、`status`、`err_description`、`suggestion`（本批的规则表单没有这些字段；其中 `warning_level` 在 qData 是非空列）。`eva_column` 由 qData 的逗号分隔字符串改为 JSON 数组（字段名本身可能含逗号），`where_clause` 放宽到 2000 个字符（片段规则的上限）。类目编码沿用 qData 的非空约束（qData 表单同样必填），但质量域不校验类目存在性（页面直连建模接口取候选，与资产域同一口径）。稽查对象与评测规则不提供逐条增删的接口：整次保存时整体替换；因此评测行的编号不是稳定引用，切片 13 的日志必须在日志行里保存规则快照，不能靠评测行回指。依赖方向上质量域只用资产域的 `AssetService.exists`（不带调用者的存在性判断，调用方已按自己的写权限鉴权），不直接读 `da_asset`。`docs/architecture/module-boundaries.md` 的 import 边数改为按枚举生成：十九条（切片 10 提交时写的十四条漏了切片 10 自己新增的 `asset` → `linkage`）。顺手修正切片 7 的资产注册抽屉：发现接口要的是数据源登记的模式而不是库名。
- 决定记录（切片 10）：批次单没有指定血缘落在哪个包、登记契约放在哪里，执行者按最保守的口径定——`lineage_edge` 与它的 SQL 放在资产域（批次单只列了三个新业务包，查询又是按资产的数据源与表），不另起第四个包；登记契约放在中立契约包 `tech.wdata.linkage`（与调度关联的契约同一做法），因为批次单规定其他业务包不 import 这三个新包，将来的任务域只能经中立契约登记。节点标识里的主机与端口只有数据源域可以读，所以由数据源域提供 `lineageNode` / `lineageNodeInternal`，登记方与查询方共用同一个生成方法；接口响应不回显节点标识。与原型的三处差异：节点标识列由 384 放宽到 512（按登记侧各段的上限算，最长的标识可达 450 个字符）；重复登记由原型的「不重复写入」改为「保留一行并刷新显示属性快照」（快照应当跟上改名，唯一约束不变）；查询接口只做批次单要求的一跳，原型的多跳走查不进接口。
- 决定记录（切片 9）：数据查询的权限只有 qData 种子的 `da:dataQuery:list`；预览不另设权限串，随资产详情的 `da:asset:query`（预览只是在详情里看这张表的行），并且调用方必须是当前项目成员、数据源仍分配给当前项目（数据源域的判定）。qData 的隐藏菜单 2322（数据资产字段）不建页面行——它的页面在 w-data 是资产详情里的字段页签，没有自己的路由——它的三个权限串作为按钮登记在资产地图下，与建模域隐藏菜单的处理一致（批次 A 的所有者默认值）。`maxRows` 不做钳位：缺省 200，越界由数据源域返回 400「行数上限无效」。隔离运行器的 Doris 账号权限不变：`wi18_writer` 没有 LOAD，真实 Doris 上的预览用例改读运行器现成的查询夹具 `wi18_doris.doris_select_rows`。
- 决定记录（切片 9，更正切片 3 的两处文档事实）：`docs/architecture/module-boundaries.md` 里包间 import 边数在切片 3 写成「九条」且漏了 `metadata` → `project`（控制器复用 `ProjectModels.Result`），metadata 一行还写了「不依赖 `tech.wdata.project`」，与代码不符；按源码 import 语句逐包枚举后改为十四条并列全（`ModuleBoundaryTest` 本身与代码一致，只是散文写错）。同一切片在该文档的包表里插入 metadata 行时多带了一个空行，空行会结束 Markdown 表格，metadata 行（及其后的 asset 行）此前不在包表内，已去掉。
- 决定记录（切片 7）：qData 表里不迁的列——`da_asset` 的 `source`（登记来源只有一条路径）、`valid_flag`（状态已表达）、`create_type`（只有完整资产创建）、`portal_visible` 与门户相关列；`da_asset_column` 的 `data_elem_code_flag` / `data_elem_code_id`（代码关联随基础管理域）、`sensitive_level_id`（敏感等级不在批内）、`rel_clean_flag` / `rel_audit_flag`（清洗与稽查规则关联不在批内）、`rel_data_elme_flag`（`data_elem_id` 非空即已关联）。w-data 新增 `datasource_name` / `datasource_type` 快照列（qData 只存编号，目录展示不回查数据源表）。资产服务端不校验类目 / 分层 / 分域 / 业务分类 / 数据元引用的存在性（页面直连建模接口取候选，与 metadata 域同一口径）。行数统计失败（被拒、超时、结果未知）一律留空。登记后的资产状态取 qData 的 `2` 已发布。
- 决定记录（切片 4）：qData 表里不迁的列——`mc_table` 的 `task_id`（预留）、`safety_level_id`、`storage_type`、`storage_size`、业务与技术责任人和电话、`master_flag`、`temp_flag`、`data_quality`、`audit_status`、`audit_time`、`tb_index`、`row_count`（元数据层不读数据）、`partition_key`、`storage_engine`、`responsible_dept`、`primary_key`（字段的 `pk_flag` 已表达）、`tb_create_time`、`data_update_time`、`portal_visible`；`mc_column` 的 `task_id`、`safety_level_id`、`fk_flag`、`business_definition`、`measuring_unit`、`data_quality`、`audit_status`、`audit_time`、`portal_visible`、`auto_increment_flag`、`partition_flag`、`column_standard`、`value_rule`、`responsible_dept`、`business_leader`、`unique_flag`；`mc_table_log` 的 `data_type`、`task_id`、`safety_level_id`、存储与负责人等快照列；`mc_column_log` 的 `data_type`、`task_id`、`safety_level_id`、`bus_definition`、`measuring_unit`、`data_quality`、`change_type`。审计乐观锁列因 qData 的域内 `version` 列被占用而命名 `version_no`（`mc_table`、`mc_column` 两张表）。手工登记（切片 5 的「处理」抽屉）写同一套 `mc_table` / `mc_column` 行并写「新增 / 变更」日志，实例编号为空以区别于采集。隔离运行器给 `wi18_ro` 加 schema 级 CREATE，供比对用例自建自清表。采集范围取自定义库时只有范围行点名数据源登记的库（模式一致或为空）才采集；实例执行失败时实例日志记录异常的最深层原因类名与消息（不含连接信息与凭据），便于排查采集侧的数据库错误。
- 决定记录（切片 3）：qData 表里不迁的列——`mc_task` 的 `source_system_id`、`source_system_name`（来源系统是「待所有者决定」第 3 项，不在本批）、`leader_phone`（电话由人员目录取得，与建模域一致）、`collection_mode`（增量 / 全量 / CDC 属于同步，本批是元数据比对）、`status`（上下线只服务调度）、`collect_type`（DDL 采集不在批内）、`blacklist`、`responsible_dept`；`mc_task_scope` 的 `valid_flag`（行随任务整体替换，物理删除）、`description`；`mc_task_instance` 的 `source_system_*`、`collection_mode`、`valid_flag`、`description`，w-data 新增 `trigger_by` 与 `project_id` 两列；`mc_db` 的来源系统两列、`ip`、`port`、`datasource_config`（数据源以编号实时引用，不存连接快照）、`safety_level_id`、`belonging_layer`、`belonging_system`、业务 / 技术责任人和电话、`storage_size`、`data_quality`、`audit_status`、`audit_time`、`portal_visible`、`storage_engine`、`responsible_dept`、`data_row_count`、`description`。任务本身没有项目列：新增与修改请求带当前项目，用于「候选数据源必须当前项目可发现」的判定（与发现类端点同一套规则，不放宽），任务行只记数据源编号与类型快照。`mc_db` 加了 qData 没有的部分唯一索引（租户内每数据源每（库，模式）一行），不同任务采同一数据源复用同一行、版本随落库切片推进。`mc_task_instance` 的单实例约束由 `status='1'` 上的部分唯一索引承担，进程重启遗留的运行中行（开始时间早于进程启动时刻）在下次查看或触发时落定为 3 已中断。

## Draft Review Record

- dispatch review #review-batchB-2026-12-18-1210-2026-12-18-1210-governance-feature-batch-plan-1-99185b3f to s-batchB-review-01
- 2026-12-18：iteration 1，共识 reject #review-batchB-2026-12-18-1210-2026-12-18-1210-governance-feature-batch-plan-1-99185b3f
- 评审意见的处置（协调者）：两条 P1——`dpp_evaluate_error_data` 没有变更集登记它（改为随切片 13 的变更集 `022` 登记，原型只在隔离库建表）、过滤片段按语句规则校验自相矛盾且禁用词漏了集合运算（片段改为单独的规则：不含分号、括号配对、长度上限、禁用词加 `UNION`、`INTERSECT`、`EXCEPT`、`SELECT`、`WITH`、`FROM`、`FOR`）；六条 P2——只读查询沿用元数据发现的 5 秒超时（改为自己的执行路径）、没有累计结果大小上限（加 8 MB）、Doris 上公共表表达式能否被包裹没有实测（切片 1 实测并给出退路）、`mc_column_log` 没有实例编号列（改为只由表日志带实例编号）、非空约束列没有表单来源（列为不迁并逐表记录）、异步执行没有写明授权上下文（触发人与项目记在实例行上，运行前经数据源域复核关联）；四条 P3——两处前缀不一致的按钮权限串、「已中断」的取值（新增 3）、血缘行携带的属性、PostgreSQL 查询的数据范围，都已写进「批次决定」。
- dispatch review #review-batchB-2026-12-18-1210-2026-12-18-1210-governance-feature-batch-plan-2-aae08fe8 to s-batchB-review-01
- 2026-12-18：iteration 2，共识 pass #review-batchB-2026-12-18-1210-2026-12-18-1210-governance-feature-batch-plan-2-aae08fe8
- 第 2 轮是同一评审者对改动行的窄范围复核：十二条意见全部确认已解决；留下一条不阻断的提醒——异步运行不带访问令牌，而发现与 `select` 都要调用者，需要不带调用者的内部方法——已在「批次决定」的授权一条写明其判定集合。

## Closure Findings

## Verification

## Closure

## Deferred But Adjudicated

## 增量待办

上游 v2.0.0 相对 1.6.11 在治理域的变化，立项时由信息性差分得出，只作信息；涉及本批能力的在批次内看一眼，其余留到优化阶段或所有者决定换基线时处理。

- 差分口径：v2.0.0 为标签对应的提交 `bb79a0c1ba47787e2ec15b1581349322374c4cbc`，对两个提交的 tree 做只读比较（只比路径与对象编号，不取文件内容）；报告由协调者会话留存，不进仓库。
- 元数据采集模块基本没变：控制器 13 → 13，8 个文件有改动；前端 `mc` 与 `meta` 目录多是文件改名（如 `BaseInfo.vue` 改为 `baseInfo.vue`），新增 `CollectionSourceCell.vue` 与 `tableColumns.js`。
- 质量任务：`DppQualityTaskController`、`DppQualityTaskEvaluateController`、`DppQualityLogController`、`DppEvaluateLogController` 有改动，`DppQualityTaskObjController` 被删除；前端新增任务详情页的四个文件（index、info、inspectionObject、inspectionRule），七个规则组件都有改动。
- 资产模块控制器 23 → 28，新增资产集市（`DaAssetMartController` 及申请、类目）与术语（`AssetColumnTermController`、`DaTermCatController`）；前端删除了血缘页签的两个组件与 `assetDetail.vue`、Excel 与视频登记表单，数据查询页面重做。
- 治理模块控制器 11 → 7，数据分级与白名单的控制器被删除。
- 对本批的影响：不改变对照基线，切片照常。上游删除血缘页签组件、Excel 与视频登记、数据分级与白名单，与本批的不迁清单方向一致；质量任务详情页、数据查询的重做、资产集市与术语留到优化阶段或所有者决定换基线时处理。
