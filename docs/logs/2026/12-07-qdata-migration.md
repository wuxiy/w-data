# Development Log - 2026-12-07

### 2026-12-07

- AI decision: M2-WI8 在快照前更正计划三处，而不是带着已知问题做快照——Phase 5“不改产品代码”的证据子句补上仓库根的 `THIRD_PARTY_NOTICES.md`（原句与 Phase 4 的目标相矛盾，执行者如实留空后上报）；Current Baseline 里路由引用的计数改成生成脚本可复现的口径（文本 53 处、非注释 52 处、解析到 41 个文件、1 处注释掉的引用；草稿评审时按另一口径记作 42 处）；`backend_reference_count` 区分大小写导致 157 张表计数为 0，记为 `watch-only residual` 而不在本次改口径——改口径要重新生成并逐行复核 note，重开事件已写明。明细在计划 `docs/plans/qdata-migration/2026-12-06-1530-qdata-baseline-classification-plan.md`。
- Verification: M2-WI8 的五个验证键在冻结载荷上全部 exit=0，独立闭环审计通过，交付已合并推送（`9156e58`）；明细记录在计划的 `## Verification` 与 `## Closure`。
- Repeat: 更正——`docs/logs/2026/12-06-qdata-migration.md` 里 M2-WI8 的 `AI decision` 与计划 Deferred 条目都写“157 张零引用表的 note 逐表记录大写引用证据”，说法过宽：闭环审计全量普查后是 103 张确有大写引用、54 张在任何大小写下都无引用（`qrtz_*`、`jimu_*`、`huiyuan_*`、`rep_demo_*`、`onl_drag_*` 等），note 对后者如实写明无引用；清单说明的表述范围正确，无需改。计划 Deferred 条目的正文受载荷摘要约束（改动即须重做快照、验证与审计），准确事实记在计划的闭环接受回执里。来源是闭环审计的 P3 发现，不阻断；此前的条目保持原样。
- Repeat: “结论超出证据、由独立审计或复核拦下”在迁移路线上第三次出现（M1-WI6 的代价陈述与事实相反、M1-WI5 的“实验环境已被清理”、上面的 M2-WI8）——兑现 WI5 条目写明的提升条件，按 AGENTS.md Hard Rule 9 新增 `docs/lessons/02-universal-claims-need-full-population-check.md`；同一条规则已出现在两份 lesson 里，下一次出现直接提升为 `docs/skills/` 的可复用提示。
- User decision: 八个业务域的对照台账（WI38 至 WI45）不再整体排在功能项之前，各自挪到所属业务域功能项的最前面——做到哪个域，先出那个域的台账，再做功能；WI8 之后直接选功能项。所有者提出当前以实际功能开发为主，并追问了全量分类对功能开发的推动作用。台账本身不省略（AGENTS.md Hard Rule 13 不变）。落实在 `docs/roadmaps/qdata-migration-roadmap.md`。
- User decision: M1-WI36（错误 toast 遮住抽屉页脚按钮约 5 秒；公告未读数请求未声明 silent）现在修，排在接下来的功能项里最先做。
- User decision: M1-WI37 用 `testIgnore` 把 6 条 w-data 模拟用例从默认真实后端套件里排除（它们已由两条模拟套件对生产包覆盖）。
- AI decision: WI38（基础管理）与 WI45（系统与公共能力）两个域目前没有待开发的功能项，没有“功能项开头”可放——留在 M2 块 WI9 之后并标注“不作为当前的选择对象”，该域出现功能项时再挪到它前面；其余六项按域落位（WI39 在 M4 开头、WI40 在 M5、WI41 在 M6、WI42 在 M7、WI43 在 M8、WI44 在 M9）。这是协调者对“并入各域开头”的落实方式，所有者可以直接移动。
- AI decision: M1-WI36 的 toast 遮挡用“视口在所有断点改为底部居中”修复，而不是缩短时长或放开指针事件——后者按钮仍被视觉遮挡，前者改变了提示的语义；底部居中是定位类上的最小改动，实测 1024×768、1280×800、1440×900 三个视口下错误 toast 与数据源抽屉页脚的保存 / 取消 / 测试连接按钮都不相交，toast 可见时点击保存立即发出请求。基线写进 `docs/design/app-overview.md`。列表页底部居中处在实测的视图里没有被盖住的可交互元素（分页栏右对齐，在 toast 矩形之外；表格填满、分页贴近视口底部的情况是推断，未测量）。
- AI decision: 修复根因后移除用例里的两处规避步骤——“关闭 toast 再操作”的舞步，以及为公告未读数请求返回空数据的显式模拟（改为显式中止并计数，证明失败路径确实发生）；被一并删除的断言只测 toast 组件自身的关闭行为，业务断言全部保留。
- AI decision: `scripts/verify-e2e-under-load.sh` 的期望用例数改为按套件取值（project 3、datasource 5），没有改成运行时 `--list` 取数——改动更小、不引入新依赖；套件名不在两值之内时判失败而不是放行。
- AI decision: M1-WI37 用文件级的 `testIgnore` 排除 6 条模拟用例（它们分布在 4 个只含模拟用例的 spec 文件里），不拆分文件；默认真实后端套件需要真实 Admin，只做了 `--list` 核对（29 条），没有执行。
- Repeat: WI36 给数据源套件加了 2 条用例后，WI6 的加压脚本仍把期望条数写死为 3、新构成下必然判失败——实现者的第一轮报告只写了“稳定性与加压验证未在新构成下重跑”，没有发现这条验证命令已经坏了，由协调者核查时发现，再让实现者修好脚本、重做自测并在新构成下重跑。记录评估：与 `docs/lessons/02-universal-claims-need-full-population-check.md` 同源（改动了一个集合的构成，却没有核对所有依赖这个集合的工具），不另写 lesson；下次出现按 lesson 02 写明的提升条件处理。
- Verification: M1-WI36 与 M1-WI37——实现者在生产包上运行两条模拟套件各 10 轮（datasource 每轮 5 项、project 每轮 3 项，全部 exit=0）与一次加压验证（6 个运行全部通过）；独立闭环核查（会话句柄 `s-wi36-audit-01`，不同于实现者）复跑 `pnpm check`（21 个文件 196 项）、两条套件各 3 轮、一次加压验证与三个配置的 `--list`（29 / 3 / 5），独立测量三个视口下 toast 与页脚按钮不相交，结论 passes closure check、无 P0 至 P2。核查过程中有一次加压脚本因相对路径调用落在主检出目录执行（那里是旧版脚本），残留目录已删除，主检出干净、没有产品文件被改动。
