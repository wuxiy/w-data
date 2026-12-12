# w-data

w-data 以 w-continew / ContiNew Admin 为底座，参考 qData 开源版进行数据平台研究。当前实现包括 **ContiNew 基础管理菜单、项目与角色管理，DolphinScheduler 项目关联及 PostgreSQL、Doris 数据源管理**，不是完整的数据中台。

项目列表、成员和角色授权、项目切换、PostgreSQL 持久化及 ContiNew 会话校验的实现、启动方式和验证边界见[项目管理说明](docs/design/project-management.md)。DolphinScheduler 关联默认关闭；SeaTunnel、Doris 数仓写入和 AgentScope 尚未接入。

基础菜单、PostgreSQL 适配和实测范围见[底座说明](docs/design/continew-foundation.md)；当前完成情况与后续阶段门槛见[qData 迁移路线图](docs/roadmaps/qdata-migration-roadmap.md)。

数据源支持登记、测试连接、项目分配和只读表列发现；配置、权限和未完成范围见[数据源管理](docs/design/datasource-management.md)。

文档与协作：项目的长期记忆在 `docs/`，入口是 [docs/index.md](docs/index.md) 与 [AGENTS.md](AGENTS.md)；动手前先读 `docs/context/`，待办与进度只看 [docs/roadmaps/README.md](docs/roadmaps/README.md)，运行 / 配置 / 部署见[运行环境与部署配置指南](docs/guides/runtime-environment.md)。

主要目录：

- `apps/web`：从固定 ContiNew Admin 基线复制并扩展的 React 工作台。
- `services/wdata-server`：独立业务服务和业务数据库迁移。
- `integrations/continew-admin`：PostgreSQL 适配与身份、菜单覆盖层，不直接修改 w-continew 工作区。
- `docs/references/qdata-1.6.11`：qData 固定源码的字段、菜单及许可对照；分类与逐项结论以实际核对状态为准。

源码来源及许可证见[第三方声明](THIRD_PARTY_NOTICES.md)。
