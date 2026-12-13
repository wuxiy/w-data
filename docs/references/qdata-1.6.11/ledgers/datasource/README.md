# 数据源域候选台账

此台账依据 1.6.11 固定快照列出资产和研发入口的来源锚点、目标静态证据与差异；新版运行验证不会自动继承旧版结果。`待核对` 表示指定事项尚未完成，须在备注中写明事项与未完成工作项或具名责任人，不代表已迁移或已验证。`已实现待验证` 仅表示已有静态落点，不能作为新版运行通过的证据。不同入口的页面元素分别按来源行核对。

数据源入口、工厂、方言和项目权限的直接及传递依赖证据与未决边界见[依赖静态对照](dependency-review.md)。

`已实现并验证` 须引用 `docs/testing/` 或 `docs/logs/` 中新版验证通过的具体行，该行须写明对应台账项目、`1.6.11` 或固定提交以及通过结果；测试代码存在本身不证明测试已运行。校验器只检查引用格式和基本标记，证据是否覆盖所声明的行为仍须人工审阅。

新版 [PostgreSQL 方言](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/PostgreDialect.java#L53)选择配置的 SID 或连接默认 schema；[Doris 方言](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-framework/qdata-common/src/main/java/tech/qiantong/qdata/common/database/dialect/DorisDialect.java#L51)使用 catalog 表示表命名空间并在第 56 行引用标识符。静态搜索发现这些新增元数据方法由质量服务直接调用，不能据此断言数据源表列端点直接调用；数据源端点实际通过 `DbQuery` 委派方言 SQL。目标以 JDBC 读取普通表，PostgreSQL 指定独立 schema，Doris 单库作为 catalog、主键未知。上游列接口优先读取非空模型列的分支仍归 WI25，其他调用域的集成见接口台账。新版[项目访问检查](https://github.com/qiantongtech/qData/blob/389fd38ba9356273d38a95f09754611a4df77419/qdata-module-att/qdata-module-att-biz/src/main/java/tech/qiantong/qdata/module/att/service/project/impl/IAttProjectServiceImpl.java#L404)已发现的调用者位于 ETL 任务服务；数据源端点是否存在间接调用尚未确认，项目授权语义及运行结果不能由此推定。

使用 Node 22 并设置 `QDATA_SNAPSHOT_DIR` 指向固定干净快照后，在仓库根目录运行 `node scripts/qdata-reference/ledger.mjs --check --domain datasource`；此检查验证台账结构、来源锚点、证据路径和状态规则，不证明业务行为或参考环境运行结果。`--summary` 列出需进一步明确后续承接的状态行。

<!-- qdata-reference:stats start -->
### menus.csv
- 总行数: 14
- 已映射: 9
- 有意不同: 5
### apis.csv
- 总行数: 29
- 已实现并验证: 1
- 部分实现: 10
- 有意不同: 11
- 归属其他域: 7
### fields.csv
- 总行数: 33
- 保留: 33
### pages.csv
- 总行数: 238
- 已实现并验证: 5
- 已实现待验证: 88
- 部分实现: 4
- 未实现: 20
- 有意不同: 61
- 归属其他域: 10
- 待参考环境核验: 2
- 待核对: 48
### types.csv
- 总行数: 23
- 已实现并验证: 2
- 有意不同: 21
<!-- qdata-reference:stats end -->
