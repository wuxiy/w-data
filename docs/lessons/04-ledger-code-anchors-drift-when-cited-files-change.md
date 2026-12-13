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

- 改动任何被台账引用的文件之后、交付之前，先列出指向这些文件的全部锚点（见预防清单的脚本），逐个打开被引用的行，按内容重新定位；代码迁到别的文件时把锚点改到新位置。
- 被本次触碰的台账行由本次改动负责；未被触碰的行若因本次改动而失效，要么在本次改到正确行号，要么在计划的 `## Deferred But Adjudicated` 里写明承接方与数量，不能只写「校验通过」。
- 同一次交付内再次改动被引用的文件时，对新写的锚点同样重新定位。

## 判定规则

改动了被台账引用的文件之后，「锚点仍有效」只有在同时满足以下两点时才算已核实：

- (a) 存在一条覆盖全集的命令，列出未被触碰的台账行里指向被改动文件的全部锚点（切分规则与台账校验器一致：按空白与中文标点切 token，取形如「路径:行号」的 token）；
- (b) 列出的每一处都打开被引用的行按内容核对过，数量对得上。

`ledger --check` 通过只说明路径存在且行号不越界，不是锚点有效的证据。

## 预防清单

- 交付前在仓库根运行下面的脚本：第一个参数是本次交付之前的提交，第二个参数是所涉域的台账目录。它列出未被触碰的台账行里指向被改动文件的锚点总数与逐文件数量。

  ```bash
  node -e '
  const fs=require("fs"),cp=require("child_process"),[base,dir]=process.argv.slice(1);
  const sh=c=>cp.execSync(c,{encoding:"utf8"});
  const changed=sh(`git diff --name-only ${base}`).split("\n").filter(p=>p&&fs.existsSync(p));
  const touched=new Set(sh(`git diff -U0 ${base} -- ${dir}`).split("\n").filter(l=>/^[+-]/.test(l)&&!/^(\+\+\+|---)/.test(l)).map(l=>l.slice(1)));
  let n=0,rows=0;const f={};
  for(const file of fs.readdirSync(dir).filter(x=>x.endsWith(".csv")))
    for(const row of fs.readFileSync(`${dir}/${file}`,"utf8").split("\n")){
      if(!row||touched.has(row))continue;let hit=0;
      for(const t of row.split(/[\s；;，,、。！？（）“”‘’]+/)){
        const m=/^([^:\s]+):(\d+)$/.exec(t);
        if(m&&t.includes("/")&&!m[1].startsWith("/")&&changed.includes(m[1])){n++;hit++;f[m[1]]=(f[m[1]]||0)+1;}}
      if(hit)rows++;}
  console.log("anchors",n,"rows",rows);
  console.log(Object.entries(f).sort((a,b)=>b[1]-a[1]).map(([k,v])=>v+" "+k.split("/").pop()).join(" | "));
  ' <基线提交> <台账目录>
  ```

- 脚本输出的是候选集合（指向被改动文件的全部锚点），其中被引用行内容未变的不算漂移；逐个打开核对后，把「候选数、实际漂移数、已重新定位数」写进计划或测试记录。
- 计划的验证键说明里写明：`ledger` 键只证明台账结构与引用格式，锚点内容另行核对并记录数量。
- 提升判断：已值得提升为检查脚本。理由有三：同一台账连续两次交付都出现（WI47、WI48），每次都逃过全部现有门槛，只靠事后审计发现；检测完全机械，把上面的脚本加上「被引用行相对基线内容已变或不存在」的判定，即可复现审计的 169 处与逐文件数字；不做成脚本，这一步会继续依赖执行者记得去做。本次只立经验并给出脚本，检查脚本的编写由协调者排期；脚本落地之前按上面的命令手工执行并记录数量。

## 相关文件

- `/scripts/qdata-reference/ledger.mjs`（`checkEvidenceRefs`、`checkVerifiedProof`）
- `docs/plans/qdata-migration/2026-12-13-0135-datasource-row-status-plan.md` 与 `docs/plans/qdata-migration/2026-12-13-1150-datasource-list-interaction-plan.md`（两份计划的闭环回执与 `## Deferred But Adjudicated`）
- `docs/lessons/02-universal-claims-need-full-population-check.md`（同源：没有看到反例不等于没有反例）
- `docs/logs/2026/12-13-qdata-migration.md`
