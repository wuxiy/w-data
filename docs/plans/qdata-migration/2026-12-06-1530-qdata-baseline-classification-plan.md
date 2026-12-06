---
status: active
mission: qdata-migration
work-item: M2-WI8
verify: [reference-baseline, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-06-1530-qdata-baseline-classification-plan qData 固定快照的全量分类基线

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M2-WI8；`docs/requirements/qdata-capability-preservation.md` §7.1（185 张表与 730 个前端源码文件必须全部完成分类）
> Related: 无（各业务域的逐项对照台账是 WI38 至 WI45，本计划只交付它们共用的分类基线）

## Current Baseline

- WI7 交付了五份清单（`docs/references/qdata-1.6.9/` 下的菜单种子、菜单与源码匹配、建表、字段、前端源码文件），都取自 qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`：`system_menu` 种子 439 条（目录 20、菜单 77、按钮权限 342）；77 条菜单中 71 条命中 Vue 文件、6 条未匹配；初始化脚本 `latest初始化.sql` 首个建表段 185 张表、3,031 个字段；`qdata-ui/src` 下 730 个 Vue / JS / TS / TSX 文件。仓库里没有重新生成这些清单的脚本。清单说明写明“后续 SQL、Java 实体和服务逻辑、运行期动态表及外部数据源尚须补充核对”。
- 协调者 2026-12-06 把固定提交的快照取到仓库之外的独立目录（只读参照），核对过提交哈希。快照的构成（数字由独立评审用只读命令复核过）：
  - 后端：根 POM 声明版本 1.6.9，反应堆列了 15 个模块。快照里共有 53 个 POM 文件（根 1 个、顶层模块目录 16 个、嵌套子模块 36 个）；`qdata-service-ai` 及其两个子模块不在反应堆里，也没有被任何其他 POM 引用。`src/main/java` 下共 2,052 个 Java 文件（不含 `qdata-service-ai` 是 2,018 个），`src/main/resources` 下 120 个 XML（其中 112 个位于 `mapper` 目录，其余是日志与框架配置），测试文件几乎为零。`<dependency>` 标签共 357 处，其中 6 处在 XML 注释内；活动声明 351 条——字面量版本 62 条、`${属性}` 引用 195 条、未写版本 94 条。根 POM 通过三个 `import` 引入 BOM，其 `<dependencyManagement>` 的 18 条里 17 条版本是属性引用；`qdata-service-ai/pom.xml` 也带 `<dependencyManagement>`；全部 POM 里没有任何 `<profile>`。
  - SQL：快照里共 129 个 `.sql` 文件——`sql/` 下 121 个（MySQL 初始化 23、MySQL 升级 37、达梦初始化 23、达梦升级 37、DolphinScheduler 升级 1），`docker/` 下 8 个部署用脚本。基线脚本 `sql/mysql/initialization/latest初始化.sql`（236,163 行，与 `V1.6.9初始化.sql` 字节数相同）从第一条顶层数据语句（第 3931 行，`REPLACE INTO att_api_cat`）之前是建表段，含 185 条 `DROP TABLE IF EXISTS` 与 185 条 `CREATE TABLE`；第 46,000 行之后的数据段里还有 70 处行首的 `CREATE TABLE` 文本，它们位于多行字符串值之内（例如存进 `dpp_etl_sql_temp` 的 SQL 模板），不是顶层的建表语句。种子数据用 `REPLACE INTO` 写入。数据段之后、`SET FOREIGN_KEY_CHECKS = 1;` 之前有 30 条顶层的 `CREATE INDEX`（第 236,101 至 236,159 行）。
  - 前端 `qdata-ui/src`：`views` 333 个文件（322 个 Vue 与 11 个非 Vue）、`api` 151、`components` 88 个文件（其中 87 个是源码文件）、`locales` 57、`utils` 30、`router` 27、`layout` 13、`store` 9、`plugins` 8、`composables` 5、`directive` 4，根级 4 个源码文件（`App.vue`、`main.js`、`permission.js`、`settings.js`），`assets` 602 个文件（其中 2 个 JS）。路由文件通过字符串形式的 `import('@/views/…')` 引用页面：`src/router` 的 27 个文件里按 `import(...)` 字符串计数共 53 处，剔除注释后 52 处，解析到 41 个存在的文件（不带 `.vue` 后缀的引用按模块解析折算成 `<路径>.vue` 或 `<路径>/index.vue`）；另有 1 处是注释掉的、指向不存在的文件。草稿评审时按另一口径记作 42 处，以生成脚本可复现的计数为准。菜单与源码匹配清单的 71 条命中对应 69 个文件；两者重合 2 个文件，可直接到达的页面文件共 108 个。`qdata-ui` 只有 `package.json`，没有锁文件。
- 许可证：快照根目录与 `qdata-ui` 的两份 `LICENSE` 校验值相同（Apache-2.0 加 qData 附加条款）；抽查的 Java 与 Vue 文件都带固定的版权与许可头注。仓库里的副本 `docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt` 与快照根 `LICENSE` 只差第 23 行的一个空行（1,555 对 1,554 字节）。没有一份清单记录这些来源事实与头注覆盖率。
- 依赖：后端依赖分散在 53 个 POM 中，版本多为属性引用或由父 POM 与 BOM 管理；前端依赖只有 `package.json` 里的声明范围。`docs/references/qdata-component-inventory.md`（2026-12-01 的盘点）只覆盖底层组件，不是依赖声明清单。`docs/references/README.md` 的清单一节逐项列着现有参照文档。
- 需求文档 §7.1 要求 185 张表与 730 个前端源码文件全部完成分类，并指出表名前缀只是检索线索、文件数不等于页面数。路线图把逐项对照台账按八个业务域拆成 WI38 至 WI45（基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力），它们都依赖本计划的分类规则；需求文档 §4 的功能域名称与这八个域并不一一对应（§4 没有“数据源”，“数据资产与质量”横跨两域）。

## Goals

- 快照本身有一份清单：全部 SQL 脚本（含角色与校验值）、全部 POM、前端目录，以及重新获取快照的方法。
- 基线脚本里的每一张表都有业务域、类别、处置方式与后端引用证据；730 个前端源码文件都有文件角色、业务域、菜单关联与处置方式。没有空白归类，每一张表都落在 WI38 至 WI45 承接的八个域之一。
- 后端与前端声明的依赖、许可证来源各有一份清单，每一行都能追溯到快照里的文件，行数与快照里的原始声明计数对得上。
- 新增的派生清单都能由仓库里的脚本从快照重新生成并逐字节复现；WI7 五份清单的计数从快照重新统计后得到确认。
- 需求文档、第三方声明、代码地图、参照资料门户与清单说明同步到新的基线。

## Non-Goals

- 不做各业务域的逐项对照台账（菜单与权限、页面与行为、字段与模型、接口的逐项对照），那是 WI38 至 WI45。
- 不做任何运行验证：不启动 qData，不连接数据库；可达性与运行期行为仍需参考环境（WI9、WI14）。
- 不把快照加入仓库，不修改快照目录，不更换固定提交。
- 不在分类基线里裁定“不迁移”任何业务能力：收窄保留范围只能由各域台账经所有者确认后决定。
- 不整理基线脚本末尾的 30 条索引定义：索引与约束的对照由各域台账的字段与模型部分承接。
- 不对许可证做法律结论：只盘点来源、覆盖率与文本写明的义务。
- 不改写 `docs/references/qdata-component-inventory.md`（带日期的盘点记录）与 WI7 的五份清单；发现出入时如实报告。
- 不改任何产品代码。

## Task Route

- Type: `implementation-only change`（新增参照清单、生成脚本与文档对齐）
- Owner Docs: `docs/references/qdata-1.6.9/README.md`（清单说明）、`docs/requirements/qdata-capability-preservation.md`（§2 已核对的基线、§7.1 台账方法）、`docs/references/README.md`（参照资料门户）、`THIRD_PARTY_NOTICES.md`、`docs/context/codebase-map.md`
- 新鲜度核实：`docs/references/` 是稳定的查阅材料而不是规则；需求文档 §2 的计数与 WI7 清单一致（独立评审核对过 439 / 20 / 77 / 342、7 条隐藏、7 条停用、3 条父节点 2306、56 张无主键），本计划只在其与快照重新统计的结果有出入时更新。
- Skill Selection Basis: 计划评审与闭环审计使用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/closure-audit-prompt.md`；实现走文档驱动的常规流程，`docs/skills/README.md` 的其余提示词都不匹配（`Skill: none`）。

## Infrastructure And Config Prereqs

- 执行位置是迁移路线图的专用工作树（分支 `roadmap/qdata-migration`），主检出目录保持不动。
- qData 快照由协调者在派发时提供（环境变量 `QDATA_SNAPSHOT_DIR`）：它是仓库之外的一个目录，检出固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`。重新获取的方法写进清单说明：在一个空目录里 `git init`、添加远程 `https://github.com/qiantongtech/qData.git`、`git fetch --depth 1 origin <固定提交>`、检出 `FETCH_HEAD`，并核对 `git rev-parse HEAD` 等于固定提交。
- 快照是不可信数据：不在其中运行任何构建工具、脚本或解释器，不向其中写文件。生成脚本放在仓库的 `scripts/qdata-reference/` 下，只用环境变量接收快照目录，把快照内容当作数据读取。
- 校验值一律对快照里已提交的内容计算（`git cat-file --batch` 取出的 blob），不依赖检出目录的换行设置；统计文件数与读取文本之前先用 `git --no-optional-locks status --porcelain` 确认快照的工作区是干净的（普通 `git status` 可能刷新索引、写进快照的 `.git`，所以不加这个选项不得使用）。
- 生成脚本用 Node（版本以 `engines.node` `^22.0.0` 为准），零第三方依赖：POM 与 `package.json` 按数据解析，不执行 Maven 或 npm。
- 不需要网络。证据（重新生成的中间产物）放在工作树内被 Git 忽略的 `_tmp/` 下，不进入交付。
- 交付：协调者在闭环审计接受后做一次本地交付提交，并按所有者的长期授权（`docs/logs/2026/12-06-qdata-migration.md` 的 `User decision:`）把它快进合并回 `main` 并推送。

## 验证键定义

`verify` 的每个键绑定下面一条命令；`## Verification` 的 `pass` 行只在该键命令真实运行且 exit=0 之后写入。`reference-baseline` 需要 `QDATA_SNAPSHOT_DIR` 指向固定提交的快照。`doc-garbled` 在工作树里必须取 `git rev-parse --git-path index` 得到的索引副本（工作树的 `.git` 是文件，不是目录），真实索引不动。`doc-references` 把迁移路线图也纳入。

```bash
# reference-baseline（工作树根）
node scripts/qdata-reference/build.mjs --check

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

## 分类取值与判定规则

以下规则贯穿 Phase 2 与 Phase 3，WI38 至 WI45 沿用同一套取值。

- `domain` 的八个业务域名取自 WI38 至 WI45：基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力。表的 `domain` 只用这八个值——每一张表都必须落在某个工作项承接的域里。前端文件的 `domain` 另加一个“公共”，只用于路由、状态、国际化、布局、插件、工具函数、跨域共享组件、根级文件等不归属单个业务域的文件。
- 表的归属规则：`att_*` 归基础管理；`da_*` 里只有数据源及其项目关联的表归数据源与资产基础，其余（资产目录、质量相关、元数据发现、文档、安全、术语、申请等）归数据治理质量与元数据；`dpp_*` 归数据研发与集成，但 `dpp_quality_*` 归数据治理质量与元数据；`dp_*`、`dm_*` 归数据建模与标准；`dg_*`、`mc_*` 归数据治理质量与元数据；`ds_*` 归数据服务；`ai_*` 归智能问数。其余表都归系统与公共能力，用 `category` 区分性质：`system_*`、`gen_*`（代码生成）、`onl_*`（在线表单）、`jimu_*`（报表）、`message`、`message_template`、`ca_*`、`container_server`、`auth_client*` 等按表注释取“框架与系统”或“报表”；`qrtz_*`、`quartz_*` 取“调度（Quartz）”；`huiyuan_*`、`rep_demo_*`、`gw_b_stinfo` 等示例表取“示例”。前缀只是线索：与上述规则不符的表以表注释和后端引用为准，并在 note 写明。
- 前端文件的归属规则：按路径里 `views`、`api`、`components` 之下的第一级业务目录名映射——`att` 归基础管理；`da` 下只有数据源相关目录归数据源与资产基础，其余子目录归数据治理质量与元数据；`meta` 归数据治理质量与元数据；`dpp` 归数据研发与集成，其中质量相关目录归数据治理质量与元数据；`dp`、`dm` 归数据建模与标准；`dg`、`mc` 归数据治理质量与元数据；`ds` 归数据服务；`ai` 归智能问数；`sys`、`system`、`gen`、`onl`、`jimu`、`report`、`rp`、`example`、`tool`、`developing` 等系统与工具目录归系统与公共能力。`router`、`store`、`locales`、`layout`、`plugins`、`utils`、`directive`、`composables`、`assets` 与根级文件归“公共”；`components` 下能由目录名明确归属的按上面的映射，否则归“公共”。与规则不符的文件在 note 写明。
- 表的 `category` 取：业务模型、框架与系统、调度（Quartz）、报表、示例、其他。
- 表的 `disposition` 取四个值：保留为业务模型（承载 qData 业务语义的表）、映射到 ContiNew（功能已由 ContiNew 提供的表，依据是 `docs/design/continew-foundation.md` 列出的已接入能力——用户、角色、菜单、部门、公告与消息、开放应用、客户端配置等；不限于 `system_*`）、历史只读（旧引擎的运行记录与配置，例如 Quartz 表）、待定。静态证据不足以判定时取“待定”，note 必须写明原因与核验条件。分类基线不使用“不迁移”。
- 前端文件的 `disposition` 取四个值：待迁移、映射到 ContiNew、不迁移、待定。“不迁移”只允许用于 `file_role` 为 other 且不承载功能的文件（mock 数据、构建与开发辅助脚本、`assets` 下的辅助 JS），note 写明理由；其余角色的文件在基线里不得标“不迁移”。
- `file_role` 由脚本判定，取十三个值：page、view-component、shared-component、api、router、store、locale、util、layout、plugin、directive、composable、other。判定顺序：
  1. `section` 为 api、router、store、locales、utils、layout、plugins、directive、composables、components 时取对应值。
  2. `views` 下的 Vue 文件，满足任一条件即为 page：被菜单与源码匹配清单命中；在 `src/router` 任一文件的非注释代码里以字符串路径被引用。引用按模块解析折算成文件：以 `.vue` 结尾取该路径，否则依次尝试 `<路径>.vue`、`<路径>/index.vue`；解析不到文件的引用不算引用，脚本在输出里报告它。其余 `views` 下的 Vue 文件为 view-component。
  3. `views` 下的非 Vue 文件、根级文件与 `assets` 下的 JS 取 other。

## Phase 1 — 快照清单与既有清单的复核

Targets: `scripts/qdata-reference/`（新增）, `docs/references/qdata-1.6.9/qdata-1.6.9-snapshot-inventory.csv`（新增）
Skill: `none`

- [x] Add: 生成脚本 `scripts/qdata-reference/build.mjs`。行为契约：从 `QDATA_SNAPSHOT_DIR` 读取快照；先核对快照的 `HEAD` 等于固定提交、工作区干净（检查方式见 Infrastructure），环境变量未设置或核对不通过时 exit=2 并提示。它按清单名工作：`inventory`、`tables`、`ui-sources`、`dependencies`、`license-stats`。不带参数时把各清单重新生成到被忽略的 `_tmp/` 下；`--check [--only <清单名>[,…]]` 把所选清单（不带 `--only` 时是全部）与仓库中的对应内容逐字节比较，并执行该清单的完整性断言，任何不一致或断言不成立 exit=1；`--write [--only <清单名>]` 把所选清单的生成结果写回仓库，每份清单在产出它的阶段使用一次。读取快照内容的要求见 Infrastructure。
- [x] Add: 快照清单 `qdata-1.6.9-snapshot-inventory.csv`（清单名 `inventory`），一类一行，列为 `kind`、`path`（相对快照根）、`role`、`bytes`、`sha256`、`note`。三类内容：
  - `sql`：快照里全部 129 个 `.sql` 文件。`role` 取：基线初始化脚本（latest）、历史版本初始化脚本、升级脚本、达梦对照脚本、DolphinScheduler 升级脚本、Docker 部署脚本。`latest初始化.sql` 与 `V1.6.9初始化.sql` 的校验值相同与否写进 note。
  - `pom`：全部 53 个 POM 文件。`role` 按 POM 自身在继承链上的位置取四值之一：根 POM；反应堆模块（直接列在根 POM 的 `<modules>` 里）；嵌套子模块（父模块是反应堆模块）；未接入反应堆的模块（自身或其祖先模块不在根 POM 的 `<modules>` 链上，含 `qdata-service-ai` 与它的两个子模块）。`note` 写所属顶层目录、Java 主代码文件数、测试文件数、Mapper XML 数（只数 `src/main/resources` 下位于 `mapper` 目录的 XML）。
  - `ui-dir`：`qdata-ui/src` 的每个一级目录与根级文件。`note` 写文件数。
- [x] Proof: 从快照重新统计 WI7 五份清单的计数，并做成 `inventory` 的断言：`system_menu` 种子 439 条及其三类分布；建表段的 `DROP TABLE IF EXISTS` 与 `CREATE TABLE` 各 185 条且表名集合与建表清单一致、字段 3,031 个；脚本末尾顶层的 `CREATE INDEX` 30 条；`qdata-ui/src` 下 730 个源码文件；菜单与源码匹配 71 命中与 6 未匹配；根 POM 的版本是 1.6.9。“建表段”的边界是第一条顶层数据语句（行首的 `REPLACE INTO` 或 `INSERT INTO`，且不在多行字符串值之内）之前；脚本用一个跟踪引号状态的语句切分器区分顶层语句与字符串值里的文本。建表段之外顶层的 `CREATE TABLE` 数量必须为 0，不为 0 时脚本 exit=1。

Exit Criteria:

- [x] `node scripts/qdata-reference/build.mjs --check --only inventory` exit=0；缺少环境变量或快照提交不符时 exit=2。
- [x] WI7 五份清单的计数已从快照重新确认。任何一项对不上时不勾选本条，把计划置为 `held` 并写明差异——不静默改写 WI7 的清单。
- [x] No owner-doc update required for this phase（清单说明在 Phase 5 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 5 汇总写入）。

## Phase 2 — 表的全量分类

Targets: `docs/references/qdata-1.6.9/qdata-1.6.9-table-rules.csv`（新增，手工维护）, `docs/references/qdata-1.6.9/qdata-1.6.9-table-classification.csv`（新增，脚本生成）
Skill: `none`

- [x] Add: 手工维护的分类规则 `qdata-1.6.9-table-rules.csv`（清单名 `tables` 的输入）：一行一张表，列为 `table_name`、`domain`、`category`、`disposition`、`note`。取值与判定依据见“分类取值与判定规则”；判断依据写进 note（表注释、后端引用所在的模块、与已迁移切片的关系），表名前缀只作线索。
- [x] Add: 脚本生成 `qdata-1.6.9-table-classification.csv`：以建表清单的 185 张表为唯一的表集合（Phase 1 已断言建表段之外没有顶层建表语句）。列为 `table_name`、`table_prefix`、`table_comment`、`column_count`、`source_line`、`backend_reference_count`、`domain`、`category`、`disposition`、`note`。前五列来自建表与字段清单；后四列来自规则文件。`backend_reference_count` 的定义：快照全部顶层模块目录（含 `qdata-service-ai`）下 `src/main` 中扩展名为 `.java` 或 `.xml` 的文件，内容里把该表名作为完整标识符（前后都不是字母、数字或下划线）出现的文件数，区分大小写（建表语句里的表名都是小写）；像 `message` 这样的通用名称仍可能被无关引用抬高计数，在 note 里说明。
- [x] Proof: `tables` 的完整性断言并入 `--check`：规则文件恰好覆盖建表清单里的 185 张表（不多不少，两边逐行对应）；每张表的 `domain`、`category`、`disposition` 非空且在取值集合内（表的 `domain` 不含“公共”）；`category` 与 `disposition` 的组合符合规则（取“调度（Quartz）”的 `disposition` 是历史只读；取“待定”的行 note 非空；`disposition` 不出现“不迁移”）；`backend_reference_count` 为 0 的表在 note 里有一句说明。

Exit Criteria:

- [x] 基线脚本里的 185 张表都有业务域、类别与处置方式，没有空白或集合之外的取值；断言全部成立。
- [x] No owner-doc update required for this phase（需求文档的计数在 Phase 5 核对）。
- [x] `docs/logs/` updated — 本阶段不写日志。

## Phase 3 — 前端源码文件的全量分类

Targets: `docs/references/qdata-1.6.9/qdata-1.6.9-ui-source-rules.csv`（新增，手工维护）, `docs/references/qdata-1.6.9/qdata-1.6.9-ui-source-classification.csv`（新增，脚本生成）
Skill: `none`

- [x] Add: 手工维护的分类规则 `qdata-1.6.9-ui-source-rules.csv`（清单名 `ui-sources` 的输入）：一行一个源码文件，列为 `source_path`、`domain`、`disposition`、`note`。`file_role` 不在这里维护，由脚本判定。
- [x] Add: 脚本生成 `qdata-1.6.9-ui-source-classification.csv`：以前端源码文件清单的 730 行为唯一的文件集合，列为 `source_path`、`section`、`extension`、`file_role`、`domain`、`linked_menu_ids`、`disposition`、`note`。`file_role` 按“分类取值与判定规则”判定；`linked_menu_ids` 取自菜单与源码匹配清单（多个用分号分隔，没有则留空）；`domain`、`disposition`、`note` 来自规则文件。
- [x] Proof: `ui-sources` 的完整性断言并入 `--check`：规则文件恰好覆盖 730 个源码文件；每个文件的 `domain`、`disposition` 非空且在取值集合内；`file_role` 为 page 的行构成的集合等于“菜单命中文件集合”与“路由引用文件集合”的并集，脚本自己算出四个数并与 Current Baseline 的数字比对——菜单命中 69 个文件、路由引用解析到 41 个存在的文件、两者重合 2 个、并集 108 个；解析不到文件的路由引用在输出里报告（现为 1 处）；`disposition` 为“不迁移”的行 note 非空且 `file_role` 是 other；取“待定”的行 note 非空。

Exit Criteria:

- [x] 730 个前端源码文件都有角色、业务域与处置方式；菜单与路由的可达关系逐条对应；四个数与基线一致；断言全部成立。
- [x] No owner-doc update required for this phase。
- [x] `docs/logs/` updated — 本阶段不写日志。

## Phase 4 — 依赖声明与许可证来源

Targets: `docs/references/qdata-1.6.9/qdata-1.6.9-dependencies.csv`（新增，脚本生成）, `docs/references/qdata-1.6.9/qdata-1.6.9-license-sources.md`（新增）, `docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt`（更新为与快照一致的副本）, `THIRD_PARTY_NOTICES.md`
Skill: `none`

- [x] Add: 脚本生成 `qdata-1.6.9-dependencies.csv`（清单名 `dependencies`）：解析快照里全部 53 个 POM 中注释之外的 `<dependency>` 条目（`<dependencies>` 与 `<dependencyManagement>` 里的都算；现核对为活动声明 351 条），以及 `qdata-ui/package.json` 的 `dependencies` 与 `devDependencies`。列为 `ecosystem`（maven / npm）、`name`（Maven 为 `groupId:artifactId`）、`declared_version`、`scope`（Maven 的 scope，未写记 `compile`；npm 记 `dependency` 或 `devDependency`）、`source_file`（相对快照根）、`note`。`declared_version` 的四种来源：字面量原样记录；`${属性}` 引用沿 POM 继承链（本 POM 的 `<properties>` 逐级向上到根 POM）解析后记录解析值，note 写“属性名=解析值”；条目没有写版本、而父 POM 链上任一 POM 的 `<dependencyManagement>` 里有同一依赖的条目时记 `managed`，note 写该条目的版本（属性引用按同样方式解析后写解析值）；其余没有写版本的条目记 `unresolved`，note 写“推定由 import 的 BOM 管理，无法从快照解析”。同一依赖在多个 POM 重复声明时每个 POM 各一行。
- [x] Add: `qdata-1.6.9-license-sources.md`，分两部分。手写部分：许可证文本写明的义务摘要（保留标识与声明、去标识或换牌需商业授权、贡献条款、外观设计专利声明），只转述不解释；w-data 需要履行的事项指向 `THIRD_PARTY_NOTICES.md`；仓库副本与快照根 `LICENSE` 是否一致的结论。生成部分（清单名 `license-stats`）：放在成对的标记注释 `<!-- qdata-reference:license-stats start -->` 与 `<!-- qdata-reference:license-stats end -->` 之间，由脚本写入——根 `LICENSE` 与 `qdata-ui/LICENSE` 的校验值及二者是否相同；头注覆盖率表：快照全部文件里扩展名为 java、vue、js、ts、tsx 的文件，按扩展名统计“前 5 行之内既出现 Copyright 又出现 qData（不要求同一行）的文件数 / 该扩展名文件总数 / 占比”；另给 `qdata-ui/src` 子集的同一张表。
- [x] Fix: `docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt` 更新为快照根 `LICENSE` 的逐字节副本（现副本多一个空行）。
- [x] Fix: `THIRD_PARTY_NOTICES.md`——按核对结果更新 qData 一条：副本与快照一致后补充来源说明（快照根 `LICENSE` 的校验值与两份 LICENSE 相同的事实）。
- [x] Proof: `dependencies` 与 `license-stats` 的完整性断言并入 `--check`：Maven 行数等于 53 个 POM 里注释之外的 `<dependency>` 标签数（脚本用不跳过注释的正则计数会多出 6，所以两个数都由脚本按同一口径计算：行数来自解析器，锚点来自剔除 XML 注释后的标签计数；现为 351）；npm 行数等于 `package.json` 两个对象区的条目数；53 个 POM 都出现在快照清单的 `pom` 行里；标记注释在文件里各恰好出现一次，否则 exit=1；只比较标记之间的内容；`--write` 只替换标记之间的内容；仓库里 LICENSE 副本的校验值等于快照根 `LICENSE` 的校验值；覆盖率表的每行分子不超过分母。

Exit Criteria:

- [x] 依赖清单的行数与快照里的活动声明计数一致，每一行都能追溯到声明文件；许可证来源清单给出两份 LICENSE 的关系与头注覆盖率，数字由脚本产出并被断言。
- [x] 仓库里的 LICENSE 副本与快照根 `LICENSE` 逐字节一致；`THIRD_PARTY_NOTICES.md` 与之一致。
- [x] No owner-doc update required for this phase（清单说明在 Phase 5 统一更新）。
- [x] `docs/logs/` updated — 本阶段不写日志。

## Phase 5 — 文档对齐与日志

Targets: `docs/references/qdata-1.6.9/README.md`, `docs/references/README.md`, `docs/requirements/qdata-capability-preservation.md`, `docs/context/codebase-map.md`, `docs/logs/`（路线图专用日志，按写入当日命名）, `docs/logs/index.md`
Skill: `none`

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Fix: 清单说明 `docs/references/qdata-1.6.9/README.md`——补上新增清单的说明（各自的列、取值集合、判定规则与用途）、重新生成与校验的命令（环境变量与 `node scripts/qdata-reference/build.mjs --check`）、快照的获取方法；把“后续 SQL、Java 实体和服务逻辑……尚须补充核对”一句改为当前状态：表与源码文件的分类已完成，逐项对照由各业务域台账（WI38 至 WI45）承接，运行期与外部数据源仍待核对；写明建表清单不含索引——基线脚本末尾另有 30 条顶层 `CREATE INDEX`，索引与约束的对照由各域台账的字段与模型部分承接。
- [x] Fix: `docs/references/README.md`——“清单”一节补上本计划新增的参照文档，并写明：依赖声明以 `qdata-1.6.9-dependencies.csv` 为准，`qdata-component-inventory.md` 是 2026-12-01 的组件盘点记录。
- [x] Fix: `docs/requirements/qdata-capability-preservation.md`——§2“已核对的基线”与 §7.1 的计数、清单链接与本计划交付的清单对齐（重新统计没有出入时只补新增清单的链接；§4 功能域名称与 WI38 至 WI45 的分域不同这一点加一句指引，说明台账按路线图的八个域组织）。
- [x] Fix: `docs/context/codebase-map.md`——“Scripts & experiments”一行补上 `scripts/qdata-reference/`（用途：从 qData 快照重新生成并校验参照清单）。
- [x] Add: 路线图专用日志（写入当日是 2026-12-06 时追加到 `docs/logs/2026/12-06-qdata-migration.md`；跨日时新建当日文件并在 `docs/logs/index.md` 加一行索引）追加 `AI decision:` 条目（取值集合与判定规则的设计、不使用“不迁移”的理由、重新统计 WI7 计数的结果）与一条 `Verification:` 状态行。
- [x] Proof: 运行 `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个验证键，均 exit=0。
- [x] Proof: 不改产品代码——`git status --porcelain` 列出的路径只落在 `scripts/qdata-reference/`、`docs/` 与 Phase 4 的目标文件 `THIRD_PARTY_NOTICES.md` 之下。

更正（2026-12-07，协调者）：上一条原写作“只落在 `scripts/qdata-reference/` 与 `docs/` 之下”，与 Phase 4 把仓库根的 `THIRD_PARTY_NOTICES.md` 列为目标相矛盾；执行者按字面如实留空并上报，协调者更正措辞，目的不变——`apps/`、`services/`、`integrations/`、`tools/`、`experiments/` 之下没有任何改动。

Exit Criteria:

- [x] 新会话能按清单说明取得快照、重新生成并校验全部派生清单。
- [x] 需求文档、代码地图、参照资料门户与清单说明和交付的清单一致。
- [x] `docs/logs/` updated（路线图专用日志）。
- [x] 记录评估已给出结论与理由并写进日志：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）；重新统计 WI7 计数若发现出入，按 `docs/guides/bug-fix-writing.md` 评估是否写 bug note。

## Execution

- Executor: s-wi8-exec-01

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-1-b1e61cc0 to s-wi8-review-01
- 2026-12-06：iteration 1，共识 fail #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-1-b1e61cc0
  独立评审（只读）结论 needs revision：无 P0；P1 四项——依赖解析范围与版本来源契约和快照真实的 POM 结构不符（快照有 53 个 POM 而不是 15 个，`qdata-service-ai` 不在根反应堆内，版本多为属性引用或由 import BOM 管理，没有任何 Profile）、基线脚本首段之后的数据段里有 70 处位于字符串值内的 `CREATE TABLE` 文本会被误收为表、`domain` 取值与 WI38 至 WI45 的分域不一致、`file_role` 判定规则漏了 `views` 下的非 Vue 文件与根级文件；P2 六项——处置方式没有判定规则且基线里的“不迁移”等于无人工确认地收窄保留范围、“全部 SQL 脚本”没有覆盖 `docker/` 下的 8 个、Phase 1 的出口标准在 `--check` 总是执行全部断言时无法满足、许可证来源文档混合手写与生成内容无法逐字节复现且 LICENSE 副本比快照多一个空行、`backend_reference_count` 的匹配规则没有定义、参照资料门户没有进入文档对齐；P3 若干。
  协调者修订：基线按评审复核过的事实重写；生成脚本按清单名选择并把断言拆到各清单；建表段的边界改为第一条顶层数据语句之前并加交叉断言；`domain` 改用 WI38 至 WI45 的八个域名并补判定规则，表的处置去掉“不迁移”；`file_role` 写成覆盖 730 个文件的完整判定顺序；依赖解析覆盖 53 个 POM 并写全版本的四种来源，行数以原始声明计数锚定；许可证来源改为手写段落加带标记的生成段落，副本逐字节更新；`backend_reference_count` 定义为完整标识符匹配；参照资料门户进入文档对齐。
- dispatch review #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-2-4062ef5e to s-wi8-review-01
- 2026-12-06：iteration 2，共识 fail #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-2-4062ef5e
  独立评审（只读，同一评审者）结论 needs revision：无 P0；P1 一项——路由引用规则与两条断言和快照不符（快照里有 1 处注释掉的、指向不存在文件的路由引用，另有 5 处不带 `.vue` 后缀的引用；“71 条命中”是菜单行数，对应 69 个文件），按原文一条断言必然失败、5 个详情页会被静默错分；P2 五项——依赖行数锚点没有排除注释里的 6 处 `<dependency>`、`managed` 的条件写成“显式版本”而根 POM 的管理条目多为属性引用、分类规则仍有四处歧义（`dpp_quality_*` 被前缀拆开、`gen_*` 等被归到没有工作项承接的“框架与系统”、`message*` 与 `ca_*` 没有归属规则、“映射到 ContiNew”限定过窄）、前端“不迁移”的断言弱于规则、基线脚本末尾 30 条顶层 `CREATE INDEX` 没有着落；P3 若干。
  协调者修订：路由引用改为只认非注释代码并按模块解析折算成文件，断言改为 page 集合等于菜单命中与路由引用两个集合的并集并与 69、41、2、108 四个数比对；依赖计数锚点改为剔除 XML 注释后的标签数，`managed` 改为父 POM 链上的管理条目，无法解析的版本改记 `unresolved`；表的 `domain` 收窄为八个域名并补齐归属规则，前端文件的 `domain` 补路径映射规则；前端“不迁移”只允许 other 角色；基线补上 30 条 `CREATE INDEX` 并在 README 改写里指明由各域台账承接；另按 P3 更正了三处基线数字、加固了标记注释与 LICENSE 副本的断言、快照检查改用 `--no-optional-locks`。
- dispatch review #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-3-c433d306 to s-wi8-review-01
- 2026-12-06：iteration 3，共识 passes draft review #review-r1-20261206-2026-12-06-1530-qdata-baseline-classification-plan-3-c433d306
  独立评审（只读，同一评审者第三轮）结论 passes draft review：无 P0、无未裁定的 P1。第 2 轮的 P1 与五项 P2 均已核实解决——路由引用按非注释代码与模块解析折算后是 41 个存在的文件，与 69 个菜单命中文件重合 2 个、并集 108 个；依赖行数锚点为剔除 XML 注释后的 351 条；表的 `domain` 收窄为八个域名后 23 个前缀都有归属；索引定义由 Non-Goal 与 README 改写承接。评审同时指出三处前端归属规则未点名（`meta`、`example`、`api/rp`）以及 `da` 下未列子目录的默认归属与表规则不一致，协调者在记录本回执后直接修订：四处都写进了归属规则。未采纳的 P3 两项（`doc-garbled` 未核对扫描数量、回执区保留说明性文字），均不阻断。

## Verification

- payload 2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7 base=3988ba8ed483254961985d7ce93009f1799664d7 paths=["THIRD_PARTY_NOTICES.md","docs/context/codebase-map.md","docs/logs/2026/12-06-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-06-1530-qdata-baseline-classification-plan.md","docs/references/README.md","docs/references/qdata-1.6.9/README.md","docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt","docs/references/qdata-1.6.9/qdata-1.6.9-dependencies.csv","docs/references/qdata-1.6.9/qdata-1.6.9-license-sources.md","docs/references/qdata-1.6.9/qdata-1.6.9-snapshot-inventory.csv","docs/references/qdata-1.6.9/qdata-1.6.9-table-classification.csv","docs/references/qdata-1.6.9/qdata-1.6.9-table-rules.csv","docs/references/qdata-1.6.9/qdata-1.6.9-ui-source-classification.csv","docs/references/qdata-1.6.9/qdata-1.6.9-ui-source-rules.csv","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/build.mjs"]
- pass reference-baseline final-20261207 exit=0 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7
- pass doc-timeliness final-20261207 exit=0 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7
- pass doc-references final-20261207 exit=0 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7
- pass doc-garbled final-20261207 exit=0 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7
- pass roadmap-structure final-20261207 exit=0 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7

## Closure

- dispatch audit #audit-a1-20261207-2026-12-06-1530-qdata-baseline-classification-plan-1-7c2d73b3 to s-wi8-audit-01
- accepted #audit-a1-20261207-2026-12-06-1530-qdata-baseline-classification-plan-1-7c2d73b3: passes closure audit——闭环审计者 s-wi8-audit-01 为冷启动独立会话，区别于草稿评审者 s-wi8-review-01 与执行者 s-wi8-exec-01。独立复跑五个验证键（reference-baseline、doc-timeliness、doc-references、doc-garbled、roadmap-structure）全部 exit=0，doc-garbled 经索引副本执行、真实索引未动；payload 复算一致，工作区恰为 18 个交付路径，暂存区为空。以自建探针把快照当数据独立复核：185 表 / 3,031 字段 / 439 种子（20/77/342）/ 71 命中 69 文件 / 730 源文件 / 30 索引，路由 53/52/41/1 与 page 并集 108，依赖 351+78 且抽样 10 行（含 managed、unresolved）属实，LICENSE 副本逐字节一致，分类与规则文件零偏差，快照清单抽 8 行校验值相符；无 P0、P1、P2。P3 两项不阻断：其一，Deferred 条目“每张零引用的表在 note 里记有大写形式的引用证据”措辞过宽——157 张零引用表里 103 张确有大写引用，另 54 张在任何大小写下都无引用（qrtz_*、jimu_*、huiyuan_*、rep_demo_*、onl_drag_* 等，note 如实写明无引用），准确事实以本回执与日志更正条目为准，计划正文受载荷摘要约束不在本次修订；其二，路线图的闭环说明写于审计结束之前，随本回执写入与 WI8 勾选后随交付提交即为事实。残余：`backend_reference_count` 区分大小写（watch-only residual，重开事件已写明）；54 张零引用表在任何大小写下无引用（note 已如实记录）。 payload=2775ef53f6c33f43e1656a55fc1e36fb2b00cd68d21f99adb8fc7c64969089e7 ownership=whole-files

## Deferred But Adjudicated

### 升级脚本、达梦对照脚本与 Docker 部署脚本的内容核对

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划只把这些脚本登记进快照清单（路径、角色、校验值）；它们相对基线脚本改了哪些表与数据，属于各业务域台账（WI38 至 WI45）的核对范围。
- Successor Required: `no`（重开事件：任一业务域台账发现基线脚本与升级脚本对同一张表的定义不一致时，先补一份升级脚本的差异清单）

### 运行期可达性与参考环境

- Classification: `watch-only residual`
- Why Not Blocking Closure: 分类来自静态源码；菜单的实际可见性、隐藏路由与运行期行为需要 qData 参考环境。
- Successor Required: `no`（重开事件：参考环境可用时由 WI9、WI14 核验；在此之前出现只能靠运行期判定的归类争议时，先补齐该处的静态证据）

### `qdata-service-ai` 不在反应堆内

- Classification: `watch-only residual`
- Why Not Blocking Closure: 快照清单如实登记它及其两个子模块为“未接入反应堆的模块”；它是否随开源版发布、其中的表与页面是否属于可达能力，静态源码回答不了。
- Successor Required: `no`（重开事件：任一业务域台账——最可能是智能问数域——需要判定它的表或页面时，先由所有者确认它是否属于固定快照的交付范围）

### `backend_reference_count` 区分大小写，多数业务表的计数为 0

- Classification: `watch-only residual`
- Why Not Blocking Closure: 计划把这个列定义成区分大小写的完整标识符计数，前提是代码里的表名与建表语句一样是小写；快照里的 Mapper XML 多以大写书写表名，185 张表里因此有 157 张的计数为 0。这个列不能当作“后端未使用”的证据：每张零引用的表在 note 里记有大写形式的引用证据，清单说明写明了这一局限；分类结论依据的是 note 里的证据，不是这个列。
- Successor Required: `no`（重开事件：任一业务域台账需要按后端引用筛选表时，先把口径改成不区分大小写、重新生成表分类基线并更新清单说明）
