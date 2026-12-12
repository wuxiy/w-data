# qData 1.6.9 源码对照清单

来源：[qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)。这些清单供实施和验收时建立逐项映射，不代表对应能力已迁移或运行验证通过。

本目录保留 1.6.9 历史证据，不作为 1.6.11 运行结果。默认脚本面向 [1.6.11](../qdata-1.6.11/README.md)，不再直接校验本目录。要复现历史校验，先将 `QDATA_OLD_SNAPSHOT_DIR` 指向该干净固定提交，再在仓库根目录执行：

```sh
QDATA_HISTORICAL_CHECK_DIR="$(mktemp -d)" && git archive 4c78010d086e65c007c132d3f5b7475959bfc5a0 | tar -x -C "$QDATA_HISTORICAL_CHECK_DIR" && (cd "$QDATA_HISTORICAL_CHECK_DIR" && QDATA_SNAPSHOT_DIR="$QDATA_OLD_SNAPSHOT_DIR" node scripts/qdata-reference/build.mjs --check && QDATA_SNAPSHOT_DIR="$QDATA_OLD_SNAPSHOT_DIR" node scripts/qdata-reference/ledger.mjs --check --domain datasource) && rm -rf "$QDATA_HISTORICAL_CHECK_DIR"
```

## 清单一览

| 清单 | 内容和边界 |
| --- | --- |
| [菜单种子](qdata-1.6.9-menu-seed.csv) | 初始化 SQL `system_menu` 中的 439 条记录：20 个目录、77 个菜单、342 个按钮权限；`ancestry` 标记缺失的父节点。种子不等于某个账号实际可见菜单。SQL `null` 在 CSV 中以文本 `null` 表示。 |
| [菜单与页面源码匹配](qdata-1.6.9-menu-view-match.csv) | 77 条 `C` 菜单的 `component` 按源码的精确匹配方式对照 `src/views/*.vue`：71 条命中，6 条未命中。这里只做静态路径比对，不判断运行期菜单是否可用。 |
| [建表清单](qdata-1.6.9-schema-tables.csv) | 初始化 SQL 首段 `CREATE TABLE` 的 185 张表，含框架、调度、报表和示例表；主键信息仅来自该建表语句。 |
| [字段清单](qdata-1.6.9-schema-fields.csv) | 上述建表语句的 3,031 个字段及 MySQL 原始列声明；这是源端基线，不是 PostgreSQL DDL 或已完成迁移的字段。 |
| [前端源码文件清单](qdata-1.6.9-ui-source-files.csv) | `qdata-ui/src` 下的 730 个 Vue / JS / TS / TSX 文件，包括页面、共享组件、路由、接口、字典和语言资源；文件数不等于菜单数或页面数，未列 CSS、图像和其他静态资源。 |
| [快照清单](qdata-1.6.9-snapshot-inventory.csv) | 快照里 129 个 SQL 脚本（角色、字节数、sha256）、53 个 POM（反应堆角色、模块内 Java 主代码 / 测试 / Mapper XML 计数）与 `qdata-ui/src` 的一级目录（源码文件计数）。脚本的版本与工作区核对也由生成脚本执行。 |
| [表分类规则](qdata-1.6.9-table-rules.csv) | 185 张表逐表的业务域、类别、处置方式与判定依据（手工维护，是分类基线的输入）。 |
| [表分类基线](qdata-1.6.9-table-classification.csv) | 脚本生成的 185 张表全量分类：前五列来自建表清单，`backend_reference_count` 按大小写敏感口径统计 src/main 中以小写完整标识符引用该表的文件数。 |
| [前端分类规则](qdata-1.6.9-ui-source-rules.csv) | 730 个源码文件逐文件的业务域、处置方式与判定依据（手工维护）。 |
| [前端分类基线](qdata-1.6.9-ui-source-classification.csv) | 脚本生成的 730 个文件全量分类：`file_role` 由脚本按判定顺序得出，`linked_menu_ids` 取自菜单与源码匹配清单。 |
| [依赖声明](qdata-1.6.9-dependencies.csv) | 53 个 POM 中注释之外的 351 条 `<dependency>`（含 dependencyManagement 条目）与 qdata-ui 目录 package.json 的 78 条依赖；版本来源分字面量、属性解析、managed、unresolved 四类并记入 note。 |
| [许可证来源](qdata-1.6.9-license-sources.md) | 许可证文本写明的义务转述、仓库副本与快照的一致性结论，以及脚本生成的头注覆盖率统计。 |
| [数据源域对照台账](ledgers/datasource/README.md) | WI39 交付的数据源与资产基础域逐项台账：菜单与权限（14 行）、接口与数据表（29 行）、字段与模型（33 行）、页面与行为（119 行）与类型对照（23 行），锚点与证据由台账校验脚本现算。其余业务域的台账由 WI38、WI40 至 WI45 承接。 |

## 分类基线的取值与判定

这些取值是 WI38 至 WI45 各业务域台账共用的口径。

- `domain` 的八个业务域：基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力。表的 `domain` 只用这八个值；前端文件另加「公共」，用于路由、状态、国际化、布局、插件、工具函数、跨域共享组件与根级文件。
- 表的前缀归属：`att_*` 归基础管理；`da_*` 中仅数据源及其项目关联表归数据源与资产基础，其余归数据治理质量与元数据；`dpp_*` 归数据研发与集成但 `dpp_quality_*` 归数据治理质量与元数据；`dp_*`、`dm_*` 归数据建模与标准；`dg_*`、`mc_*` 归数据治理质量与元数据；`ds_*` 归数据服务；`ai_*` 归智能问数；其余归系统与公共能力（`qrtz_*`、`quartz_*` 取「调度（Quartz）」，`jimu_*` 取「报表」，`rep_demo_*`、`huiyuan_*`、`gw_b_stinfo` 等取「示例」，`system_*`、`gen_*`、`onl_*`、`message`、`auth_client*` 等按表注释取「框架与系统」）。前缀只是线索，与规则不符的表以表注释和后端引用为准，并在 note 写明。
- 表的 `category`：业务模型、框架与系统、调度（Quartz）、报表、示例、其他。表的 `disposition`：保留为业务模型、映射到 ContiNew、历史只读、待定；分类基线不使用「不迁移」，是否收窄保留范围由各域台账经所有者确认后决定。
- 前端文件的 `disposition`：待迁移、映射到 ContiNew、不迁移、待定；「不迁移」只允许 `file_role` 为 other 且不承载功能的文件（当前仅 assets 下两个图标注册辅助脚本）。
- `file_role` 由脚本判定，共十三个值：page、view-component、shared-component、api、router、store、locale、util、layout、plugin、directive、composable、other。views 下的 Vue 文件被菜单命中或在 `src/router` 非注释代码中以字符串路径引用（按模块解析折算成文件）即为 page；路由引用解析不到文件的在脚本输出中报告（现为 1 处注释掉的引用）。
- `backend_reference_count` 区分大小写，而 Mapper XML 多以大写书写表名，因此多数业务表的小写计数为 0；这些表的 note 记录了大写形式的引用证据。`message` 这类通用名词会被无关代码抬高计数，note 已说明。

## 重新生成与校验

快照由协调者取到仓库之外的独立目录（只读参照）。重新获取的方法：在一个空目录里 `git init`、添加远程 `https://github.com/qiantongtech/qData.git`、`git fetch --depth 1 origin <固定提交>`、检出 `FETCH_HEAD`，并核对 `git rev-parse HEAD` 等于固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`。下列单项命令必须在开头完整命令所解出的历史仓库目录中运行，不可在当前仓库直接运行。

```bash
export QDATA_SNAPSHOT_DIR=<快照目录>
node scripts/qdata-reference/build.mjs --check
```

`--check` 把五份派生清单与仓库内容逐字节比较，并执行完整性断言（WI7 计数复核、建表段之外无顶层建表语句、page 集合等于菜单命中与路由引用的并集、依赖行数锚点、许可证覆盖率等）；快照缺失、提交不符或工作区不干净时 exit=2，清单不一致时 exit=1。生成脚本只把快照当数据读取，不执行其中的任何构建工具。派生清单由脚本产出，不手工编辑。

业务域逐项台账的锚点覆盖、状态取值与证据引用由同目录的台账校验脚本校验（快照位置同样经 `QDATA_SNAPSHOT_DIR` 注入）：

```bash
node scripts/qdata-reference/ledger.mjs --check --domain datasource
```

`--check` 对照 `ledgers/<域>/scope.json` 声明的锚点现算数量并校验台账行；`--print-anchors`、`--write` 与 `--summary` 分别打印锚点清单、生成总览统计块与打印状态分布。快照问题时 exit=2，台账不一致时 exit=1。用法与各域台账的形态见各台账目录的总览 README。

## 当前状态与剩余核对

- 数据库与前端源码的**分类**已完成：185 张表与 730 个源码文件都有业务域、类别 / 角色与处置方式，由脚本从快照重新生成并逐字节校验。
- 数据源与资产基础域的**逐项台账**已交付（[ledgers/datasource/](ledgers/datasource/README.md)，WI39），含四类台账与类型对照；其余业务域的逐项对照台账由各业务域工作项 WI38、WI40 至 WI45 承接；每个待迁页面的记录方法见上一节「按业务域的源码对照起点」之后的说明。
- 建表清单不含索引：基线脚本在建表段之后还有 30 条顶层 `CREATE INDEX`；索引与约束的对照由各域台账的字段与模型部分承接。
- 仍须补充核对的：运行期动态表与外部数据源模型、参考环境中的实际可达性（WI9、WI14）、升级脚本与达梦 / Docker 脚本相对基线的差异、未接入反应堆的 `qdata-service-ai` 是否属于交付范围。

菜单条目取自 [MySQL 初始化 SQL](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/sql/mysql/initialization/latest%E5%88%9D%E5%A7%8B%E5%8C%96.sql) 的 `system_menu` 种子。菜单文件只保留功能和权限相关字段，不复制种子中的创建者等人员信息。

页面源码匹配依据 qData 的 [动态路由加载代码](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/store/system/permission.js#L192)：将菜单 `component` 与 `src/views` 下相对 Vue 文件路径精确比较。运行环境可能另有菜单配置、静态路由或其他分支，不能以未匹配直接断定页面故障或删除该功能。

qData 源码标注 Apache License 2.0 及项目附加条件；保留来源、版权、许可和所要求的标识，具体以该固定快照的 [LICENSE](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/LICENSE) 和实际使用方式为准，义务转述见[许可证来源](qdata-1.6.9-license-sources.md)。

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
