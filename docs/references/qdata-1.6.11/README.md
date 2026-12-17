# qData 1.6.11 对照材料

固定快照为标签 `v1.6.11`、提交 `389fd38ba9356273d38a95f09754611a4df77419`。生成器从干净 Git 快照的已提交对象读取资料，不执行上游代码。分类的领域及类别已按 1.6.11 快照来源逐项审阅（见下文「分类基线的取值与判定」），迁移裁定仍为待定；已有逐项台账的域，其静态状态和承接以台账为准——[数据源与资产基础](ledgers/datasource/README.md)与[数据建模与标准](ledgers/modeling/README.md)，运行行为仍须单独验证。菜单与页面级的迁移证据清单在 [capabilities](capabilities/) 子目录（[数据建模域](capabilities/modeling.md)），一行计为已迁移的口径见 `docs/requirements/qdata-capability-preservation.md`。

仓库根目录设置 `QDATA_SNAPSHOT_DIR` 指向上述干净快照，使用 Node 22 执行：

```sh
node scripts/qdata-reference/source.mjs --check
node scripts/qdata-reference/build.mjs --check
```

设置 `QDATA_OLD_SNAPSHOT_DIR` 指向提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23` 的干净旧快照后，可用 `node scripts/qdata-reference/diff.mjs --check` 核对 tree 差分清单。差分是文件对象变化的枚举，不代表行为变化或等价性的结论。

在相同快照变量下运行 `python3 scripts/qdata-reference/content-diff.py --check`，可核对[内容变化范围清单](qdata-1.6.11-content-diff.csv)。它先检查 tree 清单，再按两个 blob 的最长逐字节相同行后缀划分：`prefix-only` 仅表示差异被限制在旧文件前 30 行和新文件前 36 行；`other-text` 表示需要继续逐项审阅，新增文件单列。文件开头变化不能自动认定为版权变更，公共后缀相同也不能证明依赖或运行行为等价。

许可证副本、来源及头注统计见 [许可证来源](qdata-1.6.11-license-sources.md)。历史 1.6.9 证据保留在 [旧版清单](../qdata-1.6.9/README.md)；旧版已完成工作及其验证不自动证明新版的迁移或运行结果。

## 分类基线的取值与判定

分类基线由手工规则文件与快照派生清单组成：表分类规则 `qdata-1.6.11-table-rules.csv`、前端分类规则 `qdata-1.6.11-ui-source-rules.csv`，以及由 `/scripts/qdata-reference/build.mjs` 生成的 `qdata-1.6.11-table-classification.csv` 与 `qdata-1.6.11-ui-source-classification.csv`。分类只记录候选域、类别或角色、处置与依据，不构成迁移裁定。

- `domain` 的八个业务域：基础管理、数据源与资产基础、数据研发与集成、数据建模与标准、数据治理质量与元数据、数据服务、智能问数、系统与公共能力。表的 `domain` 只使用这八个值；前端文件另加「公共」，用于路由、状态、国际化、布局、插件、工具函数、跨域共享组件与根级文件。
- 表的类别取值为业务模型、框架与系统、调度（Quartz）、报表、示例、其他；前端文件的 `file_role` 取值为 page、view-component、shared-component、api、router、store、locale、util、layout、plugin、directive、composable、other。两类分类的 `disposition` 一律为「待定」；各域台账经所有者确认后决定保留、映射、历史只读或其他裁定。1.6.9 的候选处置只作为备注写在规则文件的 `note` 中，不是迁移裁定。
- 表的依据按快照里与表相关的位置取值，每行规则备注至少含一个「路径:行号」引用，文件须在快照内、行号不越界、被引用行含表名（不区分大小写），由 `build.mjs --check` 逐项校验：
  - 只有一个顶层模块有 `@TableName` 映射：取该映射所在的文件与行号，并写明模块；
  - `@TableName` 出现在两个顶层模块：取与表前缀归属规则一致的模块（`da_*` 取 `qdata-module-da`，`dpp_*` 取 `qdata-module-dpp`），并在备注写明另一个模块也映射这张表；
  - 没有 `@TableName` 映射、只在 XML 或其他 Java 代码里被引用：取按文件路径排序的第一处引用行及其模块；
  - 没有任何引用：取建表语句（`sql/mysql/initialization/latest初始化.sql`）中含表名的行，并结合表注释与前缀；候选类别为业务模型的零引用表在备注写明待核事项与承接工作项。
- 前端文件的依据随 `file_role` 取值：
  - 有关联菜单的 `page`：取菜单编号，并引用 `docs/references/qdata-1.6.11/qdata-1.6.11-menu-view-match.csv` 中 `expected_view_path` 为该文件的那一行；
  - 没有关联菜单的 `page` 与 `view-component`：取 `src/router` 非注释代码里引用它的行；路由也没有引用的，取引用它的页面或上级组件的 import 行，业务域取引用方所在目录；没有静态引用时引用 `qdata-1.6.11-ui-source-files.csv` 的清单行并写待核事项与承接工作项；
  - `api`：取文件内第一个请求行与引用方（如引用它的页面 import 行）；候选域按文件所属 api 目录对应的后端模块判定，目录与实际请求路径不符时以请求路径对应的模块为准；
  - `shared-component`：取引用它的页面或组件的 import 行与引用方目录；
  - `router`、`store`、`locale`、`util`、`layout`、`plugin`、`directive`、`composable`、`other`：取文件内第一个导出或定义所在行，按 1.6.9 分类口径归「公共」；`views` 目录内的局部脚本按所在目录与同域引用维持候选业务域。
- 前端规则的备注至少含一个「路径:行号」引用；被引用文件须在快照内，或是 `docs/references/qdata-1.6.11/` 下由快照生成的清单（排除 `qdata-1.6.11-table-classification.csv`、`qdata-1.6.11-table-rules.csv`、`qdata-1.6.11-ui-source-classification.csv`、`qdata-1.6.11-ui-source-rules.csv` 这四份被审阅的工件本身，避免循环论证），行号不越界，且被引用位置要么在该文件自己的行内，要么该行包含这个文件的路径（完整路径，或 `@/` 别名、相对路径、根相对路径说明符解析到该文件）；清单行指记录该文件的清单行。这些条件由 `build.mjs --check` 的备注引用断言逐处校验。
- 引用格式统一为「路径:行号」；文件名含空格时路径用「」包裹。规则文件是手工维护的输入，两份分类文件由脚本生成，不手工编辑。
- 模块与业务域的对应关系：`qdata-module-att` 对基础管理；`qdata-module-da` 对数据治理质量与元数据，其中数据源两表对数据源与资产基础；`qdata-module-dpp` 对数据研发与集成，其中 `dpp_quality_*` 对数据治理质量与元数据；`qdata-module-dp` 与 `qdata-module-dm` 对数据建模与标准；`qdata-module-dg`、`qdata-module-mc` 与 `qdata-service-quality` 对数据治理质量与元数据；`qdata-module-ds` 与 `qdata-api-ds` 对数据服务；`qdata-module-ai` 与 `qdata-service-ai` 对智能问数；`qdata-executor-etl` 对数据研发与集成；`qdata-module-system`、`qdata-framework` 与 `qdata-server` 对系统与公共能力。其中 `qdata-executor-etl`、`qdata-api-ds`、`qdata-service-ai` 没有 `@TableName`，这三条对应只用于解释 XML 与其他引用。

### 再生成、校验与锚点检查

在仓库根目录使用 Node 22，设置 `QDATA_SNAPSHOT_DIR` 指向固定提交的干净 1.6.11 快照（`diff.mjs --check` 与 `content-diff.py --check` 另需 `QDATA_OLD_SNAPSHOT_DIR` 指向 1.6.9 旧快照）：

```sh
QDATA_SNAPSHOT_DIR=<1.6.11 快照目录> node scripts/qdata-reference/source.mjs --check
QDATA_SNAPSHOT_DIR=<1.6.11 快照目录> node scripts/qdata-reference/build.mjs --write
QDATA_SNAPSHOT_DIR=<1.6.11 快照目录> node scripts/qdata-reference/build.mjs --check
QDATA_SNAPSHOT_DIR=<1.6.11 快照目录> node scripts/qdata-reference/ledger.mjs --check --domain datasource
QDATA_SNAPSHOT_DIR=<1.6.11 快照目录> node scripts/qdata-reference/ledger.mjs --check --domain modeling
node scripts/qdata-reference/anchors.mjs --check --domain datasource
node scripts/qdata-reference/anchors.mjs --check --domain modeling
```

`build.mjs --write` 把派生清单写回仓库，支持 `--only tables` 或 `--only ui-sources` 只重新生成对应清单；`--check` 逐字节比较派生的五份清单并执行结构断言与备注引用断言（表备注引用核对文件 / 行号 / 表名，前端备注引用核对文件或清单 / 行号 / 与源文件的相关性），不一致时 exit=1；快照缺失、提交不符或工作区不干净时 exit=2。`source.mjs --check` 校验五份源清单。`ledger.mjs --check --domain <目录名>` 按该域 `scope.json` 的声明校验对应域台账的结构、锚点、引用格式与行规则（域的形状——视图与接口文件、显隐条件过滤模式、菜单入口标签、台账工作项、调用方配置——都在 `scope.json` 里按域声明），`anchors.mjs --check --domain <目录名>` 按台账行最后一次提交时被引用行的内容核对行号锚点漂移（对未提交行只查行号越界；有漂移、越界或无法核对条目时 exit=1）。人工复核候选依据可用只读工具 `evidence.mjs --tables` 与 `evidence.mjs --ui`（同样需要 `QDATA_SNAPSHOT_DIR`），它只打印、不写文件。
