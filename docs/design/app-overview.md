# 应用总览

## 职责

本文描述 w-data 工作台当前支持的应用层基线：有哪些界面、如何导航、面向哪些用户、有哪些核心流程、关键领域对象与集成点。它只做总览与路由，行为细节由下列 owner doc 负责：

- [ContiNew 基础管理底座](continew-foundation.md)：基础管理菜单的已接入能力与底座适配约束
- [项目管理](project-management.md)：项目、成员、项目角色与 DolphinScheduler 项目关联
- [数据源管理](datasource-management.md)：数据连接的登记、分配、连接测试与元数据发现
- [角色与权限](roles-and-permissions.md)：平台角色、项目角色与授权规则
- [功能清单](feature-inventory.md)：每项功能的支持状态

## 主要界面

工作台是 `apps/web` 下的 React 单页应用，界面分为两类。

ContiNew 基础管理（上游功能）：

- 系统管理：用户、角色、菜单、部门、公告、文件、字典，以及网站、安全、登录、邮件、短信、存储、客户端等配置
- 租户管理：租户与套餐
- 监控：在线用户与系统日志
- 开放应用、工作台、分析页、个人中心（`/dashboard/profile`）与消息中心（`/user/message`）

这些页面属于 ContiNew 功能：页面的存在不代表 qData 对应能力已迁移，全部菜单的逐项操作也尚未验证，见[底座说明](continew-foundation.md)。

w-data 业务页：

- 项目管理：菜单“基础管理 → 项目管理”，路径 `/basic/project`，页面在 `apps/web/src/routes/(main)/(app)/basic/project`，包含项目列表、详情、表单、成员、项目角色与状态开关
- 数据连接：菜单“数据资产 → 数据连接”，路径 `/asset/datasource`，页面在 `apps/web/src/routes/(main)/(app)/asset/datasource`，包含列表（列显隐、创建时间排序、行多选、行内启停、行内删除与工具栏批量删除）、详情（逐行含 SSL 中文标签与密码设置状态）、表单（内嵌项目筛选选择，新增与修改落库前预检重复并分原因提示，测试失败时显示服务端原因）与元数据发现
- 项目切换：页头的项目选择器，只列出启用且当前用户有权访问的项目；数据连接的元数据发现以所选项目为上下文

## 导航模型

- 侧栏、页签与面包屑来自 ContiNew Admin 按当前用户返回的动态菜单树。菜单按 `path` 映射到 TanStack 文件路由：菜单的 `component` 字段不参与解析，页面组件完全由 `apps/web/src/routes` 下的文件路由决定，菜单 `path` 必须与路由的实际 URL 一致。
- 除应用自有的静态页面（仪表盘、工作台、分析页、个人中心、消息中心）外，页面可打开的前提是它出现在后端已按权限过滤的菜单中。
- 操作入口按权限码显隐：平台权限码控制增删改等按钮，项目页同时参考服务端随项目返回的项目权限。显隐只负责体验，最终授权在服务端（见[角色与权限](roles-and-permissions.md)）。
- 全局消息提示（toast）的视口固定在视口底部居中，覆盖所有断点：右侧抽屉打开时，其页脚操作按钮必须始终保持在 toast 矩形之外、可立即点击。
- 新增页面与配置菜单的做法见 `apps/web/AGENTS.md`。

## 主要用户角色

产品面向个人研究者：在单机或受控隔离的研究环境中使用，同时是平台的开发者与决策人。系统内的一个用户同时具有三层身份：

- 租户身份：业务数据按租户隔离，Admin 必须启用租户隔离。
- 平台角色：由 ContiNew 的角色及菜单 / 按钮授权决定，决定用户能否进入 w-data 页面并看到操作入口。租户超级管理员在当前租户内可管理全部项目。
- 项目内身份：项目管理员（每个项目固定的管理员角色，负责人自动获得）、普通项目成员（默认没有项目权限）、非成员。

## 核心流程

1. 登录：用户经 ContiNew Admin 登录工作台，会话、租户与平台权限由 Admin 管理。
2. 项目切换：在页头选择器中选择当前项目；项目的成员或状态变更后，列表会刷新。
3. 项目管理：同时具备平台权限与项目权限的用户创建、修改、查询、启停、删除项目，维护成员，并为成员分配项目角色。流程与限制见[项目管理](project-management.md)。
4. 数据源登记：具备数据源平台权限的用户登记 PostgreSQL 或 Doris 连接、测试连接、行内启停，并把数据源分配给其拥有管理权限的项目。
5. 表列发现：在所选项目内，对已分配且启用的数据源发现 Schema、普通表与字段。第 4、5 步的规则与限制见[数据源管理](datasource-management.md)。

每一步由谁可执行，由[角色与权限](roles-and-permissions.md)决定。

## 关键领域对象

| 领域对象 | 含义 | 细节所在 |
| --- | --- | --- |
| 项目 | 当前租户内的研究项目，有负责人、状态与描述 | [项目管理](project-management.md) |
| 成员关系 | 用户与项目的归属关系 | [项目管理](project-management.md) |
| 项目角色 | 项目内的权限集合；每个项目带一个固定的项目管理员角色 | [项目管理](project-management.md) |
| DS 项目关联 | 本地项目与 DolphinScheduler 远端项目的关联记录及其状态 | [项目管理](project-management.md) |
| 数据源 | 一条 PostgreSQL 或 Doris 连接配置，密码单独加密保存 | [数据源管理](datasource-management.md) |
| 数据源-项目关联 | 数据源被分配到哪些项目 | [数据源管理](datasource-management.md) |

对象与表的对应关系以 `/services/wdata-server/src/main/resources/db/migration/` 下的 SQL 为准，本文不复述表结构。

## 集成点

- 身份与租户：业务服务每次请求都向 Admin 校验访问令牌与租户，不把浏览器传来的租户 ID 当作身份凭证；身份服务不可用时拒绝访问。
- DolphinScheduler 项目接口：可选集成，默认关闭；开启后由后台服务异步创建远端项目并对账，结果不确定时只查询、不重发。
- 目标数据源元数据：只读读取已分配的 PostgreSQL Schema 或 Doris 数据库、普通表与字段，不运行任意 SQL；可连接的目标受允许主机名单限制。
- 消息实时连接：工作台通过 WebSocket 接收 Admin 的消息通知；访问令牌经子协议传递，连接 URL 不携带凭证，握手契约见[ContiNew 基础管理底座](continew-foundation.md)的“消息实时连接握手”一节。

## 维护规则

支持的应用基线（界面、导航、角色、流程、领域对象或集成点）发生变化时，在同一变更中更新本文或更窄的 owner doc。本文只描述当前支持的应用行为：长期产品愿景见 `docs/architecture/project-vision.md`，当前范围见 `docs/requirements/product-scope.md`，实施顺序见 `docs/roadmaps/qdata-migration-roadmap.md`。
