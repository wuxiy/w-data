---
status: active
mission: qdata-migration
work-item: M1-WI6
verify: [web-check, e2e-project-stability, e2e-datasource-stability, e2e-under-load, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-06-0916-e2e-regression-stability-plan 消除两条模拟接口浏览器回归的间歇性失败

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6；根因调研 `docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md`
> Related: 无

## Current Baseline

- 对象是 `apps/web` 的两条 w-data 模拟接口回归：`pnpm e2e:project`（配置 `apps/web/playwright.project.config.ts`，用例 `apps/web/e2e/project-status.spec.ts`、`apps/web/e2e/project-role-form.spec.ts`、`apps/web/e2e/project-scheduler.spec.ts`，3 个 worker 并行）与 `pnpm exec playwright test -c playwright.datasource.config.ts`（用例 `apps/web/e2e/datasource.spec.ts`，1 个 worker 串行）。两份配置都以 `vite` 开发服务器提供页面、`reuseExistingServer` 为 `true`、没有设置用例超时（走 Playwright 默认的 30 秒与 5 秒），`webServer.timeout` 现为 120000 毫秒，都从 `WDATA_E2E_BROWSER` 取浏览器。原样命令下 project 套件按文件分给 3 个 worker、datasource 套件 1 个 worker；加上 `--repeat-each 10` 后，30 条重复用例各自运行在一个新启动的 worker 里（默认 worker 数是逻辑核数的一半，本机 4 个并发），也就是 30 次浏览器启动。2026-12-06 执行中这样运行的首轮结果是 29 通过、1 失败：失败条目卡在 worker 冷启动的 `browser.newContext`（30 秒），用例体没有开始，与本计划消除的两个根因不在同一环节；相同命令复跑 30 通过。它不代表任何真实的运行方式。
- 根因调研的结论（数字与证据见 Source 指向的分析记录）：两个已登记现象都不是控件缺陷。开发服务器下每次页面加载约 2200 个请求（其中约 2000 个与图标库的逐图标拆块有关），单页加载 6–7 秒，把 30 秒预算消耗近半；datasource 用例另有每次运行固定的两段约 5 秒等待（页面加载时的错误 toast、首次保存成功的 toast 盖住抽屉页脚的保存按钮）。常压下原样命令 16 轮 48 条全部通过，机器负载高时才失败，失败步骤随负载漂移。
- datasource 用例夹具（`apps/web/e2e/datasource.spec.ts`）把没有显式模拟的 `/api/` 请求直接中止；登录公告弹窗的未读数请求 `/api/user/message/notice/unread/POPUP`（GET，登录后查询一次）没有被模拟，统一请求封装因此弹出错误 toast。“编辑保留原密码”用例在断言“数据连接已更新”之后立即重新打开抽屉并再次点击保存，此时上一条成功 toast 仍在（默认存活 5 秒），它的关闭按钮拦截了对保存按钮的点击。toast 的关闭按钮在视口未悬停、未聚焦时带 `aria-hidden`，按角色定位默认排除它。
- 生产构建使用同源的 `/api` 前缀（`apps/web/.env.production`），现有夹具的请求模拟对预览服务器同样成立。调研用未改动的用例对“先构建、再用预览服务器提供页面”实测：页面加载 107 个请求、0.33 秒，用例 1.1–12.5 秒；16 个忙循环下一轮 3.9–12.9 秒，全部通过——预览模式下的样本很小（两轮共 12 条）。调研报告“模拟未读数请求并在保存成功后关闭 toast”让整轮 37 秒降到 21.5 秒、冷态 10 轮 30 条全部通过；留存的运行摘要只能支持其中 7 轮与一轮 22 秒对 36.9 秒的整轮配对，逐条耗时明细没有留存。两个措施的组合没有一起运行过。
- `apps/web/src/main.tsx` 启用了 StrictMode。这两条套件覆盖 `/basic/project` 与 `/asset/datasource` 下的 6 条页面流程。默认的真实后端套件（配置 `apps/web/playwright.config.ts`，共 35 条用例：setup 项目 1 条、smoke 项目 34 条）在开发服务器上运行，超时为 60 秒与 10 秒；它的 smoke 项目只排除 setup 文件与消息 WebSocket 回归，所以同样纳入了这 6 条用例（`--list` 的构成是 dashboard-typography 16、datasource 3、project 三个文件各 1、smoke 6、workbench 6）。也就是说，这两条套件改为对生产包运行之后，这 6 条流程仍然经默认套件在开发构建与 StrictMode 下执行——那条路径需要真实 Admin，不属于常规验证。
- `pnpm check` 包含 `pnpm build`，构建输出目录是 `apps/web/dist`。四条 Playwright 套件共用 5173 端口（另两条套件的地址是 `localhost:5173`）；真实后端套件在本机的 `reuseExistingServer` 为真，只要该地址有监听就会复用。
- 开启 trace 会显著拖慢开发服务器下的页面（调研中冷启动 3 条用例全部超时），不能把它当作真实负载；本计划的稳定性证明不依赖 trace。
- 规范文档里仍把这两条套件描述为间歇性失败的只有 `docs/context/project-context.md` 的 “E2E / integration tests” 一行，以及路线图 M1-WI6 的工作项行与 Current Baseline。`docs/input/project-scan.md` 里也有同样的描述，它是原始扫描记录，不改写。计划、日志与测试记录里的相关文字是带日期的历史记录，同样不改写。
- `apps/web/e2e/tsconfig.json` 的 include 列了默认、project、websocket 三份 Playwright 配置，datasource 的那份不在任何类型检查之内。
- 调研顺带发现两处产品侧问题：错误 toast 会盖住右侧抽屉页脚的操作按钮约 5 秒；登录公告弹窗的未读数请求没有声明 `silent`。它们不属于 WI6，由本计划登记为一个路线图工作项（Phase 4），不在这里修复。

## Goals

- 两条模拟接口回归不再间歇性失败：每条套件的原样命令连续独立运行 10 轮（每轮重新构建并启动预览服务器，共 30 条用例）全部通过；在 16 个忙循环模拟的机器负载下，各做 3 次独立冷启动运行全部通过，且单条用例最长耗时不超过 15 秒（预算的一半）。
- 修复消除根因而不是调大超时：页面加载不再经过开发服务器，用例不再等待 toast 自行消失。
- 不改任何产品代码；验证命令、代码地图与前端工作指引同步到新的运行方式。
- 调研发现的两处产品侧问题在路线图上有未勾选的承接工作项。

## Non-Goals

- 不改产品代码（包括调研发现的两处产品侧问题）。
- 不改三个 project 用例的夹具（它们同样不模拟公告未读数请求；错误 toast 不影响它们通过，修复后耗时很短）。
- 不改真实后端套件 `apps/web/playwright.config.ts` 与消息 WebSocket 回归 `apps/web/playwright.websocket.config.ts`，它们继续在开发服务器上运行。
- 不改 `apps/web/vite.config.ts` 的依赖预打包配置，不调大用例超时，不默认开启 trace。
- 不改写 `docs/input/project-scan.md`（原始扫描记录）。
- 不改 `/services/wdata-server`，不启动任何容器或后端。
- 不提交到远端、不合并回 `main`：交付是协调者在分支 `roadmap/qdata-migration` 上的一次本地提交，合并与推送由所有者决定。

## Task Route

- Type: `test infrastructure change`（两份 Playwright 配置、一个用例文件、一个加压验证脚本，外加文档与路线图登记）
- Owner Docs: `docs/context/project-context.md`（验证命令）、`apps/web/AGENTS.md`（前端验证命令）、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`
- 新鲜度核实：本切片只涉及测试基础设施，没有 owner doc 描述套件的运行方式；上述四份文档里与两条套件相关的表述已对照实时仓库核实，由 Phase 4 更新。
- Skill Selection Basis: 计划评审与闭环审计使用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/closure-audit-prompt.md`；实现走文档驱动的常规流程，`docs/skills/README.md` 的其余提示词都不匹配（`Skill: none`）。

## Infrastructure And Config Prereqs

- 执行位置是迁移路线图的专用工作树（分支 `roadmap/qdata-migration`），主检出目录保持不动。工作树的 `apps/web` 已安装依赖；确认 `pnpm --version` 输出 `12.9.1`。
- 浏览器：`WDATA_E2E_BROWSER` 指向系统 Chrome（`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`）。不得设置 `WDATA_E2E_BASE_URL`（两份配置用它覆盖地址）。本计划的两条套件只使用模拟接口与自建的预览服务器，不需要任何后端。
- 端口：预览服务器固定 `127.0.0.1:5173`；被占用时命令直接失败，不改用其他端口。
- 并发约束：两条模拟套件的 `webServer` 命令都会执行构建并写入 `apps/web/dist`，它们彼此之间、与 `pnpm check` 之间都不得并发运行。四条 Playwright 套件共用 5173 端口，任何两条都不得并发——真实后端套件会静默复用 5173 上已有的监听，在模拟套件的预览服务器运行时启动它，会得到误导性的结果。
- 加压验证用 16 个后台忙循环模拟机器负载：它是调研中让旧配置出现失败的同一压力源（project 套件 3 轮全败；datasource 套件单独运行未败，与另一条套件并发时败 1 条），本机 8 个逻辑核。带标记的忙循环是加压脚本自己的产物：标记只含字母、数字与连字符，不是脚本名或路径的子串；PID 写入 `_tmp/e2e-under-load/` 下的文件。运行开始前清理上一次被中断的运行留下的带标记进程（只按标记匹配，不按 PID 文件盲目终止）；除此之外不得终止不是自己启动的进程。运行前后记录 1 分钟与 5 分钟的平均负载（macOS 的 1 分钟均值滞后明显），供解读数字。
- 加压验证单次运行包含 6 次构建与预览服务器启动，估计 5–6 分钟，贴近前台命令 10 分钟的上限：以后台方式运行并轮询它的输出文件。工具强杀会让脚本的退出处理失效，再次运行之前先确认没有带标记的残留进程。
- 两条稳定性键各需约 1.5–2 分钟（10 轮冷启动），超过前台命令默认的 120 秒超时：显式延长超时，或后台运行并轮询。
- 证据（各轮输出、JSON 报告、探针数据）放在工作树内被 Git 忽略的 `_tmp/wi6-exec/` 目录下，不进入交付；耐久的数字写进测试记录。

## 验证键定义

`verify` 的每个键绑定下面一条命令；`## Verification` 的 `pass` 行只在该键命令真实运行且 exit=0 之后写入。`doc-garbled` 在工作树里必须取 `git rev-parse --git-path index` 得到的索引副本（工作树的 `.git` 是文件，不是目录），真实索引不动。`doc-references` 把迁移路线图也纳入。

```bash
# web-check（工作树的 apps/web 内）
pnpm check && pnpm e2e:typecheck

# e2e-project-stability（apps/web 内；原样命令连续独立运行 10 轮，共 30 条；每轮重新构建并启动预览服务器）
bash -c 'export WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; for i in $(seq 1 10); do echo "round $i"; pnpm e2e:project || exit 1; done'

# e2e-datasource-stability（apps/web 内；原样命令连续独立运行 10 轮，共 30 条；每轮重新构建并启动预览服务器）
bash -c 'export WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; for i in $(seq 1 10); do echo "round $i"; pnpm exec playwright test -c playwright.datasource.config.ts || exit 1; done'

# e2e-under-load（工作树根；16 个忙循环下两条套件各 3 次独立冷启动运行，逐条校验通过且单条耗时不超过 15 秒；后台运行）
WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bash scripts/verify-e2e-under-load.sh

# doc-timeliness（以下四条在工作树根）
node tools/check-doc-timeliness.mjs

# doc-references
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md" node tools/check-doc-references.mjs

# doc-garbled
mkdir -p _tmp && cp "$(git rev-parse --git-path index)" _tmp/garbled-check.index \
  && GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" git add -A -- docs \
  && { GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" node tools/check-docs-garbled.mjs --blocking; rc=$?; } \
  ; rm -f _tmp/garbled-check.index; [ "$rc" -eq 0 ]

# roadmap-structure
node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md
```

## Phase 1 — 数据源回归：去掉两段固定的 toast 等待

Targets: `apps/web/e2e/datasource.spec.ts`, `docs/testing/`（新增记录当日的测试记录）
Skill: `none`

- [x] Proof: 改前基线——在改动之前，以原样配置运行 datasource 套件一轮，记录三个用例各自的耗时、整轮耗时与当时的平均负载。当日（按记录当日命名）的测试记录在此创建，这些数字写进它的“改前”一节。
- [x] Fix: 夹具为 `GET /api/user/message/notice/unread/POPUP` 返回 `{ success: true, data: [] }`，页面加载时不再弹出“网络连接失败”的错误 toast。
- [x] Fix: “编辑保留原密码，改变 SSL 后要求重新输入”用例在断言“数据连接已更新”之后，先把鼠标悬停到该 toast 上（关闭按钮只在视口悬停或聚焦时对无障碍树可见），再点击它的关闭按钮并断言 toast 消失，然后才重新打开编辑抽屉；不再依赖 toast 在 5 秒后自行消失。
- [x] Decision: 用“显式关闭 toast”而不是“等待 toast 自动消失”或“调大超时”。理由：前者把一段与机器负载无关的 5 秒等待变成一个确定的界面操作，后两者不减少等待量，只把越线时机往后推。
- [x] Proof: 改动之后以原样配置再运行一轮，记录同样的数字：原先被拦截的两个用例（新增、编辑）耗时下降，整轮耗时下降；第三个用例（元数据）没有 toast 等待，它的变化在正负 1 秒之内。写进测试记录的“改后（仅数据源用例）”一节。

Exit Criteria:

- [x] datasource 用例里不再有被 toast 拦截的点击；套件三个用例全部通过；`pnpm check` 通过。
- [x] 当日的测试记录已创建并含改前与改后的数字。
- [x] No owner-doc update required for this phase（验证命令的说明在 Phase 4 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 2 — 两条模拟套件改为对生产包运行

Targets: `apps/web/playwright.project.config.ts`, `apps/web/playwright.datasource.config.ts`, `apps/web/e2e/tsconfig.json`
Skill: `none`

- [x] Fix: 两份配置的 `webServer` 改为先构建再用预览服务器提供页面——命令为 `pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 5173 --strictPort`；`reuseExistingServer` 改为 `false`；`timeout` 保持现有的 120000 毫秒（实测一次构建约 2 秒，余量充足）。
- [x] Fix: `apps/web/e2e/tsconfig.json` 的 include 补上 `../playwright.datasource.config.ts`，让被修改的配置进入 `pnpm e2e:typecheck`。
- [x] Decision: 测试对象从开发服务器改为生产包。理由：根因是开发服务器的页面加载（约 2200 个请求）以及依赖预打包可能带来的波动（调研中的推断），生产包把加载降到 107 个请求，去掉了根因本身；这两条套件验证的是页面流程，生产包正是用户实际运行的形态。代价如实陈述：(1) 这两条套件自身不再在开发构建与 StrictMode 下执行这 6 条页面流程；同样的 6 条用例仍被默认真实后端套件纳入并在开发服务器上运行（需要真实 Admin，不属于常规验证），它们在那条路径上的稳定性没有验证，执行路径由路线图工作项 WI37 承接，记入 `## Deferred But Adjudicated`（2026-12-06 闭环审计第 1 轮更正了本条：原文称这 6 条流程不再被任何浏览器套件在开发构建下执行，与事实相反）；(2) 每次运行多一次构建；(3) 不能再复用运行中的开发服务器，本地 `pnpm dev` 占着 5173 时需要先停掉它。备选“调整依赖预打包配置让开发服务器不再逐图标拆块”受益面更大但未经验证又改动构建配置，“收窄请求拦截范围”实测无效，“调大超时”不消除根因，均不采用。这是一项重大的 AI 自主取舍，由协调者以同样的表述告知所有者，并记入日志。
- [x] Decision: 不调大用例超时，不默认开启 trace。理由：默认的 30 秒与 5 秒对修复后的用例留有余量，继续充当性能回退的信号；trace 在开发服务器下会显著拖慢页面，在预览服务器下的开销没有测量过，不在本计划引入未测量的变量。
- [x] Proof: 两份配置下各运行一轮，全部用例通过；记录单条耗时。页面加载的请求数用 `_tmp/wi6-exec/` 下的一次性探针（监听页面的请求事件）测量一次，预期约 107 个。写进测试记录。
- [x] Proof: `reuseExistingServer` 为 `false` 的行为——先在 5173 端口启动一个自己持有的占位监听，再运行套件，确认命令直接失败而不是复用该监听；随后停止占位进程。结果写进测试记录。

Exit Criteria:

- [x] 两条套件对生产包运行并通过；三个 project 用例文件没有改动；被修改的 datasource 配置在类型检查之内。
- [x] 5173 端口被占用时套件命令直接失败。
- [x] No owner-doc update required for this phase（验证命令的说明在 Phase 4 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 3 — 稳定性证明与测试记录

Targets: `scripts/verify-e2e-under-load.sh`（新增）, `docs/testing/`（补全当日的测试记录）
Skill: `none`

- [x] Add: `scripts/verify-e2e-under-load.sh`——bash 脚本，从任意目录调用都能定位到仓库根；行为契约：
  1. 未设置 `WDATA_E2E_BROWSER` 时以退出码 2 结束并提示；已设置 `WDATA_E2E_BASE_URL` 时同样以退出码 2 结束（两份配置会用它覆盖地址）。
  2. 开始前清理并报告上一次被中断的运行留下的忙循环：只按唯一的命令行标记匹配（标记只含字母、数字与连字符，不是脚本名或路径的子串），不按 PID 文件盲目终止。
  3. 启动 16 个带标记的忙循环，PID 写入 `_tmp/e2e-under-load/` 下的文件；登记 EXIT、INT 与 TERM 的退出处理（工具以 TERM 超时终止时也要执行）。
  4. 记录平均负载，然后做 3 轮；每轮依次运行两条套件各一次（每次调用都重新构建并启动预览服务器，即独立冷启动）。每轮开始前核对本脚本的 16 个忙循环都还在运行，少了即记为失败。每次调用之前删除上一次的同名 JSON 报告；调用使用 list 与 json 两种报告器，JSON 报告写到 `_tmp/e2e-under-load/` 下。
  5. 每次调用之后按三条规则判定，任一不满足即记为失败：调用的退出码为 0；新的 JSON 报告存在；报告里的用例数等于 3，每条用例通过且单条耗时不超过 15000 毫秒。打印每条套件的最大单条耗时。
  6. 结束时终止忙循环：对 PID 文件里的每个 PID 先核对其命令行仍带标记再终止；有界等待之后核对没有带标记的进程残留，有残留则终止它们并把结果记为失败。退出码在任何一次运行失败、阈值不满足、忙循环丢失或有残留时都非零。

- [x] Decision: 稳定性证明用“原样命令连续独立运行 10 轮”，不用 `--repeat-each 10`。理由：`--repeat-each` 让 30 条重复用例各自运行在新启动的 worker 里（本机 4 个并发的浏览器启动），2026-12-06 执行中首轮有一条卡在 `browser.newContext`（成因没有调查）——这是验证命令自己制造的启动风暴，不代表任何真实的运行方式。原样命令连续 10 轮与调研基线同口径（每轮冷启动：重新构建、启动预览服务器），既覆盖冷启动路径，又不引入人为的并发启动；这次停顿本身记入 `## Deferred But Adjudicated`。这是执行中途对验收命令的修订，经计划评审第 3 轮复核后生效。新键在任何一轮出现夹具 setup 阶段的超时，按失败处理：停下上报，不复跑到绿。备选“制定复跑规则并接受复跑结果”会让稳定性键失去判别力，“在配置里固定 worker 数”让键与真实运行方式的并发度不一致，“单独调查浏览器启动停顿”超出本工作项，均不采用。
- [x] Proof: 运行 `e2e-project-stability` 与 `e2e-datasource-stability`，均 exit=0（各 10 轮共 30 条用例）；把每条套件 10 轮里单条用例的最长耗时与运行前后的平均负载写进测试记录。测试记录只追加：新增一节记录 10 轮的结果，并在原有按 `--repeat-each` 运行的那一节注明该命令已被取代及其处置；同步样本量、局限与后续跟进。
- [x] Proof: 运行 `e2e-under-load`，exit=0；把 6 次运行各自的最大单条耗时与运行前后的平均负载写进测试记录。
- [x] Add: 补全测试记录：日期、环境（系统 Chrome 版本、Playwright 版本、机器核数）、改前与改后的全部数字、稳定性轮与加压轮的结果、局限（单机、系统 Chrome、无头模式、忙循环只是 CPU 争用的近似、开启 trace 的试运行不代表真实负载）。

Exit Criteria:

- [x] 稳定性轮与加压轮全部通过；加压轮的单条用例最长耗时不超过 15 秒；测试记录里的数字可逐项核对。
- [x] 加压脚本运行结束后没有残留的忙循环。
- [x] No owner-doc update required for this phase（运行方式与验证命令的说明在 Phase 4 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 4 — 文档、路线图与日志

Targets: `docs/context/project-context.md`, `apps/web/AGENTS.md`, `docs/context/codebase-map.md`, `docs/guides/runtime-environment.md`, `docs/roadmaps/qdata-migration-roadmap.md`, `docs/logs/`（路线图专用日志，按写入当日命名）, `docs/logs/index.md`, `docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md`, `docs/analysis/README.md`
Skill: `none`

规范性文档一律用现在时描述当前基线，不写变更经过（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Add: 本计划的依据——分析记录 `docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md` 与 `docs/analysis/README.md` 里它的索引行——随本计划一起交付（它们尚未入库）。分析记录是带日期的调研记录，不改写它的实测数字；交付前只核对其口径与证据限度的表述与本计划一致。
- [x] Fix: `docs/context/project-context.md`——“E2E / integration tests”一行：两条模拟接口套件改为对生产包运行（先构建，再由预览服务器在 `127.0.0.1:5173` 提供页面），命令保持原样；写明稳定性验证的用法（原样命令连续独立运行 10 轮——规范文档自带这两条循环命令，不引用带日期的计划；加压用 `scripts/verify-e2e-under-load.sh`）、端口被占用时直接失败、四条套件共用 5173 且不得两两并发、不得与 `pnpm check` 并发；去掉“两条套件存在间歇性失败”及指向 M1-WI6 的说明。
- [x] Fix: `apps/web/AGENTS.md`——“验证命令”一节补一小段说明两条 w-data 模拟接口套件的运行方式（先构建再预览、浏览器经 `WDATA_E2E_BROWSER` 指定、5173 必须空闲、不得与 `pnpm check` 及其他 Playwright 套件并发）。
- [x] Fix: `docs/context/codebase-map.md`——“Config”一行里两份 Playwright 配置的说明改为“先构建再由预览服务器提供页面”；“Scripts & experiments”一行补上 `scripts/verify-e2e-under-load.sh`；“Tests”一行同步；被修改行的 `Last Verified` 更新为实际核实日期。
- [x] Fix: `docs/guides/runtime-environment.md`——关于 `pnpm e2e:project` 的那句改为与新的运行方式一致（先构建再预览，不需要真实后端）。
- [x] Fix: `docs/roadmaps/qdata-migration-roadmap.md`——WI6 一行的行尾元数据补上证据指针，指向实际写入闭环 `Verification:` 条目的路线图日志（与 WI3 行的写法一致：`Evidence:` 之后是加了反引号的路径；写入当日仍是 2026-12-06 时是 `docs/logs/2026/12-06-qdata-migration.md`；勾选由协调者在闭环接受后进行，本阶段不改复选框）；`## Current Baseline` 的“已知未修复”一条去掉“两条 Playwright 回归在系统 Chrome 158 下间歇性失败（WI6）”，补上 WI36 承接的两处消息提示问题；“已实现”一条补上 WI6。
- [x] Add: `docs/roadmaps/qdata-migration-roadmap.md`——在 M1 块 WI6 一行之后新增一个未勾选工作项，承接调研发现的两处产品侧问题（来源与分析见本计划 Source 指向的分析记录）。两处问题都出在工作台的消息提示上，合成一个工作项（两处都是小改动，不值得各走一轮计划与审计）。编号取全文件最大编号加一，不重排既有编号；行的字面内容如下：

```md
- [ ] WI36 工作台消息提示的两处小问题：错误 toast 覆盖右侧抽屉页脚的操作按钮约 5 秒；登录公告弹窗的未读数请求未声明 silent，后端不可达时弹出错误 toast
```

  这一行没有 `Owner:`——toast 与抽屉的遮挡关系目前没有 owner doc 拥有，公告未读数请求的行为归 `docs/design/continew-foundation.md`，交付它的工作项再确定。位置说明：按里程碑归属放在 M1 块末尾，这使它在路线图的默认选择顺序上排在 M2–M9 的全部工作项之前；这个位置不代表所有者的优先级判断，所有者可以直接移动这一行。
- [x] Add: 路线图专用日志追加条目：`AI decision:`（测试对象改为生产包及其三项代价；不调大超时与不默认开启 trace；稳定性证明改为原样命令连续独立运行 10 轮而不用 `--repeat-each`；两处产品侧问题合并登记为一个工作项及其位置说明）；`Repeat:`（加压脚本首版的耗时判定读取了错误的字段而恒为 0——检查为绿却没有真的检查，是 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 的同类再现；记录评估：执行者已用正反例自测修正，再次出现则按 Hard Rule 9 提升为脚本自测模式）；一条 `Verification:` 状态行（八个验证键的退出码，明细指向本计划与测试记录）。写入当日仍是 2026-12-06 时，在已有的 `docs/logs/2026/12-06-qdata-migration.md` 的 `### 2026-12-06` 小节追加；跨日时新建当日的路线图日志文件，并在 `docs/logs/index.md` 加一行索引。
- [x] Proof: 运行 `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个验证键，均 exit=0；在 `docs/context`、`docs/guides`、`docs/design`、`docs/architecture` 与 `apps/web/AGENTS.md` 中检索“间歇性失败”，不再有把这两条套件描述为不稳定的表述（带日期的计划、日志、测试记录与 `docs/input/` 不计）。
- [x] Proof: 不改产品代码——`git status --porcelain` 列出的路径只落在 `apps/web/e2e/`、两份被修改的 Playwright 配置、`apps/web/AGENTS.md`、`scripts/verify-e2e-under-load.sh` 与 `docs/` 之下。

以下四个条目是闭环审计第 1 轮拒绝后的返修（审计发现：计划称改动后 6 条页面流程不再被任何浏览器套件在开发构建与 StrictMode 下执行，事实是默认真实后端套件仍纳入这 6 条 w-data 模拟用例并在开发服务器上运行——代价陈述与事实相反，且漏登记了这条仍带着页面加载根因的执行路径；测试记录引用的是较早几轮的数字）。返修只改计划、路线图、日志与测试记录，不改代码、脚本与配置。

- [x] Fix: （返修）`docs/roadmaps/qdata-migration-roadmap.md`——在 M1 块 WI36 一行之后新增一个未勾选工作项，承接默认真实后端套件仍纳入 6 条 w-data 模拟用例并在开发服务器上运行这条未验证的路径。编号取全文件最大编号加一（应为 37），不重排既有编号；`## Current Baseline` 的“已知未修复”一条补上它。行的字面内容如下：

```md
- [ ] WI37 默认真实后端套件仍纳入 6 条 w-data 模拟用例并在开发服务器上运行：用 `testIgnore` 排除它们，或保留为开发态覆盖并测量负载下的耗时 (Owner: `docs/context/project-context.md`)
```

  位置说明与 WI36 相同：按里程碑归属放在 M1 块末尾，这个位置不代表所有者的优先级判断，所有者可以直接移动这一行。
- [x] Add: （返修）路线图日志只追加一条更正——本计划此前记录的代价 (1)（6 条流程不再被任何浏览器套件在开发构建与 StrictMode 下执行）与事实相反：默认真实后端套件（35 条用例）仍纳入这 6 条用例并在开发服务器上运行，那条路径需要真实 Admin、不属于常规验证、稳定性没有验证，由 WI37 承接；告知所有者时使用更正后的表述。不改写已有条目。
- [x] Add: （返修）测试记录 `docs/testing/2026/12-06.md` 只追加一行：`## Verification` 的 `pass` 行所对应的那一轮最终复跑的数字（两条稳定性键各 10 轮 30 条与单条最长耗时、加压键 6 次运行的单条最长耗时），并注明此前各节引用的是更早几轮的运行。
- [x] Proof: （返修）以上修订之后重跑 `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个验证键，均 exit=0（`roadmap-structure` 此时为 8/37）。协调者随后对更新后的交付清单重新快照；八个验证键在新载荷上的复跑结果记录在 `## Verification` 最后一组 `pass` 行。

Exit Criteria:

- [x] 验证命令、代码地图、运行指南与前端工作指引都能让新会话以新的方式运行两条套件，并知道端口与并发约束。
- [x] 路线图 WI6 行带有证据指针，Current Baseline 不再把它列为未修复，并把 WI36 承接的两处问题列为已知未修复；WI36 已登记；复选框状态正确（WI6 仍未勾选，WI36 未勾选）。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志的闭环条目：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）；“不写”必须是考虑后的结论。

## Execution

- Executor: s-wi6-exec-01

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-1-d88743a4 to s-wi6-review-01
- 2026-12-06：iteration 1，共识 fail #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-1-d88743a4
  独立评审（只读）结论 needs revision：P0 一项——加压验证命令用字符串拼 PID 再终止，本机的 zsh 不对未加引号的标量分词，照字面执行会泄漏 16 个忙循环并污染其后的全部耗时测量；P1 一项——Decision 里“开发态的覆盖仍由真实后端套件与消息 WebSocket 回归承担”不成立，改动后项目与数据源页面的 6 条流程不再被任何浏览器套件在开发构建与 StrictMode 下执行；P2 十项——基线里“冷态 10 轮全过”超出留存证据、Deferred 里“另外两条套件各有 1 个用例”不实、两个新工作项的 Owner doc 与表述有误且粒度过细并带有未披露的排序后果、余量没有通过条件、稳定性证明全是进程内重复、Phase 1 的 Proof 判据对第三个用例不可满足、测试记录的创建晚于首次写入、datasource 配置不在类型检查内、计划的依据文档不在交付清单、并发约束没有覆盖共用 5173 的另外两条套件；P3 若干。评审同时裁定：测试对象改为生产包的取舍可以由 AI 在计划里决定，前提是代价如实陈述并记入日志。
  协调者修订：加压验证改为带唯一标记、PID 记录、退出清理与残留核对的脚本并作为验证键；Decision 的代价改为三项如实陈述并新增 Deferred 条目；修正基线与 Deferred 里的事实；两处产品侧问题合并为一个工作项并披露位置后果；余量成为通过条件；加压轮改为 3 次独立冷启动；Phase 1 判据与测试记录的创建时机已改；datasource 配置纳入类型检查；依据文档写入交付清单；并发约束覆盖四条套件。
- dispatch review #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-2-5af40b7a to s-wi6-review-01
- 2026-12-06：iteration 2，共识 passes draft review #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-2-5af40b7a
  独立评审（只读，同一评审者）结论 passes draft review：无 P0、P1，第 1 轮的 P0、P1 与十项 P2 全部判定为已解决。P2 六项——加压键的命令未携带 `WDATA_E2E_BROWSER` 且脚本在未设置时的行为未定义；按 JSON 判定缺少“本次新写出、退出码非零即失败、用例数等于预期”的约束；Deferred 称页面组件逻辑有 Vitest 单元测试，实际只有项目接口 403 处理一例；“四条套件都不需要后端”不实；日志文件与证据指针写死 12-06，跨日执行会写错日期；Phase 2 的 Decision 仍把依赖预打包写成确定的根因。P3 若干——标记匹配纪律与本脚本忙循环的存活核对、终止后的有界等待与 INT / TERM 捕获、版本更新检查的首检时机（原句有误，源自第 1 轮评审备注）、分析记录残留的“轮询”、`Evidence:` 用在未勾选项上等。
  协调者在记录本回执后按评审意见直接修订：以上各项全部写入计划与分析记录。评审确认的残余风险：证明只覆盖单机、系统 Chrome、无头模式；忙循环只近似 CPU 争用；6 条业务页面流程在开发构建下不再有浏览器覆盖，这是已裁决并如实陈述的代价。
- dispatch review #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-3-73e3d6ed to s-wi6-review-01
- 2026-12-06：iteration 3，共识 passes draft review #review-r1-20261206-2026-12-06-0916-e2e-regression-stability-plan-3-73e3d6ed
  独立评审（只读，同一评审者）对执行中途修订验收命令的增量复核结论 passes draft review：无 P0、P1。评审认定稳定性证明从 `--repeat-each 10` 改为原样命令连续独立运行 10 轮不构成降低门槛——冷启动路径覆盖由每条套件 1 次增至 10 次，worker 拓扑与调研基线口径一致；复跑的 JSON 报告证实 `--repeat-each` 下每条用例都在新 worker 里运行，此前“同一进程内重复”的前提不成立。P2 一项：`browser.newContext` 停顿没有承接方，且“因此”的归因超出证据。P3 四项：新键下同类停顿再现即按失败处理；测试记录追加新节并注明旧节已被取代；稳定性键需显式延长超时；规范文档自带循环命令、不引用带日期的计划。
  协调者在记录本回执后按评审意见直接修订：新增 Deferred 条目承接那次停顿并改写归因措辞；Phase 3 的 Decision 与 Proof、Infrastructure、Phase 4 对 project-context 的说明均已同步。

## Verification

- payload ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7 base=a9084c27bb9b82fdcedd306a93aab887a43def5b paths=["apps/web/AGENTS.md","apps/web/e2e/datasource.spec.ts","apps/web/e2e/tsconfig.json","apps/web/playwright.datasource.config.ts","apps/web/playwright.project.config.ts","docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md","docs/analysis/README.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/guides/runtime-environment.md","docs/logs/2026/12-06-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-06-0916-e2e-regression-stability-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-06.md","scripts/verify-e2e-under-load.sh"]
- pass web-check final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass e2e-project-stability final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass e2e-datasource-stability final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass e2e-under-load final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass doc-timeliness final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass doc-references final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass doc-garbled final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- pass roadmap-structure final-20261206 exit=0 payload=ec204b99a083fd7ee12d24fa61b47d5d7a76bb8500b73122b7157e3305b879a7
- payload e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1 base=a9084c27bb9b82fdcedd306a93aab887a43def5b paths=["apps/web/AGENTS.md","apps/web/e2e/datasource.spec.ts","apps/web/e2e/tsconfig.json","apps/web/playwright.datasource.config.ts","apps/web/playwright.project.config.ts","docs/analysis/2026-12-06-0916-e2e-regression-flakiness-root-cause.md","docs/analysis/README.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/guides/runtime-environment.md","docs/logs/2026/12-06-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-06-0916-e2e-regression-stability-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-06.md","scripts/verify-e2e-under-load.sh"]
- pass web-check final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass e2e-project-stability final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass e2e-datasource-stability final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass e2e-under-load final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass doc-timeliness final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass doc-references final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass doc-garbled final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1
- pass roadmap-structure final2-20261206 exit=0 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1

## Closure

- dispatch audit #audit-a1-20261206-2026-12-06-0916-e2e-regression-stability-plan-1-7f4c32fa to s-wi6-audit-01
- rejected #audit-a1-20261206-2026-12-06-0916-e2e-regression-stability-plan-1-7f4c32fa: needs revision——P1 一项：计划称改动后 6 条页面流程不再被任何浏览器套件在开发构建与 StrictMode 下执行，事实是默认真实后端套件（35 条用例）仍纳入这 6 条 w-data 模拟用例并在开发服务器上运行——代价陈述与事实相反，且漏登记了一条仍带着页面加载根因的执行路径；P3 两项：测试记录引用的是较早几轮的数字而不是 `pass` 行对应的那几轮；加压脚本把 SIGTERM 记为退出码 130、`expected_tests` 写死为 3。
  审计者区别于评审者与执行者；在当前载荷上独立复跑七个键全部通过（web-check、e2e-project-stability、e2e-under-load 与四个文档 / 路线图键），用 19 个合成报告与 6 份真实报告验证了加压脚本的判定逻辑，确认产品代码未改、整文件归属干净、凭据扫描无残留、验收命令的中途修订有完整对账。返修条目见 Phase 4 末尾的四个条目。
- dispatch audit #audit-a1-20261206-2026-12-06-0916-e2e-regression-stability-plan-2-0e1b2433 to s-wi6-audit-01
- accepted #audit-a1-20261206-2026-12-06-0916-e2e-regression-stability-plan-2-0e1b2433: passes closure audit（第 2 轮增量复审）——第 1 轮的 P1 已处置：计划基线第 5 条、Phase 2 Decision 代价 (1) 与两条 Deferred 更正为实时事实（默认真实后端套件 35 条，smoke 项目 34 条含 6 条 w-data 模拟用例，在开发服务器上运行），路线图登记未勾选的 WI37 并列入已知未修复，日志只追加一条更正；F2 由测试记录第 12 节承接，F3 维持原状。审计者 s-wi6-audit-01 区别于评审者与执行者；本轮独立复跑 web-check、doc-timeliness、doc-references、doc-garbled（临时索引）与 roadmap-structure（8/37）均 exit=0，三条 e2e 键的输入自第 1 轮独立复跑以来未变（已核对 git diff 与修改时间），并用脚本自身的判定代码复核 final2 的 6 份 JSON 报告全部通过；载荷 e188a90f 复算一致，八行 final2 pass 均带该哈希；16 个文件整文件归属干净，凭据扫描无残留。残余：默认套件里那 6 条用例的稳定性未验证（WI37）；单机、系统 Chrome、无头样本；测试记录第 12 节写的是上一载荷那轮的数字。 payload=e188a90f76b6c1acca1b1cc22b1dd88fca7c60d82ddc556d9e5e9a0a5eb19cf1 ownership=whole-files

## Deferred But Adjudicated

### 两条模拟套件不再覆盖开发态；默认套件里的同批用例未验证

- Classification: `watch-only residual`
- Why Not Blocking Closure: 两条模拟套件改为对生产包运行后，自身不再在开发构建与 StrictMode 下执行这 6 条页面流程；这些页面的专属逻辑没有单元测试（只有项目接口 403 处理一例）。同样的 6 条用例仍被默认真实后端套件纳入并在开发服务器上运行（60 秒与 10 秒超时），开发态的浏览器覆盖因此仍在，但那条路径需要真实 Admin、不属于常规验证，页面加载这个根因在它上面也没有消除，其负载下的稳定性没有验证。执行路径由路线图工作项 WI37 承接。
- Successor Required: `no`（本计划只留下记录；执行路径由 WI37 承担——这些页面出现只在 StrictMode 下暴露的缺陷，或所有者要求常规保留开发态的浏览器覆盖时）

### 开发服务器首次加载缓慢

- Classification: `optimization candidate`
- Why Not Blocking Closure: 图标库在开发态逐图标拆块只影响开发服务器的首次加载，两条模拟套件不再经过它；调整依赖预打包配置的收益与风险都没有测量。
- Successor Required: `no`（重开事件：所有者希望改善开发服务器的首次加载时，先测量再决定）

### 开发服务器上的另外两条套件

- Classification: `watch-only residual`
- Why Not Blocking Closure: 默认真实后端套件（35 条用例，其中 6 条是 w-data 模拟用例）与消息 WebSocket 回归（1 条用例）的超时是 60 秒与 10 秒，至今没有登记间歇性失败；它们需要真实 Admin，运行频率远低于两条模拟套件。默认套件里的那 6 条见上一条。
- Successor Required: `no`（重开事件：这两条套件中的任何一条出现间歇性失败时，先核对单条耗时占预算的比例）

### 2026-12-04 首轮失败的诱因

- Classification: `watch-only residual`
- Why Not Blocking Closure: “依赖预打包缓存被并发的 `pnpm check` 重写”只是对一次历史失败的推断，没有复现；两条模拟套件不再使用开发服务器后，这个诱因对它们不再适用。
- Successor Required: `no`（重开事件：仍在开发服务器上运行的两条套件出现与依赖预打包缓存相关的失败时）

### worker 冷启动阶段的浏览器上下文创建停顿

- Classification: `watch-only residual`
- Why Not Blocking Closure: 2026-12-06 用 `--repeat-each 10` 做稳定性验证时，30 次并发启动的浏览器里有一次在夹具 setup 阶段的 `browser.newContext` 停顿到 30 秒超时；相同命令复跑未复现，成因没有调查。该命令不代表真实运行方式；原样命令下（project 套件每轮并发启动 3 个浏览器）至今没有出现这种停顿，但样本有限。
- Successor Required: `no`（重开事件：原样命令下再次出现夹具 setup 阶段的超时——届时单独调查浏览器启动停顿的成因）
