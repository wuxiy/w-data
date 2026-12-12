import { expect, test } from '@playwright/test'

import { installFixture } from './datasource-fixture'

// 对旧有 PostgreSQL 形状的响应仅替换主键值，避免依赖新增类型或专属控件。
for (const [primaryKey, text] of [
  [true, '是'],
  [false, '否'],
  [null, '未知']
] as const) {
  test(`主键字段 ${primaryKey} 显示为${text}`, async ({ page, baseURL }) => {
    await installFixture(page, new URL(baseURL!).origin, { primaryKey })
    await page.goto('/asset/datasource')
    await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '表结构' }).click()
    await page.getByLabel('项目', { exact: true }).selectOption('1')
    await page.getByLabel('数据表或视图').selectOption('orders')
    const row = page.getByRole('row').filter({ hasText: 'int8' })
    await expect(row.getByRole('cell').nth(6)).toHaveText(text)
  })
}
