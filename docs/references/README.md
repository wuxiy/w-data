# 参考资料索引

本目录存放查询材料，不是规范性规则或已验收实现；固定对照来源为 [qData 提交 `389fd38ba9356273d38a95f09754611a4df77419`](https://github.com/qiantongtech/qData/tree/389fd38ba9356273d38a95f09754611a4df77419)，原始许可文本随附于 `qdata-1.6.11/qdata-1.6.11-LICENSE.txt`。

## 清单

- [qData 1.6.11 源码对照清单](qdata-1.6.11/README.md) — 固定快照源清单、候选分类、依赖声明、许可统计和版本差分；候选分类与运行状态以实际核验为准。
- [qData 数据源域逐项台账](qdata-1.6.11/ledgers/datasource/README.md) — 菜单、字段、接口、页面与类型的来源及目标对照；校验脚本 `/scripts/qdata-reference/ledger.mjs` 按 `scope.json` 现算锚点并校验状态与证据，其余业务域由相应路线图工作项承接。
- [qData 数据建模与标准域逐项台账](qdata-1.6.11/ledgers/modeling/README.md) — 菜单与权限、接口与数据表、字段与模型、页面与行为的来源及状态对照；校验脚本按该域 `scope.json` 现算锚点、以算出的引入方核对 `used_by` 下界；菜单、接口与字段台账随建模功能批次（WI25 与 WI26）落定，页面台账的逐元素对照由 WI54 在优化阶段结清，qData 侧异常与未决项见该总览。
- [qData 1.6.9 历史清单](qdata-1.6.9/README.md) 与[历史数据源台账](qdata-1.6.9/ledgers/datasource/README.md) — 保留当时的来源、分类和结论，不作为 1.6.11 运行验证。
- [qData 底层组件清单](qdata-component-inventory.md) — qData 1.6.9 的源码、POM、Compose 配置及文档声明记录；新版依赖声明见 `qdata-1.6.11/qdata-1.6.11-dependencies.csv`，组件行为须单独核对。

## 使用边界

- 本目录内容仅反映固定源码与配置盘点，不代表对应能力已迁移、已兼容或已通过运行验证。
- 业务保留规则见 `docs/requirements/qdata-capability-preservation.md`；迁移进度与工作项状态见 `docs/roadmaps/qdata-migration-roadmap.md`。
