import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'

import {
  apiCall,
  encryptPassword,
  loginViaUiAs,
  memberSession,
  readPublicClientConfig,
  requireData,
  type Session
} from './member-api'
import { discardPageContentOnFailure } from './safe-diagnostics'
import { sidebar } from './selectors'

// 账号、角色、项目、连接、建模记录与 Doris 里的表都只存在于一次性容器内，由隔离运行器统一销毁。
const env = process.env
const adminUrl = env.WDATA_ADMIN_URL!
const businessUrl = env.WDATA_BUSINESS_URL!
const database = env.WDATA_E2E_DORIS_WRITER_DATABASE!
const projectName = 'wi18_modeling_project'
const datasourceName = 'wi18_modeling_doris'
const tableName = 'dwd_e2e_order'

type Id = { id: string | number }
type ModelRecord = Id & { status: string; datasourceId: string | null }
type State = {
  projectId: string
  datasourceId: string
  ownerId: string
  standardId: string
  modelId: string
  elementId: string
  memberUserId: string
  modelingRoleId: string
}

const modeling = (path: string) => `/wdata/modeling${path}`
/** 调试标记：运行器不回显用例输出，设了 WDATA_E2E_TRACE 就把进度追加到那个文件。 */
const trace = process.env.WDATA_E2E_TRACE
function mark(step: string) {
  if (trace) appendFileSync(trace, `${new Date().toISOString()} ${step}\n`)
}
const MODELING_MENUS = Array.from({ length: 56 }, (_, index) => String(900000000000000030n + BigInt(index)))
/**
 * 发布模型与资产关联借用数据源的发现能力，沿用它的规则：除建模权限外，还要平台的
 * 「项目查询」与「数据源查询」权限（前者决定页头能不能选到项目），并且是当前项目的成员。
 */
const PROJECT_QUERY_MENU = '900000000000000004'
const DATASOURCE_READ_MENUS = ['900000000000000017', '900000000000000018', '900000000000000019', '900000000000000020']

test.describe.configure({ mode: 'serial' })

test.afterEach(async ({ page }, testInfo) => {
  // 调试时留一张失败瞬间的界面与可见文字；只进临时目录，账号与数据都是合成的。
  if (trace && testInfo.status !== testInfo.expectedStatus) {
    await page.screenshot({ path: `${trace}.png`, fullPage: true }).catch(() => undefined)
    const text = await page.evaluate(() => document.body.innerText.slice(0, 3000)).catch(() => 'unavailable')
    appendFileSync(trace, `FAILED-PAGE-TEXT ${text}\n`)
  }
  await discardPageContentOnFailure(page, testInfo)
})

/**
 * 整页打开一个建模页面并选中当前项目。当前项目只保存在页面内存里，整页加载后要重新选；
 * 页头的项目列表随整页加载重新读取，所以登录之后才建的项目也在其中。
 */
async function openModeling(page: Page, path: string, projectId: string) {
  await page.goto(path)
  await page.getByLabel('切换项目').selectOption(projectId)
}

/** 在抽屉里选第一个人作负责人。 */
async function pickOwner(drawer: Locator) {
  await drawer.getByRole('button', { name: '选择', exact: true }).click()
  await drawer.locator('div.max-h-40 button').first().click()
}

function rowOf(page: Page, text: string): Locator {
  return page.getByRole('row').filter({ hasText: text }).first()
}

async function firstCellId(row: Locator): Promise<string> {
  return (await row.getByRole('cell').first().innerText()).trim()
}

async function prepare(admin: Session): Promise<State> {
  const me = (await requireData(adminUrl, admin, 'GET', '/wdata-identity/me', undefined, '读取当前用户')) as Id
  const project = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/projects',
    {
      name: projectName,
      managerId: String(me.id),
      description: '建模批次测试项目',
      validFlag: '1',
      remark: null
    },
    '创建项目'
  )) as Id
  // 建表用的是已登记数据源的凭据：这里登记运行器给的可建表账号。
  const datasource = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/datasources',
    {
      datasourceName,
      datasourceType: 'Doris',
      ip: env.WDATA_E2E_DORIS_WRITER_HOST,
      port: Number(env.WDATA_E2E_DORIS_WRITER_PORT),
      database,
      schema: database,
      username: env.WDATA_E2E_DORIS_WRITER_USERNAME,
      password: env.WDATA_E2E_DORIS_WRITER_PASSWORD,
      sslMode: 'disable',
      description: '建模发布模型的 Doris 隔离连接',
      remark: '',
      validFlag: '1',
      projectIds: [String(project.id)]
    },
    '创建 Doris 连接'
  )) as Id
  return { projectId: String(project.id), datasourceId: String(datasource.id), ownerId: String(me.id) } as State
}

test('管理员经真实后端走通建模主流程并把模型发布到 Doris', async ({ page }) => {
  if (trace) {
    page.on('pageerror', error => appendFileSync(trace, `PAGEERROR ${error.message}\n`))
    page.on('console', message => {
      if (message.type() === 'error') appendFileSync(trace, `CONSOLE ${message.text().slice(0, 400)}\n`)
    })
    page.on('response', response => {
      if (response.status() >= 400) {
        appendFileSync(trace, `HTTP ${response.status()} ${response.request().method()} ${response.url()}\n`)
      }
    })
  }
  await loginViaUiAs(page, env.E2E_USERNAME!, env.E2E_PASSWORD!)
  const admin = await memberSession(page)
  const state = await prepare(admin)

  // 菜单与当前项目：发布模型与资产关联都按当前项目判定数据源能不能用。
  await expect(sidebar(page).getByText('数据建模', { exact: true })).toBeVisible()
  // 数仓分层
  mark('分层页')
  await openModeling(page, '/modeling/data-layer', state.projectId)
  mark('新增数仓分层')
  await page.getByRole('button', { name: '新增数仓分层' }).click()
  let drawer = page.getByRole('dialog', { name: '新增数仓分层' })
  await drawer.getByLabel('名称 *').fill('公共层')
  await drawer.getByLabel('英文缩写 *').fill('dwd')
  await drawer.getByLabel('分类 *').selectOption('2')
  mark('选负责人')
  await pickOwner(drawer)
  mark('提交')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const layer = rowOf(page, 'dwd')
  await expect(layer).toBeVisible()
  const layerId = await firstCellId(layer)

  // 主题规划
  await openModeling(page, '/modeling/theme-domain', state.projectId)
  mark('新增主题域')
  await page.getByRole('button', { name: '新增主题域' }).click()
  drawer = page.getByRole('dialog', { name: '新增主题域' })
  await drawer.getByLabel('名称 *').fill('销售')
  await drawer.getByLabel('英文缩写 *').fill('sales')
  mark('主题域选分层')
  await drawer.getByLabel('所属数仓分层 *').selectOption({ label: '公共层（dwd）' })
  mark('选负责人')
  await pickOwner(drawer)
  mark('提交')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(rowOf(page, 'sales')).toBeVisible()

  // 数据分域
  await openModeling(page, '/modeling/data-domain', state.projectId)
  mark('新增数据分域')
  await page.getByRole('button', { name: '新增数据分域' }).click()
  drawer = page.getByRole('dialog', { name: '新增数据分域' })
  await drawer.getByLabel('数据分域名称 *').fill('订单域')
  await drawer.getByLabel('英文缩写 *').fill('order')
  mark('选负责人')
  await pickOwner(drawer)
  mark('提交')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const domain = rowOf(page, 'order')
  await expect(domain).toBeVisible()
  const domainId = await firstCellId(domain)

  // 类目与业务分类
  await openModeling(page, '/modeling/category', state.projectId)
  mark('新增类目')
  await page.getByRole('button', { name: '新增类目' }).click()
  drawer = page.getByRole('dialog', { name: '新增类目' })
  await drawer.getByLabel('类目编码 *').fill('trade')
  await drawer.getByLabel('类目名称 *').fill('交易')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(rowOf(page, 'trade')).toBeVisible()

  await openModeling(page, '/modeling/business-category', state.projectId)
  mark('新增业务分类')
  await page.getByRole('button', { name: '新增业务分类' }).click()
  drawer = page.getByRole('dialog', { name: '新增业务分类' })
  await drawer.getByLabel('业务分类名称 *').fill('交易')
  await drawer.getByLabel('英文缩写 *').fill('trade')
  mark('选负责人')
  await pickOwner(drawer)
  mark('提交')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(rowOf(page, 'A01')).toBeVisible()
  // 业务分类列表不显示编号，经接口按英文缩写取它的编号。
  const categories = (await requireData(
    businessUrl,
    admin,
    'GET',
    modeling('/business-categories'),
    undefined,
    '读取业务分类'
  )) as { id: string; engName: string }[]
  const trade = categories.find(item => item.engName === 'trade')
  if (!trade) throw new Error('未找到新建的业务分类 trade')
  const businessId = String(trade.id)

  // 标准
  await openModeling(page, '/modeling/standard', state.projectId)
  mark('登记标准')
  await page.getByRole('button', { name: '登记标准' }).click()
  drawer = page.getByRole('dialog', { name: '登记标准' })
  await drawer.getByLabel('标准编码 *').fill('GB 1')
  await drawer.getByLabel('标准名称 *').fill('订单基础')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  const standard = rowOf(page, 'GB 1')
  await expect(standard).toBeVisible()
  const standardId = await firstCellId(standard)

  // 数据元、模型与字段：类目在表单里是树选择，这里经接口建立，页面上核对它们出现。
  const element = (await requireData(
    businessUrl,
    admin,
    'POST',
    modeling('/data-elements'),
    {
      name: '金额',
      engName: 'amount',
      catCode: 'trade',
      type: '1',
      columnType: 'DECIMAL',
      status: null,
      ownerUserId: state.ownerId,
      description: '订单金额',
      remark: null,
      documentId: standardId
    },
    '创建数据元'
  )) as Id
  const model = (await requireData(
    businessUrl,
    admin,
    'POST',
    modeling('/models'),
    {
      modelName: tableName,
      modelComment: '订单模型',
      catCode: 'trade',
      tableType: '1',
      validFlag: '1',
      contact: null,
      contactNumber: null,
      description: '建模批次浏览器套件',
      documentId: standardId,
      remark: null,
      dataLayerId: layerId,
      dataDomainId: domainId,
      businessCategoryId: businessId,
      themeDomainId: null
    },
    '创建模型'
  )) as Id
  for (const [name, type, pk, elementId] of [
    ['id', 'BIGINT', '1', null],
    ['amount', 'DECIMAL', '0', String(element.id)]
  ] as const) {
    await requireData(
      businessUrl,
      admin,
      'POST',
      modeling(`/models/${model.id}/columns`),
      {
        engName: name,
        cnName: name === 'id' ? '主键' : '金额',
        columnType: type,
        columnLength: name === 'amount' ? 10 : null,
        columnScale: name === 'amount' ? 2 : null,
        defaultValue: null,
        pkFlag: pk,
        requiredFlag: '1',
        sortOrder: name === 'id' ? 1 : 2,
        dataElemId: elementId,
        validFlag: '1',
        remark: null
      },
      `创建模型字段 ${name}`
    )
  }
  state.modelId = String(model.id)
  state.elementId = String(element.id)
  state.standardId = standardId

  mark('数据元页')
  await openModeling(page, '/modeling/data-element', state.projectId)
  await expect(rowOf(page, 'amount').getByText('数据元', { exact: true })).toBeVisible()
  await openModeling(page, '/modeling/standard', state.projectId)
  await rowOf(page, 'GB 1').getByRole('button', { name: '详情' }).click()
  const standardDetail = page.getByRole('dialog', { name: '标准详情' })
  await expect(standardDetail.getByRole('row').filter({ hasText: '金额' })).toHaveCount(1)
  await expect(standardDetail.getByRole('row').filter({ hasText: tableName })).toHaveCount(1)
  await standardDetail.getByRole('button', { name: '关闭', exact: true }).click()
  await openModeling(page, '/modeling/model', state.projectId)
  const modelRow = rowOf(page, tableName)
  await expect(modelRow.getByText('未发布', { exact: true })).toBeVisible()
  await modelRow.getByRole('button', { name: '详情' }).click()
  const modelDetail = page.getByRole('dialog', { name: '模型详情' })
  await modelDetail.getByRole('tab', { name: '模型字段' }).click()
  await expect(
    modelDetail.getByRole('row').filter({ hasText: 'amount' }).getByText('金额', { exact: true }).first()
  ).toBeVisible()
  await modelDetail.getByRole('button', { name: '关闭', exact: true }).click()

  // 发布模型：预览只读的建表语句，执行后记录为成功，Doris 里真的有这张表。
  mark('发布页')
  await openModeling(page, '/modeling/materialization', state.projectId)
  mark('发布对话框')
  await page.getByRole('button', { name: '发布模型', exact: true }).click()
  const publish = page.getByRole('dialog', { name: '发布模型到 Doris' })
  await publish.getByLabel('模型 *').selectOption({ label: `${tableName} 订单模型` })
  await publish.getByLabel('Doris 数据源 *').selectOption({ label: `${datasourceName}（${database}）` })
  await expect(publish.getByLabel('目标库')).toHaveValue(database)
  mark('发布预览')
  await publish.getByRole('button', { name: '预览建表语句' }).click()
  await expect(publish.locator('pre')).toContainText(`CREATE TABLE \`${database}\`.\`${tableName}\` (`)
  await expect(publish.getByText('（尚不存在）')).toBeVisible()
  mark('发布执行')
  await publish.getByRole('button', { name: '执行', exact: true }).click()
  await expect(publish).toHaveCount(0)
  const record = rowOf(page, tableName)
  await expect(record.getByText('成功', { exact: true })).toBeVisible()
  await expect(record.getByText('建表语句已执行，列核对一致', { exact: true })).toBeVisible()

  const tables = await requireData(
    businessUrl,
    admin,
    'GET',
    `/wdata/datasources/${state.datasourceId}/tables?projectId=${state.projectId}&schema=${database}`,
    undefined,
    '读取 Doris 数据表'
  )
  expect((tables as { name: string }[]).map(table => table.name)).toContain(tableName)
  const columns = (await requireData(
    businessUrl,
    admin,
    'GET',
    `/wdata/datasources/${state.datasourceId}/columns?projectId=${state.projectId}&schema=${database}&table=${tableName}`,
    undefined,
    '读取目标表字段'
  )) as { name: string; type: string; size: number | null; scale: number | null }[]
  expect(columns.map(column => column.name)).toEqual(['id', 'amount'])
  expect(columns[1].type.toUpperCase()).toBe('DECIMAL')
  expect(columns[1].size).toBe(10)
  expect(columns[1].scale).toBe(2)
  const published = (await requireData(
    businessUrl,
    admin,
    'GET',
    modeling(`/models/${state.modelId}`),
    undefined,
    '读取模型'
  )) as ModelRecord
  expect(published.status).toBe('1')
  expect(published.datasourceId).toBe(state.datasourceId)
  await openModeling(page, '/modeling/model', state.projectId)
  await expect(rowOf(page, tableName).getByText('已发布', { exact: true })).toBeVisible()

  // 日志对话框显示执行过的语句；已物化的模型不能删。
  mark('发布页')
  await openModeling(page, '/modeling/materialization', state.projectId)
  await rowOf(page, tableName).getByRole('button', { name: '日志' }).click()
  const log = page.getByRole('dialog')
  await expect(log.locator('pre')).toContainText('DUPLICATE KEY(`id`)')
  await log.getByRole('button', { name: '关闭', exact: true }).click()
  await openModeling(page, '/modeling/model', state.projectId)
  await rowOf(page, tableName).getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByText('模型有物化记录，不能删除').first()).toBeVisible()
  await expect(rowOf(page, tableName)).toBeVisible()

  // 资产关联：带当前项目，经数据源域的发现选刚建出来的表的字段。
  mark('数据元页')
  await openModeling(page, '/modeling/data-element', state.projectId)
  await rowOf(page, 'amount').getByRole('button', { name: '详情' }).click()
  const elementDetail = page.getByRole('dialog', { name: '数据元详情' })
  await elementDetail.getByRole('tab', { name: '资产关联' }).click()
  await elementDetail.getByRole('button', { name: '关联字段' }).click()
  const relate = page.getByRole('dialog', { name: '关联字段' })
  mark('关联字段对话框')
  await relate.getByLabel('数据源 *').selectOption({ label: `${datasourceName}（Doris）` })
  mark('关联字段选数据源')
  await expect(relate.getByLabel('表 *').locator(`option[value=${tableName}]`)).toHaveCount(1)
  await relate.getByLabel('表 *').selectOption(tableName)
  await relate.getByLabel('字段 *').selectOption('amount')
  await relate.getByRole('button', { name: '确定', exact: true }).click()
  await expect(relate).toHaveCount(0)
  await expect(elementDetail.getByRole('row').filter({ hasText: 'amount' }).getByText(datasourceName)).toBeVisible()
  const assets = (await requireData(
    businessUrl,
    admin,
    'GET',
    modeling(`/data-elements/${state.elementId}/assets`),
    undefined,
    '读取资产关联'
  )) as { tableName: string; columnName: string; columnType: string }[]
  expect(assets).toEqual([expect.objectContaining({ tableName, columnName: 'amount' })])

  // 引用保护在页面上可见：被引用的分层删不掉，提示里说明被谁引用。
  mark('分层页')
  await openModeling(page, '/modeling/data-layer', state.projectId)
  await rowOf(page, 'dwd').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByText('数仓分层被主题域或模型引用，不能删除').first()).toBeVisible()
  await expect(rowOf(page, 'dwd')).toBeVisible()
  mark('新增数仓分层')
  await page.getByRole('button', { name: '新增数仓分层' }).click()
  drawer = page.getByRole('dialog', { name: '新增数仓分层' })
  await drawer.getByLabel('名称 *').fill('临时层')
  await drawer.getByLabel('英文缩写 *').fill('tmp')
  mark('选负责人')
  await pickOwner(drawer)
  mark('提交')
  await drawer.getByRole('button', { name: '确定', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await rowOf(page, 'tmp').getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByText('数仓分层已删除').first()).toBeVisible()
  await expect(rowOf(page, 'tmp')).toHaveCount(0)

  // 普通成员：没有建模权限时看不到菜单、接口被拒；有建模权限但不在项目里时用不了数据源；进了项目才可用。
  const { clientId, publicKey } = readPublicClientConfig()
  const departments = (await requireData(adminUrl, admin, 'GET', '/system/dept/tree', undefined, '读取部门')) as Id[]
  const createRole = async (name: string, code: string, menuIds: string[]) => {
    const role = (await requireData(
      adminUrl,
      admin,
      'POST',
      '/system/role',
      { name, code, sort: 92, description: '建模批次权限测试', dataScope: 1 },
      `创建平台角色 ${name}`
    )) as Id
    await requireData(
      adminUrl,
      admin,
      'PUT',
      `/system/role/${role.id}/permission`,
      { roleId: String(role.id), menuCheckStrictly: false, menuIds },
      `授予平台权限 ${name}`
    )
    return String(role.id)
  }
  const createUser = async (username: string, roleId: string) => {
    const user = (await requireData(
      adminUrl,
      admin,
      'POST',
      '/system/user',
      {
        username,
        nickname: `建模成员${username.slice(-4)}`,
        password: encryptPassword(publicKey, env.E2E_MEMBER_PASSWORD!),
        gender: 1,
        deptId: departments[0].id,
        roleIds: [roleId]
      },
      `创建用户 ${username}`
    )) as Id
    const login = (await requireData(
      adminUrl,
      null,
      'POST',
      '/auth/login',
      {
        clientId,
        authType: 'ACCOUNT',
        username,
        password: encryptPassword(publicKey, env.E2E_MEMBER_PASSWORD!)
      },
      `${username} 登录`
    )) as { accessToken: string; tenantId?: string | number }
    return {
      userId: String(user.id),
      session: { token: login.accessToken, tenantId: String(login.tenantId ?? '0') } as Session
    }
  }
  const modelingRoleId = await createRole('建模操作员', 'wi18_modeling_operator', [
    ...MODELING_MENUS,
    PROJECT_QUERY_MENU,
    ...DATASOURCE_READ_MENUS
  ])
  const outsiderRoleId = await createRole('建模访客', 'wi18_modeling_visitor', DATASOURCE_READ_MENUS)
  const modelingMember = `modeling_${randomBytes(3).toString('hex')}`
  const visitorMember = `visitor_${randomBytes(3).toString('hex')}`
  const operator = await createUser(modelingMember, modelingRoleId)
  const visitor = await createUser(visitorMember, outsiderRoleId)
  state.memberUserId = operator.userId
  state.modelingRoleId = modelingRoleId

  expect((await apiCall(businessUrl, visitor.session, 'GET', modeling('/data-layers'))).status).toBe(403)
  expect(
    (
      await apiCall(businessUrl, visitor.session, 'POST', modeling('/model-materializations/preview'), {
        modelId: state.modelId,
        datasourceId: state.datasourceId,
        projectId: state.projectId
      })
    ).status
  ).toBe(403)
  const outsider = await apiCall(
    businessUrl,
    operator.session,
    'GET',
    modeling(`/model-materializations/discoverable?projectId=${state.projectId}`)
  )
  expect(outsider.status).toBe(404)

  await page.context().clearCookies()
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  mark('访客登录')
  await loginViaUiAs(page, visitorMember, env.E2E_MEMBER_PASSWORD!)
  await expect(sidebar(page).getByText('数据建模', { exact: true })).toHaveCount(0)
  // 路由守卫拦下没有菜单的成员，给出应用统一的无权访问页。
  mark('分层页')
  await page.goto('/modeling/data-layer')
  await expect(page.getByText('无访问权限')).toBeVisible()
  mark('发布页')
  await page.goto('/modeling/materialization')
  await expect(page.getByText('您没有权限访问该页面。')).toBeVisible()

  await page.context().clearCookies()
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  mark('操作员登录')
  await loginViaUiAs(page, modelingMember, env.E2E_MEMBER_PASSWORD!)
  await expect(sidebar(page).getByText('数据建模', { exact: true })).toBeVisible()
  // 不在项目里的成员在页头选不到这个项目，发布对话框因此要求先选项目。
  mark('发布页')
  await page.goto('/modeling/materialization')
  await expect(page.getByLabel('切换项目').locator(`option[value="${state.projectId}"]`)).toHaveCount(0)
  mark('发布对话框')
  await page.getByRole('button', { name: '发布模型', exact: true }).click()
  const outsiderDialog = page.getByRole('dialog', { name: '发布模型到 Doris' })
  await expect(outsiderDialog.getByText('请先在工作台选择当前项目，再发布模型。')).toBeVisible()
  await outsiderDialog.getByRole('button', { name: '取消', exact: true }).click()

  // 成为项目管理员之后，同一个数据源对他就可用了。
  const path = `/wdata/projects/${state.projectId}`
  await requireData(businessUrl, admin, 'POST', `${path}/members`, { userId: operator.userId }, '添加建模成员')
  const roles = (await requireData(businessUrl, admin, 'GET', `${path}/roles`, undefined, '读取项目角色')) as (Id & {
    code: string
  })[]
  const manager = roles.find(item => item.code === 'gly')
  if (!manager) throw new Error('未找到项目管理员角色')
  await requireData(
    businessUrl,
    admin,
    'PUT',
    `${path}/members/${operator.userId}/roles`,
    { roleIds: [String(manager.id)] },
    '授予项目管理员角色'
  )
  const allowed = await apiCall(
    businessUrl,
    operator.session,
    'GET',
    modeling(`/model-materializations/discoverable?projectId=${state.projectId}`)
  )
  expect(allowed.status).toBe(200)
  expect(allowed.envelope?.data).toEqual([expect.objectContaining({ name: datasourceName, type: 'Doris', database })])
  // 成为项目管理员之后，页头能选到这个项目，同一个数据源对他就可用了。
  await page.reload()
  mark('切换项目')
  await page.getByLabel('切换项目').selectOption(state.projectId)
  mark('发布对话框')
  await page.getByRole('button', { name: '发布模型', exact: true }).click()
  const granted = page.getByRole('dialog', { name: '发布模型到 Doris' })
  await expect(granted.getByText('当前项目里没有可用的 Doris 数据源')).toHaveCount(0)
  await granted.getByLabel('Doris 数据源 *').selectOption({ label: `${datasourceName}（${database}）` })
  await expect(granted.getByLabel('目标库')).toHaveValue(database)
})
