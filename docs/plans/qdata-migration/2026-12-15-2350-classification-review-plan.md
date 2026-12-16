---
status: active
mission: qdata-migration
work-item: M10-WI52
verify: [ledger, baseline, regression, docs]
---

# M10-WI52 分类逐项审阅与台账锚点复核计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M10-WI52；`docs/requirements/qdata-capability-preservation.md`；`docs/references/qdata-1.6.11/README.md`；qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 的[初始化脚本](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/sql/mysql/initialization/latest初始化.sql#L1115)。
> Related: WI46（生成 1.6.11 候选分类并明确把逐项审阅交给本项）、WI48、WI49、WI50（三份计划的 `## Deferred But Adjudicated` 把台账行号锚点漂移交给本项；WI47 的交接在它的闭环回执里）、WI51（与本计划同批执行，在其之后执行）、WI38 与 WI40 至 WI45（各业务域的逐项台账）、WI39（数据源域台账）。

## Current Baseline

- 本节的行号以 `e6031d1` 为准（仓库文件）或固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为准（快照文件）；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令。
- 所有者 2026-12-15 指示：「继续做WI51 和WI52，可以完成几个功能后再验证和审计。现阶段主要是做功能。」本计划与 M4-WI51 同批执行，评审、验证与闭环审计按批次安排，见下方「交付编排」。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 52，勾选 21、未勾选 31。WI52 在第 95 行（里程碑 M10「跨领域分类复核」只有这一条），依赖 WI46 已勾选；路线图的依赖图（第 113 到 123 行）只画了 M1 到 M9，没有 M10（`grep -n "M10" …` 只命中第 93 行的标题）。
- 仓库状态（2026-12-15 核对）：起草前主检出 `main` 与 `origin/main` 同为 `e6031d1`，工作区干净；`fnm exec --using=22 node tools/plan-status.mjs --list` 在起草前为 18 份计划（active 17、draft 1 为 M3-WI35），起草本计划与 WI51 计划后为 20 份。
- 分类基线现状（`docs/references/qdata-1.6.11/`）：
  - 两份分类文件各 185 行与 730 行数据（表分类 `qdata-1.6.11-table-classification.csv`、前端分类 `qdata-1.6.11-ui-source-classification.csv`），它们的 `domain`、`category`、`disposition`、`note` 四列逐列取自两份手工规则文件（`qdata-1.6.11-table-rules.csv`、`qdata-1.6.11-ui-source-rules.csv`），由 `/scripts/qdata-reference/build.mjs:1169-1196`（表）与 `:1231-1259`（前端）按名称左连接生成；脚本不按前缀或路径推导领域。
  - 1.6.11 两份规则文件的 `domain` 与表的 `category` 是从 1.6.9 逐行继承的（逐行比较 0 处差异），WI46 把 `disposition` 重置为「待定」并统一改写了备注。当前两份规则文件与两份分类文件里「待定」各有 185 与 730 行（`grep -c '待定' <文件>`），没有任何一行按 1.6.11 的源码重新裁定过。
  - 备注里带有可追溯快照锚点（「路径:行号」）的行：表分类 26 行（共 185），前端分类 25 行（共 730）（`tail -n +2 <规则文件> | grep -c -E '[A-Za-z0-9_./-]+\.(java|xml|vue|js|ts|sql):[0-9]+'`）。其余行的备注只有「领域及类别为旧版候选，须按新版源码逐项复核；迁移裁定待核对」加一段旧版备注。
  - 表分类的候选域：数据治理质量与元数据 43、系统与公共能力 79、基础管理 24、数据研发与集成 16、数据建模与标准 15、智能问数 3、数据服务 3、数据源与资产基础 2；候选类别里「业务模型」共 106 行（含基础管理 24 行等）。`backend_reference_count` 为 0 的表 157 张——这个计数区分大小写，而 Mapper XML 多以大写书写表名（口径见 `docs/references/qdata-1.6.9/README.md:29-38`）。
  - 在 1.6.11 快照的 `src/main` 下按表名不区分大小写整词检索（只读脚本，逐表执行 `git grep -il -w -e <表名> -- '*.java' '*.xml'`，再在 Java 文件里找 `@TableName("…")`）：185 张表里 101 张有 `@TableName`，30 张只在 XML 或其他 Java 代码里被引用，54 张在任何大小写下都没有引用。`@TableName` 出现在两个顶层模块的有 7 张——`da_asset`、`da_datasource`（`qdata-module-da` 与 `qdata-service-quality`）、`dpp_evaluate_log`、`dpp_quality_log`、`dpp_quality_task`、`dpp_quality_task_evaluate`、`dpp_quality_task_obj`（`qdata-module-dpp` 与 `qdata-service-quality`）。零引用的 54 张里有 4 张候选类别是业务模型：`att_bas_base`、`da_dashboard_config`、`da_discovery_table_log`、`da_doc`。
  - 前端分类的候选域：公共 243、数据治理质量与元数据 136、系统与公共能力 130、数据研发与集成 79、数据建模与标准 55、基础管理 45、数据服务 24、智能问数 16、数据源与资产基础 2。按角色：`page` 108（其中 69 个有关联菜单、39 个没有）、`view-component` 214（全部没有关联菜单——按定义它们就是未被菜单命中也未被路由引用的 views 下的 Vue 文件，`build.mjs:1242`）、`api` 151、`shared-component` 87，其余 `router`、`store`、`locale`、`util`、`layout`、`plugin`、`directive`、`composable`、`other` 共 170 个文件。
  - `build.mjs` 的断言：`assertTables`（`:1427-1459`）与 `assertUiSources`（`:1461-1501`）校验规则与源清单双向覆盖、`domain` 与 `disposition` 的取值集合（`:1272-1276`：表的处置是「保留为业务模型、映射到 ContiNew、历史只读、待定」，前端的是「待迁移、映射到 ContiNew、不迁移、待定」）以及「待定须有备注」；没有对备注内容的要求。它的测试 `/scripts/qdata-reference/build.test.mjs` 的写法是导入脚本导出的纯函数来断言。
  - `docs/references/qdata-1.6.11/README.md` 只有 16 行，没有「分类的取值与判定」一节，而 `docs/requirements/qdata-capability-preservation.md:32` 写着统计口径、分类取值与再生成方法见该说明；这些口径目前只写在 `docs/references/qdata-1.6.9/README.md:29-38`（其中第 33 行规定路由、状态、国际化、布局、插件、工具函数、跨域共享组件与根级文件归「公共」）。需求文档第 70 行与第 120 行写明「候选分类须结合新版来源逐项核对」。迁移裁定方面，1.6.11 说明的第 3 行写的是「迁移裁定为待定，尚需逐项审阅」，WI46 计划第 23 行写明不因名称或路径相同而继承迁移结论。
- 跨域版本差异的现状：数据只有 `qdata-1.6.11-tree-diff.csv`（3283 行：source-or-other 3151、sql 89、dependency 43）与 `qdata-1.6.11-content-diff.csv`（3283 行：prefix-only 3225、other-text 57、added 1）；`other-text` 的 57 个文件集中在公共方言、质量服务、研发 ETL、数据服务、项目服务与四组 i18n 属性文件。没有任何按域归纳的差异记录：`docs/analysis/` 里只有 `2026-12-11-1733-qdata-migration-progress.md:12-17` 提到发布说明层面的变化，`docs/testing/` 没有差异分析。数据源台账的 `dependency-review.md:17` 写着「质量域由 WI43 / WI52 处理」。
- 台账行号锚点现状（数据源台账 `docs/references/qdata-1.6.11/ledgers/datasource/`，也是目前唯一的域台账）：
  - 校验器 `/scripts/qdata-reference/ledger.mjs:438-455` 只检查 `qdata_evidence` 与 `wdata_evidence` 两列里证据引用的格式、路径存在与行号不超过文件行数，不检查被引用行的内容；切分 token 的规则在 `:192-196`（函数 `tokenizeCell`，目前没有导出）；域目录的 `scope.json` 不存在时退出码是 1（`:928`）。备注列里也有证据引用，但只在 `types.csv`：它有 21 行在备注里引用 `docs/logs/2026/12-12.md` 的行，其余四个台账文件的备注列没有测试记录或日志的引用；对测试记录的引用集中在 `wdata_evidence` 列（`apis.csv` 4 行、`pages.csv` 30 行、`types.csv` 2 行）（逐文件解析备注列与 `wdata_evidence` 列，按 `docs/(testing|logs)/` 开头的「路径:行号」计数）。仓库里没有任何锚点漂移的检查脚本（`ls tools/` 只有 `age-drift`、四个文档检查、`code-stats`、`commit-plan`、`consumer-ledger`、`plan-status`）。
  - 以「台账行最后一次提交时被引用行的内容」为基线逐个比较（只读脚本：对每行取 `git blame -L`，再比较 `git show <提交>:<路径>` 的第 N 行与当前第 N 行），在 `e6031d1` 上有 **191 处锚点指向的内容已变，分布在 183 行**（`apis.csv` 19、`fields.csv` 3、`menus.csv` 9、`pages.csv` 152；按被引用文件：`docs/design/datasource-management.md` 57、`datasource-list.tsx` 49、`datasource-form.tsx` 46、`DatasourceService.java` 22、`DatasourceController.java` 10、`apps/web/src/lib/api/datasource.ts` 7；按写入这些行时的提交：WI18 154、WI46 28、WI47 7、WI48 2），越界 0 处。WI51 执行后这个数字还会增加，本计划执行时以脚本现算为准。
  - `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md:59` 写明「已值得提升为检查脚本」，并称「检查脚本的编写由协调者排期」。WI48、WI49、WI50 三份计划的 `## Deferred But Adjudicated` 与 WI47 的闭环回执（`docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md:223`）都把漂移交给本项。
- 验证基线（`docs/context/project-context.md:52-54`）：后端 `mvn verify` 88 项、模拟套件 43 项、权限套件 19 项、Doris 套件 1 项。参考脚本的回归测试在 WI46 的计划里绑定为 `node --test scripts/qdata-reference/*.test.mjs` 与 `python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'`，需要两个快照的环境变量。
- `regression` 键的现状（2026-12-16 在 `e6031d1` 上运行）：`node --test scripts/qdata-reference/*.test.mjs` 25 项里 24 项通过、1 项失败。失败的是 `/scripts/qdata-reference/ledger.test.mjs:97` 的用例「正式台账检查拒绝旧版表头或无关目标行冒充菜单证据」：它断言 `menus.csv` 含一串连写的证据引用（菜单补丁、路由文件与 `DatasourceService.java` 第 80 行），这串引用自 `919be2e`（WI18 的交付）起已不在台账里（`git log -S'DatasourceService.java:80' -- docs/references/qdata-1.6.11/ledgers/datasource/menus.csv` 只命中 `2defc7a` 与 `919be2e`），而这个用例只在 WI46 的验证键里绑定过，之后改动台账的交付都没有再跑它，所以一直没有被发现。同一用例还把 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx:22` 这一引用写死，WI51 改动该文件时只要在它之前增减一行就会再失效一处。`python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` 3 项通过，但会在 `/scripts/qdata-reference/` 下留下未跟踪的 `__pycache__/`。

## Goals

- 仓库有一份锚点漂移检查脚本：按「台账行最后提交时被引用行的内容」发现漂移，接入 `ledger` 验证键，让漂移在验证阶段就被拦住，而不是靠闭环审计事后数出来。
- 数据源台账里全部漂移的行号锚点按内容重新定位，检查脚本在已提交的树上报告 0 处漂移。
- 185 张表与 730 个前端文件的候选域与类别逐项有可追溯的依据：每行的备注指向与这一行相关的具体位置（1.6.11 快照里的位置，或由快照生成的清单里的行），与依据不符的候选被更正，仍有疑问的写明待核事项与承接工作项；生成脚本的断言保证以后每一行都带与它相关的依据。
- 1.6.9 到 1.6.11 的跨域版本差异有一份按域归纳的记录，未决项逐条有承接方。
- 1.6.11 的对照说明补上分类的取值与判定，需求文档、路线图依赖图与台账里的相关表述与现状一致。

## Non-Goals

- 不做迁移裁定：分类审阅只确认或更正「候选域与类别」并记录依据，`disposition` 一律保持「待定」；某张表或某个文件是否保留，由各业务域台账经所有者确认后决定。
- 不建其他业务域的台账（WI38、WI40 至 WI45 承接），不重跑 qData，不据此声称上游运行等价。
- 不修改数据源台账各行的状态与说明，除非重新定位时发现证据已不成立（此时只更正证据并写明原因）。
- 不改 `docs/design/datasource-management.md` 与任何被台账引用的源码——重新定位只改台账里的引用。
- 不改 `tree-diff`、`content-diff` 等清单的生成脚本；`prefix-only` 的 3225 个文件只做有记录的抽样，不逐文件审阅。
- 不运行或构建 qData 快照，不在快照目录内写任何文件。

## Task Route

- Type: `reference-data maintenance`（台账与分类基线的审阅、检查脚本与记录）加两个小型只读工具的实现。
- Owner Docs: `docs/requirements/qdata-capability-preservation.md`（分类核对的方法与现状）、`docs/references/qdata-1.6.11/README.md`（对照材料的说明）；核对 `docs/context/project-context.md`、`docs/context/codebase-map.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，新脚本的写法参照 `/scripts/qdata-reference/ledger.mjs` 及其测试 `/scripts/qdata-reference/ledger.test.mjs`；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：本项不触碰任何 `ask first` 的受保护区域。快照是只读且不可信的输入：只读取已提交对象，不执行其中的代码。受保护区域一律不碰。

## Infrastructure And Config Prereqs

- 快照：1.6.11 固定快照在 `/private/tmp/wdata-qdata-v1611`（先核对 HEAD 为固定提交且 `status --porcelain` 为空），经 `QDATA_SNAPSHOT_DIR` 传入；1.6.9 旧快照在仓库之外，位置见 `docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md:228`，HEAD 应为 `5a455b421e07c1ac567930b6e7547e3f4c110e23`，经 `QDATA_OLD_SNAPSHOT_DIR` 传入，只读。任一快照缺失或不符时停止并报告，不回退、不复制、不在其中写入。
- 前置：仓库根的 Node 用 `fnm exec --using=22`；`python3` 可用。本计划不需要 Docker、数据库或浏览器。
- 索引与工作区纪律：全程保持真实 Git 索引为空（不 `git add`），乱码检查使用 `_tmp/age-docs.index` 临时索引并在用后删除。`build.mjs` 默认把产物写到 `_tmp/`，`--write` 只改 `docs/references/qdata-1.6.11/` 下的派生清单；运行前确认工作区里没有别的未提交改动会被它覆盖。python 单测一律带 `PYTHONDONTWRITEBYTECODE=1` 运行，运行后确认 `/scripts/qdata-reference/` 下没有 `__pycache__/`。新建文件以单个换行结束，不得有行尾空白（交付工具在暂存后才做这项检查）。
- 交付编排（所有者 2026-12-15 决定按批次验证与审计）：
  - 本计划与 M4-WI51 的计划合并派发一次独立评审；WI51 先执行，本计划在其代码定稿之后执行（它改动的文件会让台账锚点再漂移一批）；两项都完成后，协调者在同一个工作树上运行两份计划的全部验证键，一次独立闭环审计覆盖两份计划，然后连续两笔提交并一起推送。推送仍只发生在审计通过之后。
  - 本计划的路径清单包含它独占的文件——`/scripts/qdata-reference/` 下新增与修改的脚本和测试（锚点检查、候选依据、`build.mjs` 及其测试，必要时为导出 `tokenizeCell` 改动的 `/scripts/qdata-reference/ledger.mjs`，以及修复写死锚点用例的 `/scripts/qdata-reference/ledger.test.mjs`）、两份规则文件与两份派生的分类文件、`docs/references/qdata-1.6.11/README.md`、新增的差异记录、`docs/analysis/README.md`、`docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/guides/runtime-environment.md`、本计划——以及与 WI51 共用的文件：数据源台账目录下被改动的全部文件、`docs/roadmaps/qdata-migration-roadmap.md`、执行当日的测试记录与日志、`docs/logs/index.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`。这些共用文件里 WI51 写下的内容随本计划的那笔提交入库，本计划执行时不得改动或回退它们；本计划的提交说明写明它携带了 WI51 的台账行、测试记录、日志与验证基线的更新。
  - 路线图的勾选时点：路线图文件在本计划的载荷里，而交付工具只对「本计划自己的复选框」做归一化（`tools/commit-plan.mjs:48-50`）。所以批次末尾第一次取快照之前，协调者先完成三件事——勾选路线图的 WI51 与 WI52 两个复选框、更新 `## Current Baseline` 的概述、在依赖图里补上 M10——再取两份快照；审计不通过时撤销勾选并重新来过。WI51 的交付被阻断时本计划照常可以交付；本计划的交付被阻断时不推送 WI51 的那笔提交（它单独入库会让台账与验证基线落后于代码）。
  - 批次末尾本计划的 `ledger` 键通过，对刚刚重新定位的行来说是构造性的：这些行在交付时都未提交，脚本对它们只查行号。所以这些行的内容证据以 Phase 2 的人工复核清单为主；两笔提交之后、推送之前，协调者在已提交的树上再运行一次锚点检查，要求 0 处漂移，不为 0 则不推送，按返修处理。
  - 执行期间开发者自行运行所需的测试（`regression`、`baseline`、`ledger`），把结果写进执行记录；带载荷哈希的正式验证回执与闭环审计在批次末尾统一进行。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`，并设置 `QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611` 与 `QDATA_OLD_SNAPSHOT_DIR`；批次末尾与 WI51 的五个键一起运行）：
  - `ledger`: `node scripts/qdata-reference/ledger.mjs --check --domain datasource && node scripts/qdata-reference/anchors.mjs --check --domain datasource`。`ledger.mjs --check` 只证明台账结构与引用格式；被引用行的内容由 `anchors.mjs` 另行核对，它对未提交的行只查行号（见上面的交付编排）。
  - `baseline`: 先核对两个快照的身份——`test "$(git -C "$QDATA_SNAPSHOT_DIR" rev-parse HEAD)" = 389fd38ba9356273d38a95f09754611a4df77419`、`test -z "$(git -C "$QDATA_SNAPSHOT_DIR" status --porcelain)"`、`test "$(git -C "$QDATA_OLD_SNAPSHOT_DIR" rev-parse HEAD)" = 5a455b421e07c1ac567930b6e7547e3f4c110e23`、`test -z "$(git -C "$QDATA_OLD_SNAPSHOT_DIR" status --porcelain)"`——再执行 `node scripts/qdata-reference/source.mjs --check && node scripts/qdata-reference/build.mjs --check`。
  - `regression`: `node --test scripts/qdata-reference/*.test.mjs && PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'`
  - `docs`: `node tools/check-doc-timeliness.mjs && node tools/check-doc-references.mjs`；临时索引乱码检查 `rm -f _tmp/age-docs.index && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" git add -A -- docs && GIT_INDEX_FILE="$PWD/_tmp/age-docs.index" node tools/check-docs-garbled.mjs --blocking`，核对 `Scanned N docs files` 且真实索引为空。

## Phase 1 — 锚点漂移检查脚本

Targets: 新增的检查脚本 anchors.mjs 与它的测试 anchors.test.mjs（都放在 `/scripts/qdata-reference/` 目录）、`/scripts/qdata-reference/ledger.mjs`（仅为导出 `tokenizeCell`）、`docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`
Skill: none

- [x] Add: 新增检查脚本 anchors.mjs，用法 `--check` 或 `--print`，都必须带 `--domain <目录名>`（目录在 `docs/references/qdata-1.6.11/ledgers/` 下）。检查范围与判定：
  - 查两类引用：各台账 `wdata_evidence` 列（按表头定位列）里形如「路径:行号」且能解析到仓库内现有文件的引用；以及备注列里 `docs/testing/` 与 `docs/logs/` 下的「路径:行号」引用。`/` 开头的路径、快照内的路径、其他形状的文本都不查。token 的切分规则与 `ledger.mjs` 一致（复用它导出的 `tokenizeCell`）。
  - 行已提交：用 `git blame -L` 取该行最后一次提交，比较被引用行在那个提交时的内容与当前工作区的内容；比较前两边都去掉首尾空白并把连续空白压成一个（这是确定的归一化，避免纯格式化改动误报）。归一化后仍不同，或当前行号越界，即为漂移。
  - 行未提交（工作区改过的行）：取不到「写入时」的内容，只查行号不越界，并在输出里单列未提交的行数，说明这些行没有得到内容核对。
  - 无法核对的情形——被引用文件未被 Git 跟踪或已不存在、`git blame` 得到的提交对象读不到——单列报告，不计为通过。
  - `--print` 在标准输出逐条列出（台账文件、行号、引用、写入时的那一行内容），原内容在当前文件里按同样的归一化恰好有一处命中时附上建议行号；`--check` 在有漂移、越界或无法核对的条目时退出码 1 并打印按台账与按被引用文件的数量。退出码与 `ledger.mjs` 一致：域目录或它的 `scope.json` 不存在时退出码 1，不在 Git 仓库里时退出码 2；报告写标准输出，错误写标准错误。无漂移时退出码 0 并打印检查过的引用数与未提交的行数。
- [x] Decision: 基线取「台账行最后一次提交时被引用行的内容」，不另存指纹文件。理由：不需要多维护一份要与台账同步的文件，并且能直接覆盖已有的全部台账行。
- [x] Decision: 内容不同即判漂移，不做相似度豁免；只做确定的空白归一化。理由：相似度阈值无法机械复核；被引用的那一行被改写后，引用它的台账行本就该重新确认一次。连带成本如实估计：`DatasourceService.java` 这类文件在中间改一行，其后的锚点都会漂移，WI51 之后的确切数量由脚本现算并写进执行记录；降低成本的办法放在重新定位时做——把证据指向描述该行行为的具体段落，`--print` 给出建议行号让重定位可以半机械完成。
- [x] Proof: 新增测试 anchors.test.mjs（在临时 Git 仓库里造台账与被引用文件，结束时清理）：提交后改动被引用的行，`--check` 退出 1 且清单指到具体的台账行，原内容在新位置唯一命中时给出建议行号；只改空白时不报漂移；把引用改到新位置并提交后退出 0；行号越界时报出；未提交的行只查越界并单列；备注列里的测试记录引用会被检查、`/` 开头的路径与其他形状的文本不查；被引用文件未跟踪时单列；域目录不存在时退出 1。
- [x] Add: `docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md` 的预防清单与提升判断改为现状（检查脚本已落地，用法与判定如上），`docs/context/project-context.md` 的验证命令表加上锚点检查命令，`docs/context/codebase-map.md` 的 Scripts 行登记新脚本。

Exit Criteria:

- [x] 脚本在当前树上运行 `--check` 报告的漂移数等于 Phase 2 改动台账之前用同一脚本现算、并写进执行记录的数字；测试覆盖漂移、空白归一化、建议行号、越界、未提交行、备注列引用与不查的范围。

## Phase 2 — 数据源台账锚点重新定位

Targets: `docs/references/qdata-1.6.11/ledgers/datasource/` 下被改动的台账文件、`docs/references/qdata-1.6.11/ledgers/datasource/README.md`、`/scripts/qdata-reference/ledger.test.mjs`、执行当日的测试记录 docs/testing/YYYY/MM-DD.md（同日已有文件则只在末尾追加）
Skill: none

- [x] Add: 在 WI51 的代码定稿之后运行 `anchors.mjs --print --domain datasource`，先把这个数字写进执行记录，再对清单里的每一条：在被引用文件里找到原来那一行内容现在的位置，把引用改过去；多条台账行共用一句概述的，改指到描述该行行为的具体段落；原来的陈述已不成立（行为被替换或移除）的，更正该行的证据，并在备注里写明原因；状态因此不再成立的，改回相称的状态并写明待核事项与承接工作项。
- [x] Fix: 重新定位后的台账运行 `ledger.mjs --check --domain datasource` 通过。重新定位让这些行处于未提交状态，脚本对它们只查行号，所以另做一次人工复核并把它作为这些行的主证据：按被引用文件分组，逐组打开被引用行，确认每条引用落在它所声明的行为上；复核清单（每组多少人、抽开了哪些行、结论）写进测试记录。
- [x] Add: 测试记录写明重新定位前的漂移数量（按台账与按被引用文件）、重新定位的条数、改指到具体段落的条数、证据被更正的行，以及人工复核的范围与结论。
- [x] Fix: `/scripts/qdata-reference/ledger.test.mjs` 的用例「正式台账检查拒绝旧版表头或无关目标行冒充菜单证据」不再把台账里的具体证据引用与行号写死在断言里（现状见 `## Current Baseline`）。该用例里写死的台账引用共五处（`menus.csv` 两处、`fields.csv` 一处、`pages.csv` 两处），全部改为从当前台账按内容选取断言所用的行与引用，不只修当前失败的那一处：取 `menus.csv` 里含多个引用的 `wdata_evidence` 单元格、整体替换成一个无关的引用，`pages.csv` 的详情字段引用按被引用行的内容定位；用例的检验目的不变（换成无关或错位的引用时正式检查必须退出 1）。修复放在重新定位之后，`regression` 键通过。在日志的记录评估里写明是否就此立经验：参考脚本的回归测试只在 WI46 的验证键里绑定过，此后改动台账的交付都没有运行它，失败一直没有被发现。

Exit Criteria:

- [x] `anchors.mjs --check --domain datasource` 对已提交的行报告 0 处漂移、对未提交的行报告的数量等于本次重新定位与 WI51 改写过的行数；台账统计块与 `ledger.mjs --check` 一致；修复后的 `ledger.test.mjs` 在重新定位后的台账上通过。

## Phase 3 — 表分类逐项审阅

Targets: 新增的只读工具 evidence.mjs 与它的测试 evidence.test.mjs（放在 `/scripts/qdata-reference/` 目录）、`docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv`、`docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv`、`/scripts/qdata-reference/build.mjs`、`/scripts/qdata-reference/build.test.mjs`
Skill: none

- [x] Add: 新增只读工具 evidence.mjs（读快照的已提交对象，只打印、不写文件），`--tables` 为 185 张表逐张列出候选依据：`@TableName` 所在的文件与行及其顶层模块、XML 或其他 Java 代码里引用该表的第一行、以及是否没有任何引用。它的测试 evidence.test.mjs 断言三类输出与多模块的情形。
- [x] Add: 用 `evidence.mjs --tables` 的输出为 185 张表逐张确定依据并写进规则文件的备注：
  - 只有一个模块有 `@TableName` 的表：取那一行，写明「路径:行号」与所在的模块；
  - `@TableName` 出现在两个模块的 7 张表：取与表前缀归属规则一致的那个模块（`da_*` 取 `qdata-module-da`，`dpp_*` 取 `qdata-module-dpp`），并在备注里写明另一个模块也映射了这张表；
  - 只在 XML 或其他 Java 代码里被引用的 30 张表：取第一处引用的行与其所在的模块；
  - 没有任何引用的 54 张表：以建表注释与表名前缀为依据，写明建表语句的行号；其中候选类别为业务模型的 4 张（`att_bas_base`、`da_dashboard_config`、`da_discovery_table_log`、`da_doc`）没有源码可以佐证，备注写「待核事项」与承接的未完成工作项。
  - 模块与业务域的对应关系按快照顶层目录的实际划分写进对照说明：`qdata-module-att` 对基础管理；`qdata-module-da` 对数据治理质量与元数据，其中数据源两表对数据源与资产基础；`qdata-module-dpp` 对数据研发与集成，其中 `dpp_quality_*` 对数据治理质量与元数据；`qdata-module-dp` 与 `qdata-module-dm` 对数据建模与标准；`qdata-module-dg`、`qdata-module-mc` 与 `qdata-service-quality` 对数据治理质量与元数据；`qdata-module-ds` 与 `qdata-api-ds` 对数据服务；`qdata-module-ai` 与 `qdata-service-ai` 对智能问数；`qdata-executor-etl` 对数据研发与集成；`qdata-module-system`、`qdata-framework` 与 `qdata-server` 对系统与公共能力。其中 `qdata-executor-etl`、`qdata-api-ds`、`qdata-service-ai` 里没有 `@TableName`，这三条对应只用于解释 XML 与其他引用。
- [x] Fix: 候选域或类别与依据不符的行，在规则文件里更正并在备注写明更正原因；依据不足以判定的保持原候选，备注写「待核事项：具体事项；承接：WI编号」（工作项须存在且未完成）。（审阅结果：185 行无一与依据矛盾，未发生更正；4 张零引用业务模型表按本项写待核事项，见 `## Execution`。）
- [x] Decision: `disposition` 一律保持「待定」，不恢复 1.6.9 的候选处置。理由：模块归属只能支撑「属于哪个业务域」，推不出「保留为业务模型」或「映射到 ContiNew」这类迁移裁定；WI46 把处置重置为待定，而恢复它需要各域台账经所有者确认。1.6.9 的候选处置写进备注，供各域工作项接续。（按此执行：185 行 disposition 全部保持「待定」，1.6.9 处置逐行写入备注。）
- [x] Add: `build.mjs` 的 `assertTables` 增加一条断言：规则文件每一行的备注至少含一个「路径:行号」引用，文件在快照里存在、行号不超过文件行数，且被引用的那一行包含这张表的表名（不区分大小写）。判定提成导出的纯函数，`build.test.mjs` 补上缺引用、文件不存在、行号越界、被引用行与这张表无关（例如填 `pom.xml:1`）四种反例。
- [x] Proof: 运行 `build.mjs --write` 重新生成表分类文件，再运行 `baseline` 键通过；审阅结果（按域的行数、更正的行、保持原候选但带待核事项的行及其承接）写进对照说明或测试记录。（已写入 `docs/testing/2026/12-16.md` 的「表分类逐项审阅（M10-WI52 Phase 3）」一节。）

Exit Criteria:

- [x] 185 行的备注都有与这张表相关的可追溯位置；`baseline` 与 `regression` 键通过。（185 行备注共 192 处引用全部经新断言核对：文件在快照、行号不越界、被引用行含表名；两个键的实测见 `## Execution`。）

## Phase 4 — 前端文件分类逐项审阅

Targets: `evidence.mjs` 与它的测试（增加 `--ui`）、`docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv`、`docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv`、`/scripts/qdata-reference/build.mjs`、`/scripts/qdata-reference/build.test.mjs`
Skill: none

- [x] Add: `evidence.mjs --ui` 为 730 个文件逐个列出候选依据，依据随文件角色而不同：
  - `api` 文件：文件里第一个请求的路径与行号，以及引用它的页面所在的目录；
  - 有关联菜单的 `page`（69 个）：关联的菜单编号，并引用清单 `docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv` 里该菜单的那一行（它的 `expected_view_path` 含这个文件的路径，满足下方断言的相关性要求）；
  - 没有关联菜单的 `page`（39 个）与全部 `view-component`（214 个）：`src/router` 里引用它的行；路由也没有引用的，取引用它的页面或上级组件的路径与 import 行，业务域取引用方所在的目录（`view-component` 按定义就没有菜单或路由引用，上一稿的规则对它们落空）；
  - `shared-component`：引用它的页面所在的目录与其中一处引用的行；
  - `router`、`store`、`locale`、`util`、`layout`、`plugin`、`directive`、`composable`、`other`：业务域按 `docs/references/qdata-1.6.9/README.md:33` 取「公共」，依据是文件里第一个导出或定义所在的行。
- [x] Fix: 依据指向的业务域与候选不符的行（例如文件在某个域的目录下、实际只被另一个域的页面引用），在规则文件里更正并写明原因；依据不足以判定的保持原候选并写「待核事项：具体事项；承接：WI编号」。（审阅结果：14 行更正、131 行待核事项，明细见 `## Execution` 与测试记录。）
- [x] Decision: `disposition` 一律保持「待定」，理由与表分类相同；1.6.9 的候选处置写进备注。（730 行 disposition 全部保持「待定」，1.6.9 处置逐行写入备注。）
- [x] Add: `build.mjs` 的 `assertUiSources` 增加断言：每行备注至少含一个「路径:行号」引用，被引用的文件在快照里存在、或是 `docs/references/qdata-1.6.11/` 下由快照生成的清单（不含被审阅的分类与规则工件本身，引用它们是循环论证；实现按第 3 轮评审收紧为两份分类文件与两份规则文件都排除），行号不超过文件行数，且被引用的位置要么在这个文件自己里面，要么是一行含有这个文件路径的内容（完整路径，或 `@/` 别名、相对路径、根相对路径说明符解析到本文件；引用它的代码，或由快照生成的清单里记录它的那一行）；判定提成导出的纯函数，`build.test.mjs` 补反例。
- [x] Proof: 运行 `build.mjs --write` 重新生成前端分类文件，再运行 `baseline` 键通过；审阅结果（按域与角色的行数、更正的行、带待核事项的行及其承接）写进对照说明或测试记录。（已写入 `docs/testing/2026/12-16.md` 的「前端文件分类逐项审阅（M10-WI52 Phase 4）」一节。）

Exit Criteria:

- [x] 730 行的备注都有与这个文件相关的可追溯位置；`baseline` 与 `regression` 键通过。（730 行备注共 894 处引用全部经新断言核对：清单通道 204 处、快照通道 690 处，逐处核对存在性、行号与相关性；两个键的实测见 `## Execution`。）

## Phase 5 — 跨域版本差异记录

Targets: 新增的差异记录 docs/analysis/YYYY-MM-DD-HHMM-wi52-cross-domain-version-diff.md、`docs/analysis/README.md`、`docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md`
Skill: none

- [x] Add: 写一份按域归纳的版本差异记录（方法与体例参照 `docs/guides/discussion-writing.md` 与 `docs/analysis/` 下既有的分析文档），内容包括：
  - 范围与方法：两个固定快照的提交、`tree-diff` 与 `content-diff` 的口径与局限（照 `docs/references/qdata-1.6.11/README.md:12-14` 的边界写），读取旧快照的只读命令；
  - `other-text` 的 57 个文件与新增的 1 个文件：逐文件写明变化的要点与所属的业务域（公共方言、质量服务、研发执行与任务、数据服务、项目服务、资产预览与质量页面、i18n），以及这一变化是否触及 w-data 已有的裁定或已交付的行为；
  - `prefix-only` 的 3225 个文件：按固定步长抽样（写明命令、步长与样本量），确认开头变化的性质，结论限定在抽样范围内；
  - 依赖声明变化的 43 条与 SQL 变化的 89 条：要点与所属的域；
  - 未决项：逐条写明事项与承接工作项（如 WI40、WI43）或具名责任人，不用占位。
- [x] Fix: `docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md:17` 的「质量域由 WI43 / WI52 处理」按审阅结果改写：本项确认了什么，仍由 WI43 承接什么。
- [x] Add: 在 `docs/analysis/README.md` 登记新记录。

Exit Criteria:

- [x] 差异记录里的每个数字都能用记录里写明的命令复算；未决项都有承接方。

## Phase 6 — 文档对齐与记录

Targets: `docs/references/qdata-1.6.11/README.md`、`docs/requirements/qdata-capability-preservation.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`、执行当日的日志文件 docs/logs/YYYY/MM-DD-qdata-migration.md、`docs/logs/index.md`
Skill: none

- [x] Add: `docs/references/qdata-1.6.11/README.md` 补「分类基线的取值与判定」一节（现在时）：八个业务域与「公共」的取值、表与前端文件各自按角色取依据的规则、模块与业务域的对应关系、处置一律为待定且由各域台账经所有者确认、每行备注必须带与它相关的可追溯位置（快照里的位置，或由快照生成的清单里的行）的约定，以及再生成、校验与锚点检查的命令。
- [x] Add: `docs/requirements/qdata-capability-preservation.md` 第 70 行与第 120 行按现状改写：候选域与类别已按 1.6.11 来源逐项审阅，依据见规则文件，迁移裁定仍为待定，未决项见差异记录与各行的待核事项。
- [x] Add: `docs/context/project-context.md` 与 `docs/context/codebase-map.md` 同步新脚本、新的 `ledger` 键命令与核实日期；`docs/guides/runtime-environment.md` 无需更新时在执行备注中写明。
- [x] Add: 在执行当日的日志文件写入本项条目并同步 `docs/logs/index.md`：本计划的 AI 决定（漂移基线的取法、内容不同即判漂移且只做空白归一化、把证据改指到具体段落、处置一律保持待定、依据随文件角色而不同、抽样而不到文件、共用文件随本计划的提交入库）、重复或返工、记录评估（是否需要 bug note 与 durable lesson，否定结论也要写）与验证状态一行。

Exit Criteria:

- [x] 对照说明、需求文档、验证基线与差异记录相互一致；`docs/logs/` 已更新，记录评估已写。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验，不设复选框。

## Execution

- Previous executor: s-wi52-exec-01（Phase 1 与 Phase 2）
- Phase 1: 新增 `scripts/qdata-reference/anchors.mjs`：`--check` 与 `--print` 都必须带 `--domain`；检查 `wdata_evidence` 列（按表头定位）里解析到仓库内现有文件的「路径:行号」引用与备注列里 `docs/testing/`、`docs/logs/` 下的引用，token 切分复用 `scripts/qdata-reference/ledger.mjs` 导出的 `tokenizeCell`（该文件唯一的改动是把这个函数加进末尾 export 列表）；基线取台账行最后一次提交（整文件一次 `git blame --porcelain` 得到每行的写入提交）时被引用行的内容，与当前工作区内容比较前两边去首尾空白并把连续空白压成一个；归一化后不同或行号越界即漂移；未提交的行只查行号越界并按行数单列；被引用文件不存在、未被 Git 跟踪或写入提交里读不到的条目单列为无法核对并计入 `--check` 退出 1；退出码 0/1/2 与 `ledger.mjs` 对齐，报告写标准输出、错误写标准错误。
- Phase 1: `fnm exec --using=22 node --test scripts/qdata-reference/anchors.test.mjs` 7 项全部通过（临时 Git 仓库造台账与被引用文件，用后清理）。
- Phase 1: `regression` 键（`QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611` 与 `QDATA_OLD_SNAPSHOT_DIR=/Users/wuxi/workspace/w-project/upstreams/qdata` 都设置）：`fnm exec --using=22 env … node --test scripts/qdata-reference/*.test.mjs` 32 项中 31 项通过、1 项失败——失败的正是 `## Current Baseline` 记录的既有失败（`scripts/qdata-reference/ledger.test.mjs` 的「正式台账检查拒绝旧版表头或无关目标行冒充菜单证据」，Phase 2 的 Fix 项修复）；`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` 3 项通过，运行后 `scripts/qdata-reference/` 下没有 `__pycache__/`。
- Phase 1: `ledger.mjs --check --domain datasource` 通过（exit=0），导出 `tokenizeCell` 未改变校验行为。
- Phase 1: Phase 2 改动台账之前的现算基线（在 WI51 代码定稿后的当前树上运行 `fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`，退出码 1）：内容核对 407 处，漂移 189 处，越界 0 处，未提交 46 行（106 处仅查行号，未做内容核对），无法核对 0 处；按台账 `pages.csv` 160、`apis.csv` 17、`menus.csv` 9、`fields.csv` 3；按被引用文件 `docs/design/datasource-management.md` 57、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx` 47、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx` 31、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 20、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-project-picker.tsx` 20、`apps/web/src/lib/api/datasource.ts` 6、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java` 5、`apps/web/src/lib/api/project.ts` 3。未提交的 46 行与 WI51 改写的 46 行（`apis.csv` 5 行、`pages.csv` 41 行）一致。
- Phase 2: 重新定位：189 条引用分布在 174 个台账行（`apis.csv` 16、`fields.csv` 3、`menus.csv` 9、`pages.csv` 146），全部按内容改到当前被引用文件中的位置——110 条按 `anchors.mjs --print` 的唯一命中建议行号机械改指、79 条人工定位；去向：owner doc 具体表格行/段落 29 条（`md:25→27` 研发入口行、`md:29→31` 导入导出行、`md:30→32` 独立关联接口行、`md:21→23` 入口与项目语义段）、代码迁到别的文件 37 条（list→`datasource-columns.tsx` 24 条、form→`datasource-project-picker.tsx` 13 条）、同文件内平移或改位 95 条。共用概述的 28 行（同引 owner doc 第 5 行旧版切片概述）经逐行核对仍由改写后的第 5 行范围段承载，引用保持第 5 行并在备注写明复核结论（2026-12-16）——这是唯一的证据更正；无需改回状态、无新增待核事项或承接工作项。
- Phase 2: 人工复核（未提交行的主证据）：按被引用文件分 9 组、每组 1 人（本执行者），逐组打开 84 个不同的被引用行（owner doc 5、`datasource-columns.tsx` 14、`datasource-list.tsx` 15、`datasource-form.tsx` 12、`datasource-project-picker.tsx` 15、`apps/web/src/lib/api/datasource.ts` 4、`apps/web/src/lib/api/project.ts` 2、`DatasourceService.java` 12、`DatasourceController.java` 5），逐条对照台账行的声明。发现并纠正 6 条机械建议错位：`list.tsx:107` 写入时内容为裸 `<Button`，唯一命中 270 行是批量删除按钮而非搜索区查询/重置按钮，`pages.csv` 第 9、100、101、128、204、205 行改指 326（查询）与 329（重置）。复核清单与结论已写进 `docs/testing/2026/12-16.md` 的追加节。
- Phase 2: 修复 `scripts/qdata-reference/ledger.test.mjs` 用例「正式台账检查拒绝旧版表头或无关目标行冒充菜单证据」：五处写死台账引用全部改为按当前台账与 `scope.json` 按内容选取（菜单种子锚点按 `menus.seedCsv` 前缀选取、菜单多引用单元格取已映射行中引用最多者整体替换、字段证据取保留行单元格整体替换、接口函数锚点按 `apiFile` 前缀选取、详情字段引用按被引用行内容定位），用例目的不变，保留原有「已实现待验证改已实现并验证而无通过记录」反例。
- Phase 2: `regression` 键（两个快照变量均设置）：`node --test scripts/qdata-reference/*.test.mjs` 32 项全部通过（含 `anchors.test.mjs` 7 项与修复后的 `ledger.test.mjs` 9 项）；`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` 3 项通过，`scripts/qdata-reference/` 下无 `__pycache__/`。
- Phase 2: 收尾检查：`ledger.mjs --check --domain datasource` 通过（exit=0，统计块与台账一致）；`anchors.mjs --check --domain datasource` 退出码 0——内容核对 138 处、已提交行漂移 0 处、越界 0 处、未提交 220 行（WI51 的 46 行 + 本次重新定位的 174 行，377 处仅查行号）、无法核对 0 处，符合本阶段退出条件。
- Phase 2: 事务项移交：本阶段 Fix 项要求在日志的记录评估里写明是否就此立经验（参考脚本回归测试只在 WI46 的验证键里绑定过、此后改动台账的交付未再运行它）；日志文件 `docs/logs/2026/12-16-qdata-migration.md` 不在本执行者被允许改动的文件清单内，该记录评估留给 Phase 6 执行者或协调者补写。
- Previous executor: s-wi52-exec-02（Phase 3 与 Phase 4）
- Phase 3: 新增 `scripts/qdata-reference/evidence.mjs`：`--tables` 从 `QDATA_SNAPSHOT_DIR` 快照的已提交对象（`git ls-tree -r` + `cat-file --batch`）读取，只打印、不写文件；对 `qdata-1.6.11-schema-tables.csv` 的每张表在全部顶层模块 `*/src/main` 的 `.java/.xml` 里按表名不区分大小写、整词（标识符 token 全等）检索，输出 `@TableName` 逐模块首行（含文件路径与行号）、无 `@TableName` 时按文件路径排序的第一处引用、零引用时附建表语句行号与表注释；期望提交可用 `EVIDENCE_EXPECTED_COMMIT`、仓库清单位置可用 `EVIDENCE_REPO_ROOT` 覆盖（仅测试用）；快照 HEAD 不符或工作区不干净退出 2，参数错误退出 1。
- Phase 3: 新增 `scripts/qdata-reference/evidence.test.mjs` 4 项全部通过（`fnm exec --using=22 node --test scripts/qdata-reference/evidence.test.mjs`）：临时 Git 快照仓库与临时仓库根造数据，断言三类输出（TN/REF/NONE）、多模块双 TN、整词不误命中（`gamma_tblx` 不算 `gamma_tbl`）、大小写注解值（`BETA_TBL`）、`--ui` 各角色依据与 NOLIST 兜底、参数缺失退出 1、提交不符/工作区不干净退出 2；用后清理。
- Phase 3: 真实快照现算（`fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/evidence.mjs --tables`，日志 `_tmp/wi52-tables-evidence.log`）：185 张表 = `@TableName` 单模块 94 + 多模块 7 + 仅 XML/其他 Java 引用 30 + 零引用 54，与计划基线（101 含 7 张多模块、30、54）一致；7 张多模块表名单与基线逐张一致（`da_asset`、`da_datasource`、`dpp_evaluate_log`、`dpp_quality_log`、`dpp_quality_task`、`dpp_quality_task_evaluate`、`dpp_quality_task_obj`，均为 qdata-module-da 或 qdata-module-dpp 与 qdata-service-quality 并存）。`@TableName` 所在模块计数：qdata-module-att 20、qdata-module-da 24、qdata-module-dg 2、qdata-module-dm 6、qdata-module-dp 9、qdata-module-dpp 18、qdata-module-ds 2、qdata-module-mc 12、qdata-module-system 5、qdata-module-ai 3、qdata-service-quality 7；`qdata-executor-etl`、`qdata-api-ds`、`qdata-service-ai` 无 `@TableName`（与计划表述一致）。
- Phase 3: 逐行审阅：按「前缀归属域」与「证据模块归属域」两个口径对 185 行全量比对（脚本 `_tmp/wi52-table-review.txt`，120 行 OK、65 行 CHECK 逐行复核）。结论：候选域与类别无一与依据矛盾，0 行更正；65 行 CHECK 的构成——54 张零引用表无模块证据（按计划的建表注释+前缀口径，其中 47 张注释非空、7 张注释为空如 `huiyuan_*`）、7 张多模块按前缀取模块、3 张 `system_*` 仅被基础管理域 Mapper 关联查询引用、`att_job_cat` 仅被 qdata-framework 的 `TaskCatEnum` 枚举引用，四类都不构成更正理由，后 4 行在备注写明原因。类别口径另做一遍前缀惯例核对（qrtz/jimu/rep_demo/huiyuan/gw_b_stinfo/system/onl 等），5 处差异（`ca_cert`、`ca_subject`、`container_server`、`message_template`、`rel_user_auth_product`）均为「按表注释取框架与系统」的规则内情形，非矛盾。
- Phase 3: 备注批量写入用 `_tmp/wi52-merge-table-notes.mjs`（一次性脚本，不进仓库）按模板重写 185 行备注：TN 单模块/多模块（按前缀取 `qdata-module-da` 或 `qdata-module-dpp`，写明另一模块也映射）、REF 首处引用、NONE 建表语句行号（引用 `sql/mysql/initialization/latest初始化.sql:<行号>`）+ 表注释 + 前缀；每行附「1.6.9 候选处置：<取值>」（取自 `docs/references/qdata-1.6.9/qdata-1.6.9-table-rules.csv`）与「迁移裁定保持待定，由各业务域台账经所有者确认」。4 张零引用业务模型表写待核事项与承接：`att_bas_base`→WI38，`da_dashboard_config`、`da_discovery_table_log`、`da_doc`→WI42（三张承接表在路线图第 32、75 行，均未勾选）。`disposition` 185 行全部保持「待定」。
- Phase 3: `build.mjs` 的 `assertTables` 增加备注引用断言：判定提成导出纯函数 `extractNoteRefs` 与 `checkTableNoteRefs`（备注至少一个「路径:行号」引用；每个引用文件在快照里、行号不越界、被引用行含该表名，不区分大小写）；`assertTables` 先收集被引用路径读快照行再逐行核对。`build.test.mjs` 新增 1 项用例覆盖正面（含大写表名）与四种反例（缺引用、文件不存在、行号越界、被引用行与表无关如 `pom.xml:1`，多引用一处不相关即报），现 2 项全部通过。
- Phase 3: Proof：`fnm exec --using=22 env QDATA_SNAPSHOT_DIR=… node scripts/qdata-reference/build.mjs --write --only tables` 重新生成 `qdata-1.6.11-table-classification.csv`（92868 字节，--write 前确认 `git status` 里无其他会被覆盖的清单）；`baseline` 键通过——两个快照身份核对通过（1.6.11 HEAD `389fd38b…`、1.6.9 HEAD `5a455b42…`、两个 `status --porcelain` 均空），`source.mjs --check` exit=0，`build.mjs --check` exit=0（五份清单逐字节一致，其中表清单断言输出「规则文件覆盖 185 张表；零后端引用的表 157 张」「表备注引用 192 处、涉及快照文件 134 个，逐处核对行号与表名」）；`regression` 键通过——`node --test scripts/qdata-reference/*.test.mjs` 37 项全部通过（较 Phase 2 的 32 项新增 evidence.test.mjs 4 项与 build.test.mjs 1 项），`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` 3 项通过，`scripts/qdata-reference/` 下无 `__pycache__/`。审阅结果已写入 `docs/testing/2026/12-16.md` 追加节。
- Phase 4: `evidence.mjs` 增加 `--ui`：file_role 判定与 `build.mjs` genUiSources 同口径（menuHit∪routeRef 为 page，views 非命中为 view-component）；菜单命中读 `qdata-1.6.11-menu-view-match.csv` 的 exact 行并给出该行在清单文件里的记录行号；路由引用与 import 图从「注释内容替换为等长空格」的文本提取（`blankComments`），行号与原文件一致——初稿用 `stripJsComments` 会把块注释连同换行删除，路由模块许可头之后的所有行号整体上移（真实数据 68 处引用行号漂移），已修复并重新生成全部日志，引用边集合与计数不变；api 文件首个请求行按 `url:` → 含 request 的引号路径 → `http(` → `WebSocket` 四级提取；公共类角色取首个导出/定义行；无菜单、路由、import 引用的文件给 `qdata-1.6.11-ui-source-files.csv` 清单行兜底（NOLIST）。
- Phase 4: 真实快照现算（日志 `_tmp/wi52-ui-evidence.log`）：730 个文件 = page 有关联菜单 69 + 无菜单 39（路由引用）+ view-component 214 + api 151 + shared-component 87 + 公共类 170，`menu_hit_rows=71`、`route_files=41`、`unresolved_route_refs=0`，与计划基线一致。
- Phase 4: 逐行审阅（按目录邻居一致性、共享组件引用方域集合、view-component/api 引用方域与候选对照三个口径全量比对）：**14 行更正**——12 个共享组件由「公共」改为唯一引用方所在域（`DeptTree/lazy`→质量、`IconSelect`→系统、`LogDialog`→质量、`MarkdownView`→问数、`OverflowTooltip`→质量、`SqlEditor/editor/index1`→质量、`SqlEditor/editorShow/index1`→研发、`SqlEditor/index`→服务、`SqlEditor/index1`→研发、`SqlEditor/index2`→问数、`Weather`→系统、`iFrame`→系统；均已核实无全局注册兜底），`views/dpp/components/MetadataSelectModal.vue` 研发→质量（只被 `views/da/asset/addAsset/index.vue:493` 引用，正是计划所举「文件在某个域的目录下、实际只被另一个域的页面引用」），`api/att/domain/domain.js` 基础→质量（文件内 7 处请求 URL 前缀全部为 `/mc/`，api 目录名与实际后端不符）；**0 行因依据矛盾之外的原因更正**。37 个 api 文件虽被其他域页面引用但不更正：api 目录镜像后端模块，经抽查 URL 前缀佐证（`dataDevCat`/`taskCat`/`projectUserRel` 均为 `/att/…`、`retriever` 为 `/app/…`），候选按后端归属维持。
- Phase 4: **131 行写待核事项**：零静态引用的文件（61 个 view-component、15 个 shared-component、53 个 api、2 个 views 局部脚本），备注引 `ui-source-files.csv` 清单行并写「待核事项：快照内无任何静态引用……；承接：<域台账 WI>」（基础 WI38、研发 WI40、质量 WI42、服务 WI43、问数 WI44、系统/公共 WI45，均在路线图且未勾选）。53 个无引用 api 经「模块路径干」全量检索复核：仅 3 处嫌疑且全部是注释掉的 import（如 `attDataDevCat.js` 是 `dataDevCat.js` 的平行副本、无人引用），零引用结论成立；2 个 iconfont 资源脚本只被同目录演示页 script 引用（`git grep` 佐证），按公共资源说明不挂待核事项；1 个路由模块（`router/dg/safety/desensitizationRules/index.js`）与 `utils/opBase.js` 亦无静态引用，因其域依据是角色而非使用、不挂待核事项，事实写进测试记录。
- Phase 4: 11 个 views 局部脚本（`data.js`/`registry.js`/`useCatManager.js` 等）的候选域是业务域而非「公共」：按计划该角色取「公共」的规则不覆盖 views 内域局部脚本，其所在目录与同域页面引用支撑现候选，逐行核对后全部维持原候选（9 个有同域引用方、2 个零引用挂待核事项），未按角色规则强制改「公共」——此为对计划该条 bullet 的解释性处理，已在测试记录写明理由。
- Phase 4: `build.mjs` 的 `assertUiSources` 增加备注引用断言：判定提成导出纯函数 `checkUiNoteRefs`（含 `lineReferencesSourcePath` 说明符解析与 `UI_NOTE_EXCLUDED_MANIFESTS` 排除清单——按第 3 轮评审收紧为两份分类文件与两份规则文件都排除）；引用格式统一经导出的 `noteRefToken`（文件名含空格的路径如 `ruleBase copy.vue` 用「」包裹，`NOTE_REF_RE` 相应增加「」分支）。`build.test.mjs` 新增 1 项 UI 用例（清单通道、自引用、`@/`/相对/根相对说明符解析为正面；缺引用、非快照非清单、被排除工件、越界、无关行为反例），文件现 3 项全部通过。
- Phase 4: Proof：`build.mjs --write --only ui-sources` 重新生成 `qdata-1.6.11-ui-source-classification.csv`（334926 字节）；`baseline` 键通过（两快照身份核对 + `source.mjs --check` exit=0 + `build.mjs --check` exit=0，五份清单逐字节一致，UI 断言输出「UI 备注引用 894 处（其中清单通道 204 处、快照通道 690 处），逐处核对存在性、行号与相关性」）；`regression` 键通过（`node --test scripts/qdata-reference/*.test.mjs` 38 项全部通过，较 Phase 3 增 build.test.mjs 1 项；python 3 项通过；无 `__pycache__/`）。更正后的候选域计数：公共 231（-12）、数据治理质量与元数据 142（+6）、系统与公共能力 133（+3）、数据研发与集成 80（+1）、数据服务 25（+1）、智能问数 18（+2）、基础管理 44（-1）、数据建模与标准 55、数据源与资产基础 2 不变；disposition 730 行全部保持「待定」。审阅结果已写入 `docs/testing/2026/12-16.md` 追加节。
- Executor: s-wi52-exec-03
- Phase 5: 新增 `docs/analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md`（复算计数：tree 3283 = modified 3282 + added 1，category source-or-other 3151 / sql 89 / dependency 43；content 3283 = prefix-only 3225 / other-text 57 / added 1；与计划基线一致）。`other-text` 57 个与新增 1 个文件逐文件列在按域分组的表中（公共方言与框架、研发执行与任务、项目服务、质量服务与质量页面、数据服务、智能问数与部署脚本），每行写明变化要点与是否触及 w-data 已有裁定或已交付行为；`prefix-only` 按 `tree-diff` 顺序每 25 条取 1 条，3225 条取 129 个样本，128 个为许可头注释改写、1 个（快照内 README.ja-JP.md）为版本徽章 1.6.9→1.6.11，样本内无代码行变化，结论限定在样本范围内；依赖类 43 条中 40 个 POM 仅许可头改写、3 个文件（快照内根 pom.xml、qdata-service-ai/pom.xml、qdata-ui/package.json）为版本标识 1.6.9→1.6.11；SQL 类 89 条全部仅许可头注释改写（dm/mysql 初始化 23+23、升级 17+17、docker/database 4、docker/demo 3、docker/dolphinscheduler 1、sql/dolphinscheduler 1）；未决项 7 条分别承接 WI42、WI40、WI38、WI43、WI45、WI44、WI42（均在路线图且未勾选），并记录快照内 qdata-ui/src/api/att/domain/domain.js 的 `/mc/` URL 与目录归属事实。记录内所有命令已照抄重放，输出与记录一致。
- Phase 5: `docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md` 第 17 行「质量域由 WI43 / WI52 处理」改写为：WI52 的跨域版本差异记录已核对质量服务与公共方言的静态变化范围、未触及数据源已交付行为且未验证运行行为，质量域逐项对照与运行验证由 WI42 承接，数据服务侧对公共方言的调用（`ApiMappingEngine`、`DsApiServiceImpl`）仍由 WI43 承接。原句把质量域归给 WI43 与路线图（WI42 数据治理、质量与元数据域；WI43 数据服务域）不一致，改写中分别列明，请协调者复核。
- Phase 5: `docs/analysis/README.md` 登记新记录链接与说明。
- Phase 6: `docs/references/qdata-1.6.11/README.md` 追加「分类基线的取值与判定」与「再生成、校验与锚点检查」两节（现在时）：八业务域与前端另加「公共」的取值、类别与 `file_role` 取值及处置一律待定、1.6.9 候选处置只作备注、表按 `@TableName` / 多模块前缀 / XML 或 Java 首处引用 / 零引用建表语句的备注依据、前端按各 `file_role` 的备注依据（含清单通道与排除四份被审阅工件本身）、「路径:行号」引用与含空格文件名的「」包裹、模块与业务域对应表，以及 `source.mjs --check`、`build.mjs --write`、`build.mjs --check`、`ledger.mjs --check --domain datasource`、`anchors.mjs --check --domain datasource` 与 `evidence.mjs --tables/--ui` 的命令和快照变量前提。
- Phase 6: `docs/requirements/qdata-capability-preservation.md` 第 70 行与第 120 行按现状改写：候选域与类别 / 角色已按 1.6.11 快照来源逐项审阅、依据见两份规则文件，迁移裁定仍为待定，未决项链接到 `docs/analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md` 与规则文件各行的待核事项；未写日期段落或改写其他句子。
- Phase 6: `docs/context/project-context.md` 验证命令表的 qData 台账行补齐 `ledger` 键完整命令（`fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`，注明先设置 `QDATA_SNAPSHOT_DIR`）并新增 `evidence.mjs --tables/--ui` 只读工具行；`docs/context/codebase-map.md` 的 Scripts 行加入 `/scripts/qdata-reference/evidence.mjs` 说明、台账行补充 `ledger` 验证键归属并把 Last Verified 更新为 `2026-12-16`，保留 WI51 已写的条数与其他行。`docs/guides/runtime-environment.md` 无需更新（该指南不涉及 qData 快照清单、分类规则、台账或锚点检查的运行环境，相关命令已写入 `docs/references/qdata-1.6.11/README.md` 与 `docs/context/project-context.md`）。
- Phase 6: 日志 `docs/logs/2026/12-16-qdata-migration.md` 在既有 WI51 条目之上新增 `### 2026-12-16（M10-WI52）` 节：AI 决定（锚点基线不另存指纹、内容不同即判漂移且只做空白归一化并把证据改指具体段落、处置一律待定与依据随文件角色而不同、`prefix-only` 固定步长抽样、共用文件随本计划提交入库、跨域未决项承接与 domain.js 归属事实）、重复（台账锚点漂移第四次；参考脚本回归失败自 WI18 起到本项才被发现）、返工（`evidence.mjs` 剥注释导致行号漂移）、记录评估（不需要 bug note；不另立 durable lesson，并明确回答参考脚本回归测试只在 WI46 验证键绑定过、后续未运行导致失败的结论与理由）与验证状态；`docs/logs/index.md` 的 12-16 行在 WI51 描述后追加 WI52 描述。
- Phase 6: 最终自测：`docs` 键通过（timeliness 63 docs 无发现；references 75 active docs，local=551、external=83、example=54；临时索引 garbled 扫描 150 docs，Candidate 0、Likely garbled 0，真实索引为空）；`baseline` 键通过（两快照身份核对 + `source.mjs --check` + `build.mjs --check` 五份清单逐字节一致）；`regression` 键通过（Node 38 项、Python 3 项，无 `__pycache__/`）；`ledger` 键通过（`ledger.mjs --check --domain datasource` PASS；`anchors.mjs --check --domain datasource` 内容核对 138 处、漂移 0、越界 0、未提交 220 行（377 处仅查行号）、无法核对 0）；差异记录全部命令已照抄重放且输出一致；`docs/guides/runtime-environment.md` 无改动。
- Coordinator: 2026-12-16 冻结前核对并接受两处执行期裁定——（1）`docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md:17` 的改写把质量域承接写为 WI42（数据治理、质量与元数据域对照台账）、数据服务侧调用仍归 WI43，与路线图编号一致（原句「质量域由 WI43 / WI52 处理」里的 WI43 与路线图不符，本计划该条正文的「仍由 WI43 承接」沿用了原句编号，按此改写为准）；（2）11 个 views 局部脚本（`other` 角色）维持所在业务域候选、未按角色规则字面取「公共」，依据是它们位于业务域目录下且被同域页面引用，备注已写明，协调者逐条核对其分歧只涉及这 11 行、其余 `other` 角色（根级文件与公共资源脚本）均为「公共」。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。本计划与 M4-WI51 的计划由同一位评审者、同一个审计者在各自的派发中评审与审计。

- dispatch review #review-wi52-2026-12-15-2350-classification-review-plan-1-8645483d to s-wi52-review-01
- 2026-12-16：iteration 1，共识 needs revision #review-wi52-2026-12-15-2350-classification-review-plan-1-8645483d
  独立评审（只读，与 WI51 的计划合并派发）结论 needs revision：基线数字全部复算一致，差异记录的范围与旧快照的只读约束无误，四个验证键的命令真实可运行；1 项与 WI51 共有的 P1——交付编排缺路线图勾选时点。另有三项 P1——`view-component` 的依据规则按定义对 214 行落空；「恢复 1.6.9 候选处置」越出授权并与本计划自己的 Non-Goals 冲突；新断言只查「有位置」不查「与这一行相关」。P2 六项——915 行靠手工逐项不现实且没有产出候选依据的脚本、Phase 1 的退出条件不可证伪、检查范围漏了备注列里的测试记录与日志引用、旧快照的身份没有绑到验证键、连带成本没有估计、异常情形没有规定。P3 八项——退出码与 `ledger.mjs` 不一致、三处表述不准、三个模块没有 `@TableName`、公共类角色的依据只是位置、Type 取值不在指南表里、协调者的复选框放在执行者阶段里。
  协调者修订：全部采纳——写明勾选时点、提交后推送前的锚点复跑与「本计划被阻断时不推送 WI51」；撤回恢复处置的决定，处置一律保持待定；`view-component` 改取引用方的路径与 import 行；两条新断言要求被引用位置与这一行相关并提成纯函数；增加只读的候选依据工具 `evidence.mjs` 及其测试；Phase 1 的退出条件改为等于改动台账之前的现算数；把备注列里的测试记录与日志引用纳入检查；`baseline` 键先核对两个快照的身份；比较前做空白归一化、`--print` 给出建议行号、无法核对的单列；退出码对齐 `ledger.mjs`；逐条更正 P3。复算中核实：`@TableName` 出现在两个模块的表是 7 张而不是 24 张，零引用的 54 张里有 4 张候选类别是业务模型。请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi52-2026-12-15-2350-classification-review-plan-2-f2792dfe to s-wi52-review-01
- 2026-12-16：iteration 2，共识 passes draft review #review-wi52-2026-12-15-2350-classification-review-plan-2-f2792dfe
  独立评审（只读，同一评审者；宿主运行时关停曾中断这次复核，续跑后完成）结论 passes draft review：第 1 轮的四项 P1 与六项 P2 全部解决；7 张多模块表、4 张零引用的业务模型表及其余计数经评审者独立重算一致。两条 P3 不阻断——备注列里对测试记录与日志的引用只有 `types.csv` 的 21 行，基线里「另有两个台账文件的少数行」与数据不符；有关联菜单的 69 个 `page` 只写「关联的菜单编号」满足不了 Phase 4 新断言的相关性要求，应同时引用菜单与视图匹配清单里含该文件路径的那一行。
  协调者修订：两条 P3 均采纳——更正备注列引用的现状（逐文件解析后：`types.csv` 备注 21 行；`wdata_evidence` 列 `apis.csv` 4 行、`pages.csv` 30 行、`types.csv` 2 行）；有关联菜单的 `page` 改为同时引用清单行，并让新断言、Goals 与对照说明三处的措辞与之相容（被引用的文件可以在快照里，也可以是由快照生成的清单）。为使结论对应定稿文本，请同一评审者对这几处改动做第 3 轮窄范围复核。
- dispatch review #review-wi52-2026-12-15-2350-classification-review-plan-3-2b720247 to s-wi52-review-01
- 2026-12-16：iteration 3，共识 passes draft review #review-wi52-2026-12-15-2350-classification-review-plan-3-2b720247
  独立评审（只读，同一评审者，窄范围）结论 passes draft review：P3-B1 与 P3-B2 已解决，清单的表头与行内容经核对能覆盖 69 个有关联菜单的页面；断言的放宽被判定为恰当——相关性的下限原本就允许引用文件自身的一行，放宽到清单行没有降低下限；Phase 3 的表分类断言维持只认快照文件。一条新的不阻断项 P3-B3——放宽后的「由快照生成的清单」没有排除被审阅的派生工件本身，两份分类文件与两份规则文件里也逐行含有文件路径，引用它们是循环论证。协调者随即收紧：清单通道排除这两份分类文件与两份规则文件（评审者已说明这一处是收紧性的修改、无需再评审）。
- dispatch review #review-wi52-2026-12-15-2350-classification-review-plan-4-c2235230 to s-wi52-review-01
  执行期增补（计划已激活、尚未取快照、本计划尚未派发执行）：协调者在未改动的树上试跑 `regression` 键，发现 1 项既有失败，已在 `## Current Baseline` 补记现状，并在 Phase 2 增加一条 Fix（修复 `/scripts/qdata-reference/ledger.test.mjs` 里写死台账锚点的用例）、同步该阶段的 Targets 与退出条件、前置纪律（python 单测不写字节码）与交付编排里的路径清单。请同一评审者对这次增补做增量复核。
- 2026-12-16：iteration 4，共识 needs revision #review-wi52-2026-12-15-2350-classification-review-plan-4-c2235230
  独立评审（只读，同一评审者，增量复核）结论 needs revision：增补的事实与设计逐项核实成立（失败机理与归因、WI52 的 `regression` 键是 WI46 之后第一次真正运行这个用例、修复放在重新定位之后并带退出条件、路径清单与 WI51 无交集）。1 项 P2——前置纪律要求 python 单测带 `PYTHONDONTWRITEBYTECODE=1`，而 `regression` 键绑定的命令本身仍是裸的 `python3 -m unittest`，按键逐字执行会再次留下缓存目录。1 项 P3——该用例写死的台账引用共五处（评审者对照测试源码与当前台账逐一核对：四处在台账里仍存在、一处已消失），Fix 项应写明总数，避免只修当前失败的那一处。
  协调者修订：全部采纳——`regression` 键的命令补上 `PYTHONDONTWRITEBYTECODE=1`（协调者核对测试源码，五处写死引用在该用例的第 104、105、114、127、132 行）；Fix 项写明共五处、全部改为按内容选取。请同一评审者确认这两处改动。
- dispatch review #review-wi52-2026-12-15-2350-classification-review-plan-5-efc14fdd to s-wi52-review-01
- 2026-12-16：iteration 5，共识 passes draft review #review-wi52-2026-12-15-2350-classification-review-plan-5-efc14fdd
  独立评审（只读，同一评审者，确认两处改动）结论 passes draft review：`regression` 键的命令带上了 `PYTHONDONTWRITEBYTECODE=1`，与前置纪律一致；Fix 项写明的五处写死引用与其对照测试源码的核对逐项吻合。未发现新引入的问题。

## Closure Findings

返修依据：2026-12-16 首轮闭环审计通过，留下两项 P3 文字小项——公共对照说明的导语仍写候选分类「尚需逐项审阅」与现状不符；本计划的执行记录与测试记录把 UI 分类文件写为 334914 字节而实测为 334926 字节。按「记录的数字必须来自实际命令、规范文档与现状一致」在交付前返修这两处，并请同一审计者做第 2 轮窄范围复核。

- [x] Fix: `docs/references/qdata-1.6.11/README.md` 第 3 行导语由「分类的领域及类别只是旧版候选，迁移裁定为待定，尚需逐项审阅」改为「已按 1.6.11 快照来源逐项审阅（见下文「分类基线的取值与判定」），迁移裁定仍为待定」。
- [x] Fix: `docs/testing/2026/12-16.md` 与 `## Execution` 的 Phase 4 记录把 `qdata-1.6.11-ui-source-classification.csv` 的字节数由 334914 更正为实测的 334926。

## Verification

- payload e49a4ffb694aa14fd662c886c7e0747043492858d27b83b6a58dc39f78c8ec98 base=e6031d1fd780df3000c4638c930af1df323b2418 paths=["docs/analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md","docs/analysis/README.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md","docs/logs/2026/12-16-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-15-2350-classification-review-plan.md","docs/references/qdata-1.6.11/README.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md","docs/references/qdata-1.6.11/ledgers/datasource/fields.csv","docs/references/qdata-1.6.11/ledgers/datasource/menus.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-16.md","scripts/qdata-reference/anchors.mjs","scripts/qdata-reference/anchors.test.mjs","scripts/qdata-reference/build.mjs","scripts/qdata-reference/build.test.mjs","scripts/qdata-reference/evidence.mjs","scripts/qdata-reference/evidence.test.mjs","scripts/qdata-reference/ledger.mjs","scripts/qdata-reference/ledger.test.mjs"]
- pass ledger wi51wi52coord1 exit=0 payload=e49a4ffb694aa14fd662c886c7e0747043492858d27b83b6a58dc39f78c8ec98
- pass baseline wi51wi52coord1 exit=0 payload=e49a4ffb694aa14fd662c886c7e0747043492858d27b83b6a58dc39f78c8ec98
- pass regression wi51wi52coord1 exit=0 payload=e49a4ffb694aa14fd662c886c7e0747043492858d27b83b6a58dc39f78c8ec98
- pass docs wi51wi52coord1 exit=0 payload=e49a4ffb694aa14fd662c886c7e0747043492858d27b83b6a58dc39f78c8ec98
- payload e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756 base=e6031d1fd780df3000c4638c930af1df323b2418 paths=["docs/analysis/2026-12-16-1538-wi52-cross-domain-version-diff.md","docs/analysis/README.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/lessons/04-ledger-code-anchors-drift-when-cited-files-change.md","docs/logs/2026/12-16-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-15-2350-classification-review-plan.md","docs/references/qdata-1.6.11/README.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md","docs/references/qdata-1.6.11/ledgers/datasource/fields.csv","docs/references/qdata-1.6.11/ledgers/datasource/menus.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-16.md","scripts/qdata-reference/anchors.mjs","scripts/qdata-reference/anchors.test.mjs","scripts/qdata-reference/build.mjs","scripts/qdata-reference/build.test.mjs","scripts/qdata-reference/evidence.mjs","scripts/qdata-reference/evidence.test.mjs","scripts/qdata-reference/ledger.mjs","scripts/qdata-reference/ledger.test.mjs"]
- pass ledger wi51wi52coord2 exit=0 payload=e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756
- pass baseline wi51wi52coord2 exit=0 payload=e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756
- pass regression wi51wi52coord2 exit=0 payload=e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756
- pass docs wi51wi52coord2 exit=0 payload=e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756

## Closure

- dispatch audit #audit-wi52-2026-12-15-2350-classification-review-plan-1-15f69623 to s-wi52-audit-01
- accepted #audit-wi52-2026-12-15-2350-classification-review-plan-1-15f69623: passes closure audit——闭环审计者 s-wi52-audit-01 为冷启动独立会话，区别于草案评审者 s-wi52-review-01 与执行者 s-wi52-exec-01、s-wi52-exec-02、s-wi52-exec-03。重算载荷 e49a4ffb694aa14df662c886c7e0747043492858d27b83b6a58dc39f78c8ec98 与计划 payload 行逐字一致，30 个路径含共用文件且与本计划改动恰合、均为整文件归属，与 WI51 的 19 个路径零交集，并集等于工作树 49 个改动，真实索引为空、锁文件未改写；共用文件里 WI51 的 46 行台账升级（apis 5、pages 41）、测试记录、日志与验证基线更新及 WI52 的追加并存且无回退；独立重跑四个验证键全部 exit=0（ledger：ledger PASS 且 anchors 内容核对 138 处、已提交行漂移 0、越界 0、未提交 220 行 377 处仅查行号、无法核对 0；baseline：两快照身份与干净度核对通过、source 与 build --check 五份清单逐字节一致，表备注 192 处、UI 备注 894 处；regression：Node 38 项与 Python 3 项全部通过、无 __pycache__；docs：timeliness 63、references 75 active docs、乱码扫描 150 份 0 疑似）；抽核 185/730 行 disposition 全为待定、表分类 0 行更正、前端 14 行域更正与 131 行待核事项与记录一致、174 行重新定位（146 行改证 + 28 行备注复核）与 WI51 的 46 行无重叠、证据更正与人工复核清单成立、差异记录 57 other-text + 1 added 全覆盖且 tree/content/SQL/依赖/前缀抽样数字按记录命令复算一致、台账统计块与 README 一致；受保护区域未动、两快照只读（HEAD 正确且工作区干净），9 个预存容器保持退出状态；0 项 P0、0 项 P1、2 项 P3 非阻断文字小项（README 导语仍写候选分类尚需逐项审阅与现状不符；UI 清单字节数记录 334914 实测 334926）。payload=e49a4ffb694aa14df662c886c7e0747043492858d27b83b6a58dc39f78c8ec98 ownership=whole-files
- dispatch audit #audit-wi52-2026-12-15-2350-classification-review-plan-2-a3f6cf74 to s-wi52-audit-01
- accepted #audit-wi52-2026-12-15-2350-classification-review-plan-2-a3f6cf74: passes closure audit——闭环审计者 s-wi52-audit-01（同一审计者，第 2 轮窄范围复核，区别于评审者 s-wi52-review-01 与执行者 s-wi52-exec-01、s-wi52-exec-02、s-wi52-exec-03）确认两处 P3 已修复（README 第 3 行导语已改为已按 1.6.11 快照来源逐项审阅并指下文小节；testing 第 171 行与计划 Phase 4 执行记录的 UI 清单字节数改为实测 334926）；新载荷重算 e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756 与计划最新 payload 行一致、30 个路径不变且与改动恰合，真实索引为空、工作树 49 项无其他新增改动（仅 README、测试记录、本计划三文件在返修时间更新）；## Closure Findings 位于 Draft Review Record 与 Verification 之间且两项 Fix 均已勾选，新增 payload 与 4 条 pass 行（ledger、baseline、regression、docs）格式合规；独立重跑静态键全部 exit=0（ledger PASS；anchors 内容核对 138 处、已提交行漂移 0、越界 0、未提交 220 行 377 处仅查行号、无法核对 0；baseline 五份清单逐字节一致且 UI 清单 334926 字节；regression Node 38 项与 Python 3 项；docs timeliness 63、references 75 active docs、乱码扫描 150 份 0 疑似）；backend、frontend、browser 三个键所覆盖文件未变，沿用第 1 轮独立重跑结果；0 项 P0、0 项 P1、0 项 P2。payload=e4d751c5f45b0b0bd64f013e49ffbbced01852a724b8dead7d23a6233c619756 ownership=whole-files

## Deferred But Adjudicated

### 各业务域的迁移裁定

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 本计划只审阅候选域与类别并记录依据，`disposition` 保持待定；某张表或某个文件是否保留，由各业务域的台账经所有者确认后决定。
- Successor Required: `yes`（WI38、WI40 至 WI45）

### `prefix-only` 文件的逐个审阅

- Classification: `watch-only residual`
- Why Not Blocking Closure: 3225 个文件的差异被限制在文件开头，按固定步长抽样确认性质并把结论限定在抽样范围内；逐个审阅的成本与收益不相称。
- Successor Required: `no`（重开事件：抽样发现开头变化不限于同一性质时）

### 其他业务域台账的锚点

- Classification: `watch-only residual`
- Why Not Blocking Closure: 目前只有数据源域有台账；检查脚本按域目录工作，其他域的台账建立时接入 `ledger` 键即可。
- Successor Required: `no`（重开事件：WI38、WI40 至 WI45 交付第一个新域台账时）
