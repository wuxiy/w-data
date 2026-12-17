# 数据建模域能力清单

逐行登记 qData 1.6.11 数据建模与标准域的能力（菜单或页面级）在 w-data 的实现位置、验证测试与影响行为的差异。一行计为已迁移须同时满足：实现位置真实存在、指向的测试已运行通过、差异已登记（见 `docs/requirements/qdata-capability-preservation.md` 的迁移证据口径）。静态源码对照不证明运行行为等价；台账 `docs/references/qdata-1.6.11/ledgers/modeling/` 是逐端点与逐字段的对照材料，本清单是菜单与页面级的迁移证据面。

| 能力（qData 菜单 / 页面） | w-data 实现位置 | 测试 | 与 qData 的差异 |
| --- | --- | --- | --- |
| 一级菜单「数据建模」（`/modeling`，种子 90 行菜单树的根） | 覆盖层 `integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/modeling-menu.sql`（changeset `modeling-menu-001`，id `900000000000000030`）；业务包 `tech.wdata.modeling` 骨架端点 `GET /wdata/modeling/data-layers`（要求 `dm:dataLayer:list`）；前端路由 `apps/web/src/routes/(main)/(app)/modeling/route.tsx` 与 API 客户端 `apps/web/src/lib/api/modeling.ts` | `tech.wdata.ModuleBoundaryTest`（modeling 包边界两条用例，`--backend-tests 'ModuleBoundaryTest'`）；`apps/web/tests/modeling-api.test.ts` | qData 一级菜单由 Vue 动态路由按 `component` 字符串解析；w-data 菜单只按 `path` 匹配 TanStack 文件路由。子页面与按钮随后续切片补齐。 |
