# ContiNew 基础管理底座

> 本文记录 w-data 当前实际实现的基础管理底座范围与适配约束；qData 后续业务移植见[迁移路线](../roadmaps/qdata-migration-roadmap.md)。

## 已接入能力

w-data 的工作台沿用固定版本 ContiNew Admin 的前端及身份、租户、菜单、角色和权限机制。系统管理包括用户、角色、菜单、部门、公告、文件、字典及网站、安全、登录、邮件、短信、存储、客户端配置；另有在线用户、系统日志、短信日志、租户、套餐、开放应用、工作台、分析页、消息和个人中心。项目管理是独立的 w-data 业务切片，见[项目管理说明](project-management.md)。

这些基础页面是 ContiNew 功能，不表示 qData 同名业务及所有操作已完成逐项对照。邮件、短信、第三方存储与开放应用的外部服务联通依赖实际配置，尚未向外部服务发送邮件或短信，也未验证每个菜单的全部操作。

## 底座适配

- [准备脚本](../../scripts/prepare-continew-admin.sh)从固定 Admin 提交重建空目录，依次重放 PostgreSQL 驱动、禁用生产环境 Snail Job、PostgreSQL MyBatis 方言和分页、公告通知方式查询、截断响应的日志保护补丁，最后复制 w-data 覆盖层。原 w-continew 工作区不作为写入目标。
- PostgreSQL 需要同时配置数据源、JDBC 驱动、Liquibase 入口与 MyBatis 方言；仅替换 JDBC 驱动不够。公告的 `notice_methods` 为数字数组，按数字匹配。
- PostgreSQL 新增变更集按上游菜单的固定 ID、路径和权限匹配，将原 Snail Job 菜单及按钮设为停用，保留角色与租户套餐授权关系；启动后清除角色菜单缓存。DolphinScheduler 的项目关联见[项目管理](project-management.md)，任务调度尚未实现。已有自定义菜单若不满足上述匹配条件，不由该变更集修改。
- 响应日志被截断而无法解析时，保留审计记录、记录原因并按 HTTP 状态分类；此时业务状态未知，不能把 HTTP 成功当作业务成功。
- 身份及业务库边界、启动变量与回归脚本使用说明见[运行环境与部署配置指南](../guides/runtime-environment.md)。必须指定 `SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml`；只运行上游默认入口不会应用 w-data 变更。

仍需在后续部署验证多节点缓存、真实邮件/短信/文件存储、各配置的外部连通性以及所有表单的完整操作。项目角色、本地最后管理员保护和 DS 项目关联的实现与局限见[项目管理](project-management.md)；历史验证记录见 `docs/logs/2026/12-02.md`。
