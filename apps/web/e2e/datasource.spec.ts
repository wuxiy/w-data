import { expect, test, type Locator, type Page } from '@playwright/test'

import { installFixture } from './datasource-fixture'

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

test('切换类型回到第一页，重置恢复全部数据源', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { paginated: true })
  const lastQuery = () => Object.fromEntries(fixture.queries.at(-1) ?? [])
  await page.goto('/asset/datasource')
  const name = page.getByLabel('数据源名称', { exact: true })
  const type = page.getByLabel('筛选数据源类型')
  await name.fill(' 仓库 ')
  await name.press('Enter')
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', name: '仓库' })
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(lastQuery).toMatchObject({ page: '2' })
  await type.selectOption('Doris')
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', name: '仓库', datasourceType: 'Doris' })
  await type.selectOption('PostgreSQL')
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', name: '仓库', datasourceType: 'PostgreSQL' })
  await page.getByRole('button', { name: '下一页' }).click()
  await expect.poll(lastQuery).toMatchObject({ page: '2', datasourceType: 'PostgreSQL' })
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(name).toHaveValue('')
  await expect(type).toHaveValue('')
  await expect(page.getByRole('button', { name: '上一页' })).toBeDisabled()
  await expect(page.getByText('共 30 条')).toBeVisible()
})

test('新建 Doris 仅输入一次库名，切换类型不沿用已通过的连接测试', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  const type = form.getByLabel('数据源类型 *')
  await expect(type).toHaveValue('PostgreSQL')
  await form.getByLabel('数据源名称 *').fill('分析库')
  await form.getByLabel('主机地址 *').fill('db.example')
  await form.getByLabel('账号 *').fill('reader')
  await form.getByLabel('密码 *').fill(crypto.randomUUID())
  await form.getByLabel('数据库名 *').fill(' warehouse ')
  await form.getByLabel('描述 *').fill('切换类型')
  await form.getByRole('button', { name: '测试连接' }).click()
  await expect(form.getByText('连接测试通过')).toBeVisible()
  await type.selectOption('Doris')
  await expect(form.getByLabel('端口 *')).toHaveValue('9030')
  await expect(form.getByLabel('Schema *')).toHaveCount(0)
  await expect(form.getByText('连接测试通过')).toHaveCount(0)
  await type.selectOption('PostgreSQL')
  await expect(form.getByLabel('端口 *')).toHaveValue('5432')
  await form.getByLabel('Schema *').clear()
  await type.selectOption('Doris')
  await form.getByLabel('密码 *').fill(crypto.randomUUID())
  await form.getByRole('button', { name: '保存', exact: true }).click()
  await expect(form).toHaveCount(0)
  expect(fixture.saves[0].body).toMatchObject({
    datasourceType: 'Doris',
    port: 9030,
    database: 'warehouse',
    schema: 'warehouse',
    validFlag: '0'
  })
})
