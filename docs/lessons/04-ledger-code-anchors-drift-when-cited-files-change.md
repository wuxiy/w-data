> Date: 2026-12-13

# 台账代码行号锚点随被引用文件的改动漂移，校验通过不是锚点有效的证据

## 场景

数据源域台账（`docs/references/qdata-1.6.11/ledgers/datasource/`）的目标证据与说明里写的是「路径:行号」。WI47 与 WI48 两次连续交付都改了被台账引用的文件，台账校验每次都通过，漂移都是闭环审计在交付后数出来的：

- WI47 闭环回执：未被该次触碰的行里约 70 处代码行号锚点因该次改动漂移（WI48 计划基线复数记为 72 处）。
- WI48 闭环回执：169 处行号锚点因该次改动漂移，含 WI47 当日标为已实现并验证的 5 行。
- 用下方预防清单里的脚本在返修后的树上复数（基线取 WI48 之前的提交）：未被触碰的台账行里，指向该次改动文件的锚点共 205 处、分布在 190 行，按文件为 `docs/design/datasource-management.md` 57、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx` 51、`apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx` 46、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java` 23、`services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java` 11、`apps/web/src/lib/api/datasource.ts` 9、`docs/testing/2026/12-13.md` 8（最后 8 处是测试记录的证据行引用，另有 `checkVerifiedProof` 校验）。审计判定漂移的 169 处等于 140 处代码文件锚点加上 owner doc 里的 29 处：它们指向第 21、25、29、30 行（依次 1、7、14、7 处），因为第 9 行插入了一段而整体下移两行，现在落在别的段落上；其余 28 处指向第 5 行，那一段是原地改写的，锚点仍落在同一段，不算漂移。
- 受影响的 5 个已实现并验证行：`docs/references/qdata-1.6.11/ledgers/datasource/pages.csv` 第 55、81、117、219 行与 `docs/references/qdata-1.6.11/ledgers/datasource/apis.csv` 第 15 行。列表文件的 51 处里有 35 处指向原来的第 107 行与第 145–207 行（筛选区的按钮与列表的渲染代码），这部分代码已迁到 `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-columns.tsx`（审计报告的计数为 37 处）。
- 同一次交付内部也会发生：WI48 返修使项目选择组件行号整体后移，当日新写的 20 处锚点全部需要按内容重新定位，而它们都没有越界。

## 根因

`/scripts/qdata-reference/ledger.mjs` 的 `checkEvidenceRefs`（第 438–453 行）只校验两件事：路径存在、行号不超过文件行数；`checkVerifiedProof`（第 457–471 行）只校验测试记录那一行的文字。两者都不看被引用的那一行现在是什么内容。文件改动后行号只要没越界，指向错误内容的锚点照样通过，于是「`ledger --check` 通过」被当成了锚点有效的证据。WI48 执行中校验器只报出 2 处越界锚点（第 27、146 行，行号 425 超出缩短后的文件），同一文件里其余在范围内的失效锚点全部静默通过。执行者改动文件时没有把「这个文件被哪些台账行引用」纳入交付前的检查，与 `docs/lessons/02-universal-claims-need-full-population-check.md` 里「没有看到反例就当成没有反例」是同一种疏漏。

## 正确做法

- 改动任何被台账引用的文件之后、交付之前，先运行预防清单里的锚点检查命令列出全部漂移，逐个打开被引用的行，按内容重新定位；代码迁到别的文件时把锚点改到新位置。
- 被本次触碰的台账行由本次改动负责；未被触碰的行若因本次改动而失效，要么在本次改到正确行号，要么在计划的 `## Deferred But Adjudicated` 里写明承接方与数量，不能只写「校验通过」。
- 同一次交付内再次改动被引用的文件时，对新写的锚点同样重新定位。

## 判定规则

改动了被台账引用的文件之后，「锚点仍有效」只有在同时满足以下两点时才算已核实：

- (a) 存在一条覆盖全集的命令，列出未被触碰的台账行里指向被改动文件的全部锚点（切分规则与台账校验器一致：按空白与中文标点切 token，取形如「路径:行号」的 token）；
- (b) 列出的每一处都打开被引用的行按内容核对过，数量对得上。

`ledger --check` 通过只说明路径存在且行号不越界，不是锚点有效的证据。

## 预防清单

- 交付前在仓库根运行 `fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain <域目录名>`：它检查各台账 `wdata_evidence` 列与备注列（`docs/testing/`、`docs/logs/` 前缀）里的「路径:行号」引用，以「台账行最后一次提交时被引用行的内容」为基线与当前工作区内容比较，比较前两边去首尾空白并把连续空白压成一个；归一化后不同或行号越界即漂移，被引用文件未跟踪、不存在或写入提交里读不到的条目单列为无法核对；有任一条目时退出码 1，并打印按台账与按被引用文件的数量。对未提交（工作区改过）的台账行只查行号越界并单列行数，这些行的内容核对由交付前的人工逐行复核负责。
- 用 `--print` 半机械地重新定位：逐条列出台账行、引用、写入时的那一行内容与建议行号（原内容在当前文件按同样归一化恰好一处命中时）；把引用改到新位置，多条台账行共用一句概述的改指到描述该行行为的具体段落；重新定位只改台账里的引用，不改被引用的文件。
- 计划的验证键说明里写明：`ledger` 键里的 `ledger.mjs --check` 只证明台账结构与引用格式，被引用行的内容由同一键里的 `anchors.mjs --check` 核对；两道检查都通过才算锚点核对完成。
- 提升判断：已落地为检查脚本 `scripts/qdata-reference/anchors.mjs`（测试在 `scripts/qdata-reference/anchors.test.mjs`），接入 `ledger` 验证键，不再依赖执行者记得手工清点；检测、基线取法与归一化规则以脚本头部说明为准。

## 相关文件

- `/scripts/qdata-reference/ledger.mjs`（`checkEvidenceRefs`、`checkVerifiedProof`）
- `docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md` 与 `docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md`（两份计划的闭环回执与 `## Deferred But Adjudicated`）
- `docs/lessons/02-universal-claims-need-full-population-check.md`（同源：没有看到反例不等于没有反例）
- `docs/logs/2026/12-13-qdata-migration.md`
