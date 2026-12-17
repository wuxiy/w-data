# qData 能力保留需求

> 范围：以 qData 开源版固定快照（`1.6.11`，提交 `389fd38ba9356273d38a95f09754611a4df77419`）的业务模型、菜单、表单、字段和交互为功能基线；前端使用 w-continew 所跟踪的 ContiNew 风格和技术栈重写。底层维持已选的 PostgreSQL、DolphinScheduler、SeaTunnel Zeta、Doris、AgentScope，现阶段不新增消息队列。当前已交付范围见[底座说明](../design/continew-foundation.md)、[项目管理](../design/project-management.md)、[数据源管理](../design/datasource-management.md)与[迁移路线](../roadmaps/qdata-migration-roadmap.md)。

## 1. 决策与验收原则

**推荐：保留 qData 的业务语义和操作流程，使用 ContiNew React 界面体系逐域重写；按原业务模型建设 PostgreSQL 表，并为身份、调度和执行引擎建立明确映射。** 每个业务域从页面到真实 API、持久化和权限纵向交付；未迁移的能力标明状态，不能用静态演示数据冒充已完成。

用户要求保留的是成熟产品能力，不只是页面标题或视觉风格。以下均为对照基线：

1. **信息架构**：业务一级菜单、子菜单、层级、入口、项目切换、页面标签和上下文关联。系统身份与权限由 ContiNew 承担时，原功能必须有明确映射，不重复建立两套登录事实。
2. **页面与交互**：搜索筛选、树与列表/卡片、操作入口、详情、弹窗、抽屉、分步向导、画布、编辑器、批量操作、保存反馈、错误和空状态。保留 qData 的任务步骤与重要布局关系；颜色、字体、间距和控件样式采用 ContiNew 体系。不能把复杂流程强行压成通用 CRUD。
3. **字段与规则**：字段名称、含义、类型、精度、必填、默认值、校验、枚举、联动、可见性、排序、权限和保存行为逐项对照。字段来自关联表、计算结果或接口聚合时，不能因为主表没有同名列而删除。
4. **模型与状态**：保留业务对象、主子关系、版本、状态、删除标记、审计字段、字典和既有配置的业务含义。MySQL 到 PostgreSQL 的物理类型可调整，但不可静默改变字段语义、截断历史配置或丢弃关系。
5. **引擎变化有据可查**：用户已指定 DS / SeaTunnel / Doris；原 Quartz / DataX / Spark 的专有选项、旧作业配置和新引擎并非自动等价。逐项记录“保留、已验证映射、历史只读、尚不支持”的状态；未验证时不得声称原能力已替代。

目标是覆盖 qData 开源版对应能力；数据源类型按所有者范围裁定仅保留 PostgreSQL 和 Doris，其他数据源类型不迁移。尚未实现的入口和旧任务必须能清楚识别，旧参考环境具备条件时保留独立入口，不能假设它已部署或可用。除已裁定的数据源类型外，若最终方案会永久丢失原有业务字段、语义或可达能力，必须作为偏离用户保留要求的事项明确提出，不能仅记录差异后视为完成。

## 2. 已核对的基线

| 对象 | 本次发现 | 实施影响 |
| --- | --- | --- |
| qData | 固定提交 `389fd38ba9356273d38a95f09754611a4df77419`，开源版 `1.6.11`；Vue 3 / Element Plus 前端，仓库未发现前端锁文件。 | 以固定提交为对照；参考环境的实际依赖解析需另行记录，不能把源码版本范围当作已复现的运行版本。 |
| 菜单 | 初始化 SQL 的 `system_menu` 有 **439** 条种子：目录 `M` 20、菜单 `C` 77、按钮权限 `F` 342。菜单 `C` 中有 7 条标记隐藏、7 条标记停用；77 不是实际可见页面数。 | 必须合并种子、角色授权、动态路由和实际运行结果建立菜单台账；按钮权限不能按页面计数。 |
| 菜单异常 | 种子里 3 条菜单直接引用不存在于该种子集合的父 ID `2306`，连同后代共 21 条。 | 将其标记为“来源需核验”；可能还有其他脚本或运行期数据，不能据此断言产品运行异常，也不能静默丢弃。 |
| 菜单到源码 | 按 qData 动态加载器的精确路径规则，77 条 `C` 菜单中 71 条匹配快照的 Vue 文件，6 条未匹配；其中涉及隐藏或停用项。 | 与静态路由、实际菜单和运行角色一起核验；未匹配不等于运行期一定故障，也不允许直接丢弃。 |
| 前端源码 | `qdata-ui/src` 有 **730** 个 Vue / JS / TS / TSX 文件，其中 **405** 个 Vue 文件；`src/views` 有 **322** 个 Vue 文件，含页面及嵌套组件。另有 27 个路由配置文件、151 个 API 文件。 | 按源码文件、菜单、隐藏路由、子组件和用户流程分别建映射；文件数不是页面数，也不代表每个文件都是可达产品功能。 |
| 数据库 | 同一初始化 SQL 首段含 **185** 张 `CREATE TABLE`、**3,031** 个字段，包含业务、系统、Quartz、报表及示例表。 | 按领域和所有权分类，保留业务模型；该统计不涵盖后续 SQL、运行期动态表、Java 约束和外部数据源模型。 |
| 约束证据 | 上述 `CREATE TABLE` 中 129 张声明主键、56 张未在建表语句中声明主键，且该段未见显式外键。 | 不能据此推断实际数据库没有后续约束，也不能依据表名前缀猜测关系；需结合后续 SQL、实体、Mapper、服务及实际数据核对。 |
| ContiNew | 当前 Admin gitlink 为 `e9a6c72…`；工作树另有 PostgreSQL 驱动补丁 `70b00a7`，补丁文件已在 w-continew 跟踪。Admin 实际使用 Starter `3.0.0`；前端为 React 19 / TypeScript / TanStack / Tailwind / shadcn。 | 固定 gitlink 并单独重放补丁；新前端依赖与 Admin 实际消费版本对齐，不能把 Starter 跟踪工作树的开发版本当作 Admin 实际依赖。 |

可直接审阅的清单：[菜单种子](../references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv)、[菜单与源码匹配](../references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv)、[建表](../references/qdata-1.6.11/qdata-1.6.11-schema-tables.csv)、[字段](../references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv)、[前端源码文件](../references/qdata-1.6.11/qdata-1.6.11-ui-source-files.csv)、[快照清单](../references/qdata-1.6.11/qdata-1.6.11-snapshot-inventory.csv)、[表分类基线](../references/qdata-1.6.11/qdata-1.6.11-table-classification.csv)、[前端分类基线](../references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv)、[依赖声明](../references/qdata-1.6.11/qdata-1.6.11-dependencies.csv)、[许可证来源](../references/qdata-1.6.11/qdata-1.6.11-license-sources.md)，统计口径、分类取值与再生成方法见[清单说明](../references/qdata-1.6.11/README.md)。

已核对 qData 1.6.9 官方截图中的[资产地图](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/images/zh-CN/system/10-asset-management.jpg)、[数据研发](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/images/zh-CN/system/12-data-development.jpg)、[集成任务配置](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/images/zh-CN/system/23-add-data-integration-task.png)及[质量任务向导](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/images/zh-CN/system/8-configure-quality-task.jpg)。它们是历史静态参考，不证明新版界面、全部角色或交互。

## 3. 实施结构与边界

```text
qData 固定源码 + SQL + 运行截图 / 行为
             ↓ 生成并维护逐项对照台账
ContiNew React 工作台 ──→ ContiNew Admin（身份、菜单、角色）
          │                    ↑ 可信身份与权限核验
          └────────────→ w-data 业务应用 ──→ PostgreSQL 平台业务 schema
                                   ├──→ DolphinScheduler → Worker → SeaTunnel → Doris
                                   └──→ AgentScope → 获授权的模型与数据查询
```

- **源码组织**：w-data 保留自己的 Git 历史；以固定引用跟踪 qData 和 w-continew，对照源码与迁移代码分开。候选目录为 `upstreams/qdata/`、`upstreams/w-continew/`、`apps/web/`、`services/wdata-server/`、`db/`、`tests/`；上游指针和补丁可从干净环境重放，不改写现有 w-continew 工作树。
- **前端基线**：`apps/web` 以固定的 ContiNew UI 源码和 `pnpm-lock.yaml` 为唯一上游基线，在 w-data 自己的版本库中维护业务扩展；记录来源提交及每次同步基点，升级时做三方合并和行为回归。w-continew 优先推荐外挂；当前前端采用构建期文件路由，尚未证明可无改动地加载外部路由包，因此先采用受控源码基线而不假设存在运行时插件。若后续验证稳定外挂方式，再评估收敛重复维护成本。
- **后端边界**：ContiNew Admin 与 w-data 是两个应用；w-data 消费与 Admin 匹配的 Starter、管理自身业务 API 和数据库变更，不直接写 Admin 或 DS 内部表。业务逻辑优先按 qData 领域模型改造，跨库和跨服务调用不得伪装成原子事务。
- **身份与菜单**：本地源码中 Admin 已有 `/auth/user/info` 和 `/auth/user/route`；前者响应类包含用户 ID、角色和权限，但该响应类未声明租户 ID。它们可作为会话核验候选，不能直接证明跨应用租户、安全撤销或权限实时性。先验证现有接口能否提供可信完整上下文；不足时只在 Admin 增加可重放的最小内部鉴权补丁。禁止把前端传入的用户或租户 ID 当作可信身份。
- **菜单到路由**：ContiNew UI 使用 TanStack 文件路由，后端菜单的 `path` 必须匹配实际 URL；当前 UI 只按 `path` 解析菜单，不能直接把 qData 的 Vue `component` 字符串当作 React 动态路由。逐条维护 `qData menu_id / 原 path / 权限码 → 新 path / 权限码 / React 组件 / 角色可见性`，并保留隐藏详情、编辑和向导路由。
- **界面组件**：优先复用 ContiNew 的 `ListPageCard`、`DataTable`、树、抽屉、表单、权限和请求封装；沿用其字体、主题、间距和基础控件。qData 的顶部业务分类、侧栏层级、项目上下文、标签页、目录树、资产卡片、分步质量向导、任务画布与 SQL 编辑器需要按业务语义重建，不能强迫套用列表模板。

前端约束见 w-continew 仓库中的 `external:w-continew/projects/continew-admin/continew-ui/AGENTS.md`；其菜单路径规则与统一 HTTP 封装分别见 `external:w-continew/projects/continew-admin/continew-ui/src/navigation/route-info.ts` 和 `external:w-continew/projects/continew-admin/continew-ui/src/lib/http.ts`。认证接口源码见 w-continew 仓库中的 `external:w-continew/projects/continew-admin/continew-system/src/main/java/top/continew/admin/auth/controller/AuthController.java` 和 `external:w-continew/projects/continew-admin/continew-system/src/main/java/top/continew/admin/auth/model/resp/UserInfoResp.java`。

## 4. qData 功能与界面迁移矩阵

| 功能域 | 必须保留和逐项对照的能力 | 实施落点 / 主要风险 |
| --- | --- | --- |
| 基础管理 | 项目及成员、项目切换、类目树、责任人、规则和标签 | `att_*` 等业务模型；用户/部门从 ContiNew 获取，保留项目成员及项目数据权限。 |
| 数据建模 | 分层、业务/数据/主题域、数据元、标准、逻辑模型、字段和物化记录 | `dm_*` / `dp_*` 及关联；保留树、表类型条件、模型字段和物化结果语义。 |
| 数据研发 | 项目资产、集成与开发任务、目录树、配置表单、任务状态、调度、画布、节点和日志 | `dpp_*` 定义与历史作为基线；运行执行迁到 DS / SeaTunnel，旧引擎参数不直接等同新引擎配置。 |
| 数据治理与元数据 | 元数据发现、表/列、血缘、标准、分级、脱敏和规则 | `mc_*` / `dg_*` 与关联表；图关系及 Neo4j 替代方式未决定，不虚称血缘功能已实现。 |
| 数据资产与质量 | 资产地图、目录树、分类筛选、资产卡片和详情、质量任务向导、规则、结果和问题明细 | `da_*`、`dpp_quality_*` 等；质量明细原涉及 MongoDB，存储替代方案未决定。 |
| 数据服务 | API 配置、请求/响应参数、调用、授权、申请与日志 | `ds_*` 等；保留授权与调用语义，不能只迁移 API 列表页。 |
| 智能问数 | 会话列表、数据范围、事实表与维度表选择、模型选择、消息与结果 | `ai_*` 模型和会话语义保留，AgentScope 负责新实现；模型提供方及语言版本尚未最终选定。 |
| 系统与公共能力 | 登录、用户、角色、菜单、字典、通知、审计、文件、系统监控和工具 | 能力逐项映射到 ContiNew；历史身份、角色和权限需显式转换，不能把同名表直接覆盖。 |

上表为交付分组，表名前缀只是检索线索，不代表一域只使用一种前缀。代码生成、在线表单、报表、示例及其他可达能力均进入完整台账，按实际可达性、使用场景和用户要求分类，不能以未出现在上表为由删除。逐项台账按路线图 WI38 至 WI45 的八个业务域组织（基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力），与本表的功能域名称不完全一一对应；逐表与逐文件的候选域与类别 / 角色归类见[表分类基线](../references/qdata-1.6.11/qdata-1.6.11-table-classification.csv)和[前端分类基线](../references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv)，已按 1.6.11 快照来源逐项审阅，依据见[表分类规则](../references/qdata-1.6.11/qdata-1.6.11-table-rules.csv)与[前端分类规则](../references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv)，迁移裁定仍为待定，未决项见[跨域版本差异记录](../analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md)与规则文件各行的待核事项。

## 5. 字段、模型与引擎差异处理

### 5.1 具体对照样例

| 对照项 | 已看到的 qData 行为或模型 | w-data 实施规则 |
| --- | --- | --- |
| 项目 | 项目列表/表单含 `name`、`managerId`、`managerPhone`、`description`、`validFlag`、`remark`；选择负责人时源码用用户电话填充 `managerPhone`。`att_project` 不含同名电话列。 | 保留筛选、字段和负责人联动；核对接口及用户信息来源，按实际语义映射，不凭 UI 字段直接增加或删除业务列。[页面源码](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-ui/src/views/att/project/index.vue) |
| 数据源 | 表单随类型出现地址、端口、账号、密码、对象存储参数和项目分配；SQL 有 `da_datasource` 与 `da_datasource_project_rel`。 | PostgreSQL 与 Doris 保留适用的字段、项目选择和连接测试，其他类型不迁移；保留数据源与项目的关联语义，密钥改为受限保存及脱敏回显，不复制明文凭据。 |
| 逻辑模型 | `dp_model.model_name` 表示模型编码/表名，`model_comment` 表示名称/描述；前端对编码字符有约束；`dp_model_column` 保存字段类型、长度、精度、主键和必填等。 | 保留编码与展示名称各自含义、字段顺序和校验，不因英文名相似而对调；物化结果须按 Doris 实际能力验证。 |
| 集成任务 | qData 新建表单默认 Quartz / DataX，含 DataX 内存、通道、限速，以及调度周期和重试等字段。 | 新任务按 DS / SeaTunnel 配置；名称、责任人、分类等业务字段保留。旧引擎配置作为历史快照可读；限速、并发、重试等只有在语义与故障场景经验证后才映射，不按名称机械转换。[原表单](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-ui/src/views/dpp/task/integratioTask/add/add.vue) |

### 5.2 PostgreSQL 转换与事实源

1. 以字段清单为起点，为每张表和字段记录 `源表/字段 → 目标 schema/表/字段 → 类型、默认值、空值、索引/约束 → 数据转换 → 校验规则 → 来源`。业务表优先保留原名与语义；任何重命名、合并或弃用都必须有可追溯映射和差异说明。
2. 在平台数据库中为 w-data 使用独立 schema 和账号，业务 Liquibase 与 Admin 变更各自管理；DS 使用自己的数据库和账号。原 `system_*` 的用户、角色、菜单映射到 Admin 的事实源，保留旧 ID 到新 ID 的映射及只读原始快照；项目成员等业务关系须随身份映射校验。
3. `BIGINT AUTO_INCREMENT` 转换时核对数值范围和序列位置；迁入已有 ID 后修正序列。核对 `DATETIME(6)` / `TIMESTAMP`、精度、时区、零日期、`DECIMAL`、布尔/字符标志、默认值、排序和 MySQL 不区分大小写的比较语义；从真实查询和测试证明等价后再固定类型和索引。
4. `LONGTEXT` / JSON 字符串、节点坐标、`draft_json` 和连接配置先保留可回读的原始内容；不能为了方便查询就无验证地转成会改变重复键、顺序或格式的结构。新配置可以版本化扩展，转换必须可回溯。
5. 原 Quartz/执行器运行信息和旧任务配置属于历史事实，不作为新 DS 内部表直接写入。新运行单独保存业务运行、DS workflow/task、尝试、Zeta job 和已确认终态；旧配置、旧实例和新尝试有明确关联，不能复用旧 ID 冒充执行成功。
6. 数据源密码、模型密钥等以受限方式加密或引用，列表与日志脱敏；迁移需验证历史密文能否解密，不能复制占位符或静默重置为可用凭据。

源表声明来自[初始化 SQL](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/sql/mysql/initialization/latest%E5%88%9D%E5%A7%8B%E5%8C%96.sql)；CSV 仅覆盖建表段，最终约束及语义还需对照源码和运行数据。

### 5.3 旧任务与新引擎

- 保存原任务 JSON、节点类型、字段映射、调度表达式、执行器、增量游标和版本；按节点形成可执行能力矩阵，覆盖表/文件输入、过滤、映射、清洗、转换和目标输出。
- 每种节点分别标记 **等价且已验证 / 需要转换并验证 / 暂不能转换**，保留原配置及解释；不能转换的任务不发布为可运行任务。SeaTunnel 不自动替代 Spark / Flink 的任意算子。
- 定时及 DAG 统一由 DS 管理。持久化 Worker 登记、各次尝试、目标单写准入和确认的终态；DS 启动响应丢失、许可响应丢失、Worker 故障或 Zeta 历史不可查时进入 `UNKNOWN`，不盲目补发。隔离 PoC 已发现 DS 故障转移可能产生新 task ID，单按 task ID 去重不够。[故障实测](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)
- 保存原画布中的节点、连线、顺序、坐标和用户操作习惯；React 重写需覆盖拖拽、连线、属性编辑、撤销/重做、校验、保存、重开和历史查看。qData 使用 AntV X6 及 Vue 节点；新 React 节点实现和图数据转换需实测，不能把 Vue 组件当成 React 组件直接复用。

## 6. 分阶段交付

每阶段都交付可独立运行、可验证的一组纵向功能；下一阶段未完成时，已交付能力仍可使用。各阶段以能力清单记录已迁移的能力（见 7.1），逐项对照台账在所属域的功能完成后生成并在该域的优化阶段结清，不是功能交付的前置。具体阶段划分、里程碑依赖、工作项状态与功能批次以 [qData 迁移路线图](../roadmaps/qdata-migration-roadmap.md)为准，不在此重复维护。

这是跨多个应用、数据库和大量文件的分阶段重写，不以 77 个菜单或 405 个 Vue 文件直接估算人天。实际工期取决于可运行的 qData 参考环境、真实任务/连接器范围以及复杂画布与历史数据量；先以首个纵向功能的实测产能修订排期。

## 7. 对照与验收方法

**迁移证据的口径**：一项 qData 能力计为已迁移，须同时满足三点——按域的能力清单（菜单或页面级，放在 qData 1.6.11 清单目录的 `capabilities` 子目录）里有它的一行；该行指向 w-data 的实现位置与一条已运行通过的测试；qData 侧影响行为的差异已登记。占位、演示与模拟接口的结果不计。逐项台账不是功能的前置：各域功能完成后，用校验脚本的 `--write-skeleton` 从 1.6.11 快照生成骨架，再逐行补「已实现并验证」的证据行并在该域的优化阶段结清；数据源与数据建模两个域已有先行建成的台账，继续作为对照材料维护并随本域切片更新。

### 7.1 四类台账

1. **菜单与权限**：从 439 条种子出发，补齐实际角色菜单、27 个路由配置文件、隐藏/详情/编辑页面和动态配置；记录旧菜单 ID、权限、角色、入口和新路径。先调查父 ID `2306` 和 6 条源码路径未匹配项，不得自动删除相关功能。
2. **页面与 UX**：每个实际可达页面记录截图、入口/出口、布局、信息层级、状态、操作和键盘/错误/空态；保留列表、树、卡片、向导、画布等页面类型和关键操作步骤。统一在相同视口与同一合成数据下做新旧对照。
3. **字段与模型**：将 3,031 个源字段逐域关联到 UI、请求/响应、Java 逻辑、源表、目标字段和字典。已对照项标记保留、经验证映射、只读历史或明确未支持，并记录依据；尚未对照项标记待核对。关联字段、派生字段及动态表单另外补入。
4. **运行能力**：记录源任务、旧引擎选项、节点、调度、状态、日志、目标和新引擎支持等级；测试结果、失败原因、是否可回退必须可追溯。

菜单、接口、页面、字段和类型台账中尚未完成对照的行可标为 `待核对`；该状态不表示未实现、不迁移、已映射或已验证。`note` 须写 `待核事项：具体事项；承接：WI编号`，其中工作项须存在且未完成，且不能等于台账所属工作项（自承接：数据源域台账为 WI46，数据建模与标准域台账为 WI41，其余域以各自台账的 `scope.json` 为准）；也可使用 `待核事项：具体事项；责任人：具名人员`。不得以空值或模糊占位代替事项和承接人。

标为 `已实现并验证` 的行须引用新版验证通过记录的具体行，记录须写明版本或固定提交及通过结果；测试代码存在不等于执行通过，引用的证据还须覆盖该行所声明的行为。

数据库清单中的 185 张表和前端 730 个源码文件的**候选分类**已按 1.6.11 快照来源逐项审阅：候选域、类别 / 角色与依据见[表分类规则](../references/qdata-1.6.11/qdata-1.6.11-table-rules.csv)与[前端分类规则](../references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv)，生成的[表分类基线](../references/qdata-1.6.11/qdata-1.6.11-table-classification.csv)与[前端分类基线](../references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv)由[清单说明](../references/qdata-1.6.11/README.md)记载的生成脚本从快照重新生成并校验；迁移裁定仍为待定，未决项见[跨域版本差异记录](../analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md)与规则文件各行的待核事项。分类不把源码文件直接等同于产品页面，逐项对照仍须按下述方法执行。每个已确认可达的菜单、按钮、隐藏路由、表单字段与操作都要有新旧对应或明确未支持状态。可达性及菜单异常需结合角色和参考环境判定。数据源与资产基础域的逐项对照材料见 [数据源域对照台账](../references/qdata-1.6.11/ledgers/datasource/README.md)（含类型对照与机械校验脚本；状态与证据须逐项核实）；数据建模与标准域的逐项对照材料见 [数据建模与标准域对照台账](../references/qdata-1.6.11/ledgers/modeling/README.md)（含调用方下界核对与骨架生成；状态与证据须逐项核实）；其余业务域的逐项台账在各自域的功能完成后由各自工作项（WI38、WI40、WI42 至 WI45）按同一形态生成并结清。

### 7.2 执行验证

- **源码与构建**：新前端对齐 Node `^22`、pnpm `12.9.1` 和锁文件；在 `apps/web` 运行 `pnpm check`（格式、lint、类型、单测、构建），并按页面运行 Playwright。`/apps/web/src/routeTree.gen.ts` 由路由插件生成，不手改。
- **页面行为**：使用隔离 qData 参考环境与 w-data 相同的合成账号和数据，逐角色验证菜单可见性、跳转、搜索、排序、分页、表单校验与联动、保存重开、权限拒绝、空/错/加载状态；对图形画布验证节点和连线的保存与重放。参考环境尚未启动，不能把当前静态截图当运行验收。
- **视觉与 UX**：至少在 1920×1080 和 1440×900 进行截图与实际交互复核；比较业务层级、信息密度、关键步骤及控制位置，视觉细节按 ContiNew 风格统一。差异清单必须区分引擎强制变更、组件样式差异和未实现功能。
- **数据**：使用隔离 PostgreSQL 验证 Liquibase 初始化、重复执行、备份恢复、字段精度/默认值/空值、索引、关系、ID 和序列；针对存在历史数据的迁移再核对源目标行数、主键、空值、引用、配置和聚合结果。
- **跨组件故障**：覆盖认证撤销、DS 接收或登记响应丢失、Worker 故障转移、延迟提交、Zeta 重启/历史清理、日志不可用和 Doris 目标可见性。原型测试只证明有限链路，不替代正式实现测试。
- **消融**：在隔离环境分别移除关联持久化、目标单写准入、日志归档或授权核验，复现对应故障，证明其必要性；不对真实业务环境关闭保护。

## 8. 切换、回滚与约束

- 默认先使用合成数据和独立数据库。若未来需要迁移真实 qData 数据，先备份源数据库与任务配置，建立身份映射和差异报告，在隔离目标试迁并验证；未验证前不改原库、不启用双写。
- 按业务域切换，保留旧入口、配置与恢复点；回退前确认 DS / Zeta 和目标写入已安全停止。应用回滚不自动撤销已写入 Doris 的数据，CDC 源位点及目标事务需单独处理。
- 已确认的是组件方向，版本仍按集成前重新核对并固定制品。2026-12-02 官方下载页列 SeaTunnel `3.1.0`、Doris `4.1.5` 为最新候选；本次 DS / Zeta PoC 使用 PostgreSQL `18.4`，没有验证 Doris 或整套版本组合。[SeaTunnel 下载](https://seatunnel.apache.org/download/) · [Doris 下载](https://doris.apache.org/download/)
- qData 固定源码的 [LICENSE](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/LICENSE) 及文件头声明了 Apache-2.0 以外的标识、署名和重新包装条件。当前 w-data 根目录的 Apache-2.0 文件不能替代这些第三方条款；迁移时需保留逐文件来源、版权声明及对应许可，并在项目第三方声明中明确列出。方案默认保留所要求的 qData 标识；如涉及去标识或重新包装，对应授权及适用范围应先核实，个人研究用途本身不作为已获得额外授权的证明。
- MongoDB / Neo4j 的保留或 PostgreSQL 替代方案、AgentScope 语言与模型服务、真实源库及历史数据范围仍未由用户最终确定；这些事项不阻断项目与数据源阶段，但阻断对应功能的最终验收。
