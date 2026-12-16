---
status: active
mission: qdata-migration
work-item: M3-WI15
verify: [backend, browser, ledger, docs]
---

# 2026-12-16-2311-project-admin-protection-verification-plan M3-WI15 并发撤销管理员、用户停用后的管理员保护与计数修复

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M3-WI15；`docs/design/project-management.md`；`docs/design/roles-and-permissions.md`；所有者 2026-12-16 的两项决定（`docs/logs/2026/12-16-qdata-migration.md`）与 2026-12-17 的两项确认（`docs/logs/2026/12-17-qdata-migration.md`）。
> Related: M1-WI4（多节点身份缓存一致性与多节点下的撤销联动，所有者 2026-12-16 决定由本项并入）；M3-WI14（qData 参考环境逐角色 UX 对照）；M3-WI35（`project` 与 `scheduler` 解耦，先于本计划单独交付；它改变 `ProjectService` 与 `ProjectAccess` 的构造函数）。

## Current Baseline

- 本节的行号以 `7d97c37` 为准；执行中文件改动后行号会漂移，以所述位置的内容为准。各项量化与全称陈述均附核对命令（2026-12-16 复核）。
- 所有者决定（2026-12-16，原话「WI15：多节点并入 WI4，①②现在做」）：多节点身份缓存一致性验证并入 M1-WI4；WI15 收窄为两项——① 并发撤销多名管理员，② ContiNew 用户停用后的最后管理员保护——并现在执行。
- 所有者补充决定（2026-12-16，原话「缺口确认后直接修」）：实测确认下文「缺口」一段所说的情形后，在本计划内直接修复，不另立工作项。修复改变权限判定行为，属于受保护区域「项目角色与权限」（`plan-first`）：设计见下方「修复设计」一节，经独立评审后实施；策略表要求的证据是 owner doc、后端权限回归与真实 Admin 会话验证。
- 所有者确认（2026-12-17，答复协调者在激活前提出的两项确认，原话「1. 不加」「2. 接受」，记录在 `docs/logs/2026/12-17-qdata-migration.md`）：不把「分配成员角色」与「移除成员」加进 Admin 覆盖层身份查询的目录权限名单，这条限制写成所有者文档里的前置条件；接受「身份服务不可达时失败闭合」这个分支只有 PostgreSQL 用例、没有真实栈证据的验证范围。两项确认都只对本计划有效。
- 路线图位置：`grep -c -E '^- \[[ x]\] WI[0-9]+' docs/roadmaps/qdata-migration-roadmap.md` 为 53，勾选 23、未勾选 30。WI15 在 M3 块第 44 行，行尾标注所有者 2026-12-16 的两项决定。
- 保护规则的实现都在 `services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java`，两条写路径：撤销成员角色走 `assign`（`:172-209`），移除成员走 `ProjectService.removeMember`（`ProjectService.java:207-222`）调用 `beforeRemoveMember`（`:212-231`）。规则与文案：
  - `assign`：管理员身份有无发生变化且操作者不是项目管理员，403「只有项目管理员可调整管理员角色」（`:187-189`）；撤掉负责人的管理员角色，409「项目负责人必须保留管理员角色」（`:190-193`）；撤管理员且管理员数不大于 1，409「至少保留一名项目管理员」（`:194-196`）。
  - `beforeRemoveMember`：被移除的成员持有系统角色且操作者不是项目管理员，403「只有项目管理员可移除管理员」（`:217-220`）；被移除的成员持有系统角色且管理员数不大于 1，409「至少保留一名项目管理员」（`:221-223`）。
- 「有效管理员」的判定是 `adminCount`（`:288-297`，只有 `:194` 与 `:221` 两个调用点）：`wdata_project_member_role` 连接 `wdata_project_role`（`code='gly'` 且 `status='0'`）再连接 `att_project_user_rel`（`valid_flag='1'` 且 `del_flag='0'`），只看本地的成员与角色，不关联 Admin 的用户状态；主代码里引用 `sys_user` 的行数是 0（`grep -rn sys_user services/wdata-server/src/main/java`）。
- 计数分支的可达性：负责人始终保留 `gly`（`assign` 的负责人规则；`initialize` 在 `:34-44` 给新项目的负责人 `gly`，`ensureManager` 在 `:46-58`；会减少管理员数的写入只有 `assign` 与 `beforeRemoveMember` 的删除、`removeMember` 的软删与角色的停用或删除，各处都有守卫）。所以在数据一致时，持有 `gly` 的非负责人成员被撤销时管理员数至少是 2，「至少保留一名项目管理员」只在负责人自己的管理员身份缺失（存量或不一致数据）时可达。
- 加锁：两条写路径都先取项目行锁再读写——`assign` 的第一条语句是 `access.require(..., lock=true)`（`:174`），`removeMember` 同样（`ProjectService.java:210`），锁语句是 `FOR UPDATE OF p`（`ProjectAccess.java:40-41`）；没有配置隔离级别（PostgreSQL 默认 READ COMMITTED）；项目相关的表没有版本列（`version` 只在 `da_datasource`，`005-datasource.sql:15`）。所以并发的两次撤销在项目行锁上串行化，后到者取锁后的每条语句都取新快照。
- 超级管理员的判定看 `Principal` 的第 4 个分量 `superAdmin`（`IdentityClient.java:96-97`）：`ProjectAccess.require`、`grants`、`isProjectAdmin`、`requireDelegable` 用的是这个分量；权限集里的 `*:*:*` 只在 `Principal.require` 与 `requireDelegable` 的平台那一半起作用。测试先例的 `principal(...)` 把这个分量写死为 false（`ProjectRolePostgresTest.java:267-269`）。
- 测试现状：计数分支的两个 409 没有任何用例走到（`grep -rn "至少保留一名项目管理员" services/wdata-server/src/test` 为 0 行）。现有的 409 断言命中的是别的规则：`ProjectRolePostgresTest.java:96` 是角色删除的「角色已分配成员，不能删除」（`ProjectRoleService.java:165-167`），`:104` 是 `assign` 的负责人规则，`ProjectPostgresTest.java:81-82` 是 `removeMember` 自己的「不能移除项目负责人」（`ProjectService.java:211-213`）。并发先例是 `ProjectRolePostgresTest.java:132-174`：两个 `CountDownLatch`，线程甲在事务里改完持锁不放，主线程轮询 `pg_stat_activity` 的 `wait_event_type='Lock'` 到锁等待后放行；连接串追加的 `ApplicationName=wdata-role-concurrency-test` 是轮询识别自己连接的依据。夹具写法在同文件 `:54-77`（环境变量 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`，`DriverManagerDataSource` 加 `TransactionTemplate`，`IdentityClient` 用 mock，服务直接构造，调用包在事务里）。
- `ProjectRoleService` 的构造函数现在是 `(NamedParameterJdbcTemplate, ProjectAccess)`；测试里直接构造它的位置有 8 处（`grep -rln "new ProjectRoleService(" services/wdata-server/src/test/java`）：`project` 包的 `ProjectRolePostgresTest`、`ProjectPostgresTest`、`ProjectCurrentFilterPostgresTest`，`scheduler` 包的 `SchedulerProjectPostgresTest`，`datasource` 包的 `DatasourceServicePostgresTest`、`DatasourceSnapshotPostgresTest`、`DatasourceBatchDeletePostgresTest`、`DatasourceFormContractPostgresTest`。其中 `DatasourceFormContractPostgresTest` 与 `SchedulerProjectPostgresTest` 用的是内联的、没有打桩的 mock。这些测试文件同时会被 WI35 改动构造参数，所以本计划在 WI35 交付之后执行。
- 身份侧：业务服务每个请求都向 Admin 核验令牌（`IdentityFilter.java:22-36` 调 `IdentityClient.verify`，没有缓存）。`IdentityClient.getUser`（`:56-63`，请求封装在 `:65-88`）把 Admin 的「用户不存在或已停用」映射成 400，Admin 返回 401 或 403 时原样映射为「身份或权限已失效」，其余失败是 503；连接超时 3 秒、读超时 5 秒（`:26-29`）。现有的三处调用点是 `ProjectService.create`、`update`、`addMember`，都在取项目行锁之前。Admin 在停用用户时踢出其在线会话（上游重放副本 `_tmp/continew-admin-wi3` 里的 `UserServiceImpl.java:297-300`）；`IdentityClient.java:76-80` 把 Admin 的 401 或 403 原样传出，`IdentityFilter.java:27-33` 写出的响应体是 `IDENTITY_DENIED`。停用后业务服务实际返回的状态码还没有运行验证过。
- 身份查询的目录权限前置条件：`getUser` 调的是 Admin 覆盖层的 `GET /wdata-identity/users/{id}`（`WdataIdentityController.java:100-102`），它先执行 `requireDirectoryPermission`（`:143-153`）——调用者是超级管理员，或平台权限含 `*:*:*` 或 `att:project:list`、`att:project:add`、`att:project:edit`、`att:projectUserRel:list`、`att:projectUserRel:add`、`att:project:project:add` 之一，否则抛 `ResponseStatusException(FORBIDDEN)`；用户不存在或已停用时抛 `ResponseStatusException(NOT_FOUND)`（`:104-106`）。控制器层的 403 不等于调用方看到的形态：Admin 主类带 `@EnableGlobalResponse`（上游重放副本里的 `ContinewAdminApplication.java:59`），starter 3.0.0 的全局异常处理器（`@Order(200)`，带 `@ExceptionHandler(Exception.class)` 全捕）对未被排除的异常按 `default-http-status-code-on-error` 回状态码，Admin 配置为 200（`config/application.yml:149`），响应体是失败信封、`msg`「服务器异常，请联系管理员」（`:159` 关掉了原始异常信息），而 `ResponseStatusException` 既没有类上的 `@ResponseStatus` 也没有登记别名（2026-12-17 对 starter-web 与 starter-core 3.0.0 的字节码核对）。业务侧 `IdentityClient.get`（`:65-88`）只在 HTTP 状态是 401、403（原样映射为「身份或权限已失效」）、404（映射为 400）与其余非 2xx（503）时另作映射，失败信封走 `!response.success()` 分支，对 `users/` 路径抛 400「用户不存在或已停用」——所以按现状，操作者没有目录权限与目标用户已停用在业务服务里是同一个异常，无法区分。端到端的形态尚未实测（用例 26 顺带取证）；修复设计不依赖这一环的结论。
- 项目权限码：`wdata_project_permission` 在全部迁移后共 14 个权限码（`grep -h -o -E "\('(att|da):[a-zA-Z:]+'" services/wdata-server/src/main/resources/db/migration/*.sql | sort -u | wc -l`）。非超级管理员变更成员角色时，`assign` 以被涉及角色的全部权限调用 `requireDelegable`（`ProjectRoleService.java:198-201`），平台权限必须包含这些码，否则 403「不能授予本人不具备的权限」（`ProjectAccess.java:146-155`）。
- Admin 停用用户的接口：`PUT /system/user/{id}`，请求体 `UserReq` 的必填项是 `username`、`nickname`、`gender`、`deptId` 与非空的 `roleIds`，`status` 取 2 表示禁用（1 为启用）；`phone` 带 `@Mobile`、`email` 带 `@Email`，空值放行；修改时不传密码。`GET /system/user/{id}` 返回的 `email` 与 `phone` 是脱敏值（`UserResp.java:82`、`:89` 的 `@JsonMask`），不能原样回写。停用不允许作用于当前用户与内置用户；`roleIds` 与现状不同时另校验 `system:user:update`。删除用户的接口不检查用户状态（`UserServiceImpl.java:308-336`）。真实后端套件对 `/system/user` 现在只有新增、删除与改角色三种调用，停用接口是第一次使用（`grep -n "/system/user" apps/web/e2e/datasource-permissions.spec.ts`）。
- 真实后端套件：`apps/web/e2e/datasource-permissions.spec.ts` 共 21 个用例、1817 行，经隔离运行器的「关联探针加权限套件」模式运行。文件内私有函数 `adminLogin`（`:117`）、`createPlatformRole`（`:139`，按角色代码把新角色编号写进 `state.roleA` 或 `state.roleB`）、`createMemberUser`（`:162`，所有成员用同一个合成手机号）、`createProject`（`:191`，第二个参数是负责人编号）；给成员派项目角色的调用在 `:247-278`。`state.roleA` 的菜单（`:56-69`）含项目列表（`…003`，即 `att:project:list`）与项目查询，不含分配成员角色（`…011`，即 `att:projectUserRel:edit`）、项目角色列表（`…012`）与移除成员（`…010`）；菜单编号与权限的对应见 `/integrations/continew-admin/overlay/continew-server/src/main/resources/db/changelog/wdata/project-menu.sql` 与 `project-role-menu.sql`。数据源台账引用这个文件的行号锚点在 `:1360` 与 `:1462` 两处，所以本计划新增的内容一律追加在文件末尾，既有的行只在原地改。
- 隔离运行器 `/scripts/isolated-doris-stack.mjs` 只放行四种命令（`:243`），并拒绝含 `skipped` 的套件输出；旧的 `/scripts/isolated-stack.sh` 会启动预存容器 `wdata-p2-local-20261204` 与 `wdata-p2-local-redis-20261204`，按隔离规则不得使用。
- 架构规则：`docs/architecture/integration-and-transaction-patterns.md:43` 写「远程调用在数据库事务之外」。
- 后端测试：`bash scripts/isolated-doris-stack.sh --backend` 现为 `mvn verify` 96 项、94 通过、2 项跳过（真实 DolphinScheduler）；WI35 交付后与本计划执行后这个数都会变，以执行时的实测为准。
- 文档现状：`docs/design/project-management.md:32` 写「锁等待期间撤销平台权限的即时生效、多节点身份缓存一致性，以及 ContiNew 禁用用户后最后一名有效管理员的保护尚未验证」，`:30` 写跨租户并发与多节点缓存一致性未验证，`:33` 末句把多节点下的撤销联动归 M1-WI4；`docs/design/roles-and-permissions.md:32` 写「管理员角色只能由项目管理员调整；负责人必须保留管理员角色；每个项目至少保留一名项目管理员」，没有说计数看什么；`docs/design/feature-inventory.md:20-21` 把并发撤权与用户停用的验证指向 M3-WI15；`docs/context/project-context.md:48` 还写着一处过时的「普通成员浏览器 11 项」。
- 缺口（按代码可以预判，必须实测确认）：`adminCount` 不看 Admin 的用户状态。负责人被停用后，另一名管理员卸任或被撤掉时管理员数仍是 2，操作被放行，项目只剩一名被停用的管理员——所有者文档期望的「最后一名有效管理员的保护」在这种情况下不成立。反过来，被停用的管理员自己被移除时，只要另有一名启用的管理员就应当放行。

## Goals

- ① 在真实 PostgreSQL 上有用例：两名管理员并发互相撤销时项目始终保留管理员，后到的请求在锁后重读并得到确定的拒绝；撤销成员角色路径覆盖两种先后顺序，移除成员路径覆盖一种先后顺序。
- 「至少保留一名项目管理员」的两个 409 分支有直接用例。
- ② 在真实 Admin 会话上确认：用户被停用后其令牌随即失效；以及上述缺口确实存在。
- 修复缺口：撤销或移除管理员时，「至少保留一名」只计入 ContiNew 中仍启用的管理员；修复后真实 Admin 会话上的用例证明保护成立（操作者包括超级管理员与非超级管理员的项目管理员），且被停用的管理员仍可被撤掉。

## Non-Goals

- 不改 Admin 覆盖层（包括身份查询的目录权限名单）、`IdentityClient`、`IdentityFilter` 与 `ProjectAccess`；不改负责人的管理员角色规则与操作者规则（403 与「项目负责人必须保留管理员角色」）。
- 不做 `isProjectAdmin`、`schedulerCanRecheck` 对用户状态的处理：被停用的用户令牌已失效，到不了这些判定。
- 不做多节点身份缓存一致性与多节点下的撤销联动（并入 M1-WI4），不做 qData 参考环境逐角色 UX 对照（M3-WI14）。
- 不改隔离运行器，不改既有的 21 个权限套件用例的断言与夹具。

## Task Route

- Type: `verification` 加一处 `app-layer design change`（权限判定）。
- Owner Docs: `docs/design/project-management.md`、`docs/design/roles-and-permissions.md`、`docs/design/feature-inventory.md`、`docs/architecture/integration-and-transaction-patterns.md`；核对 `docs/context/project-context.md`、`docs/context/codebase-map.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护；测试记录按 `docs/guides/testing-writing.md`。
- Skill Selection Basis: `docs/skills/` 只安装了 `common/`，各阶段记 `Skill: none`；写法沿用 `ProjectRolePostgresTest.java` 的并发先例与 `apps/web/e2e/datasource-permissions.spec.ts` 的既有约定；独立评审用 `docs/skills/common/plan-audit-prompt.md` 与 `docs/skills/common/universal-claim-verification-prompt.md`，闭环审计用 `docs/skills/common/closure-audit-prompt.md`。
- 门控：本项触及受保护区域「项目角色与权限」（`plan-first`）。所有者 2026-12-16 已裁定修复意图；设计在「修复设计」一节，经独立评审后实施；策略表要求的证据是 owner doc（Phase 3 先写）、后端权限回归（Phase 1 与 Phase 3 的 PostgreSQL 用例）与真实 Admin 会话验证（Phase 2 与 Phase 3 的套件用例）。唯一没有真实栈证据的分支见「修复设计」里的「验证范围受限」，所有者 2026-12-17 已按经验 05 确认。Admin 覆盖层与其余受保护区域一律不碰。

## 修复设计

改动只在 `ProjectRoleService`：

- 构造函数增加 `IdentityClient` 依赖；`assign` 与 `beforeRemoveMember` 的两个判定点由「管理员数不大于 1」改为「除被操作者之外没有仍然有效的管理员」，文案与状态码不变（409「至少保留一名项目管理员」）。`adminCount` 没有其他调用方，随之删除。
- 「仍然有效的管理员」的判定：先按原来的连接条件列出持有启用的 `gly` 角色、成员关系有效的用户编号，去掉被操作者。列表为空直接返回 409，不查询身份服务。列表不为空时先做下一条的本地前置校验，再对每个编号调用 `IdentityClient.getUser`——抛出 400（用户不存在或已停用）的管理员不计入；其他异常原样抛出，请求失败且不写入任何数据；其余的计入。至少计入一名才放行。
- 判定发生在持有项目行锁之后（位置不变），所以两名管理员并发卸任时后到者看到的是先到者提交后的状态。
- 行为变化有三处：另一名管理员全部被停用或不存在时，卸任、被撤或被移除返回 409；被停用的管理员自己被撤或被移除时不再被计数规则拦住（只要另有一名启用的管理员）；没有目录权限的操作者在还有其他管理员可核验时得到 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」。
- 身份服务在判定途中不可达时请求失败而不是放行（失败闭合）：撤销管理员是低频操作，宁可让调用者重试。
- 代价与对架构规则的偏离：身份调用因此落在持锁段里，这与 `docs/architecture/integration-and-transaction-patterns.md:43`「远程调用在数据库事务之外」不一致（现有的三处 `getUser` 同样在事务内，只是在取项目行锁之前）。这是有意为之——判定必须在锁后才能挡住并发卸任。最坏持锁时长是其他管理员数乘以 8 秒（连接超时 3 秒、读超时 5 秒，不含域名解析）；等待的只是对同一项目取行锁的写请求，读请求不受影响；身份服务不可达时第一个调用就以 503 失败并回滚。架构文档补一句说明这个有界的例外。
- 前置条件（不改覆盖层）：`getUser` 要求操作者是超级管理员，或持有身份查询目录权限名单里的六个权限之一。只持有「分配成员角色」或「移除成员」平台权限、没有任何目录权限的操作者，修复后不能再撤销或移除还有其他管理员可核验的项目管理员——修复前这个操作是放行的。不扩大覆盖层的名单——所有者 2026-12-17 确认不加（原话「1. 不加」）。理由：经界面操作的项目管理员都持有项目列表权限（进项目列表就需要它），实际满足条件；扩大名单会改动受保护的 Admin 覆盖层，并让这两类权限的持有者在数据源的项目选择区块里看到人员搜索（`apps/web/src/lib/api/project.ts` 的 `DIRECTORY_PERMISSIONS` 镜像着这份名单），超出所有者「直接修」的范围。这条取舍登记为残余项（见 `## Deferred But Adjudicated`）。
- 这条前置条件由业务服务在本地校验，不交给身份服务拒绝：其他管理员列表不为空时，`ProjectRoleService` 先用与覆盖层 `requireDirectoryPermission` 相同的判定检查操作者——是超级管理员，或平台权限含 `*:*:*` 或六个权限码之一——不满足就返回 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」，不发身份查询。六个权限码是 `ProjectRoleService` 里包内可见的常量，镜像覆盖层的名单，由一个读源码文本的比对测试守住（先例是前端的 `apps/web/tests/datasource-directory-permissions.test.ts`）。不这么做而依赖身份服务的拒绝，按基线的静态分析会把「查询被拒」显示成 400，被当成「其他管理员都已停用」，操作者得到的是文案失真的 409，失败闭合也说不清原因；本地校验让这类操作者得到明确的状态码与文案，也使「`getUser` 抛 400」只对应目标用户不存在或已停用。已知局限：本地校验用的是本请求开始时取得的权限集，操作者的目录权限恰在请求途中被撤销时会落到后一种误判，结果仍是不写入。
- 验证范围受限（所有者已确认）：「身份服务不可达时失败闭合」这个分支只有 PostgreSQL 用例（mock 抛 503），没有真实栈证据——隔离运行器无法在请求中途让 Admin 不可达。这是唯一没有真实栈证据的分支：操作者没有目录权限的情形不需要故障注入，由本地前置校验拒绝，真实套件用例 26 覆盖。按经验 05，计划不能自行判去这项证据：协调者在激活之前把它与上一条的前置条件处置放在同一条消息里向所有者确认，所有者 2026-12-17 答复「2. 接受」（原话记在 `docs/logs/2026/12-17-qdata-migration.md`）。这项确认只放宽本计划里这一处证据要求，不外推到别的分支或别的工作项。补真实栈证据需要改隔离运行器，属于范围变更，不在本计划里做。

## Infrastructure And Config Prereqs

- 一切数据库、Redis 与 Doris 都由隔离运行器 `/scripts/isolated-doris-stack.mjs`（入口 `/scripts/isolated-doris-stack.sh`）新建一次性容器提供，结束时清理并输出 `WI18 cleanup verified`。不启动、不停止、不修改任何预存容器（`wdata-p2-local-20261204`、`wdata-p2-local-redis-20261204`、`continew-admin-test-app-test-1`、`continew-admin-test-redis-test-1`、`continew-admin-test-mysql-test-1`、`nema-portal`、`everglow-p6-pg`、`everglow-docling`、`teacheros-postgres`），运行前后用 `docker ps -a` 核对它们仍是退出状态。
- `--backend` 模式注入一次性测试库的连接变量后运行 `mvn verify`；非 `--backend` 模式启动隔离 Admin（JDK 21，`_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar`，缺失时按 `/scripts/prepare-continew-admin.sh` 重放构建）与业务服务（JDK 17，`services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar`，由 `--backend` 的构建产生），关闭登录验证码，并要求 5173 端口空闲。各模式串行运行，不并发；`browser` 键必须在同一次代码定稿之后的 `backend` 键之后运行。
- 前置：Docker（OrbStack）运行且本地已有三个镜像；JDK 17 与 JDK 21；仓库根的 Node 命令加 `fnm exec --using=22`，`apps/web` 内一律 `fnm exec --using=22 pnpm …`；浏览器套件需要 `WDATA_E2E_BROWSER` 指向系统 Chrome。
- 账号与口令：隔离栈的账号与口令由运行器在运行时生成并只经环境变量传递；测试用例自己新建的合成用户，其口令在用例运行时生成（先例是 `randomBytes`），只存在于内存里。不写入任何文件；用户名、昵称与联系方式用合成数据，不得使用真实个人信息；工具输出里显示层脱敏的占位值不得写回任何文件。隔离栈的 Doris 合成对象初始化偶尔有瞬态 `ERROR 1105`（清理正常、重跑即过），遇到时如实记进测试记录。
- 索引纪律：全程保持真实 Git 索引为空（不 `git add`）；新建文件以单个换行结束，不得有行尾空白；`apps/web/pnpm-lock.yaml` 若被改写则用 `git checkout -- apps/web/pnpm-lock.yaml` 还原。
- 交付编排：本计划在 M3-WI35 交付之后单独交付，不与 WI35 同批。原因：修复要改 `ProjectRoleService` 的构造函数，会改动 8 个测试文件，而 WI35 也改动同一批文件；交付工具要求一笔提交的路径清单互不相交，同批无法划分。WI35 交付之后工作树里只剩本计划的草稿，按常规流程走（验证键、一次独立闭环审计、一笔提交、推送）。
  - 本计划的路径清单：`services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java`，`services/wdata-server/src/test/java/tech/wdata/` 下改动与新增的测试，`apps/web/e2e/datasource-permissions.spec.ts`，`docs/architecture/integration-and-transaction-patterns.md`，`docs/roadmaps/qdata-migration-roadmap.md`，执行当日的测试记录与日志、届时若仍有未提交改动的 `docs/logs/2026/12-16-qdata-migration.md` 与 `docs/logs/2026/12-17-qdata-migration.md`（它们记着本项的所有者决定与确认；WI35 的日志条目也写在 12-17 的文件里，这两份文件届时是否已随别的提交入库以实际为准，本项只追加自己的条目）、`docs/logs/index.md`，`docs/design/project-management.md`、`docs/design/roles-and-permissions.md`、`docs/design/feature-inventory.md`，`docs/context/project-context.md`、`docs/context/codebase-map.md`，以及本计划。
  - 路线图的勾选时点：取快照之前，协调者先勾选路线图的 WI15 复选框并更新 `## Current Baseline`，再取快照；审计不通过时撤销勾选并重新来过。
- 验证键绑定（仓库根执行；Node 命令加 `fnm exec --using=22`）：

| 键 | 命令 | 通过条件 |
| --- | --- | --- |
| `backend` | `bash scripts/isolated-doris-stack.sh --backend` | exit=0；`mvn verify` 全部通过，只有真实 DolphinScheduler 的 2 项跳过；新增的 PostgreSQL 集成测试真实运行而不是跳过 |
| `browser` | 设置 `WDATA_E2E_BROWSER` 后 `bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` | exit=0；关联探针 9 项与权限套件通过，套件由 21 项增至 26 项 |
| `ledger` | 先核对快照身份：`test "$(git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 rev-parse HEAD)" = 389fd38ba9356273d38a95f09754611a4df77419 && test -z "$(git --no-optional-locks -C /private/tmp/wdata-qdata-v1611 status --porcelain)"`；再 `fnm exec --using=22 env QDATA_SNAPSHOT_DIR=/private/tmp/wdata-qdata-v1611 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`（快照在 `/private/tmp` 下，缺失时按 `docs/references/qdata-1.6.11/README.md` 重建） | exit=0；已提交行的行号锚点 0 漂移（本计划只在权限套件文件末尾追加、既有行只原地改，`:1360` 与 `:1462` 两处锚点不动） |
| `docs` | `fnm exec --using=22 node tools/check-doc-timeliness.mjs && fnm exec --using=22 node tools/check-doc-references.mjs && AGE_ALLOW_LINE_REFS=1 AGE_ACTIVE_DOC_FILES="docs/plans/qdata-migration/2026-12-16-2311-project-admin-protection-verification-plan.md,docs/roadmaps/qdata-migration-roadmap.md" fnm exec --using=22 node tools/check-doc-references.mjs && fnm exec --using=22 node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md`；再以 `_tmp/` 下的临时索引运行 `fnm exec --using=22 node tools/check-docs-garbled.mjs --blocking`（用后删除临时索引） | 全部 exit=0；第二次引用检查覆盖默认扫描根之外的本计划与路线图；乱码检查 0 疑似；真实索引保持为空 |

## Phase 1 — PostgreSQL 上的并发与计数分支用例

Targets: `services/wdata-server/src/test/java/tech/wdata/project/ProjectAdminProtectionPostgresTest.java`（新）
Skill: none

- [x] Add: 新测试类 `ProjectAdminProtectionPostgresTest`，门控 `@EnabledIfEnvironmentVariable(named = "WDATA_TEST_DB_URL", matches = ".+")`。夹具照 `ProjectRolePostgresTest.java:54-77`：连接串追加 `ApplicationName=wdata-admin-protection-test`（轮询只认这个应用名，不与 `wdata-role-concurrency-test` 的连接混淆），`IdentityClient` 用 mock，`ProjectService`、`ProjectAccess`、`ProjectRoleService` 直接构造且构造参数按 WI35 之后的签名；每个用例用自己的租户号并在 `@AfterEach` 清理。
- [x] Add: 管理员身份的主体以 `superAdmin=false` 构造（`isProjectAdmin`、`require` 与 `requireDelegable` 看的都是这个分量，带了 `true` 就走不到 403 分支）；平台权限集取 `wdata_project_permission` 的全部权限码，是为了通过 `Principal.require` 与 `requireDelegable` 的平台那一半；这 14 个码里有六个目录权限码中的三个（`att:project:edit`、`att:projectUserRel:list`、`att:project:project:add`），Phase 3 修复后的本地目录权限校验靠它们通过，精简这个权限集时要保住这三个码。
- [x] Add: 计数分支的两条用例。造数：负责人 11 创建项目，成员 22 被授予 `gly`；再用直接 SQL 删除负责人 11 的 `gly` 成员角色行，使 22 成为唯一持有 `gly` 的成员（模拟负责人管理员身份缺失的存量数据）。(a) 22 自己卸任（以 22 的身份调 `assign` 撤销 22 的全部角色），断言 409 与文案「至少保留一名项目管理员」——操作者必须是 22：负责人 11 此时已没有项目权限，换它来操作会在取项目权限时就被拒，走不到计数分支；(b) 以 `superAdmin=true` 显式构造一个平台超级管理员（不能照抄先例的 `principal(...)`，它把该分量写死为 false，照抄会在成员校验处得到 404）调 `removeMember` 移除 22，断言 409 与同一文案。两条都断言 22 的 `gly` 行仍在。
- [x] Add: 并发互撤用例（撤销成员角色路径，两种先后顺序与两种失败形态）。造数：负责人 11，成员 22 与 33 都持有 `gly`。顺序一：线程甲以 22 的身份在事务里撤销 33 的管理员角色后持锁不放（`CountDownLatch`），主线程确认后提交线程乙以 33 的身份撤销 22 的管理员角色；主线程轮询 `pg_stat_activity` 到锁等待后放行甲。断言甲成功、乙抛 403，库里持有 `gly` 的有效成员恰是 11 与 22。乙的文案分两种形态各测一次：乙只持有 `gly` 时，取锁后的项目权限校验就拒绝它，文案是「没有项目操作权限」；乙另持一个含 `att:projectUserRel:edit` 与 `att:project:role:list` 的自定义角色时，请求走到 `assign` 自己的守卫，文案是「只有项目管理员可调整管理员角色」。顺序二对调甲乙，断言对称（另一方成功，先前的甲抛 403，持有者恰是 11 与 33）。
- [x] Add: 并发互撤用例（移除成员路径，一种先后顺序）。造数同上。甲以 22 的身份移除成员 33 并持锁，乙以 33 的身份移除成员 22；放行后断言乙抛 404 与文案「项目不存在或无权访问」（33 已不是有效成员，取锁后的成员校验拒绝它），持有 `gly` 的有效成员恰是 11 与 22。
- [x] Proof: `backend` 键 exit=0；执行记录写下 `mvn verify` 的总数、新增用例数与跳过数。
- [x] No owner-doc update required for this phase（所有者文档在 Phase 3 与 Phase 4 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

Exit Criteria:

- [x] 两条写路径的计数分支与并发互撤都有用例，`backend` 键通过。

## Phase 2 — 真实 Admin 会话上确认缺口

Targets: `apps/web/e2e/datasource-permissions.spec.ts`（新增内容只在文件末尾追加）、执行当日的测试记录 docs/testing/YYYY/MM-DD.md（同日已有文件则只在末尾追加）
Skill: none

- [x] Add: 文件末尾追加三个文件内私有函数。`userSession(username, password)` 照 `adminLogin`（`:117-137`）的写法用给定账号登录并取用户编号。`createPlainUser(admin, username, password, roleIds)` 照 `createMemberUser`（`:162-189`）的写法创建合成用户，但不填手机号与邮箱（空值放行校验；昵称用合成值）。`disableUser(admin, userId, enabled)` 先 `GET /system/user/{id}` 取回用户，只把 `username`、`nickname`、`gender`、`deptId`、`roleIds`、`description` 原样回填并把 `status` 置为 2（禁用）或 1（启用），再 `PUT /system/user/{id}`；不回填 `phone` 与 `email`（读到的本来就是脱敏值，回填过不了 `@Mobile`，不填则保持原值），不传密码。
- [x] Add: 用例 22「用户停用后的会话」。新建一个普通用户 M（平台角色用 `state.roleA`，口令在用例内运行时生成），以 M 为负责人创建项目 P。M 登录后调 `GET /wdata/projects/{P}` 返回 200（基线）；管理员停用 M；再用 M 的令牌调同一接口，断言被拒绝——状态码以实测为准（按代码推断是 401）并写进执行记录与测试记录——且响应体的 `code` 为 `IDENTITY_DENIED`，并断言带该令牌调 Admin 的 `GET /wdata-identity/me` 也被拒绝。清理：删除项目与用户 M（删除用户的接口不检查状态，不必先恢复启用），清理错误收集后在 `finally` 之后断言（沿用套件的既有约定）。
- [x] Add: 用例 23 的确认形态「负责人被停用后，撤掉另一名管理员的操作不被拒绝」。新建普通用户 M 与以 M 为负责人的项目 P；把套件成员 `state.memberId` 加入 P 并由管理员授予 `gly`（照 `:247-278` 的调用，`gly` 的角色编号从 `GET /wdata/projects/{P}/roles` 里 `code` 为 `gly` 的行取）；管理员停用 M；管理员以空的 `roleIds` 调 `PUT /wdata/projects/{P}/members/{memberId}/roles`，按修复前的现状断言返回 200，并断言 `GET /wdata/projects/{P}/members` 里只有 M 持有 `gly`；随后管理员把 `gly` 重新授予该成员，断言 200。清理：把 M 恢复为启用（幂等）、移除该成员、删除项目、删除用户 M。
- [x] Proof: `browser` 键 exit=0（套件 23 项）；测试记录写明确认运行的时间、命令与输出摘要——观察到的行为（200）与预期的行为（保护成立）。
- [x] Decision: 先确认再修。所有者的决定是「缺口确认后直接修」；确认运行证明缺口在真实 Admin 会话上存在，之后 Phase 3 才改产品代码。若确认运行意外返回 409（缺口不存在），停止并报告，不改产品代码，用例保留为断言保护成立的形态。
- [x] No owner-doc update required for this phase（测试记录在 `docs/testing/`，所有者文档在 Phase 3 与 Phase 4 更新）。
- [x] `docs/logs/` updated — 本阶段不写日志（决策与验证条目在 Phase 4 汇总写入）。

Exit Criteria:

- [x] 停用后令牌失效与缺口都有真实 Admin 会话上的证据，测试记录写明观察与预期；`browser` 键通过。

## Phase 3 — 修复：管理员判定核对 ContiNew 用户状态

Targets: `docs/design/roles-and-permissions.md`、`docs/design/project-management.md`、`docs/architecture/integration-and-transaction-patterns.md`、`services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java`、`services/wdata-server/src/test/java/tech/wdata/` 下构造 `ProjectRoleService` 的 8 个测试、`ProjectAdminProtectionPostgresTest` 与新增的 `DirectoryPermissionMirrorTest`、`apps/web/e2e/datasource-permissions.spec.ts`
Skill: none

- [x] Fix: `docs/design/roles-and-permissions.md` 第 32 行先于代码改为修复后的规则（现在时）：每个项目至少保留一名项目管理员，判定只计入 ContiNew 中仍启用的管理员；被停用的管理员不计入，也不因此不能被撤或被移除；操作者须是超级管理员，或持有 `att:project:list`、`att:project:add`、`att:project:edit`、`att:projectUserRel:list`、`att:projectUserRel:add`、`att:project:project:add` 之一（六个权限码在文档里直接列出），否则在还有其他管理员可核验时由业务服务以 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」拒绝；身份服务不可达时撤销与移除请求失败而不放行。`docs/design/project-management.md` 第 32 行的「ContiNew 禁用用户后最后一名有效管理员的保护尚未验证」改为同一规则的陈述，同一行里「锁等待期间撤销平台权限的即时生效」不在本项范围，保留为未验证。
- [x] Fix: `docs/architecture/integration-and-transaction-patterns.md` 第 43 行补一句：撤销或移除管理员时的有效性判定在持有项目行锁之后调用身份服务，是「远程调用在数据库事务之外」的一个有界例外（最坏持锁时长是其他管理员数乘以 8 秒），原因是这样才能挡住并发卸任。
- [x] Fix: `ProjectRoleService` 按「修复设计」实现：构造函数增加 `IdentityClient`；两个判定点改用「除被操作者之外至少一名仍然有效的管理员」，其他管理员列表不为空时先做操作者的本地目录权限校验（六个权限码的常量与判定方法都是包内可见，不放进 `ProjectAccess`）；`adminCount` 删除。既有的文案、状态码与判定的位置（持有项目行锁之后）不变。
- [x] Add: `services/wdata-server/src/test/java/tech/wdata/project/DirectoryPermissionMirrorTest.java`（新，无门控，不连库）：从 `user.dir` 逐级向上找到含 `integrations/` 的仓库根，读取 `WdataIdentityController.java` 里 `requireDirectoryPermission` 的方法体，取出其中除 `*:*:*` 之外的全部字符串字面量，与 `ProjectRoleService` 的常量做双向集合相等与个数相等的断言——写法照 `apps/web/tests/datasource-directory-permissions.test.ts`。
- [x] Fix: 8 个直接构造 `ProjectRoleService` 的测试文件传入它们已有的 `IdentityClient`（`DatasourceFormContractPostgresTest` 与 `SchedulerProjectPostgresTest` 里内联的 mock 先提成变量），只改构造参数，现有用例的断言一律不改。
- [x] Add: `ProjectAdminProtectionPostgresTest` 补四组用例（用 mock 的 `getUser` 按用户编号返回启用、抛 400「用户不存在或已停用」或抛 503）：(f) 负责人 11 被停用、22 是另一名管理员：22 卸任返回 409「至少保留一名项目管理员」，`gly` 行仍在；11 恢复启用后同一调用成功；(g) 非负责人管理员 33 被停用、负责人 11 启用：负责人移除 33（`removeMember`）成功，另一条用例里负责人撤销 33 的全部角色（`assign`）成功；(h) 身份服务对负责人 11 的查询抛 503：22 卸任抛出同一异常，22 的 `gly` 行仍在——「其他异常原样抛出」这条规则由这一个样本钉住，不为别的状态码单列用例；(i) 操作者没有目录权限：主体 `superAdmin=false`，平台权限只有 `att:projectUserRel:edit`、`att:project:role:list`、`att:projectUserRel:remove`（都不在六个目录权限码里）；造数同并发用例（负责人 11，成员 22 与 33 都持有 `gly`），22 是操作者。22 卸任抛 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」，22 的 `gly` 行仍在；22 移除成员 33（`removeMember`）抛同一个 403，33 的 `gly` 行仍在；两次 mock 的 `getUser` 都没有被调用。再用直接 SQL 删除负责人 11 与成员 33 的 `wdata_project_member_role` 行（前两步都被拒绝、不改任何行；成员关系保留，判定只看角色行），使 22 成为唯一持有者：22 卸任抛 409「至少保留一名项目管理员」——没有其他管理员可核验时不查目录权限，`getUser` 仍未被调用。Phase 1 的计数分支与并发用例在修复后保持通过（并发用例的操作者持有全部 14 个项目权限码，其中的三个目录权限码让本地校验通过；计数用例里没有其他持有者，不发身份调用）。
- [x] Fix: 权限套件文件头注释里的条数在原地由 21 改为 26，并在工作项列表里补上 WI15（原地改，不移动任何锚点）。
- [x] Fix: 权限套件的用例 23 由确认形态改为修复后的形态「负责人被停用后另一名管理员不能卸任」：停用 M 后管理员撤销成员的管理员角色返回 409 与文案「至少保留一名项目管理员」，成员仍持有 `gly`；恢复 M 的启用状态后同一调用返回 200。清理的第一步把 M 恢复为启用（幂等）——用例若在 M 仍被停用时失败，不移除仍持有 `gly` 的成员就删项目会被修复后的规则挡住。
- [x] Add: 权限套件用例 24「被停用的管理员可以被撤销」：以启用的 M 为负责人的项目 P 里，新建用户 A 作为成员并持有 `gly`（不用套件成员，免得清理时在套件中途删掉它）；管理员停用 A 后撤销 A 的管理员角色，断言 200，且 M 仍持有 `gly`。清理：移除 A、删除项目、删除用户。
- [x] Add: 权限套件用例 25「非超级管理员的项目管理员作为操作者」。在用例内按 `createPlatformRole` 的写法内联新建一个平台角色 R（不要调用 `createPlatformRole`：它会把新角色的编号写进 `state.roleB`），菜单取四个目录（`…001`、`…002`、`…017`、`…018`）、`…003` 至 `…016`、`…020` 与 `…025`——`…003`（项目列表）满足目录权限前置条件；其余覆盖 `wdata_project_permission` 的全部 14 个权限码，这是卸任能走到最后的前提：非超级管理员卸任时 `assign` 会以被撤角色的全部权限调用 `requireDelegable`，平台权限缺任何一个都会得到 403「不能授予本人不具备的权限」（`ProjectAccess.java:146-155`）。新建用户 A 持有 R，新建用户 M（平台角色用 `state.roleA`），以 M 为负责人创建项目 P，把 A 加入 P 并由管理员授予 `gly`。管理员停用 M 后，A 用自己的会话以空的 `roleIds` 调 `PUT /wdata/projects/{P}/members/{A}/roles`，断言 409 与文案「至少保留一名项目管理员」；恢复 M 的启用状态后同一调用返回 200。清理的第一步把 M 恢复为启用（幂等），然后移除 A、删除项目、删除用户、删除角色 R。
- [x] Add: 权限套件用例 26「没有人员目录权限的操作者被拒绝」。在用例内按 `createPlatformRole` 的写法内联新建平台角色 S（不要调用 `createPlatformRole`），菜单取两个目录（`…001`、`…002`）与 `…010`、`…011`、`…012`——移除成员、分配成员角色、项目角色列表，没有六个目录权限码里的任何一个。新建用户 B 持有 S，新建用户 M（平台角色用 `state.roleA`）与用户 A（同上），以 M 为负责人创建项目 P，把 A 与 B 加入 P 并由管理员授予 `gly`。B 用自己的会话以空的 `roleIds` 调 `PUT /wdata/projects/{P}/members/{B}/roles`，断言 403 与文案「当前账号没有人员目录权限，不能撤销或移除项目管理员」，并断言 B 仍持有 `gly`；B 再调 `DELETE /wdata/projects/{P}/members/{A}`，断言同一个 403，A 仍持有 `gly`（`GET /wdata/projects/{P}/members`）。B 另调 Admin 的 `GET /wdata-identity/users/{M}`，断言读不到用户信息（响应不是带该用户编号的成功信封），实测到的状态码与响应体写进测试记录。这是所有者文档里这条前置条件的真实证据。清理：移除 A 与 B、删除项目、删除三个用户、删除角色 S。
- [x] Proof: `backend` 键 exit=0（(f) 至 (i) 四组用例与名单比对测试真实运行）；`browser` 键 exit=0，用 `--list` 与实际运行核对条数为 26；`ledger` 键 exit=0。
- [x] Add: 测试记录追加修复后的观察与用例名，并写明覆盖边界——真实 Admin 会话覆盖停用负责人、停用非负责人管理员、非超级管理员操作者与没有目录权限的操作者四种情形；只有「身份服务不可达」的失败分支没有真实栈证据，由 PostgreSQL 用例（mock 抛 503）覆盖，另见「验证范围受限」（所有者 2026-12-17 确认）。同时附上基线所述「目录权限不足时调用方看到的形态」的静态分析依据与用例 26 里直调身份查询接口的实测结果。

Exit Criteria:

- [x] 修复后 (f) 至 (i) 四组 PostgreSQL 用例、名单比对测试与四条真实 Admin 会话用例都通过；Phase 1 的用例不因修复改变结论；owner doc 先于代码写明规则与前置条件。

## Phase 4 — 记录与文档

Targets: `docs/design/project-management.md`、`docs/design/feature-inventory.md`、`docs/context/project-context.md`、`docs/context/codebase-map.md`、执行当日的测试记录 docs/testing/YYYY/MM-DD.md、执行当日的日志文件 docs/logs/YYYY/MM-DD-qdata-migration.md、`docs/logs/index.md`
Skill: none

规范性文档一律用现在时描述当前基线（`docs/guides/doc-organization.md`）。

- [x] Fix: `docs/design/project-management.md` 第 30、32、33 行按现状改写：并发互撤与计数分支已由真实 PostgreSQL 用例验证（写事实与用例名）；多节点身份缓存一致性与多节点下的撤销联动由路线图 M1-WI4 承接；跨租户并发登录的验证与「锁等待期间撤销平台权限的即时生效」仍写未完成。
- [x] Fix: `docs/design/feature-inventory.md` 第 20、21 行：WI15 的表述改为已验证的两项与已修复的判定，多节点缓存相关的验证指向 M1-WI4。
- [x] Fix: `docs/context/project-context.md` 的验证命令表同步权限套件条数（21 → 26）与后端用例数，并把第 48 行过时的「普通成员浏览器 11 项」改为现状；`docs/context/codebase-map.md` 的 Tests 行与脆弱文件行同步并更新核实日期。
- [x] Add: 在执行当日的路线图专用日志写入本项条目并同步 `docs/logs/index.md`：AI 决定（并发用例取两种先后顺序、计数分支用直接 SQL 造出负责人的管理员身份缺失、确认运行之后再修、「仍然有效的管理员」的判定方式与失败闭合、判定放在持锁段内及其上界、不改覆盖层而把目录权限写成前置条件、操作者的目录权限由业务服务本地校验而不依赖身份服务的拒绝（及基线里的静态分析依据）、名单的第二处镜像与比对测试、`ProjectRoleService` 改为构造注入 `IdentityClient`、本计划不与 WI35 同批的原因）、重复或返工、记录评估（是否需要 `docs/bugs/` 的 bug note——缺口在本项内修复，按 `docs/guides/bug-fix-writing.md` 判断是否达到立 note 的门槛；是否需要 durable lesson，否定结论也要写）与验证状态一行。所有者 2026-12-16 的两项决定已记在 `docs/logs/2026/12-16-qdata-migration.md`，2026-12-17 的两项确认已记在 `docs/logs/2026/12-17-qdata-migration.md`，都不重复写。
- [x] Proof: `docs` 键 exit=0；`ledger` 键 exit=0。

Exit Criteria:

- [x] 测试记录、所有者文档、验证基线与路线图相互一致；记录评估已写。

闭环审计是交付门禁而不是阶段工作项，由 `docs/context/ai-autonomy-policy.md`、`node tools/plan-status.mjs --check` 与交付工具机械校验，不设复选框。

## Execution

- Executor: s-wi15-exec-01
- 起点（2026-12-17）：M3-WI35 已交付（提交 `afec0de`）。基线的行号仍以 `7d97c37` 为准；其中 `ProjectService.java`、`ProjectAccess.java` 与 8 个测试文件在 WI35 之后行号与构造参数已变——`ProjectService` 与 `ProjectAccess` 的构造函数多了 `SchedulerProjectLinks`，`SchedulerProjectPostgresTest` 另传入 `JdbcProjectLinkTargets`——以所述位置的内容为准。`mvn verify` 现为 105 项、103 通过、2 项跳过；权限套件仍为 21 项。
- Phase 1 (2026-12-17): 新增 `services/wdata-server/src/test/java/tech/wdata/project/ProjectAdminProtectionPostgresTest.java`（6 个用例：计数分支 2、并发互撤撤销角色路径 3——顺序一两种失败形态与顺序二对称、并发互撤移除成员路径 1），夹具照 `ProjectRolePostgresTest` 的先例（应用名 `wdata-admin-protection-test`、`DriverManagerDataSource` + `TransactionTemplate`、`IdentityClient` mock、直接构造三件服务、每用例独立租户号、`@AfterEach` 清理），锁等待轮询只认自己的应用名。先本机 `mvn -o test-compile`（exit=0）再跑 `backend` 键：`bash scripts/isolated-doris-stack.sh --backend` exit=0，`mvn verify` 111 项、0 失败、0 错误、2 项跳过（真实 DolphinScheduler，跳过不是通过），较基线 105 项新增 6 项且 surefire 报告确认 `ProjectAdminProtectionPostgresTest` 6 项全部真实运行（Tests run: 6, Failures: 0, Errors: 0, Skipped: 0，1.659 s）；另 `DorisDatasourceConnectorLiveTest` 7 项通过；输出 `WI18 cleanup verified`，运行后 `docker ps -a` 仍恰为 9 个预存容器且全部退出状态，无一次性容器残留。观察：计数分支两用例（22 自卸任、超级管理员移除 22）在删除负责人 11 的 `gly` 行后都得到 409「至少保留一名项目管理员」且 22 的 `gly` 行仍在；并发互撤在两种先后顺序下都是先到者成功、后到者在锁后重读被拒（403「没有项目操作权限」/「只有项目管理员可调整管理员角色」/移除路径 404「项目不存在或无权访问」），持有 `gly` 的有效成员恰是负责人与成功者。偏离一处（澄清而非简化）：「平台权限集取 `wdata_project_permission` 的全部权限码」按字面只有 14 个码，而造数要经 `projects.create`，其 `principal.require("att:project:add")` 需要字典里没有的 `att:project:add`；按计划指定的夹具先例取 16 个码（全部 14 个字典码加 `att:project:add` 与 `att:project:list` 两个入口码），其中仍含 Phase 3 本地目录权限校验依赖的三个目录权限码。本阶段无 owner doc 更新、无日志条目（按计划项）。长输出在 _tmp 下以 wi15-exec- 开头的日志文件里（不进仓库）。
- Phase 2 (2026-12-17): `apps/web/e2e/datasource-permissions.spec.ts` 末尾追加三个文件内私有函数（`userSession`、`createPlainUser`、`disableUser`）与用例 22、23（确认形态），既有行未动（`--list` 显示用例 18、19 仍在 `:1360`、`:1462`，台账锚点未移动）。改动后先本机过 `pnpm fmt:check`、`pnpm lint`、`pnpm e2e:typecheck`（各 exit=0）与 `--list`（23 项），再设 `WDATA_E2E_BROWSER` 指向系统 Chrome 跑 `browser` 键：`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` exit=0，运行器输出 `node 9/9 checks passed.`、`pnpm 23 passed (1.0m)`、`WI18 cleanup verified`；运行后 `docker ps -a` 仍恰为 9 个预存容器且全部退出状态。确认运行的观察（与测试记录 `docs/testing/2026/12-17.md` 一致）：用例 22 停用 M 后业务接口实测 HTTP 401 且 `code=IDENTITY_DENIED`（断言钉住，套件通过即证明；Admin 侧 `/wdata-identity/me` 以「非成功响应」断言钉住拒绝，具体状态码未被运行器输出窗口转发）；用例 23 停用负责人 M 后撤掉另一名管理员实测 200、项目里只剩已停用的 M 持有 `gly`——缺口在真实 Admin 会话上确认存在，未出现「意外 409」的停止条件，按所有者「缺口确认后直接修」的决定进入 Phase 3。本阶段无 owner doc 更新、无日志条目（按计划项）。
- Phase 3 (2026-12-17): owner doc 先于代码改写（`roles-and-permissions.md` 的管理员保护规则与六个权限码、`project-management.md` 第 6 条的 ContiNew 保护陈述——「锁等待期间撤销平台权限的即时生效」保留为未验证——与 `integration-and-transaction-patterns.md` 的有界例外说明）。产品代码只在 `ProjectRoleService`：构造注入 `IdentityClient`，两个判定点改调新私有方法 `requireOtherActiveAdmin`（其他管理员列表空→409；非空→先本地目录权限校验 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」→逐个 `getUser`，400 不计入、其余异常原样抛、至少一名有效才放行），包内可见常量 `DIRECTORY_PERMISSION_CODES` 与 `hasDirectoryPermission`，`adminCount` 删除。新增 `DirectoryPermissionMirrorTest`（2 项，无门控，先本地 `mvn -o -Dtest=DirectoryPermissionMirrorTest test` 验证 exit=0）。8 个既有测试文件只改构造参数（`SchedulerProjectPostgresTest` 与 `DatasourceFormContractPostgresTest` 的内联 mock 提成变量），现有断言未动。`ProjectAdminProtectionPostgresTest` 补 (f)(g×2)(h)(i) 五项（(i) 的「getUser 未被调用」用 `mockingDetails` 的调用计数基线钉住——造数阶段 `projects.create` 与 `addMember` 已调用过 mock，按整只 mock 计数不变断言判定路径零调用）。权限套件：头注释原地 21→26 并补 WI15；用例 23 改修复后形态；新增用例 24、25、26（新增 `createAdHocPlatformRole`、`glyRoleId`、`expectHoldsGly` 三个文件内私有函数与 `ROLE_R_MENUS`、`ROLE_S_MENUS` 常量，均在文件末尾追加）。验证键：`backend` exit=0（`mvn verify` 118 项、0 失败、2 项真实 DolphinScheduler 跳过；surefire 确认 AdminProtection 11 项、Mirror 2 项真实运行；Phase 1 用例结论不变）；`browser` 首轮 exit=1——用例 25、26 在用例内新建平台角色即失败：角色名含空格（「WI15 项目管理员」）不满足 Admin `RoleReq` 名称的 `GENERAL_NAME` 正则，Admin 全局异常处理器把校验失败转成 HTTP 200 加失败信封、`requireData` 以「HTTP 200」报错；两用例都在第一行失败、无残留，改为「WI15项目管理员」「WI15无目录权限」（仅测试数据，产品代码与既有用例未动）后重跑 exit=0（`node 9/9 checks passed.`、`pnpm 26 passed (1.1m)`、`WI18 cleanup verified`）；`--list` 与实际运行各核对一次均为 26 项；`ledger` exit=0（内容核对 515 处、漂移 0、越界 0；快照身份核对通过）。每次运行后 `docker ps -a` 仍恰为 9 个预存容器且全部退出。用例 26 直调身份查询接口的实测：断言「响应是带该用户编号的成功信封」不成立（真实栈上读不到用户），具体状态码与响应体未被运行器的输出窗口转发，静态分析（200 加失败信封）与观察一致，见测试记录。测试记录 `docs/testing/2026/12-17.md` 已追加修复后的观察、覆盖边界与返工记录。
- Phase 4 (2026-12-17): `docs/design/project-management.md` 第 4、6 条改写为现状（并发互撤与计数分支由 `ProjectAdminProtectionPostgresTest` 验证、多节点由 M1-WI4 承接、跨租户并发与锁等待期间撤权的即时生效保留为未验证）；第 7 条核对后无需改动（多节点撤销联动已指向 M1-WI4）。`docs/design/feature-inventory.md` 两行改为已验证表述并把多节点验证指向 M1-WI4。`docs/context/project-context.md` 验证命令表同步（后端 105→118 项、权限套件 21→26 项、Run app locally 行的过时「普通成员浏览器 11 项」改为现状并注明旧运行器不再使用）。`docs/context/codebase-map.md` Tests 行补 `ProjectAdminProtectionPostgresTest` 与 `DirectoryPermissionMirrorTest`、权限套件 26 项，脆弱文件行把 `ProjectRoleService` 并入跨应用身份与权限判定的受保护行（含三处镜像名单与镜像测试要求）。按 `docs/guides/bug-fix-writing.md` 评估后立 `docs/bugs/03-last-admin-protection-ignored-continew-status.md`（跨业务库与身份服务两个状态源的保护失效，三层回归覆盖，达到立 note 门槛）；durable lesson 评估为不另立（既有工作流按设计抓住缺口，单次陷阱已记录在测试记录与 bug note），结论写进路线图日志。`docs/logs/2026/12-17-qdata-migration.md` 在 `### 2026-12-17` 小节内按倒序追加本项条目（AI 决定、一次返工、记录评估、验证状态），既有条目未动；`docs/logs/index.md` 只在 12-17 行描述末尾追加。`docs` 键 exit=0：timeliness 通过、引用检查两遍各 exit=0（第一遍把我写在 Run app locally 行的独立反引号词 scripts/isolated-stack.sh（无前导斜杠）判为本地引用失败——按仓库其他位置的写法改为根相对形式 `/scripts/isolated-stack.sh` 后通过；这是措辞修正，不是范围变更）、`plan-status --roadmap` exit=0（24/53 done，WI15 复选框由协调者在快照前勾选）、乱码检查以 _tmp 下自建的临时索引运行 exit=0（Scanned 154 docs files——153 个已跟踪文件加经临时索引纳入的新 bug note——0 candidate、0 likely garbled），临时索引用后已删除、真实索引全程为空（`git diff --cached` 无输出）。`ledger` 键复跑 exit=0（内容核对、漂移 0、越界 0）。路线图 WI15 复选框与 `## Current Baseline` 由协调者在快照前处理，执行者不勾选。
- Coordinator ruling（2026-12-17，只读复核执行结果之后）: 执行者的四处自定决定均接受——夹具的平台权限集取 16 个码（`projects.create` 的入口校验需要字典里没有的 `att:project:add`，连同 `att:project:list`；仍含本地目录权限校验依赖的三个目录权限码），是对计划「取全部权限码」的澄清而不是简化；Phase 3 `browser` 键首轮失败是平台角色名含空格的测试数据问题，改名后重跑通过，产品代码与既有用例未动；PostgreSQL 用例 (i) 的「`getUser` 未被调用」用 `mockingDetails` 的调用计数基线钉住；`docs/context/project-context.md` 里旧运行器的写法改为根相对形式。立 `docs/bugs/03-last-admin-protection-ignored-continew-status.md` 的判定成立。
- Coordinator ruling（2026-12-17）: 快照前的两处更正。其一，用例 26 直调身份查询接口的取证：计划要求「实测到的状态码与响应体写进测试记录」，而运行器不转发子进程的逐行输出，执行者只能断言「不是成功信封」并如实记下未能留存；协调者把它收紧为断言实测形态（HTTP 200、`success` 为 false、`msg`「服务器异常，请联系管理员」、无 `data`），在真实栈上重跑 `browser` 键 exit=0（关联探针 9/9、权限套件 26 项）——基线里「目录权限不足时调用方看到的是 200 加失败信封」由静态分析变为断言证据，测试记录同步。其二，`docs/context/project-context.md`「Run app locally」一行改为现在时（去掉日期与旧运行器的历史叙述）。路线图勾选 WI15 并更新基线概述。

## Draft Review Record

会话标识说明：`s-<工作项>-<角色>-<序号>` 是协调者写入仓库文件的不透明句柄，每个句柄对应一个真实派发、互相独立的子代理；宿主内部标识不写入仓库。

- dispatch review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-1-681d3a0f to s-wi15-review-01
- 2026-12-16：iteration 1，共识 needs revision #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-1-681d3a0f
  独立评审（只读，针对四阶段的修订稿）结论 needs revision：五条用例预期逐行推演全部成立，可达性推理成立，READ COMMITTED 下取锁后没有旧读风险，基线各处行号核对无误。2 项 P1——`disableUser` 会把 Admin 返回的脱敏手机号与邮箱原样回写（过不了 `@Mobile`），基线还漏了必填的 `nickname`；「修复设计」没有处理身份查询的目录权限前置条件：只持有「分配成员角色」或「移除成员」平台权限的操作者修复后会被 Admin 以 403 拒绝，而 PostgreSQL 用例与套件用例都测不出来。5 项 P2——基线对现有 409 断言的归因不对；「带 `*:*:*` 会被当成超级管理员」的理由不成立且 (b) 的主体构造没有交代；改写 `project-management.md:32` 时不能丢掉「锁等待期间撤销平台权限的即时生效」；修复把身份调用放进持锁段，偏离架构文档「远程调用在数据库事务之外」且没有说明上界；失败闭合分支的真实栈证据是一句范围声明，按经验 05 应单独处理。9 项 P3——套件头注释的条数、目标与 Phase 1 对先后顺序的说法不齐、「批次末尾」的遗留措辞、测试内生成口令与「只经环境变量传递」不一致、用例 24 的成员身份、两处内联 mock、恢复启用再删除用户没有必要、`project-context.md:48` 过时的条数、行号小偏差与 Phase 1 退出条件缺模板项。
  协调者修订：全部采纳——`disableUser` 不回填 `phone` 与 `email`，新用户不填联系方式，基线补 `nickname` 与脱敏值的事实；不改覆盖层，把目录权限写成所有者文档里的前置条件，加一条 PostgreSQL 用例（mock 抛 403）与一条以非超级管理员项目管理员为操作者的真实套件用例，扩大名单作为待所有者决定的事项登记；基线按规则逐条改写 409 断言的归因；更正 `superAdmin` 分量的说法，(b) 显式构造 `superAdmin=true`；`project-management.md:32` 保留「锁等待期间撤销平台权限的即时生效」为未验证；修复设计写明持锁段内的身份调用及其上界，架构文档补一句并进入路径清单；失败闭合分支写成「验证范围受限」并规定取得所有者确认之前不取快照；九项 P3 逐条更正。请同一评审者做第 2 轮窄范围复核。
- dispatch review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-2-0b623247 to s-wi15-review-01
- 2026-12-16：iteration 2，共识 needs revision #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-2-0b623247
  独立评审（只读，同一评审者，窄范围）结论 needs revision：第 1 轮的意见都已落实；「不改覆盖层、写成前置条件」被判定恰当，持锁段内的身份调用的取舍与上界说明充分，失败闭合的处理符合经验 05 的主要要求。1 项 P1——用例 25 的最后一步过不了：非超级管理员卸任时 `assign` 以被撤角色的全部权限调用 `requireDelegable`，平台权限必须包含全部 14 个项目权限码，角色 R 只给三个菜单不够。2 项 P2——用例 23 与 25 在失败路径上的清理会被修复后的规则挡住（移除仍持有 `gly` 的管理员前必须让负责人启用）；「没有目录权限」这条分支不需要故障注入，可以在真实栈上验证，不该只靠 mock，且两处表述不一致。7 项 P3——用例 25 没说 M 的平台角色、所有者文档应直接列出六个权限码、「不改覆盖层」的处置应与失败闭合的确认放在同一条消息里、确认应在激活前提出并写明不答复或拒绝时的路径、持锁段的三点补充、路径清单点名 12-16 的日志、头注释的条数应在 Phase 3 改。
  协调者修订：全部采纳——角色 R 的菜单改为四个目录加 `…003` 至 `…016`、`…020`、`…025`，并写明这是卸任能走到最后的前提；用例 23 与 25 的清理第一步把 M 恢复为启用；新增真实套件用例 26（操作者的角色只含 `…011`、`…012`，卸任 403「身份或权限已失效」），套件增至 26 项；基线补 14 个项目权限码与 `requireDelegable` 的事实；所有者文档直接列出六个权限码；验证范围受限一段写明确认在激活前提出、不答复或拒绝时不交付并报告阻塞；持锁段补三点；路径清单点名 12-16 的日志；头注释的条数挪到 Phase 3。两项待所有者确认的事项已放在同一条消息里提出。请同一评审者做第 3 轮确认。
- dispatch review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-3-092bdb97 to s-wi15-review-01
- 2026-12-17：iteration 3，共识 needs revision #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-3-092bdb97
  独立评审（只读，同一评审者；上一条回复因模型连接中断，续跑后完成，并核对协调者在派发之后写入的八处窄更新）结论 needs revision：八处窄更新与日志里的所有者决定一致，没有把「不加」「接受」说宽；用例 22 至 25 的预期不受下面这项影响。1 项 P1——「没有目录权限的操作者」这条链路建立在一个未经证实、且静态分析指向相反的响应形态上：Admin 主类的 `@EnableGlobalResponse` 让 starter 的全局异常处理器（`@Order(200)`、`Exception` 全捕）接住覆盖层抛出的 `ResponseStatusException`，按 `default-http-status-code-on-error` 回 HTTP 200 加失败信封，业务侧 `IdentityClient.get` 走 `!response.success()` 分支抛 400「用户不存在或已停用」，与目标用户已停用是同一个异常；按原设计，这类操作者卸任会被误判成「其他管理员都已停用」而得到文案失真的 409，用例 26 与 (i) 的预期不成立，失败闭合对这类操作者失效。1 项 P3——路径清单里 12-17 日志「按 WI35 的路径清单入库」的依据只在 WI35 恰在 12-17 取快照时成立。
  协调者修订：逐环核对字节码后采纳 P1，取评审者所列修法里「在 `ProjectRoleService` 本地前置校验」的一种——其他管理员列表不为空时用与覆盖层相同的判定检查操作者，不满足返回 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」，不发身份查询；六个权限码的常量放在 `ProjectRoleService`，新增读覆盖层源码文本的比对测试（前端已有同款先例）。基线改写控制器层事实与端到端形态的区别并附静态分析依据；用例 26 改为本地拒绝的两个写路径加一条直调身份查询接口的取证；PostgreSQL 用例 (i) 改为本地校验的两个写路径与「没有其他管理员时不查目录权限」的顺序；原 (i) 的「身份服务回 403」样本不再单列——它与 503 样本走同一条「其他异常原样抛出」的分支，单列会让没有真实栈证据的触发原因多出一种，超出所有者已确认的范围。Phase 3 的所有者文档句子、测试记录与日志条目同步，Deferred 新增名单镜像一条。P3 采纳：入库依据改为「以届时实际为准，本项只追加自己的条目」。请同一评审者做第 4 轮复核。
- dispatch review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-4-7176cec4 to s-wi15-review-01
- 2026-12-17：iteration 4，共识 needs revision #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-4-7176cec4
  独立评审（只读，同一评审者，窄范围）结论 needs revision：七个复核点里六个成立——本地校验的判定与覆盖层逐项等价、顺序合理且与 Phase 1 相容，镜像测试在隔离运行器的工作目录下找得到仓库根，基线改写准确，用例 26 逐步推演成立且不需要恢复 M，文档与记录同步全部落实，日志更正如实；并逐一核对 8 个既有测试文件里的 16 处 `assign` 与 `removeMember` 调用，没有一处会得到新的 403。1 项 P1——PostgreSQL 用例 (i) 的最后一步到不了断言的 409：前两步都被拒绝、不改任何行，只删负责人 11 的角色行后持有者还有 22 与 33，22 卸任时其他管理员列表非空，落到本地校验的 403。1 项 P3——夹具的 14 个项目权限码能通过本地校验，靠的是其中恰含六个目录权限码中的三个，两处都没有写明。
  协调者修订：全部采纳——(i) 的最后一步改为同时删除负责人 11 与成员 33 的 `wdata_project_member_role` 行，使 22 成为唯一持有者；Phase 1 的主体构造与 (i) 的说明各补一句，写明 14 个码里的三个目录权限码是本地校验通过的原因、精简权限集时要保住。请同一评审者做第 5 轮窄范围确认。
- dispatch review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-5-a909796a to s-wi15-review-01
- 2026-12-17：iteration 5，共识 passes draft review #review-wi15-2026-12-16-2311-project-admin-protection-verification-plan-5-a909796a
  独立评审（只读，同一评审者，窄范围确认）结论 passes draft review：两处改写逐项核对成立，无新问题——(i) 的前两步都在任何 DELETE 之前被拒、不改任何行，同时删除 11 与 33 的角色行后持有者恰为 22，卸任落到空列表的 409 且 `getUser` 未被调用；三个目录权限码确在迁移种子内、另三个只在平台菜单种子里，两处表述一致。第 4 轮的其余六个复核点（本地校验与覆盖层判定逐项等价、镜像测试的路径找法、基线改写、用例 26 的推演、文档与记录同步、日志更正）已在上一轮核实。

## Verification

- payload 0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd base=afec0de0af73d75ada9f135d916e5a057a44e84c paths=["apps/web/e2e/datasource-permissions.spec.ts","docs/architecture/integration-and-transaction-patterns.md","docs/bugs/03-last-admin-protection-ignored-continew-status.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/feature-inventory.md","docs/design/project-management.md","docs/design/roles-and-permissions.md","docs/logs/2026/12-17-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-16-2311-project-admin-protection-verification-plan.md","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-17.md","services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceBatchDeletePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceFormContractPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceSnapshotPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/DirectoryPermissionMirrorTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectAdminProtectionPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectCurrentFilterPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectPostgresTest.java","services/wdata-server/src/test/java/tech/wdata/project/ProjectRolePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/scheduler/SchedulerProjectPostgresTest.java"]
- pass backend wi15coord1 exit=0 payload=0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd
- pass browser wi15coord1 exit=0 payload=0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd
- pass ledger wi15coord1 exit=0 payload=0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd
- pass docs wi15coord1 exit=0 payload=0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd

## Closure

- dispatch audit #audit-wi15-2026-12-16-2311-project-admin-protection-verification-plan-1-2a60728c to s-wi15-audit-01
- accepted #audit-wi15-2026-12-16-2311-project-admin-protection-verification-plan-1-2a60728c: passes closure audit（独立会话 s-wi15-audit-01，冷启动，与草案评审 s-wi15-review-01、执行者 s-wi15-exec-01 不同）。机械门禁：plan-status --check 唯一失败行为待审派发；--snapshot 重算载荷哈希仍为 0f15a256…（不动点，base=afec0de，24 路径与工作树改动逐一相符，真实索引全程为空）。四键独立重跑全过：backend 110 秒 exit=0（mvn verify 118 项、0 失败、0 错误、2 项真实 DolphinScheduler 跳过；DorisDatasourceConnectorLiveTest 7 项；surefire 实证 ProjectAdminProtectionPostgresTest 11 项、DirectoryPermissionMirrorTest 2 项真实运行）；realstack 146 秒 exit=0（关联探针 node 9/9、权限套件 pnpm 26 passed，用例 26 收紧后的四条断言在真实栈上通过）；static exit=0（ledger 内容核对 515 处、漂移 0、越界 0；timeliness、引用两遍、plan-status --roadmap 25/53、乱码 Scanned 154、0 疑似；临时索引用后删除）。实质审计：产品代码只动 ProjectRoleService——requireOtherActiveAdmin 顺序与「修复设计」逐条一致（空列表 409 不发身份查询→本地目录权限 403→逐个 getUser、400 不计、其余原样抛→至少一名放行），判定仍在两处持锁后调用点，既有文案/状态码/负责人规则/403 守卫不变，adminCount 已删，DIRECTORY_PERMISSION_CODES 与 hasDirectoryPermission 包内可见且镜像测试双向相等（覆盖层字面量逐一核对）；Non-Goals 守住（覆盖层、IdentityClient、IdentityFilter、ProjectAccess 零改动）。37 个复选框证据齐备：Phase 2 先确认（200）后修（409/200 翻转）的顺序在测试记录与 surefire/套件结果中可核；受保护区域三项证据（owner doc 现在时、PostgreSQL 权限回归、真实 Admin 会话用例 22–26）齐备；「身份服务不可达」分支按经验 05 有所有者 2026-12-17 逐项确认（原话在案），原「身份服务回 403」样本并入同一条原样抛出规则不丢区分力（同一代码分支且端到端不可达）。七处协调者裁定/更正逐一核对成立（16 码夹具、角色名空格返工、mockingDetails 基线、bugs/03 达 bug-fix-writing 门槛且各节齐全、用例 26 断言钉住实测形态、Run app locally 现在时、Phase 4 反引号路径改普通描述），记录与事实一致。整文件归属：24 个文件只含本计划内容（路线图仅 WI15 勾选与基线概述，日志/索引/测试记录只追加，权限套件仅头注释一处原地改加末尾追加，台账锚点 :1360/:1462 未移动），无其他在途计划产物。残余项五条三项齐全。卫生：24 文件 0 行尾空白、单换行收尾，无凭据进入仓库与证据（口令均 randomBytes 运行时生成），运行前后 docker ps -a 恒为 9 个预存容器且全部退出、无一次性容器/宿主锁/后台进程残留。残余风险（P3，无需承接方）：用例 26 钉住的「服务器异常，请联系管理员」是 starter 层通用文案，上游措辞或 default-http-status-code-on-error 变化会让套件报警——这是有意的绊线，与 bugs/03「Notes For Future Refactors」的假设复核要求一致。
- accepted #audit-wi15-2026-12-16-2311-project-admin-protection-verification-plan-1-2a60728c: passes closure audit——上一行回执写入时遗漏了载荷与归属字段，本行是同一审计编号的完整回执，结论与证据同上一行。 payload=0f15a256e01c1c6c76997a0b42cd2da999a43e39324237807ba1c7ca9bd10ebd ownership=whole-files

## Deferred But Adjudicated

### 多节点身份缓存一致性与多节点下的撤销联动

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 所有者 2026-12-16 决定把这部分并入 M1-WI4（预留，现阶段不接入）；本项只验证不需要多节点部署的两项。
- Successor Required: `yes`（M1-WI4）

### 没有人员目录权限的操作者

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 只持有「分配成员角色」或「移除成员」平台权限、不持有身份查询目录权限名单里任何权限的操作者，修复后在还有其他管理员可核验时不能撤销或移除项目管理员，得到 403「当前账号没有人员目录权限，不能撤销或移除项目管理员」（真实套件用例 26 是这条前置条件的证据）。经界面操作的项目管理员都持有项目列表权限，实际满足条件；扩大覆盖层的名单会改动受保护的 Admin 覆盖层，并让这两类权限的持有者在数据源的项目选择区块里看到人员搜索，所以所有者 2026-12-17 决定不扩大名单，这条限制作为前置条件留在所有者文档里。
- Successor Required: `no`（重开事件：出现只持有这两个平台权限、没有任何目录权限的角色配置，且其持有者需要撤销或移除管理员时）

### 身份查询目录权限名单的镜像

- Classification: `watch-only residual`
- Why Not Blocking Closure: 六个权限码写在 Admin 覆盖层的 `requireDirectoryPermission`、前端的 `DIRECTORY_PERMISSIONS` 与 `ProjectRoleService` 的常量三处；后两处各由一个读覆盖层源码文本的比对测试守着，名单改动时测试失败，直到两边一起改。
- Successor Required: `no`（重开事件：名单需要再次改动，或出现让三处取同一来源的可行办法时）

### qData 参考环境逐角色 UX 对照

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 需要参考环境，与并发撤权和用户停用的验证无关。
- Successor Required: `yes`（M3-WI14）

### 判定途中的身份调用对延迟的影响

- Classification: `watch-only residual`
- Why Not Blocking Closure: 撤销或移除管理员时对每名其他管理员各调用一次身份服务，调用落在持锁段内；管理员通常只有个位数，且这是低频操作，没有做批量接口，也没有测量过多管理员项目下的耗时。
- Successor Required: `no`（重开事件：管理员数量大的项目上出现撤销请求耗时明显的报告时）
