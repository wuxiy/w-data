# Analysis Index

Use this directory for research, design tradeoffs, comparisons, and conclusions that are useful but not part of the active architecture contract.

## Good Fits

- compare two candidate architectures
- capture rejected options and why they lost
- summarize external article takeaways before converting them into owner docs
- analyze why source input was insufficient or misleading before implementation

## Records

- [qData 改造初步方案（ContiNew + SeaTunnel）](2026-12-01-0900-qdata-continew-seatunnel-plan.md) — 初版渐进迁移调研与 SeaTunnel 3.1.0 评估；已被 `2026-12-01-1000-w-data-target-architecture.md` 取代，保留供追溯。
- [w-data 目标架构与改造方案](2026-12-01-1000-w-data-target-architecture.md) — 确定 AgentScope / ContiNew / SeaTunnel / DolphinScheduler / Doris / PostgreSQL 选型后的版本证据、集成契约与迁移风险；架构边界已细化至 `docs/architecture/system-architecture.md`，本文供版本与连接器细节参考。
- [DS / Zeta 无消息队列可观测性验证](2026-12-02-1000-ds-zeta-observability-validation.md) — 隔离单机环境下真实 DS 3.4.3 Shell + 登记原型 + Zeta 3.1.0 的 O01–O11 实测记录；支撑“现阶段不新增消息队列”决策，供 `docs/architecture/system-architecture.md` 与后续批集成实施参考。
- [两条模拟接口浏览器回归间歇性失败的根因](2026-12-06-0916-e2e-regression-flakiness-root-cause.md) — 用例预算被开发服务器页面加载与 toast 等待消耗的实测数字、备选方案取舍与取证方法教训；承接 `docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI6，并登记两处产品侧小问题的来源。
- [qData“数据连接”两个入口的项目语义对照](2026-12-07-0440-datasource-entry-project-semantics.md) — 资产侧与研发侧两个入口在“数据源与项目关联”上的静态事实（菜单查询参数驱动的四处分支、标记列只有前端在写、删除与权限不区分入口）、w-data 现状与逐项对照、三个取舍方案与推荐；承接 `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI17；所有者裁定方案甲，结论已写入 `docs/design/datasource-management.md` 与数据源域台账。
- [qData 数据源导入导出与任务引用检查的对照](2026-12-07-1040-datasource-import-export-and-task-reference.md) — 导入导出在固定快照里从界面上走不通的事实（模板未接线、脚本路径与控制器不一致、导入模板借用用户模板）、后端导出含密码密文且导入不校验、任务引用检查只查研发任务节点参数；w-data 的权限模型与真实后端测试基础设施；三项取舍与推荐；承接 `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI19；所有者裁定“拆分并收窄”——WI19 只做普通成员经真实后端的浏览器全流程，导入导出按有意不同结案，任务引用检查归 WI21。
- [qData 数据源类型体系与 Doris 接入的对照](2026-12-07-1141-datasource-type-system-and-doris.md) — 23 个类型常量里只有 12 个接了连接与元数据实现、字典登记的 15 个值里 5 个没有方言而走不通（下拉只显示启用的行，初始化数据启用 8 个）、Doris 复用 MySQL 协议与驱动并靠建表语句取主键的事实；w-data 写死 PostgreSQL 的全部位置与连接器约束；Doris 官方镜像、端口、JDBC 与只读权限的事实和本机环境；WI18 类型范围的三个取舍与推荐；承接 `docs/roadmaps/qdata-migration-roadmap.md` 的 M4-WI18；经独立事实核查四轮，结论待所有者裁定。
- [qData 1.6.9 到 1.6.11 跨域版本差异记录](2026-12-16-1538-wi52-cross-domain-version-diff.md) — 两个固定快照的 `other-text` 与新增文件逐文件变化要点、`prefix-only` 的固定步长抽样、依赖声明与 SQL 的变化要点、与 w-data 已交付行为的关系及未决项承接；承接 `docs/roadmaps/qdata-migration-roadmap.md` 的 M10-WI52。
- [qData 迁移方案重设计：功能优先、批次末验证](2026-12-17-1131-fast-migration-redesign.md) — 「一个工作项一份计划、多轮评审执行审计」的开销诊断（评审轮数、子代理用量、台账与验证键的成本）、按域功能批次的方案（批次单、一个执行者贯穿全批、切片自检加批次末验证与一次审计）、协调者自查与一位独立评审者的对抗性审查和消融、三个批次的切片与耗时估算；所有者确认五项后落地为 `AGENTS.md` 硬规则、交付工具、指南与路线图的 Batches 节，后续批次以此为准。

## Filename Guidance

Prefer dated filenames:

- `docs/analysis/YYYY-MM-DD-HHmm-topic.md`
