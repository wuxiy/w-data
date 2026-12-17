---
status: active
mission: qdata-migration
work-item: M6-WI41
verify: [regression, ledger, modeling-ledger, reference-baseline, docs]
---

# 2026-12-17-0304-modeling-domain-ledger-plan M6-WI41 数据建模与标准域对照台账

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M6-WI41；`docs/requirements/qdata-capability-preservation.md` §7.1 的四类台账与 §4 的建模行；WI8、WI52 交付的分类基线
> Related: `docs/plans/qdata-migration/2026-12-07-0405-datasource-domain-ledger-plan.md`（数据源域台账，形态先例）；WI25、WI26 承接本台账标出的未实现项；WI40、WI42 承接域外调用方页面自己的对照

## Current Baseline

以下事实在 `bf4f189029f0c7c4d046b06cbd8dd7a14d150284` 上对 qData 1.6.11 固定快照（提交 `389fd38ba9356273d38a95f09754611a4df77419`）用只读命令量得；行号未注明的都指这个提交。端点、注解、页面元素、处理函数与调用链的数字是用仓库里没有的一次性只读脚本、按 `/scripts/qdata-reference/ledger.mjs` 现有的抽取逻辑量的（快照只读，不向其中写文件）；评审须用别的命令独立复核。

- 范围由分类基线确定（`docs/references/qdata-1.6.11/` 的表分类与前端分类两份 CSV，域标签都是“数据建模与标准”）：表 15 张（`dm_` 6 张、`dp_` 9 张，类别都是业务模型），字段清单里属于这 15 张表的字段 280 个；前端源码文件 55 个——`qdata-ui/src/views/dm/` 与 `qdata-ui/src/views/dp/` 下 46 个视图文件（分类角色 page 20、view-component 26）与 `qdata-ui/src/api/dm/`、`qdata-ui/src/api/dp/` 下 9 个接口文件。WI52 审阅分类时这 15 行与 55 行都没有更正、没有待核事项。
- 菜单：种子里组件以 `dm/` 或 `dp/` 开头的 C 菜单 18 条，它们名下的按钮 72 条（12 个父菜单各 6 条），共 90 行。`visible` 为 0 的 87 行、隐藏的 3 行（2376、2383、2390）；`status` 为 0 的 88 行、停用的 2 行（2354、2368）。按钮行里 24 行的 `component` 列是字符串 `null`（父菜单 2695、2702、2716、2750 名下），现用校验脚本把它按空值计入。qData 侧的结构异常：
  - 2376、2383、2390 的父 ID 2306 在种子里不存在，三条都是隐藏菜单；2376 的组件是 `dp/dataElem/index`（与菜单 2315 相同），2383 的 `dp/codeMap/index` 与 2390 的 `dp/dataElemCode/index` 在快照里不存在。停用的 2368 指向的 `dp/dataElemAssetRel/index` 同样不存在。
  - 两条 C 菜单作别的 C 菜单的子节点：2354 挂在 2307 下（组件同为 `dp/model/index`），2368 挂在 2315 下。
  - 菜单 2771“标准代码表”的权限串是 `dp:dataElem:list`，与菜单 2315 相同；按钮 2380 的权限串是 `4 dp:dataElemRuleRel:remove`，带一个前导脏字符。
  - 去掉按钮 2380 的脏前缀后，种子里有 83 个不同的权限串，其中 57 个与后端生效的注解串相同；19 个在后端既没有生效的、也没有被注释的同名串——数据元资产关联的 7 个、标准登记 5 个菜单的、模型字段 6 个按钮加菜单 2354 的（种子的四段式小写串与被注释的驼峰三段式串写法不同）。后端生效而种子里没有的是 `dm:businessdomainrel` 开头的 7 个。
  - 按钮 2564（`dp:qualityLog:edit`，质量任务日志详情）挂在质量页面 2563 下，组件前缀不在本域，按圈定规则不进菜单锚点。
- 后端：15 个控制器（dm 6、dp 9，与 15 张表一一对应）共 119 个端点。78 个带生效的 `@PreAuthorize`（64 个不同权限串），41 个没有生效的权限注解：源码里被注释掉的注解行（`//` 开头）共 31 行，全部在数据元资产关联（7）、数据元规则关联（7）、模型字段（10）、模型物化（6）与文档（1）这五个控制器里；按在用端点逐个看，30 个端点的方法上方有被注释的注解，其余 11 个没有任何注解行（文档控制器的 9 个端点全部、`GET /dp/dataElemCode/validateCodeValue`、`GET /dp/model/getTreeData`）——文档控制器里被注释的那一行属于一整个被注释掉的方法（第 130 至 134 行），不在任何在用端点上方。校验脚本先剥注释再配对，所以这 41 个端点的 `qdata_permission` 按现状为空。
- 本域依赖别的域：两个模块的 `src/main` 里出现别的域的表名只有 `DA_ASSET`（4 处）、`ATT_DOCUMENT_CAT`（4 处）、`ATT_MODEL_CAT`（3 处）、`ATT_DATA_ELEM_CAT`（2 处）；import 的其他业务模块的类有 7 个——资产模块的 `IDaDatasourceApiService`、`IDaAssetApiOutService` 与 3 个 DTO，系统模块的 `ISysDictDataService`、`SysUserMapper`。物化入口 `DpModelMaterializedServiceImpl` 用物化记录自带的连接字段构造 `DbQueryProperty` 并创建数据库查询（第 101、102 行），直接执行 DDL（第 194 行），把执行过的 SQL 记进 `sqlCommand`（第 180、187 行）。
- 别的域依赖本域：其他模块的源码里 import 本域类的文件有 12 个——资产模块 7 个、基础管理模块 3 个、智能问数服务 1 个（`DualServiceImpl`，8 个 import）、服务端测试 1 个；其他模块源码里直接写本域表名的文件有 4 个——`AttAuditRuleMapper.xml`（第 70 行）、`AttCleanRuleMapper.xml`（第 63、99 行）、`DaAssetMapper.java`（第 67 至 70 行）、`DaAssetServiceImpl.java`（第 553 至 556 行）。快照里有 94 个被提交的构建输出文件（路径含 `${project.build.directory}`），分布在八个模块下，其中本域两个模块下 15 个；数引用时必须限定在 `src/main`，否则会重复计数。
- 前端接口函数与调用链：9 个接口文件共 96 个导出函数，这 9 个文件里只有 `export function` 一种导出写法；全快照接口目录下另有 6 处别的导出写法（`export const` 与 `export default`，在 `api/ai` 与 `api/system` 下），它们的 url 没有指向本域端点的。其中 89 个指向本域端点；7 个指向域外控制器或不存在的端点——`listDpDataElemRuleRelV2`（`/da/asset/listRelRule/v2`）、`listAttDocumentCat`（`att/documentCat/getAttDocumentCatList`）、`listAttModelCat`（`/att/modelCat/list`）、`getDaDatasourceList`、`tableList`、`columnsList`（`/da/dataSource/*`）与 `save`（`/dp/dataElemRuleRel/save/{dataElemId}/{ruleType}`，快照的 Java 源码里没有这个映射，也没有引入方）。反方向，33 个端点在前端没有任何接口函数指向它们：全部 26 个 `export` 与 `importData` 端点、`DmBusinessDomainRelController` 的 7 个（除 `deletebyDomainId`）、`GET /dm/businessCategory/listPage`、`GET /dp/document/getDpDocumentList`。另有 6 个端点有接口函数但没有任何文件引入：`/dm/dataLayer` 的列表、详情、新增、修改、删除 5 个与 `GET /dp/dataElemRuleRel/{id}`（数仓分层页面只引入了 `treeDataLayer`）。对这些接口文件的 import 语句，说明符全部是 `@/api/…` 形式（带或不带 `.js` 后缀），没有相对路径写法，也没有不带 `from` 的引入或 `require`。
- 调用方的域分布：8 个端点的引入方里有域外文件（`/dm/businessCategory/list`、`/dm/dataDomain/list`、`/dm/dataLayer/tree`、`/dm/themeDomain/list`、`/dp/dataElem/list`、`/dp/dataElemCode/list`、`/dp/dataElemCode/validateCodeValue`、`/dp/model/getTreeData`）。域外引入文件共 10 个：6 个按前端分类归“数据治理质量与元数据”（资产新增两个页面、资产字段详情、质量任务两个页面、数据查询页），3 个归“数据研发与集成”（集成任务的清洗规则组件），1 个是公共类的 `qdata-ui/src/store/project/project.js`。 <!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- 页面：46 个视图文件共 20183 行。结构元素 493 个——权限指令 41、表单项 244、表格列 168、对话框 28、开关 12；脚本里顶层命名的处理函数 547 个（以上是现用校验脚本的抽取逻辑在 46 个文件上的计数）。单行书写的 `v-if`、`v-show` 表达式只有三十二种，与业务有关的是表类型（`tableType`）、创建方式（`createType`）、发布状态与方式（`releaseStatus`、`releaseMode`）、是否物化详情、是否详情页，其余是分页、搜索开关与列显隐；数据源域用的两个过滤模式（`datasourceType`、`type ==`）在本域零命中。近克隆不能压缩：四个标准登记页面各 778 至 785 行，两两相差 17 至 33 行；`views/dp/dataElem/` 与 `views/dp/dataCodeTable/` 的九对同名文件相差 4 至 111 行（统一差异格式、上下文为 0 时数加减行）。
- w-data 侧在本域没有实现：迁移 `001` 至 `006` 没有 `dm_`、`dp_` 建表；后端包只有 `datasource`、`linkage`、`project`、`scheduler`、`security`；前端与后端源码里检索不到数仓分层、主题域、业务分类、数据分域、数据元、逻辑模型这些概念名；ContiNew 菜单覆盖层只有四个 SQL（数据源菜单、项目菜单、项目角色菜单、禁用 snail-job 菜单）；`docs/design/` 没有本域的所有者文档。
- 现有校验脚本 `/scripts/qdata-reference/ledger.mjs`（951 行）与它服务的数据源台账（菜单 14、接口 29、字段 33、页面 238、类型 23 行，锚点 515 处 0 漂移）是本域台账的形态先例，但脚本有五处只适配数据源域的形状：`scope.json` 的页面与接口文件是“一个页面配一个接口文件，另加若干对”的写法（第 660 至 681 行），装不下本域 46 个视图文件与 9 个接口文件的多对多；显隐条件的过滤模式写死为数据源类型（第 309 行）；菜单 `entry` 标签按 `dpp/` 前缀写死为“研发入口”或“资产入口”（第 206 行）；“待核对”的承接自承接检查写死 `WI46`（第 526、527 行），本域写“承接：WI41”会机械通过；调用方（`used_by`）只校验路径在快照里存在（第 557 至 565 行），不核对有没有漏列——数据源域闭环审计第 1 轮唯一的 P1 就是漏了 7 个调用方。脚本的测试 `/scripts/qdata-reference/ledger.test.mjs` 有 9 个用例。`anchors.mjs`、`evidence.mjs`、`build.mjs` 与域无关，不需要改。
- 没有 qData 参考环境：页面与菜单需要运行态才能确认的条目只能做静态源码对照。

## Goals

- 交出数据建模与标准域的四类台账（菜单与权限、接口与数据表、字段与模型、页面与行为），每个可枚举的条目有一行：qData 侧证据、w-data 侧落点与证据、差异状态与承接的工作项。
- 校验脚本按域工作：数据源域的检查结果与改动前相同；本域的全部锚点（菜单行、字段、端点、页面结构元素、接口函数、命名处理函数、显隐条件）恰好各被覆盖一次，状态取值合法，证据引用可解析。
- 调用方不再靠人记：脚本按端点路径找到接口函数、再按 import 语句找到引入文件，算出的引入方必须都列在 `used_by` 里；引入方所属业务域的台账工作项必须出现在该行。
- 总览写清 qData 侧的异常、跨域依赖与留给 WI25、WI26、WI40、WI42 和所有者的未决项。

## Non-Goals

- 不实现任何功能，不改编译、产品代码与产品测试；分层、业务与主题域、标准、逻辑模型和字段由 WI25 承接，物化由 WI26 承接。
- 不做运行态对照（截图、逐角色可见性、交互复核）——需要 qData 参考环境，由 WI9、WI14 承接。
- 不裁定域边界：规则关联表与基础管理域的审计、清洗规则的归属，类目表、隐藏入口的去留，标准代码表与标准数据元两套页面的取舍，都作为未决项交给所有者，在 WI25 立项时裁定。
- 不对照域外调用方页面自己的行为——它们归各自域的台账（WI40、WI42）；本台账只登记“谁引入了本域的接口函数”。
- 不给名称相近但组件、表、页面都在别的域的菜单立行（类目、主题、模型管理等），只在总览写明排除口径。
- 不把快照里的文件复制进仓库；台账只登记路径、行号与计数。

## Task Route

- Type: `verification or audit work`（台账与校验脚本的扩展，不改产品行为）
- Owner Docs: `docs/requirements/qdata-capability-preservation.md`（§4、§7.1）
- Skill Selection Basis: `docs/skills/` 下只有 `common/` 的审计提示；脚本的写法参照 `/scripts/qdata-reference/ledger.mjs` 与它的测试，不引入新依赖。独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。

| 要做的事 | 先读 |
| --- | --- |
| 台账方法与证据要求 | `docs/requirements/qdata-capability-preservation.md` §4、§7.1；`docs/lessons/01-garbled-check-exit-zero-is-not-proof.md`、`docs/lessons/02-universal-claims-need-full-population-check.md` |
| 形态先例 | `docs/references/qdata-1.6.11/ledgers/datasource/README.md` 与同目录的 `scope.json`、五份 CSV；`docs/plans/qdata-migration/2026-12-07-0405-datasource-domain-ledger-plan.md` 的闭环审计记录 |
| 分类与清单 | `docs/references/qdata-1.6.11/README.md`，同目录的菜单种子、字段、表分类、前端分类四份 CSV |
| 候选依据 | `node scripts/qdata-reference/evidence.mjs --tables` 与 `--ui` 的只读输出 |

## Infrastructure And Config Prereqs

- Node `^22`；脚本零第三方依赖。qData 快照经 `QDATA_SNAPSHOT_DIR` 提供，只读、不可信：不在其中运行脚本、构建工具或解释器，不向其中写文件，内容只经 `build.mjs` 导出的 `loadSnapshot` 与 `readBlobText` 读取已提交的对象。
- 所有凭据只经环境注入；工具输出里显示层脱敏的占位值不得写回任何文件。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`；带 `QDATA_SNAPSHOT_DIR` 的键先确认快照 `HEAD` 是固定提交且工作区干净）：

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `regression` | `node --test scripts/qdata-reference/*.test.mjs && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` | exit=0；全部用例通过，新增用例真实运行而不是跳过 |
| `ledger` | `node scripts/qdata-reference/ledger.mjs --check --domain datasource && node scripts/qdata-reference/anchors.mjs --check --domain datasource` | exit=0；数据源域五个锚点的数量与改动前相同（菜单 14、字段 33、端点 29、`pages.csv` 238 行对应的结构元素与接口函数、类型 23），锚点核对 515 处 0 漂移 |
| `modeling-ledger` | `node scripts/qdata-reference/ledger.mjs --check --domain modeling && node scripts/qdata-reference/anchors.mjs --check --domain modeling` | exit=0；输出菜单 90、字段 280、端点 119 与各视图文件的结构元素数、接口函数 96 |
| `reference-baseline` | `node scripts/qdata-reference/build.mjs --check` | exit=0（分类基线不因本计划改变） |
| `docs` | `node tools/check-doc-timeliness.mjs`；`AGE_ALLOW_LINE_REFS=1 AGE_ACTIVE_DOC_FILES="docs/plans/qdata-migration/2026-12-17-0304-modeling-domain-ledger-plan.md,docs/roadmaps/qdata-migration-roadmap.md" node tools/check-doc-references.mjs`；`node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md`；以 `GIT_INDEX_FILE` 指向 `_tmp/` 下的索引副本，在副本上 `git add -A -- docs` 后运行 `node tools/check-docs-garbled.mjs --blocking` | 四条都 exit=0；乱码检查的扫描数量覆盖本次新增的文件，真实索引保持为空 |

## 台账的形态

目录是 `docs/references/qdata-1.6.11/ledgers/modeling/`，内含 `scope.json`、`menus.csv`、`apis.csv`、`fields.csv`、`pages.csv`、`types.csv` 与总览 `README.md`。五份 CSV 的列与数据源域台账相同。

`scope.json` 的键（数据源域的 `scope.json` 在同一改动里迁到同一组键）：

- `domain`、`workItem`：域标签与本台账所属的工作项（本域是“数据建模与标准”与 `WI41`）。
- `menus.componentPrefixes`（本域是 `dm/`、`dp/`）、`menus.seedCsv`、`menus.entries`（可选：组件前缀到入口标签的对应，只用于 `entry` 列与骨架；数据源域声明资产、研发两个入口，本域不声明）。
- `tables`、`fieldsCsv`、`controllers`：与现在相同（本域 15 张表、15 个控制器）。
- `pages`：视图文件数组，取代 `page` 与 `additionalPages[].page`（本域 46 个，即前端分类里本域的全部 `.vue` 文件）。
- `apiFiles`：接口文件数组，取代 `apiFile` 与 `additionalPages[].apiFile`（本域 9 个）。
- `conditionPatterns`：显隐条件的过滤模式数组，取代写死的两个模式（正则片段，对 `v-if`、`v-show` 的属性值做包含匹配）；数据源域声明 `datasourceType` 与 `type ==`，本域声明 `tableType`、`createType`、`releaseStatus`、`releaseMode`、`isMaterializedDetail`、`isDetail`。
- `types`：可选，本域不声明（没有可对照的类型常量，`types.csv` 只有表头）。
- `callers`：可选，声明后启用调用方核对——`apiRoot`（`qdata-ui/src/api`）、`sourceRoot`（`qdata-ui/src`）、`classificationCsv`（前端分类 CSV 的仓库内路径）、`ledgerByDomain`（业务域标签到该域台账工作项的对应：基础管理 WI38、数据源与资产基础 WI39、数据研发与集成 WI40、数据治理质量与元数据 WI42、数据服务 WI43、智能问数 WI44、系统与公共能力 WI45）。两个域都声明。

继续声明 `page`、`apiFile`、`additionalPages` 的 `scope.json` 不再被接受，脚本报错退出并提示改用新键。

各台账的行：

- `menus.csv`（90 行）：`wdata_target` 与 `wdata_evidence` 留空（w-data 没有对应菜单）。普通菜单与按钮写 `未映射`，`note` 写承接的工作项（发布模型 2731 及其按钮承接 WI26，其余承接 WI25）与本行的事实（种子与后端权限串不一致、C 菜单作子节点、共用组件或权限串）。2376、2383、2390 三条隐藏菜单写 `待所有者裁定`，`note` 写待裁定事项——是否在 w-data 保留这个入口和它背后的能力，并写明父 ID 2306 不存在、组件是否存在——与承接 WI25。它们名下的 18 条按钮写 `未映射`，`note` 写“随父菜单的裁定”与承接 WI25。
- `apis.csv`（119 行）：`qdata_permission` 写生效的权限串；没有生效注解的 41 行留空，`note` 写明方法上方被注释掉的注解串，或写明没有任何注解行。`used_by` 列出引入方的全部文件（分号分隔）：脚本算出的引入方是下界，执行者按源码核对后可以补，不可以删；没有引入方的留空并在 `note` 写“前端没有引用”。`DpModelMaterializedController` 的 6 个端点承接 WI26，其余承接 WI25。状态：引入方里有本域文件的端点，以及没有引入方的端点，写 `未实现`；引入方全在域外的写 `归属其他域`，`owner_ledger` 列出各调用方域的台账工作项。任何行的引入方里有域外业务域的文件时，那个域的台账工作项必须出现在 `owner_ledger` 或 `note`；公共类的文件不计入，只在 `note` 提及。
- `fields.csv`（280 行）：全部写 `待核对`，`note` 写 `待核事项：qData 字段在 w-data 的落点（表、列、类型）未定；承接：WI25`；`dp_model_materialized` 的 21 行承接 WI26。`wdata_target`、`wdata_type`、`wdata_evidence` 留空。
- `pages.csv`：`item_kind` 取七种。五类结构元素（493 行）每个元素一行，`qdata_evidence` 是 `视图文件:行号`；`form_item` 行的 `note` 照抄该项所在分组命中过滤模式的显隐条件，没有的不写。`api_function`（96 行）一行一个接口函数，`qdata_evidence` 是 `接口文件:行号`，`note` 写它对应 `apis.csv` 的哪一行与被哪些文件引入；指向域外控制器端点的 6 个函数写 `归属其他域`，`note` 写端点路径、控制器所在模块与承接的台账工作项（以数据源域台账与分类基线为据）；`save` 写 `待核对`，`note` 写 `待核事项：该函数指向的端点在 1.6.11 里没有控制器方法、也没有引入方；承接：WI25`。`behavior` 行每个命名处理函数至少一行（547 个处理函数），`qdata_item` 是处理函数名，`qdata_evidence` 是 `视图文件:行号`。除上述两类 `api_function` 行外都写 `未实现`，`note` 写承接的工作项——物化相关的三个文件（`dp/materializedModel/index.vue`、`dp/model/detail/materialization.vue`、`dp/model/detail/materializationLog.vue`）承接 WI26，其余承接 WI25。`wdata_behavior` 与 `wdata_evidence` 留空。 <!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- `types.csv`：只有表头。

状态取值沿用脚本的集合，不新增。`未实现`、`未映射`、`归属其他域`、`待核对` 的行都要写承接的工作项，且不能是 WI41 自己。

总览 `README.md` 写：范围与边界（不入本的相近菜单、域外调用方怎么处理）、方法、状态取值、统计块（由 `--write` 生成，不手写数字）、qData 侧的异常（隐藏与停用菜单及不存在的视图、权限串的四类不一致、41 个没有生效注解的端点、33 个没有前端函数的端点与没有引入方的函数、近克隆页面）、跨域依赖（本域依赖别的域、别的域依赖本域，含被提交的构建输出目录这个计数口径）、留给 WI25、WI26、WI40、WI42 的未决项与需要所有者裁定的事项、残余（没有运行态对照）。

## 校验脚本的改动

`/scripts/qdata-reference/ledger.mjs` 保持四个模式并新增一个，都在仓库根运行、都要求 `--domain <目录名>`：

1. `scope.json` 按“台账的形态”的新键读取；页面与接口文件各自成表，结构元素行必须唯一归属一个已声明的视图文件，`api_function` 行必须唯一归属一个已声明的接口文件；逐个视图文件比较五类元素的行号集合，逐个接口文件比较导出函数名集合。
2. 显隐条件按 `conditionPatterns` 过滤；没有声明时本域不收集条件。
3. 菜单锚点的 `entry` 取自 `menus.entries`，没有声明的留空。
4. “待核对”的承接检查用 `scope.workItem` 取代写死的 `WI46`：承接工作项不存在、已关闭或等于本台账的工作项都拒绝。
5. 调用方核对（`scope.callers` 声明时）：
   - 接口函数块：`apiRoot` 下每个顶层 `export`（命名或默认导出）到下一个顶层 `export` 或文件末尾算一个函数块，先剥注释再取块内第一个 `url:` 与 `method:`；`url:` 的值取到结束该属性的逗号或换行为止。命名导出块的名字取 `function`、`const`、`let`、`var` 后面的标识符，默认导出块没有名字。`url` 的写法认三种——引号字符串、字符串加若干个 `+` 拼接段（字面量段按原样切段，其余段记作一个通配段）、模板字符串（`${…}` 记作通配段）；`method` 不分大小写。路径按段比较，控制器的 `{参数}` 段与通配段等价。
   - 引入方：`sourceRoot` 下每个源码文件的 `import … from '说明符'` 语句（子句可跨多行），说明符是 `@/` 别名或相对路径、带或不带 `.js`、可落到 `index.js`，解析到 `apiFiles` 里的某个文件时，花括号里的每个名字各记一个引入方；整体引入（`* as` 或默认引入）记为引入该文件的全部函数。
   - 引入方的分类域取自 `classificationCsv` 里该文件所在行的域：等于本域的算本域文件；其余算域外文件，其中在前端分类里查不到的按没有台账工作项处理。
   - `--check` 始终运行：每个端点行，算出的引入方集合必须包含在 `used_by` 里，缺的逐个报出。
   - `--check` 只在 `apis.csv` 没有骨架行时运行：`used_by` 里每个域外文件，只要它的分类域在 `ledgerByDomain` 里有台账工作项，那个工作项必须出现在该行的 `owner_ledger` 或 `note` 里。
   - `--print-anchors`：按端点列出指向它的接口函数（文件、函数名、行号）与引入方（路径、分类域）。
   - `--write-skeleton`：`apis.csv` 的 `used_by` 预填算出的引入方。
6. `--write-skeleton`：按 `--print-anchors` 的锚点类清单写五份 CSV——只预填键与 qData 侧证据（菜单行与字段行照现在的锚点格式；端点行预填生效权限串与 `used_by`；结构元素行、`api_function` 行、`behavior` 行各一行，`qdata_item` 取元素标签上的 `label`、`title` 或权限串的原文、函数名、处理函数名，取不到的写元素类型与行号），`status` 与 w-data 侧各列留空；没有类型声明时 `types.csv` 只写表头。目标文件里只要有一行 `status` 非空，就什么都不写并 exit=1；目标文件不存在或只有骨架行时整体重写，重复运行结果相同。
7. `--check` 的其余行为不变：骨架行（`status` 为空）一律拒绝，每行 w-data 侧至少一列非空，`已实现并验证` 须引用验证记录的具体行，证据路径与行号可定位，总览统计块在总览存在时与实际分布一致，引用覆盖在 `pages.csv` 没有骨架行时运行：处理函数比对的是 `behavior`、`action` 行的 `qdata_item`、`qdata_evidence` 与 `note` 三列拼起来的文本（骨架把处理函数名写在 `qdata_item`），显隐条件比对的是 `form_item`、`table_column`、`behavior` 行的 `qdata_evidence` 与 `note`。成功输出增加一行调用方核对的端点数与引入方数。

## Phase 1 — 校验脚本扩展与骨架

Targets: `/scripts/qdata-reference/ledger.mjs`、`/scripts/qdata-reference/ledger.test.mjs`、`docs/references/qdata-1.6.11/ledgers/datasource/scope.json`、`docs/references/qdata-1.6.11/ledgers/modeling/`（新目录：`scope.json` 与五份 CSV 骨架）
Skill: `none`

- [x] Fix: `scope.json` 的页面与接口文件改为 `pages` 与 `apiFiles` 两个数组，检查按“校验脚本的改动”第 1 条工作；数据源域的 `scope.json` 迁到新键并声明 `menus.entries`、`conditionPatterns`、`callers`。
- [x] Fix: 显隐条件、`entry` 标签、承接自承接检查三处写死的数据源域取值改为按 `scope.json` 读取（“校验脚本的改动”第 2 至 4 条）。
- [x] Add: 调用方核对与 `--write-skeleton`（“校验脚本的改动”第 5、6 条）；`--print-anchors` 按新结构输出。
- [x] Add: 本域的 `scope.json`——15 张表、15 个控制器、46 个视图文件、9 个接口文件，路径取自两份分类 CSV 与快照的文件清单；过滤模式与调用方配置按“台账的形态”。
- [x] Add: `ledger.test.mjs`——每种 URL 写法与路径段的归一（含 `dataDomain.js` 第 82 行那种拼接段里带 `'/'` 字面量、属性值以逗号结尾的样例）、跨行 import 与别名解析、整体引入、调用方下界的缺列报错、域外业务域缺台账工作项的报错、承接等于本台账工作项被拒、`--write-skeleton` 的拒绝与幂等，各至少一个用例；既有用例随签名变化更新。解析逻辑写成可用字符串夹具测试的纯函数。
- [x] Decision: 数据源域也启用调用方核对。理由：数据源台账是参照台账，应当满足同一条不变量；WI39 闭环审计第 1 轮的 P1 正是漏列调用方。执行中数据源域报出漏列时，按快照核实后把漏掉的调用方补进数据源台账的 `used_by`（不改任何状态，`used_by` 不是锚点列，不影响行号锚点），并在执行记录里逐条登记；核实后确认是脚本的匹配错了就修脚本。不允许以关闭或放宽核对来消除差异。备选：数据源域不声明 `callers`——改动更小，但参照台账继续带着未知的漏列风险。（执行结果：最终匹配下数据源域没有报出缺列的引入方，`used_by` 未改动；但域外台账工作项核对对 20 处既有行报出缺项，涉及 `owner_ledger`/`note`，超出派发边界，已单列交协调者裁定。）
- [x] Proof: 在 `_tmp/` 下用 `LEDGER_ROOT` 指向通过检查的台账副本，逐个制造反例并各运行一次 `--check`——从一行 `used_by` 里删掉一个算出的引入方；让一个域外业务域的引入方在行里没有对应的台账工作项；对一份有一行 `status` 非空的台账运行 `--write-skeleton`。各 exit=1 并打印对应差异，`--write-skeleton` 的目标文件保持原样。自承接的反例另做夹具：把数据源台账复制到 `_tmp/`，把副本 `scope.json` 的 `workItem` 改成 WI41，先跑一次 `--check` 确认仍通过，再把一行 `待核对` 的承接改成 WI41，exit=1 并打印该行。命令与输出摘要写进报告。
- [x] Proof: 对数据源域在 `_tmp/` 下的空目录运行 `--write-skeleton`，生成骨架的菜单、字段、端点行数与现有数据源台账相同（14、33、29），结构元素与 `api_function` 行数之和相同。命令与结果写进报告。
- [x] Proof: `regression` 与 `ledger` 键 exit=0；数据源域 `--check` 的成功输出里各锚点的数量与改动前相同——菜单 14、字段 33、端点 29、两个视图文件各五类结构元素、两个接口文件的函数数、`behavior` 行数、类型 23、引用覆盖与字典值并集两项已运行（改动前的输出先存到 `_tmp/` 再比较）；输出按新的结构排版并多一行调用方核对的结论。（`regression` exit=0——无快照环境 46 例 43 过 3 跳过、带快照环境 46 例全过 0 跳过，跳过的 3 例是既有快照门控用例；`ledger` 键两命令 exit=0；与改动前输出逐行对比，锚点数字全部一致，差异只有页面锚点与接口函数锚点分行排版和新增的调用方核对行「29 个端点：命中接口函数 27 个，引入方 14 个」；20 处缺项按 Coordinator ruling 在 11 行 note 补写后真实台账通过；`anchors --check` 编辑后 475 处内容核对 0 漂移、11 个未提交行 40 处仅查行号。）
- [x] No owner-doc update required for this phase（文档在 Phase 4 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `node scripts/qdata-reference/ledger.mjs --check --domain modeling` exit=1，打印的差异只有骨架行的两类（`status` 为空、w-data 侧各列全空），没有锚点差异，也没有调用方漏列。（实测 3170 处＝1625 骨架行残留＋1545 w-data 侧各列全空，无其他类型；80 行因 `used_by` 预填非空而免于第二条。）
- [x] `--write-skeleton` 之后五份 CSV 的行数等于锚点数：菜单 90、端点 119、字段 280、页面 1136（结构元素 493、接口函数 96、处理函数 547），`types.csv` 只有表头；再次运行 `--write-skeleton` 文件不变。（五份文件 sha 全等。）
- [x] 数据源域的两个键保持通过，数字与改动前相同。（20 处「域外引入方的台账工作项未出现在 owner_ledger 或 note」经 Coordinator ruling 复核属实，已按裁定在这 11 行的 note 补写域外域与台账工作项（逐条清单见 Execution，只动 note 列）；随后真实台账 `ledger --check --domain datasource` exit=0、`anchors --check` exit=0，锚点数量与改动前逐项一致。）

## Phase 2 — 菜单与权限、接口与数据表

Targets: `docs/references/qdata-1.6.11/ledgers/modeling/menus.csv`、`docs/references/qdata-1.6.11/ledgers/modeling/apis.csv`；数据源台账的 `apis.csv`（仅在调用方核对报出漏列时）
Skill: `none`

- [x] Add: `menus.csv` 90 行按“台账的形态”逐行填写：每行的类型、名称、权限串照种子；`note` 写该行的事实——`visible` 与 `status` 不是 0 的、父节点是 C 菜单的、组件或权限串与别的菜单相同的、权限串带脏字符的、种子的权限串在后端没有同名生效或被注释串的。
- [x] Add: `apis.csv` 119 行：逐个端点看控制器源码填写 `qdata_permission` 与注解情况；`used_by` 以骨架预填的引入方为下界，按 `--print-anchors` 的调用方清单核对后补齐；`note` 写是否被前端引用、域外引入方所属的域与公共类文件；状态、`owner_ledger` 与承接按“台账的形态”。
- [x] Proof: 调用方穷举的全量核对——对 9 个接口文件各运行一次 `git -C "$QDATA_SNAPSHOT_DIR" grep -l "api/<文件路径>" -- qdata-ui/src`，文件数与脚本算出的引入该文件的文件数逐个比较；有差别的逐个说明原因（整体引入、动态引入或脚本没匹配上的写法），结果写进报告。（9 个文件里 8 个逐一相等；dp/model/model.js grep 多出 2 个文件，各自只引入指向域外端点 `/da/dataSource/getDaDatasourceList` 的函数（`getDaDatasourceList`、`tableList`、`columnsList`），不属于任何本域端点的引入方，无整体引入、动态引入或漏匹配。）
- [x] Proof: 41 个没有生效注解的端点逐个读源码确认注解情况，`note` 与源码一致；其中被注释的注解串照抄进 `note`。（按“方法上方”口径：30 行上方有被注释注解串（资产关联 7、规则关联 7、模型字段 10、物化 6，各抽读核实），11 行没有任何注解行（文档控制器全部 9 个、`validateCodeValue`、`getTreeData`，各抽读核实）；与计划基线「31 行注释、10 个无注解行」的差别是文档控制器第 131–134 行是一整个被注释掉的方法（含 `dp:document:document:remove`），不在任何在用端点上方，已单列报告。）
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `--check --domain modeling` 的差异只剩 `fields.csv` 与 `pages.csv` 的骨架行；`--summary` 里 `menus.csv`、`apis.csv` 没有缺承接工作项的行，`menus.csv` 是 87 行 `未映射`、3 行 `待所有者裁定`；`apis.csv` 各状态的行数以执行为准，其中每一行 `归属其他域` 都对应一个引入方全在域外的端点，41 个 `qdata_permission` 为空的行都在 `note` 写明了注解情况。（差异 2832 处＝fields 280×2＋pages 1136×2，无其他类型；`--summary` 缺承接行为「（无）」；`归属其他域` 0 行——8 个有域外引入方的端点同时都有本域引入方，按“台账的形态”全写 `未实现` 并在 note 记域外域与工作项。）
- [x] 数据源域若有补列的调用方，执行记录逐条列出，`ledger` 键 exit=0。（没有需要补列的调用方——引入方下界核对 0 缺列，`used_by` 未改；20 处「域外引入方缺台账工作项」按 Coordinator ruling 在这 11 行的 note 补写后 `ledger` 键 exit=0，逐条清单见 Execution。）

## Phase 3 — 字段与模型、页面与行为

Targets: `docs/references/qdata-1.6.11/ledgers/modeling/fields.csv`、`docs/references/qdata-1.6.11/ledgers/modeling/pages.csv`、`docs/references/qdata-1.6.11/ledgers/modeling/types.csv`
Skill: `none`

- [x] Add: `fields.csv` 280 行：类型与注释照字段清单，`note` 按表写承接（`dp_model_materialized` 承接 WI26，其余 WI25）。
- [x] Add: `pages.csv`：结构元素行核对骨架生成的 `qdata_item` 并补 `form_item` 行的显隐条件；`api_function` 96 行写对应的 `apis.csv` 行、引入方与状态；`behavior` 547 行逐个核对处理函数名与行号；状态与承接按“台账的形态”。允许用 `_tmp/` 下的一次性脚本批量填写同质的行，但 `api_function` 的 7 个特例行、命中过滤模式的 `form_item` 行与物化相关的行逐个手填并复核。（函数级映射用导出的纯函数现算：89 个函数各命中一个端点、7 个无命中与计划逐一相符；39 个无引入方端点恰为计划口径的 33+6；`form_item` 显隐条件按“最近的前置命中条件”映射到同组各行，2 个不辖任何 `form_item` 的条件经核实后分别挂到同文件语义最近的 `behavior` 行并注明原因。）
- [x] Add: `types.csv` 只有表头。
- [x] Proof: 在 `_tmp/` 副本上制造反例各运行一次 `--check`——删去一行结构元素；把一行 `behavior` 的处理函数名改成不存在的名字；从 `form_item` 行的 `note` 里去掉一条命中的显隐条件；删去一行 `api_function`。各 exit=1 并打印对应差异。命令与输出摘要写进报告。（删结构元素与删 `api_function` 各报「台账缺少锚点」；改名用名字唯一的 `parseReleaseDatabaseList` 报「没有被任何 behavior/action 行引用」；显隐条件反例分两层：按字面从一行 `form_item` 去掉条件后检查仍通过——同一条件照数据源域先例被同组其余 `form_item` 行引用，去掉唯一引用行（本域两个无结构元素文件的条件挂在 `behavior` 行）后报「没有被任何 form_item/table_column/behavior 行引用」，两例都写进报告。）
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

Exit Criteria:

- [x] `node scripts/qdata-reference/ledger.mjs --check --domain modeling` exit=0（五份台账都没有骨架行，引用覆盖已运行并通过，总览尚不存在所以统计块未检查）。（输出：菜单 90、字段 280、端点 119、46 个视图文件逐文件结构元素数、接口函数合计 96、behavior 547、引用覆盖与字典值并集已运行并通过、调用方核对 119 个端点命中 89 个函数 48 个引入方。）
- [x] 四类反例都被拒绝。

## Phase 4 — 总览与文档对齐

Targets: `docs/references/qdata-1.6.11/ledgers/modeling/README.md`（新）、`docs/references/qdata-1.6.11/README.md`、`docs/references/README.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/logs/2026/12-17-qdata-migration.md`、`docs/logs/index.md`
Skill: `none`

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Add: 总览 `README.md` 按“台账的形态”写全各节，统计块由 `--write` 生成。（范围与边界、方法、状态取值、统计块、qData 侧异常、跨域依赖、未决项与所有者裁定、残余八节齐全；统计块由 `ledger.mjs --write --domain modeling` 生成，`--check` 报「总览统计块 已检查」。）
- [x] Fix: `docs/references/qdata-1.6.11/README.md` 的命令一节补上本域的校验与锚点检查命令，并把只提数据源域的描述改为按域工作；`docs/references/README.md` 的清单一节加上本域台账。
- [x] Fix: `docs/requirements/qdata-capability-preservation.md` §7.1 指向本域台账，并把“不能由当前基线对齐工作项 WI46 自承接”改成按台账所属工作项表述（数据源域仍是 WI46，本域是 WI41）。
- [x] Fix: `docs/context/project-context.md` 的“qData 台账锚点检查”一行改为覆盖两个域的命令；`docs/context/codebase-map.md` 的 Scripts 一行按脚本的现状描述（模式与按域配置的 `scope.json`）。
- [x] Add: 路线图专用日志追加 `AI decision:` 条目（页面与接口文件解耦成两个数组、调用方核对作为下界并在数据源域启用、骨架由脚本生成、三个隐藏菜单交所有者裁定而按钮随父菜单、字段全部待核对、近克隆页面不压缩）与一条 `Verification:` 状态行。
- [x] Proof: `regression`、`ledger`、`modeling-ledger`、`reference-baseline`、`docs` 五个键均 exit=0。（逐键输出见 Execution 的 Phase 4 记录；`docs` 键首轮 exit=1——本总览与执行记录里五处快照路径写成反引号被当作仓库内路径，按计划既有惯例补 `doc-ref: external` 行注解、两处改为前导斜杠或去反引号后 exit=0，未放宽任何检查。）
- [x] Proof: `git status --porcelain` 列出的路径只落在 `/scripts/qdata-reference/` 与 `docs/` 之下。（11 个修改与 2 个新增路径全部在这两处。）
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）。评估时至少考虑两个候选：41 个没有生效权限注解的端点是 qData 侧的事实而不是 w-data 的缺陷；调研数字与脚本口径的三处出入（把注释掉的注解行数成生效、按钮行的 `null` 字符串、端点数）是否构成本域台账之外的重复模式。（结论：都不立——bug note 无产品缺陷；「调研计数 ≠ 脚本口径」是经验 02 的又一次出现且该口径已由脚本机械把守，若再出现第三次重复按 Hard Rule 9 提升，理由写进日志。）

## Execution

- Executor: s-wi41-exec-01
- 起点（2026-12-17）：HEAD `bf4f189029f0c7c4d046b06cbd8dd7a14d150284`，工作树里只有本计划的改动。数据源域 `--check` 在脚本改动前的成功输出由协调者在派发前保存（菜单 14、字段 33、端点 29，两个视图文件各 action 5、form_item 42、table_column 14、dialog 3、switch 1，接口函数 21 与 8，`behavior` 79 行，类型 23），执行者按 Phase 1 的 Proof 自行再存一份用于比较。
- Phase 1 (2026-12-17): 新增 `/scripts/qdata-reference/ledger.mjs` 的调用方核对（函数块切分、URL 三种写法解析、段比较、import 解析与别名落点、引入方下界核对、域外台账工作项核对）与 `--write-skeleton`（`buildSkeletonFiles`、`findSkeletonRefusal`），`scope.json` 改按 `pages`/`apiFiles`/`conditionPatterns`/`menus.entries`/`workItem`/`callers` 读取（旧键 `page`/`apiFile`/`additionalPages` 报错退出）；`docs/references/qdata-1.6.11/ledgers/datasource/scope.json` 迁到新键，新增 `docs/references/qdata-1.6.11/ledgers/modeling/scope.json`（46 视图、9 接口、15 控制器、15 表，路径全部经快照 `ls-files` 核实）与五份 CSV 骨架；`ledger.test.mjs` 9 例扩到 17 例。验证：`regression` 键 exit=0（无快照环境 46 例 43 过 3 跳过——跳过的是既有快照门控用例；带快照环境 46 例全过 0 跳过）；数据源 `anchors --check` 515 处 0 漂移；数据源 `--check` 在补齐域外台账工作项的 `_tmp/` 副本上通过且与改动前输出逐行一致（仅页面锚点与接口函数锚点分行排版、新增调用方核对行「29 个端点：命中接口函数 27 个，引入方 14 个」）；建模域 `--check` exit=1 仅骨架行两类差异（3170 处）；骨架幂等（重跑五份 sha 全等）；四个反例各 exit=1（删算出引入方、删域外台账工作项、骨架拒绝且文件不变、自承接 WI41）；数据源空目录骨架 14/33/29、元素 130、接口函数 29 与现台账一致。关键决定与修复：段匹配按计划「控制器的 {参数} 段与通配段等价」实现为通配段不与字面量段相当（初版宽松匹配把详情函数误配成同前缀各端点的调用者，已修并有测试）；函数块行号改用保行注释剥离（`stripJsComments` 不保长，首版行号整体错位）；处理函数定位允许 `async` 前缀（themeDomain/index.vue 的 `handleUpdate` 曾得行号 0）；骨架元素 `qdata_item` 提取绑定式 `:label`/`:title` 原文（本域 label 多为 i18n 绑定，静态提取会全部落兜底）。未决（交协调者裁定）：启用调用方核对后，数据源台账 `apis.csv` 第 2、4、5、10–17 行共 20 处「域外引入方的台账工作项未出现在 owner_ledger 或 note」（WI40×11 行、WI42 另见第 2、10 行）——派发边界只允许改该台账的 `scope.json` 与补 `used_by`，不放开这一边界就无法让 `ledger` 键回到 exit=0；Phase 1 相应 Proof 与退出标准第 3 条保持未勾。本阶段无所有者文档更新、无日志。
- Phase 2 (2026-12-17): 填写 `docs/references/qdata-1.6.11/ledgers/modeling/menus.csv`（90 行：87 `未映射`、3 `待所有者裁定`；`note` 含隐藏/停用、C 菜单作子节点、组件或权限串共用、2380 脏前缀、19 个权限串无后端同名串——其中模型字段 7 行与资产关联 7 行注明了后端被注释串的写法差异、标准检索等 5 个菜单无任何后端同名串）与 `apis.csv`（119 行全部 `未实现`：80 行有引入方、39 行前端没有引用；41 个无生效权限串的行按源码注明 30 个被注释串与 11 个无注解行；8 个端点有域外引入方且同时有本域引入方，域外域与工作项写入 note；无 `归属其他域` 行）。验证：`--check --domain modeling` 差异只剩 fields/pages 骨架行（2832 处）；`--summary` 缺承接行为「（无）」；调用方穷举核对 9 个接口文件、8 个逐一相等，model.js 多出的 2 个 grep 文件只引入指向域外端点的函数；41 个注解情况抽读源码核实。修复：`tokenizeCell` 增加全角冒号切分（「承接：WIxx」是需求文档规定的规范写法，此前 `--summary` 与域外台账工作项核对都认不出该格式的编号；修后数据源域 20 处缺项不变，证明非误报）。偏离：计划基线「31 行被注释注解、10 个无注解行」与逐端点核实口径差 1——文档控制器被注释的第 131–134 行是一整个方法（含 `dp:document:document:remove`），不在任何在用端点上方，台账按「方法上方」口径记 30/11。`ledger` 键仍待裁定（见 Phase 1）。本阶段无所有者文档更新、无日志。
- Phase 3 (2026-12-17): 填写 `docs/references/qdata-1.6.11/ledgers/modeling/fields.csv`（280 行全部 `待核对`，`dp_model_materialized` 21 行承接 WI26、其余 WI25）、`pages.csv`（1136 行：1129 `未实现`、1 `待核对`——`save` 按计划原文写待核事项、6 `归属其他域`——指向域外控制器端点的 6 个函数各写端点路径、控制器所在模块与承接台账 WI38/WI39/WI42；其余 `api_function` 行写对应 `apis.csv` 端点与引入方清单，39 个端点行为「前端没有引用」；`form_item` 行按最近前置命中条件补显隐条件，物化相关三个文件的行承接 WI26）与 `types.csv`（仅表头）。验证：`--check --domain modeling` exit=0（全部锚点恰好各覆盖一次：菜单 90、字段 280、端点 119、接口函数 96、behavior 547；引用覆盖与字典值并集已运行；总览未检查）；`anchors --check --domain modeling` exit=0；四类反例都被拒绝（`_tmp/wi41-neg-p3*`）。核对：函数级映射确认 89 个函数各命中一个端点、7 个无命中（`save`、`listDpDataElemRuleRelV2`、`listAttDocumentCat`、`listAttModelCat`、`getDaDatasourceList`、`tableList`、`columnsList`）与计划逐一相符；39 个无引入方端点恰为「33 个无函数 + 6 个有函数无引入方」。抽核 `parseReleaseDatabaseList:703`、`dataDomain/index.vue:100` 的行号与 `qdata_item` 原文与源码一致。实现说明：`behavior` 反例与显隐条件反例都要选「唯一覆盖」的对象才能真实触发——同名处理函数（如 `getList`）在多文件出现、同一条件照数据源域先例被同组多行引用，按字面对同质行操作不构成差异；已在计划该项注明两层的做法。反例副本在 _tmp 下的 wi41-neg-p3 系列目录（Git 忽略）。本阶段无所有者文档更新、无日志。
- Coordinator ruling（2026-12-17，只读复核 Phase 1 至 3 的执行结果之后；执行者在 04:52 被模型额度上限打断，Phase 3 的勾选与阶段记录已落盘）: 四项自定做法与一处事实更正，均接受。(1) 启用调用方核对后数据源台账报出的 20 处差异逐条复核属实：`apis.csv` 有 11 个端点的引入方含别的业务域的文件（研发入口页面属数据研发与集成，WI40；资产新增、数据查询等页面属数据治理质量与元数据，WI42），而所在行的 `owner_ledger` 与 `note` 都没有那个工作项；引入方下界没有缺列。这不在计划「只允许补 `used_by`」的决定范围之内，执行者停下上报是对的。裁定扩大该决定的范围：由执行者在这 11 行的 `note` 补写域外引入方所属的域与台账工作项，状态、证据、`used_by` 与其他列不动；数据源台账的 `apis.csv` 进入本计划的交付路径清单；不允许以关闭或放宽核对来消除差异。(2) 段匹配收紧为通配段只与通配段或 `{参数}` 段相当，接受——计划的原文就是这个语义，宽松匹配会把详情函数误配成同前缀各端点的调用方。(3) `tokenizeCell` 增加全角冒号切分，接受——「承接：WI编号」是需求文档规定的写法，不切分时工作项编号认不出来。(4) 组件前缀归一尾斜杠、处理函数定位允许 `async`、函数块行号用保行的注释剥离、骨架 `qdata_item` 取绑定式标签原文，接受，各有测试或对照输出。(5) 基线更正：41 个没有生效注解的端点里 30 个的方法上方有被注释的注解，其余 11 个没有任何注解行——文档控制器第 130 至 134 行是一整个被注释掉的方法，不在任何在用端点上方，计划原文的「其余 10 个」已更正。
- Ruling applied (2026-12-17): 按 Coordinator ruling (1) 修改 `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv` 的 11 行 note 列（git diff --numstat 11 增 11 删，逐格对比确认只有 note 变化；措辞照裁定示例，WI 编号前后留空格以便 token 切分）：第 2 行 GET /da/dataSource/list 补 WI40（研发入口页面与集成任务的输入输出表单组件）与 WI42（资产新增、数据查询与质量任务等页面）；第 4 行 GET /da/dataSource/dpp/list 补 WI40；第 5 行 GET /da/dataSource/noDppAdd/list 补 WI40；第 10 行 GET /da/dataSource/{id} 补 WI42（资产新增页面）与 WI40（研发入口页面与集成任务的输入表单组件）；第 11 行 POST /da/dataSource 补 WI40；第 12 行 POST /da/dataSource/testConnection 补 WI40；第 13 行 PUT /da/dataSource 补 WI40；第 14 行 DELETE /da/dataSource/{ids} 补 WI40；第 15 行 GET /da/dataSource/editDatasourceStatus/{id}/{status} 补 WI40；第 16 行 DELETE /da/dataSource/{ids}/{type} 补 WI40；第 17 行 GET /da/dataSource/clientsTest/{id} 补 WI40。随后真实运行：`ledger --check --domain datasource` exit=0（锚点数字与改动前一致，调用方核对 29 个端点：命中接口函数 27 个，引入方 14 个）；`anchors --check --domain datasource` exit=0（475 处内容核对 0 漂移，11 个未提交行 40 处仅查行号）。数据源台账其他文件未动（scope.json 的迁移除外）。
- Phase 4 (2026-12-17): 新增总览 `docs/references/qdata-1.6.11/ledgers/modeling/README.md`（范围与边界、方法、状态取值、统计块、qData 侧异常、跨域依赖、未决项与所有者裁定、残余；统计块由 `--write` 生成），登记四处文档：`docs/references/qdata-1.6.11/README.md` 命令一节补本域两条命令并把数据源专属表述改为按域、`docs/references/README.md` 清单加本域台账、需求 §7.1 的自承接表述改为按台账所属工作项（WI46/WI41）并加本域台账链接、`project-context.md` 的台账锚点检查行改为两域四命令、`codebase-map.md` 的 Scripts 行补五个模式与按域 `scope.json`、调用方下界与骨架约束；路线图日志追加两条 `AI decision`、一条 `记录评估`（bug note 与 lesson 都不立，理由与提升条件见日志）与一条 `Verification`。验证：五个键全部真实运行 exit=0——`regression`（带快照环境 46 例全过 0 跳过；无快照 43 过 3 跳过均为既有快照门控用例；unittest 3 项 OK）、`ledger`（数据源 check PASS、锚点 475 处 0 漂移）、`modeling-ledger`（菜单 90、字段 280、端点 119、接口函数 96、behavior 547、总览统计块已检查、调用方核对 119 端点 89 函数 48 引入方）、`reference-baseline`（exit=0）、`docs`（timeliness 63 docs、references 76 active docs、plan-status、临时索引乱码检查 0 疑似，真实索引保持为空）。`docs` 键首轮 exit=1：本总览三行与执行记录两处把快照路径或无前导斜杠的脚本路径写成反引号，被引用检查按仓库内路径核对；按计划既有惯例补 `doc-ref: external` 行注解、执行记录改为前导斜杠或去反引号，未放宽检查。`git status --porcelain` 的 13 个路径全部落在 `docs/` 与 `/scripts/qdata-reference/` 之下。本阶段 `docs/logs/` 已更新（路线图专用日志）。
- Coordinator note（2026-12-17，快照前）: 只读复核执行结果时发现总览「范围与边界」把模型管理入口写成归基础管理或质量域；按前端分类基线，主题与类目入口归基础管理，模型管理入口（`ai/model/index`）归智能问数，已更正。其余内容与计划一致；五个键在快照前自测均 exit=0，数据源域的锚点核对对未提交的 11 行只查了行号，提交后在已提交的树上复跑。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-1-61a21c97 to s-wi41-review-01
- 2026-12-17：iteration 1，共识 needs revision #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-1-61a21c97
  独立评审（只读）结论 needs revision：无 P0；基线逐条用独立命令复核，除两处措辞外全部成立（构建输出文件的口径、`export function` 的全称），冷启动入口契约、`pages` 与 `apiFiles` 的唯一归属、数据源域迁移的等价性、调用方核对与骨架写入的契约、规模与诚实度、Non-Goals 与 Deferred 的划分均无异议。3 项 P1——调用方核对里“域外业务域的台账工作项须出现在行里”没有骨架门控，骨架预填的 `used_by` 含域外文件而 `owner_ledger` 为空，Phase 1 退出标准不可达；`behavior` 行的处理函数名写在 `qdata_item`，而引用覆盖只比对 `qdata_evidence` 与 `note`，547 个处理函数都会报未引用，Phase 3 退出标准不可达；“本域两个模块下 94 个构建输出文件”不成立，94 是全快照口径、本域两个模块下 15 个。3 项 P2——自承接的反例在数据源域副本上演示不了（该域的 `workItem` 是 WI46）；`docs` 键的乱码检查漏写 `GIT_INDEX_FILE`，照字面执行会污染真实索引；“全快照接口目录下只有 `export function` 一种导出写法”不成立（另有 6 处 `export const` 或 `export default`，不影响本域数字）。5 项 P3——没有引入方的端点没写状态；`entry` 写死处是第 206 行；覆盖层四个 SQL 的定语不准；骨架差异必伴生“w-data 侧各列全空”；`url:` 属性值以逗号结尾且拼接段含 `'/'` 字面量是实现陷阱，应进测试夹具。
  协调者修订：全部采纳——调用方核对拆成两段，引入方下界始终运行，域外台账工作项的要求只在 `apis.csv` 没有骨架行时运行，Phase 1 退出标准改写；引用覆盖的比对文本加入 `qdata_item`，`behavior` 行规范写明 `qdata_item` 是处理函数名；94 更正为全快照口径、本域 15 个；自承接反例改为“数据源副本的 `workItem` 改成 WI41”的夹具；`docs` 键补 `GIT_INDEX_FILE`；导出写法的陈述限定到 9 个文件并登记 6 处例外，接口函数块改为按每个顶层 `export` 切分使下界完整；补没有引入方的端点的状态、第 206 行、覆盖层四个 SQL 的列举、骨架差异的两类表述，并把 `dataDomain.js` 第 82 行的样例列为必测用例。请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-2-3cbf1458 to s-wi41-review-01
- 2026-12-17：iteration 2，共识 passes draft review #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-2-3cbf1458
  独立评审（只读，同一评审者，窄范围）结论 passes draft review：第 1 轮的 11 条意见逐条核实已落实，没有引入新的不一致；四个 Phase 的退出标准按字面全部可达——骨架态的调用方下界由预填满足、域外台账工作项的要求被门控跳过，547 个处理函数经 `qdata_item` 命中，`fields.csv` 的待核对措辞通过行规则。两条附加核对成立：被提交的构建输出文件全快照 94 个、八个模块、本域两个模块下 15 个；把函数块切分放宽到每个顶层 `export` 之后，命中本域端点的块仍然只在 9 个接口文件的 `export function` 块上，骨架预填的 `used_by` 没有计划外条目。残余风险沿用第 1 轮：数据源域启用调用方核对后，执行期可能报出漏列，按计划的决定处理。另记一处实现细节：命名 `const` 块与默认导出块的名字取法计划未写，当前没有实际后果。
  协调者备注：采纳该实现细节——第 5 条补一句，写明命名导出块的名字取 `function`、`const`、`let`、`var` 后面的标识符，默认导出块没有名字。请同一评审者对这一句做第 3 轮确认。
- dispatch review #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-3-2b85eded to s-wi41-review-01
- 2026-12-17：iteration 3，共识 passes draft review #review-wi41-2026-12-17-0304-modeling-domain-ledger-plan-3-2b85eded
  独立评审（只读，同一评审者，一句话级窄范围确认）结论 passes draft review：新增的一句与第 5 条的引入方规则互补闭合——命名块按名字落到花括号引入，默认导出块无名、只能经默认引入或整体引入到达，而整体引入按规则记为引入该文件的全部函数；快照接口目录没有裸 `export { … }` 形态。除这一句与回执外，计划相对第 2 轮版本没有别的改动；退出标准的可达性不受影响。

## Verification

- payload 75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117 base=bf4f189029f0c7c4d046b06cbd8dd7a14d150284 paths=["docs/context/codebase-map.md","docs/context/project-context.md","docs/logs/2026/12-17-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-17-0304-modeling-domain-ledger-plan.md","docs/references/README.md","docs/references/qdata-1.6.11/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/scope.json","docs/references/qdata-1.6.11/ledgers/modeling/README.md","docs/references/qdata-1.6.11/ledgers/modeling/apis.csv","docs/references/qdata-1.6.11/ledgers/modeling/fields.csv","docs/references/qdata-1.6.11/ledgers/modeling/menus.csv","docs/references/qdata-1.6.11/ledgers/modeling/pages.csv","docs/references/qdata-1.6.11/ledgers/modeling/scope.json","docs/references/qdata-1.6.11/ledgers/modeling/types.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/ledger.mjs","scripts/qdata-reference/ledger.test.mjs"]
- pass regression wi41coord1 exit=0 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117
- pass ledger wi41coord1 exit=0 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117
- pass modeling-ledger wi41coord1 exit=0 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117
- pass reference-baseline wi41coord1 exit=0 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117
- pass docs wi41coord1 exit=0 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117

## Closure

- dispatch audit #audit-wi41-2026-12-17-0304-modeling-domain-ledger-plan-1-da1d6749 to s-wi41-audit-01
- accepted #audit-wi41-2026-12-17-0304-modeling-domain-ledger-plan-1-da1d6749: passes closure audit——审计者 s-wi41-audit-01 冷启动独立复核：载荷复算一致且 20 路径恰为工作树全部改动、真实索引空；五键复跑全 exit=0（带快照 46 例 0 跳过；数据源锚点 475 处 0 漂移、11 个未提交行 40 处仅查行号；建模菜单 90、字段 280、端点 119、接口函数 96、behavior 547；docs 键临时索引扫描 157 文件 0 疑似）；脚本改动 7 条逐条落实，删结构元素、behavior 改假名、去唯一显隐条件引用、删 api_function、删算出引入方、域外缺台账工作项、骨架拒绝且文件不变、自承接 WI41 八类反例全部复现 exit=1，承接：WI99 仍被拒，数据源 20 处缺项在全角冒号切分后仍如实报出；数据源 apis.csv 11 行逐格仅 note 变化、与裁定逐行一致，11 行域外引入方与分类域经快照逐一核实；建模台账行数 90/119/280/1136/0、41 个空权限行按源码核 34 行一致（文档控制器 130–134 行为整段被注释方法）、used_by 以独立 import 穷举比对 12 个端点全一致（含 8 个域外端点与公共类 note）、物化 72 行承接 WI26、总览统计块与全量枚举一致（种子 18+72=90、权限串 83/57/19、隐藏 3 停用 2、null 组件按钮 24）；scope.json 与两份分类基线零差集；裁定把「只补 used_by」扩到 11 行 note 在决定延长线上，无未完成事项被写成完成；残余 3 项 P3 不阻断——调用方核对只认 scope 声明的接口文件（跨模块同路径接口文件的引入方不受下界核对，实测 GET /da/dataSource/list 经 mc/dataSource/dataSource.js 的两个引入方已在 used_by 与 WI42 note 里）、引用覆盖按子串比对（超串式改名不可察）、behavior 行号仅查存在与行数范围；建议后续域把接口文件声明扩为按快照 URL 反查口径。 payload=75cd89cd99b5792a5bd98d93bea98b163649a33705a259ccf084ef51de5c6117 ownership=whole-files

## Deferred But Adjudicated

### 没有运行态对照

- Classification: `watch-only residual`
- Why Not Blocking Closure: 台账来自静态源码、种子与文档；页面的实际可见性、隐藏路由与运行期表现需要 qData 参考环境；菜单的运行期可见性（角色授权）不逐行定状态，写在总览的残余里。
- Successor Required: `no`（重开事件：qData 参考环境可用时由 WI9、WI14 核验；在此之前出现只能靠运行态判定的归类争议时，先补齐该处的静态证据）

### 域外调用方页面自己的对照

- Classification: `moved to explicit successor ownership`
- Why Not Blocking Closure: 资产、质量、数据查询与集成任务的页面引入了本域的接口函数，本台账只在 `used_by` 里登记它们并要求对应域的台账工作项出现在行里；这些页面自己的行为对照归它们所属域的台账。公共类的 `store/project/project.js` 没有对应的台账工作项，在总览的未决项里交给所有者。 <!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径与行号，不在本仓库" -->
- Successor Required: `yes`（WI42、WI40 的台账；“公共”文件的归属待所有者裁定）

### 域边界与隐藏入口的裁定

- Classification: `moved to explicit successor ownership`
- Why Not Blocking Closure: 规则关联表与审计、清洗规则的归属，类目表服务建模概念却归基础管理，标准代码表与标准数据元两套页面，三个指向不存在视图的隐藏菜单及其 18 个按钮的去留——台账把事实逐行登记并把它们列进总览的未决项，裁定在 WI25 立项时由所有者做出。
- Successor Required: `yes`（WI25 立项时裁定；物化相关的归 WI26）

### 快照里被提交的构建输出

- Classification: `watch-only residual`
- Why Not Blocking Closure: 全快照 94 个路径含 `${project.build.directory}` 的文件是上游提交的构建产物，其中本域两个模块下 15 个；本台账与总览里的计数一律限定在 `src/main`，分类基线不因它们改变。
- Successor Required: `no`（重开事件：分类清单或依赖统计需要覆盖这些文件时）
