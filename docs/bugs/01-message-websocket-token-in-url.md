# 01 消息 WebSocket 把访问令牌放在连接 URL 中

> Date: 2026-12-05
> Severity: 中——访问令牌进入浏览器与代理日志；影响所有登录工作台的用户，不涉及数据损坏

## Problem

- 工作台登录后打开的消息 WebSocket 把访问令牌写成连接地址的 `token` 查询参数。
- 连接地址会进入浏览器的连接失败日志与开发代理日志，令牌随之落盘；真实登录检查中观察到这一现象（`docs/logs/2026/12-03.md`）。
- 影响：能读到这些日志的人可以在令牌有效期内冒用会话。

## Reproduction

- 环境与前提：不含握手覆盖层的 Admin（固定提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9` 加原补丁集），以及仍以查询参数构造连接地址的工作台 `apps/web/src/layouts/message-effects.tsx`；已登录工作台。
- 触发步骤：登录工作台，在后端不可达或令牌过期导致连接失败时查看浏览器的控制台与开发代理的输出。
- 最小可见症状：连接失败日志里出现 `…/api/websocket?token=<访问令牌>` 形式的完整地址。

## Diagnostic Method

- 发现方式：真实登录检查中，浏览器连接失败日志与开发代理日志出现了带令牌的连接地址（`docs/logs/2026/12-03.md`）。
- 调查路径（结论记录在 `docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md` 的 Current Baseline）：先读工作台的 `webSocketUrl(token)`，确认令牌是工作台自己加到查询串的；再读 ContiNew Starter 3.0.0 的 `WebSocketClientServiceImpl.getClientId`，它只调用 `servletRequest.getParameter("token")`，即查询参数是库契约认可的凭证通道；最后核对上游仓库，实现子协议通道的修复 `e3e04c4c` 只在未发布的 dev 分支上。
- 被排除的假设：
  - “只是前端写错了位置，改成请求头即可”——浏览器的 `WebSocket` API 不能设置自定义请求头，前端无法单方面改用 `Authorization` 头。
  - “升级 ContiNew Starter 即可”——含修复的版本尚未发布，已发布的最新标签仍是 v3.0.0，升级依赖不是可选项。
- 决定性证据：握手探针 `scripts/verify-websocket-handshake.mjs` 在带覆盖层的隔离 Admin 上，用例 3（仅 `?token=`）与用例 4（`?token=` 加无凭证子协议）都被拒绝，用例 1（子协议凭证）通过。

## Root Cause

- 库层：`continew-starter-auth-refresh-token` 3.0.0 的握手认证只从 `?token=` 查询参数读取令牌，没有请求头或子协议通道。
- 浏览器层：`WebSocket` API 不支持自定义请求头，前端要满足库的契约只能把令牌放进 URL。
- 流程层：工作台复制自上游 UI，沿用 `?token=` 的连接方式；直到真实登录检查才暴露，之前没有针对“凭证出现在 URL 或日志”的检查。

## Fix

- 服务端（Admin 覆盖层）：`WdataWebSocketClientService` 只从 `Sec-WebSocket-Protocol` 的 `Bearer.<base64url>` 项读取凭证，不读取任何请求参数；`WdataWebSocketHandler` 只声明 `continew.auth.v1`，协商响应不会回显凭证项；`WdataWebSocketConfiguration` 登记这两个 Bean，替换库的默认实现。
- 工作台：连接地址不带查询串，令牌以子协议项传入（`apps/web/src/lib/message-socket.ts`）。
- 为什么有效：URL 不再含凭证，连接失败日志与代理日志随之不含凭证；子协议里的凭证项不参与协商，握手响应头也不回显。契约见 `docs/design/continew-foundation.md`。

## Tests

- `/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketClientServiceTest.java`——握手服务不读取请求参数：仅带有效 `?token=` 时拒绝，`?token=` 与无凭证子协议并存时拒绝；子协议凭证被接受并登记（单元）。
- `/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketHandlerTest.java`——用 Spring 的协商逻辑证明只协商 `continew.auth.v1`，凭证项不会被选中（单元）。
- `/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketConfigurationTest.java`——覆盖层的两个 Bean 让库的默认实现让位；处理器声明成接口时启动失败（上下文装配）。
- `apps/web/tests/message-socket.test.ts`——连接地址不带查询串，子协议列表的构造与 base64url 编码（单元）。
- `scripts/verify-websocket-handshake.mjs`——真实隔离 Admin 上的握手、拒绝、撤销联动与日志检查（集成探针）。
- `apps/web/e2e/websocket-reconnect.spec.ts`——真实后端下 URL 不含令牌、断线后重新握手并恢复推送（e2e）。

## Affected Artifacts

行号为修复落地时的行号。

- `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketClientService.java:52-113` - 新增的握手服务：`getClientId`（69-80 行）读取子协议凭证并校验，`resolveBearerToken`（93-112 行）解析 `Bearer.` 项
- `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketHandler.java:40-58` - 新增的处理器：`getSubProtocols`（55-57 行）恒返回 `continew.auth.v1`
- `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketConfiguration.java:49-79` - 登记上述两个 Bean
- `/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketClientServiceTest.java:1-300`、`/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketHandlerTest.java:1-94`、`/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketConfigurationTest.java:1-134` - 覆盖层的单元测试与装配断言
- `apps/web/src/lib/message-socket.ts:10-26` - 连接地址与子协议列表的纯函数
- `apps/web/src/layouts/message-effects.tsx:31-63` - 建连改为地址加子协议（47 行），不再写查询参数
- `apps/web/tests/message-socket.test.ts:1-86` - 工作台单元测试
- `apps/web/e2e/websocket-reconnect.spec.ts:1-203`、`apps/web/playwright.websocket.config.ts:10-34` - 真实后端的浏览器回归
- `scripts/verify-websocket-handshake.mjs:340-471` - 握手探针的七个用例

## Notes For Future Refactors

- 上游发布含 `e3e04c4c` 的版本并重定基线时，处理器覆盖可以直接移除；握手服务覆盖只有在接受上游保留的 `?token=` 回退之后才能移除，否则 URL 通道会重新打开。移除任一个之后都要重跑握手探针，用例 3、4 专门守这一点。
- 处理器 Bean 的 `@Bean` 方法必须返回具体子类或 `DefaultWebSocketHandler`：库的 `@ConditionalOnMissingBean` 按工厂方法的返回类型推导匹配类型，声明成 `WebSocketHandler` 接口不会让出默认 Bean，应用会因端点注册的注入歧义而启动失败。
- 日志方面有两个约束。不要为 `org.springframework.web.socket` 开启 TRACE 日志，也不要让网关、容器或开发代理记录 `Sec-WebSocket-Protocol` 请求头：`Bearer.` 项会原样交给 Spring 的握手处理，并留在会话的握手请求头里。握手被拒时 Spring 以 ERROR 记录带完整请求 URI 的 `HandshakeFailureException`，所以验证“凭证不进日志”的检查必须排在任何故意发送 `?token=` 的用例之前。

## Prevention Gap

- 复制上游 UI 时没有针对“凭证出现在 URL、日志或代理输出”的检查；这次是由真实登录检查发现的。
