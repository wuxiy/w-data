# Development Log - 2026-12-13 (qdata-migration)

### 2026-12-13

- AI decision: M4-WI47 服务端行内状态变更采用 `PATCH /wdata/datasources/{id}/status` 与请求体 `{"validFlag":"0"|"1"}`，替代 qData 1.6.11 的 `GET /da/dataSource/editDatasourceStatus/{id}/{status}` — 避免改变状态的 GET 被预取、缓存或日志重放，并与既有项目状态接口保持一致（owner doc：`docs/design/datasource-management.md`；台账接口行已注明语义对应、HTTP 形状有意不同）。
- AI decision: 目标状态与当前状态相同时按幂等成功返回（仍先执行编辑权限、归属与项目管理员检查，不重测连接、不写入、不递增版本），与新增/修改表单保存为启用一律重测的既有规则并存 — 避免重复点击或过期列表因瞬时连接抖动报错（owner doc：`docs/design/datasource-management.md`）。
- AI decision: 行内开关 `DataSourceStatus` 在确认框出现期间保持原状态，点击确认后立即关闭确认框并在请求期间禁用该行开关与测试连接/编辑/删除按钮 — 减少一次视觉回拨闪动，同时防止并发写操作冲突；成功与失败提示经逐次 `mutate` 回调发出，避免卸载后弹出提示。
- AI decision: 启用失败按 HTTP 状态码区分反馈：502/503/422（连接测试或凭据服务异常）弹出标题「数据连接」的警告框并分段显示固定文案与服务端提示，其余状态码（403/404/409 等）与停用失败一样走错误提示 — 避免把权限、归属或并发冲突误导为数据库连接配置问题。
- AI decision: 有 `da:dataSource:edit` 而缺 `da:dataSource:test` 时，点击启用仅以 warning 提示「启用数据连接需要连接测试权限。」，不弹确认框、不发请求，停用仍可操作 — 与表单禁用「启用」选项一致，且服务端仍独立鉴权。
- Repeat / rework: 本次执行未出现跨会话重复模式。单次返修包括：`DatasourceServicePostgresTest` 初次编译/运行修正三处测试夹具细节（`status` 辅助方法名遮蔽 `MockMvcResultMatchers.status()`、创建初始启用源后补 `reset(connector)`、用租户超管分配系统角色 `gly` 及给同测试内第二个源配独立主机名）；一次 `isolated-doris-stack.sh --backend` 在 Doris 合成对象初始化遇到瞬态 `ERROR 1105`（退出码 2，清理已核对），重跑全绿；`datasource.spec.ts` 确认弹窗期间因 Base UI 给背景加 `aria-hidden` 导致 `getByRole` 不可见，改为用 CSS 属性断言 `aria-checked="true"` 并于关闭后断言 `toBeChecked`。
- Record-note evaluation:
  - Bug note (`docs/bugs/`): 不需要 — 本次未发现线上或主干产品缺陷。
  - Lesson (`docs/lessons/`): 不需要 — 未暴露新的跨会话盲区或工具缺口（模态框背景 `aria-hidden` 为 Base UI 标准可访问性行为，Doris 启动瞬态 1105 在 WI18 记录中已有体现）。
- Verification: `backend`、`frontend`、`browser`、`ledger`、`docs` 五项验证键全部通过（详情见 `docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md` 与 `docs/testing/2026/12-13.md`）。
