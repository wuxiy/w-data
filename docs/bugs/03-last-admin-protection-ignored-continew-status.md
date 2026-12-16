# 03 最后管理员保护未计入 ContiNew 用户状态

## Problem

- 「每个项目至少保留一名项目管理员」的保护只统计本地成员角色行；负责人在 ContiNew 中被停用后，撤销另一名管理员仍被放行，项目只剩一名已停用的管理员。
- 位置：`services/wdata-server` 的 `ProjectRoleService`（`assign` 与 `beforeRemoveMember` 的计数分支，修复前是 `adminCount`）。
- 最小可见症状：停用负责人 M 后，管理员以空 `roleIds` 调 `PUT /wdata/projects/{P}/members/{memberId}/roles` 返回 200，成员列表里只剩已停用的 M 持有 `gly`。
- 影响：项目失去全部有效管理员（被停用的负责人无法再操作），后续管理操作无人可执行；属于权限保护路径的失效，不涉及数据损坏。

## Reproduction

隔离栈（隔离 Admin、业务服务、一次性库，登录验证码关闭）：新建用户 M 并以 M 为负责人建项目；把另一成员加入项目并授予 `gly`；管理员经 `PUT /system/user/{id}` 停用 M（`status=2`）；再以空 `roleIds` 撤销该成员的角色。修复前返回 200（应被拒绝），修复后返回 409。真实复现与修复后翻转见 `apps/web/e2e/datasource-permissions.spec.ts` 用例 23（先确认形态、后修复形态）与 `docs/testing/2026/12-17.md`。

## Diagnostic Method

诊断难度：本地数据完全一致（成员关系与角色行都有效），任何本地查询都看不出异常——缺口只有对照 ContiNew 的用户状态才可见。

调查路径：M3-WI15 计划起草阶段对 `adminCount` 的 SQL 做静态推演——它的三个连接（`wdata_project_member_role`、`wdata_project_role`、`att_project_user_rel`）全是本地表，主代码引用 `sys_user` 的行数为 0，由此预判「负责人被停用后计数仍是 2、撤销被放行」；按所有者「缺口确认后直接修」的决定，先在真实 Admin 会话上确认再改产品代码。

排除的假设：「会话租户不一致」「成员关系失效」「项目角色被停用」都各有本地守卫会先拒绝，与本缺口无关——确认用例里成员关系与角色行均处于有效状态，只有 ContiNew 的用户状态被改变。

决定性证据：确认运行观察到撤销返回 200 且 `GET /wdata/projects/{P}/members` 只剩已停用的 M 持有 `gly`；修复后同形态用例返回 409、恢复 M 启用后同一调用返回 200。

## Root Cause

- `adminCount` 只连接本地三张表计数「持有启用 `gly` 的有效成员」，从不核对 ContiNew 的用户状态；而「有效管理员」的业务含义包含「在身份服务中仍启用」。
- 负责人始终保留 `gly` 的不变量掩盖了问题：数据一致时计数分支对非负责人成员的撤销不可达，只有负责人的管理员身份缺失（存量/不一致数据）或负责人被停用（身份态改变）时可达，后者在本地数据上不可见。

## Fix

- 「至少保留一名」改为「除被操作者之外至少一名仍然有效的管理员」：本地列出其他管理员（连接条件不变，去掉被操作者），列表为空直接 409、不查询身份服务；列表非空时先校验操作者的本地目录权限（六个权限码，镜像覆盖层名单，由镜像测试守住），再逐个调用 `IdentityClient.getUser`——400（用户不存在或已停用）不计入，其余异常原样抛出（失败闭合，不写入任何数据），至少计入一名才放行。
- 判定保持在持有项目行锁之后（挡住并发卸任）；身份调用因此落在持锁段内，作为「远程调用在数据库事务之外」的有界例外（最坏持锁时长为其他管理员数乘以 8 秒）登记在 `docs/architecture/integration-and-transaction-patterns.md`。
- 不扩大 Admin 覆盖层的目录权限名单（所有者 2026-12-17 决定）；只持「分配成员角色」「移除成员」平台权限的操作者的前置条件与 403 文案写在 `docs/design/roles-and-permissions.md`。

## Tests

- `services/wdata-server/src/test/java/tech/wdata/project/ProjectAdminProtectionPostgresTest.java`（集成，隔离 PostgreSQL）：停用负责人挡住卸任、恢复后放行；停用的非负责人管理员可被移除与撤销；身份服务 503 时失败闭合且数据未改；无目录权限操作者本地 403 且零身份查询、无其他管理员时不查目录权限直接 409；并发互撤在项目行锁上串行化（两种先后顺序、两种失败形态与移除路径）；计数分支两条 409。
- `services/wdata-server/src/test/java/tech/wdata/project/DirectoryPermissionMirrorTest.java`（单元，无门控）：目录权限名单与覆盖层 `requireDirectoryPermission` 字面量双向集合相等与个数相等。
- `apps/web/e2e/datasource-permissions.spec.ts` 用例 22 至 26（真实 Admin 会话，e2e）：停用后令牌失效、修复后 409/200 翻转、被停用管理员可被撤销、非超级管理员的项目管理员作为操作者、无目录权限操作者的本地拒绝与直调身份查询取证。
- 覆盖边界：失败闭合分支只有 PostgreSQL mock 证据（隔离运行器无法在请求中途让 Admin 不可达），所有者 2026-12-17 确认接受。

## Affected Artifacts

- `services/wdata-server/src/main/java/tech/wdata/project/ProjectRoleService.java` — `requireOtherActiveAdmin`、`DIRECTORY_PERMISSION_CODES`、`hasDirectoryPermission`；`adminCount` 删除；构造函数注入 `IdentityClient`。
- `docs/design/roles-and-permissions.md`、`docs/design/project-management.md`、`docs/architecture/integration-and-transaction-patterns.md` — 规则与有界例外的现在时陈述。

## Notes For Future Refactors

- 目录权限名单存在三处镜像（覆盖层 `requireDirectoryPermission`、前端 `apps/web/src/lib/api/project.ts` 的 `DIRECTORY_PERMISSIONS`、`ProjectRoleService.DIRECTORY_PERMISSION_CODES`），改动名单必须三处一起改并由后端镜像测试与前端镜像测试共同守住；只改一处会让「本地校验通过、身份服务拒绝」或反之的错位回到 400/409 文案失真。
- `requireOtherActiveAdmin` 里的身份调用必须在项目行锁之后；把它挪到锁前（例如为缩短持锁时间）会重新打开并发卸任的窗口。
- 「`getUser` 抛 400」只对应目标用户不存在或已停用，前提是操作者的目录权限已在本地先行校验；若覆盖层的目录权限拒绝形态改变，本地前置校验的语义假设需要重新核对。

## Prevention Gap

- 该缺口由计划阶段的静态推演（全称断言加连接条件核对）加真实会话确认发现，而不是被既有测试拦住：修复前的 21 项权限套件与全部后端用例都不覆盖「ContiNew 状态与本地数据不一致」的情形。此后涉及身份态与本地态双源判定的改动，用例应显式构造两源不一致。
