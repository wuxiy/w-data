# 02 数据源详情重新打开后显示过期项目

## Problem

普通成员先打开数据源详情，再编辑解除项目关联并重新打开详情时，抽屉仍显示原项目；后端关联已解除，错误仅在展示层，但会误导用户判断项目分配状态。

## Reproduction

在隔离 Admin、业务服务和 PostgreSQL 环境以有权分配的普通成员登录；打开已分配数据源的详情并关闭，在编辑抽屉解除项目并保存，再打开详情。复现及修复后验证记录在 `docs/testing/2026/12-07.md`。

## Diagnostic Method

先核对实际保存请求、响应和同一成员的详情接口：PUT 的项目列表为空且返回 200，随后 GET 返回空列表，排除服务端未保存和测试复用了旧成功提示。用浏览器请求及非敏感缓存状态观测：首次打开有 GET；编辑后缓存被标记失效且无观察者；重新打开无 GET，缓存仍有一个项目，详情持续显示旧值。隔离环境中多次重现。

## Root Cause

详情查询继承全局 `refetchOnMount: false`。保存时的 invalidate 默认重取活跃查询，而已关闭的详情查询没有观察者；再次挂载时即使缓存失效也不重新请求，保留旧数据。

## Fix

数据源详情沿用已有详情策略，使用零 staleTime 并在挂载时刷新；刷新期间和请求失败时隐藏全部旧详情，失败提供重试。全局查询策略不变。

## Tests

- `apps/web/e2e/datasource.spec.ts`：模拟浏览器覆盖解除后重开、延迟加载不展示旧数据、请求失败不展示旧数据及重试；旧实现三项均失败，修复后完整套件 8 项通过。
- `apps/web/e2e/datasource-permissions.spec.ts`：隔离真实后端浏览器用例 5 验证 PUT、同一成员 GET 和界面重开结果；修复前失败、修复后通过；同轮 11 项通过。浏览器回归保留是为了覆盖真实 Query 缓存生命周期、抽屉渲染与网络时序，单纯函数测试不能验证这些交互。

## Affected Artifacts

- `apps/web/src/routes/(main)/(app)/asset/datasource/-components/datasource-detail.tsx:9` — 详情查询刷新策略与旧数据展示门控。
- `apps/web/e2e/datasource.spec.ts:158` — 三项模拟浏览器回归。
- `apps/web/e2e/datasource-permissions.spec.ts:528` — 真实服务端关联解除与详情回归（用例 5）。

## Notes For Future Refactors

- 如果更改全局 `refetchOnMount`、详情查询缓存键或抽屉挂载方式，保留先打开、关闭、更新、重开的回归，避免无观察者时只失效不重取。
- 刷新或重试失败时不要重新展示旧的项目关联；应保持加载或可重试错误状态。
