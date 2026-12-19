import { defineConfig } from '@playwright/test'

// 运行器核对容器归属和本次端口映射，配置再次阻止缺失变量、非回环及默认服务回退。
// 治理套件读取目标数据：登记运行器给的 PostgreSQL 只读源与 Doris 只读源，采集、预览、
// 数据查询与质量核对都只读，不往目标里写任何东西。
const env = process.env
const required = [
  'E2E_USERNAME',
  'E2E_PASSWORD',
  'E2E_MEMBER_USERNAME',
  'E2E_MEMBER_PASSWORD',
  ...['HOST', 'PORT', 'DATABASE', 'SCHEMA', 'USERNAME', 'PASSWORD'].map(key => `WDATA_E2E_TARGET_${key}`),
  ...['HOST', 'PORT', 'DATABASE', 'USERNAME', 'PASSWORD'].map(key => `WDATA_E2E_DORIS_${key}`)
]
const portValid = (value: string | undefined) => /^[1-9]\d{0,4}$/.test(value ?? '') && Number(value) <= 65535
const urlValid = (value: string | undefined) => portValid(/^http:\/\/127\.0\.0\.1:(\d+)$/.exec(value ?? '')?.[1])
if (
  !/^[a-f0-9]{24}$/.test(env.WDATA_DORIS_STACK_ID ?? '') ||
  required.some(key => !env[key]) ||
  !urlValid(env.WDATA_ADMIN_URL) ||
  !urlValid(env.WDATA_BUSINESS_URL) ||
  env.WDATA_E2E_TARGET_HOST !== '127.0.0.1' ||
  !portValid(env.WDATA_E2E_TARGET_PORT) ||
  env.WDATA_E2E_DORIS_HOST !== '127.0.0.1' ||
  !portValid(env.WDATA_E2E_DORIS_PORT)
) {
  throw new Error('治理隔离栈环境无效，请经 scripts/isolated-doris-stack.sh 运行')
}

export default defineConfig({
  testDir: './e2e',
  testMatch: /governance\.spec\.ts$/,
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 15_000 },
  // 调试时把结果另存为 JSON：运行器只回显它认识的诊断行，其余输出不显示。
  reporter: env.WDATA_E2E_REPORT ? [['list'], ['json', { outputFile: env.WDATA_E2E_REPORT }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1440, height: 900 },
    // 动作与导航超时让卡住的操作尽早以定位器信息失败，而不是等到用例超时。
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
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
