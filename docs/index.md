# w-data 文档索引

## 职责

本 `docs/` 目录是 w-data 的长期记忆与路由面。

- 做任何工作流、需求、设计或实现变更之前先读这里
- 优先读能回答当前问题的最小文件
- 持久的结论落在文件里，不只留在对话中

## Routing Authority

- `docs/index.md`（本文件）负责导航与目录职责
- `AGENTS.md` 负责代理工作流规则与任务路由
- `docs/design/` 与 `docs/architecture/` 负责稳定的项目基线

## Read This First

| 需要做什么 | 读什么 |
| --- | --- |
| 了解强制性的 AI 上下文 | `docs/context/README.md` → `docs/context/project-context.md`、`docs/context/ai-autonomy-policy.md`、`docs/context/codebase-map.md` |
| 了解项目目标与产品形态 | `docs/architecture/project-vision.md` → `docs/design/app-overview.md` |
| 了解产品基线、当前范围与约束 | `docs/requirements/README.md` → `docs/requirements/product-baseline.md`、`docs/requirements/product-scope.md` |
| 了解当前应用层基线 | `docs/design/README.md` → `docs/design/app-overview.md`、`docs/design/feature-inventory.md`；领域归属规则见 `docs/design/domain-design-guidelines.md` |
| 了解当前技术基线 | `docs/architecture/README.md` → `docs/architecture/system-baseline.md`、`docs/architecture/module-boundaries.md` |
| 构建、运行或部署 | `docs/guides/runtime-environment.md` |
| 了解项目、数据源或底座的行为 | `docs/design/project-management.md`、`docs/design/datasource-management.md`、`docs/design/continew-foundation.md`；角色与权限见 `docs/design/roles-and-permissions.md` |
| 了解 qData 能力保留需求 | `docs/requirements/qdata-capability-preservation.md` |
| 查 qData 对照清单与组件盘点 | `docs/references/README.md` → `docs/references/qdata-1.6.9/README.md`、`docs/references/qdata-component-inventory.md` |
| 了解目标架构与架构图 | `docs/architecture/system-architecture.md`、`docs/architecture/system-architecture-diagram.md` |
| 查实验与调研记录 | `docs/analysis/README.md`；隔离实验的脚本与证据见 `/experiments/ds-project-link/README.md`、`/experiments/ds-zeta-observability/README.md` |
| 选择下一步工作 | `docs/roadmaps/README.md` → `docs/roadmaps/onboarding-roadmap.md`、`docs/roadmaps/qdata-migration-roadmap.md` + `docs/guides/roadmap-authoring.md` |
| 查日志与验证基线 | `docs/logs/index.md` |
| 知道文档放在哪里、如何命名 | `docs/guides/doc-organization.md` |
| 在写代码前路由任务 | `AGENTS.md` 的 Task Routing → `docs/skills/README.md` + 对应的 owner doc |
| 阅读实现就绪的需求 | `docs/requirements/README.md` |
| 启动或评审一个非平凡的实现 | `docs/guides/plan-authoring-and-execution.md` + 活跃计划（`docs/plans/README.md`） |
| 运行路线图 → 目标导向 → 已接受计划交付的循环 | `docs/guides/roadmap-goal-execution.md` |
| 跟随默认开发工作流 | `docs/guides/application-development-workflow.md`；全部指南的索引见 `docs/guides/README.md` |
| 查编码约定 | `docs/guides/coding-conventions.md` |
| 变更落地后核对要更新哪些文档 | `docs/guides/doc-maintenance-checklist.md` |
| 记录需求澄清讨论 | `docs/guides/discussion-writing.md` |
| 处理原始外部输入 | `docs/guides/input-processing.md`（原始材料在 `docs/input/`，现有 `docs/input/project-scan.md`） |
| 记录手工 / 探索性测试 | `docs/guides/testing-writing.md` |
| 运行审计或评审 | `docs/guides/audit-execution.md` + `docs/skills/common/` 中对应的提示词；审计记录的存放规则见 `docs/audits/README.md` |
| 非平凡变更的交接预检 | `docs/guides/change-handoff-checklist.md` |
| 澄清模糊需求 | `.agents/skills/nop-grillme/SKILL.md` |
| 查看取舍或进行中的调查 | `docs/analysis/README.md` |
| 查最近的实现历史 | `docs/logs/index.md` |
| 查过去隐蔽的回归 | `docs/bugs/README.md`（写法见 `docs/guides/bug-fix-writing.md`） |
| 查持久经验 | `docs/lessons/README.md` |
| 提炼一条持久经验 | `docs/guides/lesson-writing.md` |

## Recommended Default Path

1. `docs/context/`
2. 选择工作时读 `docs/roadmaps/`
3. `docs/requirements/` → `docs/design/` / `docs/architecture/`
4. 路由任务并选择候选技能
5. 触发计划条件时进入 `docs/plans/<roadmap-slug>/`
6. 独立执行 → 独立闭环审计
7. `docs/logs/`，需要时 `docs/bugs/`

## Directory Roles

现行目录：

- `docs/context/` - 强制性的 AI 上下文与自主度规则
- `docs/guides/` - 操作方法指南（规范性）
- `docs/roadmaps/` - 路线图：里程碑与工作项状态面
- `docs/plans/` - 执行计划，按路线图分子目录，带闭环标准
- `docs/requirements/` - 梳理后的实现就绪需求
- `docs/design/` - 稳定的应用层 owner doc
- `docs/architecture/` - 稳定的技术 owner doc
- `docs/analysis/` - 调研、取舍与验证记录
- `docs/references/` - 稳定的查询材料（qData 1.6.9 源码对照清单与组件盘点），不是规则
- `docs/logs/` - 按日编写的开发日志与验证基线
- `docs/skills/common/` - 可复用的审查与设计方法提示词
- `docs/assets/` - 架构图源文件与合成数据的验证截图
- `docs/input/` - 原始输入材料
- `docs/lessons/` - 编号的持久经验记录
- `docs/testing/` - 手工 / 探索性测试与探针执行的验证记录（按年分目录）
- `docs/bugs/` - 回归与根因记录，按问题身份引用
- `docs/audits/` - 目前只有说明文件，尚无记录

按需创建（见 `docs/guides/doc-organization.md`，首次有真实内容时才创建）：`docs/discussions/`、`docs/retrospectives/`、`docs/examples/`、`docs/archive/`。

## Core Principle

用文件承载持久事实：需求记录要构建什么；设计与架构记录必须保持成立的内容；路线图记录还剩什么；计划记录一个切片如何闭环；审计记录结论如何被质疑；日志、测试与缺陷记录保存证据与记忆。

## Naming Rule

稳定的 owner doc 使用稳定名称；时效性记录使用带日期的名称，见 `docs/guides/doc-organization.md`。
