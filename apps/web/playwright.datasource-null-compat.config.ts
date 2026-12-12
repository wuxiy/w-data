import { defineConfig } from '@playwright/test'

import datasource from './playwright.datasource.config'

export default defineConfig(datasource, {
  testMatch: /datasource-null-compat\.probe\.ts$/
})
