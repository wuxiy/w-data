---
status: active
mission: qdata-migration
work-item: M4-WI18
verify: [backend, migration, doris, frontend, browser, ledger, docs]
---

# M4-WI18 Doris 数据源接入计划

> Source: `docs/roadmaps/qdata-migration-roadmap.md` M4-WI18；`docs/analysis/2026-12-07-1141-datasource-type-system-and-doris.md`；所有者裁定：独立交付 Doris，其他类型不迁移。

## Current Baseline

- 所有者确定以 qData 1.6.11 固定提交 `389fd38ba9356273d38a95f09754611a4df77419` 为业务对照，并优先交付 Doris；WI46 已独立闭环并在本地提交 `2defc7a` 交付来源清单、数据源台账和直接 / 传递依赖静态对照。1.6.9 的证据不自动证明 1.6.11 运行结果。当前 PostgreSQL 切片支持登记、连接测试、项目分配及项目内表列发现，Doris 尚未接入；范围与项目权限见 `docs/design/datasource-management.md`。
- `services/wdata-server/src/main/resources/db/migration/005-datasource.sql` 对类型、配置 JSON 和连接唯一索引有 PostgreSQL 约束；`DatasourceModels`、`DatasourceService`、`PgDatasourceConnector` 及前端类型/表单也体现 PostgreSQL 假设。PostgreSQL 的连接器使用 JDBC 元数据和 `getPrimaryKeys`；表列接口带 schema 参数。
- 新版 [Doris 类型声明](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/constants/DbType.java#L168)使用 MySQL JDBC URL，不能据此推定驱动运行行为。隔离实例的前置调查见 `docs/analysis/2026-12-12-1043-doris-jdbc-isolated-probe.md`：4.1.5 在关闭 BE 文件缓存后运行，Connector/J 9.7.0 在两种 databaseTerm 下的 catalog/schema 返回不同；三种受测表模型的 JDBC 主键结果均为空。该单次合成数据探针既不证明默认配置可用，也不代替本计划的实例契约、权限和应用链路验收。
- 新版[数据源台账](../../references/qdata-1.6.11/ledgers/datasource/README.md)及[依赖静态对照](../../references/qdata-1.6.11/ledgers/datasource/dependency-review.md)记录两个入口和控制器 → 服务 → 工厂 → 查询对象 → 方言的来源；静态搜索与源码差分未运行上游，也不证明注入、授权或连接行为等价。[PostgreSQL 方言](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/PostgreDialect.java#L53)选择配置的 SID 或连接默认 schema，[Doris 方言](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/DorisDialect.java#L51)声明以 catalog 表示表命名空间，并以反引号引用标识符；新版还增加命名空间引用处理。新增元数据方法的直接调用证据位于质量服务，不能推断数据源表列端点直接调用它们。
- 台账中 PostgreSQL 类型、表列表和列列表接口及数据源类型 / 配置字段仍待 WI18 核对；Doris 类型为未实现。须逐项验证目标连接器的库 / schema 对应、命名空间引用、项目权限和配置语义，并以实测证据更新对应行。新版项目服务增加 `hasCurrentUserProjectAccess`，已发现研发任务服务调用，AI 服务另有实现；数据源服务使用 `getAttProjectPage`，未发现直接调用该新增方法。其他间接授权和配置作用尚未运行确认，不得推断新旧或两系统权限等价。
- 所有者裁定仅保留 PostgreSQL 和 Doris，其他类型不迁移；新版台账的 21 个其他类型已按该裁定记为有意不同。各类型专属页面行仍须逐项辨认，共用行为按具体证据和原承接处理，不能笼统结案。

## Goals

- 交付可登记、测试连接、分配项目及按权限发现表列的 Doris 数据源，维持 PostgreSQL 既有契约和数据。
- 用真实隔离 Doris 与隔离 PostgreSQL 证明连接、最小权限、元数据、失败行为和兼容性；为每项迁移结论留下对应证据。

## Non-Goals

- 不接入除 PostgreSQL、Doris 以外的源类型；不实现导入导出、任务引用检查、任意 SQL、数据同步或 Doris 物化。WI20 的全栈版本选型与 WI21 的批任务不由本计划完成。
- 不承担 WI52 的全平台分类及其他跨域差异复核；使用 WI46 已交付的 1.6.11 基线。不改主密钥加密、允许连接名单策略、跨应用身份或删除规则。若发现必须改变这些受保护区域，停止并按自治策略取得人工确认。

## Task Route

- Type: `architecture change`、`app-layer design change` 与外部集成。
- Owner Docs: `docs/requirements/qdata-capability-preservation.md`、`docs/design/datasource-management.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/architecture/module-boundaries.md`；先核对 `docs/context/codebase-map.md`、`apps/web/AGENTS.md` 与 `docs/guides/runtime-environment.md`，按 `docs/guides/doc-maintenance-checklist.md` 维护。
- Skill Selection Basis: 前端改动执行 `build-web-apps:react-best-practices` 和 `build-web-apps:frontend-testing-debugging`；独立评审按 `docs/guides/audit-execution.md` 与 `docs/skills/common/plan-audit-prompt.md`。执行前重新读取相应 skill。
- WI46 的来源固定、数据源台账和直接 / 传递依赖对照前置已完成；本计划以其未决行和本次范围裁定为输入，继续核对 PostgreSQL / Doris 类型、两个入口涉及的页面、表列 API、方言及项目授权，执行下述隔离验证后才能作相应迁移结论。WI52 的全平台分类与其他跨域差异复核不构成 WI18 前置；需要缺失参考环境的 WI9 也不是 WI18 依赖。无法运行 qData 参考环境时须保留上游运行与权限等价未知，不能用目标侧测试替代；本计划自身要求的目标隔离 Doris、PostgreSQL 和真实应用链路验证仍不可跳过。若调查要求修改 WI18 目标，先记录范围调整并重新评审。
- 本切片处于 partially stale 和外部集成 plan-first 门控：先依据实测更新并核对需求、owner doc、代码路由与涉及代码的新鲜度；没有人工确认或人批准的 owner-doc 证据不得标记 fresh 或放宽门控。独立草案评审通过且门控满足后才可实现；独立执行者与独立闭环审计者按 `docs/guides/plan-authoring-and-execution.md` 派发并记录真实会话。

## Infrastructure And Config Prereqs

- 使用一次性隔离 Doris FE/BE 与合成数据，候选 4.1.5 仅为本计划测试版本，不替 WI20 锁定生产版本。记录实际镜像、版本与摘要、驱动和实例参数；只绑定回环端口，不复用或修改服务器已有容器及真实数据。无法获取镜像或启动实例时保持计划未完成，不用 mock 代替。凭据只经环境注入，不进入仓库、计划、日志、测试产物或命令输出；清理仅限本次创建资源。
- PostgreSQL、Redis、Admin、业务服务和 Doris 均使用本次新建的一次性隔离资源，不启动、停止、修改或清理任何预存容器；测试连接名单、主密钥与测试账号通过环境注入。Doris 探针中的管理员仅用于合成对象和最小权限账户的建立清理，应用连接用受限账户；测试无权写入和无权查看对象。
- 新增迁移而非修改既有 005；先在隔离库以现有 PostgreSQL 数据升级，检查约束、唯一性及关联/密文保持；演练回滚前先备份，仅隔离环境验证恢复，Doris 新记录无法被旧约束表示时必须明确阻止回滚、提供备份恢复步骤，不静默删除记录。
- 验证键绑定（均在仓库根执行；变量及真实实例前置按运行环境指南设置）：
  - `backend`: `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn verify`，设置隔离 `WDATA_TEST_DB_URL`、`WDATA_TEST_DB_USER`、`WDATA_TEST_DB_PASSWORD`；核对相关集成测试实际运行数和跳过项。
  - `migration`: `bash scripts/verify-datasource-liquibase.sh`。该脚本由 Phase 2 新增，必须执行真实 Liquibase；缺 Docker、JDK、隔离资源或任一断言失败时非零退出，输出各场景执行与断言数，不接受跳过。脚本独立创建并销毁唯一标识的一次性 PostgreSQL 容器，凭据在进程环境中生成；严禁操作已存在容器或数据库。
  - `doris`: `cd services/wdata-server && JAVA_HOME=$(/usr/libexec/java_home -v 17) mvn -Dtest=DorisDatasourceConnectorLiveTest test`。执行者新增该真实契约测试类，缺失必需环境变量或实例时必须失败而非跳过；输出真实运行用例数、版本和脱敏证据。
  - `frontend`: `cd apps/web && pnpm --version && pnpm check`，pnpm 须与 packageManager 一致。
  - `browser`: 依次执行 `cd apps/web && pnpm exec playwright test -c playwright.datasource.config.ts`；`bash scripts/isolated-doris-stack.sh bash -c 'node scripts/verify-datasource-association.mjs && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'`；`bash scripts/isolated-doris-stack.sh bash -c 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'`。后两条使用新建一次性环境，第三条必须真实连接 Doris 和隔离 Admin/业务服务；模拟接口、PostgreSQL 真实后端及 Doris 真实链路分别报告。套件串行，5173 必须空闲。
  - `ledger`: `QDATA_SNAPSHOT_DIR="$QDATA_SNAPSHOT_DIR" node scripts/qdata-reference/ledger.mjs --check --domain datasource`；使用 Node 22 和 1.6.11 干净快照，快照 HEAD 必须为 `389fd38ba9356273d38a95f09754611a4df77419`，否则停止，不回退到旧快照。该检查验证台账结构及证据规则，不代替逐项语义与运行验证。
  - `docs`: `node tools/check-doc-timeliness.mjs`、`node tools/check-doc-references.mjs`、`node tools/check-docs-garbled.mjs --blocking`；新文档纳入 Git 检查范围后运行。

## Phase 1 — 实例契约与设计门槛

Targets: `docs/design/datasource-management.md`、`docs/architecture/integration-and-transaction-patterns.md`、`services/wdata-server/src/test/java/tech/wdata/datasource/`
Skill: none

- [x] Add: 建真实实例契约测试，分别核对连接成功、错误密码、不可达、授权与不可见表、只读账号不可写、普通表与视图、空表、特殊字符和多列键；核对 database、catalog、schema 在驱动接口与平台现有接口各级的实测返回，不把目标 database 自动当成已验证的 schema。无权整个库的返回与不存在库的区分不在本次结论内。
- [x] Proof: 对照新版台账中 PostgreSQL / Doris 类型、类型与配置字段、表列表和列列表接口，逐项记录来源、目标映射和差异；核对列发现的模型列 / 数据源查询分支及适用前提。对默认与显式 PostgreSQL schema、Doris catalog、含连字符及引号的命名空间、跨库同名表分别在隔离实例断言目标表列结果和异常，确认引用及转义行为；不以质量服务的方法调用推定数据源路径。无法证明上游运行等价的行保留明确未知和承接。
- [x] Proof: 结合新版数据源项目选择与新增项目访问方法的静态调用边界，检查目标服务的实际授权链，在隔离应用验证平台权限、项目角色、有效关联、跨租户 / 跨项目拒绝，以及读取期间撤权、关联或配置变化时不返回越权结果。分别记录普通成员、项目管理员和租户超级管理员的实际请求与结果；若上游间接授权不能核实，保留未知，不声称两系统等价。
- [x] Proof: 以受限账户分别记录默认 JDBC `getPrimaryKeys`、启用 information schema 和支持时的兼容会话变量，以及 `SHOW CREATE TABLE` 的可用性和权限；对 UNIQUE、PRIMARY（实例支持时）、AGGREGATE、DUPLICATE 表按实际建表与返回比较。不能把所有模型的 key columns 断言为关系主键；不可判定则返回明确错误或经产品契约说明的未知状态，禁止静默报告无主键。无法满足既有字段契约则暂停并请求裁定。
- [x] Decision: 依据实测固定 Doris 的库/层级映射、表/视图边界、字段及主键语义、只读账户最低权限和 TLS 模式；比较保留现有 schema API 的兼容映射与修改契约的代价，记选择、反例与剩余风险。权限不足或元数据不完整不能伪装为空结果；未知语义和不支持的模型记录为明确边界，若导致目标功能无法验收则保持阻塞。
- [x] Proof: 针对驱动的 catalog/schema 模式验证跨库同名表和错误 schema，并记录不存在库的连接结果；明确元数据可见范围，以及隐藏对象与不存在对象无法区分时的返回语义。记录实测模型的 `SHOW CREATE TABLE` 成功与隐藏表失败观察；该信息不参与目标列接口的主键判断。JDBC 空主键结果不得直接解释为无键。
- [x] Add: 在 owner doc 写经证据支持的目标契约和差异；独立评审设计，冲突或需更改凭据规则时停止。检查驱动版本、许可证与 `THIRD_PARTY_NOTICES.md` 中的声明。

Exit Criteria:

- [x] 真实实例证据可复现且已记录版本、受限账号效果、实际运行数量与未知项；无真实 Doris 时不得进入功能完成或关闭。
- [x] 切片新鲜度门控与外部集成评审条件满足，或明确记录阻塞。

## Phase 2 — 连接、持久化与工作台

Targets: `services/wdata-server/src/main/java/tech/wdata/datasource/`、`services/wdata-server/src/main/resources/db/`、`services/wdata-server/pom.xml`、`apps/web/src/lib/api/datasource.ts`、`apps/web/src/routes/(main)/(app)/asset/datasource/`、`services/wdata-server/src/test/java/tech/wdata/datasource/`、`apps/web/tests/`
Skill: build-web-apps:react-best-practices

- [x] Add: 按类型分派连接器，复用现有安全约束，实现经 Phase 1 证明的 Doris 连接、层级及表列发现；仅开放 PostgreSQL 和 Doris。保留允许名单、只读、并发/结果/超时限制、异常脱敏、项目关联授权、读取后版本及权限复核。
- [x] Add: 在新迁移、入参和返回模型中表达 Doris 配置及类型特定约束和唯一性；将新 changeset 登记到 `services/wdata-server/src/main/resources/db/changelog.xml`，不得改写 001–005。测试不同类型同目标、重复连接、编辑不可变字段、凭据复用与目标改变需重新输入密码，旧 PostgreSQL 数据和密文不变。
- [x] Add: 新增 scripts/verify-datasource-liquibase.sh，以隔离容器中的多个一次性库调用应用实际 Liquibase 路径：空库从 changelog 初始化；旧库先按原 changelog 运行至 005 并写入含密文、项目关联和重复边界的合成数据，再升级至新 changeset；重复启动确认变更不重放、校验和无错及数据不变；对新 changeset 注入失败并断言事务内部分 DDL 和 changeset 记录均未提交，移除故障后可重试。另以备份恢复演练回滚并证明含 Doris 记录时旧约束不接受，禁止静默丢数据。逐项断言表、约束、索引、历史数据及 `DATABASECHANGELOG`，且验证脚本失败会退出非零。现有后端测试手工迁移数据库，不能作为这些 Liquibase 证据。
- [x] Add: 工作台支持 Doris 新增、编辑、停用、连接测试、项目分配和表列发现，字段与层级按确认的契约呈现；PostgreSQL 表单及既有行为不变，密码仍只写不回显。
- [x] Add: 数据源列表增加 PostgreSQL / Doris 类型筛选与重置：控制器接受可选类型参数并校验白名单，服务查询在租户和权限过滤之内组合名称、类型、分页与计数，未知类型明确拒绝；前端查询参数、查询缓存键和分页同步，切换或重置时回到第一页，重置名称和类型并恢复全部类型。覆盖两种类型、名称组合、空结果、跨租户隔离、无权项目及分页计数，不在浏览器对单页结果假筛选。
- [x] Proof: 单元与隔离集成回归覆盖类型分派、权限拒绝、失败后停用保存、超时/连接中断、重复读取及未知结果不产生持久化副作用、配置版本变化返回冲突、敏感内容不泄露；运行 `backend`、`doris`、`frontend` 并记录真实结果。

Exit Criteria:

- [x] Doris 和 PostgreSQL 分别通过行为、失败与迁移回归；无环境门控跳过冒充通过。

## Phase 3 — 端到端、台账与闭环

Targets: `apps/web/e2e/`、新增的 apps/web/playwright.doris.config.ts、scripts/isolated-doris-stack.sh、scripts/test-isolated-doris-stack.sh、`docs/analysis/2026-12-12-1043-doris-jdbc-isolated-probe.md`、1.6.11 基线对齐后确定的数据源台账目录、`docs/design/datasource-management.md`、`docs/architecture/module-boundaries.md`、`docs/architecture/integration-and-transaction-patterns.md`、`docs/context/codebase-map.md`、`docs/logs/`
Skill: build-web-apps:frontend-testing-debugging

- [x] Add: 新增 scripts/isolated-doris-stack.sh、apps/web/playwright.doris.config.ts 与 apps/web/e2e/datasource-doris.spec.ts。运行器新建唯一标识的一次性 PostgreSQL、Redis、Doris 容器、隔离库及 Admin/业务服务进程，使用回环随机空闲端口并建立合成表和受限账户；复用现有隔离栈安全机制，但不得调用会启停或修改预存容器的现有运行器。启动业务服务前验证 Doris 与 PostgreSQL 地址属于本次运行、端口有效，仅将这些地址加入本次测试允许名单，并通过环境传递 Doris 参数和凭据。Doris 不可用、缺地址/凭据、地址非回环、容器身份不匹配、端口冲突或未执行测试时均非零退出，禁止降级到 mock、已有服务或跳过；清理只删除本次创建的资源，失败和信号中断也清理并复核，不能打印凭据。
- [x] Add: 为既有真实后端探针和权限套件另外准备本次创建的隔离 PostgreSQL 目标及受限账号，明确导出 `WDATA_ADMIN_URL`、`WDATA_BUSINESS_URL`、`E2E_USERNAME`、`E2E_PASSWORD`、普通成员凭据、`WDATA_PROBE_SQL_COMMAND` 和全部 `WDATA_E2E_TARGET_*` 所需变量；保持 Vite 来源与 Admin Cookie 约定。缺值、目标非本次创建或跨环境地址必须失败，并由运行器替身测试证明。
- [x] Proof: 配置只运行新增 Doris spec，显式检查隔离栈变量、禁止复用 Vite 服务器、禁用 trace/video/screenshot；在真实隔离 Admin、业务服务、PostgreSQL 与 Doris 上通过浏览器创建、连接、分配、项目内发现表列，验证受限成员拒绝和类型筛选/重置。测试以真实后端数据及可区分的 Doris 合成对象断言，防止误连 PostgreSQL 或 mock；记录实例和执行数。给新运行器增加替身回归，覆盖地址缺失/非回环、错误容器、启动失败、子命令失败、中断、清理失败及预存容器不受影响；执行 `bash scripts/test-isolated-doris-stack.sh` 和 `browser`，涉及共用敏感诊断辅助时执行 `cd apps/web && pnpm e2e:diagnostics`。
- [x] Add: 对照已固定的 1.6.11 快照逐行更新数据源类型与页面台账，Doris 仅在相应行为有实际测试证据时记为已实现并验证；其他类型根据已确认范围标注有意不同和依据，清除错误的 WI18 待实现承接。1.6.9 的 21 个其他类型数量只是历史事实，不预设 1.6.11 数量。逐项检查页面及关联字段/API 行：仅类型专属且因该裁定不迁移的行记有意不同，共用行为按各自证据和现有未完成归属处理；更新台账总览及统计并运行 `ledger`，不得将未测行为标绿。
- [x] Add: 更新现行 owner docs、模块边界、代码地图和验证基线；记录本计划实施版本、运行范围、失败及清理结果；按 `docs/guides/log-writing.md` 写决策与闭环日志，并分别评估是否需要 bug note 和 durable lesson。
- [x] Proof: 对本计划引用的 Doris 前置探针记录核对真实来源与整文件归属，并纳入交付；不得让草案在交付后引用缺失的未跟踪文件。
- [x] Proof: 运行全部验证键及计划状态检查，保留命令、退出码、实际执行/跳过数及范围；任何跳过真实 Doris、权限、迁移或端到端关键用例均阻止闭环。不同于 executor 和草案评审者的独立审计者核对行为、证据、台账与文档后再验收。

Exit Criteria:

- [x] 页面真实链路、负向路径、数据库升级和 PostgreSQL 回归通过，台账与 owner docs 一致，闭环证据和独立审计齐备。

## Execution

- Executor: 01a26a22-d4ff-7972-96c8-de4e744606ac
- 同一计划的专项协作：工作台与浏览器用例 01a26a4f-e82d-7831-a89b-e8a34e9a7fd7，隔离运行器与故障测试 01a26a4f-c7c3-7d33-8cc1-41a907660c35。协调者负责 Liquibase 演练、台账、文档、交叉验证与交付。12 月 11 日的迁移核查和决策日志是本次选定 Doris 范围的原始输入，保留当时的版本和观察时点。
- 设计复审 01a26a29-4988-7960-a8f2-bae29cae98c3 条件通过，未发现设计性 P0/P1。依据所有者的类型范围、优先功能和主键裁定，逐项核对 1.6.11 台账、数据源与集成设计、代码地图、005、服务权限复核、连接器及工作台消费位置。只对本切片按计划实施，项目仍为 partially stale。应用权限与端到端结果依赖新实现，在验收时核实，不能用早期探针替代。
- 验收范围调整：遵循所有者优先交付功能和验证的指示，移除前期自行加入的所有表模型含引号复合键 `SHOW CREATE` 穷举及无权整库与不存在库区分要求。实现不解析 `SHOW CREATE`，Doris 主键始终为未知。受限账号的表级隐藏和读写权限已验证；无权整库、键名含反引号及其他模型的主键语义仍未知。此调整不把这些情形视为已验证，要求独立审计复核。
- 所有者裁定：采用三态显示。Doris 的 `primaryKey` 返回 JSON null，工作台显示“未知”；PostgreSQL 保持布尔字段。旧工作台对 null 会误显示“否”，须先部署新版工作台，再启用 Doris；不承诺旧客户端能够理解新数据源。补充序列化、模拟旧响应和真实应用回归。
- Phase 1 中间证据：独立设计草案与可复跑探针的命令、34 项断言范围、清理结果及反引号库名 HY000 未决观察见 `docs/analysis/2026-12-12-2009-wi18-doris-contract-draft.md`。该证据不代表应用功能或本阶段验收通过，探针执行时尚未裁定主键契约。
- 后续中间证据：Doris 可复跑 JDBC 探针最新 79 项、PostgreSQL JDBC 探针 8 项通过；独立 Spring MVC 序列化及模拟接口 Chrome 浏览器探针各 1 项通过，现有界面收到 null 时显示“否”。一次性容器已清理；这些测试不证明真实应用、TLS、迁移或端到端链路。

## Draft Review Record

- dispatch review #review-wi18-2026-12-12-1000-doris-datasource-plan-1-13579bdf to 01a26818-1b97-7823-b6ba-957141e93288
- 2026-12-12：iteration 1，共识 pass #review-wi18-2026-12-12-1000-doris-datasource-plan-1-13579bdf
  实质评审未发现 P0/P1；P2 的未跟踪前置探针已加入交付范围与归属核验。待配对的派发在记录本行之前不代表机械检查通过；现须重新运行计划检查。

## Verification

- payload b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d base=2defc7aa7bbe26b90173aaf73a225a91f770a5e8 paths=["README.md","THIRD_PARTY_NOTICES.md","apps/web/e2e/datasource-doris.spec.ts","apps/web/e2e/datasource-fixture.ts","apps/web/e2e/datasource-null-compat.probe.ts","apps/web/e2e/datasource.spec.ts","apps/web/e2e/tsconfig.json","apps/web/playwright.config.ts","apps/web/playwright.datasource-null-compat.config.ts","apps/web/playwright.datasource.config.ts","apps/web/playwright.doris.config.ts","apps/web/src/lib/api/datasource.ts","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-form.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-list.tsx","apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-metadata.tsx","docs/analysis/2026-12-11-1733-qdata-migration-progress.md","docs/analysis/2026-12-12-1043-doris-jdbc-isolated-probe.md","docs/analysis/2026-12-12-2009-wi18-doris-contract-draft.md","docs/architecture/integration-and-transaction-patterns.md","docs/architecture/module-boundaries.md","docs/architecture/system-baseline.md","docs/context/codebase-map.md","docs/context/project-context.md","docs/design/app-overview.md","docs/design/datasource-management.md","docs/design/project-management.md","docs/guides/runtime-environment.md","docs/logs/2026/12-11.md","docs/logs/2026/12-13.md","docs/plans/qdata-migration/2026-12-12-1000-doris-datasource-plan.md","docs/plans/qdata-migration/wi18-doris-probe/Wi18IndependentContract.java","docs/plans/qdata-migration/wi18-doris-probe/Wi18PostgresContract.java","docs/plans/qdata-migration/wi18-doris-probe/run-postgres.sh","docs/plans/qdata-migration/wi18-doris-probe/run.sh","docs/references/qdata-1.6.11/ledgers/datasource/README.md","docs/references/qdata-1.6.11/ledgers/datasource/apis.csv","docs/references/qdata-1.6.11/ledgers/datasource/dependency-review.md","docs/references/qdata-1.6.11/ledgers/datasource/fields.csv","docs/references/qdata-1.6.11/ledgers/datasource/menus.csv","docs/references/qdata-1.6.11/ledgers/datasource/pages.csv","docs/references/qdata-1.6.11/ledgers/datasource/types.csv","docs/roadmaps/qdata-migration-roadmap.md","docs/testing/2026/12-13.md","scripts/isolated-doris-stack.mjs","scripts/isolated-doris-stack.sh","scripts/test-isolated-doris-stack.mjs","scripts/test-isolated-doris-stack.sh","scripts/verify-datasource-liquibase.sh","scripts/verify-e2e-under-load.sh","services/wdata-server/pom.xml","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceConnector.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceController.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceModels.java","services/wdata-server/src/main/java/tech/wdata/datasource/DatasourceService.java","services/wdata-server/src/main/java/tech/wdata/datasource/DorisDatasourceConnector.java","services/wdata-server/src/main/java/tech/wdata/datasource/PgDatasourceConnector.java","services/wdata-server/src/main/resources/db/changelog.xml","services/wdata-server/src/main/resources/db/migration/006-doris-datasource.sql","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceNullSerializationProbeTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DatasourceServicePostgresTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DorisDatasourceConnectorLiveTest.java","services/wdata-server/src/test/java/tech/wdata/datasource/DorisDatasourceConnectorTest.java","tasks/todo.md"]
- pass backend wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass migration wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass doris wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass frontend wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass browser wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass ledger wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d
- pass docs wi18final exit=0 payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d


验证范围与实际数目见 `docs/testing/2026/12-13.md`。后端整套 67 项中 2 项为未配置的 DolphinScheduler 实例测试而跳过，Doris 专项 7 项无跳过；新增中断单测独立 5 项通过。迁移 29 项断言通过。浏览器模拟 13 项、权限 11 项、Doris 真实链路 1 项均通过。TLS 可信证书正向连接、无权整库与不存在库的区分仍未验证。压测脚本修正后仅检查语法，未重新负载测试。

## Closure

- dispatch audit #audit-wi18final-2026-12-12-1000-doris-datasource-plan-1-ab12cd34 to 01a26b12-d7f2-7a90-84c2-f71cbd36905e
- accepted #audit-wi18final-2026-12-12-1000-doris-datasource-plan-1-ab12cd34: 独立复核三阶段、验证证据、文件归属及范围调整通过，生产 TLS、整库权限差异、上游运行等价和压测未验证。payload=b219fbb66fbeffd2bfa559d464c48f3ea8834dd0d804cd81d1f8ed36bd163b0d ownership=whole-files

## Deferred But Adjudicated

### 其他数据源类型

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 所有者已决定其他类型不迁移；台账须准确记录这一差异。
- Successor Required: `no`；只有所有者改变范围并提出新需求时重新立项。
