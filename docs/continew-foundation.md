# ContiNew 基础管理底座

> 更新：2026-12-02。这里记录 w-data 当前实际实现和验证范围；qData 后续业务移植见[迁移路线](qdata-migration-roadmap.md)。

## 已接入能力

w-data 的工作台沿用固定版本 ContiNew Admin 的前端及身份、租户、菜单、角色和权限机制。系统管理包括用户、角色、菜单、部门、公告、文件、字典及网站、安全、登录、邮件、短信、存储、客户端配置；另有在线用户、系统日志、短信日志、租户、套餐、开放应用、工作台、分析页、消息和个人中心。项目管理是独立的 w-data 业务切片，见[项目管理说明](project-management-slice.md)。

这些基础页面是 ContiNew 功能，不表示 qData 同名业务及所有操作已完成逐项对照。邮件、短信、第三方存储与开放应用的外部服务联通依赖实际配置，本次没有向外部服务发送邮件或短信，也没有验证每个菜单的全部操作。

## 底座适配

- [准备脚本](../scripts/prepare-continew-admin.sh)从固定 Admin 提交重建空目录，依次重放 PostgreSQL 驱动、禁用生产环境 Snail Job、PostgreSQL MyBatis 方言和分页、公告通知方式查询、截断响应的日志保护补丁，最后复制 w-data 覆盖层。原 w-continew 工作区不作为写入目标。
- PostgreSQL 需要同时配置数据源、JDBC 驱动、Liquibase 入口与 MyBatis 方言；仅替换 JDBC 驱动不够。公告的 `notice_methods` 为数字数组，按数字匹配。
- PostgreSQL 新增变更集按上游菜单的固定 ID、路径和权限匹配，将原 Snail Job 菜单及按钮设为停用，保留角色与租户套餐授权关系；启动后清除角色菜单缓存。DolphinScheduler 的项目关联见[项目管理切片](project-management-slice.md)，任务调度尚未实现。已有自定义菜单若不满足上述匹配条件，不由该变更集修改。
- 响应日志被截断而无法解析时，保留审计记录、记录原因并按 HTTP 状态分类；此时业务状态未知，不能把 HTTP 成功当作业务成功。
- 身份及业务库边界、启动变量和项目管理使用说明见[项目管理切片](project-management-slice.md)。必须指定 `SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml`；只运行上游默认入口不会应用 w-data 变更。

## 本次验证

使用本机测试进程及隔离测试服务器上的独立 PostgreSQL 18.4、Redis 测试容器和合成数据；没有修改该服务器已有容器。验证于 2026-12-02 进行：

1. 从固定提交重放全部补丁并执行 `mvn -pl :continew-server -am verify`：617 项测试通过；范围不含独立的 `continew-tests` 模块。日志回归覆盖被截断响应、HTTP 失败和退出响应。
2. 保留旧数据库、旧登录会话及已预热角色菜单缓存，升级后系统菜单仍可见，Snail Job 菜单不再可见。该测试为单实例，不能推断多节点缓存一致性。
3. 使用真实登录会话，26 项只读接口和 1 项未登录拒绝检查通过；在真实 Chrome/Playwright 中检查 26 个路由或配置页签，页面与对应接口检查未发现失败。浏览器插件不可用，使用本机 Chrome。此项是页面可达和加载检查，不是每个表单的全量验收。
4. 合成公告验证创建、通知方式及用户范围过滤、读取后的未读状态和删除；合成字典验证创建、修改、读取和删除。创建无管理权限的临时角色和用户后，系统用户、租户和开放应用管理接口均拒绝访问；测试数据已通过接口清理。
5. 在隔离 PostgreSQL 中确认被截断的菜单响应仍产生操作日志并记录无法判断业务状态的提示；测试期间服务日志未发现相关 JSON 或 SQL 异常。
6. 前端 `pnpm check` 通过，包含 179 项测试和构建；构建仍有部分 JavaScript chunk 超过 500 KiB 的提示。本次没有对这些提示做性能优化。

[只读回归脚本](../scripts/verify-continew-foundation.mjs)和[公告回归脚本](../scripts/verify-continew-notice.mjs)可复用。使用前提供隔离 Admin 的 `WDATA_ADMIN_URL`、测试管理员的 `WDATA_ADMIN_TOKEN` 和数字 `WDATA_ADMIN_TENANT_ID`；公告脚本会创建并删除测试数据，还要求显式设置 `WDATA_CONFIRM_ISOLATED_TEST=1`。不要对生产数据运行写入测试，也不要将令牌写入仓库。

仍需在后续部署验证多节点缓存、真实邮件/短信/文件存储、各配置的外部连通性以及所有表单的完整操作。项目角色、本地最后管理员保护和 DS 项目关联的实现与局限见[项目管理切片](project-management-slice.md)。
