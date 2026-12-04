# 产品范围

## 职责

本文件描述 w-data 的当前范围与约束：产品是什么、面向谁、已交付的范围在哪里查看、哪些事项延后、如何判断阶段成功。它不维护工作项清单，也不重复稳定的应用行为。

## 产品概述

w-data 是个人研究用的数据平台：以 ContiNew Admin 为底座，参照 qData 开源版 1.6.9 的固定提交逐步迁移数据平台能力，每个业务域从页面到接口、持久化与权限纵向交付。它不是完整的数据中台。长期目标见 `docs/architecture/project-vision.md`，qData 能力的保留原则见 `docs/requirements/qdata-capability-preservation.md`。

## 用户

个人研究者：在单机或受控隔离的研究环境中使用，同时是平台的开发者与决策人。当前不是多团队协作或生产部署形态。

## 当前范围

- 已交付能力及其已知限制以 `docs/design/feature-inventory.md` 为准，本文件不重复清单。
- 未完成的范围只指向 `docs/roadmaps/qdata-migration-roadmap.md`；本文件不维护任何工作项或进度。

## 延后范围

延后的能力（批集成与调度、建模与数仓、质量治理与资产、数据服务、智能问数）同样只由 `docs/roadmaps/qdata-migration-roadmap.md` 的对应里程碑承载。下列事项尚未决定，逐条清单见 `docs/architecture/system-architecture.md` §10，本文件不代为决定：

- AgentScope 的语言、模型提供方，以及是否允许向外部模型发送数据
- DolphinScheduler、SeaTunnel、Doris 等组件的实施版本，以及接入的源库与数据范围
- 跨应用身份 / 权限方案与 Worker 隔离程度
- 原 qData 的 MongoDB、Neo4j 等组件的替代方案

## MVP 边界

项目没有单独定义的 MVP 边界：交付边界即路线图的阶段，AI 不得自行发明 MVP。

## 成功度量

项目不另立量化指标。成功以 `docs/roadmaps/qdata-migration-roadmap.md` 各里程碑的证据门槛衡量：阶段的通过门槛与未通过时的处理见 `docs/architecture/system-architecture.md` §8，qData 能力的对照与验收方法见 `docs/requirements/qdata-capability-preservation.md`。验收必须使用固定版本、可复现的测试数据与实际组件；占位、演示或模拟接口的结果不算通过。

## 约束

- 固定上游基线：以 ContiNew Admin 固定提交及其可重放补丁、qData 固定提交为基线，不直接修改 w-continew 工作区。
- 许可与标识：保留 qData 与 ContiNew 的许可与标识声明，见[第三方声明](../../THIRD_PARTY_NOTICES.md)；个人研究用途不自动代替对具体使用条件的核实。
- 隔离测试：测试与实验只使用隔离的数据库、容器与合成数据，不修改外部工作区、既有容器或真实业务源。
- 现阶段不新增消息队列。
- 单机研究形态：当前不是高可用或生产部署形态，不承诺端到端 exactly-once。

## 维护规则

本文件只拥有当前范围与约束。稳定的应用行为见 `docs/design/app-overview.md`，实施顺序写在路线图与计划中。范围或约束发生变化时，在同一变更中更新本文件。
