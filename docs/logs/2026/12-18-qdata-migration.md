# Development Log - 2026-12-18 - qdata-migration

### 2026-12-18

- User decision: 所有者 2026-12-17 对批次 A（建模功能批次，锚点 `docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md` 的「批次决定」与 Execution）的三项决定：建模记录的删除按逻辑删除加引用保护实现（原话「批准，在批次内的切片 13 实现」）；物化执行 DDL 用已登记 Doris 数据源的凭据（原话「用默认的已登记的数据源凭据」）；执行者被每周 / 月度使用上限切断后由协调者直接接着做（原话「乙」），独立性由批次末的一位独立审计者保证。
- AI decision: 台账同步的范围——菜单、接口、字段三份逐行落定，页面台账只把浏览器套件走到的行记「已实现并验证」，其余记「待核对」并由路线图新增的 WI54（建模域优化）承接；备选「现在把 1136 行页面逐元素对照完」与所有者「功能批次优先、逐项对照放优化阶段」的决定相反，而 WI25、WI26 随本批关闭后不能再承接待核对的行。
- AI decision: 建模浏览器套件每整页打开一个建模页面就重新选当前项目，不改工作台——当前项目只存在页面内存、整页加载后清空是既有行为；备选「把当前项目持久化」是工作台的行为变更，超出本批。
- AI decision: 对照用的 qData 快照改为经 SSH 取固定提交的无 blob 稀疏克隆（只取台账读取的文本源码，分 27 个小批次），台账工具不再对稀疏快照请求全仓库的 blob 大小（提交 `1c77576`）；备选「等 HTTPS 全量克隆」在当时的链路下（约 15–25 KB/s，`early EOF`）不可行。
- AI decision: 执行者被每周 / 月度上限切断后，协调者原判断闭环审计也要等到 2026-12-19 23:58 额度重置；派发前用一次极小的只读子代理探测，子代理已可用，审计于 2026-12-18 当日完成——判断「等重置」之前先探测一次，不凭错误码的日期干等。
- Repeat: 批次末验证键三轮返修，都不改产品代码——`backend` 键首轮：按环境启用的真实 Doris 用例在同一套栈里被派发两次，第二轮遇到自己留下的表（切片 12 只单跑过它，没有跑过整键），处置是用例清理自己建的表、运行器补 `DROP_PRIV`（提交 `49787ee`）；`modeling-browser` 键首轮：没设 `WDATA_ADMIN_JAR`，运行器用了早于建模菜单的默认 Admin 包，与 2026-12-16 的「一次浏览器环境变量遗漏」同形，第二次出现，按 Hard Rule 9 立经验 `docs/lessons/06-verification-keys-must-carry-their-environment-preconditions.md`，前置条件写进命令行本身、`docs/context/project-context.md` 与批次单的验证键表；`ledger` 键：快照问题见上条 AI decision。
- Repeat: 重新生成台账时用 `git checkout -- <台账目录>` 还原输入，把同一目录里已经改好的总览散文一并冲掉，直到闭环审计指出「总览散文仍写全部未实现、统计块却是落定后的数」才发现——与经验 02「落盘前先做全量核对」同一模式（同一个目录里的生成物与手写物没有分开核对）。处置：总览散文重新改写并在本轮返修里逐句核对；一次性生成脚本以后把生成物与手写物放在不同文件，或还原输入时只还原生成物。
- 记录评估：
  - Bug note (`docs/bugs/`): 不立——浏览器套件抓到的选项加载器 `size=200` 缺陷（提交 `6f2367e`）由套件自身回归覆盖，是单次实现失误，没有跨状态源或容易复发的结构。
  - Lesson (`docs/lessons/`): 立 06（见上条 Repeat）；其余返工均为单次。
- Rework: 第一轮闭环审计（`s-batchA-audit-01`，约 20 分钟）通过，零 P0、零 P1，五条 P2 与七条 P3。推送前改掉的部分（提交见批次单 Execution 的「闭环审计后的返修」）：跨域基线文档对齐（`docs/architecture/system-baseline.md`、`docs/design/app-overview.md`、`docs/context/codebase-map.md`、`docs/context/project-context.md`）；台账总览散文与三个隐藏菜单行的备注改为裁定后的表述；真实后端套件的防泄漏规则补上建模套件，`modeling.spec.ts` 对行的断言由 `toContainText` 改为 `getByText` 加 `toBeVisible`，补跑 `pnpm e2e:diagnostics`；批次基线按定义更正为 `d99aa0a`（此前派发说明误写成 `be1936a`，审计者按定义审了 `d99aa0a..HEAD`）；键表里两个浏览器键的命令带上环境变量；日志挪到当天文件。留给 WI54 的：发送前就被数据源域拒绝的建表请求目前记成「创建中 / 结果待核对」（安全方向上的提示准确性）。改完后重新冻结载荷并请同一审计者做窄范围复核。
- Verification: 批次 A 九个验证键全部 exit=0（命令、退出码与逐项结果记在批次单 `## Verification` 与 `docs/testing/2026/12-17.md`）。
