# Development Log - 2026-12-05

### 2026-12-05

- User decision: M1-WI3 采用“覆盖层回移上游设计”——Admin 覆盖层利用库的 `@ConditionalOnMissingBean` 约定覆盖握手服务与消息处理器，工作台改以 `Sec-WebSocket-Protocol` 子协议传递访问令牌；不改 Admin 固定提交、补丁集与重放脚本，待 ContiNew Starter 发布含上游修复 `e3e04c4c` 的版本后再重定基线（届时另行确认）。备选“等上游发布后重定基线”“仅记录调研”未采纳。背景：握手认证在 `continew-starter-auth-refresh-token` 3.0.0 中只从 `?token=` 读取令牌，上游修复尚未发布；该改动触及受保护的 Admin 身份覆盖层与凭据传输，按 `docs/context/ai-autonomy-policy.md` 先经所有者确认（承接计划：`docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md`）。
- User decision: 修复后服务端握手不再接受 `?token=` 查询参数（关闭 URL 通道，与上游 3.1.0 保留回退的做法不同）——w-data 的服务端与工作台同仓发布，没有需要兼容的旧客户端。
- AI decision: M1-WI3 的覆盖层不提供“握手前剥离 Bearer 项”的握手处理器，只靠处理器声明唯一的子协议名保证凭证不回显（计划 `docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md` Phase 1）——3.0.0 的自动配置无条件注册处理器且没有握手处理器扩展点，再加一个注册会在同一路径重复注册；残余风险（凭证项留在会话的握手请求头、`org.springframework.web.socket` 的 TRACE 日志）写入 `docs/design/continew-foundation.md` 的日志约束。
- AI decision: 覆盖层的握手服务与处理器按上游提交 `e3e04c4c` 设计的线上契约独立实现，不逐字回移其源码——Admin 构建的 Spotless 文件头门禁要求 Apache-2.0，与 LGPL 文件头冲突；类注释保留来源声明，并存表述写入 `THIRD_PARTY_NOTICES.md`。
- AI decision: 覆盖层配置类随消息端点的 `continew-starter.messaging.websocket.enabled` 开关启停——端点停用时库里不再有 `WebSocketProperties`，无条件登记会让应用因缺依赖而启动失败。
- AI decision: 浏览器回归用“测试内的 TCP 代理销毁全部连接”注入断线，不用重启 Admin 或在页面里调用 `socket.close()`（计划 Phase 3）——代理销毁让浏览器看到的是异常断线并覆盖重连后的重新握手，且探针不必管理服务端进程。
- AI decision: 记录评估（M1-WI3 执行的闭环评估）——写 bug note `docs/bugs/01-message-websocket-token-in-url.md`：缺陷跨库、Admin 覆盖层与工作台三层，根因不在表面（看似前端写错位置，实为库只认查询参数），修复带回归测试，且未来重定基线时容易重新打开 `?token=` 通道。不写 lesson：本轮涉及的非显然语义（`@ConditionalOnMissingBean` 的返回类型推导、Spring 的子协议协商、握手失败日志带请求 URI）都已在计划与 owner doc 中记录并有测试守护，没有错误判断留到评审或门禁之后才暴露（`docs/guides/lesson-writing.md`）。
- Verification: M1-WI3 的八个验证键在执行会话中全部 exit=0（web-check、admin-verify、handshake-probe、browser-reconnect、doc-timeliness、doc-references、doc-garbled、roadmap-structure）；明细记录在计划 `docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md` 与测试记录 `docs/testing/2026/12-05.md`。
