---
status: active
mission: qdata-migration
work-item: M1-WI3
verify: [web-check, admin-verify, handshake-probe, browser-reconnect, doc-timeliness, doc-references, doc-garbled, roadmap-structure]
---

# 2026-12-05-1918-websocket-handshake-credential-plan 消息 WebSocket 握手凭证改走子协议并关闭 URL 通道

> Source: 项目所有者 2026-12-05 的两项决定（记录于 `docs/logs/2026/12-05-qdata-migration.md` 的 `User decision:` 条目）；`docs/roadmaps/qdata-migration-roadmap.md` 的 M1-WI3；`docs/design/continew-foundation.md`
> Related: 无（上游对应修复是 ContiNew Starter 提交 `e3e04c4c`，尚未发布）

## Current Baseline

- 前端：`apps/web/src/layouts/message-effects.tsx` 的 `webSocketUrl(token)` 把访问令牌写成 `/websocket` 的 `token` 查询参数；`MessageSocket` 在登录期间保持连接，连接关闭后 5 秒重连，每次重连重新读取令牌。连接 URL 因此会进入浏览器的连接失败日志与代理日志（`docs/logs/2026/12-03.md` 的 `Repeat:` 条目）。
- 服务端：`/websocket` 端点由 `continew-starter-messaging-websocket` 3.0.0 的 `WebSocketAutoConfiguration` 注册；握手认证在 `continew-starter-auth-refresh-token` 3.0.0 的 `WebSocketClientServiceImpl.getClientId`，只调用 `servletRequest.getParameter("token")`。Admin 固定提交 `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9` 自身没有 WebSocket 代码，只在 dev 与 prod 两份配置文件里配置 `path: /websocket`，并把 `/websocket/**` 排除出 Sa-Token 拦截。
- 浏览器的 `WebSocket` API 不能设置自定义请求头，所以工作台只能把令牌放进 URL。根因在上游依赖库的行为，不在 w-data 自有代码。
- 3.0.0 留出的覆盖点：`AuthRefreshAutoConfiguration.webSocketClientService` 带 `@ConditionalOnMissingBean(WebSocketClientService.class)`；`WebSocketAutoConfiguration.webSocketHandler` 的 `@ConditionalOnMissingBean` 没有显式类型，Spring Boot 按工厂方法的返回类型 `DefaultWebSocketHandler` 推导匹配类型；`webSocketConfigurer` 无条件创建并自己把处理器 Bean 注册到配置路径，没有可注入 `HandshakeHandler` 的扩展点。
- 上游修复：ContiNew Starter 提交 `e3e04c4c`（`WebSocketTokenExtractor`——令牌以 `Bearer.<base64url>` 放在 `Sec-WebSocket-Protocol`，没有候选时才回退读 `token` 查询参数；`AuthWebSocketHandler`——固定子协议名 `continew.auth.v1`；`AuthHandshakeHandler`——握手前去掉 Bearer 项，提交说明写明目的是不让凭证进入 Spring 握手日志或会话请求头）只在未发布的 dev 分支（标注 3.1.0），已发布的最新标签仍是 v3.0.0；Admin 侧的 UI 仍用 `?token=`。
- Admin 的 POM 链（父 POM `continew-starter:3.0.0` 经 `continew-starter-dependencies:3.0.0` 到 Spring Boot 4.1.1 BOM）把 Spring Framework 解析为 7.0.9；该版本的 `AbstractHandshakeHandler.selectProtocol` 只在处理器声明支持的协议名里挑选，客户端请求的其他子协议项不会被选为响应协议。
- Admin 的 Maven 构建带门禁：validate 阶段的 Enforcer、Spotless（Eclipse 格式、Apache-2.0 文件头、无未用 import）与 Checkstyle（含测试源码），verify 阶段的 SpotBugs 与 JaCoCo 覆盖率检查。覆盖层的 Java 源码重放后位于同一模块，同样受这些门禁约束。Checkstyle 门禁依赖的字节码版本是 65（Java 21），JDK 17 下构建在 validate 阶段失败。协调者 2026-12-05 在临时目录以 JDK 21 实测：重放后 `mvn -pl :continew-server -am verify` 构建成功，617 项测试全部通过，约 3.5 分钟；JDK 17 下同一命令 5 秒内失败。
- 固定提交的初始化数据把登录验证码设为开启（表 `sys_option` 的 `LOGIN_CAPTCHA_ENABLED` 为 `1`），登录接口在该选项开启时强制要求验证码。该选项经 Redis 直读：上游测试环境脚本的做法是先更新 `sys_option`，再删除 Redis 键 `OPTION:LOGIN_CAPTCHA_ENABLED`，顺序不能反。`apps/web/e2e/helpers.ts` 的 `loginViaUi` 只填用户名与口令，在 w-data 内没有对真实 Admin 跑通的先例。
- Admin 的 dev 配置把刷新 Cookie 的来源白名单限定为 `http://localhost:5173` 与 `http://localhost:5777`，`application.url` 为 `http://localhost:5173`（跨域放行）；来源不在其内时 `/auth/refresh` 与带 Cookie 的登出会被拒绝。PC 客户端初始化数据里访问令牌的绝对有效期是 86400 秒、活跃超时是 1800 秒。dev 配置的文件日志目录是工作目录下的 logs。默认（thin-jar）构建只产出拆分目录，不产出 jar；`-Pfat-jar` 才产出可运行包。
- `apps/web/tsconfig.json` 只包含 `src` 与 `vite.config.ts`；`apps/web/e2e/tsconfig.json` 只列入两份既有 Playwright 配置，`pnpm e2e:typecheck` 不在 `pnpm check` 之内；oxfmt 与 oxlint 覆盖 `e2e/` 目录。协调者 2026-12-05 在未改动的工作树实测 `pnpm e2e:typecheck` exit=0。
- 覆盖层现有 Java 类（`WdataIdentityController`、`WdataMenuCacheRefresh`）没有随仓库维护的单元测试；Admin 的 continew-server 模块自带 `spring-boot-starter-test`（JUnit Jupiter）。握手校验里的 `AccessTokenClaimsReader.resolveLoginIdQuietly` 是对 `StpUtil.getLoginIdByToken` 的静态调用；上游 dev 分支的 `WebSocketClientServiceImplTest` 用 `mockStatic(StpUtil.class)` 与常量令牌串驱动校验分支，`RefreshTokenCodec` 只用来算指纹（`RefreshTokenCodec.issue` 生成的是刷新令牌，不是握手用的访问令牌）。
- `apps/web/tests` 下没有覆盖消息 WebSocket 建连参数的单元测试；真实后端的浏览器登录入口是 `apps/web/e2e/helpers.ts` 的 `loginViaUi`；Playwright 的报告、产物与认证态目录均被 `apps/web/.gitignore` 忽略。
- 本机保留 w-data 自己的隔离测试容器 `wdata-p2-local-20261204`（PostgreSQL 16）与 `wdata-p2-local-redis-20261204`（Redis 7.2），当前停止、数据保留，可用于真实 Admin 会话验证。

## Goals

- 工作台的消息 WebSocket 连接 URL 不再携带访问令牌；令牌只经 `Sec-WebSocket-Protocol` 子协议传递。
- Admin 覆盖层的握手认证只认子协议凭证，`?token=` 通道关闭（单独出现或与子协议并存都不作为凭证来源）。
- 握手认证（有效、无效、缺失、旧 URL 通道）、撤销联动与断线恢复在真实隔离 Admin 上验证通过，消息推送仍能到达已认证的连接，凭证不出现在 URL、响应头与日志里。
- 覆盖层与工作台各有自动化测试；owner doc、功能清单、代码地图、运行指南与第三方声明同步到新基线。

## Non-Goals

- 不改 Admin 固定提交、`/integrations/continew-admin/` 下的 5 个重放补丁与 `/scripts/prepare-continew-admin.sh`；不修改 w-continew 工作区；不向上游提交代码。
- 不升级 ContiNew Starter，不改 Admin 的父 POM 或依赖版本。
- 不改握手成功之后的行为：消息处理器逻辑、会话 DAO、凭证周期校验与撤销广播仍用库的实现。
- 不采用一次性票据或首消息认证方案。
- 不改 `/services/wdata-server`（业务服务经 HTTP `IdentityClient` 校验身份，与消息 WebSocket 无关）。
- 不处理 M1-WI4（多节点与外部服务部署验证）和 M1-WI6（两条既有 Playwright 回归的间歇性失败）；两条既有套件只各运行一次并如实记录结果。
- 不提交到远端、不合并回 `main`：交付是协调者在分支 `roadmap/qdata-migration` 上的一次本地提交，合并与推送由所有者决定。

## Task Route

- Type: `app-layer behavior change`（受保护区域：Admin 身份覆盖层，以及凭据传输——所有者已按 ask-first 确认方案，见 Source）
- Owner Docs: `docs/design/continew-foundation.md`（握手契约与覆盖层范围）、`docs/design/feature-inventory.md`、`docs/architecture/module-boundaries.md`（覆盖层职责与测试归属）、`docs/context/codebase-map.md`、`docs/guides/runtime-environment.md`（Admin 构建、启动与探针用法）、`docs/context/project-context.md`（工具链与验证命令）、`THIRD_PARTY_NOTICES.md`
- 新鲜度核实：本切片的 owner doc 目前不含握手契约（`Documentation freshness` 为 `partially stale`），契约先由本计划定义并在 Phase 4 落入 owner doc，属于计划先行的对齐；代码地图里“修改 Admin 集成”“修复 UI 行为”两条路由与涉及代码已于起草日对照实时仓库核实无误。
- Skill Selection Basis: 计划评审与闭环审计使用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/closure-audit-prompt.md`；实现走文档驱动的常规流程，`docs/skills/README.md` 的其余提示词都不匹配这类单契约改动（`Skill: none`）。

## Infrastructure And Config Prereqs

执行位置是迁移路线图的专用工作树（分支 `roadmap/qdata-migration`），主检出目录保持不动。

- 工作树的 `apps/web` 先执行 `pnpm install --frozen-lockfile`，并确认 `pnpm --version` 输出 `12.9.1`。
- Admin 源码仓库是 w-continew 工作区的 `projects/continew-admin`，只读使用；其本机路径由协调者在派发时提供（`WDATA_ADMIN_SOURCE_REPO`）。Admin 的构建与运行使用 JDK 21：`JAVA_HOME=$(/usr/libexec/java_home -v 21)`。
- **重放回路**：仓库里的覆盖层目录是唯一事实源。改覆盖层源码后，先删空 `$ADMIN_DIR`，再用 `./scripts/prepare-continew-admin.sh "$WDATA_ADMIN_SOURCE_REPO" "$ADMIN_DIR"` 重放（脚本要求目标为空目录），然后构建。**禁止直接编辑 `$ADMIN_DIR` 里的任何文件**；Spotless 格式化的结果也必须先回写到仓库的覆盖层目录，再走一遍重放。`$ADMIN_DIR` 是工作树内被 Git 忽略的 `_tmp` 目录下的一个子目录。
- **隔离环境只使用 w-data 自己的两个测试容器**：`docker start wdata-p2-local-20261204 wdata-p2-local-redis-20261204`。两者的宿主端口绑定在 `127.0.0.1` 的动态端口上，用 `docker port wdata-p2-local-20261204 5432` 与 `docker port wdata-p2-local-redis-20261204 6379` 取得。不得启动、停止或修改其他任何容器。
- **端口约定**（被占用时命令直接失败，不改用其他端口）：Admin 监听 `127.0.0.1:18100`，断线注入代理监听 `127.0.0.1:18123`，浏览器回归的 Vite 开发服务器监听 `localhost:5173`（必须在 dev 配置的白名单内）。
- **Admin 数据库与缓存**：在上述 PostgreSQL 容器内新建空数据库 `admin_wi3`；Redis 使用库索引 3。两个“首次检查”只在本次执行第一次创建时做：`admin_wi3` 不存在才创建；Redis 库 3 必须无键，有键则停下上报，不换索引。之后的复跑（重建并重启 Admin、闭环被拒后再跑探针）一律复用同一库与同一索引，不再检查。不改动容器内已有的库与数据。数据库与 Redis 的口令由 `docker inspect` 读入 shell 变量，再只经环境变量传给 Admin 进程；在容器内执行命令时引用容器自带的环境变量展开；不打印到日志，不写入任何仓库文件。
- **Admin 的环境变量**（名字以重放产物里的配置文件为准）：`PROFILES_ACTIVE=dev`、`SERVER_ADDRESS=127.0.0.1`、`SERVER_PORT=18100`、`SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:<PG 端口>/admin_wi3?stringtype=unspecified`、`SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver`、`SPRING_DATASOURCE_USERNAME=<容器内的超级用户>`、`DB_PWD=<数据库口令>`、`REDIS_HOST=127.0.0.1`、`REDIS_PORT=<Redis 端口>`、`REDIS_PWD=<Redis 口令>`、`REDIS_DB=3`、`SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml`。`ACCESS_TOKEN_JWT_SECRET` 与 `REFRESH_TOKEN_SECRET` 在 dev 配置里有内置的开发值，dev 下不设；只有非 dev 配置才必须提供。
- **Admin 引导的确定步骤**：
  1. 运行 `admin-verify`（见“验证键定义”）——它同时产出可运行包 `$ADMIN_DIR/continew-server/target/continew-admin.jar`（包名取自根 POM 的 name）。
  2. 在 `$ADMIN_DIR/continew-server` 目录下先建好 logs 目录，把标准输出与错误输出重定向到 logs 目录下的 console.out，再以 `$JAVA_HOME/bin/java -jar target/continew-admin.jar`（JDK 21）加上述环境变量启动；用根路径的 HTTP 探测等待进程开始响应（接受任意状态码，有界重试）。首次启动由 Liquibase 建表并写入初始化数据。
  3. 关闭登录验证码（只作用于这个隔离实例）：先在 `admin_wi3` 库执行 `UPDATE sys_option SET value='0' WHERE code='LOGIN_CAPTCHA_ENABLED';`，再在 Redis 库 3 删除该选项的缓存键（上游键名为 `OPTION:LOGIN_CAPTCHA_ENABLED`，用 `--scan --pattern '*LOGIN_CAPTCHA_ENABLED*'` 核对实际键名后删除）。
  4. 账号：隔离实例是全新库，使用上游初始化数据里的开发账号，即 `apps/web/e2e/helpers.ts` 中 `E2E_USERNAME` / `E2E_PASSWORD` 的默认值；两个环境变量可以覆盖。
  5. 探针结束后的收尾见 Phase 3。
- `WDATA_ADMIN_URL` 是 `http://127.0.0.1:18100`；`WDATA_ADMIN_LOG_PATHS` 是本次运行全部 Admin 日志所在的目录（上一步的 logs 目录）。
- 浏览器：`WDATA_E2E_BROWSER` 指向系统 Chrome（`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`）。
- 无数据迁移，无回滚脚本：本计划不改任何仓库内的表结构；隔离库 `admin_wi3` 是一次性验证库。

## 握手契约

以下四条是各阶段共同实现的契约，也是闭环审计的依据。

1. **客户端**：连接地址为 `<ws 或 wss>://<API 基址>/websocket`，不带查询串；子协议列表固定为 `['continew.auth.v1', 'Bearer.<base64url(访问令牌)>']`，base64url 使用 URL 安全字母表、不带填充，令牌按 UTF-8 编码为字节。
2. **协议协商**：Admin 侧处理器只声明支持 `continew.auth.v1`，握手响应的 `Sec-WebSocket-Protocol` 只能是 `continew.auth.v1`；`Bearer.` 项不参与协商，响应的任何头都不含凭证。
3. **凭证读取与校验**：握手服务只从 `Sec-WebSocket-Protocol` 的 `Bearer.` 项读取凭证（按出现顺序取第一个可 base64url 解码的项），不读取任何请求参数。登录主体可解析且认证会话未失效才放行，否则抛出与库实现相同的 `BusinessException("登录已过期，请重新登录")`；客户端 ID 是令牌指纹，原始凭证登记进 `WebSocketCredentialRegistry`（与库实现一致，撤销广播与周期校验依赖它）。
4. **断线恢复**：客户端行为不变——连接关闭后 5 秒重连，每次重连读取当前令牌；握手失败同样走这条重试路径。

## 验证键定义

`verify` 的每个键绑定下面一条命令；`## Verification` 的 `pass` 行只在该键命令真实运行且 exit=0 之后写入。`doc-garbled` 在工作树里必须取 `git rev-parse --git-path index` 得到的索引副本（工作树的 `.git` 是文件，不是目录），真实索引不动。`doc-references` 把迁移路线图也纳入，路线图行上的证据指针才会被解析校验。

```bash
# web-check（工作树的 apps/web 内）
pnpm check && pnpm e2e:typecheck

# admin-verify（$ADMIN_DIR 内；JDK 21；-Pfat-jar 让同一轮构建同时产出可运行包）
JAVA_HOME=$(/usr/libexec/java_home -v 21) mvn -pl :continew-server -am -Pfat-jar verify

# handshake-probe（工作树根；隔离 Admin 在运行，环境变量已注入）
node scripts/verify-websocket-handshake.mjs

# browser-reconnect（工作树的 apps/web 内；隔离 Admin 在运行，环境变量已注入；输出另存到被忽略的 _tmp 目录供日志检查）
WDATA_E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" pnpm exec playwright test -c playwright.websocket.config.ts

# doc-timeliness（以下四条在工作树根）
node tools/check-doc-timeliness.mjs

# doc-references
AGE_ACTIVE_DOC_FILES="AGENTS.md,docs/index.md,README.md,docs/roadmaps/README.md,THIRD_PARTY_NOTICES.md,docs/roadmaps/qdata-migration-roadmap.md" node tools/check-doc-references.mjs

# doc-garbled
mkdir -p _tmp && cp "$(git rev-parse --git-path index)" _tmp/garbled-check.index \
  && GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" git add -A -- docs \
  && { GIT_INDEX_FILE="$PWD/_tmp/garbled-check.index" node tools/check-docs-garbled.mjs --blocking; rc=$?; } \
  ; rm -f _tmp/garbled-check.index; [ "$rc" -eq 0 ]

# roadmap-structure
node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md
```

## Phase 1 — 覆盖层：子协议握手凭证通道

Targets: `/integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/`（新增类）, `/integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/`（新增测试）
Skill: `none`

- [x] Add: 新增握手服务 Bean（实现 `top.continew.starter.messaging.websocket.core.WebSocketClientService`），按“握手契约”第 3 条读取与校验凭证：只解析 `Sec-WebSocket-Protocol` 里的 `Bearer.` 项，不调用任何 `getParameter`；校验、指纹与凭证登记与库的 `WebSocketClientServiceImpl` 保持一致。
- [x] Add: 新增消息处理器 Bean（继承库的 `DefaultWebSocketHandler` 并实现 `org.springframework.web.socket.SubProtocolCapable`），`getSubProtocols()` 固定返回只含 `continew.auth.v1` 的列表；构造参数与库处理器相同。
- [x] Add: 新增配置类（`@Configuration`，位于覆盖层包内，由 Admin 主应用的组件扫描装配）登记上述两个 Bean。约束：处理器 Bean 的 `@Bean` 方法声明的返回类型必须是该子类本身或 `DefaultWebSocketHandler`，不得声明为 `WebSocketHandler`——库的 `@ConditionalOnMissingBean` 按返回类型 `DefaultWebSocketHandler` 推导匹配类型，声明成接口不会让出默认 Bean，启动时会因注入歧义失败。握手服务那一个按接口类型匹配，不受此约束。不新增第二个 `WebSocketConfigurer`，不改动库的注册逻辑。
- [x] Decision: 不回移上游的 `AuthHandshakeHandler`（握手前剥离 Bearer 项）。理由：3.0.0 的自动配置无条件注册处理器且没有握手处理器扩展点，再加一个注册会在同一路径上产生依赖 Bean 顺序的重复注册；“只声明固定协议名”已由 Spring 的协商逻辑保证凭证项不会被回显到响应头。**残余风险**：`Bearer.` 项会原样交给 Spring 的握手处理，并留在会话的握手请求头里（仅服务端可见）；Spring 的握手处理器在 TRACE 级别会输出请求 URI 与全部请求头。因此 `org.springframework.web.socket` 不得开启 TRACE 日志，网关、容器与开发代理不得记录 `Sec-WebSocket-Protocol` 请求头——这两条同时写入 owner doc（Phase 4），并由 Phase 3 的日志检查证明默认配置下凭证不进日志。一次性票据、首消息认证两个备选会引入新的服务端状态或改动库的会话语义，且与上游修复方向不一致，不采用。
- [x] Decision: 关闭 `?token=` 通道（所有者决定）。上游 3.1.0 为兼容旧客户端保留查询参数回退；w-data 的服务端与工作台同仓发布，没有需要兼容的其他客户端，保留回退等于 URL 通道仍然有效。
- [x] Decision: 覆盖层的握手服务与处理器是独立实现，不复制上游源码；文件头沿用 Admin 构建门禁要求的 Apache-2.0 文件头，类注释写明所实现的线上契约来自 ContiNew Starter 提交 `e3e04c4c` 的设计（LGPL-3.0）。备选是逐字回移并改用 LGPL 文件头，会与 Spotless 的文件头门禁冲突。这一并存表述由协调者告知所有者。
- [x] Add: 覆盖层的 Java 源码必须通过 Admin 构建自带的 Spotless（Eclipse 格式、Apache-2.0 文件头、无未用 import）与 Checkstyle（含测试源码与作者格式）门禁：在重放产物里执行 `./mvnw -pl :continew-server spotless:apply`，把格式化后的文件回写到仓库的覆盖层目录，再走一遍重放回路。
- [x] Add: 覆盖层单元测试（JUnit Jupiter，放在 Admin continew-server 模块的测试目录下，包名与覆盖层一致），至少覆盖：
  1. 从子协议头读出有效凭证并返回指纹，凭证登记被调用；多行与逗号分隔的协议头；
  2. base64url 非法、`Bearer.` 后为空、非 Bearer 项被忽略；
  3. 只带 `?token=`（有效令牌）时拒绝；`?token=` 与不含凭证的子协议并存时拒绝；
  4. 登录主体不可解析或会话已失效时抛出 `BusinessException`；
  5. 处理器的子协议列表恒为 `continew.auth.v1`。

  有效令牌按上游 `WebSocketClientServiceImplTest` 的做法构造：`mockStatic(StpUtil.class)` 加常量令牌串，`RefreshTokenCodec` 只用来算指纹；不把真实令牌写进测试。
- [x] Add: 上下文装配断言——用 `ApplicationContextRunner` 加载覆盖层配置类与库的 `WebSocketAutoConfiguration`（用 `AutoConfigurations.of(...)` 注册库的自动配置，保持“用户配置先于自动配置”的顺序；握手服务的依赖用替身 Bean 提供，会话 DAO 由自动配置提供），断言容器里 `WebSocketClientService` 与 `DefaultWebSocketHandler` 各恰有一个 Bean，且类型都是覆盖层的实现。这个断言证明“默认 Bean 让位”在装配期成立，不必等到真实握手才暴露。它不加载 `AuthRefreshAutoConfiguration`（握手服务的默认 Bean 在那里，按显式接口类型匹配），这一半由 Phase 3 的真实握手探针兜住。
- [x] Proof: 在 `$ADMIN_DIR` 运行 `admin-verify` 命令，exit=0；在 continew-server 模块的 surefire-reports 目录确认新增测试类已执行且失败数为 0。把测试总数（基线 617 加新增用例数）与通过数写进测试记录。
- [x] Proof: 最后一次源码改动之后重新走一遍重放回路并完成上述构建，然后比对仓库覆盖层与 `$ADMIN_DIR` 中的对应内容，均无差异：main 下的 wdata 包、test 下的 wdata 包、`db/changelog/wdata/` 目录这三个逐目录 `diff -r`；`db/changelog/db.changelog-wdata-postgresql.yaml` 是与上游文件同目录的单文件，只比对这一个文件。结论写进测试记录。

Exit Criteria:

- [x] 覆盖层新增的类与测试通过 Spotless、Checkstyle、SpotBugs 与 JaCoCo 门禁，单元测试与装配断言全部通过，重放后 Admin 的完整 `verify` 通过并产出可运行包。
- [x] 单元测试证明握手服务不读取请求参数（带有效 `?token=` 而无 Bearer 项时拒绝）；装配断言证明两个类型各只有一个 Bean 且来自覆盖层。
- [x] 仓库覆盖层与最后一次构建所用产物逐目录一致。
- [x] `git status --porcelain` 只出现本阶段的交付文件（重放产物与构建输出都在被忽略的目录下）。
- [x] No owner-doc update required for this phase（握手契约与构建前提的文档更新在 Phase 4 统一完成）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 2 — 工作台：以子协议传递令牌

Targets: `apps/web/src/layouts/message-effects.tsx`, `apps/web/src/lib/message-socket.ts`（新增，只含纯函数）, `apps/web/tests/`（新增测试）
Skill: `none`

- [x] Fix: 消息 WebSocket 的连接地址去掉 `token` 查询参数（不带查询串），建连时按“握手契约”第 1 条传入子协议列表。连接地址与子协议列表的构造放在 `apps/web/src/lib/message-socket.ts` 的纯函数里，布局组件只负责调用。重连逻辑与重试间隔不变。
- [x] Add: Vitest 单元测试覆盖连接地址的构造（不含令牌，协议随页面由 `http` / `https` 变为 `ws` / `wss`）与子协议列表的构造（固定名在前，`Bearer.` 项的 base64url 编码正确且无填充，`+` 与 `/` 被替换、`=` 被去除）。测试直接引入纯函数模块，不渲染整个布局。
- [x] Proof: 在工作树的 `apps/web` 运行 `pnpm check`（`web-check` 的前半），exit=0；测试数量相对基线（18 个文件 182 项）的增加量与新用例数一致。
- [x] Proof: `grep -rn "searchParams.set('token'" apps/web/src` 无命中。
- [x] Proof: 两条既有的模拟接口浏览器套件（`pnpm e2e:project` 与 `pnpm exec playwright test -c playwright.datasource.config.ts`，系统 Chrome）各运行一次，结果如实写进测试记录；它们存在已登记的间歇性失败（M1-WI6），所以不作为验证键，失败时记录失败用例与重跑结果，不在本计划修复。

Exit Criteria:

- [x] 工作台里消息 WebSocket 的 URL 不再携带令牌，子协议传参符合契约；`apps/web/AGENTS.md` 的硬约束未被破坏（不手改 `routeTree.gen.ts`，HTTP 接口仍走 `src/lib/http.ts`）。
- [x] No owner-doc update required for this phase（握手契约的文档更新在 Phase 4 统一完成）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 3 — 真实握手、撤销联动与断线恢复探针

Targets: `scripts/verify-websocket-handshake.mjs`（新增）, `apps/web/e2e/websocket-reconnect.spec.ts`（新增）, `apps/web/playwright.websocket.config.ts`（新增）, `apps/web/playwright.config.ts`（排除新用例）, `apps/web/e2e/tsconfig.json`（纳入新配置）, `docs/testing/`（新增目录与测试记录）, `docs/index.md`, `docs/context/project-context.md`（Optional Layers）
Skill: `none`

- [x] Add: `scripts/verify-websocket-handshake.mjs`——对 `WDATA_ADMIN_URL` 的 `/websocket` 直接发起握手（用 Node 的 `http` / `https` 模块手工构造升级请求，以便读取响应状态与全部响应头）。环境变量：`WDATA_ADMIN_URL`、`WDATA_ADMIN_LOG_PATHS`、`E2E_USERNAME`、`E2E_PASSWORD`，缺少任一 exit=2；`WDATA_ADMIN_TENANT_ID` 可选；`WDATA_ADMIN_ALLOWED_ORIGIN` 可选，覆盖探针全部请求携带的 Origin（默认 `http://localhost:5173`）。令牌由脚本自己登录取得：以 `apps/web/.env.development` 里的客户端 ID 与 RSA 公钥（非机密的公开配置）按 `POST /auth/login` 登录（请求体字段为 `clientId`、`authType`、`username`、`password`、`captcha`、`uuid`，口令用 PKCS#1 v1.5 填充的 RSA 加密后以 base64 传输，与 `apps/web/src/lib/crypto.ts` 的做法一致；验证码已在引导阶段关闭，`captcha` 与 `uuid` 不发送），租户 ID 取登录响应的 `tenantId`（超级管理员得到的是数字 0，判空必须用 `== null`），响应不含时取 `WDATA_ADMIN_TENANT_ID`。`.env.development` 里的公钥是不带 PEM 头的裸 base64，Node 侧要先包成 PEM 再加密。逐项打印 PASS / FAIL，任一失败 exit=1，登录失败 exit=2。用例按以下顺序执行：
  1. 携带 `continew.auth.v1` 与 `Bearer.<有效令牌>`：响应 101，`sec-websocket-protocol` 恰为 `continew.auth.v1`，所有响应头的值都不含原始令牌与其 base64url 形式；随后以同一令牌调用 `PATCH /user/message/readAll`（带 `Authorization` 与 `X-Tenant-Id`），该连接在 10 秒内收到一条文本帧。
  2. **日志检查**（必须在用例 1 之后、用例 3 与 4 之前）：扫描 `WDATA_ADMIN_LOG_PATHS` 下的全部文件，原始令牌、它的 base64url 形式与字面量 `Bearer.` 的命中数都必须是 0；用例 3 与 4 故意发送的 `?token=` 会进入握手失败异常的消息，之后再检查就会误报。
  3. 只带 `?token=<有效令牌>`、不带子协议：握手被拒（非 101，或没有 `sec-websocket-accept`）。
  4. `?token=<有效令牌>` 与子协议 `continew.auth.v1` 并存、没有 Bearer 项：握手被拒。
  5. `Bearer.` 后是无法 base64url 解码的内容：握手被拒。
  6. 不带任何凭证：握手被拒。
  7. 撤销联动与收尾：以同一令牌调用 `POST /auth/logout`，带回登录响应的 Set-Cookie 并带 `Origin: http://localhost:5173`（登出会校验带 Cookie 请求的来源，没有 Origin 与 Referer 的请求被拒），用例 1 的连接在 10 秒内被服务端关闭。这一步同时使探针令牌失效。

  脚本只发起握手、一次“全部已读”与一次登出，不创建、不删除业务数据，全部只作用于隔离实例上的测试账号。
- [x] Add: `apps/web/playwright.websocket.config.ts`——真实后端的浏览器回归配置：`testMatch` 只匹配 `websocket-reconnect.spec.ts`，`use.baseURL` 为 `http://localhost:5173`，`webServer` 以 `pnpm exec vite --host localhost --port 5173 --strictPort` 启动并把 `VITE_API_BASE_URL` 指向断线注入代理 `http://127.0.0.1:18123`，`reuseExistingServer` 为 `false`，浏览器取 `WDATA_E2E_BROWSER`，trace 与 video 关闭（避免把带凭证的请求头写进产物），reporter 只用 list。
- [x] Fix: `apps/web/playwright.config.ts` 的 smoke 项目增加对新用例的 `testIgnore`（它只忽略 setup 文件，否则会收进新用例）；`apps/web/e2e/tsconfig.json` 的 include 增加 `../playwright.websocket.config.ts`。
- [x] Add: `apps/web/e2e/websocket-reconnect.spec.ts`——测试内启动只监听 `127.0.0.1:18123` 的 TCP 转发代理（Node 的 `net` 模块，转发到 `WDATA_ADMIN_URL` 的主机与端口，登记全部活动连接），以真实账号登录（复用 `loginViaUi`；验证码已在引导阶段关闭），然后按顺序断言：
  1. 第一条消息 WebSocket（路径以 `/api/websocket` 结尾，忽略 Vite HMR 的连接）的 URL 查询串为空；
  2. 从页面存储取出访问令牌（键 `continew.access-token`）与租户 ID（键 `continew.tenant-id`），以它们经 `PATCH /user/message/readAll` 触发一次推送，第一条连接在 10 秒内收到文本帧；
  3. 代理销毁全部活动连接（模拟网络中断）后，15 秒内出现第二条消息 WebSocket，其 URL 查询串同样为空；
  4. 再次触发推送，第二条连接在 10 秒内收到文本帧；
  5. 全程收集到的消息 WebSocket URL 都不含 `token`。

  `page.on('websocket')` 对失败的握手也会触发，所以“连接成功”一律以收到文本帧为准。访问令牌有效期 1800 秒，回归不依赖会话刷新。测试结束时代理与页面连接全部关闭；不把任何令牌写入文件、报告或跟踪轨迹。
- [x] Decision: 断线用“代理销毁连接”注入，而不是重启 Admin 或在页面里调用 `socket.close()`。理由：重启 Admin 需要探针管理服务端进程，页面内 `close()` 只是客户端主动关闭；代理销毁让浏览器看到的是异常断线，并且覆盖重连后的重新握手。Vite 的代理按请求惰性连接、就绪探测只探根路径，所以“先起 Vite、测试内再起代理”的时序成立。
- [x] Proof: 隔离 Admin 运行期间，在工作树根运行 `handshake-probe`、在 `apps/web` 运行 `browser-reconnect`，均 exit=0。用例 1 的响应协议头与用例 3、4 的拒绝共同证明装配到 Admin 的是覆盖层的处理器与握手服务，而不是库的默认实现。
- [x] Proof: 浏览器回归的日志检查——运行 `browser-reconnect` 时把标准输出与错误输出另存到工作树被忽略的 `_tmp` 目录下的一个文件，运行结束后在其中搜索 `token=` 与 `Bearer.`，命中数都必须是 0（旧实现下开发代理的连接失败日志会打印带令牌的连接地址）。
- [x] Add: 测试记录 `docs/testing/{年}/{月}-{日}.md`（按记录当日命名，目录不存在则创建）：日期、环境（隔离容器、JDK 21、浏览器版本）、各场景预期与观察到的行为、用例级输出摘要、测试数量、日志检查结果、两条既有套件的运行结果，以及是否需要后续跟进。不含任何令牌、口令、内网地址或本机专用路径。`docs/testing/` 是首次创建的按需目录：同一次变更里在 `docs/index.md` 的 Directory Roles 中补上它的角色，并把 `docs/context/project-context.md` 的 Optional Layers 里 `docs/testing/` 勾选为在用（`docs/guides/doc-organization.md`）。
- [x] Proof: 收尾——握手探针已使自己的令牌失效；停止 Admin 进程与两个测试容器（`docker stop`，保留数据卷），不触碰其他容器；工作树里只剩交付文件。

Exit Criteria:

- [x] 两个探针在隔离 Admin 上全部通过，输出可逐项核对；日志检查命中数为 0；脚本不含写死的凭据、内网地址或本机专用路径，不依赖真实后端以外的服务。
- [x] 探针运行产物（Playwright 的报告、产物与认证态目录）落在 `apps/web/.gitignore` 已忽略的目录，不进入交付。
- [x] No owner-doc update required for this phase（探针用法与 Admin 引导步骤在 Phase 4 写入运行指南）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

## Phase 4 — 文档、路线图与日志

Targets: `docs/design/continew-foundation.md`, `docs/design/feature-inventory.md`, `docs/design/app-overview.md`, `docs/design/project-management.md`, `docs/architecture/module-boundaries.md`, `docs/context/codebase-map.md`, `docs/guides/runtime-environment.md`, `docs/context/project-context.md`, `AGENTS.md`, `THIRD_PARTY_NOTICES.md`, `docs/roadmaps/qdata-migration-roadmap.md`, `docs/logs/2026/`（路线图专用日志，按写入当日命名）, `docs/logs/index.md`, `docs/bugs/01-message-websocket-token-in-url.md`
Skill: `none`

规范性文档一律用现在时描述当前基线，不写变更经过（`docs/guides/doc-organization.md`）。被引用检查扫描的文档里，反引号内的路径必须真实存在。

- [x] Add: `docs/design/continew-foundation.md` 新增“消息实时连接握手”一节：握手契约四条；覆盖层新增的类及它依赖的两个 `@ConditionalOnMissingBean`；日志方面的两条约束（`org.springframework.web.socket` 不开 TRACE，网关、容器与开发代理不记录 `Sec-WebSocket-Protocol` 请求头）与会话握手请求头保留该项的事实；线上契约的设计来源（ContiNew Starter 提交 `e3e04c4c`，LGPL-3.0，独立实现）；`?token=` 通道已关闭，没有其他客户端需要兼容；验证边界——登出关闭已认证连接只在单节点上验证过，多节点下的撤销联动与周期校验由部署验证覆盖（路线图 M1-WI4）。
- [x] Fix: `docs/design/feature-inventory.md` 的“消息实时连接”一行改为“已支持”，说明列去掉“连接 URL 携带访问令牌”的限制描述，改为指向握手契约所在的 owner doc 一节、握手探针与浏览器回归。
- [x] Fix: `docs/architecture/module-boundaries.md`——“Application Shells”里覆盖层的职责补上消息 WebSocket 握手认证与处理器；“Test Ownership”补上覆盖层测试的位置（重放后在 Admin 的 continew-server 模块内运行）与真实后端的浏览器回归配置。
- [x] Fix: `docs/context/codebase-map.md`——“Admin integration”一行补上握手覆盖类与其测试；“Config”一行补上 `apps/web/playwright.websocket.config.ts`；“Scripts & experiments”一行补上 `scripts/verify-websocket-handshake.mjs`；“Tests”一行补上覆盖层测试与真实后端的浏览器回归；“Large Or Fragile Files”新增一行列出覆盖层的握手凭证类（风险：错误改动会让未认证连接通过或使凭证进入日志；做法：保持覆盖层单元测试与握手探针覆盖）；核对“修改 Admin 集成”路由仍然准确；被修改行的 `Last Verified` 更新为实际核实日期。
- [x] Fix: `docs/guides/runtime-environment.md`——Admin 一节改为与实测一致：构建门禁需要 JDK 21 及以上（Checkstyle 依赖 Java 21 字节码；产物仍是 Java 17 字节码），一轮 `-Pfat-jar verify` 同时完成测试与打包；给出可运行包的路径与启动命令、完整的启动环境变量（`ACCESS_TOKEN_JWT_SECRET` 与 `REFRESH_TOKEN_SECRET` 只在非 dev 配置下必须提供）；新增“隔离实例上运行握手探针”小节：关闭登录验证码的两步顺序、探针与浏览器回归的用法、环境变量与端口约定。`/services/wdata-server` 仍以 JDK 17 构建与运行，这一区别写明。
- [x] Fix: `docs/context/project-context.md`——“工具链注意事项”补上 Admin 构建门禁需要 JDK 21 及以上；“Typecheck / compile check”一行补上 `pnpm e2e:typecheck`；“E2E / integration tests”一行补上两条新命令及其运行前提（隔离 Admin 在运行）。
- [x] Fix: `AGENTS.md`——Verification Baseline 里 Toolchain 一句改为：`services/wdata-server` 的后端命令需要 JDK 17 及以上，构建 Admin 身份服务（其 Checkstyle 门禁）需要 JDK 21 及以上；文件的英文标题与英文正文保持不变，其余不动。
- [x] Fix: `THIRD_PARTY_NOTICES.md`——ContiNew Starter 一条补充：Admin 覆盖层的消息 WebSocket 握手凭证通道是对 ContiNew Starter 提交 `e3e04c4c` 所设计线上契约的独立实现（LGPL-3.0），覆盖层的类注释保留来源声明。
- [x] Fix: `docs/roadmaps/qdata-migration-roadmap.md`——WI3 一行的行尾元数据补上证据指针，指向写入闭环 `Verification:` 条目的路线图日志文件（勾选由协调者在闭环接受后进行，本阶段不改复选框）；`## Current Baseline` 的“已知未修复”一条去掉“消息 WebSocket 在 URL 中携带访问令牌（WI3）”。
- [x] Add: 路线图专用日志（`docs/logs/{年}/{月}-{日}-qdata-migration.md`，按写入当日命名；所有者决定两条已在 12-05 的文件里）追加 `AI decision:` 条目（Phase 1 与 Phase 3 各 Decision 中执行时确认的取舍，理由一行一条）与一条 `Verification:` 状态行（八个验证键的退出码，明细指向本计划与测试记录）；`docs/logs/index.md` 为每个新日志文件各增加一行。计划与测试记录里已有的执行细节不重复抄进日志（`docs/guides/log-writing.md`）。
- [x] Proof: 运行 `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个验证键，均 exit=0。`doc-garbled` 的证据按 `docs/lessons/01-garbled-check-exit-zero-is-not-proof.md` 核对两点并写进测试记录：输出里的扫描文件数覆盖本次变更的全部文档；命令之后 `git diff --cached --name-only` 为空（真实索引未被触碰）。乱码门槛若对合法文本误报，按同一份经验记录的约定改写文本，不绕过。

以下七个条目是闭环审计第 1 轮拒绝后的返修（审计发现：两份计划原未覆盖的 owner doc 仍把“令牌在 URL 中”写成当前基线；验证基线的单测计数陈旧；探针的一个可选环境变量没有记录；bug note 两处格式偏离；路线图“已实现”汇总行缺 WI3）。返修只改文档，不改代码与脚本。

- [x] Fix: （返修）`docs/design/app-overview.md`——“集成点”的“消息实时连接”一条改为当前基线：访问令牌经子协议传递，连接 URL 不携带凭证；指向 `docs/design/continew-foundation.md` 的“消息实时连接握手”一节；去掉“属已知限制”。
- [x] Fix: （返修）`docs/design/project-management.md`——“与 qData 的已知差异及未完成项”第 7 条改写为当前事实：访问令牌经子协议传递、`?token=` 通道已关闭；握手认证、单节点上的撤销联动与断线恢复已由握手探针与浏览器回归验证；多节点下的撤销联动归路线图 M1-WI4。该条里“开发代理曾记录 WebSocket EPIPE”一句删除：它是一次性的历史观察，已记录在 `docs/logs/2026/12-03.md`，成因无人调查，本轮回归与审计复跑的输出里都没有再出现，不作为当前基线保留。
- [x] Fix: （返修）`docs/context/project-context.md`——“Unit tests” 一行的前端计数改为 19 个文件 192 项。
- [x] Fix: （返修）`docs/guides/runtime-environment.md`——探针小节写明握手探针的可选环境变量 `WDATA_ADMIN_ALLOWED_ORIGIN`（覆盖探针全部请求携带的 Origin，默认 `http://localhost:5173`）。
- [x] Fix: （返修）`docs/bugs/01-message-websocket-token-in-url.md`——按 `docs/guides/bug-fix-writing.md`：“Affected Artifacts”用路径加行号的形式；“Notes For Future Refactors”合并为至多 3 条。
- [x] Fix: （返修）`docs/roadmaps/qdata-migration-roadmap.md`——`## Current Baseline` 的“已实现”一条补上 WI3，并写明 WI3 经 AGE 闭环（独立评审、独立执行与闭环审计），其之前的勾选项依据日志与 Git 提交、未经 AGE 闭环审计；复选框不动。
- [x] Proof: （返修）以上修订之后重跑 `doc-timeliness`、`doc-references`、`doc-garbled`、`roadmap-structure` 四个验证键，均 exit=0。协调者随后对更新后的交付清单重新快照；八个验证键在新载荷上的复跑结果记录在 `## Verification` 最后一组 `pass` 行。

Exit Criteria:

- [x] owner doc 以现在时写明握手契约与日志约束，功能清单的状态为“已支持”，代码地图与运行指南能让新会话找到握手覆盖类、测试、探针，并能只凭指南完成 Admin 的构建、启动与验证码关闭。
- [x] 路线图 WI3 行带有证据指针，Current Baseline 不再把它列为未修复；复选框仍为未勾选。
- [x] `docs/logs/` updated（路线图专用日志与索引）。
- [x] 记录评估已给出结论与理由并写进日志的闭环条目：是否需要 `docs/bugs/` 的 bug note、是否需要 `docs/lessons/` 的 lesson（`docs/guides/plan-authoring-and-execution.md` When Closing 第 8 条）；“不写”必须是考虑后的结论。

## Execution

- Executor: s-wi3-exec-01

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-r1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-1-419c0e82 to s-wi3-review-01
- 2026-12-05：iteration 1，共识 fail #review-r1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-1-419c0e82
  独立评审（只读）结论 needs revision：P0 一项——隔离 Admin 的引导不自足（登录验证码确定性开启且需先改库再删 Redis 键、取令牌途径与可运行产物的命令缺失）；P1 两项——受保护区域要求的日志检查缺失且“不回移 AuthHandshakeHandler”没有残余风险陈述、admin-verify 的证据没有绑定到仓库内的覆盖层；P2 七项——Spring 版本断言与 POM 链不符、`RefreshTokenCodec.issue` 生成的是刷新令牌、处理器 Bean 的声明返回类型约束缺失且装配正确性没有单元级证明、回归来源不在刷新 Cookie 白名单内、新 e2e 文件不在任何类型检查之内且会被默认配置误收、doc-garbled 的证据未落实经验记录的两条核对且路线图新指针不在引用检查范围内、重定基线后移除覆盖层会让 `?token=` 通道重新打开；P3 若干。
  协调者修订：引导步骤写成确定流程（JDK 21、`-Pfat-jar verify` 产出可运行包、关闭验证码的两步顺序、账号来源、探针自行登录并在收尾登出）；补日志检查与残余风险；写明重放回路与逐目录比对；更正 Spring 版本与测试策略；补返回类型约束与上下文装配断言；回归改用白名单内的 `localhost:5173`；e2e 类型检查纳入 web-check 并排除默认套件误收；引用检查纳入路线图；拆分移除条件；固定纯函数模块路径；补各阶段的无更新声明；新增撤销联动用例。协调者另行核实并写入：Admin 构建门禁在 JDK 17 下失败、JDK 21 下 617 项测试通过的实测结果。
- dispatch review #review-r1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-2-fdea1804 to s-wi3-review-01
- 2026-12-05：iteration 2，共识 passes draft review #review-r1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-2-fdea1804
  独立评审（只读，同一评审者）结论 passes draft review：无 P0、P1，第 1 轮的 F1–F10 与各项 P3 均判定为已解决。P2 六项——可运行包应为 `continew-admin.jar`；探针用例 7 的登出需带 `Origin` 或不带 Cookie；新建 `docs/testing/` 须同步 `docs/index.md` 与可选层勾选；多节点撤销的重开事件需落到 owner doc；`pnpm e2e:typecheck` 基线须实测记录；Redis 库 3 的无键检查只在首次创建时做。P3 若干——dev 配置内置开发密钥、令牌有效期表述、公钥需包成 PEM、租户 ID 为数字 0、比对范围的准确描述、装配断言的说明、来源声明的位置、显式使用 JDK 21、`AGENTS.md` 的 JDK 说明。
  协调者在记录本回执后按评审意见直接修订：以上各项全部写入计划；`pnpm e2e:typecheck` 基线经协调者在未改动的工作树实测 exit=0。评审确认的残余风险：撤销广播与周期校验只在单节点上证明；日志检查只能证明默认日志级别下凭证不进日志；Admin 构建与运行依赖本机 JDK 21。

## Verification

- payload a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8 base=efc93c6d11097b887213d37d6cd98df79df5f3a3 paths=["AGENTS.md","THIRD_PARTY_NOTICES.md","apps/web/e2e/tsconfig.json","apps/web/e2e/websocket-reconnect.spec.ts","apps/web/playwright.config.ts","apps/web/playwright.websocket.config.ts","apps/web/src/layouts/message-effects.tsx","apps/web/src/lib/message-socket.ts","apps/web/tests/message-socket.test.ts","docs/architecture/module-boundaries.md","docs/bugs/01-message-websocket-token-in-url.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/continew-foundation.md","docs/design/feature-inventory.md","docs/guides/runtime-environment.md","docs/index.md","docs/logs/2026/12-05-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-05.md","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketClientService.java","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketConfiguration.java","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketHandler.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketClientServiceTest.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketConfigurationTest.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketHandlerTest.java","scripts/verify-websocket-handshake.mjs"]
- pass admin-verify final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass handshake-probe final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass browser-reconnect final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass web-check final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass doc-timeliness final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass doc-references final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass doc-garbled final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- pass roadmap-structure final-20261205 exit=0 payload=a4564cc531af5e38cbd6f1bd95d1e7495e81d11c4032d78e99abe8846de2eca8
- payload 4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d base=efc93c6d11097b887213d37d6cd98df79df5f3a3 paths=["AGENTS.md","THIRD_PARTY_NOTICES.md","apps/web/e2e/tsconfig.json","apps/web/e2e/websocket-reconnect.spec.ts","apps/web/playwright.config.ts","apps/web/playwright.websocket.config.ts","apps/web/src/layouts/message-effects.tsx","apps/web/src/lib/message-socket.ts","apps/web/tests/message-socket.test.ts","docs/architecture/module-boundaries.md","docs/bugs/01-message-websocket-token-in-url.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/continew-foundation.md","docs/design/feature-inventory.md","docs/design/project-management.md","docs/guides/runtime-environment.md","docs/index.md","docs/logs/2026/12-05-qdata-migration.md","docs/logs/2026/12-06-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-05-1918-websocket-handshake-credential-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-05.md","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketClientService.java","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketConfiguration.java","integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataWebSocketHandler.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketClientServiceTest.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketConfigurationTest.java","integrations/continew-admin/overlay/continew-server/src/test/java/top/continew/admin/wdata/WdataWebSocketHandlerTest.java","scripts/verify-websocket-handshake.mjs"]
- pass admin-verify final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass handshake-probe final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass browser-reconnect final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass web-check final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass doc-timeliness final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass doc-references final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass doc-garbled final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d
- pass roadmap-structure final-20261206 exit=0 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d

## Closure

- dispatch audit #audit-a1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-1-bcd6807d to s-wi3-audit-01
- rejected #audit-a1-20261205-2026-12-05-1918-websocket-handshake-credential-plan-1-bcd6807d: needs revision——P1 一项：两份计划原未覆盖的 owner doc（`docs/design/project-management.md`“与 qData 的已知差异及未完成项”第 7 条、`docs/design/app-overview.md`“集成点”的“消息实时连接”一条）仍把“连接 URL 携带访问令牌”写成当前基线，与本次交付矛盾；P2 一项：`docs/context/project-context.md` 的单测计数陈旧（仍写 18 个文件 182 项，实测 19 个文件 192 项）；P3 三项：探针脚本的可选环境变量未记录、bug note 两处格式偏离、路线图“已实现”汇总行缺 WI3。
  审计者区别于评审者与执行者；八个验证键全部独立复跑通过（admin-verify 639 项、握手探针 7/7、浏览器回归 1 项、web-check 与四个文档 / 路线图键），载荷摘要与八行 `pass` 一致，整文件归属干净，凭据扫描无残留，行为与握手契约四条一致，bug note 合规且内容准确。审计中途因模型服务额度中断一次，额度重置后由同一审计者续审，续审前复核工作树、载荷与索引均未变。返修条目见 Phase 4 末尾的七个条目。
- dispatch audit #audit-a1-20261206-2026-12-05-1918-websocket-handshake-credential-plan-2-ca2a64cc to s-wi3-audit-01
- accepted #audit-a1-20261206-2026-12-05-1918-websocket-handshake-credential-plan-2-ca2a64cc: 闭环通过（第 2 轮增量复审，审计者同第 1 轮）——第 1 轮的五项发现全部解决：两份 owner doc（docs/design/app-overview.md、docs/design/project-management.md）已改为当前基线，docs/context/project-context.md 的单测计数改为 19 个文件 192 项，可选环境变量 WDATA_ADMIN_ALLOWED_ORIGIN 已记入运行指南与计划，bug note 改为路径加行号且 Notes 合并为 3 条，路线图“已实现”补上 WI3；代码与脚本 14 个文件同第 1 轮逐字节一致，32 个路径整文件归属干净，凭据扫描无残留；八个验证键在当前载荷上全部由审计者独立复跑通过（admin-verify 639 项 0 失败、握手探针 7/7、浏览器回归 1 项、web-check 与四个文档及路线图键），载荷摘要与最后一组验证行一致 payload=4e281a2caa1a850f14d0b1b0483acac71826c8c771a358ece5c6845b2fb5493d ownership=whole-files

## Deferred But Adjudicated

### 上游发布后的重定基线

- Classification: `watch-only residual`
- Why Not Blocking Closure: 覆盖层实现与上游设计同构；上游发布后是否重定基线属于更换固定上游基线（受保护区域，ask-first），时机由所有者决定，不重定基线时覆盖层实现持续有效。
- Successor Required: `no`（重开事件：ContiNew Starter 发布含 `e3e04c4c` 的版本且所有者决定重定基线。届时移除条件分两半：处理器覆盖可以直接移除；握手服务覆盖只有在所有者明确接受上游保留的 `?token=` 回退之后才能移除，否则 URL 通道会重新打开——移除后复跑本计划的探针）

### 撤销广播与周期校验的多节点行为

- Classification: `watch-only residual`
- Why Not Blocking Closure: 本计划只在单节点隔离实例上证明登出会关闭已认证连接（握手探针用例 7）；撤销广播与周期校验在多节点下的行为属于库的实现，由 M1-WI4 的多节点部署验证覆盖。这条边界由 Phase 4 写进 `docs/design/continew-foundation.md` 的握手一节；路线图 WI4 行的文本不在本计划改动，是否在路线图上显式写明由所有者决定。
- Successor Required: `no`（重开事件：M1-WI4 执行时把“登出后其他节点的消息连接被关闭”纳入其验证范围）
