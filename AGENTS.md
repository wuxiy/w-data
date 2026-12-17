# AGENTS.md

## Project Intent

`w-data` uses a lightweight Attractor-Guided Engineering workflow: the repo is the source of truth, chat is a temporary working surface, and every non-trivial change flows through owner docs → roadmap → plan → independent execution → independent audit.

`w-data` is a personal-research data platform. A fixed ContiNew Admin upstream commit plus replayable patches provide identity, tenants, menus, and roles; the `services/wdata-server` business service and the `apps/web` React workbench carry the migrated business slices; fixed qData 1.6.11 is the functional comparison baseline, with classification and migration claims subject to their recorded evidence.

## Documentation Map

| Path | Owns |
| --- | --- |
| `docs/index.md` | top-level docs router |
| `docs/context/` | `project-context.md` identity, stack, real verification commands · `codebase-map.md` entry points, change routing, fragile files · `ai-autonomy-policy.md` autonomy levels, protected areas |
| `docs/guides/` | all how-to guides (normative, current-tense) |
| `docs/roadmaps/` + `docs/plans/<roadmap-slug>/` | milestones + work-item checkboxes and feature batches · execution plans isolated per roadmap |
| `docs/requirements/` · `docs/design/` · `docs/architecture/` | implementation-ready requirement synthesis · owner docs: app-layer behavior baseline · technical structure baseline |
| `docs/audits/` · `docs/analysis/` · `docs/lessons/` · `docs/bugs/` · `docs/logs/{year}/` | stored audit records (non-trivial only) · investigations, tradeoffs, rejected directions · numbered durable lessons · regression and root-cause notes · append-only daily dev log |
| `docs/skills/common/` · `.agents/skills/` | reusable method/audit prompts · operational skills (nop-git, nop-grillme) |
| `docs/references/` | qData comparison lists and component inventory — stable lookup material, not rules |
| `docs/assets/` | architecture diagram sources and verification screenshots |
| `docs/input/` | raw input material |
| on-demand: `docs/discussions/`, `docs/testing/`, `docs/retrospectives/`, `docs/examples/`, `docs/archive/` | created only when first real content exists (`docs/guides/doc-organization.md`) |

## Task Routing

Classify the task before acting; then read the matching guide/owner doc first:

| You are about to... | Read first |
| --- | --- |
| place or name any document | `docs/guides/doc-organization.md` |
| plan or choose the next work | `docs/guides/roadmap-authoring.md` + the roadmap |
| coordinate roadmap/goal execution / accepted-plan delivery | `docs/guides/roadmap-goal-execution.md` |
| write/execute/review/close a plan or feature batch | `docs/guides/plan-authoring-and-execution.md` |
| run any audit or review | `docs/guides/audit-execution.md` + `docs/skills/README.md` |
| hand off a non-trivial change | `docs/guides/change-handoff-checklist.md` |
| clarify a fuzzy requirement | `.agents/skills/nop-grillme/SKILL.md` |
| commit, rebase, search history, cross-repo fixes (upstream/downstream) | `.agents/skills/nop-git/SKILL.md` |
| process raw input into requirement candidates · synthesize requirements | `docs/guides/input-processing.md` · `docs/guides/requirements-synthesis.md` |
| fix a non-obvious bug | `docs/guides/bug-fix-writing.md` |
| distill a durable lesson | `docs/guides/lesson-writing.md` |
| write a dated record: log · manual/exploratory testing · discussion | `docs/guides/log-writing.md` · `docs/guides/testing-writing.md` · `docs/guides/discussion-writing.md` |
| check which docs to update after a change | `docs/guides/doc-maintenance-checklist.md` |
| look up coding conventions · follow the default workflow | `docs/guides/coding-conventions.md` · `docs/guides/application-development-workflow.md` |
| build, run, or deploy the Admin identity service, business service, workbench, or DS project link | `docs/guides/runtime-environment.md` |
| work inside `apps/web` | `apps/web/AGENTS.md` + `docs/design/app-overview.md` |
| change project / datasource / DS link behavior | `docs/design/project-management.md` · `docs/design/datasource-management.md` + `docs/architecture/integration-and-transaction-patterns.md` |
| change Admin patches or the overlay | `docs/design/continew-foundation.md` + `docs/architecture/module-boundaries.md` |
| claim that a qData capability is migrated | `docs/requirements/qdata-capability-preservation.md` + `docs/references/qdata-1.6.11/README.md` |
| run or extend the isolated DS / SeaTunnel experiments | `experiments/ds-project-link/README.md` · `experiments/ds-zeta-observability/README.md` + `docs/analysis/2026-12-02-1000-ds-zeta-observability-validation.md` |
| choose verification commands or record a verification baseline | `docs/context/project-context.md` + `docs/guides/doc-maintenance-checklist.md` |

## Hard Rules

1. **File-in, file-out.** Important inputs and outputs live in files, never only in chat.
2. **Route before code.** No jump from feature request to code while scope is unclear; ambiguity first becomes a requirement/discussion file.
3. **Plan when the triggers apply** (contract/data/auth/integration/deployment surfaces, multi-module, multi-session, >5 files, ~200+ lines, staged risk). Plans run 2–6 phases, one result surface; a work item belongs to exactly one plan or feature batch — split the work item instead of spreading it. A feature batch is a one-page plan that closes the adjacent feature work items of one domain as ordered slices; its draft review is risk-triggered (one time-boxed review when it touches a protected area, `review: skipped` only outside every protected area) — see Feature Batches in `docs/guides/plan-authoring-and-execution.md`.
4. **Independence.** A plan is independently reviewed, executed by an independent subagent, and closure-audited by a different auditor (also distinct from the draft reviewer). A feature batch keeps independence at batch level: one executor runs the whole batch and one independent auditor closes it (distinct from the executor, and from the reviewer when there is one); a slice self-check is the executor's own evidence, never an acceptance. Record actual actors in the plan; `node tools/plan-status.mjs --check <plan>` checks receipt pairing/declared independence, not identity authentication. Accepted-plan delivery follows the workflow guide.
5. **Normative docs stay current-tense.** No changelogs, dated sections, or history narration in architecture/design/context/requirements/guides/skills — history goes to `docs/logs/` (enforced by `tools/check-doc-timeliness.mjs` when present).
6. **One fact, one surface.** Work-item status lives only in roadmap checkboxes; plan status only in plan frontmatter; no parallel status ledgers.
7. **Log after significant changes**, and update the owning doc in the same change — or record why no update was needed. A feature batch logs once per batch and updates its owner-doc sections with its slices; slice progress stays in the batch sheet. File = `docs/logs/{year}/{month}-{day}.md` for mainline work; work delivered under a roadmap in its own worktree or branch writes `docs/logs/{year}/{month}-{day}-{roadmap-slug}.md` instead (parallel-worktree rule, `docs/guides/log-writing.md`). Reverse chronological, append-only.
8. **Verification is real.** Commands come from `docs/context/project-context.md`; nothing is reported green that was not run; scoped passes are labeled as scoped; placeholders must be filled before any success claim. A slice self-check never substitutes for its batch's end-of-batch verification.
9. **Lessons promote**: a repeated error pattern goes lesson → reusable prompt (`docs/skills/`) → check script when it keeps recurring.
10. **Archive is a human decision.** AI never moves files into `docs/archive/`; when a referenced file is missing, check the archive before concluding it does not exist.
11. **Task-document tools.** Read/edit roadmap and plan content through built-in Read/Edit/Write-class tools and their conflict feedback; the workflow guide owns the completion/next-selection procedure.
12. **Isolation is absolute.** Tests and experiments use only isolated databases / schemas / containers and synthetic data; never modify the w-continew workspace, existing containers on the servers, or real business sources. Credentials are injected only through the environment and are never written to the repository, logs, plans, or experiment evidence.
13. **No migration claim without evidence.** A qData capability counts as migrated only when the capability list required by `docs/requirements/qdata-capability-preservation.md` points to its implementation and to a test that ran; the item-by-item ledgers are generated after a domain's features are complete and settled in that domain's optimization stage. Placeholder, demo, or mocked-API results do not count.
14. **Project owner docs are written in Chinese.** Template guides keep their original wording, and this file keeps its English section titles because the guides reference them by title.

## Read This First

1. `docs/context/project-context.md`
2. `docs/context/ai-autonomy-policy.md`
3. the active requirement / owner doc and the guide for the task, routed via `docs/index.md` and the table above
4. `apps/web/AGENTS.md` before changing anything under `apps/web`
5. `docs/roadmaps/README.md` and the relevant roadmap when choosing work

## Verification Baseline

Do not assume example commands are valid. Use the real commands in `docs/context/project-context.md`; if blank or placeholder, stop and fill them before reporting any verification result.

Document hygiene (run at the repo root before reporting a documentation change as done):

- `node tools/check-doc-timeliness.mjs` — normative docs carry no history
- `node tools/check-doc-references.mjs` — local links and backticked paths resolve; add portal files outside the default roots through `AGE_ACTIVE_DOC_FILES`
- `node tools/check-docs-garbled.mjs --blocking` — encoding check over the docs Git tracks (stage new docs so they are included); likely-garbled documents fail the command

Toolchain: backend commands for `services/wdata-server` need JDK 17 or newer; building the Admin identity service (its Checkstyle gate) needs JDK 21 or newer; the frontend pnpm version must equal the `packageManager` field of `apps/web` (confirm with `pnpm --version` inside `apps/web`). Details are in `docs/context/project-context.md`.
