# 参考资料索引

本目录存放稳定查询材料，不是规范性规则或已验收实现；来源为 [qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)，原始许可文本随附于 `qdata-1.6.9/qdata-1.6.9-LICENSE.txt`。

## 清单

- [qData 1.6.9 源码对照清单](qdata-1.6.9/README.md) — 菜单种子（439 条）、菜单与页面源码匹配（77 条 `C` 菜单）、初始建表（185 张）、字段（3,031 个）、前端源码文件（730 个）、快照清单（129 个 SQL 脚本与 53 个 POM）、185 张表与 730 个前端源码文件的全量分类基线、依赖声明清单（Maven 351 条、npm 78 条）、许可证来源与头注覆盖率，以及按业务域的源码对照起点。
- [qData 业务域逐项台账](qdata-1.6.9/ledgers/datasource/README.md) — 各业务域的四类逐项对照台账（菜单与权限、页面与行为、字段与模型、接口与数据表），按域存放于 `qdata-1.6.9/ledgers/`；数据源与资产基础域（WI39）已交付，其余域由 WI38、WI40 至 WI45 承接；校验脚本 `/scripts/qdata-reference/ledger.mjs` 按各域 `scope.json` 现算锚点并校验状态与证据。依赖声明仍以 `qdata-1.6.9/qdata-1.6.9-dependencies.csv` 为准，台账不另立依赖清单。
- [qData 底层组件清单](qdata-component-inventory.md) — qData 1.6.9 固定源码、POM、Compose 配置及文档中的组件与版本声明盘点；这是 2026-12-01 的组件盘点记录，依赖声明以 `qdata-1.6.9/qdata-1.6.9-dependencies.csv` 为准。

## 使用边界

- 本目录内容仅反映固定源码与配置盘点，不代表对应能力已迁移、已兼容或已通过运行验证。
- 业务保留规则见 `docs/requirements/qdata-capability-preservation.md`；迁移进度与工作项状态见 `docs/roadmaps/qdata-migration-roadmap.md`。
