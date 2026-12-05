# Development Log - 2026-12-06

### 2026-12-06

- Repeat: M1-WI3 的闭环审计发现计划的文档同步有遗漏——两份不在计划 Targets 内的 owner doc（`docs/design/app-overview.md` 的“集成点”、`docs/design/project-management.md` 的“与 qData 的已知差异及未完成项”第 7 条）仍把“连接 URL 携带访问令牌”写成当前基线，与交付内容矛盾；返修已补（`docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md` Phase 4 的返修条目）。记录评估：交付改变了某项行为，却只按计划的 Targets 更新文档、没有检索其他仍描述旧行为的文档——这一模式首次出现，暂不提升为 lesson；再次出现则按 Hard Rule 9 提升为 lesson。
- AI decision: 删除 `docs/design/project-management.md` 中“开发代理曾记录 WebSocket EPIPE”一句——它是一次性的历史观察，已记录在 `docs/logs/2026/12-03.md`，成因无人调查，本轮回归与审计复跑的输出里都没有再出现，不作为当前基线保留。
