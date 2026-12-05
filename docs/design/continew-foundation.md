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

## 消息实时连接握手

工作台的消息通知经 Admin 的 `/websocket` 端点以 WebSocket 推送。浏览器的 `WebSocket` API 不能设置自定义请求头，访问令牌因此经子协议传递，连接 URL 不携带任何凭证。握手契约如下，服务端与工作台共同实现：

1. **客户端**：连接地址为 `<ws 或 wss>://<API 基址>/websocket`，不带查询串；子协议列表固定为 `['continew.auth.v1', 'Bearer.<base64url(访问令牌)>']`，base64url 使用 URL 安全字母表、不带填充，令牌按 UTF-8 编码为字节。工作台侧的地址与子协议列表由 `apps/web/src/lib/message-socket.ts` 的纯函数构造。
2. **协议协商**：Admin 侧处理器只声明支持 `continew.auth.v1`，握手响应的 `Sec-WebSocket-Protocol` 只会是 `continew.auth.v1`；`Bearer.` 项不参与协商，响应的任何头都不含凭证。
3. **凭证读取与校验**：握手服务只从 `Sec-WebSocket-Protocol` 的 `Bearer.` 项读取凭证，按出现顺序取第一个可 base64url 解码的项，该项校验失败即拒绝而不尝试后续项；不读取任何请求参数。登录主体可解析且认证会话未失效才放行，否则抛出 `BusinessException("登录已过期，请重新登录")`，握手得到一个未升级的错误响应。客户端 ID 是令牌指纹，原始凭证登记进 `WebSocketCredentialRegistry`，撤销广播与周期校验依赖它。
4. **断线恢复**：连接关闭后 5 秒重连，每次重连读取当前令牌；握手失败走同一条重试路径。

`?token=` 查询参数通道已关闭：单独出现或与子协议并存都不作为凭证来源。w-data 的服务端与工作台同仓发布，没有需要兼容的其他客户端。

### 覆盖层的实现

ContiNew Starter 3.0.0 自带的握手服务 `WebSocketClientServiceImpl` 只从 `?token=` 读取令牌，实现该契约的上游修复（提交 `e3e04c4c`）尚未发布。覆盖层以两个独立的类替换库的默认实现，它们是对该提交所设计线上契约的独立实现（LGPL-3.0），不含上游源码，类注释保留来源声明：

- `WdataWebSocketClientService`（实现 `WebSocketClientService`）：按上述第 3 条读取与校验凭证。
- `WdataWebSocketHandler`（继承 `DefaultWebSocketHandler` 并实现 `SubProtocolCapable`）：`getSubProtocols()` 恒为 `continew.auth.v1`；握手成功之后的行为与库处理器一致。
- `WdataWebSocketConfiguration`：登记上述两个 Bean，随消息端点的 `continew-starter.messaging.websocket.enabled` 开关启停，不新增第二个 `WebSocketConfigurer`。

两个默认 Bean 的让位依赖库的两个 `@ConditionalOnMissingBean`：`AuthRefreshAutoConfiguration.webSocketClientService` 按接口类型 `WebSocketClientService` 匹配；`WebSocketAutoConfiguration.webSocketHandler` 没有显式类型，按工厂方法的返回类型 `DefaultWebSocketHandler` 推导匹配类型。因此处理器 Bean 的 `@Bean` 方法必须声明返回该子类或 `DefaultWebSocketHandler`：声明成 `WebSocketHandler` 接口不会让出默认 Bean，应用会因端点注册的注入歧义而启动失败。覆盖层不提供握手前剥离 Bearer 项的握手处理器：3.0.0 的自动配置无条件注册处理器且没有握手处理器扩展点，再加一个注册会在同一路径上重复注册。

### 日志约束

- `Bearer.` 项会原样交给 Spring 的握手处理，并留在会话的握手请求头里（仅服务端可见）。Spring 的握手处理器在 TRACE 级别会输出请求 URI 与全部请求头，所以 `org.springframework.web.socket` 不得开启 TRACE 日志。
- 网关、容器与开发代理不得记录 `Sec-WebSocket-Protocol` 请求头。
- 握手被拒时 Spring 以 ERROR 级别记录 `HandshakeFailureException`，消息里带完整请求 URI。仍然携带 `?token=` 的客户端会让该凭证进入这条日志，所以客户端不得再以查询参数发送凭证。
- 默认日志级别下，握手成功与关闭只记录指纹形式的客户端 ID。握手探针的日志检查证明的是默认日志级别下凭证不进日志。

### 验证边界

登出关闭已认证的连接只在单节点上验证过。撤销广播与周期校验在多节点下的行为由部署验证覆盖（路线图 M1-WI4）。握手探针与浏览器回归的用法见[运行环境与部署配置指南](../guides/runtime-environment.md)。
