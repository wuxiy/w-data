> Date: 2026-12-19
> Severity: 每次都由真实数据库用例拦下（上线前），但已经是第三次

# 编号在服务里是数值，每条写入路径都要在真实数据库上跑过

## 场景

同一个错误在两个功能批次里出现了三次，每次都是真实数据库上的用例拦下的（批次 B 那次 PostgreSQL 报 `operator does not exist: bigint = character varying`）：

- 批次 A 切片 8（2026-12-17）：数据元的资产关联把数据源编号（模型里是字符串）绑定到 bigint 列。
- 批次 A 切片 12（2026-12-17）：物化记录插入时把模型编号按字符串绑定到 bigint 列。
- 批次 B 切片 14（2026-12-19）：资产质量结果的查询把任务编号绑定到 bigint 列 `quality_id`；按同一写法扫描新写的三个包，又找到同一个方法里的第二处（`quality_log_id`）。

三次都没被不连库的单元测试发现——它们用替身或 mock，不经过数据库的类型比较。

## 根因

对照来源 qData 的编号在模型里是字符串，迁移时照抄了形状；w-data 的表用 bigint 列，Spring JDBC 按参数的 Java 类型绑定，字符串参数到 PostgreSQL 就是 `character varying`，与 bigint 比较直接报错。纯单元测试的替身与 mock 不经过数据库的类型比较，所以拦不住；真实库用例又只覆盖它写到的那条路径，同一种写法散在别处时要靠人去扫。

## 正确做法

- 服务与查询对象里的编号一律是 `long` / `Long`（或按列类型 `String`，当列本身就是字符类型）；需要字符串形态时在边界上转换一次，SQL 参数不传字符串编号。
- 每一条写入或按编号关联的查询路径都要有一个在隔离 PostgreSQL（或真实 Doris）上运行的用例；只用替身或 mock 的用例不算覆盖这条路径。
- 一处被发现后，按同一写法把本次新增的包整个扫一遍，不要只修报错的那一处（批次 B 切片 14 的第二处就是这样找到的）。

## 判定规则

对本次新增或改动的每个 SQL 参数问一句：它的 Java 类型与目标列的类型一致吗？凡是「模型里是字符串、列是 bigint」的绑定都是缺陷，不管单元测试是否通过。发现一处就扫全部新代码；这是第三次，再出现一次就按提升阶梯做成检查脚本（扫描业务包里把 `String` 类型的编号参数送进 SQL 的调用）。

## Related Files / Docs

- `docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md`（切片 8、12 的自检小结）
- `docs/plans/qdata-migration/2026-12-18-1210-governance-feature-batch-plan.md`（切片 14 的决定记录与协调者裁定）
- `docs/guides/coding-conventions.md`
