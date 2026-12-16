# Development Log - 2026-12-16 - qdata-migration

### 2026-12-16（所有者决定：M3-WI35、M3-WI15 与 M1-WI4）

- User decision: 所有者 2026-12-16 批准 M3-WI35 的契约设计（原话「WI35：批准」）——关联表 `wdata_scheduler_project` 归 `tech.wdata.scheduler` 所有，跨包经中立契约包 `tech.wdata.linkage` 传递，两个领域包互不 import，对外接口形状与数据库形状不变；设计见 `docs/plans/qdata-migration/2026-12-07-0200-project-scheduler-decoupling-plan.md` 的「契约」一节。
- User decision: 所有者 2026-12-16 为 M3-WI35 的外部集成证据选择方案 b（原话「证据选 b」）——以「`DolphinSchedulerProjectGateway` 零改动，加 PostgreSQL 集成测试里的状态机回归」作为该受保护区域在本工作项的证据，`backend-ds-it` 键移出计划并登记为带重开事件的残余项。这是所有者对本工作项这一项证据要求的明确放宽，不外推到其他工作项。
- User decision: 所有者 2026-12-16 决定为另一处同类偏离立项（原话「第三处立工作项」）——`ProjectService.delete` 的删除保护直接统计数据源域的表 `da_datasource_project_rel`；路线图新增 M3-WI53。它属于数据删除区域，规划与实施前仍待所有者批准开始。
- User decision: 所有者 2026-12-16 决定 M3-WI15 的多节点身份缓存一致性验证并入 M1-WI4（原话「WI15：多节点并入 WI4，①②现在做」）；WI15 收窄为并发撤销多名管理员、ContiNew 用户停用后的最后管理员保护两项验证并现在执行。
- User decision: 所有者 2026-12-16 就 WI15 的用户停用验证补充决定（原话「缺口确认后直接修」）——协调者说明按代码可以预判「管理员计数不核对 ContiNew 用户状态」会使最后一名有效管理员的保护在负责人被停用后不成立；所有者决定实测确认该缺口后在 WI15 内直接修复，不另立工作项。这改变了权限判定行为，属于受保护区域「项目角色与权限」：设计写进 `docs/plans/qdata-migration/2026-12-16-2311-project-admin-protection-verification-plan.md`，经独立评审后实施，证据按策略表要求提供（owner doc、后端权限回归、真实 Admin 会话验证）。
- AI decision: WI53 取全文件最大编号加一（52 → 53），放在 M3 块 WI35 之后；不写 `deps:`——它复用 WI35 建立的契约包属于排序判断，按所有者 2026-12-05 删除 `WI13` 的 `deps: WI35` 时的同一口径只以位置表达顺序。
- AI decision: M3-WI35 单独交付，不与 M3-WI15 同批——所有者 2026-12-15 的批次指示只点了 WI51 与 WI52；WI15 的修复要改变 `ProjectRoleService` 的构造函数，会与 WI35 改动同一批测试文件，而交付工具要求一笔提交的路径清单互不相交，同批无法划分，所以 WI35 先按常规流程交付，WI15 在其后单独交付。路线图 WI21 与 WI35 两行互相写明真实 DS 契约测试的移交义务（WI35 选方案 b 后该测试待接入实例时重开）。
- Verification: 路线图新增 WI53 并改写 WI4、WI15、WI21、WI35 四行之后——`fnm exec --using=22 node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md` 为 23/53；`check-doc-timeliness.mjs` 63 docs 无发现；`check-doc-references.mjs` 默认根 75 active docs，另以 `AGE_ALLOW_LINE_REFS=1` 点名两份计划与路线图均 exit=0；临时索引下 `check-docs-garbled.mjs --blocking` 扫描 151 个文档文件、0 疑似；真实索引为空。

### 2026-12-16（M10-WI52）

- AI decision: 锚点漂移基线取「台账行最后一次提交时被引用行的内容」，不另存指纹文件——无需维护额外同步文件且直接覆盖已有台账行；比较前只把连续空白压成一个（纯格式化不误报），内容不同即判漂移、不设相似度豁免；重新定位时把共用概述的证据改指到描述该行行为的具体段落，降低文件改动带来的连带漂移成本（详见 `docs/plans/qdata-migration/2026-12-15-2350-classification-review-plan.md` 与 `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`）。
- AI decision: 表与前端文件的处置一律保持「待定」，1.6.9 候选处置只写入备注；候选域与类别 / 角色按 1.6.11 快照来源逐项审阅，依据随文件角色而不同（表取 `@TableName`、XML 或 Java 引用行、零引用时的建表语句行；前端 page / view-component / api / shared-component / 公共类角色分别取菜单清单行、路由或引用方 import 行、首个请求行、首个导出定义行，公共类归「公共」但 views 局部脚本按所在目录与同域引用维持业务域）；迁移裁定留待各业务域台账经所有者确认（`docs/references/qdata-1.6.11/README.md`「分类基线的取值与判定」）。
- AI decision: `prefix-only` 只做有记录的固定步长抽样而不到逐文件审阅——按 `tree-diff` 顺序每 25 条取 1 条，3225 个中取 129 个样本，结论限定在样本范围（128 个许可头注释改写、1 个 README 版本徽章变化）；跨域版本差异记录的未决项按域承接 WI42、WI40、WI38、WI43、WI45、WI44，并把快照内 qdata-ui/src/api/att/domain/domain.js 的 URL 前缀全为 `/mc/`、与 api/att/ 目录不符的事实作为未决项交由 WI42 确认（`docs/analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md`）。
- AI decision: 本计划与 M4-WI51 共用的文件（数据源台账、测试记录、日志与验证基线）随本计划那笔提交入库，本计划不改动或回退 WI51 写下的内容（交付编排，详见同文件 WI51 条目与 WI51 的交付编排）。
- Repeat: 台账行号锚点漂移在 WI47、WI48、WI49 之后第四次出现——本项 Phase 1–2 用新增的 `scripts/qdata-reference/anchors.mjs` 现算漂移并全部按内容重新定位，且把锚点检查接入 `ledger` 验证键，沿用经验 04 的处理，不另立经验。
- Repeat: 参考脚本的既有回归失败自 WI18 起潜伏到本项才被发现——`scripts/qdata-reference/ledger.test.mjs` 的「正式台账检查拒绝旧版表头或无关目标行冒充菜单证据」用例写死了五处台账引用（其中 `docs/references/qdata-1.6.11/ledgers/datasource/menus.csv` 的 `DatasourceService.java:80` 引用自 WI18 的提交起已不在台账里），而 `regression` 键只在 WI46 的验证键里绑定过，此后改动台账的交付都没有运行它；本项 Phase 2 把五处改为按当前台账内容选取并在重新定位后重跑 `regression` 键通过。
- Rework: `scripts/qdata-reference/evidence.mjs --ui` 初稿用 `stripJsComments` 提取引用，会连同换行删除块注释，导致路由文件许可头之后的路由引用行号整体上移（真实快照数据上出现行号漂移并被 `build.mjs --check` 全量拦下）；改为把注释内容替换为等长空格的 `blankComments` 后行号与原文件一致、引用边集合不变，重新生成日志并通过 `baseline` 键；这是单次实现返工，由全量断言捕获，不构成重复。
- Record-note evaluation:
  - Bug note (`docs/bugs/`): 不需要——没有产品缺陷；`evidence.mjs` 注释剥离返工与 `ledger.test.mjs` 写死台账引用都在交付前修好并由新断言 / 回归测试覆盖；台账锚点漂移属于文档引用漂移，已有经验 04 与检查脚本。
  - Lesson (`docs/lessons/`): 不另立新经验——台账锚点漂移已由经验 04 与 `anchors.mjs` 覆盖；`evidence.mjs` 行号漂移是单次实现返工，已有全量断言兜底。就「参考脚本的回归测试只在 WI46 的验证键里绑定过、此后改动台账的交付都没有运行它，失败一直没有被发现」明确结论：不为此单独立 durable lesson——这次失败的直接根因是该用例写死了会随台账内容变化的引用，本项已把五处写死改为按内容选取并重跑 `regression` 键，固定引用再次失效的根因已消除；缺少绑定属于验证键覆盖范围问题，已在计划与日志记录，若后续再次出现参考脚本回归测试因未被绑定而长期失败，再按 Hard Rule 9 提升为经验或检查。
- Verification: 本阶段自测（2026-12-16）：`docs` 三件 exit=0——`check-doc-timeliness.mjs` 63 docs 无发现，`check-doc-references.mjs` 75 active docs（local=551, external=83, example=54），临时索引下 `check-docs-garbled.mjs --blocking` Scanned 150 docs files、Candidate 0、Likely garbled 0（临时索引与报告用后清理，真实索引为空）；`baseline` 键通过（两个快照身份核对通过，`source.mjs --check` 与 `build.mjs --check` 均 exit=0，五份派生清单逐字节一致）；`regression` 键通过（Node 38 项、Python 3 项全部通过，无 `__pycache__/`）；`ledger` 键通过（`ledger.mjs --check --domain datasource` PASS；`anchors.mjs --check --domain datasource` 内容核对 138 处、漂移 0 处、越界 0 处、未提交 220 行（377 处仅查行号）、无法核对 0 处）。带载荷哈希的正式验证回执与闭环审计由协调者在批次末尾统一执行。

### 2026-12-16

- User decision: 所有者 2026-12-15「继续做WI51 和WI52，可以完成几个功能后再验证和审计。现阶段主要是做功能」——WI51 与 WI52 同批执行，评审、验证与闭环审计按批次安排；本计划先执行，台账行号锚点重新定位由 WI52 在本计划代码定稿后接续（anchor: `docs/plans/qdata-migration/2026-12-15-2345-datasource-form-contract-plan.md`）。
- AI decision: 重复预检取本租户未删除记录而非 qData 全表——w-data 的唯一索引与列表都按租户隔离，跨租户同名同连接允许；两条 409 文案相对上游有意改写（去掉「创建」字样，新增与修改共用同一提示）；`DataIntegrityViolationException` 兜底文案保留（预检与写入之间的并发写入无法事先区分原因）。
- AI decision: 连接测试失败原因原样显示、不做加工——业务服务返回的是脱敏固定文案，用户需要据此区分拒绝原因；区分办法用 `ApiError` 是否携带 HTTP 状态，网络层兜底消息不带状态、界面保持固定文案。
- AI decision: SSL 三个中文标签收成 `dataSourceSslModeLabels` 一处导出映射供表单与详情共用；`DIRECTORY_PERMISSIONS` 移到 `apps/web/src/lib/api/project.ts` 并用单元测试读取 Admin 覆盖层 `WdataIdentityController.requireDirectoryPermission` 方法体的字面量比对集合——覆盖层是受保护区域不动，读源码文本的测试能在任一侧改动时失败。
- AI decision: 交付编排与路径归属——本计划与 WI52 同批执行、合并评审与审计，两笔提交路径清单互不相交，本计划的台账、测试记录、日志与验证基线更新随 WI52 那笔提交入库；这是对 `docs/guides/roadmap-goal-execution.md`「工作树里的未提交改动一次只属于一个计划」的一次有所有者指示的偏离，由协调者在批次末尾按计划「交付编排」执行。
- Repeat: 台账行号锚点随被引用文件改动漂移——WI47、WI48、WI49 之后第四次出现；本次按经验 04 预防清单在交付前用脚本（基线 `e6031d1`）数出未触碰台账行的实际漂移 115 处并交接 WI52，不立新经验（沿用 lesson 04 的判定与脚本）。
- Repeat: 测试夹具与用例返工五次，均为测试自身问题、产品代码未改——后端注入行缺 `sslMode` 违反 `da_datasource_config_check`；模拟套件详情行定位器在 `filter({ has })` 内层定位器根为 dialog 时解析为空（改用 `dl > div` + `hasText`）；权限套件用例 20 未恢复用例 15 撤掉的成员平台角色、用例 21 主机断言未按服务端小写规范化、行内测试临时记录误用目标库不存在的账号；另有一次运行因未在同一命令设置 `WDATA_E2E_BROWSER` 失败。
- 记录评估：无产品缺陷需要 `docs/bugs/` 记录（五次返工均为测试夹具与用例自身问题，修正后全部通过）；不立新 durable lesson——Playwright `filter({ has })` 根作用域问题与「套件前段撤权影响后段用例」均属单次发生、已在用例内修正与注释，无重复模式，再次出现时再按 Hard Rule 9 提升。
- Verification: backend `mvn verify` 96 项（跳过 2 项真实 DolphinScheduler）+ `DorisDatasourceConnectorLiveTest` 7 项、frontend `pnpm check`（Vitest 24 文件 201 项）、模拟套件 50 项、权限套件 21 项 + 探针 9/9、Doris 套件 1 项、`e2e:diagnostics` PASS 全部通过（记录于 `docs/testing/2026/12-16.md` 与计划 `docs/plans/qdata-migration/2026-12-15-2345-datasource-form-contract-plan.md` 的 Execution——细节在那里）。
