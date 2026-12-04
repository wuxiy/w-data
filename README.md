# w-data

w-data 以 w-continew / ContiNew Admin 为底座，参考 qData 开源版进行数据平台研究。当前实现包括 **ContiNew 基础管理菜单、项目与角色管理，以及 DolphinScheduler 项目关联**，不是完整的数据中台。

项目列表、成员和角色授权、项目切换、PostgreSQL 持久化及 ContiNew 会话校验的实现、启动方式和验证边界见[项目管理切片说明](docs/project-management-slice.md)。DolphinScheduler 关联默认关闭；SeaTunnel、Doris 和 AgentScope 尚未接入。

基础菜单、PostgreSQL 适配和实测范围见[底座说明](docs/continew-foundation.md)；当前完成情况见[迁移进度](docs/qdata-migration-progress.md)，后续阶段门槛见[迁移路线](docs/qdata-migration-roadmap.md)。

数据源管理已开始迁移 PostgreSQL 首条切片；配置、权限和未完成范围见[数据源管理切片](docs/datasource-management-slice.md)。

主要目录：

- `apps/web`：从固定 ContiNew Admin 基线复制并扩展的 React 工作台。
- `services/wdata-server`：独立业务服务和业务数据库迁移。
- `integrations/continew-admin`：PostgreSQL 适配与身份、菜单覆盖层，不直接修改 w-continew 工作区。
- `docs/baselines`：qData 固定源码的字段、菜单及许可对照。

源码来源及许可证见[第三方声明](THIRD_PARTY_NOTICES.md)。
