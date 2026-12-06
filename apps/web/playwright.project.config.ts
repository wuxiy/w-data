import { defineConfig } from '@playwright/test'

const baseURL = process.env.WDATA_E2E_BASE_URL ?? 'http://127.0.0.1:5173'

export default defineConfig({
  testDir: './e2e',
  testMatch: /project-(status|role-form|scheduler)\.spec\.ts/,
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.WDATA_E2E_BROWSER ? { executablePath: process.env.WDATA_E2E_BROWSER } : undefined
  },
  webServer: {
    command: 'pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 5173 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000
  }
})
