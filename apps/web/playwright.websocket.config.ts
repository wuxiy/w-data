import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:5173'

// 地址契约：浏览器访问 http://localhost:5173（必须在 Admin dev 配置的刷新 Cookie 白名单内）；
// 前端的 VITE_API_BASE_URL 指向用例内启动的断线注入代理 http://127.0.0.1:18123，由它转发到 WDATA_ADMIN_URL。
// 前提：隔离 Admin 已按 docs/guides/runtime-environment.md 启动并关闭登录验证码。
const webServerEnv = { ...process.env, VITE_API_BASE_URL: 'http://127.0.0.1:18123' } as Record<string, string>

export default defineConfig({
  testDir: './e2e',
  testMatch: /websocket-reconnect\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // 只用 list：trace、video 与截图会话产物不得留下带凭证的请求头。
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: process.env.WDATA_E2E_BROWSER ? { executablePath: process.env.WDATA_E2E_BROWSER } : undefined
  },
  webServer: {
    command: 'pnpm exec vite --host localhost --port 5173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: webServerEnv
  }
})
