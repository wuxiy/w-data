# Project Vision

## Purpose

定义 `w-data` 的长期产品与工程目标、必须保持成立的约束、明确的非目标，以及必须由人工决策的事项边界。本文件保持稳定与高层：排期属于 `docs/roadmaps/`，需求与当前范围属于 `docs/requirements/`，应用界面与行为属于 `docs/design/`。

## Product Goal

以 w-continew 所跟踪的 ContiNew Admin 为底座，参照 qData 开源版 1.6.11（固定提交 `389fd38ba9356273d38a95f09754611a4df77419`）重建数据集成、数据研发、元数据、数据建模、数据质量、数据治理、数据资产、数据服务与 AI 能力。交付方式是按业务域纵向重写：每个域从页面到真实接口、持久化与权限完整落地，未迁移的能力明确标注状态。

## Primary Users

个人研究者：在单机或受控隔离的研究环境中使用，同时是平台的开发者与决策人。

## Constraints That Must Stay True

- qData 的业务语义、菜单、表单、字段与 UX 是对照基线；前端按 ContiNew React 体系重写，引擎替换带来的不等价项必须逐项说明，不得静默丢弃可达能力（`docs/requirements/qdata-capability-preservation.md`）。
- PostgreSQL 是平台业务数据库；DolphinScheduler 统一编排调度；SeaTunnel Zeta 执行数据集成；Doris 存放分析数据；AgentScope 承载 AI 能力；现阶段不新增消息队列。
- w-data 不直接写 Admin 或 DolphinScheduler 的内部表；跨应用、跨库的调用不得伪装成原子事务。
- 固定上游基线（qData、w-continew、ContiNew Admin 提交与补丁集）必须可从干净目录重放，不直接修改外部 w-continew 工作区。
- 保留 qData 与 ContiNew 的许可与标识声明（见[第三方声明](../../THIRD_PARTY_NOTICES.md)）。

## Explicit Non-Goals

- 不以首条链路或首批页面跑通宣称完整替换 qData。
- 不承诺端到端 exactly-once。
- 当前不是高可用或生产部署形态。
- 不静默丢弃 qData 中可达但尚未验证替代方案的能力。

## Milestone Success Criteria

里程碑划分与阶段门槛以 `docs/roadmaps/qdata-migration-roadmap.md` 为准；各迁移阶段的通过门槛与未通过时的处理见 `docs/architecture/system-architecture.md` §8。验收必须使用固定版本、可复现的测试数据与实际组件，假模型与测试替身的结果不代表真实能力。

## Human Decision Points

以下类别必须由人决定，AI 不得自行代决：AgentScope 的语言与模型及数据外发范围、组件版本与硬件预算、跨应用身份与 Worker 隔离程度、接入的源库与敏感数据范围、原 qData 其余组件的替代方案、许可与分发方式。逐条清单见 `docs/architecture/system-architecture.md` §10。
