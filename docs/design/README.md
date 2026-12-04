# 设计文档索引

## 职责

`docs/design/` 存放稳定的应用层 owner doc，回答“当前支持的应用行为是什么”。

本目录负责：

- 产品功能基线
- 页面与流程行为
- 角色与权限
- 应用外壳行为

跨功能的技术结构（模块边界、事务与集成模式、响应约定）归 `docs/architecture/`。

## 范围边界

- `docs/requirements/` 负责当前切片应当构建什么
- `docs/design/` 负责切片验收之后的稳定应用层基线
- `docs/architecture/` 负责技术设计与跨功能结构

一项功能同时依赖业务设计与技术设计时，两类内容分文件存放并互相引用。

## Owner Doc 清单

| 文档 | 负责的主题 |
| --- | --- |
| `app-overview.md` | 应用总览：主要界面、导航模型、用户角色、核心流程、关键领域对象与集成点 |
| `feature-inventory.md` | 功能清单：每项功能的支持状态、owner doc 与需求来源 |
| `roles-and-permissions.md` | 角色模型：平台角色、项目角色、授权规则与数据源权限 |
| `domain-design-guidelines.md` | 领域归属：业务域与设计文档的对应关系及跨域归属规则 |
| `continew-foundation.md` | ContiNew 基础管理底座：已接入能力与底座适配约束 |
| `project-management.md` | 项目管理：项目、成员、项目角色与 DolphinScheduler 项目关联的行为 |
| `datasource-management.md` | 数据源管理：PostgreSQL 数据连接首条切片的配置、权限与限制 |

`flow-overview.md`（全局流程 / 状态机总览）在业务域与跨域流程增多时按需创建，当前不存在。

## 维护规则

每份文档只负责一个稳定主题，以当前时态描述现状。支持的行为发生变化时，在同一变更中更新对应的 owner doc。实施顺序属于 `docs/roadmaps/`，工作项状态只存在于路线图复选框，不在本目录维护。
