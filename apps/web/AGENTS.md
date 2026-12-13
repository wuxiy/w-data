# continew-ui

ContiNew Admin 前端（React 19 / Vite 8 / shadcn/ui / Tailwind 4）。项目接口及验证范围见[项目管理](../../docs/design/project-management.md)；本文件只写前端目录内「看代码看不出来、且容易做错」的事。

## 技术栈

React 19 / Vite 8 / TypeScript / TanStack Router · Query · Table / Tailwind 4 / shadcn/ui（base-nova 风格）/ zustand / zod / oxlint / oxfmt / vitest。

- Node 版本锁定 `^22.0.0`（`package.json` 的 `engines`）；
- pnpm 版本以 `package.json` 的 `packageManager` 字段为准，不要用全局 pnpm 绕过。

## 目录职责

| 目录 | 职责 |
|:--|:--|
| `src/routes` | 页面（TanStack 文件路由，目录结构即 URL；`-` 前缀目录与 `()` 分组不进 URL） |
| `src/lib/api` | 接口定义，按业务域分文件（`user.ts`、`role.ts` 等） |
| `src/lib/http.ts` | 请求封装：超时、错误提示、401 会话刷新、租户 ID 头注入 |
| `src/navigation` | 后端菜单 → 侧栏/页签/面包屑映射，只认 `path` |
| `src/stores` | zustand 全局状态（auth、preferences、tabs 等） |
| `src/components/ui` | shadcn/ui（base-nova）拷贝组件层，CLI 生成后按需定制 |
| `src/components` | 业务组合组件（表格、抽屉、筛选行、删除确认等） |
| `tests` | Vitest 单元测试 |

## 硬约束

- **不手改 `src/routeTree.gen.ts`**。TanStack Router 插件自动生成，改动 `src/routes` 后由 `pnpm dev` / `pnpm build` 重新生成，diff 随本次改动一起提交。
- **新增页面**：在 `src/routes` 下建 `route.tsx`（`createFileRoute`），再到「系统管理 → 菜单」配置菜单，`path` 必须与路由文件的实际 URL 一致。菜单的 `component` 字段不参与路由解析，路由解析只认 `path`（`src/navigation/route-info.ts` 的 `findMenuByPath`），页面组件完全由文件路由决定。
- **接口调用统一走 `src/lib/http.ts`**，不直接 `fetch`：超时、错误提示、401 刷新、租户 ID 头都在这一层。
- **组件优先用 `src/components/ui` 已有组件**，不引入第二套 UI 库；图标统一用 `lucide-react`。
- **查询默认不在挂载时重取**：全局 `QueryClient` 的默认是 `refetchOnMount: false`（`src/lib/query-client.ts`）。抽屉、弹窗或路由每次打开都必须拿到新数据的查询，要显式写 `refetchOnMount: 'always'`，并保留「打开、关闭、更新、重开」的回归；否则同一会话里再次打开会沿用旧缓存。根因记录见 `docs/bugs/02-datasource-detail-stale-project.md`。

## 验证命令

在 `continew-ui/` 下执行：

```bash
pnpm check    # 依次执行下列五条，任一步失败即中断
```

| 命令 | 作用 |
|:--|:--|
| `pnpm fmt:check` | 格式检查（oxfmt），不通过时执行 `pnpm fmt` 修复 |
| `pnpm lint` | oxlint 静态检查 |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | vitest run |
| `pnpm build` | 生产构建，同时重新生成 `routeTree.gen.ts` |

排查失败原因时单独运行对应一条；提交前用 `pnpm check` 一把跑完。

两条 w-data 模拟接口的浏览器回归是 `pnpm e2e:project` 与 `pnpm exec playwright test -c playwright.datasource.config.ts`：每次运行先执行生产构建，再由预览服务器在 `127.0.0.1:5173` 提供页面，接口全部由用例模拟，不需要后端。浏览器经 `WDATA_E2E_BROWSER` 指定（未设置时用 Playwright 自带的浏览器）；5173 必须空闲，被占用时命令直接失败，不复用已有的服务器；不得与 `pnpm check`（同样写构建输出目录）或其他 Playwright 套件（同样用 5173）并发运行。

普通成员数据源的真实后端套件（`pnpm e2e:permissions`，对应 `playwright.permissions.config.ts` 与 `e2e/datasource-permissions.spec.ts`）不在此目录内直接运行：必须在仓库根经 `scripts/isolated-stack.sh` 运行（运行器拉起隔离 Admin、业务服务与目标库并导出后端地址与普通成员账号），它复用 5173，同样不得与其他套件并发。

这条套件的泄漏回归是 `pnpm e2e:diagnostics`（`e2e/safe-diagnostics.check.mjs` 驱动 `e2e/safe-diagnostics.spec.ts`，与真实套件共用 `playwright.permissions.config.ts`、`e2e/member-api.ts` 与 `e2e/safe-diagnostics.ts`）：它用运行时生成的合成哨兵和回环桩服务重放三条泄漏路径——密码填写失败、服务端异常消息、失败时写入测试产物的页面快照——并检查 WI17 探针对服务端消息与 SQL 通道输出的处理。不需要后端、不占 5173，需要 `WDATA_E2E_BROWSER`。改动上述共用文件或 `scripts/verify-datasource-association.mjs` 后要重跑；失败时只报告哨兵命中的位置，不要把哨兵贴进文档。

oxfmt 会重排代码（含 JSX 折行），改动会波及你没动过的行。**提交前先跑 `pnpm fmt`**，避免把格式化噪声混进功能提交。

本文件不受格式检查约束：`.oxfmtrc.json` 的 `ignorePatterns` 已排除 `**/AGENTS.md`，修改它无需跑 `pnpm fmt`。

## 示例：新增一个列表页

1. 建 `src/routes/(main)/(app)/system/<name>/route.tsx`，`createFileRoute` 指向该路径并挂页面组件，私有组件放同级 `-components/`；
2. 接口定义加到 `src/lib/api/<name>.ts`，请求经 `src/lib/http.ts` 发出；
3. 跑 `pnpm dev` 生成路由，登录后在「系统管理 → 菜单」新增菜单，`path` 填路由 URL（如 `/system/user` 对应 `src/routes/(main)/(app)/system/user/`）；
4. 跑上方五条验证命令。
