---
status: active
mission: qdata-migration
work-item: M6-WI25
work-items: [M6-WI25, M6-WI26]
review: risk-triggered
verify: [web, runner, backend, migration, admin, browser, modeling-browser, ledger, docs]
---

# 2026-12-17-1300 建模域功能批次（M6-WI25 + M6-WI26）

> Source: `docs/roadmaps/qdata-migration-roadmap.md` 的 Batches 节（批次 A 建模）；`docs/analysis/2026-12-17-1131-fast-migration-redesign.md` §2 与 §6
> Related: `docs/references/qdata-1.6.11/ledgers/modeling/README.md`（对照来源）；`docs/design/datasource-management.md`（域文档的写法参照，也是本批借用数据源能力的出处）

## Current Baseline

- w-data 在建模域没有实现：台账 `docs/references/qdata-1.6.11/ledgers/modeling/` 的菜单 90 行全部未映射或待所有者裁定，接口 119 行全部未实现，字段 280 行全部待核对，页面 1136 行未实现或归属其他域。
- qData 1.6.11 的建模域：15 张表（`dm_` 6 张、`dp_` 9 张）、15 个控制器 119 个端点、46 个视图文件、9 个接口文件；菜单树是「数据建模」下的数据分域、数仓分层、主题规划、业务分类、标准数据元、标准代码表，「标准登记」下的标准检索与国家 / 行业 / 地方 / 团体标准，「模型管理」下的创建模型与发布模型。
- 可复用的底座：业务包 `tech.wdata.datasource`（PostgreSQL 与 Doris 连接器、凭据加密、受授权的元数据发现——发现类端点都带 `projectId` 参数，授权在服务内按平台权限、项目角色与有效关联判定）、`ProjectAccess` 与 `ProjectModels.Result`、`ModuleBoundaryTest`；前端组合组件 `apps/web/src/components/`（`user-picker.tsx`、`parent-tree-select.tsx`、`entity-drawer.tsx`、`list-page-card.tsx` 等）；一次性隔离运行器 `/scripts/isolated-doris-stack.mjs`（放行清单只有 5 种命令，迁移文件数写死为 6）。业务表迁移止于 `006-doris-datasource.sql`。
- 数据源域对 Doris 的现行契约：登记时指定唯一的库，服务只允许所配置库；连接器只读元数据，不运行 SQL。对照目标锚定 qData 1.6.11。上游已有 v2.0.0 标签，立项时的信息性差分记在「增量待办」，不改变对照基线。
- 批次基线：激活后的批次单所在的提交 `d99aa0a`（切片 1 之前的 HEAD）；审计者按 `git diff d99aa0a..HEAD` 审全部切片。

## Goals

- M6-WI25：数仓分层（含分层规范）、主题规划、数据分域、业务分类与分类-域关联、简单类目、标准数据元与代码表、规则关联与资产关联、标准登记、逻辑模型与模型字段，在 w-data 可用——每个切片是后端、前端与测试的竖切。
- M6-WI26：一条 Doris 物化链——发布模型、由模型字段生成建表 DDL、在真实隔离 Doris 上执行、核对物化状态与目标结果。物化只是建表，不含数据写入（数据同步归 M5）。
- 每个切片自检后本地提交；批次末本单的验证键各跑一次、一次独立审计、一次推送。

## Non-Goals

- 不建独立入口：三个隐藏菜单 2376、2383、2390 不建菜单与独立页面，它们名下的能力（代码字典、代码映射、规则关联）只在数据元详情里触达，权限并入数据元；标准代码表不建独立页面（并入数据元页面）。
- 不迁：接口函数 `save` 指向的不存在端点；公共类 qdata-ui/src/store/project/project.js 对模型接口的引入；导入导出端点（1.6.11 里没有前端调用方）。
- 延后到优化阶段：由物化表反向生成模型（`create_type` 为 2）与「从已有表选字段」（接口函数指向域外的资产控制器）；标准登记的附件上传（文件存储未接入，M1-WI4）。
- 不做：PostgreSQL 物化；逐项台账的全面结清（只同步本批实现的行）；qData 近克隆页面的逐元素复刻；更换对照基线。

## 批次决定

已由所有者确认：

- 域边界（2026-12-17，重设计文档 §6）：可逆的默认值——三个隐藏菜单不建入口、标准代码表与标准数据元先做一套通用页面、`save` 指向的不存在端点不迁、公共类的引入不处理；临时裁定（翻转成本是一次数据迁移加页面改动）——规则关联表留在建模域、规则本体按编号引用（关联行保存规则编码、名称与配置快照，不建到规则表的外键），类目表在建模域内实现一份简单类目（编码、名称、上级、排序的树），不与基础管理域合并。
- 删除（2026-12-17，原话「批准，在批次内的切片 13 实现」）：建模记录的删除按逻辑删除加引用保护实现——被主题域、模型引用的分层，被模型引用的主题域、数据分域、业务分类，被模型字段引用的数据元，有物化记录的模型都不可删。
- 物化凭据（2026-12-17，原话「用默认的已登记的数据源凭据」）：方案甲——物化执行 DDL 用已登记 Doris 数据源的凭据；账号有没有建表权限由登记时决定，没有权限时物化记「失败」并显示脱敏后的数据库错误；不新增凭据面，物化记录上不另存连接信息。数据源域文档「后续任务执行仍必须依赖目标库权限并单独验收」所指的验收，就是本批切片 12 在真实隔离 Doris 上的契约测试与故障用例。

协调者定下的做法（执行者按此做，偏离先写进本节的 Execution 记录）：

- 包与依赖：新业务包 `tech.wdata.modeling`，允许 import `tech.wdata.project`（复用 `ProjectAccess` 与 `ProjectModels.Result`）、`tech.wdata.security` 和 `tech.wdata.datasource` 的公开服务面；`modeling` 的代码里不得出现 `da_`、`att_`、`wdata_scheduler_project` 的 SQL；其他业务包不得 import `modeling`。`ModuleBoundaryTest` 扩到新包。
- 表：沿用 qData 表名（`dm_*`、`dp_*`）并按现有业务表惯例加 `tenant_id` 与审计列；字段清单以 `docs/references/qdata-1.6.11/qdata-1.6.11-schema-fields.csv` 的 280 行为准，去掉 `create_by` 一类的冗余列时在本节 Execution 记一行。Liquibase 变更集 `007` 起只追加，每个切片最多一个变更集文件，登记进 `services/wdata-server/src/main/resources/db/changelog.xml`。
- 租户与项目范围：建模记录按租户管理，不带项目列（与 qData 一致）；对建模记录的访问由平台权限决定。凡是要用到数据源的地方（资产关联选表选字段、物化），请求都带当前项目（工作台当前项目，与数据源页面的 `projectId` 同一个来源），再经 `tech.wdata.datasource` 的公开服务面判定——与数据源页面的元数据发现同一套规则（平台权限、项目角色、有效的项目关联），不放宽；物化的候选数据源是当前项目内该用户可发现元数据的 Doris 数据源；核对与重试同样带项目并重新判定。`modeling` 不直接读写数据源域的表。
- 菜单与权限：新增一级菜单「数据建模」（路径 `/modeling`），权限串沿用 qData 种子原文（`dm:*`、`dp:*`），三处例外——标准登记的五个菜单并成一个页面，权限取 `dp:document:list`、`query`、`add`、`edit`、`remove`；隐藏菜单名下的代码字典、代码映射、规则关联、资产关联端点不设自己的权限串，查询要 `dp:dataElem:query`，写入要 `dp:dataElem:edit`；类目是本域新增的入口，权限取 `dm:category:*`。菜单 id 从 `900000000000000030` 起。菜单需要显式授予平台角色（与数据连接菜单相同）。种子写在 Admin 覆盖层的 `db/changelog/wdata/modeling-menu.sql`（Liquibase formatted SQL，每个切片一个变更集），并登记进 `db.changelog-wdata-postgresql.yaml`。
- 物化契约（M6-WI26）：只对 Doris，目标库就是数据源登记时配置的那个库，不允许另选；DDL 只由模型字段生成，不接受用户 SQL；执行前先查目标表是否存在——不存在才把状态置为「创建中」并执行一条建表语句；存在时不执行，记「已存在」。状态沿用 qData 的五个取值（未创建、创建中、成功、失败、已存在），只有「成功」把模型置为已发布。执行请求超时或连接中断时状态停在「创建中」并提示待核对，「核对」只查询不执行：目标表存在且列与本记录的 DDL 一致落「成功」，存在但不一致落「失败」，不存在退回「未创建」可重试；重试与核对都不重新发送已经发过的建表语句，除非状态已退回「未创建」。成功与已存在都要按列名与类型核对目标表并记录结果；物化、核对、重试三个端点在后端都校验 `dp:model:edit`。「已存在」不是成功：同一租户内一个（数据源，表名）只允许一条有效的物化记录；两个租户登记同一个物理库时同名表仍会相撞，页面与域文档都写明不建议跨租户共享物理库。
- 人员字段（负责人、联系人）：复用现有的人员选择组件及其目录不可用时的降级行为，不新增身份调用路径。

第 1 轮评审后的修订（五条 P1 的处置）：跨租户同名目标表——「已存在」不算成功、不发布、w-data 不读写该表的数据（本批只建表，核对只用只读的元数据发现），并在租户内保证（数据源，表名）唯一；DDL 凭据——从协调者做法改为待所有者决定，切片 11、12 以它为前置（所有者同日定为方案甲，见上）；隐藏菜单——统一为不建入口、权限并入数据元，原先「权限串登记在父菜单下」的写法作废；目标库——改为只能是数据源所配置的库，与数据源域契约一致；项目口径——每个用到的数据源的请求都带当前项目并经数据源域的同一套授权判定，核对与重试不例外。

## Task Route

- Type: `app-layer design change`（新业务域的行为）+ `architecture change`（新业务包与跨包依赖）+ `implementation-only change`（各切片）
- Owner Docs: 新建 docs/design/modeling-management.md（本批的域文档，第一个切片建档，之后每个切片更新对应段落）；`docs/design/datasource-management.md`（物化借用数据源能力处补一句指向）；同步 `docs/architecture/module-boundaries.md`（包表与跨包契约）、`docs/architecture/integration-and-transaction-patterns.md`（物化的未知结果对账）、`docs/design/domain-design-guidelines.md`（归属表）、`docs/design/feature-inventory.md`、`docs/design/roles-and-permissions.md`、`docs/context/codebase-map.md`、`docs/context/project-context.md`（新验证键）
- Skill Selection Basis: 切片实现遵循 `docs/guides/coding-conventions.md`；提交遵循 nop-git 技能的消息格式（切片提交不带 `AGE-Plan` 尾注）

## Infrastructure And Config Prereqs

批内长驻的开发环境由执行者用隔离运行器按需建立，只用隔离容器与合成数据。自检（L0）命令：

- 后端纯单测：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='<类名模式>'`
- 后端需要 PostgreSQL 或 Doris 的用例：`bash /scripts/isolated-doris-stack.sh --backend-tests '<类名模式>'`——这是切片 1 给运行器新加的放行模式（只起一次性数据库、按顺序应用全部迁移、运行指定用例；模式只接受不超过 80 个字符的类名模式——字母、数字、星号、逗号、点、井号、方括号、美元符，其余一律拒绝）。
- 运行器改动：`bash /scripts/test-isolated-doris-stack.sh`
- 前端：`cd apps/web && pnpm typecheck && pnpm lint && pnpm exec vitest run <本片的测试文件>`；提交前 `pnpm fmt:check`。

批次末验证键（L1，各跑一次，结果写进本单 Verification）：

| 键 | 命令 |
| --- | --- |
| `web` | `cd apps/web && pnpm check` |
| `runner` | `bash /scripts/test-isolated-doris-stack.sh` |
| `backend` | `bash /scripts/isolated-doris-stack.sh --backend`（隔离库 `mvn verify` 加 Doris 真实用例；切片 12 起加建模物化的 Doris 真实用例） |
| `migration` | `bash /scripts/verify-datasource-liquibase.sh`（应用实际 Liquibase 升级与备份恢复演练：仍然从头全量应用变更日志，只是把「升级前」的截断点从 `006` 挪到最新的变更集，切片 1 起改） |
| `admin` | 按 `docs/guides/runtime-environment.md` 重放覆盖层到新的空目录并以 JDK 21 执行 `mvn -pl :continew-server -am -Pfat-jar verify`；运行器经 `WDATA_ADMIN_JAR` 指向新包 |
| `browser` | `WDATA_E2E_BROWSER=<浏览器> WDATA_ADMIN_JAR=<admin 键构建的包> bash /scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'` |
| `modeling-browser` | `WDATA_E2E_BROWSER=<浏览器> WDATA_ADMIN_JAR=<admin 键构建的包> bash /scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'`（切片 14 新增的套件，切片 1 起登记为放行命令；须经 `WDATA_ADMIN_JAR` 指向 `admin` 键构建的包——运行器默认的包早于建模菜单，不设时套件在登录后找不到「数据建模」菜单，批次末首轮因此 exit=1） |
| `ledger` | `fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain modeling && fnm exec --using=22 node scripts/qdata-reference/ledger.mjs --check --domain datasource && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain modeling && fnm exec --using=22 node scripts/qdata-reference/anchors.mjs --check --domain datasource`（设 `QDATA_SNAPSHOT_DIR`） |
| `docs` | `fnm exec --using=22 node tools/check-doc-timeliness.mjs`、`fnm exec --using=22 node tools/check-doc-references.mjs`（带 `AGE_ALLOW_LINE_REFS=1`；`AGE_ACTIVE_DOC_FILES` 点名本单、路线图与交付时改动的其他 `docs/` 文档，批次末为 `docs/logs/index.md`、`docs/logs/2026/12-18-qdata-migration.md`、`docs/lessons/README.md` 与 `docs/lessons/06-verification-keys-must-carry-their-environment-preconditions.md`）、`fnm exec --using=22 node tools/plan-status.mjs --roadmap docs/roadmaps/qdata-migration-roadmap.md`、临时索引下的 `fnm exec --using=22 node tools/check-docs-garbled.mjs --blocking` |

每片的对照来源在台账 `docs/references/qdata-1.6.11/ledgers/modeling/` 的 menus.csv（菜单 id）、apis.csv（端点）与 pages.csv（按视图文件名检索）；视图与控制器的原文在 1.6.11 快照里按 pages.csv、apis.csv 的证据列取。每个切片提交时在能力清单 docs/references/qdata-1.6.11/capabilities/modeling.md 增加自己的行（菜单或页面 → 实现位置 → 测试），并更新域文档的对应段落。

## Phase 1 — 数仓规划（M6-WI25）

Targets: `/services/wdata-server`、`/scripts/isolated-doris-stack.mjs`、`/scripts/verify-datasource-liquibase.sh`、`/integrations/continew-admin` 的覆盖层、`apps/web`
Skill: `none`

- [x] Add: 切片 1 — 骨架与运行器。业务包 `tech.wdata.modeling` 的第一个只读端点（空列表即可）与 `ModuleBoundaryTest` 扩展；域文档建档（范围、配置与权限两节）；Admin 覆盖层登记一级菜单「数据建模」与 modeling-menu.sql 的第一个变更集；前端 API 客户端 apps/web/src/lib/api/modeling.ts 与一级路由；能力清单建档；运行器放开迁移文件数并新增 `--backend-tests` 模式，`verify-datasource-liquibase.sh` 的截断点改为最新变更集；两者的一次性用例与替身测试更新。
  自检：`bash /scripts/test-isolated-doris-stack.sh`、`bash /scripts/isolated-doris-stack.sh --backend-tests 'ModuleBoundaryTest'`、`bash /scripts/verify-datasource-liquibase.sh`、前端自检。
  - 做了什么：`tech.wdata.modeling` 骨架（`GET /wdata/modeling/data-layers`，权限 `dm:dataLayer:list`，空列表）；`ModuleBoundaryTest` 加 modeling 表归属与反向 import 两条守卫；运行器迁移清单改按 changelog.xml 解析并新增 `--backend-tests` 模式（替身测试 29 → 43 项）、放行 modeling 浏览器套件；`verify-datasource-liquibase.sh` 截断点改为取最新变更集；Admin 覆盖层 `modeling-menu.sql`（一级菜单 id `900000000000000030`，登记进 `db.changelog-wdata-postgresql.yaml`）；前端 `apps/web/src/lib/api/modeling.ts`、`/modeling` 路由与 2 项单测；域文档 `docs/design/modeling-management.md` 与能力清单 `docs/references/qdata-1.6.11/capabilities/modeling.md` 建档并登记，module-boundaries、roles-and-permissions、feature-inventory、domain-design-guidelines、codebase-map、project-context 同步。
  - 自检：`bash /Users/wuxi/workspace/w-project/w-data/scripts/test-isolated-doris-stack.sh` exit=0（43 项）；`bash /Users/wuxi/workspace/w-project/w-data/scripts/isolated-doris-stack.sh --backend-tests 'ModuleBoundaryTest'` exit=0（Tests run: 6, Failures: 0, Errors: 0, Skipped: 0）；`bash /Users/wuxi/workspace/w-project/w-data/scripts/verify-datasource-liquibase.sh` exit=0（29 断言五段全过）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/modeling-api.test.ts`、`pnpm fmt:check`、`pnpm build` 均 exit=0。
  - 留给下一片：切片 2 用 `007` 变更集建 `dm_data_layer` 与 `dm_data_layer_specification`（字段清单已从 `qdata-1.6.11-schema-fields.csv` 行 1448–1484 取得）；分层页替换 `/modeling` 骨架路由并把一级菜单 redirect 指向子页面；「新增分层时带出默认规范」按建层时同事务带出一条默认规范实现，规范按每层一条管理（与 qData 每层多条的规范列表不同，已记入能力清单与域文档）。
- [x] Add: 切片 2 — 数仓分层。表 `dm_data_layer` 与 `dm_data_layer_specification`（菜单 2702 及按钮）：分层列表（卡片或表格，含启停开关）、新增与修改对话框（名称、英文缩写、贴源 / 公共 / 应用三类、负责人、描述）、分层规范详情对话框（表前缀、业务大类英文缩写、负责人、启停）；新增分层时按 qData 的规则带出默认规范。权限 `dm:dataLayer:*`。
  自检：后端两类自检加前端自检。
  - 做了什么：迁移 `007-modeling-data-layer.sql`（两张表 + 租户内未删除名称唯一索引 + 每层一条有效规范的部分唯一索引，登记 changelog.xml）；后端分层列表（服务端分页、name/category 筛选、单列排序）、新增（同事务带出默认规范：负责人沿用、规范开启、前缀留空）、修改、启停（同值不写）、规范查询与保存（负责人经 IdentityClient 核验）；`ModelingDataLayerPostgresTest` 七个隔离 PostgreSQL 用例；菜单种子 `modeling-menu-002`（C 菜单 900000000000000031 与五个按钮，无导出/导入按钮）；前端 `/modeling/data-layer` 页面（列表、新增/修改抽屉、规范抽屉、人员目录降级），`PersonPicker` 上移到 `apps/web/src/components/` 供跨域复用；域文档、能力清单、feature-inventory、codebase-map 同步。
  - 自检：`mvn -q test -Dtest='ModuleBoundaryTest'` exit=0；`bash /scripts/isolated-doris-stack.sh --backend-tests 'ModuleBoundaryTest,ModelingDataLayerPostgresTest'` 首轮 exit=1（我方测试断言写错，修正测试），修正后 `bash /scripts/isolated-doris-stack.sh --backend-tests 'ModelingDataLayerPostgresTest'` exit=0（Tests run: 7, Failures: 0；同轮 ModuleBoundaryTest 在隔离环境 6/6）；`bash /scripts/verify-datasource-liquibase.sh` 前两轮 exit=1（切片 1 的截断点泛化遗留两处 005 状态假设，修正脚本），终轮 exit=0（29 断言五段全过）；`pnpm typecheck`、`pnpm lint`、`pnpm exec vitest run tests/modeling-api.test.ts`（2 项）、`pnpm fmt:check`、`pnpm build` 均 exit=0。
  - 留给下一片：切片 3 主题域用迁移 `008-modeling-theme-domain.sql`（已写好未提交），需要新增 `GET /wdata/modeling/data-layers/tree`（三类分组的层树，供「所属数仓分层」选择）；规范「每层一条」与 qData 每层多条的差异已记入能力清单，切片 13 的引用保护要覆盖「被模型引用的分层不可删」。
- [x] Add: 切片 3 — 主题规划。表 `dm_theme_domain`（菜单 2716 及按钮）：树（层级编码、上级）、所属数仓分层、负责人、启停。权限 `dm:themeDomain:*`。
  - 做了什么：迁移 `008-modeling-theme-domain.sql`（`dm_theme_domain`，租户内有效记录的层级编码唯一索引）；`/wdata/modeling/theme-domains` 的树、新增、修改、启停——层级编码按 qData 规则由服务端派生，换上级时整棵子树重编码，停用级联到全部下级、启用要求上级已启用，上级与所属分层先校验存在；`/wdata/modeling/data-layers/tree` 按三类分组返回分层供建模表单复用；菜单种子 `modeling-menu-003`；前端 `/modeling/theme-domain` 树表页面（搜索、展开全部、新增与添加下级抽屉、启停确认）；域文档、能力清单与 feature-inventory 同步。执行者被额度切断时留下的服务代码由协调者补齐端点、并发编码冲突的处理与测试。
  - 自检：`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` 未单跑；`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest'` 首轮 exit=1（测试代码里把 void 调用喂给 `Supplier`，编译不过，改用自定义函数式接口），第二轮 exit=2（Doris 合成对象初始化的瞬态 `ERROR 1105`，与本片无关），第三轮 exit=0（Tests run: 20, Failures: 0, Errors: 0, Skipped: 0）；`pnpm exec vite build` exit=0（重新生成路由树）；`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（4 项）。
  - 留给下一片：数据分域、类目与业务分类的树表页面可以照 `theme-domain` 的列定义与表单写；`ModelingService` 已有分层与主题域两组方法，再往里加会更难读，从切片 4 起每个实体单独一个 Service 与 Controller；删除入口留给切片 13，引用保护要覆盖「被模型引用的主题域不可删」。
- [x] Add: 切片 4 — 数据分域。表 `dm_data_domain`（菜单 2695 及按钮）：列表、新增与修改对话框、启停。权限 `dm:dataDomain:*`。
  - 做了什么：迁移 `009-modeling-data-domain.sql`（名称在租户内未删除记录上唯一）；新建 `DataDomainController` / `DataDomainService`（`/wdata/modeling/data-domains` 服务端分页、`name` 模糊与 `engName` 精确筛选、单列排序、新增、修改、启停）；建模服务共用的租户参数、负责人核验、错误形状与时间读取抽到包内的 `ModelingSupport`；菜单种子 `modeling-menu-004`；前端 `/modeling/data-domain` 页面（筛选、新增/修改抽屉、启停确认）；qData 的独立详情弹窗不另建、字段由编辑抽屉展示；域文档、能力清单与 feature-inventory 同步。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest'` 首轮 exit=1（我方一条用例把默认排序当成升序，改为按编号取行），第二轮 exit=0（Tests run: 25, Failures: 0, Errors: 0, Skipped: 0）；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（5 项）。
  - 留给下一片：类目与业务分类的树页面照 `theme-domain` 的写法；分页列表照 `data-domain` 的写法（列定义用 Context 取动态值，不用闭包工厂）。
- [x] Add: 切片 5 — 简单类目。建模域内的类目表（编码、名称、上级、排序、启停）与「类目管理」页（权限 `dm:category:*`，菜单为本域新增，不在 qData 种子里），以及供其他表单使用的类目树选择。
  - 做了什么：迁移 `010-modeling-category.sql`（表 `dm_category`，租户内未删除记录的类目编码唯一索引）；`CategoryController` / `CategoryService`（`/wdata/modeling/categories` 的树、新增、修改、启停；同级按排序值再按编码排列；上级不能选自身或其后代）；菜单种子 `modeling-menu-005`；前端 `/modeling/category` 树表页面（搜索、展开全部、新增与添加下级抽屉、启停确认）；域文档、能力清单与 feature-inventory 同步。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest'` 首轮 exit=1（我方一条用例把排序值相同的两个子类目的先后写反，改为按编码断言），第二轮 exit=0（Tests run: 33, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（6 项）。
  - 留给下一片：类目编码创建后不可修改（数据元、标准、逻辑模型按 `cat_code` 引用），切片 7、9、10 的类目下拉要用 `/wdata/modeling/categories`，停用的类目不进下拉；「供其他表单使用的类目树选择」在切片 7 第一个用到时落成可复用组件；切片 13 的引用保护要覆盖「被数据元、标准或模型引用的类目不可删」。
- [x] Add: 切片 6 — 业务分类与分类-域关联。表 `dm_business_category` 与 `dm_business_domain_rel`（菜单 2750 及按钮）：树（名称、英文缩写、上级、负责人）、详情（基本信息、关联的数据分域、名下模型）。权限 `dm:businesscategory:*`。
  - 做了什么：迁移 `011-modeling-business-category.sql`（业务分类表与关联表）；`BusinessCategoryController` / `BusinessCategoryService`（树、详情、新增、修改、启停——层级编码、换上级重编码、停用级联与启用前置同主题规划；启用中的分类不可修改；关联的数据分域整体替换并逐个校验）；主题域的层级编码逻辑抽成包内共享的 `HierarchyCodes`（主题域 7 个用例不改断言，全过）；菜单种子 `modeling-menu-006`；前端 `/modeling/business-category` 树表页面（关联数据分域的标签、新增与添加下级抽屉、详情抽屉、启停确认）与共享的数据分域多选；域文档、能力清单与 feature-inventory 同步。详情里的「名下模型」要等切片 10 的逻辑模型，届时补进详情抽屉。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest'` 首轮 exit=1（详情查询的列偏移写错，读到不存在的第 4 列），第二轮 exit=0（Tests run: 41, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（7 项）。
  - 留给下一片：切片 10 给业务分类详情补「名下模型」；切片 13 的引用保护要覆盖「被模型引用的业务分类不可删」，删除分类时一并处理它的关联行；qData 详情页的「资产」页签属于数据治理域，留给批次 B 或优化阶段。

## Phase 2 — 数据标准（M6-WI25）

Targets: `/services/wdata-server`、`apps/web`、Admin 覆盖层
Skill: `none`

- [x] Add: 切片 7 — 数据元与代码表（通用页面）。表 `dp_data_elem`、`dp_data_elem_code`、`dp_code_map`（菜单 2315 与 2771 及按钮）：列表按类型（数据元 / 代码表）、类目、状态筛选；新增与修改对话框（编码、名称、英文名称、类目、类型、字段类型、责任人、联系电话、状态、备注）；详情含代码字典与代码映射两个页签。代码字典与代码映射的端点对应隐藏菜单 2390、2383 名下的能力，权限并入数据元。权限 `dp:dataElem:*`。
  - 做了什么：迁移 `012-modeling-data-element.sql`（数据元、代码字典、代码映射三张表，各自的部分唯一索引）；`DataElementService`（类目树过滤的列表、详情、新增、修改、启停；类型创建后不可改；类目必须存在且启用；字段类型按 qData 字典的 15 个值校验）与 `DataElementCodeService`（代码字典与映射的增删改查，只对代码表开放；被映射引用的代码值不能改值或删除；删除是逻辑删除）；菜单种子 `modeling-menu-007`（只建「标准数据元」一个入口）；前端 `/modeling/data-element` 页面（左侧类目树、筛选、分页列表、新增/修改抽屉、带页签的详情抽屉）、共享的类目树面板与可编辑子表；域文档、能力清单（三行：数据元页面、代码表入口、代码字典与映射）与 feature-inventory 同步。切片 5 留下的「类目树选择」落成 `category-tree.tsx`。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest'` 首轮 exit=1（我方用例的两处错，加上服务里一个真实缺陷——代码表检查的 SQL 参数名写错，4 个用例报错），第二轮 exit=0（Tests run: 49, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（8 项）。
  - 留给下一片：切片 8 在同一个详情抽屉里加「规则关联」「资产关联」两个页签，子表组件 `element-sub-table.tsx` 可直接复用；切片 9 给表单加「引用标准」并把 `document_id` 接上；切片 13 的引用保护要覆盖「被模型字段引用的数据元不可删」。
- [x] Add: 切片 8 — 规则关联与资产关联。表 `dp_data_elem_rule_rel` 与 `dp_data_elem_asset_rel`：数据元详情的稽核 / 清洗规则页签（按规则编码登记关联并保存快照，对应隐藏菜单 2376 名下的能力）与资产页签（带当前项目，经数据源域的公开服务面选数据源、表、字段；对应停用菜单 2368）。两个页签的端点都不设自己的权限串，查询要 `dp:dataElem:query`，写入要 `dp:dataElem:edit`；资产关联随数据元的权限可见是有意并入，域文档写明。
  - 做了什么：迁移 `013-modeling-data-element-relations.sql`（规则关联、资产关联两张表与各自的部分唯一索引）；数据源域新增两个公开方法 `DatasourceService.discoverable`（当前项目内可发现的数据源）与 `discoverColumn`（能否发现某个字段，判定与发现类端点相同），没有新的 HTTP 端点；建模侧 `DataElementRelationService` / `DataElementRelationController`（规则关联的增删改查、资产关联的增删查与候选数据源；资产关联的发现调用放在写入事务之外，数据源域的拒绝原样透传）；前端数据元详情抽屉新增「规则关联」「资产关联」两个页签（数据元与代码表都有），资产关联用级联选择对话框（数据源 → 表 → 字段），取工作台的当前项目；两份域文档（建模、数据源）、能力清单与 feature-inventory 同步。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest,DatasourceDiscoverPostgresTest'` 前三轮 exit=1（资产关联把数据源编号当字符串绑定到 bigint 列；数据源侧用例的负责人误用了租户 0 的身份、同一租户下三个数据源连接信息相同；建模侧用例对已抛异常的桩再次 `when(...)` 时桩在 `when` 里触发），第四轮 exit=0（Tests run: 54, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（9 项）。真实浏览器里的资产关联（真实项目、真实数据源的发现）留给切片 14 的建模浏览器套件。
  - 留给下一片：切片 11、12 的物化沿用 `discoverable`（只取 Doris 类型）与数据源域的授权判定；切片 13 的引用保护不涉及这两张关联表（它们随数据元一起处理）。

## Phase 3 — 标准登记与逻辑模型（M6-WI25）

Targets: `/services/wdata-server`、`apps/web`、Admin 覆盖层
Skill: `none`

- [x] Add: 切片 9 — 标准登记。表 `dp_document`（菜单 2675 至 2679 并成一个页面）：四类标准的页签、按编码与名称检索、新增与修改对话框（编码、名称、类目、类型、状态、发布机构、版本、发布 / 实施 / 废止日期、文件地址文本）、详情（基本信息、引用该标准的数据元、模型）。权限 `dp:document:*`。
  - 做了什么：迁移 `014-modeling-standard.sql`（标准表，租户内有效记录的编码唯一索引）；`StandardController` / `StandardService`（四类标准一个端点加类型筛选、默认按编码排序、详情、新增、修改、引用该标准的数据元）；数据元的「引用标准」接上（`documentId`，新增引用时校验标准存在、原引用不重复校验、传空清除）；前端 `/modeling/standard` 页面（类型页签、检索、分页列表、登记/修改抽屉、详情抽屉），数据元表单与详情里的引用标准；菜单种子 `modeling-menu-008`；域文档、能力清单与 feature-inventory 同步。详情里的「模型」要等切片 10 的逻辑模型，届时补进详情抽屉。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest,DatasourceDiscoverPostgresTest'` 前三轮 exit=1（测试的两处笔误，加上服务里两处真实缺陷——更新数据元时「引用标准」的三元表达式把 `Long` 与基本类型混用、没有引用时空指针，以及传空不能清除引用），第四轮 exit=0（Tests run: 59, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（11 项）。
  - 留给下一片：切片 10 给标准详情补「模型」页签、给业务分类详情补「名下模型」；切片 13 的引用保护要覆盖「被数据元引用的标准不可删」。
- [x] Add: 切片 10 — 逻辑模型与模型字段。表 `dp_model` 与 `dp_model_column`（菜单 2307、2354 及按钮）：按类目的树与列表、按表类型 / 创建方式 / 发布状态筛选；新增与修改对话框（模型编码、模型名称、类目、表类型；非应用表选数仓分层、数据分域、业务分类，应用表选主题域；数据源、联系人、联系电话、描述、备注）；模型详情的字段页签（字段列表、新增与修改对话框、主键、必填、类型 / 长度 / 小数位、默认值、排序、关联数据元、启停）；启停开关。权限 `dp:model:*`、`dp:model:modelcolumn:*`。
  - 做了什么：迁移 `015-modeling-model.sql`（模型表与字段表，各自的唯一索引）；`ModelService`（归属随表类型校验——新引用必须存在且启用、未变的引用不重复校验、表类型不可改；模型编码在租户内唯一）与 `ModelColumnService`（字段在模型内唯一、数据类型与关联数据元校验、启停），以及业务分类与标准的反向引用；前端 `/modeling/model` 页面（类目树、筛选、分页列表、新增/修改抽屉、带「模型字段」页签的详情抽屉），业务分类详情补「名下模型」、标准详情补「引用该标准的模型」；子表组件加了表单校验与可选删除；菜单种子 `modeling-menu-009`；域文档、能力清单与 feature-inventory 同步。表单里的「数据源」不在新增时选：qData 的新增表单也没有数据源字段，它在物化时才定（切片 11）。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Modeling*PostgresTest,ModuleBoundaryTest,DatasourceDiscoverPostgresTest'` 前两轮 exit=1（我方用例的六处错：关键字大小写、行序假设、测试数据缺必填列、模型没带上标准引用、跨租户计数写错），第三轮 exit=0（Tests run: 65, Failures: 0, Errors: 0, Skipped: 0）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（12 项）。
  - 留给下一片：切片 11、12 的发布与物化从 `dp_model.datasource_id` 起步，模型的 `status` 只在物化成功时置为已发布；切片 13 的引用保护要覆盖「有字段的模型」「被模型字段引用的数据元不可删」与字段的删除。

## Phase 4 — 发布与 Doris 物化链（M6-WI26）

Targets: `/services/wdata-server`、`apps/web`、Admin 覆盖层、`/scripts/isolated-doris-stack.mjs`、`docs/architecture/integration-and-transaction-patterns.md`
Skill: `none`

- [x] Add: 切片 11 — 发布模型与物化记录。表 `dp_model_materialized`（菜单 2731 及按钮）：已发布模型列表（模型编码、名称、状态、数据源、执行日志）；物化对话框（带当前项目，选当前项目内可用的 Doris 数据源；目标库只读显示为该数据源配置的库；预览将要执行的 DDL，只读）；日志对话框（执行 SQL 与结果信息）；「核对」入口只对「创建中」的记录可用。入口权限 `dp:releaseModel:list`，动作权限 `dp:model:edit`。
- [x] Add: 切片 12 — Doris 物化链。按「批次决定」的物化契约实现：DDL 生成（字段类型到 Doris 类型的映射写进域文档）、数据源域新增一个经授权的建表执行入口（授权判定复用发现类方法的同一套规则）、存在性预检、五态状态机、租户内（数据源，表名）唯一、超时与中断后的「核对」只查询、重试不重发、成功与已存在后的列核对。运行器为真实用例准备一个有建表权限的 Doris 账号与一次性库（凭据只经环境注入），把该用例加进 `--backend` 的派发，并把同一账号经环境提供给浏览器套件。故障用例：SQL 出错记「失败」并保留脱敏信息；响应丢失停在「创建中」、重试不重发、核对后落定；目标表已存在记「已存在」且不发布、不执行；列不一致记「失败」；无建表权限的账号记「失败」且错误里不出现凭据；跨租户同名表第二个租户只得到「已存在」。契约写进 `docs/architecture/integration-and-transaction-patterns.md` 与两份域文档。
  - 做了什么（切片 11、12 合为一次提交：记录表、页面与物化链共用同一批服务与自检）：迁移 `016-modeling-materialization.sql`（物化记录表，租户内（数据源，表名）在有效记录上唯一）；数据源域三个新的公开方法——`discoverable` 多带所配置的库、`tableShape`（只读的表形状核对，类型带精度与小数位）、`createTable`（只接受针对本数据源库的恰一条 `CREATE TABLE`），以及连接器策略的写连接 `withWriteConnection` 与 `DorisDatasourceConnector.executeCreateTable`（把驱动原文丢弃，只分「已执行 / 被拒绝 / 结果未知」）；建模域 `Ddl`（语句生成）与 `ModelMaterializationService`（认领在短事务里完成、预检与执行在事务外、核对只读、重试只在未创建或失败时发送、成功后列核对并发布）；运行器新增 `wi18_writer`（可建表）与 `wi18_viewer`（只读）两个账号和一次性库 `wi18_modeling`，`--backend` 派发里加 `ModelingMaterializationDorisLiveTest`；前端 `/modeling/materialization` 页面（记录列表、发布对话框、日志、核对与重试）；菜单种子 `modeling-menu-010`；架构文档的未知结果归属、事务与凭据边界、测试归属，两份域文档、能力清单与 feature-inventory 同步。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Model*PostgresTest,*DiscoverPostgresTest,Module*Test,DdlTest,Doris*Exec*Test'` exit=0（Tests run: 80, Failures: 0, Errors: 0, Skipped: 0；其中物化状态机 6 例、语句生成 4 例、执行结果分类 5 例）；`bash scripts/isolated-doris-stack.sh --backend-tests 'ModelingMaterial*DorisLiveTest'` exit=0（真实 Doris 4 例）；`bash scripts/test-isolated-doris-stack.sh` exit=0（43 项）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（13 项）。真实 Doris 抓到两处替身没露出的问题：物化记录插入时模型编号按字符串绑定到 bigint 列，以及驱动报告的列类型不带精度与小数位（`DECIMAL`、`VARCHAR`），列核对改为用元数据里的长度与小数位拼回类型后再比。前几轮失败均为我方夹具与笔误（`--backend-tests` 的类名模式有 80 个字符上限、主题域缺必填的分层、只读账号连库都看不到）。
  - 留给下一片：切片 13 的引用保护要覆盖「有物化记录的模型不可删」；切片 14 的浏览器套件用运行器给的 `WDATA_E2E_DORIS_WRITER_*` 在界面上登记 Doris 数据源并走通发布。
- [x] Add: 删除与引用保护（所有者 2026-12-17 批准）：各实体的删除端点与删除按钮，逻辑删除加引用保护，引用保护的每一条都有用例。
  - 做了什么：九个 `DELETE` 端点（数仓分层、主题域、数据分域、业务分类、类目、数据元、标准、模型、模型字段），一律逻辑删除，各要自己的 `remove` 权限；引用保护只数本租户未删除的行，被引用时返回 409 并在信息里点名引用方；分层带走规范、数据元带走代码 / 映射 / 规则关联 / 资产关联、模型带走字段、业务分类带走与数据分域的关联行；启用中的业务分类不可删（与 qData 页面一致）；已发布或有物化记录的模型不可删字段、有物化记录的模型不可删。前端用共享的删除列与确认对话框（`delete-confirm.tsx`），八个列表页各包一层 `ModelingDeleteProvider`，字段页签打开删除。
  - 自检：`bash scripts/isolated-doris-stack.sh --backend-tests 'Model*PostgresTest,*DiscoverPostgresTest,Module*Test,DdlTest,Doris*Exec*Test'` exit=0（Tests run: 83, Failures: 0, Errors: 0, Skipped: 0；其中删除保护 3 例）；`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test-compile` exit=0；`pnpm exec vite build`、`pnpm typecheck`、`pnpm lint`、`pnpm fmt:check` 均 exit=0；`pnpm exec vitest run tests/modeling-api.test.ts` exit=0（14 项）。用例抓到并修掉一个真实缺陷：引用计数的 SQL 起初没带租户条件，会去数别的租户的引用（宁可错拒、不泄露数据，但仍是错的）。前几轮失败是我方夹具与笔误（权限集缺项、子类目那条期望写反、关联表没有删除标记列）。
  - 留给下一片：切片 14 的浏览器套件走一遍删除；物化记录的删除不在本批。

## Phase 5 — 批次收尾

Targets: `docs/`、`apps/web/e2e`
Skill: `none`

- [x] Add: 切片 14 — 建模浏览器套件与文档对齐。Playwright 套件 apps/web/e2e/modeling.spec.ts（配置 playwright.modeling.config.ts，真实 Admin 与业务服务）：有权限的管理员看得到「数据建模」菜单并走通分层 → 主题域 → 数据分域 → 业务分类 → 类目 → 数据元 → 标准 → 模型 → 发布到 Doris 的主流程，物化后目标表存在；无权限的成员看不到菜单且直接调用接口被拒绝。能力清单补齐本批全部行；台账里本批实现的行同步状态与证据，三个隐藏菜单及其 18 条按钮、标准登记的五个旧权限串按「有意不同」落定并写明去向，「已存在」不发布模型与 qData 不同的地方也记进台账；域文档与各跨域文档对齐。
  - 做了什么：`apps/web/e2e/modeling.spec.ts`（配置 `apps/web/playwright.modeling.config.ts`）一条串行用例，在隔离运行器起的真实 Admin、业务服务与一次性 Doris 上——管理员经抽屉建分层、主题域、数据分域、类目、业务分类并登记标准，数据元、模型与字段经接口建好在页面上核对，发布对话框预览建表语句并执行后记录为成功，经数据源元数据接口核对 Doris 里的表与列；另有日志对话框、模型与分层的删除保护、资产关联、访客的无权访问页与 403、操作员不在项目里 404 与成为项目管理员后可用。套件抓到一个真实缺陷并修掉（提交 `6f2367e`：发布对话框与模型字段页签的选项加载器请求 `size=200`，超过服务端上限 100 而返回 400）。文档：测试记录 `docs/testing/2026/12-17.md` 新增「建模功能批次的验证」一节；能力清单给走到的页面补上浏览器证据并新增一行；域文档新增「表与列」一节，补「配置与权限」的借用规则与「限制与未验证边界」。台账：菜单 90 行（已映射 40、有意不同 50）、接口 119 行（已实现并验证 67、有意不同 52）、字段 280 行（保留 238、经验证映射 7、明确未支持 35）逐行落定；页面 1136 行里浏览器套件走到的 17 行记已实现并验证、导入导出与两处不迁的表单项共 58 行记有意不同、其余 1055 行记待核对并由路线图新增的 WI54 承接；数据源台账 12 处锚点随 `DatasourceService` 的改动重新定位。
  - 自检：`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'` exit=0（1 passed）；`cd apps/web && pnpm check` exit=0、`pnpm e2e:typecheck` exit=0；`node tools/check-doc-timeliness.mjs`、`node tools/check-doc-references.mjs`（带本单与路线图的 `AGE_ACTIVE_DOC_FILES`）各 exit=0；`node scripts/qdata-reference/ledger.mjs --check --domain modeling` exit=0、`--domain datasource` exit=0，`node scripts/qdata-reference/anchors.mjs --check --domain modeling` exit=0、`--domain datasource` exit=0（设 `QDATA_SNAPSHOT_DIR`，2026-12-18 运行）。
  - 留给批次末：九个验证键各跑一次并写进 Verification；独立审计者与两位执行者及评审者都不同。

Exit Criteria:

- [x] 全部切片本地提交，每片的勾选处有三行小结（做了什么、自检命令与退出码、留给下一片的事）。
- [x] 上述验证键各跑一次并把结果写进 Verification；失败按新提交返修，不回滚切片。
- [x] 域文档、能力清单与台账同步，或写明「无需更新」的原因。

## Execution

- 首位执行者的句柄是 s-batchA-exec-01（切片 1、2；之后的交接见下面的 Previous executor 与 Executor 两行）。
- 协调者派发说明（2026-12-17）：执行者从切片 1 起按序做，每片自检后本地提交并勾选；做到切片 10 之后停下，等「待所有者决定」里的物化凭据一项有了答复再继续。
- 决定记录（切片 2）：`verify-datasource-liquibase.sh` 的截断点泛化后，「升级前」状态从「005 之前」变为「最新变更集之前」并从切片 2 起包含 006——脚本里三处「006 尚未应用」的断言（Doris 连接索引为 f、合法 Doris 行插入被 23514 拒绝）相应改写：索引断言改为 t，合法 Doris 行改为在升级前状态插入成功并随演练全程存在，对应重复插入与恢复阶段的断言改为 23505 名称冲突；「最新变更集未应用」由 history 计数与故障注入后 `id=<last_id>` 计数为 0 守住。命令与退出码见切片 2 小结。
- 决定记录（切片 1）：「新增分层时按 qData 的规则带出默认规范」落为——w-data 建层数据流在创建分层时按 qData 规范表单的默认值（负责人沿用分层负责人、状态取规范列默认 `1` 开启）同事务带出一条默认规范；规范按每层一条管理（详情对话框查看与修改），不再提供 qData 的每层多条规范列表与规范独立增删。qData 1.6.11 的分层页面本身没有分层新增入口（其树来自字典加既有行），w-data 的分层新增对话框是本批补齐的能力。
- 协调者记录（2026-12-17）：所有者定了物化凭据（方案甲，原话「用默认的已登记的数据源凭据」，见「批次决定」），派发说明里「做到切片 10 之后停下」的停下点取消。
- 协调者记录（2026-12-17，执行中断与收尾）：执行者在整理切片 2 的提交时被模型每周 / 月度使用上限打断（错误 1310，限额 2026-12-19 23:58:39 重置，不是 5 小时上限）。中断时的真实状态：切片 1 已提交；切片 2 已实现、自检并写了小结但未提交——它已用 `git add -A` 把切片 3 的部分内容混进暂存区，正在把三个共享文件的暂存拆成切片 2 的纯状态，工作树里 `ModelingModels.java` 被剥到一半（类末尾多出两个右花括号，编译不过）。协调者只读核对后收尾：去掉多余括号，`cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -q test -Dtest='ModuleBoundaryTest'` exit=0，`bash scripts/isolated-doris-stack.sh --backend-tests 'ModelingDataLayerPostgresTest,ModuleBoundaryTest'` exit=0（Tests run: 13, Failures: 0, Errors: 0, Skipped: 0），从执行者的暂存状态完成切片 2 的提交 `d77c85f`（前端各键未由协调者重跑，沿用小结里执行者的记录）。切片 3 的在途工作——迁移 `008-modeling-theme-domain.sql`、变更集登记、主题域的服务与模型代码——恢复为工作树里的未暂存改动，`mvn -q compile` exit=0，没有测试、没有自检、没有页面，待续做；测试代码尚未随编译核对。切片 3 之后未开始。
- Previous executor: s-batchA-exec-01
- Executor: s-batchA-coord-exec
- 协调者记录（2026-12-17，所有者原话「乙」）：执行者被每周 / 月度上限切断后，所有者选择由协调者直接接着做——协调者作为执行者（句柄 `s-batchA-coord-exec`）从切片 3 起按同一份批次单逐片实现、自检、本地提交与勾选；独立性由批次末的一位独立审计者保证（与两位执行者及评审者都不同）；当时判断审计须等额度重置（2026-12-19 23:58:39）之后进行，实际 2026-12-18 派发前探测到子代理已可用，审计于当日完成。

- 决定记录（切片 5）：类目编码创建后不可修改——数据元、标准与逻辑模型按类目编码引用类目，改编码会让引用悬空；qData 的类目可改编码，差异记入能力清单。类目表没有负责人列（批次单写的是「编码、名称、上级、排序的树」），启停不级联。

- 决定记录（切片 6）：qData 业务分类表上不迁的列——`owner_phone`（负责人电话由人员目录查询取得，与分层、主题域、数据分域一致）、`domain_id`（qData 页面的多选写的是关联表，这一列页面不写）；关联表上不迁的列——两个冗余的名称列（读取时关联取名称）与逐条关联的排序、描述、启停、删除标记和更新审计列（qData 页面对每条关联只保存数据分域编号）。关联的数据分域在保存时整体替换：被移除的关联行在同一事务内直接删除——关联行不是用户单独删除的记录，不适用切片 13 的逻辑删除。层级编码的逻辑从主题域代码里抽到包内的 `HierarchyCodes`，数字格式固定用 `Locale.ROOT`。

- 决定记录（切片 7）：qData 数据元表里页面不写的列不迁——`code`（表单没有编码字段、服务不生成，批次单表单里列的「编码」据此去掉）、`valid_flag`（页面用的是 `status`）、`person_charge` 与 `contact_number`（责任人存用户编号，电话由人员目录取得，与分层、主题域、数据分域一致）；代码映射不存代码名称，读取时从字典行取，所以被映射引用的代码值不能改值或删除（qData 没有这条保护）。代码与映射的删除是逻辑删除，属于所有者批准的「逻辑删除加引用保护」。字段类型不走 Admin 字典，按 qData 字典 `column_type` 的 15 个值在服务端校验、前端用同一份常量。

- 决定记录（切片 8）：qData 的资产关联指向资产目录（`da_asset`）里的表与字段编号，w-data 的资产目录尚未迁移，改为经数据源域的实时发现选字段，关联行保存数据源名称、类型与字段类型的快照；qData 表里不迁的列——`data_elem_type`（类型在数据元上）、`asset_id`、`column_id`，规则关联里的规则配置 JSON（`rule`）与 `name`（名称用 `rule_name`）。数据源域的两个新方法是服务面上的方法，不是端点，判定与发现类端点逐条相同，没有放宽。

- 决定记录（切片 9）：qData 的标准表单带文件上传，w-data 没有文件存储，改为文件名称与文件地址两个文本字段（附件上传待 M1-WI4）；qData 这四个菜单名下没有按钮权限，w-data 按本域其他页面的惯例登记五个按钮权限 `dp:document:list`、`query`、`add`、`edit`、`remove`；编码在租户内唯一且落库为大写（qData 没有这条约束）；`valid_flag` 列不迁。数据元表单的引用标准下拉取该类型按编码排序的前 100 条。

- 决定记录（切片 10）：qData 表里不迁的列——模型的 `table_case`（按分层规范生成表名建议的下拉，w-data 不做）、字段表的 `authority_dept`（权威部门）；`nullable_flag` 实际记录「是否必填」，w-data 的列名改为 `required_flag`。模型编码在租户内唯一、字段名称在模型内唯一（qData 没有这两条约束）。qData 的两个菜单指向同一页面，w-data 合为一个入口，字段的按钮权限沿用 qData 的权限串。业务分类与主题域的层级编码在模型上各存一份快照。

- 决定记录（切片 11、12）：qData 物化记录表里不迁的列——`datasource_type`（w-data 只支持 Doris）、`asset_id`、`valid_flag`（状态已经说明一切）、`release_mode`（只有手动发布）。建表语句是重复键表、按首列哈希分桶一个桶、单副本；默认值不进语句；主键列在最前并作为键，没有主键时取第一个启用的字段。结果未知的判定只认驱动明确报告的超时与发送后的连接异常，其余数据库错误都记「失败」（Doris 的建表对客户端是原子的）。数据源域对建表语句的防护：恰一条 `CREATE TABLE`、库名必须等于数据源登记的库、去掉注释后不得含建表以外的关键字。失败原因里的「没有建表权限」「目标表已存在」除了错误代码还按驱动文本识别，但文本本身不出数据源域。隔离运行器多建两个账号：`wi18_writer`（`wi18_modeling` 库的建表与查询）与 `wi18_viewer`（只读），环境变量前缀 `WDATA_E2E_DORIS_WRITER_`、`WDATA_E2E_DORIS_VIEWER_`。

- 决定记录（切片 13）：引用保护只数本租户未删除的行；业务分类与数据分域的关联行随业务分类删除（关联表没有删除标记列，与修改时整体替换同一做法）；启用中的业务分类不可删（qData 页面的规则，引用检查在前）；有物化记录的模型不可删、已发布或有物化记录的模型不可删字段；物化记录本身不提供删除（保留为历史）。

- 决定记录（切片 14）：台账同步的范围按所有者 2026-12-17 的决定（功能批次优先，逐项对照与打磨放优化阶段）——菜单、接口、字段三份台账逐行落定；页面台账只把浏览器套件走到的行记「已实现并验证」，导入导出与两处不迁的表单项记「有意不同」，其余行记「待核对」并由路线图新增的 WI54（建模域优化）承接，因为 WI25、WI26 随本批关闭后不能再承接待核对的行。三个隐藏菜单（2376、2383、2390）与停用菜单 2368 及其按钮按「有意不同」落定（能力并入数据元详情，权限并入数据元）；标准登记的五个旧权限串按「有意不同」落定（并入 `dp:document:*`）；「已存在」不执行也不发布记在 `apis.csv` 的两个物化端点行。借用数据源能力的权限规则（平台的项目查询与数据源查询权限，加项目成员身份）写进域文档「配置与权限」。当前项目只保存在页面内存、整页加载后要重新选择是工作台的既有行为，套件按此每打开一个页面就重新选项目，本批不改。

- 协调者记录（批次末返修，2026-12-18）：`backend` 键首轮 exit=1——`mvn verify` 201 项全过，运行器随后单独派发的 `ModelingMaterializationDorisLiveTest` 4 项里 3 项因「目标表已存在」失败：这个类按隔离栈的环境变量启用，在 `mvn verify` 里已经跑过并留下了表，清理没有删 Doris 里的表。返修提交 `49787ee`（用例结束后删自己建的表，运行器给 `wi18_writer` 补 `DROP_PRIV`）；第二、三轮也 exit=1（第二轮是为读取失败报告原样重跑，第三轮是只加了清理、还没补权限时的 4 项错误），第四轮 exit=0。`ledger` 键的快照：HTTPS 全量克隆在当时的链路下失败（约 15–25 KB/s，`early EOF`），改经 SSH 取固定提交的无 blob 稀疏克隆，只取台账读取的文本源码；台账工具原先用 `git ls-tree -l` 取每个 blob 的大小，对无 blob 的克隆会逐个取回全仓库的文件内容，提交 `1c77576` 改为只在非稀疏克隆上请求大小，三个工具测试文件 14 项通过。`modeling-browser` 键首轮 exit=1 是验证命令的环境前置：没有设置 `WDATA_ADMIN_JAR`，运行器用了早于建模菜单的默认 Admin 包；按 `admin` 键重放并构建新包（exit=0）后，两个浏览器键都以新包重跑通过，前置条件写进 `docs/context/project-context.md` 与本单的验证键表。三次返修都不改产品代码；逐项经过记在测试记录 `docs/testing/2026/12-17.md` 的「批次末返修」与「台账同步」。
- 协调者记录（闭环审计后的返修，2026-12-18）：第一轮闭环审计通过（零 P0、零 P1），五条 P2 与七条 P3 里在推送前改掉的部分——跨域基线文档对齐（`system-baseline.md`、`app-overview.md`、`codebase-map.md` 与 `project-context.md` 的两条命令行）；台账总览的散文与三个隐藏菜单行的备注改为裁定后的表述（此前重新生成台账时误把总览的散文还原成了旧版）；真实后端套件的防泄漏规则补上建模套件（`codebase-map.md` 的 Playwright 一行），`modeling.spec.ts` 对行的断言由 `toContainText` 改为 `getByText` 加 `toBeVisible`，并补跑 `pnpm e2e:diagnostics`；批次基线按定义更正为 `d99aa0a`（审计者实际审的是 `d99aa0a..HEAD`）；键表里两个浏览器键的命令带上环境变量，`docs` 键写明点名的文件；日志按一天一文件挪到 `docs/logs/2026/12-18-qdata-migration.md`。留给 WI54 的：发送前就被数据源域拒绝的建表请求目前记成「创建中 / 结果待核对」（P2，安全方向上的提示准确性）；路线图 Batches 节里「留在总览待裁定」一句已改为「不迁、不建入口」，WI25、WI26 的证据指针指向 `docs/logs/2026/12-18-qdata-migration.md`。

## Draft Review Record

- dispatch review #review-batchA-2026-12-17-1300-modeling-feature-batch-plan-1-7769fd57 to s-batchA-review-01
- 2026-12-17：iteration 1，共识 reject #review-batchA-2026-12-17-1300-modeling-feature-batch-plan-1-7769fd57
- dispatch review #review-batchA-2026-12-17-1300-modeling-feature-batch-plan-2-5e9e089c to s-batchA-review-01
- 2026-12-17：iteration 2，共识 pass #review-batchA-2026-12-17-1300-modeling-feature-batch-plan-2-5e9e089c

## Verification

批次末（2026-12-18）各键的命令与逐项结果；浏览器键以 `WDATA_E2E_BROWSER` 指向系统 Chrome、`WDATA_ADMIN_JAR` 指向 `admin` 键构建的 `_tmp/continew-admin-batchA-final/continew-server/target/continew-admin.jar` 运行，台账键以 `QDATA_SNAPSHOT_DIR` 指向固定提交的无 blob 稀疏克隆运行。

- `web`：`cd apps/web && pnpm check` exit=0（oxfmt、oxlint 0 警告 0 错误、tsc、Vitest 25 个文件 215 项、生产构建）。
- `runner`：`bash scripts/test-isolated-doris-stack.sh` exit=0（43 项，0 失败）。
- `backend`：`bash scripts/isolated-doris-stack.sh --backend` exit=0（`mvn verify` 201 项、0 失败、0 错误、跳过 2 项真实 DolphinScheduler 用例；`DorisDatasourceConnectorLiveTest` 7 项；`ModelingMaterializationDorisLiveTest` 4 项；`WI18 cleanup verified`）。四轮里前三轮 exit=1（原因与返修见 Execution 的批次末返修记录与测试记录「批次末返修」），第四轮 exit=0。
- `migration`：`bash scripts/verify-datasource-liquibase.sh` exit=0（29 项断言五段全过，`isolated PostgreSQL removed`）。
- `admin`：重放覆盖层到新的空目录并以 JDK 21 执行 `mvn -pl :continew-server -am -Pfat-jar verify` exit=0（BUILD SUCCESS，3 分 56 秒，`continew-server` 测试 96 项 0 失败）。
- `browser`：exit=0（项目关联探针 `9/9 checks passed.`，权限套件 26 passed）。
- `modeling-browser`：exit=0（1 passed）。首轮 exit=1（没有设置 `WDATA_ADMIN_JAR`），见 Execution。
- `ledger`：`ledger.mjs --check --domain modeling` 与 `datasource` 各 exit=0，`anchors.mjs --check --domain modeling` 与 `datasource` 各 exit=0（内容核对 734 与 515 处、漂移 0）。
- `docs`：`check-doc-timeliness.mjs`、`check-doc-references.mjs`（`AGE_ALLOW_LINE_REFS=1`，`AGE_ACTIVE_DOC_FILES` 点名批次单、路线图、`docs/logs/index.md`、`docs/logs/2026/12-18-qdata-migration.md`、`docs/lessons/README.md` 与经验 06，共 82 份活跃文档）、临时索引下的 `check-docs-garbled.mjs --blocking`（疑似 0）、`plan-status.mjs --roadmap` 各 exit=0。
- 闭环审计后返修的重跑：`modeling-browser` 键以改后的套件重跑 exit=0（1 passed）；`web` 键重跑 exit=0；`cd apps/web && pnpm e2e:diagnostics` exit=0、`pnpm e2e:typecheck` exit=0；`ledger` 键四个检查在返修后的树上各 exit=0（建模域内容核对 0 漂移）；`docs` 键重跑各 exit=0。其余键的输入没有变化，沿用上面的结果。

- payload e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2 base=b988279c0b9d9b2f1d06a143635f41b80fc17aa8 paths=["docs/lessons/06-verification-keys-must-carry-their-environment-preconditions.md","docs/lessons/README.md","docs/logs/2026/12-17-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md","docs/roadmaps/qdata-migration-roadmap.md"]
- pass web batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass runner batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass backend batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass migration batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass admin batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass browser batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass modeling-browser batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass ledger batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- pass docs batchA-2026-12-17-1300 exit=0 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2
- payload f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327 base=651b4af1b4de5d3ad743196de74bfca41503bdec paths=["docs/lessons/06-verification-keys-must-carry-their-environment-preconditions.md","docs/lessons/README.md","docs/logs/2026/12-18-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md","docs/roadmaps/qdata-migration-roadmap.md"]
- pass web batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass runner batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass backend batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass migration batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass admin batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass browser batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass modeling-browser batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass ledger batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- pass docs batchA-2026-12-18-0150 exit=0 payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327
- payload 3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2 base=683d777542a3a5d28042eb59eb6f34c221e3a110 paths=["docs/lessons/06-verification-keys-must-carry-their-environment-preconditions.md","docs/lessons/README.md","docs/logs/2026/12-18-qdata-migration.md","docs/logs/index.md","docs/plans/qdata-migration/2026-12-17-1300-modeling-feature-batch-plan.md","docs/roadmaps/qdata-migration-roadmap.md"]
- pass web batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass runner batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass backend batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass migration batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass admin batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass browser batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass modeling-browser batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass ledger batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2
- pass docs batchA-2026-12-18-0200 exit=0 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2

## Closure

- dispatch audit #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-1-76776bf6 to s-batchA-audit-01
- accepted #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-1-76776bf6: passes closure audit——14 个切片全部勾选，小结与提交逐片相符（派发给出的基线 be1936a 在切片 1、2 之后，实际按批次单定义以 d99aa0a..HEAD 审全部 20 个提交）；九个验证键的 pass 行都有 _tmp 下的真实运行输出支撑，审计者独立重跑 runner、台账四条、docs 三条与不连库单测均 exit=0；零 P0、零 P1，P2 四条（system-baseline / app-overview / codebase-map / project-context 未随批次对齐，台账总览与路线图仍把已落定事项写成待裁定，物化在发送前被数据源域拒绝时记成创建中，派发基线标注有误）由 WI54 与本回执承接，P3 记在审计报告 payload=e979b5931cabcc48e428871e24a5804273f3d805f2c9a193b0fe3b8cf37450a2 ownership=whole-files
- dispatch audit #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-2-b3fe1cc9 to s-batchA-audit-01
- accepted #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-2-b3fe1cc9: passes closure audit（第 2 轮窄范围复核）——返修属实且未引入 P0 / P1：payload f9b8a08b 与 base 651b4af 对得上，未提交的只有六个交付文件；提交 651b4af 的四份基线文档、台账总览与三个隐藏菜单行、套件断言改法（对行只用 getByText 加 toBeVisible，两处 toContainText 只在 pre 上）与代码现状一致（迁移 16 个、mvn verify 201 项、Vitest 25 个文件 215 项、建模用例 60+6+4+4），重跑存档（建模浏览器第 6 次 exit=0、diagnostics exit=0、web exit=0）与审计者独立重跑（台账四条、docs 三条、runner 43 项、e2e:typecheck）均 exit=0；P2-4 由 WI54 承接；新增 P3 六条不阻断——路线图 WI25、WI26 的 Evidence 仍指向 12-17 日志而交付记录已在 12-18 日志，批次单返修记录里「路线图 Batches 节一句随 WI54 改写」已过时（该句已改），docs 键点名的文件缺 12-18 日志，能力清单数仓分层一行仍留「删除随切片 13」，system-baseline 把 modeling 包只写成用 TransactionTemplate（实际两者都用），返修后台账键的重跑此前没有存档（已由本次重跑补上） payload=f9b8a08bba1e08cd043a2ff9c1a94c2141a6e9a40cd22ad52244cf2bfa2fc327 ownership=whole-files
- dispatch audit #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-3-f5811792 to s-batchA-audit-01
- accepted #audit-batchA-2026-12-17-1300-modeling-feature-batch-plan-3-f5811792: passes closure audit（第 3 轮交付前复核）——第 2 轮六条 P3 的处理全部属实：路线图 WI25、WI26 的证据指针，批次单返修记录里那句过时的话，docs 键点名的六个文件（82 份活跃文档），能力清单的措辞与 system-baseline 对 modeling 事务方式的表述（提交 683d777，与两个 TransactionTemplate 使用方 DataElementRelationService、ModelMaterializationService 相符），台账键的最终存档；payload 3cabf6f6 与 base 683d777 对得上，未提交的只有六个交付文件；审计者在最终树上重跑台账四条与 docs 三条均 exit=0（734 与 515 处、漂移 0，82 份）；零 P0、零 P1，余下一条 P3（能力清单数仓分层一行里「删除见…一行」重复出现两次）按约定由 WI54 承接，不再返修 payload=3cabf6f6b4a1092e25ca0a76ee05fad847fc63a59308e1845171960dbba07fe2 ownership=whole-files

## Deferred But Adjudicated

## 增量待办

上游 v2.0.0 相对 1.6.11 在建模域的变化，立项时由信息性差分得出，只作信息；涉及本批能力的在批次内看一眼，其余留到优化阶段或所有者决定换基线时处理。

- 差分口径：v2.0.0 为标签对应的提交 `bb79a0c1ba47787e2ec15b1581349322374c4cbc`，对两个提交的 tree 做只读比较；报告由协调者会话留存，不进仓库。
- dp 建模栈没有变化：`qdata-module-dp` 的端点 85 → 85，物化控制器与其服务实现逐字节一致，15 张建模与标准表没有列的增删。标准、数据元、逻辑模型与物化按 1.6.11 迁移，仍然如实描述上游 2.0.0 里的这一部分。
- 上游在 `qdata-module-dm` 里平行新建了一套新一代建模域（控制器 6 → 31、端点 50 → 254、新增 31 张 `dm_` 表、6 个 C 菜单与 41 条按钮）；数据分域（2695）、主题规划（2716）、业务分类（2750）三个菜单在 2.0.0 被停用，主题域以新组件与新权限串重新出现；「发布模型」的前端组件改指 dm 侧的新实现（状态枚举化、schema 预检、批量发布入口）。
- 对本批的影响：不改变对照基线，切片照常。切片 3、4、6 对应的三个菜单上游已停用，本批仍按 1.6.11 实现（模型的表单引用它们）；要不要追平新一代建模域由所有者决定（换基线属受保护区域），放在建模域的优化阶段或规划后续批次时处理。
