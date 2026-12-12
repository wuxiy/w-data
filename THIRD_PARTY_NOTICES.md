# 第三方来源与许可

- MySQL Connector/J 9.7.0 由 Oracle 提供，发布许可为 GPL v2 with Universal FOSS Exception v1.0；具体条款见[上游许可信息](https://github.com/mysql/mysql-connector-j/blob/release/9.x/LICENSE)及依赖分发包中的 LICENSE，分发前须核查例外条款的适用条件。

- `apps/web` 来自 ContiNew Admin，基线为 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`，沿用其版权声明及 [Apache-2.0 许可](apps/web/LICENSE.continew)。w-continew 的 PostgreSQL 驱动补丁对应提交 `70b00a7e7eece8ea10a411c007a076a8bae76fba`；本项目的身份适配作为独立覆盖层维护。
- 项目字段、菜单与交互以 qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为研究和对照来源。qData 的[原始许可及附加条件](docs/references/qdata-1.6.11/qdata-1.6.11-LICENSE.txt)与[上游仓库](https://github.com/qiantongtech/qData/tree/389fd38ba9356273d38a95f09754611a4df77419)随项目保留；仓库副本与快照根目录的 LICENSE 逐字节一致（sha256 `dc2ffb39ca2f3201b01861aefe5ad55b1d68135198bace1ca35f076e4414c87a`），快照根目录与 qdata-ui 目录两份 LICENSE 的校验值相同，义务摘要见[许可证来源](docs/references/qdata-1.6.11/qdata-1.6.11-license-sources.md)；其关于标识、重新命名及界面外观的声明应在进一步使用和发布前核实。这里的研究用途不构成上游授权结论。
- qData 文件可能另含文件级声明；例如新版 PostgreSQL 方言头注要求复制、修改或分发该文件及衍生源码时完整保留头注。具体适用范围须核对每个来源文件，不能仅凭根 LICENSE 与旧版相同忽略头注变化。
- ContiNew Starter 3.0.0 使用其上游许可，具体依赖及许可见对应上游项目和构建时依赖清单。Admin 覆盖层的消息 WebSocket 握手凭证通道（`/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/` 下的 `WdataWebSocketClientService` 与 `WdataWebSocketHandler`）是对 ContiNew Starter 提交 `e3e04c4c` 所设计线上契约的独立实现，不含上游源码；该提交的许可是 LGPL-3.0，覆盖层的类注释保留来源声明。
