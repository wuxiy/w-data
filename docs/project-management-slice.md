# 项目管理切片

## 范围和事实源

- 身份、用户、租户、菜单及平台角色由 ContiNew Admin 管理；业务服务每次请求向 Admin 验证当前令牌和租户，不把浏览器传来的租户 ID 当成身份凭证。身份服务不可用时拒绝访问。
- 业务数据库保存 qData 对照模型 `att_project`、`att_project_user_rel`，新增 `tenant_id` 和同租户外键；用户 ID 引用 Admin 的身份，不复制用户表。创建项目时自动添加负责人为成员；项目切换仅列启用且当前用户有权访问的项目。负责人姓名和电话取自 Admin，电话按 Admin 数据展示策略脱敏，不写入项目表。
- 前端保留 qData 项目名称、负责人及电话、描述、状态、备注、创建信息和项目切换等主要交互，使用 ContiNew React 组件。平台角色权限之外，普通用户只能访问自己所属项目；超级管理员在当前租户内可管理全部项目。
- 项目内权限由 w-data 独立维护：项目角色包含权限集合，成员通过角色取得项目权限；平台权限决定入口，项目权限决定该项目的具体操作。每个项目创建固定 `gly` 系统角色，负责人自动获得该角色；普通成员默认无项目权限。项目角色接口覆盖角色列表、权限清单、角色增删改和成员角色分配。
- 项目与 DolphinScheduler 的关联由业务库独立记录；项目创建与待关联记录在同一事务中保存。启用 DS 后，后台服务在请求前持久化一次尝试，遇到未知结果只查询对账。项目列表和详情显示关联状态；项目管理员可要求重新核验，操作只查询远端，不再次创建。
- ID 通过接口以字符串传递；状态变更期间暂时禁止同一行的编辑操作，失败时恢复开关状态。项目成员变更和状态变更会刷新项目切换列表。

本切片使用固定基线：qData `5a455b421e07c1ac567930b6e7547e3f4c110e23`；w-continew `d4268bc8f97bb90c98198c86f601b744fb70a6e8`；ContiNew Admin `e9a6c72ab7d98e6b8f530c1253c0b3ed2b63b1a9`，重放 PostgreSQL 驱动补丁（对应 `70b00a7e7eece8ea10a411c007a076a8bae76fba`）和 w-data 其余补丁；Admin 实际使用 ContiNew Starter 3.0.0 / Spring Boot 4.1.1。上游项目不是本目录的子模块；前端复制件和覆盖层需要后续显式同步。基础菜单及全部适配见[底座说明](continew-foundation.md)。

## 准备独立身份服务

准备 Java 17 及以上、Maven、Node 22、pnpm 12.9.1、PostgreSQL、Redis 和一个有权创建对象的 Admin 独立数据库账号。不要把密码写入仓库。以下命令从固定提交生成**新的空目录**，不会改动传入的 Admin 仓库：

```bash
./scripts/prepare-continew-admin.sh \
  /path/to/w-continew/projects/continew-admin \
  /path/to/empty/continew-admin-wdata

cd /path/to/empty/continew-admin-wdata
mvn -pl :continew-server -am -Pfat-jar package
```

启动 Admin 时按其配置提供独立 PostgreSQL、Redis 和相应凭据，并设置：

```text
SPRING_DATASOURCE_URL=jdbc:postgresql://<host>:5432/<admin_db>?stringtype=unspecified
SPRING_DATASOURCE_DRIVER_CLASS_NAME=org.postgresql.Driver
SPRING_DATASOURCE_USERNAME=<admin_db_user>
DB_PWD=<从安全渠道注入>
REDIS_HOST=<host>
REDIS_PORT=6379
REDIS_PWD=<从安全渠道注入>
SPRING_LIQUIBASE_CHANGE_LOG=classpath:/db/changelog/db.changelog-wdata-postgresql.yaml
SERVER_ADDRESS=127.0.0.1
```

覆盖层的 PostgreSQL 入口包含上游 PostgreSQL 脚本、项目菜单种子和旧调度菜单停用变更；准备脚本还会设置 PostgreSQL 方言和分页类型。固定 ID 与现有自定义菜单冲突时迁移会失败，应先解决冲突，不要覆盖已有菜单。首次部署后，通过 Admin 的角色菜单管理为需要的角色授权项目菜单与按钮权限；新的权限不会自动授给普通角色。Admin 必须启用租户隔离，覆盖层对缺失租户、令牌租户与会话租户不一致的请求拒绝服务。

## 业务服务和工作台

预先创建独立业务 schema 与拥有该 schema 的业务账号，确保其不具备读取 Admin 用户表的权限。也可以为业务服务使用独立数据库。启动业务服务时设置：

```text
WDATA_DB_URL=jdbc:postgresql://<host>:5432/<business_db>?currentSchema=wdata
WDATA_DB_USER=<business_db_user>
WDATA_DB_PASSWORD=<从安全渠道注入>
WDATA_IDENTITY_BASE_URL=http://127.0.0.1:8000
WDATA_PORT=8100
WDATA_BIND_ADDRESS=127.0.0.1
```

业务服务默认只监听回环地址；跨容器或跨主机部署需按网络设计设置监听地址，并使用经过验证的 TLS 和可信服务地址。业务服务启动时由自己的 Liquibase 维护业务表；Admin 使用自己的迁移。构建及启动：

```bash
cd services/wdata-server
mvn verify
java -jar target/wdata-server-0.1.0-SNAPSHOT.jar
```

前端复制件的开发代理把 `/api/wdata/` 转发业务服务，把其他 `/api/` 请求转发 Admin。运行前按需设置 `VITE_WDATA_API_BASE_URL`、`VITE_API_BASE_URL`；生产构建默认使用同源 `/api`，反向代理应保持相同路由，并限制业务服务和身份服务的直接访问。如显式覆盖生产 API 地址，须确认目标属于自己的部署环境。

```bash
cd apps/web
corepack pnpm install --frozen-lockfile
corepack pnpm check
corepack pnpm dev
```

项目状态失败回退的隔离浏览器回归测试为 `corepack pnpm e2e:project`；浏览器按 Playwright 配置提供。PostgreSQL 集成测试只在设置 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD` 后运行；测试库必须是已经执行本项目迁移的隔离库。未设置时该测试会跳过。

## DolphinScheduler 项目关联

DS 默认关闭；启用前配置 `WDATA_DS_ENABLED=true`、`WDATA_DS_BASE_URL`（例如 `http://127.0.0.1:12345/dolphinscheduler`）、`WDATA_DS_TARGET_ID` 和 `WDATA_DS_TOKEN`。令牌只通过运行环境安全注入，所用 DS 身份需要项目创建和查询权限。`TARGET_ID` 是稳定的 DS 实例标识，指向不同 DS 实例时必须使用不同值；不能更换 DS 地址却沿用同一标识。关闭集成时项目仍可创建，关联状态保持“待关联”。

关联状态包括待关联、结果待确认、已关联、关联冲突和历史关联待核验。创建前先将待关联写为结果待确认，再提交远端请求；即使进程在提交前崩溃，后续也只做查询，不根据空结果推断可以重试。DS 名称使用每个本地项目的随机稳定标识，描述保存核对标记；业务项目重命名不会改写 DS 名称。搜索结果需完整分页，再核对精确名称、标记和 DS code；冲突时项目管理员可在处理冲突后点击“重新核验”。标记用于识别资源，不是防止 DS 管理员篡改的认证凭据。

历史项目的 `code` 若已有值，升级时仅标为待核验，不自动认领或创建替代资源。结果待确认、冲突、已关联及历史关联的项目暂不能删除；自动删除远端 DS 项目及历史关联的人工认领流程尚未实现。将来实现任务发布时必须再次验证目标项目的关联和访问权限；当前没有任务发布功能。若创建请求在发出前崩溃，且远端始终无对应项目，该记录会保持待确认，需要人工核实后续处理，系统不会自动重发。

`004-project-admin-audit` 在升级时核验本地负责人是否拥有启用的项目管理员角色。若旧项目缺少相应成员或授权，迁移会停止，需要管理员核实并修复本地业务数据后重试；不会自动给普通成员授权。此校验不能证明 ContiNew 中的用户仍处于启用状态。

## 与 qData 的已知差异及未完成项

1. qData 创建项目时同步创建 DolphinScheduler 项目；当前先保存业务项目，再异步关联 DS，用随机名称和标记替代以业务名称命名。固定初始化种子中未找到 qData 项目角色模板，因此当前显式为每个项目创建 `gly` 项目管理员角色，并记录为与源行为的差异。
2. qData 项目管理列表源码未按成员过滤；此实现要求普通用户同时具备平台及当前项目的 `att:project:query`，只有成员关系但未分配权限时不会显示项目。状态修改使用 `att:project:edit`，比 qData 原状态接口的查询权限更严格。
3. 负责人电话从 Admin 获取并脱敏；项目描述表单限制 500 字，数据库按源模型保留 512 字。列表筛选、表单、详情和状态已对照固定源码；尚未启动 qData 参考环境逐角色比较完整 UX，导入、导出和其他平台菜单尚未迁移。
4. Admin 的租户与用户上下文包含用户级会话缓存。覆盖层要求会话租户与令牌租户一致；同一用户跨租户并发登录导致上下文不一致时会拒绝请求，尚未完成跨租户并发和多节点缓存一致性验证。
5. 当前复制的 ContiNew 工作台仍包含上游页面及默认站点配置；显示这些页面不代表 qData 对应能力已迁移。DS 当前仅接入项目关联；SeaTunnel / Doris / AgentScope 尚未接入。
6. 锁等待后重新检查的是本地项目成员和角色权限；平台权限快照在请求进入时读取。锁等待期间撤销平台权限的即时生效、多节点身份缓存一致性，以及 ContiNew 禁用用户后最后一名有效管理员的保护尚未验证。
7. 工作台消息 WebSocket 当前将访问令牌放在 URL 查询参数中；真实浏览器连接失败时控制台可能显示该 URL。对外部署前需改造握手认证并验证断线恢复；开发代理曾记录 WebSocket EPIPE，本轮未验证消息实时连接。

## 验证记录（2026-12-02）

- 从固定 Admin 提交重放驱动补丁和覆盖层；隔离副本的 `mvn -pl :continew-server -am verify` 通过 614 项测试，未包含独立的 `continew-tests` 模块，也未验证其容器化集成测试。重放构建以独立账号启动新 Admin 数据库，并完成登录、菜单和新业务 schema 的项目创建链路。
- w-data 后端 `mvn verify` 通过，3 项测试包括身份服务失败、权限撤销和 PostgreSQL 成员/租户隔离；另以专用数据库账号和独立 `wdata_slice` schema 运行 PostgreSQL 测试，确认该账号不能读取 Admin 用户表。
- 在隔离测试服务器上使用独立 PostgreSQL 18.4、Redis 容器和本机测试进程；真实 Admin 会话测试通过项目成员移除、跨项目拒绝、在线撤权、退出后令牌失效，以及两个已存在租户之间的访问拒绝。该环境为合成数据，不代表生产部署验收。
- 验证结束后隔离测试容器与本机服务已停止；测试 PostgreSQL 数据卷、服务器隔离目录和本地验证截图保留。原有 13 个运行容器名称未变，未据此推断其应用健康状态。
- 工作台 `pnpm check`：格式、lint、类型、16 个测试文件中的 179 项测试及构建通过；项目状态失败回退有独立 Playwright 回归。真实浏览器登录后验证创建、负责人电话联动、详情、状态、编辑、成员增删、切换和删除；390px 窄屏下可见项目切换和用户菜单，宽表格可横向滚动。Browser 插件不可用，验证使用本机 Chrome 和 Playwright。
- 浏览器截图：[项目列表](verification/project-management-synthetic.png)、[成员管理](verification/project-members-synthetic.png)。截图均为隔离环境的合成测试数据，保留了 ContiNew 的默认站点外观。

## 项目角色验证记录（2026-12-03）

- `002-project-roles` 在独立 PostgreSQL 18.4 schema `wdata_role_p1_20261202` 中执行成功；权限清单 12 项，两个合成旧项目分别创建 `gly` 系统角色，原项目负责人获得管理员授权，普通成员保留成员关系但未自动获得权限。
- w-data 服务 `mvn verify` 在同一隔离库上通过 7 项测试：身份客户端 2 项、原项目隔离 1 项、项目角色 4 项。角色测试覆盖项目与平台双重授权、跨租户/跨项目拒绝、越权授予权限、成员移除清理、项目负责人保护、项目角色撤销后等待锁再复检，以及角色初始化失败回滚；未覆盖并发撤销多个管理员或身份停用。
- 前端 `pnpm check` 通过 17 个测试文件的 181 项测试及构建；新增项目角色表单 Playwright 回归覆盖默认排序、权限选择和保存请求，项目状态失败回退回归继续通过。
- 本轮浏览器验证使用系统 Chrome 和模拟接口数据，验证表单与交互流，不代表真实登录环境下的角色管理全流程；尚未完成 qData 参考环境逐角色 UX 对照。
- 后续补充隔离 Admin 的真实登录验证：角色菜单迁移成功，管理员在 Chrome 中创建项目角色、为项目负责人分配并撤销角色，最后删除角色和项目；页面无未捕获的 JavaScript 错误。单独创建的普通成员通过真实接口验证分配前 403、分配后可读、未加入项目 404、撤销后 403，合成身份及项目已清理。该测试不代表普通成员的完整浏览器操作或 qData 参考环境对照。

## DS 项目关联 PoC（2026-12-02）

- 留存了[项目 API 临时快照](../experiments/ds-zeta-observability/wdata-ds-project-poc-evidence.json)与[超时快照](../experiments/ds-zeta-observability/wdata-ds-project-poc-timeout-evidence.json)，记录了创建、查询、重复请求与并发结果。原执行脚本未保留，这些快照不单独作为可复现验收依据；2026-12-03 已在新的隔离实例重新验证关键链路。
- 设计结论：正式实现必须先落库登记待同步或结果未知，再发起远端创建；成功后保存 DS code 并建立唯一关联。超时、断连或未知错误时禁止重试创建，改为用稳定业务标识查询并核对描述标记；查询不唯一或无法确认时保持未知状态并阻止发布调度任务。不要直接写 DS 内部表。

## DS 项目关联实现验证（2026-12-03）

- 后端完整 `mvn verify` 通过 24 项测试，包含真实 PostgreSQL 18.4 和独立 DS 3.4.3；覆盖角色委派、查询权限、跨项目隔离、并发认领、删除保护、失败重查、重复远端 code、陈旧响应和迁移审计。DS 不可用时未发送的请求保持待关联。
- 真实 DS 接口验证正常创建、并发同名请求及响应丢失后的查询恢复；8 次并发创建返回 1 次成功和 7 次错误，DS 中仅有 1 项匹配。另用本机故障代理在远端创建成功后丢弃响应，实际重启 w-data 进程，状态从待确认恢复为已关联。代理记录 1 次远端创建，DS 查询确认 1 项精确匹配且 code 一致。[实验环境、脚本和证据](../experiments/ds-project-link/README.md)
- 前端 `pnpm check` 通过 181 项测试及构建；Chrome / Playwright 3 项回归通过，覆盖调度状态、删除保护、重新核验和角色表单校验。浏览器测试使用模拟接口，并非真实身份全链路验收。
- 未验证实际网络分区、跨节点竞争和远端项目删除；项目发布任务尚未实现，也不能将本次项目关联测试当作 SeaTunnel 或 Doris 集成验收。

参考和授权边界见[第三方声明](../THIRD_PARTY_NOTICES.md)。
