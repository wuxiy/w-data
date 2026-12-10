import { expect, test, type Locator, type Page } from '@playwright/test'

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

async function installFixture(page: Page, origin: string, options: { failTest?: boolean; failSave?: boolean } = {}) {
  const saves: Array<{ method: string; body: Record<string, unknown> }> = []
  const metadataUrls: string[] = []
  let popupAttempts = 0
  let detail = { ...source, projectIds: [...source.projectIds] }
  let detailMode: 'normal' | 'hold' | 'fail' = 'normal'
  let detailRequests = 0
  let releaseDetail: (() => void) | undefined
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
    // 登录公告弹窗的未读数请求故意不被模拟（直接中止）：listUnreadNoticeIds 声明了 silent，
    // 失败必须保持安静，不弹错误提示；计数用于确认失败路径确实发生（首次 + 1 次重试）。
    if (url.pathname === '/api/user/message/notice/unread/POPUP' && request.method() === 'GET') {
      popupAttempts += 1
      return route.abort('blockedbyclient')
    }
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
      if (options.failSave)
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '保存失败' } })
      detail = { ...detail, projectIds: request.postDataJSON().projectIds }
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources/31' && request.method() === 'GET') {
      detailRequests += 1
      if (detailMode === 'hold') await new Promise<void>(resolve => (releaseDetail = resolve))
      if (detailMode === 'fail')
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '详情读取失败' } })
      return route.fulfill({ json: { success: true, data: detail } })
    }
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
  return {
    saves,
    metadataUrls,
    popupAttempts: () => popupAttempts,
    setDetailMode: (mode: 'normal' | 'hold' | 'fail') => (detailMode = mode),
    detailRequests: () => detailRequests,
    releaseDetail: () => releaseDetail?.()
  }
}

async function cacheThenRemoveProjects(page: Page) {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: '仓库连接' })
  await row.getByRole('button', { name: '详情' }).click()
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).getByText('项目甲')).toBeVisible()
  await page.getByRole('dialog', { name: '数据连接详情' }).getByRole('button', { name: '关闭' }).click()
  await row.getByRole('button', { name: '编辑' }).click()
  await page.getByRole('checkbox', { name: '项目甲' }).uncheck()
  await page.getByRole('checkbox', { name: '项目 2（未显示在当前项目列表）' }).click()
  const saved = page.waitForResponse(
    response => response.request().method() === 'PUT' && response.url().endsWith('/api/wdata/datasources/31')
  )
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await saved
  await expect(page.getByRole('dialog', { name: '编辑数据连接' })).toHaveCount(0)
  return row
}

test('解除项目后重新打开详情获取最新数据', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  const row = await cacheThenRemoveProjects(page)
  expect(fixture.saves[0].body.projectIds).toEqual([])
  await row.getByRole('button', { name: '详情' }).click()
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).getByText('未分配')).toBeVisible()
  expect(fixture.detailRequests()).toBe(2)
})

test('详情刷新等待响应时不展示旧项目', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  const row = await cacheThenRemoveProjects(page)
  fixture.setDetailMode('hold')
  await row.getByRole('button', { name: '详情' }).click()
  try {
    await expect.poll(fixture.detailRequests).toBe(2)
    const dialog = page.getByRole('dialog', { name: '数据连接详情' })
    await expect(dialog.getByText('正在加载…')).toBeVisible()
    await expect(dialog.getByText('项目甲')).toHaveCount(0)
  } finally {
    fixture.releaseDetail()
  }
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).getByText('未分配')).toBeVisible()
})

test('详情刷新失败时不展示旧项目并可重试', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  const row = await cacheThenRemoveProjects(page)
  fixture.setDetailMode('fail')
  await row.getByRole('button', { name: '详情' }).click()
  const dialog = page.getByRole('dialog', { name: '数据连接详情' })
  await expect(dialog.getByRole('button', { name: '加载失败，重试' })).toBeVisible()
  await expect(dialog.getByText('项目甲')).toHaveCount(0)
  fixture.setDetailMode('normal')
  await dialog.getByRole('button', { name: '加载失败，重试' }).click()
  await expect(dialog.getByText('未分配')).toBeVisible()
})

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
  await expect(page.getByText('数据连接已更新')).toBeVisible()
  expect(fixture.saves[0].body.password).toBeNull()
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

interface Box {
  x: number
  y: number
  width: number
  height: number
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

async function boundingBoxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('元素没有边界框')
  return box
}

async function visibleToastBoxes(page: Page): Promise<Box[]> {
  const toasts = page.locator('[data-slot="toast"]')
  await expect(toasts.first()).toBeVisible()
  const boxes: Box[] = []
  const count = await toasts.count()
  for (let index = 0; index < count; index++) {
    const box = await toasts.nth(index).boundingBox()
    if (box) boxes.push(box)
  }
  return boxes
}

function drawerFooterButtons(page: Page): Array<[string, Locator]> {
  return [
    ['保存', page.getByRole('button', { name: '保存', exact: true })],
    ['取消', page.getByRole('button', { name: '取消', exact: true })],
    ['测试连接', page.getByRole('button', { name: '测试连接', exact: true })]
  ]
}

test('错误 toast 不遮挡抽屉页脚按钮且不拦截点击', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { failSave: true })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  let saves = 0

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 }
  ]) {
    await page.setViewportSize(viewport)
    // 让一条错误 toast 处于可见状态：保存失败后抽屉保持打开
    await page.getByRole('button', { name: '保存', exact: true }).click()
    saves += 1
    await expect(page.getByText('保存失败').first()).toBeVisible()
    await expect.poll(() => fixture.saves.length).toBe(saves)

    // toast 可见时页脚每个按钮都不能被任何 toast 矩形遮挡
    const toastBoxes = await visibleToastBoxes(page)
    expect(toastBoxes.length).toBeGreaterThanOrEqual(1)
    for (const [name, locator] of drawerFooterButtons(page)) {
      const buttonBox = await boundingBoxOf(locator)
      for (const toastBox of toastBoxes) {
        expect(intersects(toastBox, buttonBox), `${viewport.width}×${viewport.height} 的「${name}」被 toast 遮挡`).toBe(
          false
        )
      }
    }

    // toast 可见时点击保存必须立即发出请求（toast 存活 5 秒，1.5 秒内未发出即说明点击被拦截）
    await page.getByRole('button', { name: '保存', exact: true }).click({ timeout: 1_500 })
    saves += 1
    await expect.poll(() => fixture.saves.length).toBe(saves)
  }
})

test('公告未读数请求失败时不弹错误提示', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await expect(page.getByRole('row').filter({ hasText: '仓库连接' })).toBeVisible()

  // 夹具对公告未读数请求直接中止：登录后的首次查询与 1 次重试都失败，全程不得出现错误提示
  await expect.poll(() => fixture.popupAttempts(), { timeout: 10_000 }).toBeGreaterThanOrEqual(2)
  await page.waitForTimeout(1_500)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  await expect(page.getByText('网络连接失败，请检查您的网络')).toHaveCount(0)
})
