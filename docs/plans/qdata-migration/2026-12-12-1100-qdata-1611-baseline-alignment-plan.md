---
status: active
mission: qdata-migration
work-item: M2-WI46
verify: [snapshot, source, baseline, diff, ledger, historical, regression, timeliness, references, encoding]
---

# 2026-12-12-1100 qData v1.6.11 固定基线对齐计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 M2-WI46；所有者决定以 qData v1.6.11 作为固定对照基线，见 `docs/logs/2026/12-12.md`。
> Related: `docs/roadmaps/qdata-migration-roadmap.md` 中的 WI18；Doris 实施草案属于独立在途工作，不随本计划交付。

## Current Baseline

- 现有对照清单、数据源台账及生成器指向 1.6.9 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`。现有已勾选工作项及其证据记录的是当时的工作，不证明新版本同等覆盖或运行通过。
- 所有者指定的 v1.6.11 标签指向 `389fd38ba9356273d38a95f09754611a4df77419`；实施时须在干净快照中核对标签和提交。当前生成器检查提交、工作区、清单一致性及旧版数量锚点；它只生成五项派生清单，五项 WI7 源清单是输入，不能以简单改版本号代替重建。
- `/scripts/qdata-reference/ledger.mjs`、数据源 `scope.json` 和台账证据含旧版路径与源码锚点；源码、分类或行为改变时旧记录不能自动继承为新版本结论。Doris 计划仍是草案，依赖单独完成的新基线。

## Goals

- 交付可复现的 1.6.11 源清单、候选分类、许可证与可逐项审计的数据源域静态对照，核对数据源直接及传递依赖版本差异，使当前规范和入口准确指向这些证据，为 WI18 的独立计划评审提供前置基线。
- 旧版资料和历史计划、日志、测试记录保留原版本及当时结论；新版本的未核实项标为待核对，运行态和迁移状态只接受相应证据。
- 与原目标的区别：全平台 185 表、730 UI 文件的逐项分类语义审阅及跨域差异研究由独立工作项 WI52 承接；本计划仍生成全量候选并检查覆盖，不将候选、旧版状态或文件名匹配宣称为新版行为结论。数据源域及其直接/传递依赖对 WI18 的必要前置对照不得延期给 WI52。
- 所有者指定功能迁移优先：WI46 完成独立闭环后，按用户指定优先推进 WI18 的新范围评审与实施门控；WI52 位于路线图 M10，不是 WI18 前置。WI9 需尚缺的 qData 参考环境，亦不是 WI18 依赖；WI18 自身的数据源证据和隔离运行验证仍须完成。

## Non-Goals

- 不实现 Doris 或其他产品功能，不执行真实数据迁移，不修改外部 qData 快照或 w-continew 工作区。
- 不把静态清单、旧版本通过记录或模拟结果视为新版本运行验证；不将其他业务域台账宣称为已完成。
- 不在本工作项内完成其他业务域的分类语义审阅或跨域差异研究；相关未决证据与已发现差异转交 WI52 和各业务域工作项，按 `Deferred But Adjudicated` 跟踪。

## Task Route

- Type: `verification or audit work`；单一结果是可复现的新版本对照基线。
- Owner Docs: `docs/requirements/qdata-capability-preservation.md`、`docs/design/datasource-management.md`、`docs/architecture/project-vision.md`、`docs/architecture/system-architecture.md`、`docs/context/project-context.md`、`docs/references/README.md`、`docs/roadmaps/qdata-migration-roadmap.md`；同时核对 `AGENTS.md`、`README.md`、`THIRD_PARTY_NOTICES.md` 和文档路由。
- Skill Selection Basis: none；依项目基线、计划和审计指南执行。执行前重读 `docs/guides/plan-authoring-and-execution.md`、`docs/guides/audit-execution.md`、`docs/skills/README.md`、`docs/guides/doc-maintenance-checklist.md`。

## Infrastructure And Config Prereqs

- 在仓库外取得两个独立干净的 qData Git 快照：`QDATA_SNAPSHOT_DIR` 指向新版，`QDATA_OLD_SNAPSHOT_DIR` 指向旧版；仅从 Git blob 读取，不执行快照构建代码。新版标签、两个提交与两个工作区须同时通过检查。Node 使用项目要求的 22 主版本；工具执行不接触实际数据库、服务器或业务数据。
- 本计划为 M2-WI46 草案；不可复用已完成 WI7、WI8、WI39 作为新版本完成证明。保护已有未提交修改，涉及共用文件时先确认文件所有权。
- 验证键及仓库根目录命令：
  - `snapshot`: `test "$(git -C "$QDATA_SNAPSHOT_DIR" rev-parse HEAD)" = 389fd38ba9356273d38a95f09754611a4df77419 && test "$(git -C "$QDATA_SNAPSHOT_DIR" rev-parse 'v1.6.11^{commit}')" = 389fd38ba9356273d38a95f09754611a4df77419 && test -z "$(git -C "$QDATA_SNAPSHOT_DIR" status --porcelain)" && test "$(git -C "$QDATA_OLD_SNAPSHOT_DIR" rev-parse HEAD)" = 5a455b421e07c1ac567930b6e7547e3f4c110e23 && test -z "$(git -C "$QDATA_OLD_SNAPSHOT_DIR" status --porcelain)"`；若浅克隆未获取标签，先获取并验证该标签。
  - `source`: `node scripts/qdata-reference/source.mjs --check`；该计划新增脚本从新版快照 Git blob 重建五份源清单，并对仓库输出逐字节比较及运行完整性断言。
  - `baseline`: `node scripts/qdata-reference/build.mjs --check`。
  - `diff`: `node scripts/qdata-reference/diff.mjs --check && python3 scripts/qdata-reference/content-diff.py --check`；后者使用两个已校验的 Git blob 流，比较逐字节行后缀，`prefix-only` 只代表差异落在文件开头，不证明语义等价。
  - `ledger`: `node scripts/qdata-reference/ledger.mjs --check --domain datasource`。
  - `historical`: 在仓库根目录执行 `QDATA_HISTORICAL_CHECK_DIR="$(mktemp -d)" && git archive 4c78010d086e65c007c132d3f5b7475959bfc5a0 | tar -x -C "$QDATA_HISTORICAL_CHECK_DIR" && (cd "$QDATA_HISTORICAL_CHECK_DIR" && QDATA_SNAPSHOT_DIR="$QDATA_OLD_SNAPSHOT_DIR" node scripts/qdata-reference/build.mjs --check && QDATA_SNAPSHOT_DIR="$QDATA_OLD_SNAPSHOT_DIR" node scripts/qdata-reference/ledger.mjs --check --domain datasource)`；以该固定 w-data 提交的旧脚本和旧台账复现 1.6.9，结果只证明该提交的历史状态；记录临时目录并在检查后清理。
  - `regression`: `node --test scripts/qdata-reference/*.test.mjs && python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'`，测试文件为本计划交付内容，必须覆盖以下失败与一致性路径；两个快照变量须设置，避免快照相关用例跳过。
  - `timeliness`: `node tools/check-doc-timeliness.mjs`。
  - `references`: `node tools/check-doc-references.mjs`。
  - `encoding`: `node tools/check-docs-garbled.mjs --blocking`；此命令只检查 Git 跟踪的文档，新增文件按项目规则纳入检查，明确列出检查范围；不得因此暂存或覆盖无关变更。

## Phase 1 — 固定快照和重建源清单

Targets: `scripts/qdata-reference/`、`docs/references/qdata-1.6.11/`。
Skill: none

- [x] Proof: 核对标签、提交、工作区和许可文件，记录命令与结果；基于两个固定提交逐类列举新增、删除和修改的源码路径、SQL、依赖与许可证差异；旧快照无法获得时阻止宣称完整差分。
- [x] Add: `/scripts/qdata-reference/source.mjs` 从固定提交 Git blob 可重复生成新版菜单种子、菜单与页面匹配、建表、字段和 UI 源文件五项源清单；`--check` 必须在内存或临时目录独立重建五项并与仓库逐字节比较，失败时非零退出，不能读取现存源清单作为重建数据。明确 SQL 入口、解析边界和行号来源，避免个人信息进入清单。对完整源集合做双向覆盖、重复与丢失检查。
- [x] Fix: 适配 `build.mjs` 的提交、路径、SQL 角色及版本判断；基于独立统计重建新版数量和完整性断言，不盲目沿用旧数，也不删除防漏断言。生成快照、依赖、许可统计；复核许可文本与声明变化。
- [x] Add: 生成覆盖全部表和 UI 文件的新版候选分类，逐项保留待定处置并校验规则与源集合双向覆盖、重复和孤儿；记录相对旧版增删改及候选/待定边界。此前已取得的逐项审阅证据保留；不因名称或路径相同继承领域、行为或迁移结论。全平台分类语义逐项审阅由 WI52 接续，不在此声称完成。
- [x] Proof: 添加有意义的生成器回归测试，至少覆盖错误提交、脏快照、源项缺失或新增、规则缺失或重复、清单漂移以及确定性输出；五项源清单分别篡改或漏项时 `source --check` 均须失败。另用独立预期结果的 SQL / 菜单匹配 / UI 路径解析样例检验复杂语法、换行转义和误解析，确保源生成器和其检查不会共同漏掉同一项；`snapshot`、`source`、`baseline`、`regression` 最终通过。

## Phase 2 — 数据源台账重取证

Targets: `/scripts/qdata-reference/ledger.mjs`、`docs/references/qdata-1.6.11/ledgers/datasource/`、`docs/requirements/qdata-capability-preservation.md`、`docs/design/datasource-management.md`。
Skill: none

- [x] Add: 按新版清单及快照重新发现数据源域菜单与权限、接口与表、字段与模型、页面与行为、类型和字典；检查资产与研发入口、控制器及页面的新增、删除、移动与变化，更新 `scope.json` 而非假设旧锚点穷尽新版。
- [x] Proof: 从数据源入口、控制器、服务和连接器沿调用与类型引用追踪新版直接及传递依赖，至少覆盖 PostgreSQL / Doris 方言、catalog / schema、标识符引用、项目访问及权限；结合两版 tree 和内容差异枚举受影响源码、记录判定理由与具体行，未能解析的动态调用显式保留未知并判断是否阻断 WI18。仅按文件名搜索或以公共后缀相同推定间接依赖无变化不能通过；发现影响字段、类型、接口、权限或行为的行须更新台账或标为有承接的 `待核对`。
- [x] Fix: 在需求、台账说明及校验器中统一定义 `menus.csv`、`fields.csv`、`apis.csv`、`pages.csv`、`types.csv` 均可使用 `待核对`；它仅表示尚未完成新版对照，不代表未实现、不迁移、已映射或已验证。每条待核对行必须写明待核事项和可追溯承接人：已有未完成的路线图工作项编号，或明确具名的责任人；不得以即将关闭的 WI46 自身、空值或模糊占位充当承接。校验器须在 `--check` 阻止缺失事项或承接人的行，而非仅在 `--summary` 提示。
- [x] Fix: 更新台账校验器的路径与锚点解析，覆盖新版全部现算锚点；所有记录指向可定位的新版来源。已声称映射、实现或验证的行须有与该结论对应且适用于新版的 w-data 证据，`待核对` 行可暂缺目标侧证据但不可填伪造的结论。旧版状态须逐项复核，缺少有效证据标待核对，不把旧版审计或运行结果直接升级成新版通过；记录旧项、新项及后续裁定的对应关系。
- [x] Proof: 提供锚点双向覆盖、重复/孤儿、无效证据与状态异常的回归测试；覆盖五类台账均接受有事项和有效承接的 `待核对`，并拒绝空状态、缺事项、无效或已关闭承接项、以 WI46 自承接，以及缺少新版适用证据却标为已映射或已实现并验证的行。运行 `ledger`、`regression`。旧有证据和所有者裁定保留其适用范围，发现不等价须写明，不能自行扩大迁移范围。

## Phase 3 — 当前事实源对齐与独立验收

Targets: 本计划 Task Route 的 owner docs 和入口、`docs/index.md`、`docs/context/codebase-map.md`、`docs/references/qdata-component-inventory.md`、`docs/logs/`。
Skill: none

- [x] Fix: 全仓检索旧提交、版本、路径与旧计数；逐文件分类为当前规范、当前入口或历史证据，当前事实改为经新版复核的事实和链接，未核实项目明确待核对；保留历史计划、分析、测试和日志的原版本语义与可用链接。保留旧版参照目录作为可追溯证据；在旧清单及数据源台账 README 标示其历史范围，说明新版默认脚本不再用于旧版复现，并写明 `historical` 的固定 w-data 提交及完整可执行命令。
- [x] Fix: 更新路线图中新基线工作的依赖与事实描述，保留旧 WI7、WI8、WI39 的历史完成事实；Doris 等后续工作的版本前提与未验证状态保持一致。同步第三方许可和文档入口；按日志指南记录决定及 bug/lesson 评估。
- [x] Proof: 运行全部验证键，含 `historical` 对旧版两个校验器的复现；记录实际命令、提交、范围、退出码与未验证项；检查差分与新增路径、清单数量和权限，运行 `node tools/plan-status.mjs --check` 指向本计划。若 WI18 前置覆盖仍未知则保持未完成。

## Execution

- Executor: 01a26877-2f7b-76d3-a9ea-dca87cbb5b87
- 前任执行者 01a265de-7cc1-76c2-ad0c-c2b63018fa4d、接续执行者 01a26816-b69d-7820-bfa6-77e836a8fcd7 均因使用额度中断；现任执行者复核并继续处理其未提交成果。
- 2026-12-12：旧快照 HEAD 为 `5a455b421e07c1ac567930b6e7547e3f4c110e23`，`git status --porcelain` 为空。新版快照正在准备，尚未核对。独立 SQL 样例发现旧解析器未解码换行转义，已补充常见转义处理及三项回归；新版源清单、分类和台账均未完成。
- 中间验证（非最终交付凭据）：`node --test scripts/qdata-reference/sql-parser.test.mjs` 3 项通过；以旧快照运行当前 `build.mjs --check` 与 `ledger.mjs --check --domain datasource` 均 exit=0。按 `historical` 命令从固定提交 `4c78010d086e65c007c132d3f5b7475959bfc5a0` 解包至 `/private/tmp/wdata-historical.zyEvHb`，旧脚本两项检查 exit=0，临时目录已清理。结果仅证明 1.6.9 历史范围。
- 旧版样本开发：新增 `source.mjs`，针对初始化 SQL 的 `NO_BACKSLASH_ESCAPES` 解析模式生成五份源清单；使用旧快照的 Git blob 与 tree 作为输入，与旧 CSV 按解析后的行逐项比较，菜单 439、匹配 77、表 185、字段 3031、UI 源文件 730 行均无差异。独立样例覆盖 SQL、路径、空值、转义、行号、重复与五份清单缺失/篡改；不能据此证明新版完整或最终生成器验收通过。新版计数锚点、快照、分类及台账仍待完成。
- 台账校验准备：五类行支持有具体事项和未完成工作项或具名责任人的 `待核对`；拒绝 WI46 自承接与已关闭、缺失工作项。以旧版台账临时副本逐类测试完整 `--write`、`--check`，有效的五类均 exit=0，无事项且以 WI46 自承接的五类均 exit=1；旧版台账原件仍通过检查。`node --test scripts/qdata-reference/*.test.mjs` 共 13 项通过。新版锚点及新版适用证据检查尚未完成，不能以中间验证替代最终台账验收。
- 接续执行中间结果：新版快照 HEAD、`v1.6.11^{commit}` 均为 `389fd38ba9356273d38a95f09754611a4df77419`，新旧快照工作区均干净。使用 Node 22.23.5 与新版快照执行 `source.mjs --write` 和 `source.mjs --check` 均 exit=0；五份清单依次含菜单 439、页面匹配 77、表 185、字段 3031、UI 文件 730 项。`node --test scripts/qdata-reference/*.test.mjs` 在 Node 22 下 15 项通过。以上仅为生成一致性与局部样例，不构成完整性验收。
- 接续执行差分：新增 `/scripts/qdata-reference/diff.mjs` 从两份干净快照的 Git tree 生成 `docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv`；设置计划中的两个快照变量后，Node 22 下 `--write`、`--check` 均 exit=0。差分 3283 项，新增 1、修改 3282；其中 SQL 89、依赖文件 43、其他 3151，按文件名识别的许可证文件无变化，根与 UI LICENSE 在新旧快照的 blob 均为 `9962d4d644c1db083c1ae3785e845098543c3154`。该清单只列 tree 变化，尚未完成内容语义、分类与许可证声明审阅。
- 解析器中间修正：针对 SQL 模式作用时点及不支持的表达式、值元组后的更新表达式、默认模式未知转义、字符串中的伪主键新增独立反例与处理；修复经符号链接路径运行时主入口不执行的问题。使用 Node 22 和新版快照运行 `node --test scripts/qdata-reference/*.test.mjs`，19 项通过，其中正式 CLI 在隔离临时副本中逐份拒绝五种清单的缺失和篡改；新版 `source.mjs --check` 仍 exit=0。反例说明解析器风险，不表示这些语法问题已出现在新版快照；完整性断言、分类及后续台账工作仍未完成。
- 对两版五份源 CSV 按菜单 ID、表名、字段和文件路径比较：菜单、页面匹配、UI 文件各行无差异；表和字段各行仅 `source_line` 变化，全部增加 6。该结果不证明 SQL 其他部分、源码或运行行为等价。使用 Node 22 和旧快照运行当前 `build.mjs --check`、`ledger.mjs --check --domain datasource` 均 exit=0，仅为旧版回归。
- 新版派生清单中间结果：`build.mjs` 已切换固定提交、标签和输出路径，Node 22 下新版 `--write`、`--check` exit=0；185 条表规则及 730 条 UI 规则均保留旧版领域作为待审候选，裁定均为待定，不是逐项审阅结论。独立 XML / JSON 统计得到 53 个 POM、351 个依赖元素、78 个 npm 条目；源码头注统计 Java 为 2060/2061，唯一新增 Java 未命中头注规则。规则逐项审阅、负向测试及最终版本一致性尚待完成。
- 数据源域中间结果：`scripts/qdata-reference/datasource-diff.py` 使用两份固定干净快照比较历史台账引用及按名称发现的数据源路径。旧台账引用 34 个上游文件，变化限文件起始行；按名称发现 78 条路径、新增和删除均为 0，其中 63 个可识别文本的变化也限起始行；此方法不能证明未按名称命名的入口已穷尽。扩展 scope 与校验器以覆盖资产和研发页面，并按来源行检查页面元素。新版候选台账共 337 行，资产和研发入口 14 个菜单已按新版种子、当前目标权限和设计裁定完成静态核对；其余 323 行为空状态。`ledger.mjs --check --domain datasource` 按预期 exit=1、323 处空状态；页面重复来源行的反例能检出重复与缺失，`node --test scripts/qdata-reference/ledger.test.mjs` 的 6 项通过。逐行对照、状态证据和承接未完成，此结果不是验收凭据。
- 本次接续核查：现有 337 行台账均有状态，以上 323 行空状态是早期中间记录；Node 22.23.5、新版快照下台账检查 exit=0。修复校验器静默跳过格式无效证据的问题，并要求已验证状态引用含新版与通过标记的具体记录行；检查不替代逐项语义审阅。修复后 `ledger.test.mjs` 8 项通过，台账检查 exit=0；修复最后一项门槛前全量回归 23 项通过、无跳过，最终全量回归仍需重跑。分类候选逐项审阅、全版本差异语义复核及完整验收仍未完成。
- 继续核查：Node 22.23.5 设置新版快照后，`node --test scripts/qdata-reference/*.test.mjs` 24 项通过、0 跳过、exit=0；`node tools/check-doc-timeliness.mjs` 和 `node tools/check-doc-references.mjs` 均 exit=0。对比两版 Git blob，项目表单与集成任务表单差异限开头版权段；初始化 SQL 两版共同尾部 236148 行，差异在前 15 / 21 行；根 LICENSE 全文一致。需求文档对应来源链接更新为新版，旧版截图注明历史范围。以上不是闭环验收；分类 185 条表及 730 条 UI 裁定仍为待定。
- 独立只读检查发现可用旧版表头和无关目标行冒充已映射菜单证据；现将菜单、字段、接口、类型来源绑定现算新版锚点，菜单目标 ID 和字段目标列须出现在引用行，增加正式 CLI 篡改反例。已验证记录还须含具体台账项目，并拒绝“未通过”等否定结果。页面、接口、类型的目标证据与所声明行为是否相符仍需逐项语义审阅，路径或文本命中不构成证明。修正 quartz_job、quartz_job_log 将应用任务表误称引擎内部表的候选备注，分类处置仍待定。以隔离临时 Git index 和 objects 纳入新增文档执行 `node tools/check-docs-garbled.mjs --blocking`：扫描 130 个文档、exit=0；真实 index 未修改。
- 范围调整前的增量证据：27 张智能问数/基础管理表已核对建表注释，25 个 UI 文件已补声明或跨域调用锚点，均不证明运行行为。内容范围清单覆盖 3283 条 tree 差异，其中 3225 条差异限开头、57 条需审阅头部外文本、1 条新增；该结果不证明内容语义等价。已发现 PostgreSQL / Doris 命名空间、项目访问、任务和质量权限等变化；数据源相关项已标为待核对并由 WI18 承接，其他域待 WI52 与对应工作项继续处理。
- 所有者要求优先推进功能迁移；协调者将原全平台分类和跨域差异目标拆为独立 WI52，本计划保留可复现基线、数据源台账及其直接/传递依赖差异。已回到 draft，原评审针对旧范围，不构成新范围的评审通过；必须重新独立评审并获接受后才能恢复实施，历史执行记录和在途文件继续保留。
- 新范围评审接受后，数据源入口、工厂、方言和项目权限的静态链路、两版台账对应与未决边界记录于 `docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md`。独立预审指出研发入口 99 条结论保留“待逐项对照”、另有 4 处截断；已先降级并逐项核查其中涉及 WI18 的 59 条及原有 10 条条件，保留未验证的 Doris/权限运行边界；其余 40 条按具体事项交 WI40。详情抽屉 26 处目标行号漂移已修正，CLI 补目标字段错行和无新版通过记录反例；`--check` 不替代语义审阅或参考环境验证。
- 后续只读复核发现研发 Schema 的两个备注错误继承资产入口的 MongoDB 条件，已按两种源码分别修正；补充两条类型列的实际值证据，修正两个提交处理函数的“新建先测试”遗漏 `canTest` 前提。新版研发源码的 Schema 条件不含 Doris，目标现有 PostgreSQL Schema 必填；Doris catalog / schema 的设计和隔离运行等价须由 WI18 证据裁定，不能从该静态对照推定。

### 待独立核验的文件归属

以下为执行者提出的逐文件范围，不是 payload 快照或整文件所有权结论。协调者和独立审计者须逐项核对已有用户内容及全部差异，不能依据目录或此列表自动提交。

本计划的脚本及回归候选：

```text
scripts/qdata-reference/build.mjs
scripts/qdata-reference/build.test.mjs
scripts/qdata-reference/content-diff.py
scripts/qdata-reference/datasource-diff.py
scripts/qdata-reference/diff.mjs
scripts/qdata-reference/ledger.mjs
scripts/qdata-reference/ledger.test.mjs
scripts/qdata-reference/source.mjs
scripts/qdata-reference/source.test.mjs
scripts/qdata-reference/sql-parser.test.mjs
scripts/qdata-reference/test_content_diff.py
```

本计划的新版清单与台账候选：

```text
docs/references/qdata-1.6.11/README.md
docs/references/qdata-1.6.11/ledgers/datasource/README.md
docs/references/qdata-1.6.11/ledgers/datasource/apis.csv
docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md
docs/references/qdata-1.6.11/ledgers/datasource/fields.csv
docs/references/qdata-1.6.11/ledgers/datasource/menus.csv
docs/references/qdata-1.6.11/ledgers/datasource/pages.csv
docs/references/qdata-1.6.11/ledgers/datasource/scope.json
docs/references/qdata-1.6.11/ledgers/datasource/types.csv
docs/references/qdata-1.6.11/qdata-1.6.11-LICENSE.txt
docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv
docs/references/qdata-1.6.11/qdata-1.6.11-dependencies.csv
docs/references/qdata-1.6.11/qdata-1.6.11-license-sources.md
docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv
docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv
docs/references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv
docs/references/qdata-1.6.11/qdata-1.6.11-schema-tables.csv
docs/references/qdata-1.6.11/qdata-1.6.11-snapshot-inventory.csv
docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv
docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv
docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv
docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv
docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-files.csv
docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv
```

入口、事实源及历史说明候选：

```text
AGENTS.md
README.md
THIRD_PARTY_NOTICES.md
docs/architecture/project-vision.md
docs/architecture/system-architecture.md
docs/context/codebase-map.md
docs/context/project-context.md
docs/design/datasource-management.md
docs/design/project-management.md
docs/index.md
docs/references/README.md
docs/references/qdata-1.6.9/README.md
docs/references/qdata-1.6.9/ledgers/datasource/README.md
docs/references/qdata-component-inventory.md
docs/requirements/qdata-capability-preservation.md
docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md
```

明确共享、须整文件确认后再确定交付归属：`docs/roadmaps/qdata-migration-roadmap.md` 包含协调者的 WI52 顺序与 WI46 依赖调整；`docs/logs/2026/12-12.md` 包含所有者多项当日决定。预存的 WI18 草案、12 月 11 日迁移进度分析、12 月 12 日 Doris 隔离探针分析和 12 月 11 日开发日志属于其他未交付在途工作，不纳入本次候选，也不视为已在仓库中交付；本计划依赖的用户决定、数据源差异与证据在本计划、当日日志及新版台账中保留。

## Draft Review Record

- dispatch review #review-r1-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-a1b2c3d4 to 01a265e0-a2c7-7561-8c5f-1111e56d257b
- 2026-12-12：iteration 1，共识 issues #review-r1-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-a1b2c3d4
  P1：各台账须具备有责任承接的未核对状态；五份源清单须有从 blob 独立重建及逐字节校验。P2：新版脚本切换后须保留明确可执行的旧版复现方式。上述问题已在草案中补充，待再次独立评审。

- dispatch review #review-r1-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-e5f6a7b8 to 01a265e0-a2c7-7561-8c5f-1111e56d257b
- 2026-12-12：iteration 2，共识 pass #review-r1-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-e5f6a7b8
  复核两项 P1 和一项 P2 的修订，未发现新的未裁定阻塞；实际快照与验证留待执行。

- dispatch review #review-r2-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-1a2b3c4d to 01a2687b-cfd4-7512-ac68-bb632c86fa39
- 2026-12-12：iteration 1，共识 issues #review-r2-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-1a2b3c4d
  P1：WI52 位于 WI18 之前会与所有者指定的功能优先顺序冲突；WI9 因缺少参考环境尚不能执行，不应隐性阻塞用户指定的 WI18。P2：WI18 草案的“全项目对照归属”表述过宽，应明确前置为 WI46 的数据源域及直接/传递依赖闭环，WI52 全平台复核不阻塞 WI18。协调者已将 WI52 移至路线图 M10，两份草案已澄清门控；本轮为 issues，修订后须再次独立复评，不构成通过或闭环验收。

- dispatch review #review-r2-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-5e6f7a8b to 01a2687b-cfd4-7512-ac68-bb632c86fa39
- 2026-12-12：iteration 2，共识 pass #review-r2-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-5e6f7a8b
  WI52 已调整至后续里程碑；WI18 明确仅依赖数据源范围及其直接、传递依赖的闭环。实际内容与验证仍须独立闭环审计。

- dispatch review #review-r3-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-aabbccdd to 01a2687b-cfd4-7512-ac68-bb632c86fa39
- 2026-12-12：iteration 1，共识 pass #review-r3-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-aabbccdd
  验证仍由阶段 Proof 承接，独立闭环审计保留在 Closure；未降低范围和验收要求。

## Verification

- pass snapshot wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass source wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass baseline wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass diff wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass ledger wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass historical wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass regression wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass timeliness wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass references wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f
- pass encoding wi46final exit=0 payload=9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f

- pass snapshot wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass source wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass baseline wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass diff wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass ledger wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass historical wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass regression wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass timeliness wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass references wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7
- pass encoding wi46final2 exit=0 payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7

- payload 9085a45e9e40625a7dd2760e761936c8fa2798d8972806314680791fe7be574f base=4c78010d086e65c007c132d3f5b7475959bfc5a0 paths=["AGENTS.md","README.md","THIRD_PARTY_NOTICES.md","docs/architecture/project-vision.md","docs/architecture/system-architecture.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/project-management.md","docs/index.md","docs/logs/2026/12-12.md","docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md","docs/references/README.md","docs/references/qdata-1.6.11/README.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md","docs/references/qdata-1.6.11/ledgers/datasource/fields.csv","docs/references/qdata-1.6.11/ledgers/datasource/menus.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/references/qdata-1.6.11/ledgers/datasource/scope.json","docs/references/qdata-1.6.11/ledgers/datasource/types.csv","docs/references/qdata-1.6.11/qdata-1.6.11-LICENSE.txt","docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv","docs/references/qdata-1.6.11/qdata-1.6.11-dependencies.csv","docs/references/qdata-1.6.11/qdata-1.6.11-license-sources.md","docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv","docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv","docs/references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv","docs/references/qdata-1.6.11/qdata-1.6.11-schema-tables.csv","docs/references/qdata-1.6.11/qdata-1.6.11-snapshot-inventory.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv","docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-files.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv","docs/references/qdata-1.6.9/README.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-component-inventory.md","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/build.mjs","scripts/qdata-reference/build.test.mjs","scripts/qdata-reference/content-diff.py","scripts/qdata-reference/datasource-diff.py","scripts/qdata-reference/diff.mjs","scripts/qdata-reference/ledger.mjs","scripts/qdata-reference/ledger.test.mjs","scripts/qdata-reference/source.mjs","scripts/qdata-reference/source.test.mjs","scripts/qdata-reference/sql-parser.test.mjs","scripts/qdata-reference/test_content_diff.py"]
- payload 876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7 base=4c78010d086e65c007c132d3f5b7475959bfc5a0 paths=["AGENTS.md","README.md","THIRD_PARTY_NOTICES.md","docs/architecture/project-vision.md","docs/architecture/system-architecture.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/datasource-management.md","docs/design/project-management.md","docs/index.md","docs/logs/2026/12-12.md","docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md","docs/references/README.md","docs/references/qdata-1.6.11/README.md","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md","docs/references/qdata-1.6.11/ledgers/datasource/fields.csv","docs/references/qdata-1.6.11/ledgers/datasource/menus.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/references/qdata-1.6.11/ledgers/datasource/scope.json","docs/references/qdata-1.6.11/ledgers/datasource/types.csv","docs/references/qdata-1.6.11/qdata-1.6.11-LICENSE.txt","docs/references/qdata-1.6.11/qdata-1.6.11-content-diff.csv","docs/references/qdata-1.6.11/qdata-1.6.11-dependencies.csv","docs/references/qdata-1.6.11/qdata-1.6.11-license-sources.md","docs/references/qdata-1.6.11/qdata-1.6.11-menu-seed.csv","docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv","docs/references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv","docs/references/qdata-1.6.11/qdata-1.6.11-schema-tables.csv","docs/references/qdata-1.6.11/qdata-1.6.11-snapshot-inventory.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-table-rules.csv","docs/references/qdata-1.6.11/qdata-1.6.11-tree-diff.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-classification.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-files.csv","docs/references/qdata-1.6.11/qdata-1.6.11-ui-source-rules.csv","docs/references/qdata-1.6.9/README.md","docs/references/qdata-1.6.9/ledgers/datasource/README.md","docs/references/qdata-component-inventory.md","docs/requirements/qdata-capability-preservation.md","docs/roadmaps/qdata-migration-roadmap.md","scripts/qdata-reference/build.mjs","scripts/qdata-reference/build.test.mjs","scripts/qdata-reference/content-diff.py","scripts/qdata-reference/datasource-diff.py","scripts/qdata-reference/diff.mjs","scripts/qdata-reference/ledger.mjs","scripts/qdata-reference/ledger.test.mjs","scripts/qdata-reference/source.mjs","scripts/qdata-reference/source.test.mjs","scripts/qdata-reference/sql-parser.test.mjs","scripts/qdata-reference/test_content_diff.py"]

执行者中间验证，非 payload 绑定的最终验收凭据（全部在仓库根运行，Node 22.23.5，`QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611`，`QDATA_OLD_SNAPSHOT_DIR=/Users/wuxi/workspace/w-project/upstreams/qdata`）：

- 按 `snapshot` 完整命令核对新旧 HEAD、新版标签与干净工作区，exit=0；`node scripts/qdata-reference/source.mjs --check` 五份源清单一致，exit=0。
- `node scripts/qdata-reference/build.mjs --check` 与 `node scripts/qdata-reference/diff.mjs --check && python3 scripts/qdata-reference/content-diff.py --check` 均 exit=0；分类为 185 表/730 UI 候选、差分共 3283 路径，候选不是迁移或运行证明。
- `node scripts/qdata-reference/ledger.mjs --check --domain datasource` exit=0；按 `historical` 命令在 `/private/tmp/wdata-historical.S8DzxC` 解包固定提交，两项旧脚本 exit=0，目录已清理，仅证明 1.6.9 历史状态。
- `node --test scripts/qdata-reference/*.test.mjs && python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` 在修正研发 Schema、目标行号与权限条件后运行，exit=0：Node 25 项通过、0 跳过，Python 3 项通过。`node tools/check-doc-timeliness.mjs` 和 `node tools/check-doc-references.mjs` exit=0；以隔离临时 Git index 和 objects 纳入新增文档执行 `node tools/check-docs-garbled.mjs --blocking`，扫描 131 文档、exit=0，不修改真实 index。正式 payload、逐文件所有权和独立闭环审计仍待协调者处理。

2026-12-12 对复评后工作区重跑全部验证，环境为 Node `v22.23.5`，新版快照 `/private/tmp/wdata-qdata-v1611`、旧版快照 `/Users/wuxi/workspace/w-project/upstreams/qdata`，设置 `PYTHONDONTWRITEBYTECODE=1`；以下均为执行者非 payload 绑定结果：

- `snapshot`：执行本计划 Infrastructure 中的完整提交、标签及工作区 `test` 命令，exit=0；新版及标签为 `389fd38ba9356273d38a95f09754611a4df77419`，旧版为 `5a455b421e07c1ac567930b6e7547e3f4c110e23`，两者均干净。
- `node scripts/qdata-reference/source.mjs --check`、`node scripts/qdata-reference/build.mjs --check`、`node scripts/qdata-reference/diff.mjs --check && python3 scripts/qdata-reference/content-diff.py --check` 和 `node scripts/qdata-reference/ledger.mjs --check --domain datasource` 均 exit=0；源清单依次 439 / 77 / 185 / 3031 / 730 项，tree 与内容边界差分各 3283 项。53 个候选交付文件均存在、是普通文件、权限为 0644 且未被忽略；真实 index 无暂存。
- `historical`：按本计划 Infrastructure 中的 `git archive 4c78010d086e65c007c132d3f5b7475959bfc5a0` 完整命令，在 `/private/tmp/wdata-historical.4Ul4li` 用旧快照执行旧版 build 与 ledger，均 exit=0；临时目录已清理，仅复现 1.6.9 的历史状态。
- `node --test scripts/qdata-reference/*.test.mjs && python3 -m unittest discover -s scripts/qdata-reference -p 'test_content_diff.py'` exit=0：Node 25 项通过、0 跳过，Python 3 项通过；未生成 Python 缓存。
- `node tools/check-doc-timeliness.mjs` exit=0，扫描 63 文档；`AGE_ACTIVE_DOC_FILES='AGENTS.md,docs/index.md,docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md' node tools/check-doc-references.mjs` exit=0，扫描 76 个活跃文档。复制真实 index 到临时 index、设置独立 Git objects 且以真实 objects 作为 alternates，将新增文档加入临时 index 后运行 `node tools/check-docs-garbled.mjs --blocking`，扫描 131 文档、exit=0；没有改变真实 index。`git diff --check` exit=0。
- `node tools/plan-status.mjs --check docs/plans/qdata-migration/2026-12-12-1100-qdata-1611-baseline-alignment-plan.md` exit=0、收据完整性 PASS；运行时尚未填写 payload 绑定的验证和 Closure，故报告 not delivery-ready。

边界：分类只为候选，其他域逐项语义及差异由 WI52 接续；参考环境角色可达性、动态依赖、Doris 和 PostgreSQL 的新版运行等价未验证，须由相关工作项及 WI18 的隔离验证处理。生成器报告一个仅在注释中的未解析路由引用、51 条未解析 Maven 依赖版本；这些不能被表述为已解决或运行通过。

## Closure

- dispatch audit #audit-wi46final-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-abcdef12 to 01a269f3-b9c0-7851-85cf-d49fe781db26
- rejected #audit-wi46final-2026-12-12-1100-qdata-1611-baseline-alignment-plan-1-abcdef12: 三处公共方言差异缺精确行号与逐处判定，补齐后须重新固定快照并复审。
- dispatch audit #audit-wi46final-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-1234abcd to 01a269f3-b9c0-7851-85cf-d49fe781db26
- accepted #audit-wi46final-2026-12-12-1100-qdata-1611-baseline-alignment-plan-2-1234abcd: payload=876d37f5e0005cc43be9e0a98a5db8702df40e75f9a4ae63e573045fd40fead7 ownership=whole-files；审计者 Node 22 独立复跑 source、ledger、Node 25 项、Python 3 项及时效和引用通过，其余采信执行者本轮验证及前轮独立复跑；encoding 为本轮隔离交付视图 127 文档；台账结构全量机械检查，业务语义与依赖为源码抽样，动态注入、权限和运行等价由 WI18 验证，未声称 337 行均经人工审核。

独立闭环审计须核实数据源逐项证据、传递依赖范围和文件所有权后方可完成本工作项；该审计不替代 WI18 草案复评和隔离环境验证。

## Deferred But Adjudicated

全平台 185 张表和 730 个 UI 文件的分类语义逐项审阅，以及数据源必要直接/传递依赖以外的跨域版本差异研究，由路线图 M10 的 **WI52** 承接（依赖 WI46；须建立独立计划并经独立评审）；此前 27 张表及 25 个 UI 文件的局部审阅证据保留供接续。已发现的任务权限、质量权限与执行差异同时由 WI40 / WI43 的对应领域台账承接；其他业务域逐项台账仍由各域工作项承接。候选归属、未审文件及差异边界不代表迁移或运行验收。按所有者指定优先 WI18，WI52 在后续路线图选择中启动，不把同一工作项拆入两个计划。
