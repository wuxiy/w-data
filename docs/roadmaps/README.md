# 路线图

## 职责

路线图是里程碑索引与工作项状态面——owner doc 与计划之间的规划层。格式与规则见 `docs/guides/roadmap-authoring.md`。

- 一个工作项已完成，当且仅当它的复选框为 `[x]`（闭环审计通过）
- 进行中的工作从 `docs/plans/<roadmap-slug>/` 下的活跃计划读取，从不在本目录的某个字段读取
- 尚不值得立为路线图工作项的候选工作，写成未勾选的工作项或讨论记录——本目录不是停车场

## 现行路线图

| 路线图 | 范围 |
| --- | --- |
| [onboarding-roadmap.md](onboarding-roadmap.md) | AGE 接入期的工作项：项目扫描、强制上下文、架构与产品侧基线、旧文档迁移、入口路由与首个验证基线 |
| [qdata-migration-roadmap.md](qdata-migration-roadmap.md) | qData 迁移的主路线图：从 ContiNew 管理底座起步，经 qData 基线与台账、项目权限与调度项目、数据源，到批集成与调度、建模与数仓、质量治理与资产、数据服务、智能问数的分阶段交付 |

## 计划目录

计划按路线图分子目录存放：

- `docs/plans/onboarding/` 已在使用，存放接入期路线图的计划
- `docs/plans/qdata-migration/` 在首个迁移计划落地时创建（Git 不跟踪空目录，不预先创建）

新增路线图时，在上表加一行，并按 `docs/guides/roadmap-authoring.md` 为它建立计划子目录。
