---
status: active
mission: qdata-migration
work-item: M4-WI39
verify: [datasource-ledger, reference-baseline, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-07-0405-datasource-domain-ledger-plan 数据源与资产基础域对照台账

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI39；`docs/requirements/qdata-capability-preservation.md` §7.1 的四类台账与 §5.1 的数据源行；WI8 交付的分类基线
> Related: `docs/plans/qdata-migration/2026-12-06-1530-qdata-baseline-classification-plan.md`（分类基线）；WI17、WI18、WI19、WI9、WI40 承接本台账标出的未决项

## Current Baseline

- qData 侧的范围以分类基线为准：域为“数据源与资产基础”的表有 2 张——`da_datasource` 19 列、`da_datasource_project_rel` 14 列，共 33 个字段；前端源码文件有 2 个——页面 `qdata-ui/src/views/da/datasource/index.vue`（约 1650 行）与接口文件 `qdata-ui/src/api/da/dataSource/dataSource.js`（导出函数 21 个）。
- 页面结构（剔除注释后的计数）：权限指令 `v-hasPermi` 5 处——新增、测试连接、详情、修改、删除，权限串分别是 `da:dataSource:add`、3 处 `da:dataSource:edit`、`da:dataSource:remove`；表单项 42 个；表格列 14 列；对话框 3 个；状态开关 1 个。页面脚本里命名的处理函数有 30 个（顶层 `function` 声明 26 个、顶层箭头函数 4 个）。新增与修改共用一套表单（对话框标题随操作切换），详情对话框沿用同样的条件；表单项按 `form.datasourceType` 的多组条件显隐，条件有的写成单行、有的跨多行；另有一组按入口类型（`type == 0`）只在资产入口显示。
- 菜单种子里与数据源相关的行共 14 条。资产入口 7 条：菜单 2336“数据连接”（组件 `da/datasource/index`，查询参数 `{"type":0}`，权限 `da:dataSource:list`）与按钮 2337 至 2342；这 6 条按钮的权限串写成小写 `da:datasource:query`、`add`、`edit`、`remove`、`export`、`import`，而 qData 的页面与后端检查的都是 `da:dataSource:*`。研发入口 7 条：菜单 2513（组件 `dpp/datasource/index`，查询参数 `{"type":1}`）与按钮 2524 至 2529，权限串是 `da:dataSource:` 开头的六个。14 行的 `visible` 与 `status` 都是 0；按钮行的 `component` 列是空的。两个菜单在菜单与源码匹配清单里都是精确命中。
- 后端：`DaDatasourceController` 有 22 个端点，`DaDatasourceProjectRelController` 有 7 个，共 29 个，全部带权限注解。两个 Mapper XML 的语句只读写上述两张表；项目数据有两条读取路径——关联服务的连接查询直接关联 `ATT_PROJECT`（`DaDatasourceProjectRelServiceImpl` 第 112 行），数据源服务经项目模块的接口读取项目分页（`DaDatasourceServiceImpl` 第 834 行，服务 `/da/dataSource/noDppAdd/list` 端点）；删除数据源时经 `dppEtlTaskService.checkTaskIdInDatasource` 做任务引用检查（`DaDatasourceServiceImpl` 第 445 行），任务表在数据研发模块里读；另有 Redis 缓存。关联控制器的 7 个端点（`/da/dataSourceProjectRel/*`）在 `qdata-ui/src` 里没有任何文件引用。数据源类型：字典 `datasource_type` 有 15 个值，后端枚举 `DbType` 有 23 个常量，名字不是一一对应——字典写 `MySql`、`PostgreSQL`、`OSS-ALIYUN`，常量写 `MYSQL`、`POSTGRE_SQL`、`OSS_ALIYUN`；字典的 `Oracle11` 没有同名常量，常量 `MARIADB`、`CLICK_HOUSE`、`MONGODB`、`REDIS` 等在字典里没有入口；页面的显隐条件里还出现了字典里没有的 `MongoDB`。两者如何对应要读后端的换算代码确定。
- 跨域调用：本域控制器的端点不只服务资产入口的页面。接口文件的 21 个函数里有 4 个指向本域两个控制器之外的端点（`daList`、`getTablesByDataSourceId`、`getColumnByAssetId`、`getDaAssetRespList`）。`/da/dataSource/columnsList` 有三个调用方：数据查询页面与数据建模的模型表单经 `api/dp/model/model.js` 引入，数据服务的接口编辑表单直接引入资产接口文件。按名字找调用方有两种找错法：`columnsList` 这个函数名在三个接口文件里各有一个——`api/da/dataSource/dataSource.js` 与 `api/dp/model/model.js` 里的指向 `/da/dataSource/columnsList`，`api/mc/dataSource/dataSource.js` 里的指向 `/mc/dataSource/columnsList`；集成任务的输入表单与资产新增页里的 `columnsList` 是对象上的属性名，不是接口函数。所以调用方要按端点路径找到接口函数，再按 import 语句找引入它的页面。
- 研发入口：页面 `qdata-ui/src/views/dpp/datasource/index.vue` 与资产页面引入同一组 11 个接口函数；把研发页面的国际化命名空间向资产页面归一之后，两个页面仍有 588 行差异，算法如下（进程替换不向快照写文件）：

  ```
  diff <(sed 's/dpp\.datasource/da.datasource/g' "$QDATA_SNAPSHOT_DIR/qdata-ui/src/views/dpp/datasource/index.vue") \
       "$QDATA_SNAPSHOT_DIR/qdata-ui/src/views/da/datasource/index.vue" | grep -c '^[<>]'
  ```

  反方向归一得到的数字不同，所以这个数字只和这条命令一起引用。接口文件 `qdata-ui/src/api/dpp/datasource/datasource.js` 指向 `/dpp/datasource/*`，在快照里没有任何页面引入它，也没有对应的控制器。按分类基线，研发入口的页面归“数据研发与集成”域（WI40）。
- qData 侧的四处异常（事实，台账如实登记）：资产入口种子的按钮权限大小写与页面、后端的检查串不一致；`clientsTest` 端点的权限是 `da:dataSource:remove`，而页面把它放在修改权限的操作里；资产页面的详情对话框用拼错的字段名 `keyIkeySecretd` 显示密钥，所以永远显示为空；导入导出的端点与种子按钮都在，但两个页面的模板里没有接线，页面脚本里的导出路径 `da/daDatasource/export` 与控制器的 `/da/dataSource/export` 也对不上。
- w-data 侧现状：后端 `tech.wdata.datasource` 有 5 个类、9 个端点（`/wdata/datasources` 的列表、详情、新增、修改、删除、连接测试，以及按项目发现 Schema、表、字段）；迁移 `005-datasource.sql` 建 `da_datasource`、`wdata_datasource_secret`、`da_datasource_project_rel` 三张表，其中 `datasource_type` 带只允许 `PostgreSQL` 的检查约束，入参校验也只放行这一个值；后端检查 7 个权限码（`list`、`query`、`add`、`edit`、`remove`、`test`、`assign`）。ContiNew 菜单覆盖层有 9 行（“数据资产”目录、“数据连接”菜单、7 个按钮）。前端有 7 个文件、8 个接口函数：`apps/web/src/lib/api/datasource.ts`，`apps/web/src/routes/(main)/(app)/asset/datasource/` 下的 `route.tsx`，以及该目录 `-components/` 下的 `datasource-list.tsx`、`datasource-form.tsx`、`datasource-detail.tsx`、`datasource-metadata.tsx`、`use-datasource-projects.ts`；列表页没有行内的状态开关，没有导入导出。
- 测试：后端数据源测试有 5 个类共 28 项（无门控 8 项、PostgreSQL 集成 19 项、真实数据源 1 项）；Playwright 数据源用例 5 条，其中 2 条测的是消息提示（WI36）；前端单元测试里没有数据源相关的用例。所有者文档 `docs/design/datasource-management.md` 写明尚未实现的部分：Doris、其他类型、研发侧入口、导入导出和任务引用检查。
- 前端分类基线在八个业务域之外另有“公共”一类（路由、状态、国际化、布局、插件、工具函数、跨域共享组件与根级文件）；路线上八个台账工作项（WI38 至 WI45）各对应一个业务域，没有以“公共”为名的台账工作项。
- 现在没有任何逐项的数据源对照台账。WI8 交付的是分类基线——每张表、每个源码文件归哪个域与处置方式——不是逐项对照。
- 没有 qData 参考环境：页面与 UX 这一类台账里，需要运行态才能确认的条目（实际可见性、隐藏路由、运行期表现）只能做静态源码对照。

## Goals

- 交出数据源与资产基础域的四类台账（菜单与权限、页面与行为、字段与模型、接口与数据表），每个可枚举的条目有一行：qData 侧证据、w-data 侧落点与证据、差异状态；数据源类型的字典值与后端常量另有一张对照表。
- 每一行“已实现并验证”都能指到自动化测试或验证记录；未实现、部分实现、归属其他域的条目如实标出并指明承接的工作项，指不出的逐行列出交给所有者。
- 台账有机械的完整性检查：可枚举的锚点（菜单行、字段、端点、页面结构元素、接口函数、页面脚本里的处理函数、表单项的显隐条件、类型）恰好各被覆盖，状态取值合法，证据引用可解析，骨架行不残留。

## Non-Goals

- 不做运行态对照（截图、逐角色可见性、交互复核）——需要 qData 参考环境，由 WI9、WI14 承接。
- 不决定资产与研发两个入口在 w-data 里的项目语义（WI17），不实现任何功能（导入导出与任务引用检查是 WI19，其他数据源类型是 WI18）。
- 不给研发入口的页面与行为逐项对照——它归数据研发与集成域（WI40）；本台账只收录与它共用的权限串对应的菜单行，并登记两个入口共用接口的事实。
- 不决定“公共”文件归哪个台账工作项——只把受它影响的条目标出来交给所有者。
- 不改产品代码，不改编译与测试。

## Task Route

| 要做的事 | 先读 |
| --- | --- |
| 台账方法 | `docs/requirements/qdata-capability-preservation.md` §4、§5、§7.1 |
| 分类基线与清单说明 | `docs/references/qdata-1.6.9/README.md`，`docs/references/qdata-1.6.9/` 下的菜单种子、字段、表分类、前端分类四份 CSV |
| w-data 现状 | `docs/design/datasource-management.md`、`services/wdata-server/src/main/java/tech/wdata/datasource/`、`services/wdata-server/src/main/resources/db/migration/005-datasource.sql`、`apps/web/src/routes/(main)/(app)/asset/datasource/`、`apps/web/src/lib/api/datasource.ts`、`integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/datasource-menu.sql` |
| 既有校验脚本的导出 | `scripts/qdata-reference/build.mjs`（文件末尾的导出列表：`loadSnapshot`、`BlobReader`、`readBlobText`、`stripJsComments`、`parseCsv`、`csvTable`） |
| 证据的要求 | `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`、`docs/lessons/02-universal-claims-need-full-population-check.md`、`docs/skills/common/universal-claim-verification-prompt.md` |

## Infrastructure And Config Prereqs

- Node `^22`；脚本零第三方依赖。
- qData 快照经 `QDATA_SNAPSHOT_DIR` 提供。快照是只读、不可信的参照：不在其中运行任何脚本、构建工具或解释器，不向其中写文件，校验值只对已提交的 blob 计算；确认工作区是否干净只用 `git --no-optional-locks`。
- 除 `qdata-1.6.9-LICENSE.txt` 之外，不把快照里的文件复制进仓库；台账只登记路径、行号与计数。
- 所有凭据只经环境注入；工具输出里显示层脱敏的占位值不得写回任何文件。

## 台账的形态

目录是 `docs/references/qdata-1.6.9/ledgers/datasource/`，内含 `scope.json`、`menus.csv`、`apis.csv`、`fields.csv`、`pages.csv`、`types.csv` 与总览 `README.md`。

`scope.json` 写明本域的锚点来源：菜单组件前缀（`da/datasource/index`、`dpp/datasource/index`）、表（2 张）、控制器文件（2 个，快照内相对路径）、页面文件与接口文件（各 1 个）、类型对照的两个来源（字典文件与键 `datasource_type`、枚举文件 `DbType.java`）。校验脚本按域目录工作，后续七个域复用同一个脚本；类型对照是本域特有的锚点，`scope.json` 里没有声明它的域不检查这一项。

四份台账对应需求的四类；`types.csv` 是“页面与行为”这一类里的附属表，不另立一类。各 CSV 的列：

- `menus.csv`（14 行）：`menu_id`、`menu_type`、`name`、`perms`、`entry`、`qdata_query`、`qdata_evidence`、`wdata_target`、`wdata_evidence`、`status`、`note`
- `apis.csv`（29 行）：`method`、`path`、`handler`、`qdata_permission`、`qdata_evidence`、`used_by`、`wdata_endpoint`、`wdata_evidence`、`status`、`owner_ledger`、`note`
- `fields.csv`（33 行）：`table`、`column`、`qdata_type`、`comment`、`qdata_evidence`、`wdata_target`、`wdata_type`、`wdata_evidence`、`status`、`note`
- `pages.csv`：`item_kind`、`qdata_item`、`qdata_evidence`、`wdata_behavior`、`wdata_evidence`、`status`、`note`。`item_kind` 取六种：`action`（带权限指令的操作，5 行）、`form_item`（42 行）、`table_column`（14 行）、`dialog`（3 行）、`switch`（1 行）、`api_function`（21 行，`note` 写明它对应 `apis.csv` 的哪一行与哪个页面行为；指向本域两个控制器之外端点的函数不在 `apis.csv` 立行，`note` 写明端点路径与控制器所在的模块）；脚本级行为以 `behavior` 单独立行，覆盖页面脚本里全部 30 个命名处理函数，行数由执行者按源码清点并写进总览。`form_item` 行的 `note` 照抄该项所在分组的显隐条件，没有条件的不写。
- `types.csv`（行数等于后端常量数）：`qdata_dbtype`、`qdata_dict_value`、`qdata_evidence`、`wdata_target`、`wdata_evidence`、`status`、`note`。一行对应一个 `DbType` 常量；对应到它的字典值写在 `qdata_dict_value`，多个用分号分隔，没有字典值的留空。

状态取值（各台账自己的集合，写进总览并由脚本校验）：

- `menus.csv`：`已映射`、`部分映射`、`未映射`、`待所有者裁定`
- `apis.csv`、`pages.csv` 与 `types.csv`：`已实现并验证`、`已实现待验证`、`部分实现`、`未实现`、`有意不同`、`归属其他域`、`待参考环境核验`、`待所有者裁定`
- `fields.csv`：`保留`、`经验证映射`、`只读历史`、`明确未支持`

取值的规则：

- 骨架行是 `status` 为空的行，检查一律拒绝；没有表示“未对照”的状态值——字段台账的四个取值都是终态，不给还没对照的字段预填。
- 每一行的 w-data 侧至少有一列非空（证据、落点、行为、`note`、`owner_ledger`、`used_by`）。
- `已实现并验证` 的行至少引用一个自动化测试（后端测试的方法名，或 Playwright、前端单元测试的用例标题）或 `docs/testing/`、`docs/logs/` 下的验证记录；测试引用写成 `路径::方法名` 或 `路径::用例标题`。引用的用例要真的验证这一行的行为——`e2e/datasource.spec.ts` 的 5 条用例里有 2 条测的是消息提示，不能给数据源的行为作证。`已实现待验证` 表示代码已存在，但只有构建或静态核对支撑。
- `有意不同` 的行在 `note` 写明依据的所有者文档；`待所有者裁定` 的行在 `note` 写明待裁定的事项。
- 跨域端点：`used_by` 列出端点的全部调用方——按端点路径在快照的接口文件里检索，再按 import 语句找引入这些函数的页面，路径用分号分隔；没有调用方的留空，`note` 写明前端没有引用，状态按 w-data 有没有对应端点判定（没有的写 `未实现`）。资产入口页面（`views/da/datasource/index.vue`）不调用的端点写 `归属其他域`，`owner_ledger` 用分号列出调用方所属各业务域的台账工作项（编号与路线图一致，如 `WI40`）。“公共”文件照常列在 `used_by`，不计入 `owner_ledger`；调用方只有“公共”文件的端点写 `待所有者裁定`。
- 未实现的能力不写成“不迁移”：是否收窄保留范围由各域功能工作项经所有者确认后决定。`未实现`、`未映射`、`部分实现`、`部分映射`、`归属其他域`、`待参考环境核验` 的行在 `owner_ledger` 或 `note` 写明承接的工作项；没写的由 `--summary` 列出，总览的未决项逐行列出它们。

总览 `README.md` 写：范围与边界（研发入口、跨域端点与“公共”调用方怎么处理）、方法、状态取值、各状态的行数（由脚本生成的统计块，不手写）、类型对照怎么读、qData 侧的四处异常、留给 WI17、WI18、WI19、WI9、WI40 的未决项、残余（没有运行态对照；菜单的运行期可见性不逐行定状态）。

## 校验脚本

`scripts/qdata-reference/ledger.mjs` 在仓库根运行：`node scripts/qdata-reference/ledger.mjs --check --domain datasource`（需要 `QDATA_SNAPSHOT_DIR`）。

1. 快照校验直接用 `build.mjs` 导出的 `loadSnapshot`：`HEAD` 等于固定提交且工作区干净，否则 exit=2。
2. 锚点覆盖，数字一律由脚本现算、不写死：
   - 菜单：按 `scope.json` 的组件前缀从菜单种子清单取出菜单行（`menu_type` 为 `C`），再按 `parent_id` 收集它们的按钮行（`menu_type` 为 `F`，`component` 为空）；取出的 `menu_id` 集合与 `menus.csv` 相等且无重复；
   - 字段：两张表在字段清单里的行，与 `fields.csv` 的表名加列名集合相等；
   - 端点：两个控制器里剔除注释后的映射注解（方法加路径），与 `apis.csv` 集合相等；类级 `@RequestMapping` 的前缀拼进路径但不立行，`value = "…"` 的属性行写法与不带前导斜杠的路径都要认；
   - 页面：按 `item_kind` 比较行数与页面里剔除注释后的计数（`action` 对权限指令、`form_item` 对表单项、`table_column` 对表格列、`dialog` 对对话框、`switch` 对开关）；接口文件导出的函数名与 `api_function` 行一一对应；
   - 引用覆盖：页面脚本里的命名处理函数（顶层 `function` 与 `async function` 声明、顶层箭头函数）各自至少被一行 `behavior` 或 `action` 的 `qdata_evidence` 或 `note` 引用；页面模板里每个含 `datasourceType` 或 `type ==` 的 `v-if`、`v-show` 表达式（属性值跨多行的要完整取到），至少被一行 `form_item`、`table_column` 或 `behavior` 的 `qdata_evidence` 或 `note` 引用，比对时先归一空白；这两项与下一项里的字典值并集检查，只在所属台账（`pages.csv`、`types.csv`）没有骨架行时运行，其余检查始终运行；
   - 类型：`types.csv` 的 `qdata_dbtype` 集合与 `DbType` 的常量集合相等且无重复；`qdata_dict_value` 里出现的字典值合起来与字典 `datasource_type` 的值集合相等且无重复——骨架里这个映射留空，所以这一项只在 `types.csv` 没有骨架行时运行。
3. 取值与证据：`status` 非空且在各自的集合内；每行的 w-data 侧至少一列非空；`有意不同` 与 `待所有者裁定` 有 `note`；`归属其他域` 的行写明承接的工作项——`apis.csv` 在 `owner_ledger`，没有这一列的台账在 `note`；`owner_ledger` 与 `note` 里的工作项编号都是路线图里存在的工作项；`used_by` 里的路径在快照里存在；`已实现并验证` 的行至少有一个 `::` 引用落在测试文件里并在该文件中检索得到，或一个指向 `docs/testing/`、`docs/logs/` 下文件的引用；证据里形如“路径:行号”的引用，路径存在且行数不超过该文件的行数（`qdata_evidence` 里的路径先相对快照根解析，快照根下没有的再相对仓库根解析——菜单与字段的 qData 侧证据指向仓库里的种子清单与字段清单；`wdata_evidence` 里的相对仓库根解析）。
4. 总览里标记之间的统计块与 CSV 的实际分布一致（标记各恰好出现一次；`--write` 只替换标记之间的内容）；总览文件不存在时不检查这一项。
5. 任何一项不满足则 exit=1 并打印差异。`--print-anchors` 分两部分打印：锚点类清单（菜单行、字段、端点、页面五类结构元素、接口函数、类型常量），用来生成骨架行；引用覆盖清单（处理函数、显隐条件），供 Phase 3 立 `behavior` 行与填写显隐条件。`--summary` 打印各台账各状态的行数、菜单行 `visible` 与 `status` 的取值分布、以及状态意味着有承接方却没写工作项编号的行（台账、键、状态）。`LEDGER_ROOT` 环境变量把台账目录指到别处，只供在 `_tmp/` 下对副本运行反例，验证键的命令不设置它。

## 验证键定义

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `datasource-ledger` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/ledger.mjs --check --domain datasource` | exit=0；输出各锚点的数量与相等结论 |
| `reference-baseline` | `QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/build.mjs --check` | exit=0（分类基线不因本计划改变） |
| `doc-timeliness` | `node tools/check-doc-timeliness.mjs` | exit=0 |
| `doc-references` | `AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md" node tools/check-doc-references.mjs` | exit=0 |
| `doc-garbled` | 复制真实索引到 `_tmp/garbled-check.index`，`GIT_INDEX_FILE` 指向该副本并 `git add -A -- docs` 后运行 `node tools/check-docs-garbled.mjs --blocking` | exit=0；输出里的扫描数量覆盖本次新增的文档文件；真实索引保持为空 |
| `roadmap-structure` | `node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` | exit=0 |

## Phase 1 — 校验脚本与骨架

Targets: `scripts/qdata-reference/ledger.mjs`（新）、`docs/references/qdata-1.6.9/ledgers/datasource/scope.json`（新）、同目录下的五份 CSV 骨架
Skill: `none`

- [x] Add: `scope.json`：域名称与各锚点来源，取值与“台账的形态”一致。
- [x] Add: `scripts/qdata-reference/ledger.mjs`：按“校验脚本”一节实现 `--check --domain <目录名>`、`--print-anchors`、`--write` 与 `--summary`；快照只当数据读取，内容经 `build.mjs` 导出的 `loadSnapshot` 与 `BlobReader` 取已提交的 blob。
- [x] Decision: 复用而不复制——`ledger.mjs` 直接引用 `build.mjs` 已经导出的 `loadSnapshot`、`BlobReader`、`readBlobText`、`stripJsComments`、`parseCsv`、`csvTable`，不另提取共享模块；Java 源码的注释剥离直接用 `stripJsComments`（Java 与 JS 的注释语法相同），Vue 模板的 HTML 注释剥离在 `ledger.mjs` 里新写。`build.mjs` 里只有路由文件用的 `stripJsComments` 与 POM 用的 `stripXmlComments`，没有 Java 注释剥离，也没有 Vue 模板注释剥离。需要而 `build.mjs` 没导出的函数，补进它的导出列表，不复制实现。备选：抽出共享模块并让 `build.mjs` 改为引用——要多改一份已交付的脚本，换来的只是目录整洁。
- [x] Add: 五份 CSV 的骨架行由 `--print-anchors` 的锚点类清单生成：键与 qData 侧证据预填，`status` 留空；锚点类条目一行不缺。骨架不含 `behavior` 行，`form_item` 行的 `note` 留空，`types.csv` 的 `qdata_dict_value` 留空（字典值与常量的对应要读后端的换算代码，不在骨架里预填）——引用覆盖与字典值并集检查因此在这个阶段不运行（见“校验脚本”）。骨架只是中间产物，由 Phase 2、Phase 3 逐行填成有状态与证据的行。
- [x] No owner-doc update required for this phase（文档在 Phase 4 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

Exit Criteria:

- [x] 对骨架台账运行 `--check`：exit=1，打印的差异只有骨架行（`status` 为空、w-data 侧各列为空），没有锚点差异；引用覆盖与字典值并集检查因 `pages.csv`、`types.csv` 还有骨架行而没有运行，总览统计块因总览文件尚不存在而没有检查；`--print-anchors` 锚点类清单的各锚点数量与骨架行数一致。
- [x] `reference-baseline` 键仍 exit=0。

## Phase 2 — 菜单与权限、接口与数据表

Targets: `menus.csv`、`apis.csv`
Skill: `none`

- [x] Add: `menus.csv` 14 行逐行填写：qData 侧每行的类型、名称、权限串、查询参数（两条菜单行分别是 `{"type":0}` 与 `{"type":1}`）与在种子清单里的行号；w-data 侧对应到 ContiNew 菜单或权限码并给出证据（覆盖层 SQL 的行、后端检查权限的位置）；权限串是小写的那 6 行如实写明“qData 的种子与页面、后端的检查串不一致”。
- [x] Decision: 研发入口的 7 条菜单行收进本域台账——它与资产入口共用 `da:dataSource:` 开头的权限串，权限的映射必须一次说清；这些行的状态按 w-data 的现状写，并注明页面与行为由 WI40 对照。`api/dpp/datasource/datasource.js` 没有调用方也没有控制器，不立行，只在总览登记。备选：把研发入口的菜单行留给 WI40——那样 `da:dataSource:*` 六个权限串的映射会被拆在两份台账里。
- [x] Add: `apis.csv` 29 行逐行填写：方法、路径、处理器、qData 的权限串与行号、全部调用方；w-data 侧的对应端点与证据。资产入口页面调用的端点按本域页面的用法判定状态；qData 有而 w-data 没有的端点写 `未实现` 并指向承接的工作项。w-data 以别的方式具备的能力（例如项目分配）在 `note` 写明差别，不让读者把 `未实现` 读成能力缺失；差别以 `docs/design/datasource-management.md` 与代码为据。
- [x] Decision: 跨域端点的归属按调用方定，`owner_ledger` 可以写多个工作项——调用方横跨几个业务域，单值会漏掉承接方。只有“公共”文件调用的端点不硬指给某个域，写 `待所有者裁定`。备选：写主调用方域、其余写进 `note`——读台账的域要自己从备注里找自己，容易漏。
- [x] Proof: 全部 `归属其他域` 与 `待所有者裁定` 行逐行核对调用方：`used_by` 列出的每个文件在前端分类基线里的域已查过，业务域的台账工作项都出现在 `owner_ledger` 里。调用方的穷举按 import 语句匹配（含跨行的 import 语句），不按名字全文检索——按名字会命中对象上的同名属性。核对用的命令与结果写进报告。
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `menus.csv` 与 `apis.csv` 没有骨架行残留：`--check` 的差异只剩 `fields.csv`、`pages.csv`、`types.csv` 的骨架行（引用覆盖与字典值并集检查仍不运行），这两份台账的取值与证据规则没有差异。

## Phase 3 — 字段与模型、类型、页面与行为

Targets: `fields.csv`、`types.csv`、`pages.csv`
Skill: `none`

- [x] Add: `fields.csv` 33 行：两张表每个字段的 qData 类型与注释、在字段清单里的行号；w-data 侧的落点（`005-datasource.sql` 里的列、`datasource_config` 的 JSONB 键、`wdata_datasource_secret`，或没有落点）与证据行号。不再以明文列保存的密码写明密文表的对应；`明确未支持` 与 `只读历史` 的行写明原因。
- [x] Add: `types.csv` 一行一个 `DbType` 常量：常量在 `DbType.java` 的行号、对应到它的字典值及其在字典文件里的行号、后端把字典值换成常量的代码位置；w-data 侧写支持与否及证据（迁移里 `datasource_type` 的检查约束、入参校验、测试）。w-data 只支持 PostgreSQL：它写 `已实现并验证` 并引用测试，其余写 `未实现`，`note` 指向 WI18；字典里没有入口的常量在 `note` 写明；表单显隐条件里出现的类型名要与字典值核对，条件里有而字典里没有的（如 `MongoDB`）在对应的行写明。
- [x] Add: `pages.csv`——`action`、`form_item`、`table_column`、`dialog`、`switch` 五类按锚点逐项立行，`form_item` 行的 `note` 照抄所在分组的显隐条件；`api_function` 21 行写明每个函数被哪个页面行为使用、对应 `apis.csv` 的哪一行（指向域外端点的按“台账的形态”里的规则写）；`behavior` 行覆盖页面脚本里全部 30 个命名处理函数，每行给出 qData 的行号区间与 w-data 的落点（页面文件与行号、接口函数、测试）。
- [x] Fix: w-data 没有的能力（其他数据源类型、导入导出、行内状态开关、研发入口、SQL 查询类端点）状态如实写 `未实现`，`note` 指向承接的工作项；w-data 多出的能力（`test` 与 `assign` 两个权限码、元数据发现、按项目限制 Schema）单独立行并标 `有意不同`，依据写 `docs/design/datasource-management.md`。
- [x] Proof: 检查会拒绝错误——在 `_tmp/` 下用通过检查的台账准备六份副本：删去一行菜单；把一个状态改成集合外的值；把一行的状态清空（骨架行残留）；让一行 `已实现并验证` 引用仓库里不存在的测试名；把一行的 w-data 侧各列全部清空；把一行 `归属其他域` 的 `owner_ledger` 改成路线图里不存在的工作项。各运行一次 `--check`，六次都 exit=1 并打印出对应的差异。结果写进报告。
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `datasource-ledger` 键 exit=0（五份台账都没有骨架行，状态都在各自的集合内，引用覆盖与字典值并集检查已运行并通过）。
- [x] 六类反例都被拒绝。

## Phase 4 — 总览与文档对齐

Targets: `docs/references/qdata-1.6.9/ledgers/datasource/README.md`、`docs/references/qdata-1.6.9/README.md`、`docs/references/README.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/context/codebase-map.md`、`docs/logs/`（路线图专用日志，按写入当日命名）、`docs/logs/index.md`
Skill: `none`

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Add: 总览 `README.md`：范围与边界、方法、状态取值、统计块（由 `--write` 生成，不手写数字）、类型对照怎么读、qData 侧的四处异常、留给 WI17、WI18、WI19、WI9、WI40 的未决项、残余。
- [x] Fix: `docs/references/qdata-1.6.9/README.md` 登记本域台账目录与校验命令；`docs/references/README.md` 的清单一节补上台账与校验脚本，并写明依赖声明仍以 `qdata-1.6.9-dependencies.csv` 为准。
- [x] Fix: `docs/requirements/qdata-capability-preservation.md` §7.1 指向数据源域的逐项台账（现在时），其余域的台账仍由各自的工作项交付。
- [x] Fix: `docs/context/codebase-map.md` 的 Scripts 一行补上 `scripts/qdata-reference/` 的台账校验脚本。
- [x] Add: 路线图专用日志追加 `AI decision:` 条目（研发入口的菜单行收进本域、跨域端点的归属写法与“公共”调用方的处理、骨架行是没有状态值的行、类型对照表、状态取值的设计、测试引用的形式、未实现的条目不写成“不迁移”）与一条 `Verification:` 状态行。
- [x] Proof: `datasource-ledger`、`reference-baseline`、`doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 六个键均 exit=0。
- [x] Proof: `git status --porcelain` 列出的路径只落在 `scripts/qdata-reference/` 与 `docs/` 之下。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。

## Execution

- Executor: s-wi39-exec-01

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-1-9230c453 to s-wi39-review-01
- 2026-12-07：iteration 1，共识 fail #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-1-9230c453
  独立评审（只读）结论 needs revision：无 P0；基线数字逐条用只读命令复核，除 w-data 前端文件数外全部成立，台账形态、状态取值与范围取舍与需求文档、参照清单一致。P1 两项——字段台账的四个状态都是终态，骨架行没有合法的“未对照”取值，Phase 1 退出标准自相矛盾；跨域端点的调用方横跨多个业务域，`owner_ledger` 是单值列而没有多调用方规则。P2 六项——w-data 前端文件是 7 个不是 6 个；588 行差异随归一方向变化而命令没有落盘；骨架行残留没有机械防护；WI18 需要的字典 15 值与 `DbType` 23 常量的对应关系、按类型显隐的表单分组没有登记要求，总览未决项漏了 WI18；`build.mjs` 里没有 Java 与 Vue 模板的注释剥离，共享描述失实；菜单台账没有承接种子里的 `query`、`visible`、`status`，菜单状态集里也没有承接运行期核验的取值。P3 五项——按钮行的 `component` 为空、要按 `parent_id` 收集；处理函数正则要容 `async`；测试引用要带文件路径与名称；两处格式小偏差；统计块做法是正面确认。评审没有核实的一处：`ATT_PROJECT`“经项目分页接口被读取”的另一半。
  协调者修订：骨架行改为“状态为空的行”，检查一律拒绝，并加“每行 w-data 侧至少一列非空”与承接引用的统计；Phase 1 至 3 的退出标准按各阶段的实际状态重写（评审没有点出的一处：原 Phase 2 退出标准要求检查 exit=0，而那时字段与页面台账还是骨架）；跨域端点写明按端点路径找调用方（同名函数指向不同端点）、`owner_ledger` 可列多个工作项、调用方只有“公共”文件的写 `待所有者裁定`；前端文件数改为 7 并列出清单；588 的确切命令落盘；新增 `types.csv`（字典值与后端常量对照），显隐条件写进 `form_item` 行，总览未决项补 WI18；复用方式改为直接引用 `build.mjs` 的导出，写明 Java 与 Vue 模板的注释剥离各从哪来；`menus.csv` 增加 `qdata_query` 列，`visible` 与 `status` 的分布进统计块，菜单的运行期可见性写明整体归残余；五项 P3 中四项采纳，格式写法沿用 WI8、WI35 两份已闭环的计划、不改；`ATT_PROJECT` 更正为本域只有连接查询一处读取（复核时只找到这一处）。
- dispatch review #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-2-7fbe8220 to s-wi39-review-01
- 2026-12-07：iteration 2，共识 fail #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-2-7fbe8220
  独立评审（只读，同一评审者第 2 轮）结论 needs revision：无 P0；第 1 轮的 P1 两项、P2 六项、P3 五项的修订全部核实已解决——骨架行机制自洽可执行，588 的命令原样复跑得 588，`build.mjs` 的六个导出与入口守卫属实，“公共”一类确无既定归属（243 个文件，WI38 至 WI45 无一以它为名），`types.csv` 的两个边界都成立，Phase 2 与 Phase 3 的退出标准可达。P1 一项——Phase 1、Phase 2 的退出标准与引用覆盖检查不相容：骨架没有 `behavior` 行、`form_item` 行的 `note` 为空，处理函数与显隐条件的覆盖检查必然打印差异，两个退出标准按字面达不到。P2 三项，都是协调者第 2 稿新写的基线——“本域 Java 代码里 `ATT_PROJECT` 只有一处读取”不成立，`DaDatasourceServiceImpl` 第 834 行经项目模块的接口读取项目分页（第 1 稿的原句是对的，“更正”改错了方向：枚举命令只匹配了下划线写法）；`columnsList` 的调用方里“数据研发的集成任务表单”不成立，那里的 `columnsList` 是任务参数上的属性名；“新增与修改两套表单分成两组”不成立，新增与修改共用一套表单，条件是多组、有的跨多行书写。P3 五项——没有调用方的端点状态没有规定（关联控制器 7 个端点前端零引用）；4 个接口函数指向本域控制器之外的端点，“对应 `apis.csv` 的哪一行”不可满足；证据里路径的解析根没有指明；格式沿用先例不阻断；显隐条件比对建议先归一空白。
  协调者修订：引用覆盖检查改为只在 `pages.csv` 没有骨架行时运行，Phase 1、Phase 2、Phase 3 的退出标准相应写明，属性值跨多行的条件要完整取到、比对先归一空白；`ATT_PROJECT` 改回两条读取路径，给出两处行号与端点；`columnsList` 的调用方改为经命令穷举的三个，写明按名字检索的两种找错法，Phase 2 的核对改为按 import 语句匹配；表单结构改为“新增与修改共用一套表单、多组条件”；补没有调用方的端点的状态规则、指向域外端点的接口函数的写法、证据路径的解析根；`types.csv` 一项补“显隐条件里的类型名与字典值核对”（条件里有字典没有的 `MongoDB`）。P3 五项全部采纳。“只有一处读取”是 `docs/lessons/02-universal-claims-need-full-population-check.md` 同类问题的再一次出现，按该条写明的提升条件提升为可复用提示，与本计划分开交付。
- dispatch review #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-3-3f3f4e91 to s-wi39-review-01
- 2026-12-07：iteration 3，共识 fail #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-3-3f3f4e91
  独立评审（只读，同一评审者第 3 轮）结论 needs revision：无 P0；第 2 轮的 P1 一项、P2 三项、P3 五项全部核实已解决，第 3 稿新写的基线句（两条读取路径、三个调用方、共用一套表单、7 个端点零引用、4 个函数指向域外、显隐条件里的 `MongoDB`）经命令逐条复核成立，本轮没有发现超出证据的断言。P1 一项——门控只写给了引用覆盖两项，另有两处检查在骨架期必然失败却没有门控：`types.csv` 的字典值并集检查（骨架里的映射留空）与总览统计块检查（总览要到 Phase 4 才存在），Phase 1、Phase 2 的退出标准按字面仍不可达。P2 一项——证据路径的解析根与菜单、字段的证据指向冲突：这两份台账的 qData 侧证据指向仓库里的种子清单与字段清单，不在快照里。P3 三项——“31 个文件”是 da 模块口径，评审者把全集扩到整个快照的 51 个文件复核，两条读取路径的结论不变（这个数字在日志里，不在计划里）；`--print-anchors` 与骨架行数的比对没有排除另列的处理函数清单；空白归一与 import 语句匹配是正面确认。残余风险两条：只有“公共”文件调用的端点要到 Phase 2 才穷举出来；没有调用方的端点写 `未实现` 时，`note` 要写明 w-data 以项目分配能力覆盖了其中的一部分。
  协调者修订：门控扩到字典值并集检查，总览统计块改为总览文件存在时才检查，Phase 1、Phase 2、Phase 3 的退出标准同步写明；证据路径先相对快照根解析、快照根下没有的再相对仓库根解析；`--print-anchors` 写明锚点类清单与骨架行数比对、引用覆盖清单另列；`apis.csv` 一项补“w-data 以别的方式具备的能力在 `note` 写明差别”；日志里的全集口径改为快照全量（51 个文件，读取只在 da 模块）。P3 三项全部处理。Task Route 的“证据的要求”一行补上提升后的 `docs/skills/common/universal-claim-verification-prompt.md`。
- dispatch review #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-4-c5e85835 to s-wi39-review-01
- 2026-12-07：iteration 4，共识 passes draft review #review-r2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-4-c5e85835
  独立评审（只读，同一评审者第 4 轮）结论 passes draft review：无新增的 P0 至 P3。第 3 轮的五处改动全部核实落地且互相一致；评审者对骨架态、Phase 2 末态、Phase 3 末态、Phase 4 末态把“校验脚本”第 2 至 4 条的每个检查各推演一遍，没有第三处必然失败却没有门控的检查，三个阶段的退出标准按字面可达；`_tmp/` 在 `.gitignore` 里，反例副本不会出现在交付路径判据里；改动句里的事实内容（`note` 写差别的例子、日志里的全集口径）经复核成立。残余风险六条，不阻断：只有“公共”文件调用的端点要到 Phase 2 才穷举出来；字典值并集的无重复约束在换算代码把一个字典值分派给两个常量时会失败并逼出显式决定；`已实现并验证` 的引用相关性靠闭环审计把关；菜单的运行期可见性归残余；588 这个数字只与命令一起引用；脚本的工程风险由六类反例与六个验证键兜底。

## Verification
- pass datasource-ledger final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69
- pass reference-baseline final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69
- pass doc-timeliness final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69
- pass doc-references final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69
- pass doc-garbled final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69
- pass roadmap-structure final-20261207 exit=0 payload=727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69

- payload 727f0e00d6e8e8abd8d4d3a62586f16b31aa856de5d255cc59a00c2f28473b69 base=989c23180d9f82446a0d8c48c0e7a0e2ddd5b97d paths=["docs/context/codebase-map.md","docs/logs/2026/12-07-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-07-0405-datasource-domain-ledger-plan.md","docs/references/README.md","docs/references/qdata-1.6.9/README.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-1.6.9/ledgers/datasource/apis.csv","docs/references/qdata-1.6.9/ledgers/datasource/fields.csv","docs/references/qdata-1.6.9/ledgers/datasource/menus.csv","docs/references/qdata-1.6.9/ledgers/datasource/pages.csv","docs/references/qdata-1.6.9/ledgers/datasource/scope.json","docs/references/qdata-1.6.9/ledgers/datasource/types.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/ledger.mjs"]
- payload 01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5 base=989c23180d9f82446a0d8c48c0e7a0e2ddd5b97d paths=["docs/context/codebase-map.md","docs/logs/2026/12-07-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-07-0405-datasource-domain-ledger-plan.md","docs/references/README.md","docs/references/qdata-1.6.9/README.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-1.6.9/ledgers/datasource/apis.csv","docs/references/qdata-1.6.9/ledgers/datasource/fields.csv","docs/references/qdata-1.6.9/ledgers/datasource/menus.csv","docs/references/qdata-1.6.9/ledgers/datasource/pages.csv","docs/references/qdata-1.6.9/ledgers/datasource/scope.json","docs/references/qdata-1.6.9/ledgers/datasource/types.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/ledger.mjs"]
- pass datasource-ledger rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5
- pass reference-baseline rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5
- pass doc-timeliness rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5
- pass doc-references rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5
- pass doc-garbled rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5
- pass roadmap-structure rework-20261207 exit=0 payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5

## Closure

- dispatch audit #audit-a2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-1-83160495 to s-wi39-audit-01
- rejected #audit-a2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-1-83160495: needs rework——闭环审计者 s-wi39-audit-01 为冷启动独立会话，区别于草稿评审者 s-wi39-review-01 与执行者 s-wi39-exec-01。载荷复算一致，六个验证键独立复跑全部 exit=0，六类反例在副本上独立复跑均被拒绝，22 行已实现并验证的测试引用、10 个端点的调用方、类型换算、菜单映射、四处规范文档与日志条目均经核对。P1 一项：`GET /da/dataSource/tableList/{id}` 的 `used_by` 只列了 3 个调用方，漏掉经 api/dpp/task 下两个接口文件里的 `getTablesByDataSourceId`（函数名不同、端点相同）访问该端点的 7 个文件，`owner_ledger` 因此漏了 WI40 与 WI44。P2 三项：`pages.csv` 的 `getDaDatasourceList` 行把归属写成另一端点的 WI41;WI42，`getTablesByDataSourceId` 与 `getColumnByAssetId` 两行把 api/dpp/task 下同名函数的调用方算给了域外端点。P3 两项：总览“需要所有者裁定的行”只列了 25 项而 `--summary` 是 26 行；乱码检查的文本扩展名不含 CSV（模板既定口径，备忘）。
- dispatch audit #audit-a2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-2-4d51d11d to s-wi39-audit-01
- accepted #audit-a2-20261207-2026-12-07-0405-datasource-domain-ledger-plan-2-4d51d11d: passes closure audit——闭环审计者 s-wi39-audit-01 为冷启动独立会话，区别于草稿评审者 s-wi39-review-01 与执行者 s-wi39-exec-01。第 1 轮结论 needs rework（一处端点的调用方遗漏、三行接口函数备注写错、总览少列一项），返修后第 2 轮增量审计：载荷复算一致，六个验证键独立复跑全部 exit=0，返修七处逐项核实，协调者的 29 端点调用方全量穷举由审计者自行复跑（有差异的端点数 1，即直接写路径的查询结果导出，台账已登记），六类反例在返修后的台账副本上复跑均被拒绝，改动范围仍为 16 个路径。第 1 轮已核实、第 2 轮沿用的范围：菜单、类型、字段三份台账与 scope.json 的全文，22 行已实现并验证条目的测试引用与行号，类型换算，四处规范文档与受保护区域。P3 两条不阻断并在此如实记录：总览“范围与边界”的登记句只点了 createTaskTempTableByExcel2，同族的 createTaskTempTable 与 createTaskTempTableByExcel（api/dpp/task 下 index.js 与 etlTask.js 的第 112、225 行）同样指向没有控制器端点的路径、同样没有引入方，留给 WI40 的台账登记；乱码检查的文本扩展名不含 CSV（模板既定口径）。payload=01f44a301c6c4ccd605937ddc1453fc264b8f9a26a291025596a7e660bce6ac5 ownership=whole-files

## Deferred But Adjudicated

### 没有运行态对照

- Classification: `watch-only residual`
- Why Not Blocking Closure: 台账来自静态源码、种子与文档；页面的实际可见性、隐藏路由与运行期表现需要 qData 参考环境，接口、页面与类型台账里需要运行态才能确认的条目标 `待参考环境核验`；菜单的运行期可见性（角色授权）不逐行定状态，写在总览的残余里。
- Successor Required: `no`（重开事件：qData 参考环境可用时由 WI9、WI14 核验；在此之前出现只能靠运行态判定的归类争议时，先补齐该处的静态证据）

### 研发入口的页面与行为

- Classification: `moved to explicit successor ownership`
- Why Not Blocking Closure: 研发入口的页面按分类基线归数据研发与集成域；两个入口共用接口与权限串的事实、以及归一命名空间后 588 行差异这个数字（按“当前基线”里的命令算得），都在本台账的总览里登记。
- Successor Required: `yes`（WI40 的台账做研发入口的逐项对照；WI17 决定两个入口在 w-data 里的项目语义）

### 服务其他域页面的端点

- Classification: `moved to explicit successor ownership`
- Why Not Blocking Closure: `DaDatasourceController` 里服务资产、数据查询、API 与任务表单等页面的端点，在本台账里以 `归属其他域` 立行并用 `owner_ledger` 指明各调用方域的台账工作项，不在本域判定其实现状态；调用方只有“公共”文件的端点以 `待所有者裁定` 立行，由总览的未决项交给所有者。
- Successor Required: `yes`（各调用方页面所属域的台账：WI40、WI41、WI42、WI43、WI44 等，按 `owner_ledger` 列逐行承接；“公共”文件的归属待所有者裁定）
