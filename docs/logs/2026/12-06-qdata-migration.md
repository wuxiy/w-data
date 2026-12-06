# Development Log - 2026-12-06

### 2026-12-06

- Repeat: M1-WI3 的闭环审计发现计划的文档同步有遗漏——两份不在计划 Targets 内的 owner doc（`docs/design/app-overview.md` 的“集成点”、`docs/design/project-management.md` 的“与 qData 的已知差异及未完成项”第 7 条）仍把“连接 URL 携带访问令牌”写成当前基线，与交付内容矛盾；返修已补（`docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md` Phase 4 的返修条目）。记录评估：交付改变了某项行为，却只按计划的 Targets 更新文档、没有检索其他仍描述旧行为的文档——这一模式首次出现，暂不提升为 lesson；再次出现则按 Hard Rule 9 提升为 lesson。
- AI decision: 删除 `docs/design/project-management.md` 中“开发代理曾记录 WebSocket EPIPE”一句——它是一次性的历史观察，已记录在 `docs/logs/2026/12-03.md`，成因无人调查，本轮回归与审计复跑的输出里都没有再出现，不作为当前基线保留。
- AI decision: M1-WI6 两条 w-data 模拟接口浏览器回归的测试对象从开发服务器改为生产包（先构建，再由预览服务器在 `127.0.0.1:5173` 提供页面）——开发服务器下每次页面加载约 2200 个请求、单页 6–7 秒，把 30 秒预算消耗近半，生产包把加载降到约 107 个请求。代价三项如实陈述：(1) `/basic/project` 与 `/asset/datasource` 下的 6 条页面流程不再被任何浏览器套件在开发构建与 StrictMode 下执行，记入计划的 `## Deferred But Adjudicated`；(2) 每次运行多一次构建；(3) 不能复用运行中的开发服务器，本地 `pnpm dev` 占着 5173 时需要先停掉它（计划 `docs/plans/qdata-migration/2026-12-06-0916-e2e-regression-stability-plan.md` Phase 2）。
- AI decision: 不调大用例超时，不默认开启 trace——默认的 30 秒与 5 秒对修复后的用例留有余量，继续充当性能回退的信号；trace 在开发服务器下会显著拖慢页面，在预览服务器下的开销没有测量过，不引入未测量的变量（计划 Phase 2）。
- AI decision: 稳定性证明用“原样命令连续独立运行 10 轮”，不用 `--repeat-each 10`——执行中发现 `--repeat-each` 让 30 条重复用例各自运行在新启动的 worker 里（本机 4 个并发的浏览器启动），首轮有一条卡在 `browser.newContext` 到 30 秒超时；这是验证命令自己制造的启动风暴，不代表任何真实的运行方式。验收命令的修订经计划评审第 3 轮复核后生效，那次停顿由计划的 Deferred 条目承接；新键在任何一轮出现夹具 setup 阶段的超时都按失败处理，不复跑到绿（计划 Phase 3）。
- AI decision: 调研发现的两处产品侧问题（错误 toast 覆盖右侧抽屉页脚的操作按钮约 5 秒；登录公告弹窗的未读数请求未声明 silent）合并登记为路线图的一个工作项 M1-WI36，不各走一轮计划与审计——两处都是小改动。它按里程碑归属放在 M1 块末尾，因此在路线图的默认选择顺序上排在 M2–M9 的全部工作项之前；这个位置不代表所有者的优先级判断，所有者可以直接移动这一行（来源与分析见 `docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md`）。
- Repeat: 加压脚本 `scripts/verify-e2e-under-load.sh` 首版的耗时判定读取了错误的字段（Playwright 的 JSON 报告把单条耗时放在 `results[]` 里），恒为 0——首次运行检查为绿却没有真的检查，是 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 的同类再现。执行者已修正，并用从脚本提取出的同一段代码做正反例自测（12 项）后重新运行。记录评估：再次出现则按 Hard Rule 9 提升为脚本自测模式。
- AI decision: 记录评估（M1-WI6 执行的闭环评估）——不写 `docs/bugs/` 的 bug note：本计划不修复任何产品缺陷，两处产品侧问题是未修复的发现，按 `docs/bugs/README.md` 归路线图（WI36）；被修复的是测试基础设施的缺陷，其根因、诊断过程与否决的备选已在带索引的分析记录里，修复的理由在计划的 Decision 里，再写一份只会重复。不新写 `docs/lessons/` 的 lesson：运行方式与稳定性证明的取舍已作为 Decision 写在计划里，取证上的注意事项在分析记录的“取证方法上的教训”里；这次具有跨会话价值的规则（新的判定规则接入验证前，先用反例确认它会拒绝）已由 lesson 01 承载，按上一条 `Repeat:` 记录并给出提升条件，不另写第二条。
- AI decision: `docs/logs/index.md` 里本文件那一行的描述补上 M1-WI6——计划对该文件只要求跨日新建日志时加索引，但追加条目后索引描述与文件内容不一致，按“不一致时做最小修正”同步。
- Verification: M1-WI6 的八个验证键在执行会话中全部 exit=0（web-check、e2e-project-stability、e2e-datasource-stability、e2e-under-load、doc-timeliness、doc-references、doc-garbled、roadmap-structure）；明细记录在计划 `docs/plans/qdata-migration/2026-12-06-0916-e2e-regression-stability-plan.md` 与测试记录 `docs/testing/2026/12-06.md`。
- Repeat: 更正——本文件前面 M1-WI6 的 `AI decision`（测试对象改为生产包及其代价）所记的代价 (1) 与事实相反：`/basic/project` 与 `/asset/datasource` 下的 6 条页面流程并不是“不再被任何浏览器套件在开发构建与 StrictMode 下执行”。默认真实后端套件（`apps/web/playwright.config.ts`，35 条用例）仍纳入这 6 条 w-data 模拟用例并在开发服务器上运行（60 秒与 10 秒超时）；那条路径需要真实 Admin、不属于常规验证，稳定性没有验证，由路线图 M1-WI37 承接。告知所有者时使用更正后的表述。来源是计划的闭环审计第 1 轮（`docs/plans/qdata-migration/2026-12-06-0916-e2e-regression-stability-plan.md` 的 `## Closure`）；此前的条目保持原样。
- User decision: 合并并推送——把 `roadmap/qdata-migration` 分支上 M1-WI3 与 M1-WI6 的两个交付提交合并回 `main` 并推送到远端。
- User decision: 确认 M1-WI6 的取舍——两条 w-data 模拟接口套件对生产包运行；同批 6 条用例仍经默认真实后端套件在开发服务器上运行，由 M1-WI37 承接。这一类取舍由 AI 自主决定。
- User decision: M1-WI4（多节点缓存、真实邮件 / 短信 / 文件存储及全部表单的部署验证）预留，现阶段不接入；工作项保留在路线图上并在行内标注，不作为当前的选择对象。
- User decision: M1-WI5 所需的远程测试服务器 SSH 地址与工作目录由所有者提供（内网地址与路径不入库）；该服务器上已有服务在运行，基础组件可直接复用。M1-WI36 与 M1-WI37 的位置和内容由协调者列出后交所有者决策。
- Verification: M1-WI5 的只读核实（记录在 `docs/testing/2026/12-06.md` 的附录）——在所有者指定的测试服务器上没有发现两次实验留下的容器、命名数据卷、网络或目录；该服务器与实验记录所述的实验服务器不是同一台（系统、内存、当时的容器数、实验镜像、磁盘余量五处对不上），原实验服务器上保留的状态因此仍未核实，M1-WI5 不据此勾选。服务器的地址与主机名不入库。
- AI decision: M1-WI5 按无计划的小型只读核实处理（不触及 AGENTS.md Hard Rule 3 的任何计划触发条件）——结果记入当日测试记录的附录，由独立复核子代理（会话句柄 `s-wi5-audit-01`）复跑只读命令后再决定是否勾选；路线图 WI5 行补写当前已知的事实，两次实验的 README 不改写。
- Repeat: M1-WI5 记录的初稿把“在这台服务器上没找到”写成了“实验环境已被清理”，并准备据此勾选——独立复核者指出结论超出证据（服务器身份未经确认、`find` 没有覆盖实验目录所在的 `/tmp`、“45 个容器分属七个项目”实为 40 加 5、记录文件名不符合指南），初稿已按证据改写，WI5 保持未勾选。记录评估：这与 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 同源，但以“核实对象身份未经确认”的形式出现尚属首次，暂不新增 lesson；再次出现则按 Hard Rule 9 提升为 lesson。
- User decision: 以后每个经独立闭环审计接受的路线图交付，由协调者直接快进合并回 `main` 并推送到远端，不必逐次询问（长期授权，写入 `docs/guides/application-development-workflow.md` 的项目约定）；该授权不包括改写或强推已推送的历史。M1-WI5 核实记录的提交按此处理。
