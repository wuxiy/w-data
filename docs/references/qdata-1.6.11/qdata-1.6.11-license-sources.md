# qData 1.6.11 许可证来源

本文件记录 qData 固定快照（提交 `389fd38ba9356273d38a95f09754611a4df77419`）中许可证文件的来源、文本写明的义务与仓库副本的一致性结论；覆盖率统计由脚本生成（见下方标记之间的部分），手工编辑不得越过标记。

## 来源与副本

- 快照根目录与 qdata-ui 目录各有一份 LICENSE 文件，是 qData 项目随源码发布的许可证文本；两份内容相同。
- 本仓库的副本是 `qdata-1.6.11-LICENSE.txt`，与快照根目录的 LICENSE 逐字节一致；两份 LICENSE 与副本的校验值见下方生成统计。
- 重新获取快照的方法与校验命令见[清单说明](README.md)。
- 头注统计中的唯一未命中 Java 文件是 `qdata-service-quality/src/main/java/tech/qiantong/qdata/quality/utils/quality/QualitySelectSql.java`；该文件以 package 声明开头。统计口径仅检查文件前五行，不改变根许可证的适用范围。
- 根目录和 qdata-ui 的两份 LICENSE 与 1.6.9 快照逐字节相同；但源码头注不可因根许可证相同就视为未变。例如 [PostgreSQL 方言的 1.6.11 头注](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/PostgreDialect.java#L1)明确无论商业或非商业使用均须遵守 LICENSE 的标识保留要求，并要求复制、修改或分发该文件及衍生源码时完整保留文件头。该对照为具体样本，不代表所有文件头均相同；各文件仍须按自身声明取证。
- 对固定快照所有 Java / Vue / JS / TS / TSX 文件的 Git blob 逐文件搜索该完整保留头注短语：新版 2798 个文件中 2797 个在前 30 行命中，唯一未命中的是上述新增 Java 文件；旧版按同一短语搜索为 0 个命中。该文字检索不验证所有声明内容，也不决定许可的法律适用范围。

## 许可证文本写明的义务（只转述，不构成法律结论）

- qData 在 Apache License 2.0 之上附加项目条款；除附加条款外，其余权利与限制按 Apache License 2.0 执行。
- 保留标识与声明：允许商业使用，前提是不移除、隐藏或修改 qData 展示的 logo、版权声明、许可声明与署名信息。
- 去标识或换牌需商业授权：移除、隐藏、遮盖、替换或修改上述标识（包括白牌使用、OEM 分发、更名或以其他产品名义呈现 qData）必须先取得 Producer（Jiangsu Qiantong Technology Co., Ltd.）的单独商业授权。
- 贡献条款：贡献者需接受 Producer 可视需要收紧或放宽开源协议，且贡献的代码可被用于商业用途（包括其云业务运营）。
- 外观设计专利声明：文本声明本产品的交互设计受外观专利保护。
- 文本落款为 Producer 2025 年的版权声明。

## w-data 需要履行的事项

见 `THIRD_PARTY_NOTICES.md` 的 qData 一条：迁移时保留逐文件来源、版权声明与许可文本，保留所要求的 qData 标识；如涉及去标识或重新包装，先核实对应授权——个人研究用途本身不构成已获得额外授权的证明。

<!-- qdata-reference:license-stats start -->
根 LICENSE 的 sha256：dc2ffb39ca2f3201b01861aefe5ad55b1d68135198bace1ca35f076e4414c87a

qdata-ui 目录下 LICENSE 的 sha256：dc2ffb39ca2f3201b01861aefe5ad55b1d68135198bace1ca35f076e4414c87a

两份 LICENSE 的校验值相同：是

快照全部源码文件的头注覆盖率（前 5 行之内同时出现 Copyright 与 qData）：

| 扩展名 | 头注覆盖文件数 | 文件总数 | 占比 |
| --- | --- | --- | --- |
| java | 2060 | 2061 | 100.0% |
| vue | 405 | 405 | 100.0% |
| js | 317 | 317 | 100.0% |
| ts | 8 | 8 | 100.0% |
| tsx | 7 | 7 | 100.0% |

其中 qdata-ui/src 子集的头注覆盖率：

| 扩展名 | 头注覆盖文件数 | 文件总数 | 占比 |
| --- | --- | --- | --- |
| java | 0 | 0 | 0.0% |
| vue | 405 | 405 | 100.0% |
| js | 310 | 310 | 100.0% |
| ts | 8 | 8 | 100.0% |
| tsx | 7 | 7 | 100.0% |
<!-- qdata-reference:license-stats end -->
