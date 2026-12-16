import { expect, test, type Locator, type Page } from '@playwright/test'

import { installFixture } from './datasource-fixture'

async function cacheThenRemoveProjects(page: Page) {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: '仓库连接' })
  await row.getByRole('button', { name: '详情' }).click()
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).getByText('项目甲')).toBeVisible()
  await page.getByRole('dialog', { name: '数据连接详情' }).getByRole('button', { name: '关闭' }).click()
  await row.getByRole('button', { name: '编辑' }).click()
  const form = page.getByRole('dialog', { name: '编辑数据连接' })
  await form.getByRole('button', { name: '移除 项目甲', exact: true }).click()
  await form.getByRole('button', { name: '移除 项目 2（未显示在当前项目列表）', exact: true }).click()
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
  const createForm = page.getByRole('dialog', { name: '新增数据连接' })
  await createForm.getByRole('row').filter({ hasText: '项目甲' }).getByRole('checkbox').check()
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
  await expect(page.getByLabel('密码', { exact: true })).toHaveAttribute('placeholder', '留空以保留原密码')
  await expect(page.getByLabel('数据源类型 *')).toBeDisabled()
  await expect(page.getByLabel('数据库名 *')).toBeDisabled()
  await expect(page.getByLabel('Schema *')).toBeDisabled()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('数据连接已更新')).toBeVisible()
  expect(fixture.saves[0].body.password).toBeNull()
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  await page.getByLabel('SSL 模式').selectOption('require')
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled()
  await page.getByLabel('密码 *').fill('replacement-password')
  const editForm = page.getByRole('dialog', { name: '编辑数据连接' })
  const missingRemove = editForm.getByRole('button', { name: '移除 项目 2（未显示在当前项目列表）', exact: true })
  await missingRemove.click()
  await expect(missingRemove).toHaveCount(0)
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
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', name: '仓库', sort: 'createTime,desc' })
  await page.locator('a[data-slot="pagination-link"][aria-label="下一页"]').click()
  await expect.poll(lastQuery).toMatchObject({ page: '2', sort: 'createTime,desc' })
  await type.selectOption('Doris')
  await expect.poll(lastQuery).toEqual({
    page: '1',
    size: '10',
    name: '仓库',
    datasourceType: 'Doris',
    sort: 'createTime,desc'
  })
  await type.selectOption('PostgreSQL')
  await expect.poll(lastQuery).toEqual({
    page: '1',
    size: '10',
    name: '仓库',
    datasourceType: 'PostgreSQL',
    sort: 'createTime,desc'
  })
  await page.locator('a[data-slot="pagination-link"][aria-label="下一页"]').click()
  await expect.poll(lastQuery).toMatchObject({ page: '2', datasourceType: 'PostgreSQL', sort: 'createTime,desc' })
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(name).toHaveValue('')
  await expect(type).toHaveValue('')
  await expect(page.locator('a[data-slot="pagination-link"][aria-label="上一页"]')).toHaveAttribute(
    'aria-disabled',
    'true'
  )
  await expect(page.getByText('共 30 条，第 1 / 3 页')).toBeVisible()
  await page.locator('[data-slot="card"]').locator('button:has(svg.lucide-refresh-cw)').click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', sort: 'createTime,desc' })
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

test('行内开关取消不发请求，停用与启用确认后立即关闭弹窗并刷新列表', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  const toggle = page.getByRole('switch', { name: '仓库连接状态' })
  await expect(toggle).toBeChecked()
  const initialQueries = fixture.queries.length

  await toggle.click()
  const cancelDialog = page.getByRole('alertdialog')
  await expect(cancelDialog).toBeVisible()
  await expect(cancelDialog.getByText('停用数据连接', { exact: true })).toBeVisible()
  await expect(cancelDialog.getByText('确认要停用数据连接“仓库连接”吗？')).toBeVisible()
  await expect(page.locator('[role="switch"][aria-label="仓库连接状态"]')).toHaveAttribute('aria-checked', 'true')
  await cancelDialog.getByRole('button', { name: '取消' }).click()
  await expect(cancelDialog).toHaveCount(0)
  await expect(toggle).toBeChecked()
  expect(fixture.statusChanges).toHaveLength(0)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)

  await toggle.click()
  const disableDialog = page.getByRole('alertdialog')
  await disableDialog.getByRole('button', { name: '停用', exact: true }).click()
  await expect(disableDialog).toHaveCount(0)
  await expect(page.getByText('数据连接已停用')).toBeVisible()
  await expect(toggle).not.toBeChecked()
  await expect.poll(() => fixture.queries.length).toBe(initialQueries + 1)
  expect(fixture.statusChanges[0]).toEqual({
    method: 'PATCH',
    path: '/api/wdata/datasources/31/status',
    body: { validFlag: '0' }
  })

  await toggle.click()
  const enableDialog = page.getByRole('alertdialog')
  await expect(enableDialog.getByText('启用数据连接', { exact: true })).toBeVisible()
  await expect(enableDialog.getByText('确认要启用数据连接“仓库连接”吗？')).toBeVisible()
  await enableDialog.getByRole('button', { name: '启用', exact: true }).click()
  await expect(enableDialog).toHaveCount(0)
  await expect(page.getByText('数据连接已启用')).toBeVisible()
  await expect(toggle).toBeChecked()
  await expect.poll(() => fixture.queries.length).toBe(initialQueries + 2)
  expect(fixture.statusChanges[1]).toEqual({
    method: 'PATCH',
    path: '/api/wdata/datasources/31/status',
    body: { validFlag: '1' }
  })
})

test('停用与启用被业务规则拒绝（403）时回拨开关并显示服务端提示', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  fixture.setStatusMode({ status: 403, msg: '需要关联项目的管理员权限' })
  await page.goto('/asset/datasource')
  const pgToggle = page.getByRole('switch', { name: '仓库连接状态' })
  const dorisToggle = page.getByRole('switch', { name: '分析连接状态' })
  await expect(pgToggle).toBeChecked()
  await expect(dorisToggle).not.toBeChecked()
  const queriesBeforeDisable = fixture.queries.length

  await pgToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  await expect(page.getByText('需要关联项目的管理员权限')).toBeVisible()
  await expect(page.getByText('数据连接已停用')).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(pgToggle).toBeChecked()
  await expect.poll(() => fixture.queries.length).toBe(queriesBeforeDisable + 1)

  fixture.setStatusMode({ status: 403, msg: '未分配的数据源仅允许创建者管理' })
  const queriesBeforeEnable = fixture.queries.length
  await dorisToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  await expect(page.getByText('未分配的数据源仅允许创建者管理')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('数据连接已启用')).toHaveCount(0)
  await expect(dorisToggle).not.toBeChecked()
  await expect.poll(() => fixture.queries.length).toBe(queriesBeforeEnable + 1)
  expect(fixture.statusChanges).toEqual([
    { method: 'PATCH', path: '/api/wdata/datasources/31/status', body: { validFlag: '0' } },
    { method: 'PATCH', path: '/api/wdata/datasources/32/status', body: { validFlag: '1' } }
  ])
})

test('启用时连接不通（502）弹出警告框并回拨开关', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { initialValidFlag: '0' })
  fixture.setStatusMode({ status: 502, msg: '数据源连接或元数据读取失败' })
  await page.goto('/asset/datasource')
  const toggle = page.getByRole('switch', { name: '仓库连接状态' })
  await expect(toggle).not.toBeChecked()
  const queriesBefore = fixture.queries.length

  await toggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  const alert = page.getByRole('alertdialog')
  await expect(alert).toBeVisible()
  await expect(alert.getByText('数据连接', { exact: true })).toBeVisible()
  await expect(alert.getByText('数据连接启动失败，请查看数据库连接信息', { exact: true })).toBeVisible()
  await expect(alert.getByText('数据源连接或元数据读取失败', { exact: true })).toBeVisible()
  await alert.getByRole('button', { name: '确定', exact: true }).click()
  await expect(alert).toHaveCount(0)
  await expect(toggle).not.toBeChecked()
  await expect.poll(() => fixture.queries.length).toBe(queriesBefore + 1)
  expect(fixture.statusChanges[0]).toEqual({
    method: 'PATCH',
    path: '/api/wdata/datasources/31/status',
    body: { validFlag: '1' }
  })
})

test('状态变更挂起期间仅禁用当前行开关与写操作按钮，放行后恢复', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  fixture.setStatusMode('hold')
  await page.goto('/asset/datasource')
  const pgRow = page.getByRole('row').filter({ hasText: '仓库连接' })
  const dorisRow = page.getByRole('row').filter({ hasText: '分析连接' })
  const pgToggle = pgRow.getByRole('switch', { name: '仓库连接状态' })
  const dorisToggle = dorisRow.getByRole('switch', { name: '分析连接状态' })

  await pgToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  try {
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect.poll(() => fixture.statusChanges.length).toBe(1)
    await expect(pgToggle).toBeDisabled()
    await expect(pgToggle).not.toBeChecked()
    await expect(pgRow.getByRole('button', { name: '测试连接' })).toBeDisabled()
    await expect(pgRow.getByRole('button', { name: '编辑' })).toBeDisabled()
    await expect(pgRow.getByRole('button', { name: '删除' })).toBeDisabled()
    await expect(pgRow.getByRole('button', { name: '详情' })).toBeEnabled()
    await expect(pgRow.getByRole('button', { name: '表结构' })).toBeEnabled()

    await expect(dorisToggle).toBeEnabled()
    await expect(dorisRow.getByRole('button', { name: '测试连接' })).toBeEnabled()
    await expect(dorisRow.getByRole('button', { name: '编辑' })).toBeEnabled()
    await expect(dorisRow.getByRole('button', { name: '删除' })).toBeEnabled()
  } finally {
    fixture.releaseStatus()
  }

  await expect(page.getByText('数据连接已停用')).toBeVisible()
  await expect(pgToggle).toBeEnabled()
  await expect(pgToggle).not.toBeChecked()
  await expect(pgRow.getByRole('button', { name: '测试连接' })).toBeEnabled()
  await expect(pgRow.getByRole('button', { name: '编辑' })).toBeEnabled()
  await expect(pgRow.getByRole('button', { name: '删除' })).toBeEnabled()
})

test('无修改权限时行内开关禁用且点击无效', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    permissions: ['da:dataSource:list', 'da:dataSource:query']
  })
  await page.goto('/asset/datasource')
  const toggle = page.getByRole('switch', { name: '仓库连接状态' })
  await expect(toggle).toBeVisible()
  await expect(toggle).toBeDisabled()
  await expect(toggle).toBeChecked()
  await toggle.click({ force: true })
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(fixture.statusChanges).toHaveLength(0)
})

test('有修改权限但无测试权限时点击启用仅提示，停用仍可用', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    twoRows: true,
    permissions: ['da:dataSource:list', 'da:dataSource:query', 'da:dataSource:edit']
  })
  await page.goto('/asset/datasource')
  const dorisToggle = page.getByRole('switch', { name: '分析连接状态' })
  await expect(dorisToggle).not.toBeChecked()
  await dorisToggle.click()
  await expect(page.getByText('启用数据连接需要连接测试权限。')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(dorisToggle).not.toBeChecked()
  expect(fixture.statusChanges).toHaveLength(0)

  const pgToggle = page.getByRole('switch', { name: '仓库连接状态' })
  await expect(pgToggle).toBeChecked()
  await pgToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  await expect(page.getByText('数据连接已停用')).toBeVisible()
  await expect(pgToggle).not.toBeChecked()
  expect(fixture.statusChanges).toEqual([
    {
      method: 'PATCH',
      path: '/api/wdata/datasources/31/status',
      body: { validFlag: '0' }
    }
  ])
})

test('PostgreSQL 与 Doris 两类数据源共用同一行内启停路径', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  await page.goto('/asset/datasource')
  const pgToggle = page.getByRole('switch', { name: '仓库连接状态' })
  const dorisToggle = page.getByRole('switch', { name: '分析连接状态' })
  await expect(pgToggle).toBeChecked()
  await expect(dorisToggle).not.toBeChecked()

  await pgToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  await expect(pgToggle).not.toBeChecked()

  await pgToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  await expect(pgToggle).toBeChecked()

  await dorisToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  await expect(dorisToggle).toBeChecked()

  await dorisToggle.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  await expect(dorisToggle).not.toBeChecked()

  expect(fixture.statusChanges).toEqual([
    { method: 'PATCH', path: '/api/wdata/datasources/31/status', body: { validFlag: '0' } },
    { method: 'PATCH', path: '/api/wdata/datasources/31/status', body: { validFlag: '1' } },
    { method: 'PATCH', path: '/api/wdata/datasources/32/status', body: { validFlag: '1' } },
    { method: 'PATCH', path: '/api/wdata/datasources/32/status', body: { validFlag: '0' } }
  ])
})

test('列显隐支持隐藏、恢复与重置，选择列和操作列不可隐藏', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await expect(page.getByRole('row').filter({ hasText: '仓库连接' })).toBeVisible()

  const columnMenuTrigger = page
    .locator('[data-slot="card"]')
    .locator('button[data-slot="dropdown-menu-trigger"]:has(svg.lucide-sliders-horizontal)')
  const openColumnMenu = async () => {
    const menu = page.getByRole('menu')
    if (!(await menu.isVisible())) {
      await columnMenuTrigger.click()
      await expect(menu).toBeVisible()
    }
    return menu
  }

  let menu = await openColumnMenu()
  await expect(menu.getByText('显示的列', { exact: true })).toBeVisible()
  const items = menu.getByRole('menuitemcheckbox')
  await expect(items).toHaveText(['编号', '数据源名称', '描述', '类型', '创建人', '创建时间', '状态', '备注'])
  await expect(menu.getByRole('menuitemcheckbox', { name: /选择|select|操作|actions|createTime/i })).toHaveCount(0)

  await menu.getByRole('menuitemcheckbox', { name: '描述', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: '测试数据源', exact: true })).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: '编号', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '数据源名称', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '操作', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: '仓库连接', exact: true })).toBeVisible()

  menu = await openColumnMenu()
  await menu.getByRole('menuitemcheckbox', { name: '描述', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: '测试数据源', exact: true })).toBeVisible()

  menu = await openColumnMenu()
  await menu.getByRole('menuitemcheckbox', { name: '描述', exact: true }).click()
  menu = await openColumnMenu()
  await menu.getByRole('menuitemcheckbox', { name: '备注', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: '备注', exact: true })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: '测试备注', exact: true })).toHaveCount(0)

  menu = await openColumnMenu()
  await menu.getByRole('menuitem', { name: '重置' }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: '备注', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: '测试数据源', exact: true })).toBeVisible()
  await expect(page.getByRole('cell', { name: '测试备注', exact: true })).toBeVisible()
})

test('创建时间表头切换升降序，重置筛选不改变排序', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { multiPageCount: 25 })
  const lastQuery = () => Object.fromEntries(fixture.queries.at(-1) ?? [])
  const bodyRows = page.locator('tbody tr')
  const refreshButton = page.locator('[data-slot="card"]').locator('button:has(svg.lucide-refresh-cw)')

  await page.goto('/asset/datasource')
  await expect(bodyRows).toHaveCount(10)
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', sort: 'createTime,desc' })
  await expect(bodyRows.first()).toContainText('合成连接-25')
  await expect(bodyRows.last()).toContainText('合成连接-16')

  const sortButton = page.getByRole('button', { name: /创建时间/ })
  await expect(sortButton).toHaveAttribute('aria-label', '创建时间（降序）')
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,desc')

  // 在第二页切换排序应回到第一页并按升序查询
  await page.locator('a[data-slot="pagination-link"][aria-label="下一页"]').click()
  await expect.poll(lastQuery).toEqual({ page: '2', size: '10', sort: 'createTime,desc' })
  await expect(page.getByText('共 25 条，第 2 / 3 页')).toBeVisible()
  await expect(bodyRows.first()).toContainText('合成连接-15')

  await sortButton.click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', sort: 'createTime,asc' })
  await expect(sortButton).toHaveAttribute('aria-label', '创建时间（升序）')
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,asc')
  await expect(page.getByText('共 25 条，第 1 / 3 页')).toBeVisible()
  await expect(bodyRows.first()).toContainText('合成连接-01')
  await expect(bodyRows.last()).toContainText('合成连接-10')

  // 再次点击回到降序
  await sortButton.click()
  await expect(sortButton).toHaveAttribute('aria-label', '创建时间（降序）')
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,desc')
  await expect(bodyRows.first()).toContainText('合成连接-25')
  await expect(bodyRows.last()).toContainText('合成连接-16')
  await refreshButton.click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', sort: 'createTime,desc' })

  // 切到升序后做名称筛选，点击筛选区重置不应改变排序
  await sortButton.click()
  await expect(sortButton).toHaveAttribute('aria-label', '创建时间（升序）')
  await expect(bodyRows.first()).toContainText('合成连接-01')

  await page.getByLabel('数据源名称', { exact: true }).fill('合成连接-0')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', name: '合成连接-0', sort: 'createTime,asc' })

  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(sortButton).toHaveAttribute('aria-label', '创建时间（升序）')
  await expect(page.getByText('共 25 条，第 1 / 3 页')).toBeVisible()
  await expect(bodyRows.first()).toContainText('合成连接-01')
  await refreshButton.click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '10', sort: 'createTime,asc' })
})

test('行多选支持单选、全选与半选，并在翻页、筛选、排序与刷新后按规则更新', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { multiPageCount: 15 })
  await page.goto('/asset/datasource')
  await expect(page.locator('tbody tr')).toHaveCount(10)

  const selectAll = page.getByRole('checkbox', { name: '全选当前页' })
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('checkbox', { name: '选择 合成连接-15' }).click()
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'mixed')

  await selectAll.click()
  await expect(page.getByText('已选 10 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('checkbox', { name: '选择 合成连接-06' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('checkbox', { name: '选择 合成连接-14' }).click()
  await expect(page.getByText('已选 9 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'mixed')

  await page.locator('a[data-slot="pagination-link"][aria-label="下一页"]').click()
  await expect(page.locator('tbody tr')).toHaveCount(5)
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('checkbox', { name: '选择 合成连接-05' }).click()
  await page.getByRole('checkbox', { name: '选择 合成连接-04' }).click()
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()

  await page.getByLabel('筛选数据源类型').selectOption('Doris')
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('checkbox', { name: '选择 合成连接-14' }).click()
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /创建时间/ }).click()
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  await expect(selectAll).toHaveAttribute('aria-checked', 'false')

  // 刷新后移除已不在当前页的选中编号，保留仍在页上的编号
  await page.getByRole('checkbox', { name: '选择 合成连接-02' }).click()
  await page.getByRole('checkbox', { name: '选择 合成连接-04' }).click()
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  const queriesBeforeRefresh = fixture.queries.length
  fixture.removeRow('102')
  await page.locator('[data-slot="card"]').locator('button:has(svg.lucide-refresh-cw)').click()
  await expect.poll(() => fixture.queries.length).toBe(queriesBeforeRefresh + 1)
  await expect(page.getByRole('row').filter({ hasText: '合成连接-02' })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: '选择 合成连接-04' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
})

test('分页支持切换每页条数与上下页可用禁用状态', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { multiPageCount: 25 })
  const lastQuery = () => Object.fromEntries(fixture.queries.at(-1) ?? [])
  await page.goto('/asset/datasource')

  const prev = page.locator('a[data-slot="pagination-link"][aria-label="上一页"]')
  const next = page.locator('a[data-slot="pagination-link"][aria-label="下一页"]')
  await expect(page.getByText('共 25 条，第 1 / 3 页')).toBeVisible()
  await expect(prev).toHaveAttribute('aria-disabled', 'true')
  await expect(next).not.toHaveAttribute('aria-disabled', 'true')

  await next.click()
  await expect.poll(lastQuery).toEqual({ page: '2', size: '10', sort: 'createTime,desc' })
  await expect(page.getByText('共 25 条，第 2 / 3 页')).toBeVisible()
  await expect(prev).not.toHaveAttribute('aria-disabled', 'true')
  await expect(next).not.toHaveAttribute('aria-disabled', 'true')

  await next.click()
  await expect.poll(lastQuery).toEqual({ page: '3', size: '10', sort: 'createTime,desc' })
  await expect(page.getByText('共 25 条，第 3 / 3 页')).toBeVisible()
  await expect(prev).not.toHaveAttribute('aria-disabled', 'true')
  await expect(next).toHaveAttribute('aria-disabled', 'true')

  await page.getByRole('main').locator('[data-slot="select-trigger"]').click()
  await page.getByRole('option', { name: '20', exact: true }).click()
  await expect.poll(lastQuery).toEqual({ page: '2', size: '20', sort: 'createTime,desc' })
  await expect(page.getByText('共 25 条，第 2 / 2 页')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(5)
  await expect(prev).not.toHaveAttribute('aria-disabled', 'true')
  await expect(next).toHaveAttribute('aria-disabled', 'true')

  await prev.click()
  await expect.poll(lastQuery).toEqual({ page: '1', size: '20', sort: 'createTime,desc' })
  await expect(page.getByText('共 25 条，第 1 / 2 页')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(20)
  await expect(prev).toHaveAttribute('aria-disabled', 'true')
  await expect(next).not.toHaveAttribute('aria-disabled', 'true')
})

test('列表加载骨架与错误重试按 DataTable 呈现', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { initialListMode: 'hold' })
  await page.goto('/asset/datasource')
  await expect.poll(() => fixture.queries.length).toBeGreaterThanOrEqual(1)
  await expect(page.locator('[data-slot="skeleton"]').first()).toBeVisible()

  fixture.setListMode('fail')
  fixture.releaseList()
  await expect(page.getByText('数据加载失败', { exact: true })).toBeVisible({ timeout: 10_000 })
  const retry = page.getByRole('button', { name: '重新加载', exact: true })
  await expect(retry).toBeVisible()

  fixture.setListMode('normal')
  await retry.click()
  await expect(page.getByRole('row').filter({ hasText: '仓库连接' })).toBeVisible()
})

test('无列表权限时显示无权提示且不发列表请求', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { permissions: ['da:dataSource:add'] })
  await page.goto('/asset/datasource')
  await expect(page.getByText('没有查看数据连接的权限。', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '新增数据连接' })).toBeVisible()
  expect(fixture.queries).toHaveLength(0)
})

function buildMultiPageProjects(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const seq = String(index + 1).padStart(2, '0')
    return {
      id: String(index + 1),
      name: `项目-${seq}`,
      managerId: index % 2 === 0 ? '101' : '102'
    }
  })
}

test('表单项目选择支持按名称与负责人筛选、查询回第一页及重置', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    projects: buildMultiPageProjects(15)
  })
  const lastPickerQuery = () =>
    Object.fromEntries(fixture.projectQueries.filter(q => q.get('size') !== '100').at(-1) ?? [])

  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  const projectRows = form.locator('tbody tr')

  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '10' })
  await expect(projectRows).toHaveCount(10)
  await expect(form.getByText('共 15 条，第 1 / 2 页')).toBeVisible()

  await form.getByRole('button', { name: '下一页', exact: true }).click()
  await expect.poll(lastPickerQuery).toEqual({ page: '2', size: '10' })
  await expect(projectRows).toHaveCount(5)
  await expect(form.getByText('共 15 条，第 2 / 2 页')).toBeVisible()

  await form.getByLabel('项目名称', { exact: true }).fill('项目-0')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '10', name: '项目-0' })
  await expect(projectRows).toHaveCount(9)

  await form.getByRole('button', { name: '选择负责人', exact: true }).click()
  await page.getByLabel('搜索用户', { exact: true }).fill('李数')
  await page.getByRole('button', { name: /李数/ }).click()
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '10', name: '项目-0', managerId: '102' })
  await expect(projectRows).toHaveCount(4)

  await form.getByLabel('候选项目每页条数', { exact: true }).selectOption('20')
  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '20', name: '项目-0', managerId: '102' })

  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(form.getByLabel('项目名称', { exact: true })).toHaveValue('')
  await expect(form.getByRole('button', { name: '选择负责人', exact: true })).toHaveText('选择负责人')
  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '10' })
  await expect(projectRows).toHaveCount(10)
  await expect(form.getByText('共 15 条，第 1 / 2 页')).toBeVisible()
})

test('表单项目选择展示编号、负责人与联系方式，人员查询失败时降级', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    projects: [
      { id: '1', name: '项目甲', managerId: '101' },
      { id: '2', name: '项目乙', managerId: '102' }
    ]
  })
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })

  for (const heading of ['编号', '项目名称', '负责人', '联系方式']) {
    await expect(form.getByRole('columnheader', { name: heading, exact: true })).toBeVisible()
  }
  const rowA = form.getByRole('row').filter({ hasText: '项目甲' })
  await expect(rowA.getByRole('cell').nth(1)).toHaveText('1')
  await expect(rowA.getByRole('cell').nth(2)).toHaveText('项目甲')
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('张研')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('138****0001')

  const rowB = form.getByRole('row').filter({ hasText: '项目乙' })
  await expect(rowB.getByRole('cell').nth(1)).toHaveText('2')
  await expect(rowB.getByRole('cell').nth(2)).toHaveText('项目乙')
  await expect(rowB.getByRole('cell').nth(3)).toHaveText('李数')
  await expect(rowB.getByRole('cell').nth(4)).toHaveText('139****0002')
  await expect(form.getByRole('button', { name: '选择负责人', exact: true })).toBeEnabled()

  await form.getByRole('button', { name: '取消', exact: true }).click()
  await expect(form).toHaveCount(0)

  fixture.setPeopleMode('fail')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const degradedForm = page.getByRole('dialog', { name: '新增数据连接' })
  await expect(degradedForm.getByText('人员目录不可用，暂不支持按负责人筛选。')).toBeVisible()
  await expect(degradedForm.getByRole('button', { name: '选择负责人', exact: true })).toBeDisabled()
  const degradedRowA = degradedForm.getByRole('row').filter({ hasText: '项目甲' })
  await expect(degradedRowA.getByRole('cell').nth(3)).toHaveText('—')
  await expect(degradedRowA.getByRole('cell').nth(4)).toHaveText('—')
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)

  await degradedForm.getByLabel('项目名称', { exact: true }).fill('项目乙')
  await degradedForm.getByRole('button', { name: '查询', exact: true }).click()
  await expect(degradedForm.locator('tbody tr')).toHaveCount(1)
  await expect(degradedForm.getByRole('row').filter({ hasText: '项目乙' })).toBeVisible()
})

test('缺少人员目录权限时表单项目选择自动降级且不跳无权限页', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    permissions: [
      'da:dataSource:list',
      'da:dataSource:query',
      'da:dataSource:add',
      'da:dataSource:edit',
      'da:dataSource:assign'
    ],
    projects: [
      { id: '1', name: '项目甲', managerId: '101' },
      { id: '2', name: '项目乙', managerId: '102' }
    ],
    peopleMode: 'forbidden'
  })
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  await expect(page).toHaveURL(/\/asset\/datasource$/)
  await expect(form.getByText('人员目录不可用，暂不支持按负责人筛选。')).toBeVisible()
  await expect(form.getByRole('button', { name: '选择负责人', exact: true })).toBeDisabled()
  const rowA = form.getByRole('row').filter({ hasText: '项目甲' })
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('—')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('—')

  await form.getByLabel('项目名称', { exact: true }).fill('项目乙')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(form.locator('tbody tr')).toHaveCount(1)
  await expect(form.getByRole('row').filter({ hasText: '项目乙' })).toBeVisible()

  // 重置不解除无目录权限时的持续降级
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(form.getByRole('button', { name: '选择负责人', exact: true })).toBeDisabled()
  await expect(form.getByText('人员目录不可用，暂不支持按负责人筛选。')).toBeVisible()
})

test('表单项目选择支持跨页勾选、名称保持、未列出项目移除及保存 projectIds', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    projects: buildMultiPageProjects(15),
    initialProjectIds: ['999']
  })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  const form = page.getByRole('dialog', { name: '编辑数据连接' })
  const selectedBox = form.locator('[data-slot="selected-projects"]')

  await expect(selectedBox.getByText('项目 999（未显示在当前项目列表）')).toBeVisible()
  await selectedBox.getByRole('button', { name: '移除 项目 999（未显示在当前项目列表）', exact: true }).click()
  await expect(selectedBox.getByText('项目 999（未显示在当前项目列表）')).toHaveCount(0)

  await form.getByRole('checkbox', { name: '选择项目 项目-01', exact: true }).check()
  await expect(selectedBox.getByText('项目-01', { exact: true })).toBeVisible()

  await form.getByRole('button', { name: '下一页', exact: true }).click()
  await form.getByRole('checkbox', { name: '选择项目 项目-12', exact: true }).check()
  await expect(selectedBox.getByText('项目-01', { exact: true })).toBeVisible()
  await expect(selectedBox.getByText('项目-12', { exact: true })).toBeVisible()

  // 翻回第一页后：第一页已选仍呈选中态，第二页已选仍按名称展示而非“未显示在当前项目列表”
  await form.getByRole('button', { name: '上一页', exact: true }).click()
  await expect(form.getByRole('checkbox', { name: '选择项目 项目-01', exact: true })).toBeChecked()
  await expect(selectedBox.getByText('项目-12', { exact: true })).toBeVisible()
  await expect(selectedBox.getByText(/未显示在当前项目列表/)).toHaveCount(0)

  // 用名称筛选把 项目-12 筛掉后，已选项目里仍保留其名称
  await form.getByLabel('项目名称', { exact: true }).fill('项目-01')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(form.locator('tbody tr')).toHaveCount(1)
  await expect(selectedBox.getByText('项目-12', { exact: true })).toBeVisible()
  await expect(selectedBox.getByText(/未显示在当前项目列表/)).toHaveCount(0)

  // 从已选项目移除 项目-01，候选表格同步取消勾选
  await selectedBox.getByRole('button', { name: '移除 项目-01', exact: true }).click()
  await expect(selectedBox.getByText('项目-01', { exact: true })).toHaveCount(0)
  await expect(form.getByRole('checkbox', { name: '选择项目 项目-01', exact: true })).not.toBeChecked()

  await form.getByRole('button', { name: '保存', exact: true }).click()
  await expect(form).toHaveCount(0)
  expect(fixture.saves).toHaveLength(1)
  expect(fixture.saves[0].body.projectIds).toEqual(['12'])
})

test('表单项目选择遵守项目级分配权限与 100 个上限', async ({ page, baseURL }) => {
  const preselected = Array.from({ length: 99 }, (_, index) => String(5001 + index))
  await installFixture(page, new URL(baseURL!).origin, {
    projects: [
      { id: '1', name: '可分配甲', managerId: '101', permissions: ['att:project:query', 'da:dataSource:assign'] },
      { id: '2', name: '可分配乙', managerId: '102', permissions: ['att:project:query', 'da:dataSource:assign'] },
      { id: '3', name: '仅查询丙', managerId: '101', permissions: ['att:project:query'] }
    ],
    initialProjectIds: preselected
  })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  const form = page.getByRole('dialog', { name: '编辑数据连接' })

  await expect(form.getByText('已选项目（99 / 100）')).toBeVisible()
  const boxA = form.getByRole('checkbox', { name: '选择项目 可分配甲', exact: true })
  const boxB = form.getByRole('checkbox', { name: '选择项目 可分配乙', exact: true })
  const boxC = form.getByRole('checkbox', { name: '选择项目 仅查询丙', exact: true })
  await expect(boxC).toBeDisabled()
  await expect(boxA).toBeEnabled()
  await expect(boxB).toBeEnabled()

  await boxA.check()
  await expect(form.getByText('已选项目（100 / 100）')).toBeVisible()
  await expect(boxB).toBeDisabled()
  await expect(boxA).toBeEnabled()
  await expect(boxA).toBeChecked()

  await form.getByRole('button', { name: '移除 可分配甲', exact: true }).click()
  await expect(form.getByText('已选项目（99 / 100）')).toBeVisible()
  await expect(boxB).toBeEnabled()
})

test('缺少平台分配权限时表单项目选择区块不可操作', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    permissions: [
      'da:dataSource:list',
      'da:dataSource:query',
      'da:dataSource:add',
      'da:dataSource:edit',
      'att:project:list'
    ]
  })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  const form = page.getByRole('dialog', { name: '编辑数据连接' })

  await expect(form.getByText('当前没有数据源项目分配权限。')).toBeVisible()
  await expect(form.getByLabel('项目名称', { exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '选择负责人', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '查询', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '重置', exact: true })).toBeDisabled()
  await expect(form.getByLabel('候选项目每页条数', { exact: true })).toBeDisabled()
  await expect(form.getByRole('checkbox', { name: '选择项目 项目甲', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '移除 项目甲', exact: true })).toBeDisabled()
  await expect(form.getByRole('button', { name: '移除 项目 2（未显示在当前项目列表）', exact: true })).toBeDisabled()
})

test('表单项目选择人员搜索瞬态失败可恢复，不破坏已查资料列且重置可清除提示', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    projects: [
      { id: '1', name: '项目甲', managerId: '101' },
      { id: '2', name: '项目乙', managerId: '102' }
    ],
    peopleMode: 'normal',
    peopleSearchMode: 'fail'
  })
  const lastPickerQuery = () =>
    Object.fromEntries(fixture.projectQueries.filter(q => q.get('size') !== '100').at(-1) ?? [])

  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })

  const rowA = form.getByRole('row').filter({ hasText: '项目甲' })
  const rowB = form.getByRole('row').filter({ hasText: '项目乙' })
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('张研')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('138****0001')
  await expect(rowB.getByRole('cell').nth(3)).toHaveText('李数')
  await expect(rowB.getByRole('cell').nth(4)).toHaveText('139****0002')

  const managerTrigger = form.getByRole('button', { name: '选择负责人', exact: true })
  await managerTrigger.click()
  await expect(form.getByText('人员搜索暂时失败，可重新点击“选择负责人”重试。')).toBeVisible()
  await expect(form.getByText('人员目录不可用，暂不支持按负责人筛选。')).toHaveCount(0)
  await expect(page.getByLabel('搜索用户', { exact: true })).toHaveCount(0)
  await expect(managerTrigger).toBeEnabled()
  await expect(managerTrigger).toHaveText('选择负责人')
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  // 已查询到的负责人与联系方式不受搜索失败影响
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('张研')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('138****0001')
  await expect(rowB.getByRole('cell').nth(3)).toHaveText('李数')
  await expect(rowB.getByRole('cell').nth(4)).toHaveText('139****0002')

  // 点击重置清除可重试失败提示，负责人筛选仍可用
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(form.getByText('人员搜索暂时失败，可重新点击“选择负责人”重试。')).toHaveCount(0)
  await expect(managerTrigger).toBeEnabled()

  // 再次触发瞬态失败后恢复接口，重新打开并重试成功
  await managerTrigger.click()
  await expect(form.getByText('人员搜索暂时失败，可重新点击“选择负责人”重试。')).toBeVisible()
  await expect(managerTrigger).toBeEnabled()

  fixture.setPeopleSearchMode('normal')
  await managerTrigger.click()
  await expect(form.getByText('人员搜索暂时失败，可重新点击“选择负责人”重试。')).toHaveCount(0)
  await page.getByLabel('搜索用户', { exact: true }).fill('李数')
  await page.getByRole('button', { name: /李数/ }).click()
  await expect(managerTrigger).toHaveText('李数')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect.poll(lastPickerQuery).toEqual({ page: '1', size: '10', managerId: '102' })
  await expect(form.locator('tbody tr')).toHaveCount(1)
  await expect(rowB).toBeVisible()

  // 已选负责人后再次搜索瞬态失败：清空已选负责人、关闭选择框，不禁用筛选且不破坏已查资料列
  fixture.setPeopleSearchMode('fail')
  await managerTrigger.click()
  await expect(form.getByText('人员搜索暂时失败，可重新点击“选择负责人”重试。')).toBeVisible()
  await expect(page.getByLabel('搜索用户', { exact: true })).toHaveCount(0)
  await expect(managerTrigger).toBeEnabled()
  await expect(managerTrigger).toHaveText('选择负责人')
  await expect(rowB.getByRole('cell').nth(3)).toHaveText('李数')
  await expect(rowB.getByRole('cell').nth(4)).toHaveText('139****0002')
})

test('表单项目选择人员搜索返回 403 时持续降级且重置不恢复', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    projects: [
      { id: '1', name: '项目甲', managerId: '101' },
      { id: '2', name: '项目乙', managerId: '102' }
    ],
    peopleMode: 'normal',
    peopleSearchMode: 'forbidden'
  })
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })

  const rowA = form.getByRole('row').filter({ hasText: '项目甲' })
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('张研')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('138****0001')

  const managerTrigger = form.getByRole('button', { name: '选择负责人', exact: true })
  await managerTrigger.click()
  await expect(page).toHaveURL(/\/asset\/datasource$/)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)
  await expect(form.getByText('人员目录不可用，暂不支持按负责人筛选。')).toBeVisible()
  await expect(managerTrigger).toBeDisabled()
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('—')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('—')

  // 重置不解除 403 带来的持续降级，但项目名称搜索仍可用
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(managerTrigger).toBeDisabled()
  await expect(form.getByText('人员目录不可用，暂不支持按负责人筛选。')).toBeVisible()
  await form.getByLabel('项目名称', { exact: true }).fill('项目乙')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(form.locator('tbody tr')).toHaveCount(1)
  await expect(form.getByRole('row').filter({ hasText: '项目乙' })).toBeVisible()
})

test('表单项目选择人员查询瞬态失败时重置可重试，人员查询返回 403 时持续降级', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    projects: [
      { id: '1', name: '项目甲', managerId: '101' },
      { id: '2', name: '项目乙', managerId: '102' }
    ],
    peopleMode: 'fail'
  })
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  const managerTrigger = form.getByRole('button', { name: '选择负责人', exact: true })
  const deniedHint = form.getByText('人员目录不可用，暂不支持按负责人筛选。')
  const rowA = form.getByRole('row').filter({ hasText: '项目甲' })

  // 人员查询自身出错：两列显示「—」、负责人筛选不可用并提示
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('—')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('—')
  await expect(deniedHint).toBeVisible()
  await expect(managerTrigger).toBeDisabled()
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)

  // 接口恢复后点击重置会重新发起人员查询，资料列与负责人筛选随之恢复
  fixture.setPeopleMode('normal')
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('张研')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('138****0001')
  await expect(deniedHint).toHaveCount(0)
  await expect(managerTrigger).toBeEnabled()

  // 人员查询返回 403：表单会话内持续降级，接口恢复并重置后也不恢复
  fixture.setPeopleMode('forbidden')
  await form.getByLabel('项目名称', { exact: true }).fill('项目乙')
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(deniedHint).toBeVisible()
  await expect(managerTrigger).toBeDisabled()
  await expect(page).toHaveURL(/\/asset\/datasource$/)
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0)

  fixture.setPeopleMode('normal')
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(rowA).toBeVisible()
  await expect(managerTrigger).toBeDisabled()
  await expect(deniedHint).toBeVisible()
  await expect(rowA.getByRole('cell').nth(3)).toHaveText('—')
  await expect(rowA.getByRole('cell').nth(4)).toHaveText('—')
})

test('批量删除按钮：无选中时禁用，选中后可用，选中含状态变更进行中的记录时禁用并在结束后恢复', async ({
  page,
  baseURL
}) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  fixture.setStatusMode('hold')
  await page.goto('/asset/datasource')
  const batch = page.getByRole('button', { name: '批量删除' })
  const pgBox = page.getByRole('checkbox', { name: '选择 仓库连接' })
  const dorisBox = page.getByRole('checkbox', { name: '选择 分析连接' })
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  await expect(batch).toBeDisabled()

  await pgBox.check()
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
  await expect(batch).toBeEnabled()

  await page.getByRole('switch', { name: '分析连接状态' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  try {
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect.poll(() => fixture.statusChanges.length).toBe(1)
    // 只选中未在变更的记录时保持可用；选中含状态变更进行中的记录时禁用
    await expect(batch).toBeEnabled()
    await dorisBox.check()
    await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
    await expect(batch).toBeDisabled()
    await dorisBox.uncheck()
    await expect(batch).toBeEnabled()
    await dorisBox.check()
    await expect(batch).toBeDisabled()
  } finally {
    fixture.releaseStatus()
  }
  await expect(page.getByText('数据连接已启用')).toBeVisible()
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  await expect(batch).toBeEnabled()
  expect(fixture.deletes).toHaveLength(0)
})

test('没有删除权限时不渲染批量删除按钮', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    twoRows: true,
    permissions: ['da:dataSource:list', 'da:dataSource:query', 'da:dataSource:edit']
  })
  await page.goto('/asset/datasource')
  await page.getByRole('checkbox', { name: '选择 仓库连接' }).check()
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '批量删除' })).toHaveCount(0)
  for (const name of ['仓库连接', '分析连接']) {
    await expect(page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '删除' })).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: '新增数据连接' })).toHaveCount(0)
  expect(fixture.deletes).toHaveLength(0)
})

test('批量删除确认框显示选中数量，取消后不发请求且选中不变', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  await page.goto('/asset/datasource')
  await page.getByRole('checkbox', { name: '选择 仓库连接' }).check()
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await page.getByRole('button', { name: '批量删除' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('删除数据连接', { exact: true })).toBeVisible()
  await expect(dialog.getByText('确定删除选中的 2 项数据连接吗？')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '删除', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  expect(fixture.deletes).toHaveLength(0)
  await expect(page.getByText('删除成功')).toHaveCount(0)
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '选择 仓库连接' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: '选择 分析连接' })).toBeChecked()
})

test('批量删除请求进行中禁用取消与确认并显示删除中，放行后完成', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  fixture.setDeleteMode('hold')
  await page.goto('/asset/datasource')
  await page.getByRole('checkbox', { name: '选择 仓库连接' }).check()
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await page.getByRole('button', { name: '批量删除' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: '删除', exact: true }).click()
  try {
    await expect.poll(() => fixture.deletes.length).toBe(1)
    await expect(dialog.getByRole('button', { name: '删除中' })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: '取消' })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: '删除', exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
  } finally {
    fixture.releaseDelete()
  }
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('删除成功')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: '仓库连接' })).toHaveCount(0)
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
})

test('批量删除确认后请求逗号连接的编号，成功后行消失并清空选中', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  await page.goto('/asset/datasource')
  // 先勾选编号较大的「分析连接」：请求按当前页的显示顺序拼接编号，与勾选先后无关
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await page.getByRole('checkbox', { name: '选择 仓库连接' }).check()
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  const deleted = page.waitForResponse(
    response => response.request().method() === 'DELETE' && response.url().endsWith('/api/wdata/datasources/32,31')
  )
  await page.getByRole('button', { name: '批量删除' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '删除', exact: true }).click()
  expect((await deleted).status()).toBe(200)
  await expect(page.getByText('删除成功')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: '仓库连接' })).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: '分析连接' })).toHaveCount(0)
  await expect(page.getByText('暂无数据连接')).toBeVisible()
  await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  expect(fixture.deletes).toEqual([{ method: 'DELETE', path: '/api/wdata/datasources/32,31' }])
})

test('批量删除被服务端以 409 拒绝时提示服务端消息，对话框保持打开且行与选中不变', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  fixture.setDeleteMode({ status: 409, msg: '请先取消数据源的项目分配：仓库连接' })
  await page.goto('/asset/datasource')
  await page.getByRole('checkbox', { name: '选择 仓库连接' }).check()
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await page.getByRole('button', { name: '批量删除' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByText('请先取消数据源的项目分配：仓库连接')).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('确定删除选中的 2 项数据连接吗？')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '删除', exact: true })).toBeEnabled()
  await expect(dialog.getByRole('button', { name: '取消' })).toBeEnabled()
  // 确认框打开时表格被标记为 aria-hidden，按 DOM 定位行与复选框
  await expect(page.locator('tbody tr').filter({ hasText: '仓库连接' })).toBeVisible()
  await expect(page.locator('tbody tr').filter({ hasText: '分析连接' })).toBeVisible()
  await expect(page.locator('[role="checkbox"][aria-label="选择 仓库连接"]')).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('[role="checkbox"][aria-label="选择 分析连接"]')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()
  await expect(page.getByText('删除成功')).toHaveCount(0)
  expect(fixture.deletes).toEqual([{ method: 'DELETE', path: '/api/wdata/datasources/32,31' }])
})

test('行内删除确认框显示名称，确认后请求单编号地址且不影响其余选中', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  await page.goto('/asset/datasource')
  const pgRow = page.getByRole('row').filter({ hasText: '仓库连接' })
  await page.getByRole('checkbox', { name: '选择 分析连接' }).check()
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
  await pgRow.getByRole('button', { name: '删除' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('删除数据连接', { exact: true })).toBeVisible()
  await expect(dialog.getByText('确定删除数据连接“仓库连接”吗？')).toBeVisible()
  const deleted = page.waitForResponse(
    response => response.request().method() === 'DELETE' && response.url().endsWith('/api/wdata/datasources/31')
  )
  await dialog.getByRole('button', { name: '删除', exact: true }).click()
  expect((await deleted).status()).toBe(200)
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('删除成功')).toBeVisible()
  await expect(pgRow).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: '分析连接' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: '选择 分析连接' })).toBeChecked()
  await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
  expect(fixture.deletes).toEqual([{ method: 'DELETE', path: '/api/wdata/datasources/31' }])
})

test('行内删除取消后不发请求', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, { twoRows: true })
  await page.goto('/asset/datasource')
  const pgRow = page.getByRole('row').filter({ hasText: '仓库连接' })
  await pgRow.getByRole('button', { name: '删除' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('确定删除数据连接“仓库连接”吗？')).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  expect(fixture.deletes).toHaveLength(0)
  await expect(page.getByText('删除成功')).toHaveCount(0)
  await expect(pgRow).toBeVisible()
})

test('新增抽屉依次显示 13 个字段并带默认值', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  await expect(form.locator('label')).toHaveText([
    '数据源名称 *',
    '数据源类型 *',
    '主机地址 *',
    '端口 *',
    '账号 *',
    '密码 *',
    '数据库名 *',
    'Schema *',
    'SSL 模式',
    '状态',
    '描述 *',
    '所属项目',
    '备注'
  ])
  await expect(form.getByLabel('数据源类型 *')).toHaveValue('PostgreSQL')
  await expect(form.getByLabel('端口 *')).toHaveValue('5432')
  await expect(form.getByLabel('Schema *')).toHaveValue('public')
  await expect(form.getByLabel('SSL 模式')).toHaveValue('disable')
  await expect(form.getByLabel('SSL 模式').locator('option')).toHaveText([
    '不启用',
    '加密连接',
    '验证服务器证书和主机名'
  ])
  await expect(form.getByLabel('状态', { exact: true })).toHaveValue('0')
})

test('取消关闭抽屉后重开：新增恢复干净默认，编辑回填原值', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin)
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  await page.getByLabel('数据源名称 *').fill('被取消的新增')
  await page.getByLabel('主机地址 *').fill('cancel.example')
  await page.getByLabel('描述 *').fill('取消测试')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '新增数据连接' })).toHaveCount(0)

  await page.getByRole('button', { name: '新增数据连接' }).click()
  const reopened = page.getByRole('dialog', { name: '新增数据连接' })
  await expect(reopened.getByLabel('数据源名称 *')).toHaveValue('')
  await expect(reopened.getByLabel('主机地址 *')).toHaveValue('')
  await expect(reopened.getByLabel('描述 *')).toHaveValue('')
  await reopened.getByRole('button', { name: '取消', exact: true }).click()
  await expect(reopened).toHaveCount(0)

  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  const edit = page.getByRole('dialog', { name: '编辑数据连接' })
  await edit.getByLabel('数据源名称 *').fill('被取消的编辑')
  await edit.getByRole('button', { name: '取消', exact: true }).click()
  await expect(edit).toHaveCount(0)

  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  const reEdit = page.getByRole('dialog', { name: '编辑数据连接' })
  await expect(reEdit.getByLabel('数据源名称 *')).toHaveValue('仓库连接')
  await expect(reEdit.getByLabel('主机地址 *')).toHaveValue('pg.example')
  await expect(reEdit.getByLabel('数据库名 *')).toHaveValue('warehouse')
  await expect(reEdit.getByLabel('账号 *')).toHaveValue('reader')
})

test('表单与行内测试失败显示服务端原因，成功提示不变', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    failTest: { status: 502, msg: '数据源连接目标未获允许' }
  })
  await page.goto('/asset/datasource')

  await page.getByRole('button', { name: '新增数据连接' }).click()
  await page.getByLabel('数据源名称 *').fill('原因可见')
  await page.getByLabel('主机地址 *').fill('reason.example')
  await page.getByLabel('账号 *').fill('reader')
  await page.getByLabel('密码 *').fill('fixture-password')
  await page.getByLabel('数据库名 *').fill('warehouse')
  await page.getByLabel('描述 *').fill('测试失败原因')
  await page.getByRole('button', { name: '测试连接', exact: true }).click()
  await expect(page.getByText('连接测试未通过，请检查连接信息或网络。可确认后停用保存。')).toBeVisible()
  await expect(page.getByText('数据源连接目标未获允许')).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '新增数据连接' })).toHaveCount(0)

  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '测试连接' }).click()
  const toast = page.locator('[data-slot="toast"]')
  await expect(toast.first()).toBeVisible()
  await expect(toast.first()).toContainText('连接测试未通过，请检查连接信息或网络')
  await expect(toast.first()).toContainText('数据源连接目标未获允许')
  await expect(page.getByText('数据连接已停用', { exact: true })).toHaveCount(0)

  fixture.setTestFailure('normal')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '测试连接' }).click()
  await expect(page.getByText('连接测试通过')).toBeVisible()
})

test('保存被拒时显示服务端消息（同名与相同连接）', async ({ page, baseURL }) => {
  const fixture = await installFixture(page, new URL(baseURL!).origin, {
    failSave: { status: 409, msg: '已存在同名数据源，请修改名称' }
  })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '编辑' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('已存在同名数据源，请修改名称')).toBeVisible()
  await expect(page.getByRole('dialog', { name: '编辑数据连接' })).toBeVisible()

  fixture.setSaveFailure({ status: 409, msg: '已存在相同连接信息的数据源' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('已存在相同连接信息的数据源')).toBeVisible()
  await expect(page.getByText('数据连接已更新')).toHaveCount(0)
})

test('详情抽屉逐行显示 18 行，Doris 不显示 Schema 行且空备注显示破折号', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    twoRows: true,
    projects: [
      { id: '1', name: '项目甲' },
      { id: '2', name: '项目乙' }
    ]
  })
  await page.goto('/asset/datasource')
  const detailButton = (name: string) =>
    page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '详情' })
  const rowTexts = (dialogLabel: string) =>
    page.getByRole('dialog', { name: '数据连接详情' }).locator('dl > div', { hasText: dialogLabel }).locator('dd')

  await detailButton('仓库连接').click()
  const expected: Array<[string, string | RegExp]> = [
    ['编号', '31'],
    ['数据源名称', '仓库连接'],
    ['数据源类型', 'PostgreSQL'],
    ['主机地址', 'pg.example'],
    ['端口', '5432'],
    ['账号', 'reader'],
    ['密码', '已设置'],
    ['数据库名', 'warehouse'],
    ['Schema', 'public'],
    ['SSL 模式', '不启用'],
    ['描述', '测试数据源'],
    ['所属项目', '项目甲、项目乙'],
    ['状态', '启用'],
    ['备注', '测试备注'],
    ['创建人', 'fixture'],
    ['创建时间', /\d{4}/],
    ['更新人', 'fixture'],
    ['更新时间', /\d{4}/]
  ]
  for (const [label, value] of expected) {
    if (typeof value === 'string') await expect(rowTexts(label)).toHaveText(value)
    else await expect(rowTexts(label)).toContainText(value)
  }
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).locator('dl > div')).toHaveCount(18)
  await page.getByRole('dialog', { name: '数据连接详情' }).getByRole('button', { name: '关闭' }).click()
  await expect(page.getByRole('dialog', { name: '数据连接详情' })).toHaveCount(0)

  await detailButton('分析连接').click()
  await expect(page.getByRole('dialog', { name: '数据连接详情' }).locator('dl > div')).toHaveCount(17)
  await expect(rowTexts('Schema')).toHaveCount(0)
  await expect(rowTexts('SSL 模式')).toHaveText('不启用')
  await expect(rowTexts('状态')).toHaveText('停用')
  await expect(rowTexts('备注')).toHaveText('—')
})

test('详情在未设置密码与空描述备注时显示占位', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    detailRow: { hasPassword: false, description: '', remark: '' }
  })
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '详情' }).click()
  const dialog = page.getByRole('dialog', { name: '数据连接详情' })
  const rowTexts = (label: string) => dialog.locator('dl > div', { hasText: label }).locator('dd')
  await expect(rowTexts('密码')).toHaveText('未设置')
  await expect(rowTexts('描述')).toHaveText('—')
  await expect(rowTexts('备注')).toHaveText('—')
})

test('没有 da:dataSource:test 时表单与行内都没有测试连接且启用不可选', async ({ page, baseURL }) => {
  await installFixture(page, new URL(baseURL!).origin, {
    permissions: ['da:dataSource:list', 'da:dataSource:query', 'da:dataSource:add', 'da:dataSource:edit']
  })
  await page.goto('/asset/datasource')
  await expect(
    page.getByRole('row').filter({ hasText: '仓库连接' }).getByRole('button', { name: '测试连接' })
  ).toHaveCount(0)
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  await expect(form.getByRole('button', { name: '测试连接', exact: true })).toHaveCount(0)
  await expect(form.getByLabel('状态', { exact: true }).locator('option[value="1"]')).toBeDisabled()
  await expect(form.getByLabel('状态', { exact: true })).toHaveValue('0')
})
