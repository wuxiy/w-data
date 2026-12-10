import { defineConfig } from '@playwright/test'

// 普通成员数据源浏览器套件（WI19）专用配置：必须经仓库根的 scripts/isolated-stack.sh 运行，
// 它会拉起隔离 Admin（18100）、业务服务（8100）并导出两个后端地址。
// 地址契约：前端固定 http://localhost:5173（Admin dev 配置的刷新 Cookie 白名单只认 localhost:5173）；
// VITE_API_BASE_URL 指向隔离 Admin，VITE_WDATA_API_BASE_URL 指向隔离业务服务（vite 代理按前缀转发）。
const adminUrl = process.env.WDATA_ADMIN_URL
const businessUrl = process.env.WDATA_BUSINESS_URL
// 泄漏回归（e2e/safe-diagnostics.spec.ts）复用本配置：WDATA_E2E_DIAGNOSTICS=1 时只选它，并且不启动开发
// 服务器——它用路由拦截在内存里提供页面、起回环桩服务，不占 5173，也不需要后端。
const diagnosticsOnly = process.env.WDATA_E2E_DIAGNOSTICS === '1'

const webServerEnv = { ...process.env } as Record<string, string>
if (adminUrl) webServerEnv.VITE_API_BASE_URL = adminUrl
if (businessUrl) webServerEnv.VITE_WDATA_API_BASE_URL = businessUrl

export default defineConfig({
  testDir: './e2e',
  testMatch: diagnosticsOnly ? /safe-diagnostics\.spec\.ts/ : /datasource-permissions\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // 只用 list：trace、video 与截图会话产物不得留下带凭证的请求头。
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: process.env.WDATA_E2E_BROWSER ? { executablePath: process.env.WDATA_E2E_BROWSER } : undefined
  },
  ...(diagnosticsOnly
    ? {}
    : {
        webServer: {
          command: 'pnpm exec vite --host localhost --port 5173 --strictPort',
          url: 'http://localhost:5173',
          reuseExistingServer: false,
          timeout: 120_000,
          env: webServerEnv
        }
      })
})
