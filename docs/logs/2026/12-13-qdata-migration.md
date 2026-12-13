# Development Log - 2026-12-13 (qdata-migration)

### 2026-12-13（M4-WI48）

- User decision: w-data 数据源列表实现行多选（qData 1.6.11 模板中多选列已注释；本决定作为有意增强落入 M4-WI48，为 WI49 批量删除铺路，更新 `docs/design/datasource-management.md`）。
- AI decision: 数据源列表排序参数取 `sort=createTime,<asc|desc>`（白名单仅放 `createTime`，服务端默认 `createTime,desc`），沿用工作台既有 13 处列表约定而不复制 qData 的 `orderByColumn`/`isAsc`；其余排序列留给 WI50。
- AI decision: 列表列显隐经 `TableToolbar` 控制 8 个数据列并支持重置、不持久化，选择列与操作列不可隐藏 — 避免隐藏操作列导致行内入口丢失，同时不照搬上游资产入口名称/类型标签键拼写缺陷。
- AI decision: 创建时间排序表头做成数据源列表自有控件、自持排序状态，不修改被 16 个文件共用的 `useListTable` — 等第二个列表需要交互式排序再提炼共享组件。
- AI decision: 列表行多选选中状态仅在当前页有效，翻页、改筛选或改排序时清空，刷新后移除不在当前页的编号；本计划不提供批量操作（归 WI49） — 避免跨页累积令后续批量操作作用到不可见行。
- AI decision: 表单「所属项目」保持内嵌选择区块而不改成 qData 的对话框（延续 `pages.csv:65`），负责人筛选改用人员搜索选择器（参照项目列表 `PersonPicker`）而非拉取全量启用用户下拉；在 `apps/web/src/lib/api/project.ts` 为 `searchPeople`/`lookupPeople` 增加向后兼容的可选请求参数，使数据源表单传入 `handleForbiddenLocally: true` 与 `silent: true`。
- AI decision: 表单项目选择的选中状态与已加载项目名称（编号到名称映射）跨页、跨筛选保留，已选项目单独列出并可移除 — 规避上游切页丢勾选与取消不回滚的缺陷，且已选项目翻页或被筛掉后不退化为「未显示在当前项目列表」。
- AI decision: 不扩大人员目录接口 `WdataIdentityController` 的权限白名单 — 仅具数据源权限而无项目类权限的操作者原本无法分配项目，扩大白名单涉及目录可读范围变更，留待所有者决定；无目录权限或接口返回 403 时负责人与联系方式两列降级显示「—」并禁用负责人筛选（首轮闭环审计返修后，人员搜索的其他失败不再触发持续降级，见下方返修条目）。
- Repeat / rework:
  - Repeat（`refetchOnMount`）: Phase 3 初版表单项目选择器只设 `staleTime: 0`，同会话重开抽屉时复用旧的人员查询缓存——与 `docs/bugs/02-datasource-detail-stale-project.md` 是同一根因（全局默认 `refetchOnMount: false`），这是该根因第二次出现，属于重复；本次仍按同一办法修复（查询上加 `refetchOnMount: 'always'`，由模拟用例 28 捕获），未做提炼，是否另立经验或检查脚本提请协调者裁定。
  - Repeat（台账锚点）: 台账代码行号锚点漂移在 WI47 与 WI48 两次连续交付中重复出现（WI47 闭环回执约 70 处、WI48 闭环回执 169 处），每次都通过 `ledger --check`，只由闭环审计事后数出——按 AGENTS.md Hard Rule 9 立为经验 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`（含覆盖全集的列出脚本与提升判断）。此前写「未出现跨会话重复模式」是错的：当时只看了本次执行内部的返修，没有把 WI47 闭环回执里的同类发现计入。
  - Repeat（写证据句前未逐组复测）: 返修新写的经验 04 初稿把 owner doc 锚点的漂移与未漂移两组写反，列表文件的范围又漏了第 107 行——写这两句时没有分组跑命令，是 `docs/lessons/02-universal-claims-need-full-population-check.md` 的同一模式，由第 2 轮闭环审计发现；协调者复测（57 处：第 21、25、29、30 行共 29 处下移两行，第 5 行 28 处仍落在原地改写的同一段；列表文件 51 处里 31 处在第 145–207 行、4 处在第 107 行）后更正，并随之把测试记录里返修缘由的归属改为协调者裁定。
  - 单次返修（不构成重复）: Phase 2 初版在组件内动态重建列定义，导致 TanStack Table v9 `flexRender` 在状态变化时卸载重挂单元格并干扰 `DataSourceStatus`，改为模块级静态列定义加 Context 解决；Base UI `PaginationLink` 渲染的 `<a>` 带 `role="button"`，定位改为 `a[data-slot="pagination-link"]`；Phase 4 隔离栈权限套件首跑在 Doris 合成对象初始化遇到瞬态 `ERROR 1105`（退出码 2，清理已核对），重跑全绿；因抽取项目选择组件缩短 `datasource-form.tsx` 行数使台账第 27、146 行原 `425` 越界，更新其代码行号锚点为 `362`（不改变状态与 WI40 归属）。
  - 返修（首轮闭环审计后，对应审计 F4、F2 与三处措辞更正）: （1）人员搜索失败后的处理区分两种情形——无权访问人员目录（无目录权限或接口返回 403）时表单会话内持续降级；其他失败（网络、超时、服务端错误）只清空已选负责人并关闭选择框，不禁用负责人筛选，再次打开或重置即可重试；负责人与联系方式两列只取决于人员查询结果，人员查询自身遇到其他失败时点击重置会重新发起查询（`docs/design/datasource-management.md` 已同步）。（2）真实后端权限套件用例 4 给普通成员设置合成手机号，并按真实人员目录实返值逐格断言负责人与联系方式两列。（3）测试记录证据行改为按浏览器 / 接口逐项写明；计划 Deferred 条目「台账里漂移的代码行号锚点」的承接标记改为 `yes`（WI52）。模拟接口套件由 32 项增至 35 项，压测脚本与验证基线同步；返修使项目选择组件行号后移，指向它的 20 处台账锚点已按内容重新定位。
- Record-note evaluation:
  - Bug note (`docs/bugs/`): 不需要 — 返修的两项都在交付前修复并有自动化用例覆盖（模拟用例 33、34、35 与权限套件用例 4）；人员搜索降级态不可恢复是在未交付的改动里引入并修掉的，主干上没有留下需要根因记录的缺陷。
  - Lesson (`docs/lessons/`): 需要，已新增 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`——台账行号锚点漂移在两次连续交付中重复出现，而现有校验器只检查路径存在与行号不越界。原评估写「不需要」同样是因为只看了本次执行内部。`refetchOnMount` 的重复经协调者裁定不另立经验：规则写进 `apps/web/AGENTS.md` 的硬约束（每次改动 `apps/web` 前必读），根因留在缺陷记录 02；再次出现则提升为检查脚本。
- AI decision（协调者，返修轮）: 首轮闭环审计通过但留下两项不应带着交付的发现——人员搜索一次失败后降级态不可恢复（本次交付引入的在世缺陷），以及真实后端套件未直接断言负责人与联系方式（一条已勾选的退出标准并不完全属实）。按计划指南「已确认的在世缺陷必须修复」，交付前返修并重新冻结载荷、重跑五个验证键、请同一审计者做第 2 轮审计；台账锚点漂移（WI52）与前端权限白名单镜像（WI51）维持审计的处置。
- Verification: 首轮交付时 `backend`、`frontend`、`browser`、`ledger`、`docs` 五项验证键全部通过；首轮闭环审计返修后，执行者重跑 `frontend`、`browser`、`ledger`、`docs` 四项键均通过（后端本轮未改动）。协调者与闭环审计者各自在返修后的冻结载荷上的重跑见 `docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md` 的验证与闭环回执（详情另见 `docs/testing/2026/12-13.md`）。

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
