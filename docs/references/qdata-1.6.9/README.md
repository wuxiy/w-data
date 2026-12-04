# qData 1.6.9 源码对照清单

来源：[qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)。这些清单供实施和验收时建立逐项映射，不代表对应能力已迁移或运行验证通过。

| 清单 | 内容和边界 |
| --- | --- |
| [菜单种子](qdata-1.6.9-menu-seed.csv) | 初始化 SQL `system_menu` 中的 439 条记录：20 个目录、77 个菜单、342 个按钮权限；`ancestry` 标记缺失的父节点。种子不等于某个账号实际可见菜单。SQL `null` 在 CSV 中以文本 `null` 表示。 |
| [菜单与页面源码匹配](qdata-1.6.9-menu-view-match.csv) | 77 条 `C` 菜单的 `component` 按源码的精确匹配方式对照 `src/views/*.vue`：71 条命中，6 条未命中。这里只做静态路径比对，不判断运行期菜单是否可用。 |
| [建表清单](qdata-1.6.9-schema-tables.csv) | 初始化 SQL 首段 `CREATE TABLE` 的 185 张表，含框架、调度、报表和示例表；主键信息仅来自该建表语句。 |
| [字段清单](qdata-1.6.9-schema-fields.csv) | 上述建表语句的 3,031 个字段及 MySQL 原始列声明；这是源端基线，不是 PostgreSQL DDL 或已完成迁移的字段。 |
| [前端源码文件清单](qdata-1.6.9-ui-source-files.csv) | `qdata-ui/src` 下的 730 个 Vue / JS / TS / TSX 文件，包括页面、共享组件、路由、接口、字典和语言资源；文件数不等于菜单数或页面数，未列 CSS、图像和其他静态资源。 |

数据库清单取自 [MySQL 初始化 SQL](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/sql/mysql/initialization/latest%E5%88%9D%E5%A7%8B%E5%8C%96.sql) 首个种子数据前的建表段；菜单条目取自同一文件的 `system_menu` 种子。后续 SQL、Java 实体和服务逻辑、运行期动态表及外部数据源尚须补充核对。菜单文件只保留功能和权限相关字段，不复制种子中的创建者等人员信息。

页面源码匹配依据 qData 的 [动态路由加载代码](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/store/system/permission.js#L192)：将菜单 `component` 与 `src/views` 下相对 Vue 文件路径精确比较。运行环境可能另有菜单配置、静态路由或其他分支，不能以未匹配直接断定页面故障或删除该功能。

qData 源码标注 Apache License 2.0 及项目附加条件；保留来源、版权、许可和所要求的标识，具体以该固定快照的 [LICENSE](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/LICENSE) 和实际使用方式为准。

## 按业务域的源码对照起点

| 模块 | qData 对照起点 | w-data 移植重点 |
| --- | --- | --- |
| 基础管理 | `att_project`、`att_project_user_rel`；类目、来源系统、规则和标签相关页面 | 保留项目上下文、类目树与规则语义；独立维护业务权限。 |
| 数据源和资产基础 | `da_datasource`、`da_datasource_project_rel`，数据源表单与连接测试 | 类型条件字段、项目关联、密钥引用、授权和元数据发现；逐个验证驱动和连接器。 |
| 研发和集成 | `dpp_*`、集成任务配置、任务目录和画布 | 定义与运行分离；旧 DataX/Spark/Quartz 配置保留可读快照，只有验证等价的字段才转换。 |
| 模型与标准 | `dm_*`、`dp_*`、分层、数据元、逻辑模型与字段 | 保留编码/名称区别、字段精度、关联、状态和物化记录；Doris 物化单独确认结果。 |
| 治理、质量、元数据和资产 | `dg_*`、`mc_*`、`da_*`、质量相关表和向导 | 保留目录、规则、对象关系、问题明细和处理流程；按真实使用决定 PG 明细与图关系实现。 |
| 数据服务 | `ds_*`、服务接口、授权与调用日志 | 保留发布、申请、授权和调用语义，不只提供列表。 |
| 智能问数 | `ai_chat_conversation`、`ai_chat_message`、`ai_model` | 保留模型选择、会话、上下文和结果；AgentScope 调用必须受平台授权约束。 |
| 系统及其他可达功能 | `system_*`、`onl_*`、`gen_*`、`jimu_*`、报表、工具等 | 逐项映射至 ContiNew、业务实现或明确待定；不能因前缀不在本表而直接舍弃。 |

前缀仅用于定位，不表示所有业务关系已完整识别。每次进入阶段前，必须结合完整 SQL、实体、Mapper、服务、字典与实际权限进一步确定范围。

每个待迁页面记录：原菜单 ID、角色、路径及按钮权限 → 新菜单和路由 → 表单字段、必填/默认/校验/联动 → API、状态和数据表 → 差异与验收证据。隐藏详情、画布、向导和子组件也纳入。数据表字段另记源类型、目标类型、默认值、时区、精度、索引、转换与核对方法；源表无显式外键不代表不存在业务关系。

保留业务语义并允许 PostgreSQL 物理类型适配；旧身份、历史任务及运行记录通过映射或原始快照追溯，不能把旧运行伪装成新执行。若需要迁入实际历史数据，先确定来源、范围与切换窗口，演练备份、转换、数量/关系/关键字段对账和回滚；目前没有实施实际数据迁移。
