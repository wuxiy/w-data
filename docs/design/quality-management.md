# 质量管理

## 范围

质量域覆盖 qData「数据资产 → 数据质量」：质量任务（列表、新建向导、修改、详情、执行一次）与质量任务日志（每次运行的核对结果、问题数据、抽查、备注与忽略），以及资产详情里的质量页签。对照固定 qData 基线 1.6.11，本域涉及 `dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`、`dpp_quality_log`、`dpp_evaluate_log` 五张 qData 表，沿用表名并加 `tenant_id` 与审计列；问题数据由 w-data 自己的表 `dpp_evaluate_error_data` 承接（替代 qData 的 MongoDB 集合 `quality_error_data`）。不做的：问题数据「修复」对源业务表的写回（所有者确认，只保留备注与忽略）、调度引擎与周期、上线 / 下线开关、审计规则库、第八类规则 `COMPOSITE_UNIQUENESS_VALIDATION`、采集与质量日志文件的下载、预览与查询的敏感脱敏。

质量任务按租户管理，不带项目列。凡要读目标数据源的请求——保存时核对稽查对象的表与字段、执行、抽查——都带当前项目，经数据源域的同一套判定（平台 `da:dataSource:query`、项目成员身份与项目角色、有效的项目关联），与元数据发现相同，不放宽；读取目标数据只经只读查询入口 `DatasourceService.select`，过滤片段先经 `requireFilterFragment`。

## 质量任务

任务由三部分组成：基本信息（任务名称 1..256、类目编码 1..128、负责人可选、描述可选 512）、稽查对象（每条是对象名称 1..128、数据源、表）与评测规则。新建向导分两步：第一步是基本信息与稽查对象，第二步是评测规则；修改走同一个向导。整次保存是一个事务：稽查对象与评测规则随任务整体替换，不是逐条增删的接口。

保存前的每一条拒绝都发生在写入之前，任何一条被拒整次保存不写入：

- 稽查对象至少一条、至多 100 条，对象名称在任务内不重复；数据源必须是当前项目内可发现的数据源（否则 404「数据源不存在或无权访问」），表必须是该数据源登记的模式（Doris 为登记的库）下发现的普通表（否则 400「稽查对象指定的表不存在或不可发现」）。
- 评测规则可空、至多 200 条；每条指定所属的稽查对象、评测名称 1..256、规则编码 1..32、规则名称 1..128、规则类型（七类之一，否则 400「评测规则无效」）、检查字段（必须都是该对象表上发现的字段，否则 400「评测规则指定的字段不存在或不可发现」）、过滤条件（WHERE 片段，可空，由数据源域按片段规则校验，违反返回 400「过滤条件无效」）与类型专属的表单。
- 类目编码必填（qData 的表单同样必填），候选来自建模域的简单类目，质量域不校验类目的存在性（页面直连建模接口，与资产域同一口径）；负责人经人员目录核验，不存在时 404；从资产详情的质量页签新建时带资产编号，资产不存在返回 400「关联的资产不存在」。

规则名称与编码由用户填写，审计规则库不在本批。任务的删除、上线 / 下线与调度周期不在本批。

## 评测规则

七类规则沿用 qData 前端注册表的键；每条规则指定一个稽查对象、检查字段、过滤条件与类型专属的表单。服务端按类型校验表单（不符合返回 400「评测规则无效」），字段必须都是该对象表上发现的字段；单字段类型恰好一个字段，字段组完整性与时间顺序类型检查多个字段（至多 20 个，不重复）。

| 类型（注册表键） | 表单字段 | 校验 |
| --- | --- | --- |
| `DECIMAL_PRECISION_VALIDATION` 小数位数 | `scale`、`skipInteger`、`ignoreNullValue` | `scale` 为 0 到 30 的整数，必填 |
| `CHARACTER_VALIDATION` 字符校验 | `useRegexFlag`；正则时 `regex`，否则 `allowedChars`（`1` 数字、`2` 字母、`3` 空格、`4` 特殊字符）；`ignoreNullValue` | 正则 1 到 500 个字符且必填；字符类至少选一个且只取这四个值 |
| `LENGTH_VALIDATION` 长度范围 | `minLength`、`maxLength`（至少一个）、`ignoreNullValue` | 0 到 100000 的整数，有下限时下限不大于上限 |
| `NUMERIC_RANGE_VALIDATION` 数值范围 | `minValue`、`maxValue`（至少一个）、`includeBoundary` | 数值；有下限时下限不大于上限；缺省不含边界 |
| `ENUM_VALIDATION` 枚举 | `validValues`（至多 1000 个，不重复）、`ignoreCase` | 每个值 1 到 256 个字符 |
| `GROUP_FIELD_COMPLETENESS` 字段组完整性 | `fillStrategy`（`1` 全部非空，`2` 全部为空或全部非空；缺省 `1`） | 只取 1 或 2 |
| `TIME_ORDER_VALIDATION` 时间顺序 | `conditions`（至多 20 条，每条 `leftField`、`operator`、`rightField`）、`ignoreNullValue` | 比较符取 `=`、`<>`、`!=`、`<`、`>`、`<=`、`>=`；两侧字段都必须在规则的检查字段里 |

开关类的字段接受 JSON 布尔、`0` / `1` 及其文本形式，缺省为关；数值字段接受数字或数字文本。

空值语义沿用 qData：带「忽略空值」的规则在忽略时空值不算错误、不忽略时空值算错误；数值范围与枚举是比较，空值参与比较既不算错误也不算通过，所以永不算错误；字段组完整性只看是否为空，空串算已填写。

表达式按数据源类型各一份（`QualityRules`），字段与表名都是元数据发现取得的标识符并按方言加引号（PostgreSQL 双引号、Doris 反引号），字符串字面量一律由数据源域的 `SqlLiterals.text(方言, 值)` 产生：单引号写成两个；`\`、`$`、`#` 三个字符在语句文本里被只读查询入口整段拒绝，所以由语句运行时的 `CHR(n)`（PostgreSQL）或 `CHAR(n)`（Doris）拼出，数据库看到的模式或值仍是原文本：

| 规则 | 通过条件（`S` 为转成文本的字段：PostgreSQL `CAST(字段 AS text)`，Doris `CAST(字段 AS STRING)`；`DOT` 为小数点位置：PostgreSQL `POSITION('.' IN S)`，Doris `INSTR(S, '.')`） |
| --- | --- |
| 小数位数 | `(LENGTH(S) - DOT = scale AND DOT > 0)`；`skipInteger` 时为 `(DOT = 0 OR …)` |
| 字符校验 | PostgreSQL `S ~ 模式`，Doris `REGEXP(S, 模式)`；字符类拼成 `^[类]+$`，依次为 `0-9`、`a-zA-Z`、`\s`、`[:punct:]`。模式的结尾锚点 `$` 不出现在语句文本里：数字与字母两类是 PostgreSQL 的 `('^[0-9a-zA-Z]+' || CHR(36))`、Doris 的 `CONCAT('^[0-9a-zA-Z]+', CHAR(36))`，带空格的一类再由 `CHR(92)` / `CHAR(92)` 拼出 `\s`；用户填写的正则同理 |
| 长度范围 | `LENGTH(S) >= minLength AND LENGTH(S) <= maxLength`（只写表单给了的一侧）；长度按 `LENGTH` 计，Doris 上是字节数，与 qData 一致 |
| 数值范围 | `字段 >= minValue AND 字段 <= maxValue`，不含边界时为 `>`、`<`；数值不带多余零 |
| 枚举 | `S IN ('值', …)`；`ignoreCase` 时为 `UPPER(S) IN ('大写的值', …)`；值里含 `\`、`$`、`#` 时同样由 `CHR(n)` / `CHAR(n)` 拼出 |
| 字段组完整性 | 策略 1：`字段1 IS NOT NULL AND …`；策略 2：`(全部 IS NULL) OR (全部 IS NOT NULL)` |
| 时间顺序 | 每条 `左 比较符 右`，通过条件用 `AND` 连接、失败条件用 `OR` 连接 |

忽略空值的单字段规则，通过条件是 `字段 IS NULL OR 通过片段`，失败条件是 `NOT (通过片段)`；不忽略时通过条件就是通过片段，失败条件是 `字段 IS NULL OR NOT (通过片段)`。时间顺序规则忽略空值时每条通过条件带 `左 IS NULL OR 右 IS NULL OR …`、失败条件是 `NOT (比较)`；不忽略时失败条件是 `左 IS NULL OR 右 IS NULL OR NOT (比较)`。其余类型的失败条件都是 `NOT (通过片段)`。

语句的形状：核对语句 `SELECT COUNT(*) AS wdata_total, SUM(CASE WHEN 失败条件 THEN 1 ELSE 0 END) AS wdata_problems FROM 表 [WHERE (过滤条件)]`；明细语句 `SELECT * FROM 表 WHERE (失败条件) [AND (过滤条件)]`；正常数据语句把失败条件换成通过条件。语句一律经只读查询入口执行，入口的语句规则照常适用——标识符或字面量之外出现禁用词或禁用函数（例如 Doris 上一个名叫 `update` 的反引号字段）时整条被拒。过滤条件是用户填写的原文（WHERE 片段），不是字面量：片段里出现 `\`、`$` 或 `#` 时保存任务即返回 400「过滤条件无效」，过滤条件不能使用反斜杠转义、美元引号或含这三个字符的值；片段的其余规则见 `docs/design/datasource-management.md`。

## 执行与日志

「执行一次」走 `POST /wdata/quality/tasks/{id}/run?projectId=…`，要求 `da:qualityTask:once`，在业务服务进程内异步执行，没有调度引擎：

- 触发请求在鉴权通过后写一行运行记录 `dpp_quality_log`（`success_flag` 为 `2` 运行中），把触发人与当前项目记在该行上，再把这一行交给执行器；触发时按读目标数据源的同一套规则判定——调用者能在当前项目里发现每个稽查对象的数据源，否则 403 / 404。同一任务同时只执行一次，由运行中状态上的部分唯一索引保证，重复触发返回 409「任务正在执行中，请等待本次执行结束」。
- 执行器不带用户的访问令牌：读目标数据源只经数据源域不带调用者的内部方法，判定集合恰好是「数据源启用，且仍分配到运行记录上记载的项目」；运行期间撤销触发人的权限不中断已在进行的运行，数据源被停用或移出项目则涉及它的规则记为核对失败。
- 每条规则核对完立即写自己的结果行 `dpp_evaluate_log`（总数、问题数、核对时间、规则的快照——编码、名称、类型、描述与表单，因为评测行会随任务保存被替换，结果行不能靠编号回指）与问题行 `dpp_evaluate_error_data`，同一个短事务。核对语句经只读查询入口以最大行数 1 执行，取总数与问题数；问题数大于 0 时再执行明细语句，最多保存 1000 行问题数据（行数据存 JSONB，值的顺序与列名记在结果行的 `row_columns`），问题数仍以核对语句为准。
- 一条规则出错只把这一条记为核对失败（`success_flag` 为 `1`，原因是固定文案：稽查对象、表或字段已不可发现；数据源不可用或已不在该项目中；过滤条件无效；核对语句未被接受；核对未能完成或问题数据未能取回，附入口的原因），其余规则照常核对，整次运行记失败，运行行的 `problem_data` 只累加核对成功的规则的问题数。明细语句未能完成时规则同样记为核对失败，已得到的总数与问题数保留。入口没有返回「已完成」时（数据库拒绝、超时或连接中断）不自动重发。
- 运行行在全部规则处理完后落定：`success_flag` 沿用 qData 的 `0` 成功、`1` 失败、`2` 运行中，新增 `3` 已中断——业务服务进程重启后遗留的「运行中」行（开始时间早于本进程启动时刻）在下一次查看日志或触发执行时落定为已中断，不自动重跑。

质量任务日志页（`GET /wdata/quality/logs`，可按任务筛选；`GET /wdata/quality/logs/{id}` 带每条规则的结果）要求 `da:qualityLog:index`。读取详情不另设权限；`da:qualityLog:edit` 授权对问题数据的备注与忽略。结果按开始时间倒序，执行中的记录在页面上自动刷新直到落定。

## 问题数据与抽查

- **问题数据**：日志详情里每条核对成功且问题数大于 0 的规则可打开它的问题数据（`GET /wdata/quality/logs/{id}/evaluates/{evaluateLogId}/problems`，服务端分页，要求 `da:qualityLog:index`）。响应带该次结果保存的列顺序与逐行数据（JSON，空值照存），最多是执行时保存的 1000 行。每行可写备注（至多 512 个字符，空白即清除）与忽略标记（`PATCH /wdata/quality/problems/{id}`，请求里省略的字段保持原值，要求 `da:qualityLog:edit`）。忽略只是读侧的标记，不改核对结果里的问题数，也不改写源业务表；`before_data`（修改前快照）列保留为空，本批没有改写源数据的路径。
- **抽查**：日志详情里每条核对成功的规则可抽查（`GET /wdata/quality/logs/{id}/evaluates/{evaluateLogId}/spot-check?projectId=…&kind=error|pass`，要求 `da:qualityLog:spotCheck`），读该规则的失败行（`error`）或通过行（`pass`）——用结果行保存的规则快照、检查字段、数据源与过滤条件重建语句，仍受原来的过滤条件约束，经只读查询入口以最大行数 100 执行。它以调用者与当前项目的身份读目标数据源，判定与发现类方法相同（平台 `da:dataSource:query`、项目成员身份与项目角色、有效的项目关联），不是项目成员或数据源已不在项目里返回 404。没有完成核对的规则没有可抽查的数据（400）；结果行缺少抽查所需的上下文（数据源、过滤条件或检查字段为空）同样返回 400。空值的行按规则的空值语义落位，与核对时一致：不忽略空值的规则把空值算作失败行，忽略空值的规则把空值算作通过行，数值范围与枚举这类比较规则的空值两边都不在（比较的结果既非真也非假）。
- **资产的质量页签**：资产详情的「质量」页签（`GET /wdata/quality/asset-results?assetId=…`，要求 `da:qualityTask:index`）列出为该资产新建的质量任务（任务的 `asset_flag` 为 `1`）及每个任务最近一次执行的结果与每条规则的核对结果，从这里可以进入问题数据与抽查；「新建质量任务」打开同一个向导并把资产编号随任务保存（`da:qualityTask:add`）。没有质量任务权限的调用者看到的是无权提示而不是空列表。

## 配置与权限

- 权限串沿用 qData 种子原文：质量任务 `da:qualityTask:index`（列表、向导用的候选数据源与字段）、`add`（新建）、`edit`（修改）、`info`（详情）、`once`（执行一次）；质量任务日志 `da:qualityLog:index`、`edit`。qData 种子里日志详情按钮的权限串写作 `dp:qualityLog:edit`，与所在菜单的前缀不一致，w-data 登记为 `da:qualityLog:edit`；抽查 `da:qualityLog:spotCheck` 是 w-data 按同一命名风格新登记的。qData 模块里没有方法级注解的端点，w-data 一律在后端按这些权限串校验。
- 菜单：「数据资产」（`900000000000000017`）下新增「数据质量」（`/asset/quality`）、数据质量任务（`/asset/quality/task`）与质量任务日志（`/asset/quality/log`），种子在覆盖层 `db/changelog/wdata/governance-menu.sql`；菜单需要显式授予平台角色。
- 候选数据源与字段来自数据源域的发现类方法，经 `/wdata/quality/tasks/discoverable` 与 `/wdata/quality/tasks/columns`（都要求 `da:qualityTask:index`，数据源域再按当前项目判定）。
- 质量域按批次决定可以 import 资产域的公开服务面（判断资产是否存在）与建模域的公开只读服务面；当前实现只经资产域的 `AssetService.exists` 核对资产编号。

## 表与列

迁移 `db/migration/021-quality-task.sql` 登记 `dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`。迁移 `db/migration/022-quality-execution.sql` 登记 `dpp_quality_log`、`dpp_evaluate_log`、`dpp_evaluate_error_data`；迁移 `db/migration/023-quality-evaluate-context.sql` 给 `dpp_evaluate_log` 追加三列：`datasource_id`（BIGINT）、`where_clause`（VARCHAR(2000)）、`rule_columns`（JSONB），抽查按它们重建语句。`dpp_quality_task_evaluate.rule` 存类型专属表单（JSONB），`eva_column` 存检查字段的 JSON 数组（qData 是逗号分隔的字符串，字段名本身可能含逗号）。不迁的列逐表记录在批次单 Execution 的决定记录里。

## 限制与未验证边界

本域不提供质量任务与执行记录的删除，不做调度，不做问题数据对源业务表的「修复」，预览与抽查不做敏感脱敏；执行是进程内单线程队列，中断判定按进程启动时刻，只在单副本下准确。核对的结果行与问题行由执行器写入后不再随任务的修改而变化（评测行随任务保存被整体替换）。规则条件在真实 PostgreSQL 与真实 Doris 上由 `QualityExecutionLiveTest` 与 `QualityProblemDataLiveTest` 逐类验证（Doris 一侧只能读运行器给定的只读夹具）。

浏览器级走查由治理套件 `apps/web/e2e/governance.spec.ts` 覆盖管理员一侧的 新建质量任务（数值字段范围校验与字段长度范围校验两类规则）→ 执行一次 → 日志列表落为成功 → 日志详情里每条规则已核对 → 问题数据的忽略与备注 → 抽查 → 资产详情的质量页签里新建任务并出现在页签中；其余五类规则的向导表单、任务修改、日志列表的筛选与分页没有浏览器级走查（规则条件由上面的真实用例逐类覆盖，各类型的缺省表单由 `apps/web/tests/quality-api.test.ts` 覆盖）。
