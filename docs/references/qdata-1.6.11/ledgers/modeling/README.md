# 数据建模与标准域对照台账

本台账依据 1.6.11 固定快照（提交 `389fd38ba9356273d38a95f09754611a4df77419`）列出数据建模与标准域的来源锚点与 w-data 侧对照；新版运行验证不会自动继承旧版结果。`待核对` 表示指定事项尚未完成，须在备注中写明事项与未完成工作项，不代表已迁移或已验证。`未实现`、`未映射`、`归属其他域`、`待核对` 的行都写有承接工作项，不能是本台账自己的 WI41；建模域的承接工作项是 WI54（优化阶段）。

## 范围与边界

- 范围由分类基线确定（[表分类](../../qdata-1.6.11-table-classification.csv)与[前端分类](../../qdata-1.6.11-ui-source-classification.csv)里业务域为数据建模与标准的行）：业务模型表 15 张（`dm_` 前缀 6 张、`dp_` 前缀 9 张）及字段清单里属于这 15 张表的 280 个字段；前端源码 55 个文件——`qdata-ui/src/views/dm/` 与 `qdata-ui/src/views/dp/` 下 46 个视图文件、`qdata-ui/src/api/dm/` 与 `qdata-ui/src/api/dp/` 下 9 个接口文件；后端控制器 15 个（与 15 张表一一对应）共 119 个端点；菜单种子里组件以 `dm/` 或 `dp/` 开头的 C 菜单 18 条及其名下 72 条按钮，共 90 行。
- 名称相近但组件、表、页面都在别的域的菜单不立行：类目与主题入口归基础管理，模型管理入口归智能问数；挂在质量页面下的按钮 2564（`dp:qualityLog:edit`，质量任务日志详情）组件前缀不在本域，按圈定规则不进菜单锚点。规则关联的归属、类目表的归属、标准代码表与标准数据元两套页面的取舍由所有者 2026-12-17 裁定（见 `docs/design/modeling-management.md` 的「范围」），本台账只登记裁定后的结果。
- 域外调用方只在 `apis.csv` 的 `used_by` 登记「谁引入了本域的接口函数」；这些页面自己的行为对照归它们所属域的台账（WI40、WI42）。公共类文件 `qdata-ui/src/store/project/project.js` 没有对应的台账工作项，只在 `note` 提及。 <!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径，不在本仓库" -->
- 不把快照里的文件复制进仓库；台账只登记路径、行号与计数。

## 方法

设置 `QDATA_SNAPSHOT_DIR` 指向固定干净快照，用 Node 22 在仓库根运行：

```sh
node scripts/qdata-reference/ledger.mjs --check --domain modeling
node scripts/qdata-reference/anchors.mjs --check --domain modeling
```

`ledger.mjs` 按本目录 `scope.json` 现算全部锚点（菜单行、字段、端点、各视图文件的结构元素、接口函数、命名处理函数、显隐条件）并与台账逐项比对，每组锚点恰好各被覆盖一次；声明 `callers` 时按接口函数块与 `import` 语句算出引入方，作为 `used_by` 的下界，并核对域外引入方所属域的台账工作项已出现在行内。`--summary` 列出状态有承接方但未写工作项编号的行。`anchors.mjs` 按台账行最后一次提交时被引用行的内容核对行号漂移。台账只在没有骨架行后逐项核实状态与证据；静态源码对照不证明运行行为等价。

## 状态取值

各台账的取值集合与校验脚本一致：`menus` 为已映射、部分映射、未映射、有意不同、待所有者裁定、待核对；`apis`、`pages`、`types` 为已实现并验证、已实现待验证、部分实现、未实现、有意不同、归属其他域、待参考环境核验、待所有者裁定、待核对；`fields` 为保留、经验证映射、只读历史、明确未支持、待核对。本台账当前使用：`menus` 为已映射与有意不同；`apis` 为已实现并验证与有意不同；`fields` 为保留、经验证映射与明确未支持；`pages` 为已实现并验证（建模浏览器套件走到的行）、有意不同、归属其他域与待核对。带承接状态的行都写明承接工作项。

<!-- qdata-reference:stats start -->
### menus.csv
- 总行数: 90
- 已映射: 40
- 有意不同: 50
### apis.csv
- 总行数: 119
- 已实现并验证: 67
- 有意不同: 52
### fields.csv
- 总行数: 280
- 保留: 238
- 经验证映射: 7
- 明确未支持: 35
### pages.csv
- 总行数: 1136
- 已实现并验证: 17
- 有意不同: 58
- 归属其他域: 6
- 待核对: 1055
### types.csv
- 总行数: 0
<!-- qdata-reference:stats end -->

## qData 侧的异常

- 隐藏与停用菜单及不存在的视图：`visible=1` 的三条（2376、2383、2390）父 ID 2306 在种子里不存在；2376 的组件 `dp/dataElem/index` 与菜单 2315 相同，2383 的 `dp/codeMap/index` 与 2390 的 `dp/dataElemCode/index` 在快照里不存在。停用的两条里，2354 挂在 C 菜单 2307 下且组件与 2307 相同，2368 挂在 C 菜单 2315 下且组件 `dp/dataElemAssetRel/index` 不存在。
- 权限串的四类不一致：(i) 种子与后端写法不同——模型字段的菜单 2354 加 6 个按钮种子是四段小写串（`dp:model:modelcolumn:*`），后端只有被注释的驼峰三段串（`dp:modelColumn:*`）；数据元资产关联的 7 行同理（`dp:dataElemAssetRel:dataelemassetrel:*` 对被注释的 `dp:dataElemAssetRel:*`）；标准登记 5 个菜单的权限串在后端既无生效也无被注释串。(ii) 按钮 2380 的权限串带前导脏字符（`4 dp:dataElemRuleRel:remove`）。(iii) 菜单 2771 与 2315 共用权限串 `dp:dataElem:list`。(iv) 后端生效而种子里没有的 `dm:businessdomainrel` 开头的 7 个。去掉脏前缀后种子有 83 个不同权限串，其中 57 个与后端生效的注解串相同。
- 41 个没有生效权限注解的端点：30 个方法上方有被注释的注解（数据元资产关联 7、数据元规则关联 7、模型字段 10、模型物化 6），11 个没有任何注解行（文档控制器全部 9 个端点、`GET /dp/dataElemCode/validateCodeValue`、`GET /dp/model/getTreeData`）；文档控制器第 130 至 134 行是一整个被注释掉的方法（含 `dp:document:document:remove`），不在任何在用端点上方。校验脚本先剥注释再配对，这 41 个端点的 `qdata_permission` 按现状为空。
- 端点与前端函数：33 个端点没有任何前端函数指向（26 个 export 与 importData 端点、DmBusinessDomainRelController 除 `deletebyDomainId` 外的 7 个、`GET /dm/businessCategory/listPage`、`GET /dp/document/getDpDocumentList`）；6 个端点有接口函数但没有任何文件引入（`/dm/dataLayer` 的列表、详情、新增、修改、删除与 `GET /dp/dataElemRuleRel/{id}`，数仓分层页面只引入 `treeDataLayer`）；9 个接口文件的 96 个导出函数里 7 个指向域外控制器或不存在的端点（`save`、`listDpDataElemRuleRelV2`、`listAttDocumentCat`、`listAttModelCat`、`getDaDatasourceList`、`tableList`、`columnsList`；`save` 指向的 `/dp/dataElemRuleRel/save/{dataElemId}/{ruleType}` 在 Java 源码里没有控制器方法也没有引入方）；反方向 8 个端点的引入方里有域外文件。
- 近克隆页面不压缩：四个标准登记页面各 778 至 785 行、两两相差 17 至 33 行；`views/dp/dataElem/` 与 `views/dp/dataCodeTable/` 的九对同名文件相差 4 至 111 行（统一差异格式、上下文为 0 时数加减行）。单行 `v-if`、`v-show` 表达式 32 种，与业务相关的是表类型（`tableType`）、创建方式（`createType`）、发布状态与方式（`releaseStatus`、`releaseMode`）、是否物化详情、是否详情页，已声明为本域的显隐条件过滤模式。

## 跨域依赖

- 本域依赖别的域：两个模块的 `src/main` 里出现别的域的表名 `DA_ASSET`（4 处）、`ATT_DOCUMENT_CAT`（4 处）、`ATT_MODEL_CAT`（3 处）、`ATT_DATA_ELEM_CAT`（2 处）；import 其他业务模块的类 7 个——资产模块的 `IDaDatasourceApiService`、`IDaAssetApiOutService` 与 3 个 DTO，系统模块的 `ISysDictDataService`、`SysUserMapper`。物化入口 `DpModelMaterializedServiceImpl` 用物化记录自带的连接字段构造 `DbQueryProperty` 并创建数据库查询（第 101、102 行），直接执行 DDL（第 194 行），把执行过的 SQL 记进 `sqlCommand`（第 180、187 行）。
- 别的域依赖本域：其他模块源码 import 本域类的文件 12 个——资产模块 7 个、基础管理模块 3 个、智能问数服务 `DualServiceImpl`（8 个 import）、服务端测试 1 个；其他模块源码里直接写本域表名的文件 4 个——`AttAuditRuleMapper.xml`（第 70 行）、`AttCleanRuleMapper.xml`（第 63、99 行）、`DaAssetMapper.java`（第 67 至 70 行）、`DaAssetServiceImpl.java`（第 553 至 556 行）。
- 计数口径：快照里有 94 个路径含构建输出占位符（`${project.build.directory}`）的被提交文件，本域两个模块下 15 个；本台账与依赖统计的计数一律限定在 `src/main`。

## 未决项与所有者裁定

- WI54：建模域优化阶段——`pages.csv` 里待核对的行（表单项、表格列与处理函数逐元素对照）、下拉选项只取前 100 条、由物化表反向生成模型与「从已有表选字段」，以及批次 A 闭环审计留下的几处文档与健壮性事项（见批次单 `## Closure` 与 `docs/logs/2026/12-18-qdata-migration.md`）。功能批次（批次 A）按所有者 2026-12-17 的决定只迁移功能，逐项对照放在优化阶段。
- WI40、WI42：域外调用方页面（数据研发与集成、数据治理质量与元数据）自己的行为对照；它们的台账工作项已随引入方登记在 `apis.csv` 的 `note`。
- 已由所有者裁定（2026-12-17）：三个隐藏菜单（2376、2383、2390）与停用菜单 2368 不建入口，能力并入数据元详情、权限并入数据元；规则关联表留在建模域，规则本体按编号引用、不建外键；类目表在建模域内实现一份简单类目；标准代码表与标准数据元先做一套通用页面；`save` 指向的不存在端点不迁；公共类 `qdata-ui/src/store/project/project.js` 引入模型接口不处理。 <!-- doc-ref: external reason="qData 1.6.11 只读快照内的路径，不在本仓库" -->

## 残余

没有 qData 侧的运行态对照：页面的实际可见性、隐藏路由与运行期表现需要 qData 参考环境；菜单的运行期可见性（角色授权）不逐行定状态。参考环境可用时由 WI9、WI14 核验。w-data 侧的运行态证据来自建模浏览器套件（真实 Admin、业务服务与一次性 Doris 上的管理员主流程与成员权限边界），记在 `docs/testing/2026/12-17.md`。
