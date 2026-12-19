---
audit-rounds: 0
---

# qData 迁移路线图

> 事实源：以 qData 开源版固定提交 `389fd38ba9356273d38a95f09754611a4df77419`（1.6.11）为目标业务对照，保留可达的菜单、表单、字段、业务模型和操作流程；以 w-continew 跟踪的 ContiNew 为身份、租户、平台权限及界面风格基础，用 React 重写业务页面。目标组件为 PostgreSQL、DolphinScheduler、SeaTunnel、Doris 和 AgentScope；现阶段不新增消息队列。
>
> Owner Docs：[qData 能力保留需求](../requirements/qdata-capability-preservation.md) · [系统架构设计](../architecture/system-architecture.md) · [qData 1.6.11 源码对照清单](../references/qdata-1.6.11/README.md)

> 既有清单和已勾选工作项的证据来自 1.6.9，不自动证明 1.6.11 已完成核验；数据源范围以 WI46 的独立闭环证据为准，其他领域的候选分类已由 WI52 按 1.6.11 来源逐项审阅，各业务域的逐项对照台账在所属域的功能完成后由 WI38、WI40 至 WI45 生成并结清（见 Batches）。

## Work Item Status

### M1 — ContiNew 管理底座

- [x] WI1 PostgreSQL 适配补丁与身份、菜单覆盖层从固定 Admin 提交重放 (Owner: `docs/design/continew-foundation.md`; Evidence: `docs/logs/2026/12-02.md`)
- [x] WI2 基础管理菜单接入及只读接口、权限拒绝、页面可达回归 (Owner: `docs/design/continew-foundation.md`; Evidence: `docs/logs/2026/12-02.md`)
- [x] WI3 修复消息 WebSocket 在 URL 中携带访问令牌的问题，并验证握手认证与断线恢复 (Owner: `docs/design/continew-foundation.md`; Evidence: `docs/logs/2026/12-05-qdata-migration.md`)
- [ ] WI4 多节点缓存、真实邮件 / 短信 / 文件存储及全部表单的部署验证，含多节点身份缓存一致性与多节点下的撤销联动（所有者决定：预留，现阶段不接入；多节点部分由 M3-WI15 并入） (Owner: `docs/design/continew-foundation.md`)
- [ ] WI5 核实原实验服务器上保留的测试容器与数据卷状态（SSH 超时后未确认；所有者 2026-12-06 指定的测试服务器上没有发现实验遗留，且与实验记录所述的服务器不是同一台，原实验服务器待所有者指认）
- [x] WI6 消除 Playwright 回归的间歇性失败（project-role-form 复选框点击超时；datasource 保存按钮被 toast 关闭按钮拦截） (Evidence: `docs/logs/2026/12-06-qdata-migration.md`)
- [x] WI36 工作台消息提示的两处小问题：错误 toast 覆盖右侧抽屉页脚的操作按钮约 5 秒；登录公告弹窗的未读数请求未声明 silent，后端不可达时弹出错误 toast (Owner: `docs/design/app-overview.md`; Evidence: `docs/logs/2026/12-07-qdata-migration.md`)
- [x] WI37 默认真实后端套件用 `testIgnore` 排除 6 条 w-data 模拟用例（它们由两条模拟套件对生产包覆盖） (Owner: `docs/context/project-context.md`; Evidence: `docs/logs/2026/12-07-qdata-migration.md`)

### M2 — P0 基线与追踪

- [x] WI7 qData 1.6.9 固定基线清单：菜单种子、建表、字段、前端源码 (Owner: `docs/references/qdata-1.6.9/README.md`; Evidence: `docs/logs/2026/12-01.md`)
- [x] WI8 qData 1.6.9 固定快照的全量分类基线：补全快照清单（后端模块、全部 SQL 脚本、前端源码），185 张表与 730 个前端源码文件的全量分类，依赖声明与许可证来源清单 (Owner: `docs/references/qdata-1.6.9/README.md`; Evidence: `docs/logs/2026/12-06-qdata-migration.md`)
- [x] WI46 将 qData 固定对照基线更新至 v1.6.11，重建来源清单及数据源域台账，核对数据源直接与传递依赖差异 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)
- [ ] WI9 核验菜单种子中 3 条父节点缺失、6 条组件路径未匹配的条目（需 qData 参考环境） (deps: WI8)
- [ ] WI38 基础管理域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-07 决定：随所属域的功能工作启动；该域目前没有待开发的功能项，不作为当前的选择对象）
- [ ] WI45 系统与公共能力域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态，含代码生成、在线表单、报表、示例与工具的可达性分类及到 ContiNew 的映射 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-07 决定：随所属域的功能工作启动；该域目前没有待开发的功能项，不作为当前的选择对象）
- [ ] WI55 对 qData 最新版本做对齐检查：提交与 tree 的差分、各域的影响评估，给出是否需要换对照基线的结论与建议 (Owner: `docs/requirements/qdata-capability-preservation.md`)（所有者 2026-12-18 决定：先按已对齐的版本实现批次 B，再从 qData 的最新版本检查是否需要跟最新版本对齐；换基线由所有者决定）

### M3 — P1 项目权限与调度项目

- [x] WI10 项目、成员、项目切换纵向切片及 PostgreSQL 持久化 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-02.md`)
- [x] WI11 项目角色、成员授权与最后管理员保护 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-03.md`)
- [x] WI12 DS 项目关联：先落库登记、未知结果只查询对账、删除保护 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-03.md`)
- [x] WI35 解耦 `project` 与 `scheduler`：两个包不再直接读写对方领域内的表，项目模型中的调度关联状态（`schedulerStatus`、`schedulerCanRecheck`）改经明确契约暴露 (Owner: `docs/architecture/module-boundaries.md`; Evidence: `docs/logs/2026/12-17-qdata-migration.md`)（所有者 2026-12-16 批准契约设计，外部集成证据取「适配器零改动加 PostgreSQL 状态机回归」；真实 DS 契约测试待接入实例后重开）
- [ ] WI53 解耦 `project` 对数据源域表的直接读取：项目删除保护不再直接统计 `da_datasource_project_rel`，改经明确契约 (Owner: `docs/architecture/module-boundaries.md`)（所有者 2026-12-16 决定立项；属数据删除区域，规划与实施前待所有者批准）
- [ ] WI13 DS 已关联项目的远端删除、历史 code 认领与重新核验闭环 (Owner: `docs/design/project-management.md`)
- [ ] WI14 普通成员真实身份浏览器全流程及 qData 参考环境逐角色 UX 对照 (deps: WI9)
- [x] WI15 并发撤销多名管理员的验证，以及 ContiNew 用户停用后最后管理员保护的验证与修复 (Owner: `docs/design/project-management.md`; Evidence: `docs/logs/2026/12-17-qdata-migration.md`)（所有者 2026-12-16 决定：多节点身份缓存一致性验证并入 M1-WI4，本项现在执行，缺口经实测确认后直接修复）

### M4 — P2 数据源

- [x] WI16 PostgreSQL 数据源首条切片：登记、加密凭据、项目分配、连接测试、表列发现 (Owner: `docs/design/datasource-management.md`; Evidence: `docs/logs/2026/12-04.md`)
- [x] WI39 数据源与资产基础域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8; Evidence: `docs/logs/2026/12-07-qdata-migration.md`)
- [x] WI17 对照 qData 资产与研发两个入口的项目语义 (Owner: `docs/requirements/qdata-capability-preservation.md`; Evidence: `docs/logs/2026/12-07-qdata-migration.md`)
- [x] WI18 接入 Doris 数据源，在真实隔离 Doris 验证连接、权限与元数据，保持已有 PostgreSQL 行为；其他数据源类型不迁移 (Owner: `docs/design/datasource-management.md`; deps: WI17, WI46)
- [x] WI47 对齐数据源列表行内启停操作，覆盖 PostgreSQL 与 Doris 的权限、状态反馈和连接验证 (Owner: `docs/design/datasource-management.md`; deps: WI18; Evidence: `docs/logs/2026/12-13-qdata-migration.md`)
- [x] WI48 对齐数据源列表列显隐、排序及批量选择，以及项目选择的项目名和负责人筛选、查询重置及项目资料展示 (Owner: `docs/design/datasource-management.md`; deps: WI18; Evidence: `docs/logs/2026/12-13-qdata-migration.md`)
- [x] WI49 核对并补齐数据源批量删除契约与关联保护，在获得删除行为所需批准后实施并验证 (Owner: `docs/design/datasource-management.md`; deps: WI48)
- [x] WI50 对照并补齐数据源列表接口的过滤、排序和分页条件，按 PostgreSQL 与 Doris 的实际数据模型逐项验证 (Owner: `docs/design/datasource-management.md`; deps: WI18)
- [x] WI51 核对数据源新增、修改、详情和连接测试的请求响应差异，补齐尚缺的业务语义并验证，不要求复制旧版接口形状 (Owner: `docs/design/datasource-management.md`; deps: WI18)
- [x] WI19 普通成员经真实后端使用数据源的浏览器全流程验证 (Owner: `docs/design/datasource-management.md`; deps: WI17; Evidence: `docs/logs/2026/12-11-qdata-migration.md`)（所有者 2026-12-07 决定：原范围里的数据源导入导出按有意不同结案，删除数据源前的任务引用检查归 WI21）

### M5 — P3 批集成与调度

- [ ] WI40 数据研发与集成域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态，含旧引擎选项、节点与调度配置的来源清单 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-17 决定：本域功能项全部完成后生成并在优化阶段结清）
- [ ] WI20 锁定 DolphinScheduler / SeaTunnel / Doris / PostgreSQL 的实施版本与制品校验，并确定接入的源库、批 / CDC 表与敏感数据范围（人工决策；对应 `docs/architecture/system-architecture.md` §10 第 2、4 条）
- [ ] WI21 保留任务配置流程，完成一个由 DS 调度的 PostgreSQL → SeaTunnel → Doris 批任务并展示状态和日志，含删除数据源前的任务引用检查 (Owner: `docs/architecture/system-architecture.md`; deps: WI18, WI20)（任务引用检查原属 WI19，所有者 2026-12-07 决定随任务功能实现；含 M3-WI35 解耦后待补的真实 DS 契约测试）
- [ ] WI22 手动 / 定时、结果对账、失败 / 停止、重复与未知状态、真实 DS / Zeta 重启与日志验证 (deps: WI21)
- [ ] WI23 正式实现跨尝试目标单写准入、Worker 身份与迟到提交防护 (Owner: `docs/architecture/system-architecture.md`; deps: WI21)
- [ ] WI24 CDC 持续同步与恢复：checkpoint、复制槽、2PC、丢槽处理与对账 (Owner: `docs/architecture/system-architecture.md`; deps: WI22)

### M6 — P4 建模与数仓

- [x] WI41 数据建模与标准域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8; Evidence: `docs/logs/2026/12-17-qdata-migration.md`)
- [x] WI25 分层、业务 / 主题域、标准、逻辑模型和字段 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI18; Evidence: `docs/logs/2026/12-18-qdata-migration.md`)
- [x] WI26 完成一条 Doris 物化链并核对物化状态与目标结果 (deps: WI25; Evidence: `docs/logs/2026/12-18-qdata-migration.md`)
- [ ] WI54 建模域优化：页面台账逐元素对照与结清（表单项、列、处理函数、空态与错误态），下拉选项上限与延后能力的取舍，批次 A 闭环审计留下的物化健壮性事项（发送前就被数据源域拒绝的建表请求记成了「创建中 / 结果待核对」） (Owner: `docs/design/modeling-management.md`; deps: WI25, WI26)（所有者 2026-12-17 决定：功能批次优先，逐项对照与打磨放在优化阶段）

### M7 — P5 质量、治理和资产

- [ ] WI42 数据治理、质量与元数据域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-17 决定：本域功能项全部完成后生成并在优化阶段结清）
- [x] WI27 质量规则与向导按独立切片交付 (deps: WI17; Evidence: `docs/logs/2026/12-19-qdata-migration.md`)
- [x] WI28 质量明细（MongoDB）与血缘（Neo4j）的 PostgreSQL 替代方案原型验证 (deps: WI17; Evidence: `docs/logs/2026/12-19-qdata-migration.md`)
- [x] WI29 元数据、资产目录 / 详情、血缘按独立切片交付 (deps: WI28; Evidence: `docs/logs/2026/12-19-qdata-migration.md`)
- [ ] WI56 治理域优化：采集任务、元数据表、资产、质量任务的删除（属数据删除区域，开始前待所有者批准），资产详情的血缘页签（随 M5 的第一个来源接入），敏感等级、资产标签、来源系统与审计规则库的范围，问题数据的修复，采集与质量的定时运行，非表资产的登记，Doris 上只读查询入口的服务端第二道防线（驱动的多语句开关不是防线，见 `docs/bugs/04-read-only-query-rules-bypassed-by-escapes.md`）与副作用函数黑名单的补全，以及批次 B 闭环审计留下的事项 (Owner: `docs/design/quality-management.md`; deps: WI27, WI28, WI29)（所有者 2026-12-18 决定：批次 B 按默认值推进，这些能力留给本域优化阶段或所属域立项时定范围）

### M8 — P6 数据服务

- [ ] WI43 数据服务域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-17 决定：本域功能项全部完成后生成并在优化阶段结清）
- [ ] WI30 API 定义、参数、测试与发布 (deps: WI17)
- [ ] WI31 申请授权、调用与日志 (deps: WI30)

### M9 — P7 智能问数

- [ ] WI44 智能问数域对照台账：菜单与权限、页面与行为、字段与模型、接口与数据表的逐项对照及差异状态 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI8)（所有者 2026-12-17 决定：本域功能项全部完成后生成并在优化阶段结清）
- [ ] WI32 确定 AgentScope 语言与版本、模型提供方及是否允许向外部模型发送数据（人工决策；对应 `docs/architecture/system-architecture.md` §10 第 1 条）
- [ ] WI33 模型配置、会话与受控 AgentScope 问数 (Owner: `docs/architecture/system-architecture.md`; deps: WI26, WI32)
- [ ] WI34 身份 / 项目权限、SQL 与对象校验、Doris 只读隔离、提示注入和模型故障测试 (deps: WI33)

### M10 — 跨领域分类复核

- [x] WI52 逐项审阅 v1.6.11 各领域表和前端文件分类及跨域版本差异，记录可追溯依据和未决项 (Owner: `docs/requirements/qdata-capability-preservation.md`; deps: WI46)

## Batches

未被挡住的功能项按域组成三个功能批次交付（做法见 `docs/guides/plan-authoring-and-execution.md` 的 Feature Batches）：一批对应一份批次单，一个执行者贯穿全批，每个切片本地提交并在批次单勾选，批次末跑一次本批验证键与一次独立审计后推送一次。功能批次优先于台账。

| 批次 | 工作项 | 内容 | 受保护区域与批次内产出的证据 |
| --- | --- | --- | --- |
| A 建模 | M6-WI25 + M6-WI26 | 数仓分层（树与分层规范）、主题规划、数据分域、业务分类与分类-域关联、简单类目、标准数据元（数据元、代码、代码映射、规则关联、资产关联的列表、表单、详情）、标准代码表、标准登记（四类标准一套页面加检索与详情）、逻辑模型与模型字段、发布模型（物化记录）、Doris 物化链（建表 DDL、执行、状态与结果核对） | 数据库形状（所有者文档 + 隔离 PostgreSQL 迁移回归）；外部集成（Doris 写入链的集成契约 + 真实隔离实例契约测试）；权限（后端权限回归 + 真实 Admin 会话验证） |
| B 质量治理 | M7-WI27 + M7-WI28 + M7-WI29 | 质量规则与向导；质量明细与血缘的 PostgreSQL 替代原型验证；元数据、资产目录与详情、血缘 | 数据库形状；外部集成（MongoDB / Neo4j 的 PostgreSQL 替代原型） |
| C 数据服务 | M8-WI30 + M8-WI31 | API 分类、定义、参数、测试与发布；申请授权、调用与日志 | 数据库形状；权限（申请授权） |

台账处置：M2-WI38、M5-WI40、M7-WI42、M8-WI43、M9-WI44、M2-WI45 在各自域的功能项全部勾选后，由校验脚本生成骨架、补齐「已实现并验证」的证据行并在该域的优化阶段结清，作为优化阶段工作项的勾选条件；数据建模域已有先行建成的台账（WI41），随批次 A 的切片同步更新。迁移证据的口径见 `docs/requirements/qdata-capability-preservation.md` 第 7 节。

批次 A 的域边界（所有者 2026-12-17 确认）：四项按可逆的默认值处理——三个隐藏菜单（2376、2383、2390，父菜单 2306 不存在）不迁、不建入口；标准代码表与标准数据元先做一套通用页面，两套入口后置；`save` 指向的不存在端点不迁；公共类的引入不处理。两项是建表决策，按临时裁定起步，翻转成本是一次数据迁移加页面改动——规则关联表留在建模域、规则本体按编号引用；类目表在建模域内实现一份简单类目，不与基础管理域合并。

批次 B 的域边界（所有者 2026-12-18 确认按默认值推进）：这些记录的删除不提供（留给本域优化阶段）；血缘只交付 PostgreSQL 存储、登记契约与查询接口，页签随 M5 的第一个来源接入；敏感等级、资产标签、来源系统、审计规则库不在本批；质量检查发现的问题数据不改写源表。批次 B 按已对齐的版本实现；批次之后先对 qData 当时最新的版本做对齐检查并给出是否换基线的建议，换不换由所有者决定（所有者 2026-12-18，见 M2-WI55）。

仍被挡住的工作项（M5-WI20 至 WI24、M9-WI32 至 WI34、M2-WI9、M3-WI13、M3-WI14、M3-WI53、M1-WI4、M1-WI5）继续搁置，功能批次先行；它们需要的所有者决策与外部条件另出一张决策表。

## Framework / Platform Reuse

- **ContiNew Admin / Starter**：身份认证、租户隔离、菜单、角色、Liquibase、审计日志与 React UI 组件层（`ListPageCard`、`DataTable`、抽屉、表单、统一 HTTP 封装）。
- **w-data 已有业务抽象**：统一权限入口 `ProjectAccess`、`Result` 响应封装、`SchedulerProjectGateway` 的“先落库、未知结果只查询”对账模式。
- **AGE 技能货架**：`docs/skills/` 中的通用、前端与 Java 审查及设计方法。

## Current Baseline

- **已实现**：ContiNew 基础管理底座（WI1、WI2）、qData 1.6.9 固定基线清单（WI7）、qData 1.6.9 固定快照的全量分类基线（WI8）、数据源与资产基础域的逐项对照台账与台账校验脚本（WI39）、工作台消息提示的两处修复与默认套件排除模拟用例（WI36、WI37）、项目 / 成员 / 项目切换（WI10）、项目角色与成员授权及最后管理员保护（WI11）、DS 项目关联与未知结果只查询对账（WI12）、PostgreSQL 数据源首条切片（WI16）、数据源两个入口项目语义的裁定落实——研发侧入口有意不另建、休眠守卫移除（WI17）、Doris 数据源接入——登记、连接测试、项目分配与按权限发现表列（WI18）、消息 WebSocket 握手凭证改走子协议并关闭 URL 通道（WI3）、两条 w-data 模拟接口浏览器回归对生产包运行并通过稳定性验证（WI6）、普通成员经真实后端使用数据源的浏览器全流程验证（WI19）、qData 固定对照基线更新至 1.6.11 与数据源域台账重建（WI46）、数据源列表行内启停（WI47）、数据源列表的列显隐、创建时间排序与行多选，以及表单项目选择的筛选、查询重置与资料列（WI48）、数据源列表接口的过滤（多值类型、主机、端口、描述、创建时间单点与闭区间、编号集合）、三列单列排序与分页边界对齐及 PostgreSQL 与 Doris 逐项验证（WI50）、数据源批量删除契约与关联保护——单条与批量共用同一地址、整批成功或整批失败、保持先解除分配才能删除，以及工具栏「批量删除」（WI49）、数据源新增、修改、详情与连接测试的契约对齐——本租户同名与同连接分原因提示、连接测试失败原因可见、详情抽屉 SSL 中文标签、权限白名单耦合校验与既有测试缺口补齐（WI51）、跨域版本差异记录与 185 张表及 730 个前端文件的候选分类逐项审阅、台账锚点检查脚本与数据源台账锚点重新定位（WI52）、`project` 与 `scheduler` 解耦——调度关联表归调度器所有、跨包的数据与加锁经中立契约包 `tech.wdata.linkage` 传递、两个领域包互不 import、主代码包边界守卫，接口与数据库形状不变（WI35）、并发撤销多名管理员与 ContiNew 用户停用后的最后管理员保护——「至少保留一名项目管理员」只计入身份服务中仍启用的管理员，没有人员目录权限的操作者由业务服务本地拒绝（WI15）、数据建模与标准域的逐项对照台账——菜单 90、接口 119、字段 280、页面 1136 行逐项登记并指向承接工作项，台账校验脚本改为按域配置并增加调用方下界核对与骨架生成（WI41）、建模功能批次 A——数仓分层（含规范）、主题规划、数据分域、类目、业务分类、数据元与代码表、规则关联与资产关联、标准登记、逻辑模型与模型字段、各实体的删除与引用保护，发布模型到 Doris 的物化链（建表语句、五态状态机、核对与重试、无建表权限与跨租户同名表），管理员主流程与成员权限边界的真实浏览器套件，菜单 / 接口 / 字段台账落定（WI25、WI26）、质量治理功能批次 B——数据源域的只读查询入口（单条只读语句、过滤片段规则、超时与大小上限），采集任务与进程内异步的采集比对，结构化元数据（最新与定版、手工登记、版本记录），表类型资产的注册、字段与详情，数据预览与数据查询，血缘存储与登记契约，质量任务（稽查对象与七类规则、进程内执行一次、运行日志、问题数据与抽查），质量明细与血缘的 PostgreSQL 替代原型，管理员主流程与成员权限边界的真实浏览器套件（WI27、WI28、WI29）。注：WI3、WI6、WI8、WI17、WI18、WI19、WI39、WI46、WI47、WI48、WI50、WI49、WI51、WI52、WI35、WI15 与 WI41 经 AGE 闭环（独立评审、独立执行与闭环审计），WI25、WI26、WI27、WI28 与 WI29 经功能批次的批次级 AGE 闭环（草案评审与批次末的独立审计）；其余勾选项依据 `docs/logs/2026/` 的验证记录与 Git 提交，未经 AGE 闭环审计。
- **未接入**：SeaTunnel、AgentScope，以及面向同步的 Doris 写入链路（数据源的登记、连接测试与元数据发现支持 PostgreSQL 与 Doris，建模物化经已登记的 Doris 数据源建表；其他数据源类型与 qData 的数据源研发侧入口有意不迁移、不另建，见 `docs/design/datasource-management.md`）；远程实验环境——所有者指定的测试服务器上没有发现 DS / Zeta 实验遗留，后续是否在该服务器上重新准备由所有者决定（`docs/testing/2026/12-06.md` 的附录）。
- **已知未修复**：原实验服务器上保留的测试容器与数据卷状态仍未核实——所有者指定的测试服务器不是当时的实验服务器（WI5），以及 `project` 的项目删除保护直接统计数据源域的表（WI53）。

## Dependency Graph

里程碑顺序即推进优先级；M1 → M2、M3 → M4 仅为推进顺序，其余连线均来自工作项 `deps:` 标注的硬依赖。

```mermaid
flowchart LR
    M1["M1 ContiNew 管理底座"] --> M2["M2 P0 基线与追踪"]
    M2 --> M3["M3 P1 项目权限与调度项目"]
    M3 --> M4["M4 P2 数据源"]
    M4 --> M5["M5 P3 批集成与调度\n(含人工决策 WI20)"]
    M4 --> M6["M6 P4 建模与数仓"]
    M4 --> M7["M7 P5 质量、治理和资产"]
    M4 --> M8["M8 P6 数据服务"]
    M6 --> M9["M9 P7 智能问数\n(含人工决策 WI32)"]
    M2 --> M10["M10 跨领域分类复核"]
```

## Cross-Cutting

- **功能对照**：功能阶段以能力清单为证——菜单或页面级的清单，每项指向实现位置与已运行的测试；逐项留证（菜单/按钮、表单、字段、联动、空态与错误态）在各域优化阶段的台账结清时完成，在 qData 参考环境可用时按角色进行运行态对照。不能以占位或演示数据冒充已实现。
- **数据与权限**：真实 PostgreSQL 迁移、精度及关系对账；至少覆盖跨租户、跨项目、撤权和关键并发。需要远端副作用时验证重复、超时、未知状态和恢复。
- **可复现与回滚**：固定上游提交、补丁、依赖、数据库迁移及配置；阶段功能可独立回归。记录备份、旧配置、目标写入和安全回滚条件。
- **许可**：保留 qData 版权、许可和附加声明；其标识及界面外观要求见[第三方声明](../../THIRD_PARTY_NOTICES.md)。个人研究用途不自动代替对具体使用条件的核实。
- **台账与对照起点**：四类台账方法见 `docs/requirements/qdata-capability-preservation.md`；新版源码清单与候选分类见 `docs/references/qdata-1.6.11/README.md`，历史证据保留在 `docs/references/qdata-1.6.9/README.md`。
