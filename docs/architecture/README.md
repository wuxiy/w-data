# Architecture Docs Index

## Purpose

`docs/architecture/` 定义 `w-data` 跨功能的稳定技术基线。

应用层功能与业务语义归属 `docs/design/`；跨多个功能模块的技术结构、接口约定与运行不变量归属 `docs/architecture/`。

## Suggested Reading Order

1. `project-vision.md` — 产品与工程长期目标、核心约束与非目标
2. `system-baseline.md` — 当前实际运行形态、技术栈与稳定规则
3. `module-boundaries.md` — 应用外壳、现有领域包边界与测试归属
4. `system-architecture.md` — 目标系统架构、模块契约与任务运行安全边界（详细设计权威）
5. `system-architecture-diagram.md` — 可审阅的系统架构图与边界
6. `api-response-conventions.md` — `wdata-server` 响应封装、状态码与身份头约定
7. `integration-and-transaction-patterns.md` — 外部调度集成、本地优先与事务边界

## Owner-Doc Rules

- 每份文档只负责一个稳定主题，使用当前时态描述现状。
- 实现变更影响既定架构时，在同一变更中更新对应 owner doc。
- 被否决方案、阶段性调研与版本证据归档到 `docs/analysis/`，不混入架构基线。
- 当技术规则服务于具体产品行为时，链接到 `docs/design/` 中对应的应用层 owner doc。

## Precedence Boundary

- `docs/design/` 拥有应用层行为与功能语义。
- `docs/architecture/` 拥有技术结构与跨模块实现规则。
- `system-architecture.md` 对目标模块、接口与任务运行契约是权威；`docs/analysis/2026-12-01-1000-w-data-target-architecture.md` 保存版本证据与迁移细节，两者冲突时以 `system-architecture.md` 为准。
- 持久化与表结构事实以模型和迁移 SQL 文件本身为准。

## Owner Docs

- `README.md` — 架构文档导航、阅读顺序与权威优先级
- `project-vision.md` — 产品愿景、核心约束、非目标与人工决策点入口
- `system-baseline.md` — 当前已实现的技术栈、运行形态与稳定规则
- `module-boundaries.md` — 代码所有权边界、实际包依赖与已知偏离登记
- `system-architecture.md` — 目标架构详细设计权威
- `system-architecture-diagram.md` — 系统架构图与可编辑源文件入口
- `api-response-conventions.md` — 业务服务 HTTP 响应封装、错误状态码与缓存头约定
- `integration-and-transaction-patterns.md` — 外部系统集成、幂等、未知结果对账与事务边界
