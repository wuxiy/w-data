# 第三方来源与许可

- `apps/web` 来自 ContiNew Admin，基线为 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`，沿用其版权声明及 [Apache-2.0 许可](apps/web/LICENSE.continew)。w-continew 的 PostgreSQL 驱动补丁对应提交 `70b00a7e7eece8ea10a411c007a076a8bae76fba`；本项目的身份适配作为独立覆盖层维护。
- 项目字段、菜单与交互以 qData 1.6.9 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23` 为研究和对照来源。qData 的[原始许可及附加条件](docs/references/qdata-1.6.9/qdata-1.6.9-LICENSE.txt)与[上游仓库](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)随项目保留；其关于标识、重新命名及界面外观的声明应在进一步使用和发布前核实。这里的研究用途不构成上游授权结论。
- ContiNew Starter 3.0.0 使用其上游许可，具体依赖及许可见对应上游项目和构建时依赖清单。Admin 覆盖层的消息 WebSocket 握手凭证通道（`/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/` 下的 `WdataWebSocketClientService` 与 `WdataWebSocketHandler`）是对 ContiNew Starter 提交 `e3e04c4c` 所设计线上契约的独立实现，不含上游源码；该提交的许可是 LGPL-3.0，覆盖层的类注释保留来源声明。
