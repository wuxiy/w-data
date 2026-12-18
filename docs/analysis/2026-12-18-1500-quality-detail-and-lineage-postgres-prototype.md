# 质量明细与血缘的 PostgreSQL 替代原型验证

- 日期：2026-12-18
- 来源：批次单 `docs/plans/qdata-migration/2026-12-18-1210-governance-feature-batch-plan.md` 切片 2（M7-WI28）
- 结论：质量明细（qData MongoDB 集合 `quality_error_data`）与血缘（qData Neo4j）都由业务库 PostgreSQL 承载，形状与访问路径见下，决定行已写进 `docs/architecture/system-architecture.md`；两张表的正式变更集分别随切片 13（`022`）与切片 10（`020`）登记，本原型只在隔离库建表，用后即删。

## 方法

隔离运行器的一次性 PostgreSQL（`--backend-tests` 模式建的 `wi18_test` 库）上各跑一组带顺序的用例（`QualityErrorDataPrototypeTest`、`LineageEdgePrototypeTest`），每步一个 `@Test`，耗时取 surefire 报告 `TEST-*.xml` 的逐用例 `time`（2026-12-18 运行，环境为本机隔离容器，非生产参照）。两张表名带 `prototype_` 前缀，建表、验证、删表都在用例内完成。

## 质量明细：`dpp_evaluate_error_data`

形状：`id`  identity 主键；`tenant_id`、`task_id`、`quality_log_id`、`evaluate_log_id`、`rule_code`；行数据 `row_data JSONB NOT NULL`；修改前快照 `before_data JSONB`；`remark VARCHAR(512)`；`ignored_flag`；审计列与 `del_flag`。索引两条：`(tenant_id, evaluate_log_id, id)` 供按核对记录分页，`((row_data->>'city'))` 表达式索引供按行内字段值筛选。

| 操作 | 数据量 | 耗时 |
| --- | --- | --- |
| 建表与两条索引 | 0 行 | 0.051 s |
| 一次运行写入问题行（1000 行/批，批内提交） | 100 000 行（20 个核对记录各 5 000 行） | 3.907 s |
| 按核对记录分页（`tenant_id + evaluate_log_id` 排序取第 3 页 500 行） | 单核对记录 5 000 行中取 500 | 0.027 s |
| 按行内字段值筛选（`row_data->>'city' = '7'`，命中 10 000 行） | 全表 100 000 行中计数 | 0.022 s |
| 单行更新（备注、忽略标记、`before_data=row_data` 快照） | 1 行 | 0.025 s |

访问路径核对：分页查询按索引前缀走 `(tenant_id, evaluate_log_id, id)`；筛选查询命中表达式索引。单次运行 10 万行问题数据的写入在秒级完成，分页与筛选都在毫秒级，单行更新毫秒级——个人研究环境的规模下不需要 MongoDB 的文档存储能力，业务库内事务（明细行与核对记录同库）反而省掉跨存储的一致性负担。

## 血缘：`lineage_edge`

形状：`id` identity 主键；`tenant_id`；`source_node_id` / `target_node_id VARCHAR(384)`，节点标识沿用 qData 的「数据源主机端口加全限定表名」（如 `127.0.0.1:9030/wi18_proto.ods.ods_0`）；来源与目标各五列显示属性快照（数据源名称与类型、库名、schema、表名）；`task_code VARCHAR(64) NOT NULL`、`task_name`、`task_type`；审计列与 `del_flag`。约束：`UNIQUE (tenant_id, source_node_id, target_node_id, task_code)`，外加 `(tenant_id, target_node_id)` 索引供上游一跳查询。

| 操作 | 数据量 | 耗时 |
| --- | --- | --- |
| 建表、唯一约束与索引 | 0 行 | 0.038 s |
| 登记边（1000 行/批） | 10 000 行（10 个节点成环，每条边带独立任务） | 0.470 s |
| 同一条边重复登记（`ON CONFLICT … DO NOTHING`） | 1 行，0 行生效 | 0.023 s |
| 一跳上游 + 一跳下游（两条等值查询） | 10 000 行中各命中 1 个上游 / 下游节点 | 0.029 s |
| 多跳环上游走（去重后的节点对上递归，`UNION` 去重 + 深度上限 25） | 从 1 个节点出发回到全部 10 个节点，不发散 | 0.023 s |

并发与规模核对：唯一约束让同一条边对同一任务重复登记幂等；多跳走查在「先按 `(source, target)` 去重再递归、递归项用 `UNION`（而非 `UNION ALL`）去重、加深度上限」的形状下，一千条并行任务边与环都不会发散——qData Neo4j 的两种关系（`TABLE_TO_TASK` / `TASK_TO_TABLE`）、一跳查询与节点标识在 PostgreSQL 的两列加唯一约束上是完整表达，任务域将来登记时不需要图数据库。

## 与替代决策的衔接

- 两张表都带 `tenant_id`、审计列与 `del_flag`，与其他业务表同库同事务；质量明细行与 `dpp_evaluate_log`、`dpp_quality_log` 同库，运行结束后写明细不需要跨存储提交。
- 正式变更集以本原型的形状为准：切片 10 登记 `lineage_edge`（变更集 `020`），切片 13 登记 `dpp_evaluate_error_data`（变更集 `022`）；登记时补上本批其余的租户与审计列名对齐，形状不再变更。
- 未验证边界：生产规模（远超 10 万行明细、千万级边）未测；多节点并发登记血缘未测；这两项留到本域优化阶段按实际数据量复核。
