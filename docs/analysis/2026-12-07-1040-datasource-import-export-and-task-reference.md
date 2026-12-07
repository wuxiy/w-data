# qData 数据源导入导出与任务引用检查的对照

> 调查日期：2026-12-07。对象：qData 固定快照（提交 5a455b421e07c1ac567930b6e7547e3f4c110e23）里数据源的导入导出、删除数据源时的任务引用检查，以及 w-data 的对应现状，为路线图 M4-WI19 的范围裁定提供事实。承接工作项：`docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI19；逐项台账见 `docs/references/qdata-1.6.9/ledgers/datasource/README.md`。证据是静态源码（快照内相对路径加行号）与仓库代码；没有 qData 参考环境，运行态表现未经核验。事实由一次只读调查取得，协调者抽查了其中的控制器、导出列、界面接线与调用点；本文只澄清事实与取舍，结论待所有者裁定。

## 结论

- qData 的数据源导入导出在固定快照里从界面上走不通：两个数据源页面的模板没有接任何导入导出的入口，脚本里的下载与上传地址和后端控制器对不上，导入模板借用的是用户模板。
- 后端的导入导出端点本身是完整的，但导出会把含密码密文的整列连接配置原样写进表格，导入不做名称、类型与配置的任何校验，也不写项目关联。
- 任务引用检查只挂在带类型参数的删除端点上，查的是研发任务节点参数里的数据源编号；w-data 现在没有数据研发任务，这个检查现在没有可查的对象。
- w-data 没有导入导出，也没有任务引用检查；删除数据源已有“先解除全部分配”这道更严格的规则。
- WI19 的第三部分“普通成员真实浏览器全流程”不依赖前两项，所需的环境、接口与测试基础设施齐备。

## qData 侧事实

### 导出

- 端点 `POST /da/dataSource/export`，权限 `da:dataSource:export`（qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/controller/admin/datasource/DaDatasourceController.java:126-135）。入参是筛选条件而不是编号列表，方法内把分页设为不分页取全量；返回 xlsx 文件流，用 Apache POI 流式写出（qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/utils/poi/ExcelUtil.java:30、1527）。
- 导出列是 `DaDatasourceRespVO` 上带 `@Excel` 注解的 21 个字段（同目录 vo/DaDatasourceRespVO.java:43-127）：ID、数据源名称、数据源类型、数据源配置(json字符串)、项目集合、项目名称、是否是管理员分配给数据研发、IP、端口号、数据库表数、同步记录数、同步数据量大小、描述、是否有效、创建人、创建人id、创建时间、更新人、更新人id、更新时间、备注。
- 没有独立的密码列，密码在“数据源配置”JSON 串里。这一列原样导出：查询与转换链路上没有脱敏（qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/service/datasource/impl/DaDatasourceServiceImpl.java:239-243）。库里的密码是前端加密后再保存的密文（资产页 qdata-ui/src/views/da/datasource/index.vue:1436、1470；研发页 qdata-ui/src/views/dpp/datasource/index.vue:1628、1662），所以导出文件里是密文而不是明文。连接时后端先尝试解密，解不开就原样使用（qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/constants/DbQueryProperty.java:194-201）。

### 导入

- 端点 `POST /da/dataSource/importData`，权限 `da:dataSource:import`（DaDatasourceController.java:137-147）。上传文件按参数名 `file` 绑定，另有布尔参数表示是否支持按编号更新；返回结果消息。
- 服务层 `importDaDatasource`（DaDatasourceServiceImpl.java:511-579）逐行处理：支持更新时按编号更新，否则按编号查重后插入；每一行单独捕获异常并累计成败；只要有失败的行，处理完后抛出异常（573 行），而类级事务（113 行）让整个导入回滚。
- 导入不经过新增与修改路径上的校验：方法体里没有 `normalizeDatasource`、`validateDatasourceConfig`、`checkDuplicateDatasource` 的调用，没有名称唯一、类型换算与配置 JSON 的校验，“数据源配置”原样入库。
- 导入不写项目关联：写关联的方法只出现在新增与修改路径上（DaDatasourceServiceImpl.java:292、310）。
- 导入模板：页面的 `importTemplate` 下载的是 `system/user/importTemplate`（资产页 qdata-ui/src/views/da/datasource/index.vue:1547-1553；研发页 qdata-ui/src/views/dpp/datasource/index.vue:1739-1745），后端只有用户控制器实现它（qdata-module-system/qdata-module-system-biz/src/main/java/tech/qiantong/qdata/module/system/controller/admin/system/SysUserController.java:103-108），生成的是用户列模板；数据源模块没有自己的模板端点或模板文件。

### 界面是否接线

- 两个页面的模板区没有任何触发导入导出的元素：资产页脚本之前的 1 至 929 行与研发页脚本之前的 1 至 1002 行里检索 `handleExport`、`handleImport`、`importTemplate`、`submitFileForm`、`el-upload`、`uploadRef` 都是零命中；模板里生效的权限指令只对应新增、修改、删除三类权限串，没有导出与导入。
- 脚本里的下载与上传地址是 `da/daDatasource/export`（资产页 1531 行、研发页 1723 行）与 `/da/daDatasource/importData`（资产页 1031 行、研发页 1164 行），而控制器的映射是 `/da/dataSource/export` 与 `/da/dataSource/importData`；数据源模块里没有任何映射包含 `daDatasource`。
- 归纳：固定快照里，用户无法从这两个页面完成数据源的导出或导入。六个处理函数只存在于脚本中，台账里对应的六行如实记为未实现。

### 任务引用检查

- 实现是 `DppEtlTaskServiceImpl.checkTaskIdInDatasource`（qdata-module-dpp/qdata-module-dpp-biz/src/main/java/tech/qiantong/qdata/module/dpp/service/etl/impl/DppEtlTaskServiceImpl.java:2250-2252），SQL 在 qdata-module-dpp/qdata-module-dpp-biz/src/main/resources/mapper/dpp/etl/DppEtlTaskMapper.xml:235-270：统计未删除、类型不为 4 的研发任务里，节点参数 JSON 的 `datasourceId` 落在待删编号集合中的数量——按数值精确相等，不是子串匹配；提取写法只有 mysql 与 dm8 两个分支，没有默认分支。
- 生产代码里的调用点只有 `DaDatasourceServiceImpl.java:445`，即带类型参数的删除端点；不带类型参数的删除端点（DaDatasourceController.java:189-192）不做任何引用检查。命中时提示“删除失败,数据源被项目引用!”。
- 没有别的“数据源被引用”约束：数据资产删除有自己的一套同类检查（qdata-module-da/qdata-module-da-biz/src/main/java/tech/qiantong/qdata/module/da/service/asset/impl/DaAssetServiceImpl.java:686、712），数据源只有上面这一处。

## w-data 现状

- 平台权限码 7 个（list、query、add、edit、remove、test、assign），没有导出与导入的权限码、端点与界面入口。
- 删除数据源要求先解除全部分配（`docs/design/datasource-management.md`），这是有意不同之处；没有任务引用检查，因为还没有数据研发任务。
- 各操作的授权要求（`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java`）：

  | 操作 | 平台权限 | 项目侧 |
  | --- | --- | --- |
  | 列表、详情 | list、query | 列表输出里的项目列表逐个过项目权限 |
  | 新增 | add；启用时另需 test | 所选的每个项目要有项目级 query 与 assign，并且是项目管理员 |
  | 修改 | edit；启用时另需 test | 已有与新选项目的并集，规则同上；未分配的数据源仅创建者或超级管理员可改 |
  | 删除 | remove | 先解除全部分配；未分配的数据源仅创建者或超级管理员可删 |
  | 测试连接 | test；带编号时另需 edit，不带编号时另需 add | 已分配的项目与表单所选的项目逐个过项目级 query、assign 与项目管理员 |
  | 发现 Schema、表、字段 | query | 项目成员、项目级 query、有效关联，连接后复核一次 |

- 项目级授权的判定（`services/wdata-server/src/main/java/tech/wdata/project/ProjectAccess.java`）：平台权限、项目存在、有效成员、项目授权集含同一权限码；系统项目管理员角色是 `gly`，建项目时生成并由负责人自动获得。
- 真实后端的浏览器测试基础设施：握手与断线恢复的套件已经对隔离 Admin 跑通（`apps/web/playwright.websocket.config.ts`、`apps/web/e2e/websocket-reconnect.spec.ts`）；默认真实后端套件（`apps/web/playwright.config.ts`）只做过用例清单核对，没有执行；工作台开发服务器经 `VITE_API_BASE_URL` 与 `VITE_WDATA_API_BASE_URL` 分别指向 Admin 与业务服务（`apps/web/vite.config.ts`）；登录流程与选择器在 `apps/web/e2e/helpers.ts` 与 `apps/web/e2e/selectors.ts`。
- 准备普通成员账号的途径：Admin 的用户、角色、角色菜单授权接口（`/system/user`、`/system/role`，含给角色授菜单与给用户派角色）；覆盖层没有普通平台的角色菜单授权种子，角色要显式授权数据源与项目的菜单。业务侧有项目成员与项目角色接口（`/wdata/projects/{id}/members`、`/wdata/projects/{id}/roles`、给成员派角色）。
- 文档写明的未验证边界（`docs/design/datasource-management.md`、`docs/testing/2026/12-07.md`、`docs/context/project-context.md`）：普通成员真实浏览器全流程；工作台开发服务器对真实后端的启动；默认真实后端套件的执行。经真实登录会话验证过的只有超级管理员一个账号经接口的项目关联九个检查。

## 需要所有者裁定的事项

### 一、数据源导入导出

- **方案甲，不迁移，按有意不同结案。** 理由：这项能力在基线里从界面上走不通；后端即便可用，导出会把含密码密文的整列配置原样写出，导入不做任何校验，与需求文档“密钥改为受限保存、不复制明文凭据”“迁移需验证历史密文能否解密”的要求相悖；w-data 没有导入导出的需求来源。落实：台账里指向 WI19 的 12 行（菜单 4 行、接口 2 行、页面行为 6 行）改为有意不同，设计文档写明。后果：将来如果需要批量配置或备份，按 w-data 的规则另立需求，不复刻 qData 的实现。
- **方案乙，按 w-data 的规则新设计并实现。** 是一项新功能而不是对基线行为的迁移：要定文件格式与表格库、导出是否包含密文（主密钥加密后的密文离开系统就无法恢复）、导入的全量校验与项目关联、前端入口与权限码、测试。涉及凭据与删除之外的多个受保护面，前后端与测试的工作量都大。
- **方案丙，保留为未实现，另立工作项。** 台账行保持未实现并指向新的工作项，等有明确需求时再按方案乙的做法设计。

推荐方案甲。若所有者确有批量配置或备份的需要，选丙，并把需求来源写进新工作项。

### 二、任务引用检查

- **方案甲，挪到数据研发任务的工作项。** w-data 现在没有任务，检查没有对象；等任务功能落地（M5 起）时，由任务所在的工作项在删除数据源的路径上实现引用检查或等价的保护，并把台账里指向它的两行重新指向该工作项。这需要改路线图：WI21 的描述加上这一项，或新立一个工作项。后果：在此之前删除数据源只有“先解除全部分配”一道保护。
- **方案乙，现在先留扩展点。** 在数据源域留一个删除前的检查扩展点，默认恒为通过，任务功能落地时接上。好处是任务工作项不必改数据源域；坏处是现在没有可验证的行为，扩展点归属哪个包要先定——这与 WI35 的契约包设计相关，那个设计还在等所有者批准。

推荐方案甲。它不为一个现在不存在的对象写代码，也不抢在 WI35 之前定包的归属。

### 三、普通成员真实浏览器全流程

这一项不需要裁定范围，可以直接立项：在隔离环境里启动 Admin、业务服务与工作台开发服务器，准备一个普通账号（平台角色授予数据源与项目的菜单，再经项目角色取得项目级授权），用浏览器走完登录、可见范围、新增与分配、越权被拒、撤销授权后立即失效、元数据发现仅限已授权项目；顺带把验证基线里“工作台开发服务器对真实后端的启动”验证掉。真实连接目标用隔离的 PostgreSQL 容器本身。

### 对路线图的影响

WI19 现在的描述包含三部分。按“一个工作项不跨多份计划”的规则，导入导出与任务引用检查若另作处理，WI19 需要相应改写或拆分；改写路线图由所有者确认。

## 未确定的事项

- 运行态：qData 的导入导出是否还有别的入口（隐藏路由、其他页面）只能靠参考环境确认；静态检索没有发现。
- 导出的表格里“项目集合”这种列表类型的列实际渲染成什么，没有逐行追查。
- 导入时表格里缺列或多列的行为，没有逐行追查。
- Admin 一侧接口的行号取自本机的 w-continew 检出，不是固定提交；接口路径与参数以覆盖层和固定提交为准，立项时再核对。
- 节点参数里的 `datasourceId` 是否总是写成数字，没有追查任务保存链路；类型 4 对应的任务类型语义没有查字典。

## 相关文件

- `docs/roadmaps/qdata-migration-roadmap.md`（M4-WI19、M5-WI21）
- `docs/references/qdata-1.6.9/ledgers/datasource/README.md`（指向 WI19 的行）
- `docs/design/datasource-management.md`、`docs/design/roles-and-permissions.md`、`docs/design/project-management.md`
- `docs/requirements/qdata-capability-preservation.md`（§5.1 的数据源行与 §5.2 第 6 条对密钥与凭据的要求）
- `docs/analysis/2026-12-07-0440-datasource-entry-project-semantics.md`（删除规则与两个入口的前一项裁定）
