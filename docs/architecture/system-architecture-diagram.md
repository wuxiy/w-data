# w-data 系统架构图

> 状态：设计稿，供审核；图中组件和能力不代表已经实现或完成联调。依据 [系统架构设计](system-architecture.md)绘制。

![w-data 系统架构图](../assets/w-data-system-architecture.png)

[可缩放 SVG](../assets/w-data-system-architecture.svg) · [可编辑 DOT 源文件](../assets/w-data-system-architecture.dot)

## 图中关系

1. **访问与权限**：统一工作台访问 ContiNew Admin 和独立的 w-data 业务应用。Admin 负责系统身份、角色、菜单等；w-data 管理项目和业务授权。跨应用身份与权限核验的具体方式尚待验证。
2. **调度与集成**：w-data 创建和触发 DolphinScheduler 工作流；DS 调度 Worker，Worker 向 w-data 登记并申请许可，然后提交 SeaTunnel Zeta 作业。w-data 查询 DS、Zeta 的状态和日志并对账。
3. **数据与分析**：SeaTunnel 从外部数据库、文件等读取数据并写入 Doris；w-data 对 Doris 执行授权后的查询和建模。数据源发现和连接测试也可能由 w-data 直接访问外部数据源，图中为突出集成主链省略该连线。
4. **数据归属**：PostgreSQL 平台库保存 Admin 自有表及 w-data 业务数据；DS 使用独立数据库保存其调度元数据。业务运行关联和已确认终态由 w-data 持久化；Zeta 的恢复点与 MapStore 状态分别持久化。
5. **AI**：AgentScope 在 w-data 业务应用内承载智能分析，调用本地或外部模型服务；语言版本、模型以及对外数据发送范围尚未确定。

蓝线表示任务控制和状态对账，绿线表示数据读写或查询，金线表示持久化依赖，紫线表示模型调用。虚线用于表示查询、回调或跨应用调用，不表示该能力已经实现。

## 审核边界

- 用户已决定现阶段不新增消息队列。原 qData 的其他消息用途仍需逐项梳理，不能以本图视作已完成替代。
- MongoDB 和 Neo4j 是否由 PostgreSQL 替代尚未决定；图中的平台数据库不代表已确认所有质量明细和血缘存储方案。
- 跨应用身份校验、Worker 认证与跨尝试防重复写入、日志采集归档、CDC 恢复及 Doris 数据一致性均为后续验证项。DS / Zeta 的有限测试结果见[验证记录](../analysis/2026-12-02-1000-ds-zeta-observability-validation.md)。
- PostgreSQL 平台库和 DS 调度库可以先位于同一 PostgreSQL 实例，但逻辑数据库及账号独立；单机部署形态不代表高可用。
