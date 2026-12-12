# Doris 迁移

实施与验收检查项统一维护在 [WI18 计划](../docs/plans/qdata-migration/2026-12-12-1000-doris-datasource-plan.md)，工作项以 [qData 路线图](../docs/roadmaps/qdata-migration-roadmap.md) 为准。

## 复盘

JDBC 没有返回关系主键时，布尔值会把“未判定”混同为“没有”。按用户裁定，验证要从数据库返回值一直覆盖到工作台显示，并检查 PostgreSQL 布尔值仍能正确显示。
