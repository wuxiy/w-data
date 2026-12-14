# Development Log - 2026-12-14 (qdata-migration)

### 2026-12-14（M4-WI49）

- User decision: 开始 M4-WI49（所有者 2026-12-14：「开始WI49」）。数据源删除在 `docs/context/ai-autonomy-policy.md` 属 ask first，这一句是本项在规划与实现之前的批准；所有者看过计划的核心设计后答复「按照计划来」，确认按该设计执行。批准覆盖四项：批量删除端点、工具栏「批量删除」入口、整批成功或整批失败并保持「先解除分配才能删除」（沿用所有者 2026-12-07 的裁定）、删除前的任务引用检查仍归 WI21（更新 `docs/design/datasource-management.md` 的删除契约与批量入口）。

### 2026-12-14（M4-WI50）

- AI decision: 对照 qData 1.6.11 `GET /da/dataSource/list`，`GET /wdata/datasources` 有意不实现 `datasourceConfig` 整串 JSON 过滤（w-data 以 JSONB 保存且密码独立存密文表，上游全仓 UI 零调用）、不实现 `listCount`/`syncCount`/`dataSize` 预留列过滤（两侧均零写入且不在响应模型暴露）、不照搬 `pageSize=-1`/`9999` 无界分页（保留 `size <= 100` 与 `page * size <= 1000000` 边界） — 均写入 `docs/design/datasource-management.md` 与 `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv:2`。
- AI decision: `createTime` 同时支持带时区偏移或 `Z` 的单点等值与逗号分隔闭区间 `start,end`，经 `OffsetDateTime.parse` 归一化至 UTC 并校验原值与 UTC 年份均在 `1..9999`，以 `OffsetDateTime` 绑定参数避免 PostgreSQL JDBC 裸 `Instant` 类型错误及 `java.sql.Timestamp` 历史日历偏差；参数名沿用 `ids` 与 `sort`（不复制 qData 的 `idList`/`orderByColumn`/`isAsc`），`sort` 限定单列并由服务端对 `createTime`/`updateTime` 固定附加 `d.id` 同方向打破平局。
- AI decision: 控制器 `DatasourceController#list` 以 `String` 接收 `port` 并在服务层按 `[1-9][0-9]{0,4}` 且 `1..65535` 校验 — 避免触碰受保护的 `project` 包 `ApiExceptionHandler.java`，同时确保 `port=abc` 与重复参数 `?port=5432&port=9030` 拼接值均返回统一的 `Result` 400 JSON。
- AI decision: 查询记录 `ListQuery` 追加在 `DatasourceModels.java` 末尾且 `docs/design/datasource-management.md` 仅原地改写第 9、15 行 — 避免这两个文件上的 93 处既有台账行号锚点发生漂移；对因扩展列表接口而下移的 `DatasourceController.java` 与 `DatasourceService.java` 锚点，按 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 逐行核对并登记（未触碰行 129 处候选、36 处实际漂移、0 处重新定位，归 WI52）。
- Repeat / rework:
  - Repeat（台账锚点，已知模式）: 扩展 `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java` 与 `services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 后，未被本次触碰的台账行又有 36 处代码行号锚点漂移（候选 129 处），与 WI47、WI48 是同一模式第三次出现。本次按 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 的预防清单在交付前核对并登记，重新定位仍归 WI52；这是已立经验的重复再现，不是新的盲区。
  - 单次返工（不构成重复）: `apps/web/e2e/datasource-permissions.spec.ts` 用例 17 初版触发 3 处 `oxlint` 报错（两处多余数组展开 `[...map()].reverse()` 与一处 `finally` 内 `throw`），改为直接对 `.map(...)` 反转并将清理错误移出 `finally` 断言后 `pnpm check` 一次通过。
- Record-note evaluation:
  - Bug note (`docs/bugs/`): 不需要 — 本次未发现主干或线上产品缺陷。
  - Lesson (`docs/lessons/`): 不需要新增 — 未暴露新的跨会话盲区或工具缺口；台账代码锚点漂移由 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 覆盖，本次已按其预防清单在交付前核对并登记数量。
- Verification: `backend`、`frontend`、`browser`、`ledger`、`docs` 五项验证键全部通过（详情见 `docs/plans/qdata-migration/2026-12-13-2309-datasource-list-query-plan.md` 与 `docs/testing/2026/12-14.md`）。
