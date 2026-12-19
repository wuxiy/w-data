# Domain Design Guidelines

## Purpose

本文件定义 w-data 项目级的领域设计归属规则：哪个业务域由哪份设计文档负责，跨域问题如何归属。通用的产品设计规则属于相应的需求与设计文档；本文件只记录本项目的归属图与本地解释。

## When To Use This File

当一个概念发生变化，而读者需要知道“该改哪份设计文档”时使用本文件。它只回答归属，不复述各业务域的规则。

## Domain Ownership Map

| 业务域 | Owner Doc | 负责的内容 |
| --- | --- | --- |
| 项目与访问 | `docs/design/project-management.md` | 项目、成员、项目角色与授权规则、DolphinScheduler 项目关联的行为 |
| 数据连接与发现 | `docs/design/datasource-management.md` | 数据连接的登记、凭据、分配、连接测试与元数据发现的行为 |
| 数据建模与标准 | `docs/design/modeling-management.md` | 数仓分层、主题规划、数据分域、业务分类、类目、数据元与代码表、规则 / 资产关联、标准登记、逻辑模型与模型字段、Doris 物化的行为 |
| 元数据治理 | `docs/design/metadata-management.md` | 采集任务、采集范围、采集实例与实例日志、库登记，以及结构化元数据（最新 / 定版、详情、手工登记）的行为 |
| 资产目录 | `docs/design/asset-management.md` | 表类型资产的注册、目录、详情、字段快照、数据预览、数据查询与血缘存储的行为 |
| 质量任务 | `docs/design/quality-management.md` | 质量任务的稽查对象与评测规则、执行、日志、问题数据与抽查的行为 |
| ContiNew 基础管理与底座适配 | `docs/design/continew-foundation.md` | 基础管理菜单的已接入范围，以及补丁与覆盖层带来的适配约束 |

`docs/design/app-overview.md`（应用总览）、`docs/design/feature-inventory.md`（功能清单）与 `docs/design/roles-and-permissions.md`（角色模型）是跨域文档：它们只做总览、状态汇总与路由，不拥有任何单一业务域的行为规则。

## Cross-Domain Attribution

- 项目权限是各业务域共同的授权前置条件，其规则只由 `docs/design/project-management.md` 定义，其他文档引用而不复制。
- `docs/design/roles-and-permissions.md` 是跨域的角色模型总览，按平台角色、项目角色、数据源权限、建模记录访问与治理记录访问汇总授权规则；行为的细节与例外以 `docs/design/project-management.md`、`docs/design/datasource-management.md`、`docs/design/modeling-management.md` 与三份治理域文档为准，不一致时修正总览。
- 数据连接引用项目（分配、按项目发现），但不定义项目规则；项目的删除保护引用数据源的分配事实。数据建模使用数据源时（资产关联选表选字段、物化）请求携带当前项目并经数据源域的公开服务面判定，不直接读写数据源域的表；治理域读目标数据源时（采集、登记资产与预览、数据查询、质量核对与抽查）走同一条规则。跨域引用的规则分别写在各自的 owner doc 中，互相链接。
- 跨域的技术实现（事务边界、未知结果对账、响应约定）归 `docs/architecture/`，设计文档只描述业务结果。
- 持久化的权限字典与状态码含义的事实源是 `/services/wdata-server/src/main/resources/db/migration/` 下的 SQL，设计文档不把它们复述成散文。
- 尚未迁移的业务域（批集成与调度、数据服务、智能问数等，以及治理域里不迁的部分——数据发现、分类分级、脱敏、资产稽查、非表资产、导入导出、调度与删除入口）没有设计文档；它们的需求基线在 `docs/requirements/qdata-capability-preservation.md`。
- 实施顺序属于 `docs/roadmaps/qdata-migration-roadmap.md`，不属于设计文档。

## Writing Rules

- 分清终端用户的操作、管理员的操作与系统自动执行的操作。
- 即使实现按小切片推进，行为定义也保持正式，不写成一次性的演示语义。
- 持久化字段集合、状态码与字典值由项目的契约 / 模型事实源拥有，不在此复述为散文。
- 实施顺序写在 `docs/roadmaps/` 或 `docs/plans/`，不写在领域设计文档中。

## Update Rule

只有领域归属映射或本地解释发生变化时才更新本文件。如果只是单个功能的行为发生变化，更新拥有它的设计文档。
