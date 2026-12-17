# 数据建模管理

## 范围

数据建模域提供数仓规划与数据标准能力：数仓分层（含每层默认的分层规范）、主题规划、数据分域、业务分类及其与数据分域的关联、类目管理、标准数据元与标准代码表（一套通用页面）、数据元的规则关联与资产关联、标准登记（国家、行业、地方、团体四类标准并成一个页面），以及逻辑模型与模型字段。发布模型后可把模型字段生成的建表 DDL 执行到已登记的 Doris 数据源（只建表，不含数据写入；数据同步归数据研发域），物化状态与目标结果可核对。

对照固定 qData 基线 `389fd38ba9356273d38a95f09754611a4df77419` 的数据建模与标准域：表沿用 qData 的 `dm_*` 与 `dp_*` 表名并按 w-data 业务表惯例补租户与审计列；权限串沿用 qData 种子原文（`dm:*`、`dp:*`）。已裁定的边界：qData 三个隐藏菜单（2376、2383、2390）不建入口与独立页面，其名下的代码字典、代码映射、规则关联能力只在数据元详情中触达，权限并入数据元；标准代码表不建独立页面（并入数据元页面）；标准登记的五个菜单并成一个页面；qData 指向不存在端点的接口函数、公共状态类对模型接口的引入、以及 1.6.11 里没有前端调用方的导入导出端点不迁移；由物化表反向生成模型与「从已有表选字段」延后到优化阶段；标准登记的附件上传待文件存储接入后实现；物化只支持 Doris，不支持 PostgreSQL。

业务记录按租户管理，不带项目列；对建模记录的访问由平台权限决定。凡用到数据源的能力（资产关联选表选字段、物化），请求都携带当前项目并经数据源域的公开服务面判定，与数据源页面的元数据发现同一套规则（平台权限、项目角色、有效的项目关联），建模域不直接读写数据源域的表。

## 数仓分层

数仓分层（表 `dm_data_layer`）按贴源、公共、应用三类（`'1'`/`'2'`/`'3'`）管理，每层带名称、英文缩写、负责人、描述与启停状态。列表 `GET /wdata/modeling/data-layers` 为服务端分页（`page`、`size`、`name` 模糊筛选、`category` 筛选、单列排序 `sort`，默认 `createTime,desc`），要求 `dm:dataLayer:list`，只返回本租户未删除记录并内联该层当前有效的规范；分页边界为 `1 <= size <= 100`、`page * size <= 1000000`，越界或非法筛选返回 400「分页或筛选条件无效」。

新增 `POST /wdata/modeling/data-layers` 要求 `dm:dataLayer:add`：名称与英文缩写按写入时 trim 结果落库且分别不超过 64 与 32，分类取三类之一，负责人必填且必须是身份服务中存在的用户（经 `IdentityClient` 核验，不存在返回 400「用户不存在或已停用」），描述与备注可空且各不超过 1024；新增一律落为启用（`valid_flag='1'`）。新增在同一事务内带出该层的默认规范（负责人沿用分层负责人、启停取开启、表前缀与业务大类英文缩写留空待填），这是对 qData「规范表单按层维护」规则的落地：qData 1.6.11 的分层页面没有分层新增入口（树来自字典与既有行），w-data 的分层新增是本域补齐的能力。名称在本租户未删除记录内唯一（部分唯一索引 `dm_data_layer_active_name_uq`），新增或修改命中唯一索引返回 409「已存在同名数仓分层，请修改名称」，跨租户同名允许。

修改 `PUT /wdata/modeling/data-layers/{id}` 要求 `dm:dataLayer:edit`，全部字段可改（含分类）；不存在或跨租户返回 404「数仓分层不存在或无权访问」。启停走 `PATCH /wdata/modeling/data-layers/{id}/status`（请求体 `{"validFlag":"0"|"1"}`，不合法值返回 400「表单字段无效，请检查后重试」），目标状态与当前相同时不写入、不更新审计时间并直接返回成功。分层规范按每层一条管理（部分唯一索引 `dm_data_layer_specification_active_layer_uq`）：查询 `GET /wdata/modeling/data-layers/{id}/specification` 要 `dm:dataLayer:query`，保存 `PUT` 要 `dm:dataLayer:edit`；表前缀与业务大类英文缩写 1..32（trim 后非空）、负责人核验同上、启停取 0 关闭 / 1 开启。qData 的规范是每层多条的列表管理（含独立的规范新增与删除端点），w-data 有意收敛为每层一条并随新增分层带出，差异已记入能力清单。删除端点与删除按钮随本批「删除与引用保护」切片实现，在此之前不提供删除入口。

## 主题规划

主题规划（表 `dm_theme_domain`）是一棵按租户管理的层级树，每个主题域带层级编码、名称、英文缩写、上级、所属数仓分层、负责人、描述与启停状态。树 `GET /wdata/modeling/theme-domains` 要求 `dm:themeDomain:list`，只返回本租户未删除的记录，按层级编码排序、子级挂在 `children` 里，并带所属分层的名称（分层已删除时为空）。

层级编码沿用 qData 的规则：一级为 `A01`、`A02`…，下级在上级编码后追加 `A01`、`A02`…，末两位到 99 时字母顺延；编码由服务端派生，不接受表单输入。并发新增同一上级下的两个主题域可能派生出同一编码，由本租户有效记录上的唯一索引 `dm_theme_domain_active_code_uq` 拦下并返回 409「主题域编码生成冲突，请重试」。

新增 `POST /wdata/modeling/theme-domains` 要求 `dm:themeDomain:add`：上级填 `0` 表示一级；上级与所属分层必须是本租户未删除的记录（分别返回 404「主题域不存在或无权访问」与 400「所属数仓分层无效」），负责人经身份服务核验，新增落为启用。修改 `PUT /wdata/modeling/theme-domains/{id}` 要求 `dm:themeDomain:edit`；上级可以改，但不能选自身或自己的后代（409「上级主题域不能选择自身或其后代」），换上级后该节点及其整个子树的层级编码按新上级重新派生，子级按创建先后顺序编号。启停走 `PATCH /wdata/modeling/theme-domains/{id}/status`：停用会同时停用全部下级；启用时上级必须已启用（否则 409「上级主题域未启用，请先启用上级」）；重新启用上级不会自动启用被级联停用的下级；目标状态与当前相同时不写入。表单上的「所属数仓分层」下拉来自 `GET /wdata/modeling/data-layers/tree`（要 `dm:dataLayer:list`，按贴源、公共、应用三类分组返回全部分层，供建模表单复用，已停用的分层在下拉里标出且不可选）。qData 1.6.11 的主题规划页面带导入、导出按钮，w-data 不迁移（见「范围」）；删除入口随本批「删除与引用保护」切片实现。

## 数据分域

数据分域（表 `dm_data_domain`）是按租户管理的平面列表，每条带名称、英文缩写、负责人、描述、备注与启停状态，没有层级。列表 `GET /wdata/modeling/data-domains` 为服务端分页（`page`、`size`、`name` 模糊筛选、`engName` 精确筛选、单列排序 `sort`，默认 `createTime,desc`），要求 `dm:dataDomain:list`，只返回本租户未删除的记录；分页与筛选的边界和错误信息同数仓分层。

新增 `POST /wdata/modeling/data-domains` 要求 `dm:dataDomain:add`：名称不超过 64、英文缩写不超过 32（trim 后非空），负责人必填且经身份服务核验，描述与备注可空且各不超过 1024，新增一律落为启用。名称在本租户未删除记录内唯一（部分唯一索引 `dm_data_domain_active_name_uq`），命中时新增或修改返回 409「已存在同名数据分域，请修改名称」。修改 `PUT /wdata/modeling/data-domains/{id}` 要求 `dm:dataDomain:edit`，不存在或跨租户返回 404「数据分域不存在或无权访问」。启停走 `PATCH /wdata/modeling/data-domains/{id}/status`，目标状态与当前相同时不写入。qData 1.6.11 的数据分域页面另有独立的详情弹窗与导入、导出按钮：详情的全部字段已由编辑抽屉展示，导入、导出不迁移（见「范围」）；删除入口随本批「删除与引用保护」切片实现。

## 类目管理

类目（表 `dm_category`）是建模域自己维护的一棵简单类目树，数据元、标准与逻辑模型通过类目编码（`cat_code`）引用它；它不与基础管理域的类目合并。每条带类目编码、名称、上级、排序、描述、备注与启停状态，没有负责人。树 `GET /wdata/modeling/categories` 要求 `dm:category:list`，只返回本租户未删除的记录，同级按排序值升序、再按编码升序排列，子级挂在 `children` 里。

新增 `POST /wdata/modeling/categories` 要求 `dm:category:add`：类目编码由用户填写，1 至 64 个字母、数字、下划线或短横线，在本租户未删除记录内唯一（部分唯一索引 `dm_category_active_code_uq`，命中时新增返回 409「已存在相同编码的类目，请修改编码」）；上级填 `0` 表示一级，填其他值时必须是本租户未删除的类目（404「类目不存在或无权访问」）；排序取 0 至 9999 的整数，缺省为 0；名称不超过 64，描述与备注可空且各不超过 1024；新增一律落为启用。修改 `PUT /wdata/modeling/categories/{id}` 要求 `dm:category:edit`：名称、上级、排序、描述与备注可改，上级不能选自身或自己的后代（409「上级类目不能选择自身或其后代」）；类目编码创建后不可修改，带上不同编码的修改请求返回 409「类目编码创建后不可修改」，因为引用方保存的是编码，改编码会让引用悬空。启停走 `PATCH /wdata/modeling/categories/{id}/status`，目标状态与当前相同时不写入。启停不级联，停用的类目只是不再出现在各表单的类目选择里。这个入口是 w-data 新增的，不在 qData 1.6.11 的种子里；删除入口随本批「删除与引用保护」切片实现。

## 业务分类

业务分类（表 `dm_business_category`）是一棵按租户管理的层级树，每个分类带层级编码、名称、英文缩写、上级、排序、负责人、描述、备注与启停状态，并关联一组数据分域（表 `dm_business_domain_rel`）。树 `GET /wdata/modeling/business-categories` 要求 `dm:businesscategory:list`，只返回本租户未删除的记录，同级按排序值再按层级编码排列，子级挂在 `children` 里，每个节点带 `dataDomains`（编号、名称、英文缩写）。详情 `GET /wdata/modeling/business-categories/{id}` 要求 `dm:businesscategory:query`，不存在或跨租户返回 404「业务分类不存在或无权访问」。

层级编码与主题规划是同一套规则（见「主题规划」），由服务端派生、不接受表单输入，在租户未删除记录内唯一（部分唯一索引 `dm_business_category_active_code_uq`），并发冲突返回 409「业务分类编码生成冲突，请重试」。

新增 `POST /wdata/modeling/business-categories` 要求 `dm:businesscategory:add`：上级填 `0` 表示一级，填其他值时必须是本租户未删除的业务分类（404）；名称与英文缩写 trim 后非空且各不超过 128；负责人必填且经身份服务核验；关联的数据分域 `dataDomainIds` 至多 100 个编号，重复的合并，每个都必须是本租户未删除的数据分域，否则整份请求返回 400「关联的数据分域无效」；排序取 0 至 9999 的整数，缺省为 0；描述与备注可空且各不超过 512；新增落为启用。表单上的「关联的数据分域」多选用数据分域的列表接口取选项，所以要另外持有 `dm:dataDomain:list`；没有这个权限的用户只能移除记录上已有的关联，不能新增。

修改 `PUT /wdata/modeling/business-categories/{id}` 要求 `dm:businesscategory:edit`。启用中的业务分类不可修改，返回 409「请先停用业务分类再修改」——这是 qData 页面上的规则（启用行的修改与删除按钮被禁用），qData 只在页面上禁用按钮，w-data 在服务端同样拦下。停用后名称、英文缩写、上级、排序、负责人、关联的数据分域、描述与备注都可改；上级不能选自身或自己的后代（409「上级业务分类不能选择自身或其后代」），换上级后该节点及其整个子树的层级编码按新上级重新派生；关联的数据分域是表单上的一组，保存时整体替换。

启停走 `PATCH /wdata/modeling/business-categories/{id}/status`：停用会同时停用全部下级；启用时上级必须已启用（否则 409「上级业务分类未启用，请先启用上级」）；重新启用上级不会自动启用被级联停用的下级；目标状态与当前相同时不写入。

qData 1.6.11 的业务分类详情页另有「资产」页签（该分类名下的资产表）：资产目录属于数据治理域，不在本批范围，随后续批次补；「名下模型」随后在逻辑模型可用后补进详情。导入、导出按钮不迁移（见「范围」）；删除入口随本批「删除与引用保护」切片实现。

## 标准数据元与代码表

数据元与代码表是同一张表 `dp_data_elem` 的两类记录（`type` 为 `'1'` 数据元、`'2'` 代码表），共用一套页面。每条带名称、英文名称、类目（按建模域的类目编码引用）、字段类型、状态（启用 / 停用）、责任人（可空）、描述与备注。qData 的「标准数据元」与「标准代码表」是两个菜单、同一套权限串、近乎相同的两份页面，w-data 只建「标准数据元」一个菜单，用类型筛选区分。

列表 `GET /wdata/modeling/data-elements` 要求 `dp:dataElem:list`，服务端分页（`page`、`size`、`name` 模糊筛选、`engName` 模糊筛选、`type`、`catCode` 精确匹配、`status`、单列排序 `sort`，默认 `createTime,desc`），只返回本租户未删除的记录，并带类目名称；分页与筛选的边界和错误信息同数仓分层。页面左侧是类目树，选中一个类目按类目编码精确过滤，不含下级类目（与 qData 一致）。详情 `GET /wdata/modeling/data-elements/{id}` 要求 `dp:dataElem:query`，不存在或跨租户返回 404「数据元不存在或无权访问」。

新增 `POST /wdata/modeling/data-elements` 要求 `dp:dataElem:add`：名称与英文名称 trim 后非空且各不超过 128；类目必须是本租户未删除且启用的类目的编码，否则返回 400「所选类目不存在或已停用」；类型取数据元或代码表，创建后不可修改（修改时带上不同的类型返回 409「数据元类型创建后不可修改」，与 qData 编辑时锁定类型一致）；字段类型取 qData 字典 `column_type` 的 15 个值之一（TINYINT、INTEGER、BIGINT、DECIMAL、NUMERIC、FLOAT、DOUBLE、NUMBER、CHAR、VARCHAR、VARCHAR2、TEXT、DATE、TIMESTAMP、DATETIME），大小写不敏感、落库为大写，其他值返回 400「字段类型无效」；状态缺省为启用；责任人可空，填写时必须是身份服务中存在的用户；描述与备注可空且各不超过 512。

修改 `PUT /wdata/modeling/data-elements/{id}` 要求 `dp:dataElem:edit`，除类型外的字段都可改；类目不变时不重新校验类目，所以类目事后被停用不影响数据元改其他字段。启停走 `PATCH /wdata/modeling/data-elements/{id}/status`，目标状态与当前相同时不写入。

代码字典（表 `dp_data_elem_code`）与代码映射（表 `dp_code_map`）只属于代码表，对数据元类型的记录读写都返回 400「只有代码表类型的数据元可以维护代码字典与代码映射」：

- 代码字典 `GET`、`POST /wdata/modeling/data-elements/{id}/codes` 与 `PUT`、`DELETE /wdata/modeling/data-elements/{id}/codes/{codeId}`：读取要 `dp:dataElem:query`，写入要 `dp:dataElem:edit`。每条带代码值（不超过 32）、代码名称（不超过 128）与备注；代码值在一张代码表内唯一（部分唯一索引 `dp_data_elem_code_active_value_uq`，重复返回 409「代码值已存在」）。
- 代码映射 `GET`、`POST /wdata/modeling/data-elements/{id}/code-maps` 与 `PUT`、`DELETE /wdata/modeling/data-elements/{id}/code-maps/{mapId}`，权限同上。每条把一个原始值（不超过 32）对应到字典里的一个代码值，代码值必须在该代码表的字典里（否则 400「代码字典里没有这个代码值」）；代码名称不落库，读取时从字典行取，所以改代码名称后映射跟着变；原始值在一张代码表内唯一（409「原始值已存在」）。
- 引用保护：被映射引用的代码值不能改值也不能删除（409「该代码值已被代码映射引用，请先删除对应的映射或只修改代码名称」），可以改代码名称与备注。删除代码或映射是逻辑删除（`del_flag`），删掉的代码值可以重新添加。

数据元的「规则关联」（表 `dp_data_elem_rule_rel`）与「资产关联」（表 `dp_data_elem_asset_rel`）是详情抽屉里的两个页签，数据元与代码表都有，读写权限同代码字典（读 `dp:dataElem:query`，写 `dp:dataElem:edit`）：

- 规则关联按规则编码登记，并保存登记时的快照：规则类型（`'1'` 稽核规则、`'2'` 清洗规则）、规则编码（不超过 32）、规则名称（不超过 128）、状态（`'1'` 上线、`'0'` 下线）必填；规则维度、规则描述、错误描述、修复建议、where 条件、规则分类与备注可空且各不超过 512（维度与分类不超过 32）。同一数据元下同一种类型的一个规则编码只关联一次（部分唯一索引 `dp_data_elem_rule_rel_active_uq`，重复返回 409「该规则已关联到这个数据元」）。规则本体属于规则域，关联行不建到规则表的外键（所有者 2026-12-17 的临时裁定，翻转成本是一次数据迁移加页面改动）。端点：`GET`、`POST /wdata/modeling/data-elements/{id}/rules` 与 `PUT`、`DELETE /wdata/modeling/data-elements/{id}/rules/{relId}`；删除是逻辑删除。
- 资产关联记录一个字段：`POST /wdata/modeling/data-elements/{id}/assets` 的请求带当前项目 `projectId`、数据源 `datasourceId`、表名与字段名（各不超过 63）和备注。服务端先请数据源域按与数据连接页面元数据发现相同的规则判定（平台的数据源查询权限、项目成员身份与项目角色、项目有效、数据源启用且已分配给该项目），被拒绝时原样返回数据源域的 403 或 404，字段不存在也是 404，不写入任何行；判定通过后保存关联行，并保存数据源名称、类型与字段类型的快照。候选数据源来自 `GET /wdata/modeling/data-elements/{id}/assets/discoverable?projectId=`（要 `dp:dataElem:edit`），只列出当前项目内可发现的数据源；表与字段沿用数据连接页面的发现接口。同一数据元下同一个字段只关联一次（409「该字段已关联到这个数据元」）。`GET /wdata/modeling/data-elements/{id}/assets` 列出关联，`DELETE /wdata/modeling/data-elements/{id}/assets/{relId}` 逻辑删除。关联行随数据元的权限可见（有意并入），所以保存的是快照：数据源之后改名、停用或解除分配，已保存的关联行不变。发现要访问目标数据库，放在写入事务之外。

与 qData 的差异：qData 把代码字典与代码映射做成两个隐藏菜单下的独立页面，后端端点没有生效的权限注解；w-data 把它们并入数据元详情的页签，权限并入数据元。qData 的映射保存代码名称文本，w-data 只存代码值。qData 表里页面不写的列不迁：数据元的 `code`（页面没有编码字段、服务不生成）、`valid_flag`（页面用的是 `status`）、`person_charge` 与 `contact_number`（责任人存用户编号，电话由人员目录取得）。「引用标准」（`document_id`）随标准登记可用后接上；导入、导出不迁移（见「范围」）；删除入口随本批「删除与引用保护」切片实现。

## 配置与权限

- 一级菜单「数据建模」（路径 `/modeling`）与其名下页面、按钮权限登记在 Admin 覆盖层 `db/changelog/wdata/modeling-menu.sql`，菜单 id 从 `900000000000000030` 起；需在 Admin 的角色菜单管理中显式授予平台角色，新增权限不会自动授予普通角色。
- 权限串沿用 qData 种子原文（`dm:*`、`dp:*`），三处例外：标准登记页面取 `dp:document:list`、`query`、`add`、`edit`、`remove`；原隐藏菜单名下的代码字典、代码映射、规则关联、资产关联端点不设自己的权限串，查询要 `dp:dataElem:query`，写入要 `dp:dataElem:edit`；类目是 w-data 新增入口，权限取 `dm:category:*`。
- 服务端在每个建模端点上校验对应平台权限；前端按权限码控制操作入口显隐，只负责体验。
- 物化使用的目标库是数据源登记时配置的那个库；同一租户内一个（数据源，表名）只允许一条有效的物化记录。两个租户登记同一个物理库时同名表仍会相撞，不建议跨租户共享物理库。

## 限制与未验证边界

（随切片补齐）
