# qData 1.6.9 源码对照清单

来源：[qData 固定提交 `5a455b421e07c1ac567930b6e7547e3f4c110e23`](https://github.com/qiantongtech/qData/tree/5a455b421e07c1ac567930b6e7547e3f4c110e23)。这些清单供实施和验收时建立逐项映射，不代表对应能力已迁移或运行验证通过。

| 清单 | 内容和边界 |
| --- | --- |
| [菜单种子](qdata-1.6.9-menu-seed.csv) | 初始化 SQL `system_menu` 中的 439 条记录：20 个目录、77 个菜单、342 个按钮权限；`ancestry` 标记缺失的父节点。种子不等于某个账号实际可见菜单。SQL `null` 在 CSV 中以文本 `null` 表示。 |
| [菜单与页面源码匹配](qdata-1.6.9-menu-view-match.csv) | 77 条 `C` 菜单的 `component` 按源码的精确匹配方式对照 `src/views/*.vue`：71 条命中，6 条未命中。这里只做静态路径比对，不判断运行期菜单是否可用。 |
| [建表清单](qdata-1.6.9-schema-tables.csv) | 初始化 SQL 首段 `CREATE TABLE` 的 185 张表，含框架、调度、报表和示例表；主键信息仅来自该建表语句。 |
| [字段清单](qdata-1.6.9-schema-fields.csv) | 上述建表语句的 3,031 个字段及 MySQL 原始列声明；这是源端基线，不是 PostgreSQL DDL 或已完成迁移的字段。 |
| [前端源码文件清单](qdata-1.6.9-ui-source-files.csv) | `qdata-ui/src` 下的 730 个 Vue / JS / TS / TSX 文件，包括页面、共享组件、路由、接口、字典和语言资源；文件数不等于菜单数或页面数，未列 CSS、图像和其他静态资源。 |

数据库清单取自 [MySQL 初始化 SQL](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/sql/mysql/initialization/latest%E5%88%9D%E5%A7%8B%E5%8C%96.sql) 首个种子数据前的建表段；菜单条目取自同一文件的 `system_menu` 种子。后续 SQL、Java 实体和服务逻辑、运行期动态表及外部数据源尚须补充核对。菜单文件只保留功能和权限相关字段，不复制种子中的创建者等人员信息。

页面源码匹配依据 qData 的 [动态路由加载代码](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/qdata-ui/src/store/system/permission.js#L192)：将菜单 `component` 与 `src/views` 下相对 Vue 文件路径精确比较。运行环境可能另有菜单配置、静态路由或其他分支，不能以未匹配直接断定页面故障或删除该功能。

qData 源码标注 Apache License 2.0 及项目附加条件；保留来源、版权、许可和所要求的标识，具体以该固定快照的 [LICENSE](https://github.com/qiantongtech/qData/blob/5a455b421e07c1ac567930b6e7547e3f4c110e23/LICENSE) 和实际使用方式为准。
