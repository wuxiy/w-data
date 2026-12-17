# AI Autonomy Policy

## Purpose

This file defines when AI agents may proceed without asking and when they must stop for human input.

Keep it short and project-specific. Update it whenever the team wants AI to take more or less initiative.

AI may make this file stricter by marking work more constrained, but AI must not loosen protected areas, change `ask-first`/`blocked`/`research-only` work to `implement`, or remove blockers without explicit human confirmation or owner-doc evidence marked as human-approved.

AI-authored or AI-modified docs, including owner docs, cannot be used as evidence to loosen autonomy, clear blockers, mark docs fresh, or downgrade protected areas unless a human explicitly approves that evidence.

## Autonomy Levels

Use these labels on backlog/roadmap work items (they are per-item, not a global field in `project-context.md`):

- `implement` - AI may implement after reading the listed requirement, owner doc, and verification commands.
- `plan-first` - AI may draft or update the plan, but implementation waits for plan audit and any protected-area approval required by the table below.
- `ask-first` - AI must ask before changing code or user-visible behavior.
- `research-only` - AI may inspect, summarize, and propose options, but must not modify product behavior.
- `blocked` - AI must not proceed until the blocker is resolved in files or by human confirmation.

The default level is `implement` for work items with no explicit label. The default is gated by documentation freshness (`project-context.md`) and the Protected Areas below. A human may tighten the project default by editing this file; AI may tighten (never loosen) it based on evidence.

## Reviewer Availability

Set one value for the copied project:

- Reviewer availability: `subagent`（宿主无法派发独立子代理时按 `none` 处理）

If this value is still a placeholder, treat reviewer availability as `none` and treat protected-area or high-risk plans as blocked until human/subagent review is configured.

Rules:

- `human` or `subagent` - use that reviewer for required plan and closure audits.
- `none` - cold replay may be used only for non-protected, non-high-risk plans. Cold replay is not a second reviewer; it is a documented self-check performed after implementation context is set aside.
- Protected areas, unresolved product risk, or source-of-truth conflicts still require human/subagent review or must remain blocked.
- A feature batch uses the reviewer once per batch: one time-boxed draft review when the batch touches a protected area, and one closure audit for every batch (`plan-authoring-and-execution.md`, Feature Batches). A batch outside every protected area may skip the draft review; the closure audit is not skipped.

## AI May Proceed Without Asking When

- the work item is marked `implement` (or has no label and defaults to `implement`) or the user directly requests a local low-risk change
- a requirement or owner doc describes the work's intended behavior with concrete acceptance criteria
- for backlog-selected work, the backlog row is `ready`, has no stale links, and does not require a missing plan
- verification commands in `docs/context/project-context.md` are real commands, not placeholders
- protected-area placeholders in this file have been replaced with real entries or explicit `none`
- documentation freshness in `docs/context/project-context.md` is `fresh`, or the active slice has explicitly verified fresh requirement, owner doc, codebase-map route, and touched code area
- the task does not touch a protected area below
- open questions are explicitly non-blocking

## AI Must Ask Or Stop Before

- changing product scope when the requirement or owner doc is ambiguous
- changing database/model shape, data deletion, payment, auth, permission, deployment, or external integration behavior without an owner doc and test strategy
- inventing behavior for an external system that is not described in committed integration docs or tests
- skipping required verification because commands are missing, broken, or too slow
- closing a plan whose audit, verification, docs, or checklist evidence is missing
- proceeding when live code and owner docs conflict and resolving the conflict would change user-visible behavior or public contracts
- loosening autonomy labels, protected-area rules, or blockers without human confirmation or human-approved owner-doc evidence
- proceeding with implementation when documentation freshness is `stale`, `unknown`, or `partially stale` for the active slice; first perform baseline research or a plan-first alignment slice

## Protected Areas

> 本表经项目所有者确认。对任何存疑项按更严格一档执行；放宽任何条目，或把 `plan-first` / `ask first` 改为更宽松的级别，都需要新的人工确认。

If this table still contains placeholders, AI must treat payment, auth/permissions, data deletion, database/model shape, deployment, and external integrations as `ask-first` or `blocked` until the table is replaced with real entries or explicit `none`.

| Area | Rule | Required Evidence |
| --- | --- | --- |
| 跨应用身份与租户校验、项目角色与权限（`IdentityFilter`、`IdentityClient`、`ProjectAccess`、`ProjectRoleService`、Admin 身份覆盖层） | plan-first | `docs/design/project-management.md` + 后端权限回归 + 真实 Admin 会话验证 |
| 数据删除（项目 / 数据源删除、DolphinScheduler 远端项目删除） | ask first | owner doc + 隔离库迁移与备份恢复演练 + 测试 |
| 数据库 / 模型形状（`/services/wdata-server/src/main/resources/db/migration/` 下的 SQL、`/services/wdata-server/src/main/resources/db/changelog.xml`、Admin 覆盖层 changelog） | plan-first | owner doc + 隔离 PostgreSQL 迁移回归 |
| 凭据与密钥（主密钥加密、DS 令牌、允许连接主机名单、补丁与日志中的明文凭据） | ask first | owner doc + 凭据不泄露测试 + 日志检查 |
| 外部集成（DolphinScheduler 项目客户端与适配器、数据源连接器，以及尚未接入的 SeaTunnel / Doris / AgentScope） | plan-first | 集成契约 owner doc + 真实隔离实例契约测试 + 未知结果 / 重复请求故障测试 |
| 部署与上游基线（Admin 固定提交、补丁集、`/scripts/prepare-continew-admin.sh`、qData 基线提交） | ask first | 干净目录重放构建证据 + 上游差异说明 |
| payment | none | 本项目无支付能力 |

Protected-area rule meanings:

- `ask first` - human approval is required before planning or implementation.
- `plan-first` - AI may draft the plan, but implementation requires plan audit plus the required evidence in the table. If reviewer availability is `none`, implementation stays blocked. For a feature batch, the plan audit is one time-boxed draft review and the required evidence is produced inside the batch, before its closure audit.
- `research-only` or `blocked` - AI may not change product behavior.

## Next-Work Selection Rule

If the user asks AI to continue work without naming a task:

1. List the roadmaps in `docs/roadmaps/README.md`, then read each one's work-item
   checkboxes in roadmap order.
2. Take the **first unchecked work item** in the roadmap the user names (or, when
   none is named, the roadmap whose scope best matches the request). Roadmap order
   is the priority; there is no separate priority field.
3. Before implementing it, re-check planning triggers. `Plan: none` does not waive
   the plan guide.
4. If every work item is blocked by an unmet dependency or an open decision,
   summarize the blocker per item and ask for a decision instead of inventing work.

Selection precedence: feature batches before ledgers. Adjacent unchecked
feature work items of one domain are selected together as one feature batch
(`plan-authoring-and-execution.md`, Feature Batches). While a domain still has
unchecked feature work items, its ledger work item is not selected; the ledger
is generated after the domain's features are complete and settled in that
domain's optimization stage.

Roadmaps carry no autonomy or blocker columns — checkboxes, `deps:` annotations on
work items, and active plans under `docs/plans/<slug>/` are the only status inputs.
Direct user requests for local low-risk edits need no roadmap row, but must still
satisfy the no-plan path and verification rules.
