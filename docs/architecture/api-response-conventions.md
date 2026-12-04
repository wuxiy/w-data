# API Response Conventions

## Purpose

记录 `wdata-server` 对外 HTTP 响应的现行约定，以及工作台对它的消费方式。每条结论都来自 `/services/wdata-server` 与 `apps/web` 的现有源码；调整这些约定属于契约变更，需要走计划并同步前后端。

## Principle

- 所有 Controller 返回统一封装 `tech.wdata.project.ProjectModels.Result<T>`，不为单个接口另造 Map 协议。`Result<T>` 的字段为 `boolean success`、`String code`、`String msg`、`T data`。
- 请求体与响应体使用具名 Java `record`（`ProjectModels`、`DatasourceModels`）。
- ID 在 JSON 中一律是字符串：响应侧由 `RowMapper` 以 `getString` 读取；请求体侧以 `String` 声明并要求数字字串（如 `ProjectInput.managerId`）；URL 路径中的 ID 由 Spring 解析为 `long`（如 `ProjectController` 的 `@PathVariable("id") long id`）。
- ContiNew Admin 自身接口沿用上游约定，本仓库不修改（见 ContiNew Admin Endpoints）。

## Response Envelope

成功与失败使用同一封装：

```json
{ "success": true,  "code": "0",   "msg": "成功", "data": { "id": "32" } }
{ "success": false, "code": "409", "msg": "调度项目已关联或结果待确认，暂不能删除", "data": null }
```

- **成功响应**由 `Result.ok(value)` 产生：`success` 为 `true`、`code` 为 `"0"`、`msg` 固定为 `"成功"`、`data` 为返回值；无返回数据的接口 `data` 为 `null`。成功体带 `msg` 是本服务既有的固定约定，前端不据此弹出提示（见 Frontend Consumption）；调整它属于契约变更。
- **失败响应**的 `success` 为 `false`、`data` 为 `null`；`code` 是 HTTP 状态码的十进制字符串，`msg` 是面向调用方的说明。
- 封装中不存在“HTTP 200 加业务失败码”的分支：`success` 为 `false` 的 `Result` 只在 `ApiExceptionHandler` 中构造，并始终伴随非 2xx 状态码。

## Status Code Discipline

- **业务预期失败返回真实 HTTP 状态码。** 服务层抛出 `ResponseStatusException`，`ApiExceptionHandler.status` 以同一状态码响应，`code` 为该状态码的字符串，`msg` 为异常的 reason。现有代码使用的状态码：
  - `400`：参数或状态无效（如 `DatasourceService.bad`、`PgDatasourceConnector.invalid`）。
  - `403`：平台权限或项目权限不足（如 `IdentityClient.Principal.require`、`ProjectAccess.require`）；数据源连接目标不在允许名单（`PgDatasourceConnector.validate`）。
  - `404`：资源不存在或无权访问（如 `ProjectAccess.require`、`DatasourceService.notFound`）。
  - `409`：状态冲突（如 `ProjectService.delete` 的删除保护、`DatasourceService.conflict`）。
  - `422`：数据源元数据超出返回上限（`PgDatasourceConnector.withConnection`）。
  - `502`：数据源连接或元数据读取失败，驱动原始报错不外传（`PgDatasourceConnector.withConnection`）。
  - `503`：主密钥未配置（`DatasourceSecrets.requireKeyAndIdentity`）、数据源连接并发已满（`PgDatasourceConnector.withConnection`）、身份服务不可用（`IdentityClient.get`）。
  - 身份校验阶段由 `IdentityClient.verify` 抛出的 `401`、`403`、`503` 不走本条，而是被 `IdentityFilter` 改写为下文的固定体。
- **请求体校验失败**：`ApiExceptionHandler.validation` 捕获 `MethodArgumentNotValidException`，返回 HTTP `400`、`code` 为 `"400"`、`msg` 为 `"表单字段无效，请检查后重试"`。
- **HTTP 500 只属于未预期的异常。** `ApiExceptionHandler` 只显式处理上述两类异常；其他异常（如服务层用于断言不变量的 `IllegalStateException`）不由它映射，也不会被包装成 `Result`。业务代码中没有任何以 500 表达可预期失败的分支。

## Identity Failure And Cache-Control

`IdentityFilter` 是以 `@Component` 注册、未限定 URL 的 `OncePerRequestFilter`，对每个请求调用 `IdentityClient.verify`：

- 身份校验通过后，在把请求交给后续处理之前设置 `Cache-Control: no-store`。
- 身份校验失败时，`IdentityFilter` 以 `IdentityClient.verify` 抛出的状态码（`401`、`403` 或 `503`）直接写出下面的固定体并返回，**不设置 `Cache-Control`**，请求不会到达 Controller。固定体不经过 `ApiExceptionHandler`，`msg` 不反映具体原因：

```json
{ "success": false, "code": "IDENTITY_DENIED", "msg": "身份验证失败或身份服务不可用" }
```

## Frontend Consumption

前端统一经 `apps/web/src/lib/http.ts` 的 `send()` 处理封装：

- 以响应体的 `success` 字段判定成败。成功时只把 `data` 返回给调用方，`msg` 不参与，因此成功体带 `msg` 不会触发提示。失败时抛出 `ApiError`（携带 `code` 与 HTTP 状态码），提示文案取响应体的 `msg` 或 `message`，缺失时取按状态码的默认文案。
- 响应体不是封装或无法解析时按失败处理。HTTP `401` 触发一次会话刷新并重试；重试仍为 `401`，或请求不带访问令牌时，按会话失效处理。
- 项目与数据源接口在 `apps/web/src/lib/api/project.ts`、`apps/web/src/lib/api/datasource.ts` 中统一设置 `handleForbiddenLocally: true`：HTTP `403` 由页面本地处理，不触发全局的拒绝访问跳转。数据源连接测试（`testDataSource`）另设 `silent: true`，由页面自行呈现结果。

## ContiNew Admin Endpoints

Admin 自身接口沿用上游约定，不在本仓库修改。本仓库只以两类消费者依赖它的响应形状：前端以 `ApiResponse<T>`（`success`、`code`、`msg`、可选 `timestamp`、`data`，定义在 `apps/web/src/lib/api/types.ts`）判定成败；`IdentityClient` 以 `Envelope`（`success`、`data`）读取覆盖层的 `/wdata-identity` 端点。覆盖层 `WdataIdentityController` 的方法直接返回 `record`，外层封装由 Admin 侧统一完成，其上游实现不在本仓库。
