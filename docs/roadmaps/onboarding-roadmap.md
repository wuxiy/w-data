---
audit-rounds: 0
---

# w-data Onboarding Roadmap

> Drive the AI to read this project's codebase and fill in the copied AGE template docs based on actual tech stack, entry points, and verification commands. Run after the installer (`install-age.sh` in a clone of the template repository) to personalize the workspace. Format rules: `docs/guides/roadmap-authoring.md`.

## Work Item Status

### M1 — Onboarding

- [x] WI1 Project scan — produce `docs/input/project-scan.md` (stack / entry points / verification commands / toolchain caveats) (Deliverable: `docs/input/project-scan.md`)
- [x] WI2 Fill docs/context/project-context.md (every verification command must be real — no placeholders) (Owner: `docs/context/project-context.md`; deps: WI1)
- [x] WI3 Fill docs/context/ai-autonomy-policy.md (Owner: `docs/context/ai-autonomy-policy.md`; deps: WI1)
- [x] WI4 Fill docs/context/codebase-map.md (Owner: `docs/context/codebase-map.md`; deps: WI1)
- [x] WI5 Fill docs/index.md and verify every project-name placeholder is replaced (Owner: `docs/index.md`; deps: WI2)
- [x] WI6 Fill the architecture owner docs: README / module-boundaries / project-vision / system-baseline / api-response-conventions / integration-and-transaction-patterns (Owner: `docs/architecture/`; deps: WI1, WI2)
- [x] WI7 Fill docs/guides/application-development-workflow.md, docs/roadmaps/README.md, and the design/requirements owner docs (Owner: `docs/guides/application-development-workflow.md`; deps: WI2)
- [x] WI8 Record the first verification baseline in the log and verify docs/logs/{year}/ exists (Owner: `docs/guides/log-writing.md`; deps: WI2; reuse: run verification)
- [x] WI9 Migrate the pre-AGE project docs into the AGE layout and dissolve the parallel status ledgers (`tasks/todo.md`, `docs/qdata-migration-progress.md`) into roadmap checkboxes and `docs/logs/` history (Owner: `docs/index.md`)
- [x] WI10 Prune one-shot scaffold leftovers and wire the document-hygiene pre-commit hook (Owner: `AGENTS.md`)
- [x] WI11 Reconcile the cross-plan leftovers reported by the closure audits: the project-context E2E row (both suites have now run), the runtime guide's pnpm invocation, the AGENTS.md skills-row template phrase, the migration roadmap's dependency-graph caption; record lesson 01 for the garbled-check gate (Owner: `docs/context/project-context.md`; deps: WI8)
- [x] WI12 Apply the owner decisions given after the onboarding review: keep `Documentation freshness` at `partially stale`, confirm the Protected Areas table, register the decoupling work item for the `project` / `scheduler` packages, and run the pre-commit garbled check in blocking mode (Owner: `docs/context/project-context.md`; deps: WI11)

## Current Baseline

- context, architecture, design and requirements owner docs, the routers (docs/index.md, AGENTS.md, README.md) and the migration roadmap are filled and closure-audited; the pre-AGE docs live in the AGE layout and the parallel status ledgers are dissolved
- the first verification baseline is recorded under docs/logs/2026/
- owner decisions are recorded in `docs/logs/2026/12-05.md`: `Documentation freshness` stays `partially stale` and the Protected Areas table is confirmed (see `docs/context/`)

## Framework / Platform Reuse

- the AGE scaffold itself: guides, skills shelves, hygiene tools, pre-commit hook — do not rebuild equivalents
- `node tools/plan-status.mjs` for plan/roadmap structural checks
- the verification commands and toolchain facts already recorded in the pre-AGE slice documents — reuse, re-verify against the live repo, do not restate as new discoveries

## Rules

- plans of this roadmap live under `docs/plans/onboarding/`
- work items that share one result surface and one closure criteria set may share one plan (`docs/guides/roadmap-authoring.md`, Work-Item ↔ Plan Mapping); current mapping: WI9–WI10 → legacy-docs-migration plan; WI1–WI4 and WI6 → age-technical-baseline plan; WI5, WI7, WI8 → age-product-baseline-and-routing plan; WI11 → onboarding-leftovers plan; WI12 → owner-decisions plan
- WI1 creates `docs/input/` with its first real content (the project scan) — on-demand directory rule per `docs/guides/doc-organization.md`
- tick a checkbox only after the delivering plan's closure audit passes
