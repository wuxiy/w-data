<div align="center">

# w-data

**对照成熟开源数据平台逐项迁移的个人研究用数据平台——每一项“已迁移”都有台账证据。**

<img src="assets/banner.webp" alt="w-data：对照成熟开源数据平台逐项迁移的个人研究用数据平台" width="100%">

[![License](https://img.shields.io/badge/License-Apache--2.0-3b82f6.svg)](./LICENSE)
[![Java](https://img.shields.io/badge/Java-17-6b7280.svg)](./services/wdata-server)
[![React](https://img.shields.io/badge/React-19-6b7280.svg)](./apps/web)

</div>

---

## 这是什么

w-data 是个人研究用数据平台：以一个开源管理底座为基础，对照成熟开源数据平台的固定版本，按业务域逐个重写数据平台能力。每个域从页面、真实接口、持久化到权限完整落地，并有逐项对照的证据，才标记为已迁移。现在可以用的是基础管理底座、项目管理，以及 PostgreSQL 与 Doris 数据源管理；它不是完整的数据中台，也不是生产部署形态。

## 为什么要这样做

w-data 的目标是在自己选定的底座与执行引擎上，保住成熟数据平台已经沉淀的产品能力，而不只是把页面标题搬过来。难处在于换底座时有三件事会悄悄发生：原本可达的能力被丢掉，演示数据被当成已完成，上游一动基线就无法复现。所以对照基线固定、结论留证，未完成的部分明确标成未迁移。

## 你会得到什么

<img src="assets/features.webp" alt="w-data 的三样产物：可运行的工作台、逐项对照的台账、可重放的基线" width="100%">

现在可以在工作台里使用的部分：

- **基础管理底座**：用户、角色、菜单、部门、租户等系统管理功能，以及在线用户与系统日志，由 PostgreSQL 适配补丁和 w-data 覆盖层提供。
- **项目与权限**：项目、成员、项目角色与授权，以及页头的项目切换；DolphinScheduler 项目关联是可选集成，默认关闭。
- **数据源**：登记 PostgreSQL 与 Doris 连接、加密保存凭据、分配到项目、测试连接、只读发现表与字段。

批集成与调度、建模与数仓、质量治理与资产、数据服务、智能问数尚未迁移，SeaTunnel、Doris 数仓写入和 AgentScope 也尚未接入。逐项支持状态见[功能清单](docs/design/feature-inventory.md)，剩余工作与顺序见[路线图索引](docs/roadmaps/README.md)。

## 工作方式

w-data 用轻量的 Attractor-Guided Engineering 流程推进：仓库是事实源，对话只是临时工作面。

- **先有台账，再谈迁移。** 对照基线的菜单、页面、字段与接口逐项登记状态，没有逐项证据的能力不算已迁移。
- **固定上游，可重放。** 上游管理底座取固定提交，改动以补丁和覆盖层重放，不直接修改上游工作区。
- **独立执行，独立审计。** 非平凡改动依次经过 owner doc、路线图、计划、独立子代理执行和另一位审计者的闭环审计；验收使用固定版本、可复现的测试数据与实际组件，占位、演示或模拟接口的结果不算通过。

规则全文与任务路由见 [AGENTS.md](AGENTS.md)。

## 快速开始

需要 JDK 17 及以上（构建身份服务需要 JDK 21 及以上）、Maven 3.9、Node 22、pnpm 12.9.1、PostgreSQL 和 Redis。

```bash
# 业务服务
cd services/wdata-server && mvn verify

# 工作台
cd apps/web && pnpm install --frozen-lockfile
```

身份服务由固定提交的上游管理底座加可重放补丁生成，构建与启动命令见[运行环境与部署配置指南](docs/guides/runtime-environment.md)。随后启动三个进程：身份服务（按指南）、业务服务 `java -jar target/wdata-server-0.1.0-SNAPSHOT.jar`（在 `services/wdata-server` 内）和工作台 `pnpm dev`（在 `apps/web` 内）。数据库与 Redis 的连接、身份服务地址、数据源主密钥等都通过环境变量提供，密码不写入仓库；身份服务必须显式指定 w-data 的 Liquibase changelog。完整步骤、隔离集成测试（Docker、隔离的 PostgreSQL 与 Doris）与部署说明见同一份指南，验证命令与实测记录见 [project-context.md](docs/context/project-context.md)。

## 文档入口

| 想了解什么 | 读哪里 |
| --- | --- |
| 动手前必读的上下文与自主度规则 | [docs/index.md](docs/index.md)、[AGENTS.md](AGENTS.md)、[project-context.md](docs/context/project-context.md) |
| 产品目标与当前范围 | [project-vision.md](docs/architecture/project-vision.md)、[product-scope.md](docs/requirements/product-scope.md) |
| 工作台界面、导航与核心流程 | [app-overview.md](docs/design/app-overview.md) |
| 目标架构与架构图 | [system-architecture.md](docs/architecture/system-architecture.md) |
| 能力对照方法与逐项清单 | [需求索引](docs/requirements/README.md)、[参考资料索引](docs/references/README.md) |
| 剩余工作与先后顺序 | [路线图索引](docs/roadmaps/README.md) |
| 构建、运行、部署与隔离测试 | [运行环境与部署配置指南](docs/guides/runtime-environment.md) |
| 隔离实验（DolphinScheduler、SeaTunnel Zeta） | [ds-project-link](experiments/ds-project-link/README.md)、[ds-zeta-observability](experiments/ds-zeta-observability/README.md) |

## 目录

- `apps/web`：从固定的上游基线复制并扩展的 React 工作台。
- `services/wdata-server`：独立业务服务和业务数据库迁移。
- `integrations`：上游管理底座的 PostgreSQL 适配补丁与身份、菜单覆盖层，不直接修改上游工作区。
- `scripts`：身份服务准备脚本与隔离环境的验证脚本。
- `tools`：文档门禁与计划校验、提交工具。
- `docs`：项目的长期记忆；`docs/references` 是对照用的清单与台账，分类与逐项结论以实际核对状态为准。
- `experiments`：DolphinScheduler 与 SeaTunnel Zeta 的隔离实验脚本与证据。
- `assets`：README 的视觉素材。

## 许可证

仓库根目录的 [LICENSE](LICENSE) 为 Apache-2.0。`apps/web` 与部分依赖来自第三方开源项目，沿用其版权声明与许可；各来源的许可与附加条件逐项见[第三方声明](THIRD_PARTY_NOTICES.md)，进一步使用和发布前应核实。

## 关于作者

[wuxiy](https://github.com/wuxiy) —— w-data 是个人研究项目，作者同时是平台的开发者与决策人。
