import { expect, test, type Page } from '@playwright/test'

const source = {
  id: '31',
  datasourceName: '仓库连接',
  datasourceType: 'PostgreSQL',
  ip: 'pg.example',
  port: 5432,
  database: 'warehouse',
  schema: 'public',
  username: 'reader',
  sslMode: 'disable',
  description: '测试数据源',
  remark: '',
  validFlag: '1',
  projectIds: ['1', '2'],
  hasPassword: true,
  createBy: 'fixture',
  createTime: '2026-01-01T00:00:00Z',
  updateBy: 'fixture',
  updateTime: '2026-01-01T00:00:00Z'
}

async function installFixture(page: Page, origin: string, options: { failTest?: boolean } = {}) {
  const saves: Array<{ method: string; body: Record<string, unknown> }> = []
  const metadataUrls: string[] = []
  await page.addInitScript(() => {
    sessionStorage.setItem('continew.access-token', 'fixture-only-token')
    sessionStorage.setItem('continew.tenant-id', '0')
  })
  await page.routeWebSocket('**/*', () => {})
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort('blockedbyclient')
    if (url.pathname === '/api/auth/user/info')
      return route.fulfill({
        json: {
          success: true,
          data: { id: 1, username: 'fixture', nickname: '测试用户', roles: [], permissions: ['*:*:*'] }
        }
      })
    if (url.pathname === '/api/auth/user/route')
      return route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: '1',
              parentId: '0',
              type: 1,
              title: '数据资产',
              path: '/asset',
              children: [{ id: '2', parentId: '1', type: 2, title: '数据连接', path: '/asset/datasource' }]
            }
          ]
        }
      })
    if (url.pathname === '/api/system/common/dict/option/site')
      return route.fulfill({ json: { success: true, data: [] } })
    if (url.pathname === '/api/user/message/notice/unread/POPUP' && request.method() === 'GET')
      return route.fulfill({ json: { success: true, data: [] } })
    if (url.pathname === '/api/wdata/projects/current')
      return route.fulfill({
        json: { success: true, data: { list: [{ id: '1', name: '项目甲', permissions: ['*:*:*'] }], total: 1 } }
      })
    if (url.pathname === '/api/wdata/datasources/test') {
      if (options.failTest)
        return route.fulfill({ status: 400, json: { success: false, code: '400', msg: '测试失败' } })
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources' && request.method() === 'GET')
      return route.fulfill({ json: { success: true, data: { list: [source], total: 1 } } })
    if (url.pathname === '/api/wdata/datasources' && request.method() === 'POST') {
      saves.push({ method: request.method(), body: request.postDataJSON() })
      return route.fulfill({ json: { success: true, data: { id: '32' } } })
    }
    if (url.pathname === '/api/wdata/datasources/31' && request.method() === 'PUT') {
      saves.push({ method: request.method(), body: request.postDataJSON() })
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources/31' && request.method() === 'GET')
      return route.fulfill({ json: { success: true, data: source } })
    if (url.pathname.startsWith('/api/wdata/datasources/31/')) {
      metadataUrls.push(url.pathname + url.search)
      if (url.pathname.endsWith('/schemas')) return route.fulfill({ json: { success: true, data: ['public'] } })
      if (url.pathname.endsWith('/tables'))
        return route.fulfill({ json: { success: true, data: [{ name: 'orders', type: 'TABLE', remarks: '订单表' }] } })
      if (url.pathname.endsWith('/columns'))
        return route.fulfill({
          json: {
            success: true,
            data: [
              {
                name: 'id',
                type: 'int8',
                size: 19,
                scale: 0,
                nullable: false,
                remarks: '主键',
                primaryKey: true,
                ordinal: 1,
                defaultValue: null
              }
            ]
          }
        })
    }
    if (url.pathname.startsWith('/api/') || ['fetch', 'xhr'].includes(request.resourceType()))
      return route.abort('blockedbyclient')
    return route.continue()
  })
  return { saves, metadataUrls }
}

test('新增连接测试失败后只能确认保存为停用', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { failTest: true })
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  await page.getByLabel('数据源名称 *').fill('新连接')
  await page.getByLabel('主机地址 *').fill('pg.example')
  await page.getByLabel('账号 *').fill('reader')
  await page.getByLabel('密码 *').fill('fixture-password')
  await page.getByLabel('数据库名 *').fill('warehouse')
  await page.getByLabel('描述 *').fill('测试连接失败')
  await page.getByRole('checkbox', { name: '项目甲' }).check()
  await page.getByLabel('状态', { exact: true }).selectOption('1')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toContainText('连接测试未通过')
  expect(fixture.saves).toHaveLength(0)
  await page.getByRole('button', { name: '停用并保存' }).click()
  await expect(page.getByText('数据连接已创建')).toBeVisible()
  expect(fixture.saves).toHaveLength(1)
  expect(fixture.saves[0].body).toMatchObject({ validFlag: '0', projectIds: ['1'], password: 'fixture-password' })
})

test('编辑保留原密码，改变 SSL 后要求重新输入', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('数据库名 *')).toBeDisabled()
  await expect(page.getByLabel('Schema *')).toBeDisabled()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const updatedToast = page.getByText('数据连接已更新')
  await expect(updatedToast).toBeVisible()
  expect(fixture.saves[0].body.password).toBeNull()
  await updatedToast.hover()
  await page.getByRole('button', { name: 'Close toast' }).click()
  await expect(updatedToast).toHaveCount(0)
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  await page.getByLabel('SSL 模式').selectOption('require')
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled()
  await page.getByLabel('密码 *').fill('replacement-password')
  const missingProject = page.getByRole('checkbox', { name: '项目 2（未显示在当前项目列表）' })
  await missingProject.click()
  await expect(missingProject).toHaveCount(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => fixture.saves.length).toBe(2)
  expect(fixture.saves[1].body).toMatchObject({
    sslMode: 'require',
    password: 'replacement-password',
    projectIds: ['1']
  })
})

test('元数据请求带项目范围并展示表字段', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '表结构' }).click()
  await page.getByLabel('项目', { exact: true }).selectOption('1')
  await page.getByLabel('数据表或视图').selectOption('orders')
  await expect(page.getByRole('row').filter({ hasText: 'int8' })).toContainText('主键')
  expect(fixture.metadataUrls).toHaveLength(3)
  for (const path of fixture.metadataUrls) expect(new URL(path, baseURL).searchParams.get('projectId')).toBe('1')
})
