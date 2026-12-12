# qData 1.6.11 对照材料

固定快照为标签 `v1.6.11`、提交 `389fd38ba9356273d38a95f09754611a4df77419`。生成器从干净 Git 快照的已提交对象读取资料，不执行上游代码。分类的领域及类别只是旧版候选，迁移裁定为待定，尚需逐项审阅；数据源逐项静态状态和承接以[台账](ledgers/datasource/README.md)为准，运行行为仍须单独验证。

仓库根目录设置 `QDATA_SNAPSHOT_DIR` 指向上述干净快照，使用 Node 22 执行：

```sh
node scripts/qdata-reference/source.mjs --check
node scripts/qdata-reference/build.mjs --check
```

设置 `QDATA_OLD_SNAPSHOT_DIR` 指向提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23` 的干净旧快照后，可用 `node scripts/qdata-reference/diff.mjs --check` 核对 tree 差分清单。差分是文件对象变化的枚举，不代表行为变化或等价性的结论。

在相同快照变量下运行 `python3 scripts/qdata-reference/content-diff.py --check`，可核对[内容变化范围清单](qdata-1.6.11-content-diff.csv)。它先检查 tree 清单，再按两个 blob 的最长逐字节相同行后缀划分：`prefix-only` 仅表示差异被限制在旧文件前 30 行和新文件前 36 行；`other-text` 表示需要继续逐项审阅，新增文件单列。文件开头变化不能自动认定为版权变更，公共后缀相同也不能证明依赖或运行行为等价。

许可证副本、来源及头注统计见 [许可证来源](qdata-1.6.11-license-sources.md)。历史 1.6.9 证据保留在 [旧版清单](../qdata-1.6.9/README.md)；旧版已完成工作及其验证不自动证明新版的迁移或运行结果。
