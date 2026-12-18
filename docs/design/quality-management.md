# 质量管理

## 范围

质量域覆盖 qData「数据资产 → 数据质量」：质量任务（列表、新建向导、修改、详情、执行一次）与质量任务日志（每次运行的核对结果、问题数据、抽查、备注与忽略），以及资产详情里的质量页签。对照固定 qData 基线 1.6.11，本域涉及 `dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`、`dpp_quality_log`、`dpp_evaluate_log` 五张 qData 表，沿用表名并加 `tenant_id` 与审计列；问题数据由 w-data 自己的表 `dpp_evaluate_error_data` 承接（替代 qData 的 MongoDB 集合 `quality_error_data`）。不做的：问题数据「修复」对源业务表的写回（所有者确认，只保留备注与忽略）、调度引擎与周期、上线 / 下线开关、审计规则库、第八类规则 `COMPOSITE_UNIQUENESS_VALIDATION`、采集与质量日志文件的下载、预览与查询的敏感脱敏。

质量任务按租户管理，不带项目列。凡要读目标数据源的请求——保存时核对稽查对象的表与字段、执行、抽查——都带当前项目，经数据源域的同一套判定（平台 `da:dataSource:query`、项目成员身份与项目角色、有效的项目关联），与元数据发现相同，不放宽；读取目标数据只经只读查询入口 `DatasourceService.select`，过滤片段先经 `requireFilterFragment`。

## 质量任务

任务由三部分组成：基本信息（任务名称 1..256、类目编码 1..128、负责人可选、描述可选 512）、稽查对象（每条是对象名称 1..128、数据源、表）与评测规则。新建向导分两步：第一步是基本信息与稽查对象，第二步是评测规则；修改走同一个向导。整次保存是一个事务：稽查对象与评测规则随任务整体替换，不是逐条增删的接口。

保存前的每一条拒绝都发生在写入之前，任何一条被拒整次保存不写入：

- 稽查对象至少一条、至多 100 条，对象名称在任务内不重复；数据源必须是当前项目内可发现的数据源（否则 404「数据源不存在或无权访问」），表必须是该数据源登记的模式（Doris 为登记的库）下发现的普通表（否则 400「稽查对象指定的表不存在或不可发现」）。
- 评测规则可空、至多 200 条；每条指定所属的稽查对象、评测名称 1..256、规则编码 1..32、规则名称 1..128、规则类型（七类之一，否则 400「评测规则无效」）、检查字段（必须都是该对象表上发现的字段，否则 400「评测规则指定的字段不存在或不可发现」）、过滤条件（WHERE 片段，可空，由数据源域按片段规则校验，违反返回 400「过滤条件无效」）与类型专属的表单。
- 类目编码必填（qData 的表单同样必填），候选来自建模域的简单类目，质量域不校验类目的存在性（页面直连建模接口，与资产域同一口径）；负责人经人员目录核验，不存在时 404；从资产详情的质量页签新建时带资产编号，资产不存在返回 400「关联的资产不存在」。

规则名称与编码由用户填写，审计规则库不在本批。任务的删除、上线 / 下线与调度周期不在本批。

## 配置与权限

- 权限串沿用 qData 种子原文：质量任务 `da:qualityTask:index`（列表、向导用的候选数据源与字段）、`add`（新建）、`edit`（修改）、`info`（详情）、`once`（执行一次）；质量任务日志 `da:qualityLog:index`、`edit`。qData 种子里日志详情按钮的权限串写作 `dp:qualityLog:edit`，与所在菜单的前缀不一致，w-data 登记为 `da:qualityLog:edit`；抽查 `da:qualityLog:spotCheck` 是 w-data 按同一命名风格新登记的。qData 模块里没有方法级注解的端点，w-data 一律在后端按这些权限串校验。
- 菜单：「数据资产」（`900000000000000017`）下新增「数据质量」（`/asset/quality`）、数据质量任务（`/asset/quality/task`）与质量任务日志（`/asset/quality/log`），种子在覆盖层 `db/changelog/wdata/governance-menu.sql`；菜单需要显式授予平台角色。
- 候选数据源与字段来自数据源域的发现类方法，经 `/wdata/quality/tasks/discoverable` 与 `/wdata/quality/tasks/columns`（都要求 `da:qualityTask:index`，数据源域再按当前项目判定）。
- 质量域按批次决定可以 import 资产域的公开服务面（判断资产是否存在）与建模域的公开只读服务面；当前实现只经资产域的 `AssetService.exists` 核对资产编号。

## 表与列

迁移 `db/migration/021-quality-task.sql` 登记 `dpp_quality_task`、`dpp_quality_task_obj`、`dpp_quality_task_evaluate`。`dpp_quality_task_evaluate.rule` 存类型专属表单（JSONB），`eva_column` 存检查字段的 JSON 数组（qData 是逗号分隔的字符串，字段名本身可能含逗号）。不迁的列逐表记录在批次单 Execution 的决定记录里。

## 限制与未验证边界

执行、日志、问题数据与抽查的行为随各自的切片写入本文件。真实 PostgreSQL 与 Doris 上的行为由本域的真实用例验证，浏览器级走查随批次收尾切片的治理套件。
