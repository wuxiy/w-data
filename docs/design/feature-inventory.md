# 功能清单

## 职责

本表是 w-data 当前功能的支持状态总览：每项功能归哪份 owner doc、需求来自哪里、支持到什么程度。它只回答“现在有没有、归谁管”，不承载进度。

支持状态只有三种取值：

- 已支持：功能按 owner doc 的描述可用；尚未验证的边界在说明列指向路线图，不构成已知限制
- 已支持但有已知限制：功能可用，但有明确未实现的部分或已登记的缺陷，说明列写明限制与承接它的路线图工作项
- 未迁移：qData 中对应的能力当前没有实现

进行中的工作项及其状态只存在于 `docs/roadmaps/qdata-migration-roadmap.md` 的复选框，本表不复制。

## 功能表

| 功能 | 支持状态 | Owner doc | 需求来源 | 说明 |
| --- | --- | --- | --- | --- |
| ContiNew 基础管理底座 | 已支持 | `docs/design/continew-foundation.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵“系统与公共能力”） | 系统管理、租户、监控等基础菜单可用；邮件、短信、文件存储等外部服务的联通依赖实际配置，多节点缓存、外部服务与全部表单的部署验证见路线图 M1-WI4 |
| 项目管理（项目、成员、项目切换） | 已支持 | `docs/design/project-management.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵“基础管理”） | 含项目增删改查、状态开关、成员增删与项目切换；与 qData 的已知差异见 owner doc，导入、导出未迁移，逐角色 UX 对照见路线图 M3-WI14；并发撤销多名管理员已由真实 PostgreSQL 用例与真实 Admin 会话用例验证（M3-WI15） |
| 项目角色与授权 | 已支持 | `docs/design/project-management.md` · `docs/design/roles-and-permissions.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵“基础管理”） | 固定项目管理员角色、自定义项目角色、成员授权与最后管理员保护（判定只计入 ContiNew 中仍启用的管理员；用户停用相关缺口的确认与修复见 M3-WI15）；多节点缓存相关验证见路线图 M1-WI4 |
| DS 项目关联 | 已支持但有已知限制 | `docs/design/project-management.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵“基础管理”） | 默认关闭；先落库登记、未知结果只查询对账、删除保护；已关联项目的远端删除、历史 code 认领与重新核验闭环未完成，见路线图 M3-WI13 |
| 数据源管理（PostgreSQL 与 Doris） | 已支持但有已知限制 | `docs/design/datasource-management.md` | `docs/requirements/qdata-capability-preservation.md`（对照样例“数据源”） | 登记、加密凭据、表单内嵌项目筛选分配、连接测试、列表查询（多值类型/主机/端口/描述/创建时间/编号集合筛选、编号/创建时间/更新时间单列排序与分页边界）、列表列显隐/创建时间排序/行多选/行内启停、行内删除与工具栏批量删除、表列发现；新增与修改落库前按本租户未删除记录预检重复并分原因提示（409），连接测试失败时显示服务端原因，详情抽屉按行展示（SSL 模式显示中文标签、密码只显示是否已设置），前端权限白名单镜像有与后端白名单比对的单元测试；支持 PostgreSQL 与 Doris，其余数据源类型按所有者裁定不迁移；数据源导入导出有意不迁移，对照见 owner doc；删除前的任务引用检查随数据研发任务的功能实现（路线图 M4-WI21）；研发侧的数据连接入口有意不另建，对照见 owner doc |
| 消息实时连接 | 已支持 | `docs/design/continew-foundation.md`（“消息实时连接握手”一节） | ContiNew 上游能力，无独立需求条目 | 工作台以 WebSocket 接收 Admin 的消息通知，访问令牌经子协议传递、连接 URL 不携带凭证；握手认证、撤销联动与断线恢复由握手探针 `/scripts/verify-websocket-handshake.mjs` 与浏览器回归 `apps/web/e2e/websocket-reconnect.spec.ts` 覆盖；多节点下的撤销联动由路线图 M1-WI4 验证 |
| 数据建模管理 | 已支持但有已知限制 | `docs/design/modeling-management.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵“数据建模与标准”） | 数仓分层、主题规划、数据分域、类目、业务分类、数据元、标准登记、逻辑模型与 Doris 物化已可用（数仓分层：列表、新增/修改、启停、每层一条的分层规范；主题规划：层级树、新增/修改、换上级重编码、启停级联；数据分域：列表、筛选、新增/修改、启停；类目：树、新增/修改、换上级、启停；业务分类：层级树、关联数据分域、启用中不可改、启停级联、详情；数据元与代码表：类目树过滤、列表、新增/修改、启停、代码字典与代码映射、规则关联、资产关联、引用标准；标准登记：四类标准的页签、检索、登记/修改、详情与引用它的数据元和模型；逻辑模型：类目树过滤、列表、新增/修改、启停、详情与模型字段的维护、业务分类与标准详情里的反向引用；发布模型：把模型作为一张表建进 Doris 数据源，五个状态、执行后的列核对、只读的核对与不重发的重试）；各实体的删除是逻辑删除加引用保护；管理员主流程与成员权限边界有真实浏览器套件 `apps/web/e2e/modeling.spec.ts`），已知限制与未验证边界（下拉选项只取前 100 条、由物化表反向生成模型与「从已有表选字段」延后、业务分类详情的「资产」页签属于数据治理域、附件上传待文件存储接入）见 owner doc 的「限制与未验证边界」；已裁定的边界（隐藏菜单不建入口、标准代码表并入数据元页面、导入导出端点不迁等）见 owner doc |
| 元数据采集与结构化元数据（M7-WI29） | 已支持但有已知限制 | `docs/design/metadata-management.md` | `docs/references/qdata-1.6.11/capabilities/quality-governance.md` | 采集任务：列表、新增与修改抽屉（数据源取当前项目可发现的候选）、详情、立即采集（进程内异步，逐库比对表与字段并推进版本、写版本日志）；采集实例：列表、逐条日志、重启遗留行落定为已中断；最新元数据：库筛选、名称与状态筛选、定版与取消定版、手工登记与处理抽屉、详情（基本信息、字段列表与关联数据元、版本记录）；定版元数据：只读列表与详情。管理员主流程（采集 → 立即采集 → 最新与定版元数据）与操作员的候选数据源边界有真实浏览器套件 `apps/web/e2e/governance.spec.ts`。已知限制与未验证边界见 owner doc（来源系统、敏感等级、调度、删除与日志文件下载不在本批） |
| 资产目录、数据查询与血缘（M7-WI29、M7-WI28） | 已支持但有已知限制 | `docs/design/asset-management.md` | `docs/references/qdata-1.6.11/capabilities/quality-governance.md` | 资产地图：从当前项目可发现的表批量登记表类型资产（字段快照与行数）、列表与详情（概览、字段、预览、质量四个页签）；数据查询页：数据源 → 库 → 表 → 字段树、多行文本框、经只读查询入口执行、结果分页与 CSV 导出；血缘：`lineage_edge` 存储、登记契约（服务接口）与一跳上下游查询，页签随 M5 的第一个来源接入。管理员主流程（注册 → 预览 → 数据查询 → 质量页签）有真实浏览器套件 `apps/web/e2e/governance.spec.ts`。已知限制见 owner doc（其余六种资产类型、导入导出、删除、敏感脱敏不在本批） |
| 质量任务（M7-WI27） | 已支持但有已知限制 | `docs/design/quality-management.md` | `docs/references/qdata-1.6.11/capabilities/quality-governance.md` | 质量任务：列表、两步向导（基本信息与稽查对象、七类评测规则各自的表单）、详情、执行一次（进程内异步、单飞、重启遗留行落定为已中断）；质量任务日志：列表、每条规则的核对结果、问题数据（分页、备注、忽略）、抽查（失败行与通过行）；资产详情的质量页签。管理员主流程（两类规则的向导 → 执行 → 日志 → 问题数据与抽查）有真实浏览器套件 `apps/web/e2e/governance.spec.ts`。已知限制见 owner doc（调度、删除、问题数据修复、评分不在本批） |
| 质量明细与血缘的 PostgreSQL 替代（M7-WI28） | 已验证原型 | `docs/analysis/2026-12-18-1500-quality-detail-and-lineage-postgres-prototype.md` | `docs/architecture/system-architecture.md` | 在隔离 PostgreSQL 上验证 `dpp_evaluate_error_data`（JSONB 行数据、按核对记录分页，一次运行 10 万行）与 `lineage_edge`（唯一约束，1 万条边，一跳与带深度上限的多跳查询）的表形状、访问路径与耗时；两张表的形状登记在迁移 `db/migration/020-lineage-edge.sql` 与 `db/migration/022-quality-execution.sql` |
| 其余 qData 能力 | 未迁移 | `docs/requirements/qdata-capability-preservation.md` | `docs/requirements/qdata-capability-preservation.md`（迁移矩阵） | 批集成与调度、数据服务、智能问数等，以及治理域里本批不迁的部分（数据发现、分类分级、脱敏、资产稽查、非表资产、导入导出、调度与删除入口）；SeaTunnel、AgentScope 以及面向同步的 Doris 写入链路尚未接入（建模物化的建表链路已接入），实施顺序见 `docs/roadmaps/qdata-migration-roadmap.md` |

## 维护规则

在一项功能首次可用、或其支持状态发生变化的那次变更中更新本表；行为细节更新对应的 owner doc，不写进本表。本表不是待办清单：尚未开始的功能只在“其余 qData 能力”一行汇总，工作项一律以路线图为准。
