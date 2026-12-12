# 数据源与资产基础域对照台账（WI39）

qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23` 的“数据源与资产基础”域逐项对照台账，对应 `docs/requirements/qdata-capability-preservation.md` §7.1 的四类台账与本域工作项 WI39。分类基线见 `../../README.md`；迁移路线见 `../../../../roadmaps/qdata-migration-roadmap.md`。

本台账是 1.6.9 历史证据；默认校验脚本面向 1.6.11，不直接复现本台账。历史固定提交及两个校验器的完整命令见[旧版清单说明](../../README.md)；新版对照见[数据源域台账](../../../qdata-1.6.11/ledgers/datasource/README.md)。

> 范围裁定提示：所有者已决定只迁移 PostgreSQL 与 Doris，其余数据源类型不迁移。下方逐行状态及统计仍是裁定前的对照快照，其他类型指向 WI18 的文字已过时；WI18 实施时须逐项更新并校验，不能据旧台账认定其余类型仍需迁移。

## 范围与边界

- 锚点来源见 `scope.json`：菜单组件前缀 `da/datasource/index` 与 `dpp/datasource/index` 的 14 条种子行、2 张表（33 个字段）、2 个控制器（29 个端点）、资产页面与接口文件各 1 个、类型对照的字典键 `datasource_type` 与枚举 `DbType`（23 个常量）。
- 研发入口的 7 条菜单行（2513 与 2524 至 2529）收进本台账：它与资产入口共用 `da:dataSource:` 开头的权限串，权限映射必须一次说清；研发入口有意不另建（依据 `docs/design/datasource-management.md`），页面与行为的逐项对照归数据研发与集成域（WI40）。接口文件 qdata-ui/src/api/dpp/datasource/datasource.js（指向 /dpp/datasource/*，快照内路径）在快照里没有任何页面引入，也没有对应控制器，不立行，只在此登记。另有 api/dpp/task 下两个接口文件（index.js 与 etlTask.js）的 createTaskTempTableByExcel2 指向 da/dataSource/createTaskTempTable/2：快照里没有对应的控制器端点，也没有引入方，同样不立行，只在此登记。
- 跨域端点：本域控制器的端点不只服务资产页面。资产页面不调用的端点以 `归属其他域` 立行，`owner_ledger` 列出全部调用方所属业务域的台账工作项（`used_by` 同时列出“公共”文件，但不计入 `owner_ledger`）；本次穷举后没有出现调用方只有“公共”文件的端点，因此没有 `待所有者裁定` 的端点行。
- 页面与行为的 w-data 对照只覆盖资产入口页面（w-data 现有的 `apps/web/src/routes/(main)/(app)/asset/datasource/`）；研发入口页面（快照 qdata-ui/src/views/dpp/datasource/index.vue）与资产页面引入同一组 11 个接口函数，把研发页面的国际化命名空间向资产页面归一之后两页仍有 588 行差异（命令与口径见计划 `docs/plans/qdata-migration/2026-12-07-0405-datasource-domain-ledger-plan.md` 的 Current Baseline；该数字只与那条命令一起引用）。
- 不做运行态对照（截图、逐角色可见性、交互复核）：需要 qData 参考环境，由 WI9、WI14 承接。

## 方法

- 锚点数量由 `/scripts/qdata-reference/ledger.mjs` 现算：菜单行与字段行取自仓库种子清单与字段清单，端点取自两个控制器剔除注释后的映射注解（`value = "…"` 属性行与不带前导斜杠的路径都识别），页面五类结构元素与处理函数、显隐条件取自资产页面剔除注释后的文本，接口函数取自接口文件的导出声明，类型常量与字典值取自枚举与字典文件。
- `used_by` 的调用方按端点路径找接口函数（HTTP 方法加 URL 形状匹配，动态段折算成占位符），再按 import 语句（含跨行 import）找引入它的文件；不做名字全文检索——columnsList 这个函数名在 api/da/dataSource/dataSource.js 与 api/dp/model/model.js（快照内路径）里各有一个（都指向 /da/dataSource/columnsList），集成任务表单与资产新增页里的 columnsList 是对象属性名而非接口函数。
- 证据写成“路径:行号”：`qdata_evidence` 相对快照根解析、快照根下没有的再相对仓库根解析（菜单与字段的 qData 侧证据指向仓库种子清单与字段清单）；`wdata_evidence` 相对仓库根解析。
- 测试引用写成 `路径::方法名` 或 `路径::用例标题`，`已实现并验证` 的行至少引用一条；引用的用例要真的验证该行行为——`apps/web/e2e/datasource.spec.ts` 有 5 条用例，其中 2 条测的是全局消息提示（WI36），不给数据源行为作证。
- 历史校验命令（仅在前述固定提交的解包目录内运行；完整解包与执行方法见[旧版清单说明](../../README.md)，快照位置经 `QDATA_SNAPSHOT_DIR` 注入）：

```bash
QDATA_SNAPSHOT_DIR=<快照目录> node scripts/qdata-reference/ledger.mjs --check --domain datasource
```

- `--print-anchors` 打印锚点类清单与引用覆盖清单；`--summary` 打印各状态行数、菜单种子 `visible`/`status` 分布与“状态有承接方但未写工作项编号”的行；总览统计块由 `--write` 生成。快照缺失、提交不符或工作区不干净时 exit=2；台账与锚点或取值规则不一致时 exit=1。

## 状态取值

- `menus.csv`：已映射、部分映射、未映射、有意不同、待所有者裁定；经所有者确认不另建的条目写 `有意不同`，在 `note` 写明依据。
- `apis.csv`、`pages.csv`、`types.csv`：已实现并验证、已实现待验证、部分实现、未实现、有意不同、归属其他域、待参考环境核验、待所有者裁定。
- `fields.csv`：保留、经验证映射、只读历史、明确未支持。
- 新版台账的待核对规则见 [1.6.11 数据源台账](../../../qdata-1.6.11/ledgers/datasource/README.md)；历史 1.6.9 台账及其固定版本校验器不含这一状态。
- 骨架行是 `status` 为空的行，检查一律拒绝；“未实现”“未映射”等不写成“不迁移”，是否收窄保留范围由各域功能工作项经所有者确认后决定。`有意不同` 与 `待所有者裁定` 在 `note` 写明依据或待裁定事项；`归属其他域` 写 `owner_ledger`（pages.csv 无该列，承接工作项写在 `note`）。

<!-- qdata-reference:stats start -->
### menus.csv
- 总行数: 14
- 已映射: 9
- 有意不同: 5
### apis.csv
- 总行数: 29
- 已实现并验证: 7
- 部分实现: 1
- 未实现: 1
- 有意不同: 11
- 归属其他域: 9
### fields.csv
- 总行数: 33
- 保留: 28
- 经验证映射: 5
### pages.csv
- 总行数: 119
- 已实现并验证: 23
- 已实现待验证: 32
- 部分实现: 4
- 未实现: 30
- 有意不同: 20
- 归属其他域: 10
### types.csv
- 总行数: 23
- 已实现并验证: 1
- 未实现: 22
<!-- qdata-reference:stats end -->

## 类型对照怎么读

`types.csv` 一行对应一个 `DbType` 常量：qData 后端 `DbType.getDbType` 按常量的 `db` 字符串与字典值精确匹配换算，因此常量名与字典值不是一一对应的名字——`MySql` 对应 `MYSQL`、`Oracle11` 对应 `ORACLE`、`Oracle` 对应 `ORACLE_12C`、`PostgreSQL` 对应 `POSTGRE_SQL`、`OSS-ALIYUN` 对应 `OSS_ALIYUN`；`MARIADB`（db 字符串 `2`）与 `OTHER`（`8`）、`CLICK_HOUSE`、`MONGODB`、`OSCAR`、`DB2`、`REDIS`、`RABBITMQ` 在字典 `datasource_type` 的 15 个值里没有入口。页面显隐条件里出现的类型名另有 `MongoDB`——字典里没有该值，已写进 `MONGODB` 行。w-data 现只支持 PostgreSQL（迁移 CHECK 与服务端入参只放行该值），其余类型的状态是 `未实现` 并指向 WI18，不是“不迁移”。

## qData 侧的四处异常（如实登记，不改变状态判定）

1. 资产入口种子的 6 个按钮权限串是小写 `da:datasource:*`，而 qData 页面与后端检查的都是 `da:dataSource:*`（大写 S）——见 `menus.csv` 的 2337 至 2342 行 note。
2. `clientsTest` 端点的权限是 `da:dataSource:remove`，而页面把它放在修改权限（`da:dataSource:edit`）的操作组里——见 `apis.csv` 对应行 note。
3. 资产页面的详情对话框用拼错的字段名 `keyIkeySecretd` 显示密钥，密钥永远显示为空——见 `pages.csv` 详情 KeySecret 行 note。
4. 导入导出的端点与种子按钮都在，但两个页面（资产与研发）的模板里没有接线；页面脚本里的导出路径 `da/daDatasource/export` 与控制器的 `/da/dataSource/export` 不一致，上传地址 `da/daDatasource/importData` 同样不一致，导入模板借用 `system/user/importTemplate` 路径——见 `apis.csv` 的 export、importData 行与 `pages.csv` 的导出导入 behavior 行 note。

## 留给各工作项的未决项

按工作项归类的未决项（`owner_ledger` 或 `note` 已写明承接方）：

- WI18（Doris 与其他数据源类型）：`types.csv` 的 22 个 `未实现` 常量、类型筛选与字典标签列、OSS 组与 Kafka/HDFS config 参数组的表单项。
- WI21（删除数据源前的任务引用检查）：`apis.csv` 的 `DELETE /da/dataSource/{ids}/{type}` 行（部分实现，w-data 删除保持先解除分配）与 `pages.csv` 的 removeDppOrDa 行；任务引用检查随数据研发任务的功能实现。
- WI9、WI14（qData 参考环境）：运行态才能确认的条目（实际可见性、隐藏路由、运行期表现）标 `待参考环境核验`；本次静态对照没有出现该状态的行。
- WI40（数据研发与集成域台账）：研发入口页面与行为的逐项对照；本台账只登记两个入口共用接口与权限串的事实及 588 行差异。

需要所有者裁定的行（`--summary` 列出、`owner_ledger` 与 `note` 都没有工作项编号，逐行如下）：

- 行内状态开关一条链：`apis.csv` 的 `GET /da/dataSource/editDatasourceStatus/{id}/{status}`、`pages.csv` 的 switch 行、列表状态列、接口函数行 editDatasourceStatus、handleStatusChange——w-data 无行内开关，启用经编辑表单并重测连接；是否补行内开关与端点由所有者决定。
- 项目选择弹窗的搜索与列：项目名称搜索输入、负责人下拉筛选、查询/重置按钮、编号列、负责人列、负责人电话列，以及 getProjectOptions、handleQueryProject、resetQueryProject——w-data 用抽屉内复选框列表替代弹窗，这些搜索与列没有对应。
- 列表交互：列显隐配置（getColumnVisibility）、列排序（handleSortChange 与创建时间列）、行多选（handleSelectionChange）、routeTo 跳转辅助——w-data 列表为固定列、固定倒序、逐行操作。

## 残余

- 没有运行态对照：台账来自静态源码、种子与文档；页面的实际可见性、隐藏路由与运行期表现需要 qData 参考环境，由 WI9、WI14 核验；接口、页面与类型台账里需要运行态才能确认的条目标 `待参考环境核验`。
- 菜单的运行期可见性（角色授权）不逐行定状态：菜单种子里 14 行的 `visible` 与 `status` 都是 0（统计块上方由 `--summary` 打印分布），实际可见性归 WI9、WI14 的运行态核验。
- 字典值与常量的换算以 qData 后端 `DbType.getDbType` 的精确匹配为准；若后续发现运行期另有换算分支，需回补本台账。
