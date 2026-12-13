# Logs Index

Use `docs/logs/YYYY/MM-DD.md` for daily implementation notes (or `docs/logs/YYYY/MM-DD-<roadmap-slug>.md` for roadmap-scoped worktree work; see `docs/guides/log-writing.md`).

Start each new day by creating the dated file if it does not already exist.

## 2026

- `docs/logs/2026/12-14-qdata-migration.md` — 迁移路线图：M4-WI50 数据源列表查询契约（三项有意不照搬、`createTime` 单点/闭区间与双年份校验、`port` 取 `String` 避改 `ApiExceptionHandler`、`ListQuery` 追加末尾与 owner doc 原地改写避开既有锚点漂移的 AI 决定、单次 oxlint 返工、经验 04 锚点核对、记录评估与验证状态）
- `docs/logs/2026/12-13-qdata-migration.md` — 迁移路线图：M4-WI48 数据源列表多选所有者决定与排序参数/列显隐/自有排序控件/当前页多选/内嵌项目选择与人员目录降级的 AI 决定、首轮闭环审计后的返修（人员搜索失败后的降级态可恢复、负责人与联系方式的真实后端直接断言、三处措辞更正）、两处重复（`refetchOnMount`；台账行号锚点漂移，立为经验 04）、记录评估与验证状态；M4-WI47 数据源列表行内启停的接口形状、幂等、确认框与按状态码区分提示、缺测试权限拦截的 AI 决定、单次测试夹具返修、记录评估与验证状态
- `docs/logs/2026/12-11-qdata-migration.md` — 迁移路线图：M4-WI19 执行收尾的取舍（中断时整棵进程树的停止与进程号核对、失败时丢弃页面快照、泄漏回归的形态与反证）；泄漏排查方法的重复模式与 lesson 03；协调者快照前的范围裁定、WI18 材料不随本次提交、记录评估，以及两处更正（“没有配置开关”的说法、执行者接连被打断的处置）；M4-WI19 闭环（独立审计通过后的交付与合并推送、审计发现的处置）；所有者决定路线图改在主检出 main 上继续、不再用工作树；M4-WI18 对照分析经四轮独立事实核查（16 处更正，含 1 处后来被取代）后入库
- `docs/logs/2026/12-09-qdata-migration.md` — 迁移路线图：所有者决定暂停并改由另一个 agent 接续；M4-WI19 的执行与 M4-WI18 的事实核查被模型额度上限同时中断后的状态与接续方式；复选框落后于实际进度的处置；M4-WI19 计划 Proof 口径更正、数据源详情缓存修复、运行器安全补充与离线验证；M4-WI18 对照分析落盘、当时待独立核查与所有者裁定
- `docs/logs/2026/12-07-qdata-migration.md` — 迁移路线图：M2-WI8 全量分类基线闭环（快照前的计划更正、验证状态、措辞过宽的更正与 lesson 02 的提升）；所有者决定（台账并入各域开头、WI36 现在修、WI37 用 testIgnore 排除）；M1-WI36 与 M1-WI37 的修复（toast 底部居中、未读数请求 silent、默认套件排除模拟用例的执行取舍与验证状态）；M3-WI35 解耦计划的两轮独立评审与待所有者决定的事项；M4-WI39 计划评审中发现的全称断言错误与可复用核对提示的提升；M4-WI39 台账执行（台账形态与状态取值的决定、调用方穷举脚本的过宽匹配及其修正、记录评估、验证状态）；M4-WI17 两个入口项目语义的对照分析与方案甲落实（所有者裁定、换测试与台账取值扩展的决定、探针自置标记与登录代码取舍、协调者快照前的更正、验证范围、闭环审计与验证状态）；M4-WI19 立项前的对照分析（导入导出、任务引用检查、普通成员全流程的事实与待所有者裁定的事项）
- `docs/logs/2026/12-06-qdata-migration.md` — 迁移路线图：M1-WI3 闭环审计第 1 轮返修（owner doc 同步遗漏的补正与记录评估）；M1-WI6 两条模拟接口浏览器回归对生产包运行（执行取舍、记录评估与验证状态）；所有者决定（合并并推送、WI6 取舍、WI4 预留、WI5 服务器信息、合并推送长期授权）；M1-WI5 只读核实与更正；M2-WI8 拆分决定与全量分类基线（执行取舍、记录评估与验证状态）
- `docs/logs/2026/12-05-qdata-migration.md` — 迁移路线图：M1-WI3 消息 WebSocket 握手凭证改走子协议（所有者决定、执行取舍、记录评估与验证状态）
- `docs/logs/2026/12-05.md` — AGE 产品侧基线与路由契约落地 + 首个验证基线（实时条目）
- `docs/logs/2026/12-04.md` — AGE 接入与旧文档迁移（实时条目）+ P2 PostgreSQL 数据源首条切片与迁移交接回填
- `docs/logs/2026/12-03.md` — 回填：P1 项目角色、DS 项目关联实现、首次分批提交与消息 WebSocket 令牌暴露记录
- `docs/logs/2026/12-02.md` — 回填：DS / Zeta 无 MQ 隔离验证、架构图、qData 能力保留基线、项目管理切片与 ContiNew 基础管理底座验证
- `docs/logs/2026/12-01.md` — 回填：qData 改造调研、底层组件盘点、目标架构与系统架构设计
