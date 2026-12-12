import { defineConfig } from '@playwright/test'

// 运行器核对容器归属和本次端口映射，配置再次阻止缺失变量、非回环及默认服务回退。
const env = process.env
const required = [
  'E2E_USERNAME',
  'E2E_PASSWORD',
  'E2E_MEMBER_USERNAME',
  'E2E_MEMBER_PASSWORD',
  ...['DORIS', 'TARGET'].flatMap(type =>
    ['HOST', 'PORT', 'DATABASE', 'USERNAME', 'PASSWORD'].map(key => `WDATA_E2E_${type}_${key}`)
  ),
  'WDATA_E2E_TARGET_SCHEMA'
]
const portValid = (value: string | undefined) => /^[1-9]\d{0,4}$/.test(value ?? '') && Number(value) <= 65535
const urlValid = (value: string | undefined) => portValid(/^http:\/\/127\.0\.0\.1:(\d+)$/.exec(value ?? '')?.[1])
if (
  !/^[a-f0-9]{24}$/.test(env.WDATA_DORIS_STACK_ID ?? '') ||
  required.some(key => !env[key]) ||
  !urlValid(env.WDATA_ADMIN_URL) ||
  !urlValid(env.WDATA_BUSINESS_URL) ||
  env.WDATA_E2E_DORIS_HOST !== '127.0.0.1' ||
  env.WDATA_E2E_TARGET_HOST !== '127.0.0.1' ||
  !portValid(env.WDATA_E2E_DORIS_PORT) ||
  !portValid(env.WDATA_E2E_TARGET_PORT)
) {
  throw new Error('Doris 隔离栈环境无效，请经 scripts/isolated-doris-stack.sh 运行')
}

export default defineConfig({
  testDir: './e2e',
  testMatch: /datasource-doris\.spec\.ts$/,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1440, height: 900 },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    launchOptions: env.WDATA_E2E_BROWSER ? { executablePath: env.WDATA_E2E_BROWSER } : undefined
  },
  webServer: {
    command: 'pnpm exec vite --host localhost --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_API_BASE_URL: env.WDATA_ADMIN_URL!, VITE_WDATA_API_BASE_URL: env.WDATA_BUSINESS_URL! }
  }
})
