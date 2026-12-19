import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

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

// 账号、角色、项目、连接、采集任务、资产与质量任务都只存在于一次性容器内，由隔离运行器统一销毁。
// 套件对目标数据只读：采集与登记走元数据发现，预览、数据查询与质量核对走只读查询入口。
const env = process.env
const adminUrl = env.WDATA_ADMIN_URL!
const businessUrl = env.WDATA_BUSINESS_URL!
const projectName = 'wi18_governance_project'
const pgName = 'wi18_governance_pg'
const dorisName = 'wi18_governance_doris'
const ordersTable = 'wd_e2e_orders'
const collectionTask = 'wi18_governance_collect'
const qualityTask = 'wi18_governance_quality'
const assetQualityTask = 'wi18_governance_asset_quality'

type Id = { id: string | number }
type Instance = { id: string; status: string }
type State = {
  projectId: string
  pgDatasourceId: string
  dorisDatasourceId: string
  assetId: string
}

const metadata = (path: string) => `/wdata/metadata${path}`
/** 调试标记：运行器不回显用例输出，设了 WDATA_E2E_TRACE 就把进度追加到那个文件。 */
const trace = process.env.WDATA_E2E_TRACE
function mark(step: string) {
  if (trace) appendFileSync(trace, `${new Date().toISOString()} ${step}\n`)
}
/** 本批的菜单编号：数据治理与元数据管理 090–106，资产地图、数据查询与数据质量 107–123。 */
const GOVERNANCE_MENUS = Array.from({ length: 34 }, (_, index) => String(900000000000000090n + BigInt(index)))
/**
 * 采集、登记资产、预览与质量执行借用数据源的发现与只读查询能力，沿用它的规则：除本域权限外，
 * 还要平台的「项目查询」与「数据源查询」权限，并且是当前项目的成员。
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

/** 整页打开一个治理页面并选中当前项目（当前项目只保存在页面内存里）。 */
async function open(page: Page, path: string, projectId: string) {
  await page.goto(path)
  await page.getByLabel('切换项目').selectOption(projectId)
}

function rowOf(page: Page, text: string) {
  return page.getByRole('row').filter({ hasText: text }).first()
}

async function prepare(admin: Session): Promise<State> {
  const me = (await requireData(adminUrl, admin, 'GET', '/wdata-identity/me', undefined, '读取当前用户')) as Id
  const project = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/projects',
    { name: projectName, managerId: String(me.id), description: '治理批次测试项目', validFlag: '1', remark: null },
    '创建项目'
  )) as Id
  const projectId = String(project.id)
  const pg = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/datasources',
    {
      datasourceName: pgName,
      datasourceType: 'PostgreSQL',
      ip: env.WDATA_E2E_TARGET_HOST,
      port: Number(env.WDATA_E2E_TARGET_PORT),
      database: env.WDATA_E2E_TARGET_DATABASE,
      schema: env.WDATA_E2E_TARGET_SCHEMA,
      username: env.WDATA_E2E_TARGET_USERNAME,
      password: env.WDATA_E2E_TARGET_PASSWORD,
      sslMode: 'disable',
      description: '治理批次的 PostgreSQL 只读源',
      remark: '',
      validFlag: '1',
      projectIds: [projectId]
    },
    '创建 PostgreSQL 连接'
  )) as Id
  const doris = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/datasources',
    {
      datasourceName: dorisName,
      datasourceType: 'Doris',
      ip: env.WDATA_E2E_DORIS_HOST,
      port: Number(env.WDATA_E2E_DORIS_PORT),
      database: env.WDATA_E2E_DORIS_DATABASE,
      schema: env.WDATA_E2E_DORIS_DATABASE,
      username: env.WDATA_E2E_DORIS_USERNAME,
      password: env.WDATA_E2E_DORIS_PASSWORD,
      sslMode: 'disable',
      description: '治理批次的 Doris 只读源',
      remark: '',
      validFlag: '1',
      projectIds: [projectId]
    },
    '创建 Doris 连接'
  )) as Id
  // 质量任务的类目来自建模域的简单类目：新建的 Admin 里一个都没有，经接口建一个。
  await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/modeling/categories',
    { code: 'wi18_gov', name: '治理类目', parentId: '0', sortOrder: 1, description: null, remark: null },
    '创建建模类目'
  )
  return { projectId, pgDatasourceId: String(pg.id), dorisDatasourceId: String(doris.id), assetId: '' }
}

const state: State = { projectId: '', pgDatasourceId: '', dorisDatasourceId: '', assetId: '' }

test('管理员看得到治理菜单并走通采集、最新元数据与定版', async ({ page }) => {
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
  Object.assign(state, await prepare(admin))

  // 菜单：数据资产是既有的一级菜单，数据治理是本批新增的。
  await expect(sidebar(page).getByText('数据治理', { exact: true })).toBeVisible()
  await expect(sidebar(page).getByText('数据资产', { exact: true })).toBeVisible()

  // 采集任务：新增一个采集 PostgreSQL 源的任务。
  mark('采集任务页')
  await open(page, '/governance/collection/task', state.projectId)
  await page.getByRole('button', { name: '新增采集任务' }).click()
  let drawer = page.getByRole('dialog', { name: '新增采集任务' })
  await drawer.getByLabel('任务名称').fill(collectionTask)
  await drawer
    .getByLabel('数据源（当前项目内可发现的）')
    .selectOption({ label: `${pgName}（PostgreSQL / ${env.WDATA_E2E_TARGET_DATABASE}）` })
  await drawer.getByRole('button', { name: '创建', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect(rowOf(page, collectionTask)).toBeVisible()

  // 立即采集：确认之后在进程内异步执行，结果落在采集实例页。
  mark('立即采集')
  await rowOf(page, collectionTask).getByRole('button', { name: '立即采集' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '立即采集', exact: true }).click()
  await expect(page.getByText('已触发采集，可在采集实例页查看进度').first()).toBeVisible()
  let instanceId = ''
  await expect
    .poll(async () => {
      const result = await apiCall(businessUrl, admin, 'GET', metadata(`/collection-instances?page=1&size=1`))
      const instance = (result.envelope?.data as { list: Instance[] } | undefined)?.list[0]
      instanceId = instance?.id ?? ''
      return instance?.status
    })
    .toBe('9')
  mark('采集实例页')
  await open(page, '/governance/collection/instance', state.projectId)
  await expect(rowOf(page, collectionTask).getByText('成功', { exact: true })).toBeVisible()
  await rowOf(page, collectionTask).getByRole('button', { name: '日志', exact: true }).click()
  const instanceLog = page.getByRole('dialog')
  await expect(instanceLog.getByText('采集成功结束', { exact: true })).toBeVisible()
  await instanceLog.getByRole('button', { name: 'Close', exact: true }).click()

  // 最新元数据：采到的两张表都在；把订单表定版，再在详情里看它的字段。
  mark('最新元数据页')
  await open(page, '/governance/metadata/latest', state.projectId)
  await expect(rowOf(page, ordersTable)).toBeVisible()
  await expect(rowOf(page, 'wd_e2e_customers')).toBeVisible()
  await rowOf(page, ordersTable).getByRole('switch').click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确认', exact: true }).click()
  await expect(rowOf(page, ordersTable).getByRole('switch')).toBeChecked()
  mark('最新元数据详情')
  await rowOf(page, ordersTable).getByRole('button', { name: '详情', exact: true }).click()
  drawer = page.getByRole('dialog', { name: '元数据表详情' })
  await drawer.getByRole('button', { name: '字段列表', exact: true }).click()
  await expect(drawer.getByText('order_name', { exact: true })).toBeVisible()
  await drawer.getByRole('button', { name: '关闭', exact: true }).click()

  // 定版元数据：只读列表里有刚定版的表，没有未定版的那张。
  mark('定版元数据页')
  await open(page, '/governance/metadata/released', state.projectId)
  await expect(rowOf(page, ordersTable)).toBeVisible()
  await expect(rowOf(page, 'wd_e2e_customers')).toHaveCount(0)
  expect(instanceId).not.toBe('')
})

test('管理员注册资产、预览并在数据查询页执行只读查询', async ({ page }) => {
  await loginViaUiAs(page, env.E2E_USERNAME!, env.E2E_PASSWORD!)
  const admin = await memberSession(page)

  // 注册资产：选数据源后实时发现表，勾选后登记。
  mark('资产地图')
  await open(page, '/asset/catalog', state.projectId)
  await page.getByRole('button', { name: '注册资产' }).click()
  const register = page.getByRole('dialog', { name: '注册资产' })
  await register
    .getByLabel('数据源（当前项目内可发现的）')
    .selectOption({ label: `${pgName}（PostgreSQL / ${env.WDATA_E2E_TARGET_DATABASE}）` })
  await register.getByRole('checkbox', { name: new RegExp(ordersTable) }).check()
  await register.getByRole('button', { name: '登记选中 1 张表' }).click()
  await expect(register).toHaveCount(0)
  await expect(rowOf(page, ordersTable)).toBeVisible()
  const assets = (await requireData(
    businessUrl,
    admin,
    'GET',
    `/wdata/assets?page=1&size=10`,
    undefined,
    '读取资产'
  )) as { list: (Id & { tableName: string })[] }
  state.assetId = String(assets.list.find(item => item.tableName === ordersTable)?.id)

  // 预览：前 100 行经只读查询入口读取。
  mark('资产详情预览')
  mark('资产详情')
  await rowOf(page, ordersTable).getByRole('button', { name: '详情', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '资产详情' })
  await detail.getByRole('button', { name: '预览', exact: true }).click()
  await expect(detail.getByText('e2e-order', { exact: true })).toBeVisible()
  await detail.getByRole('button', { name: '关闭', exact: true }).click()

  // 数据查询：点树节点把表名插进文本框，执行后看到同一行。
  mark('数据查询页')
  await open(page, '/asset/query', state.projectId)
  await page.getByLabel('数据源').selectOption({ label: `${pgName}（PostgreSQL / ${env.WDATA_E2E_TARGET_DATABASE}）` })
  await page.getByRole('button', { name: ordersTable, exact: true }).click()
  const sql = page.getByLabel('SQL')
  await expect(sql).toHaveValue(new RegExp(ordersTable))
  await sql.fill(`SELECT * FROM "wd_e2e_orders"`)
  await page.getByRole('button', { name: '执行', exact: true }).click()
  await expect(page.getByText('e2e-order', { exact: true })).toBeVisible()

  // 换一个 Doris 源：同样的入口读另一类数据源。这个表是运行器给只读账号的空表，
  // 所以断言的是查询在 Doris 上完成并带回列，而不是某一行数据。
  mark('数据查询页 Doris')
  await page.getByLabel('数据源').selectOption({ label: `${dorisName}（Doris / ${env.WDATA_E2E_DORIS_DATABASE}）` })
  await page.getByRole('button', { name: 'doris_orders', exact: true }).click()
  await sql.fill('SELECT * FROM `doris_orders`')
  await page.getByRole('button', { name: '执行', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: /doris_tag/ })).toBeVisible()
  await expect(page.getByText('共 0 行', { exact: true })).toBeVisible()
})

test('管理员新建质量任务、执行一次并在日志里看结果、问题数据与抽查', async ({ page }) => {
  await loginViaUiAs(page, env.E2E_USERNAME!, env.E2E_PASSWORD!)
  const admin = await memberSession(page)

  // 向导：基本信息与稽查对象，然后一条数值范围规则（订单表的金额 12.34 超出上限 10）。
  mark('质量任务页')
  await open(page, '/asset/quality/task', state.projectId)
  await page.getByRole('button', { name: '新建质量任务' }).click()
  const wizard = page.getByRole('dialog', { name: '新建质量任务' })
  await wizard.getByLabel('任务名称').fill(qualityTask)
  await wizard.getByLabel('类目').selectOption({ index: 1 })
  await wizard.getByLabel('对象名称').fill('订单')
  await wizard.getByLabel('对象数据源').selectOption({ label: `${pgName}（PostgreSQL）` })
  await wizard.getByLabel('对象表').selectOption(ordersTable)
  await wizard.getByRole('button', { name: '下一步' }).click()
  await wizard.getByRole('button', { name: '添加评测规则' }).click()
  await wizard.getByLabel('规则稽查对象').selectOption({ label: '订单' })
  await wizard.getByLabel('规则类型').selectOption({ label: '数值字段范围校验' })
  await wizard.getByLabel('评测名称').fill('金额不超过上限')
  await wizard.getByLabel('规则编码').fill('AMOUNT_RANGE')
  await wizard.getByLabel('规则名称').fill('金额上限')
  await wizard.getByLabel('检查字段').selectOption('amount')
  await wizard.getByLabel('最大值').fill('10')
  await wizard.getByLabel('包含边界').check()
  // 第二条规则换一类（长度），向导把多条规则一起保存；订单名只有 9 个字符，这一条通过。
  await wizard.getByRole('button', { name: '添加评测规则' }).click()
  const fresh = wizard.getByRole('group', { name: '新规则', exact: true })
  await fresh.getByLabel('规则稽查对象').selectOption({ label: '订单' })
  await fresh.getByLabel('规则类型').selectOption({ label: '字段长度范围校验' })
  await fresh.getByLabel('评测名称').fill('名称长度上限')
  // 图例取评测名称，填了名称之后这一组就叫这个名字。
  const lengthRule = wizard.getByRole('group', { name: '名称长度上限', exact: true })
  await lengthRule.getByLabel('规则编码').fill('NAME_LENGTH')
  await lengthRule.getByLabel('规则名称').fill('名称长度')
  await lengthRule.getByLabel('检查字段').selectOption('order_name')
  await lengthRule.getByLabel('最大长度').fill('30')
  await wizard.getByRole('button', { name: '创建', exact: true }).click()
  await expect(wizard).toHaveCount(0)
  await expect(rowOf(page, qualityTask)).toBeVisible()

  // 执行一次：确认之后异步执行，日志页在落定后显示成功。
  mark('执行一次')
  await rowOf(page, qualityTask).getByRole('button', { name: '执行一次' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '执行', exact: true }).click()
  mark('质量任务日志页')
  await open(page, '/asset/quality/log', state.projectId)
  await expect(rowOf(page, qualityTask).getByText('成功', { exact: true })).toBeVisible({ timeout: 30_000 })

  // 日志详情：规则的核对结果、问题数据（备注与忽略）与抽查。
  mark('日志详情')
  await rowOf(page, qualityTask).getByRole('button', { name: '详情', exact: true }).click()
  const logDetail = page.getByRole('dialog', { name: '质量任务日志详情' })
  const ruleRow = logDetail.getByRole('row').filter({ hasText: 'AMOUNT_RANGE' })
  await expect(ruleRow.getByText('已核对', { exact: true })).toBeVisible()
  await expect(
    logDetail.getByRole('row').filter({ hasText: 'NAME_LENGTH' }).getByText('已核对', { exact: true })
  ).toBeVisible()
  mark('问题数据')
  await ruleRow.getByRole('button', { name: '问题数据' }).click()
  const problems = page.getByRole('dialog', { name: '问题数据 · AMOUNT_RANGE' })
  await expect(problems.getByText('12.34', { exact: true })).toBeVisible()
  await problems.getByRole('button', { name: '忽略', exact: true }).first().click()
  await expect(problems.getByText('已忽略', { exact: true })).toBeVisible()
  await problems.getByRole('button', { name: '备注', exact: true }).first().click()
  await problems.getByLabel('备注内容').fill('已核对，保留')
  await problems.getByRole('button', { name: '保存', exact: true }).click()
  await expect(problems.getByText('已核对，保留', { exact: true })).toBeVisible()
  await problems.getByRole('button', { name: 'Close', exact: true }).click()
  mark('抽查')
  await ruleRow.getByRole('button', { name: '抽查' }).click()
  const spotCheck = page.getByRole('dialog', { name: '抽查 · AMOUNT_RANGE' })
  await expect(spotCheck.getByText('12.34', { exact: true })).toBeVisible()
  await spotCheck.getByRole('button', { name: '正常数据', exact: true }).click()
  // 这张表只有这一行，它不满足规则，所以通过的一侧没有行。
  await expect(spotCheck.getByText('没有读取到行', { exact: true })).toBeVisible()
  await spotCheck.getByRole('button', { name: 'Close', exact: true }).click()
  await logDetail.getByRole('button', { name: '关闭', exact: true }).click()

  // 资产详情的质量页签：从这里新建的任务带着资产编号，出现在页签里。
  mark('资产质量页签')
  await open(page, '/asset/catalog', state.projectId)
  mark('资产质量页签详情')
  await rowOf(page, ordersTable).getByRole('button', { name: '详情', exact: true }).click()
  const assetDetail = page.getByRole('dialog', { name: '资产详情' })
  await assetDetail.getByRole('button', { name: '质量', exact: true }).click()
  await assetDetail.getByRole('button', { name: '新建质量任务' }).click()
  const fromAsset = page.getByRole('dialog', { name: '新建质量任务' })
  await fromAsset.getByLabel('任务名称').fill(assetQualityTask)
  await fromAsset.getByLabel('类目').selectOption({ index: 1 })
  await fromAsset.getByLabel('对象名称').fill('订单')
  await fromAsset.getByLabel('对象数据源').selectOption({ label: `${pgName}（PostgreSQL）` })
  await fromAsset.getByLabel('对象表').selectOption(ordersTable)
  await fromAsset.getByRole('button', { name: '下一步' }).click()
  await fromAsset.getByRole('button', { name: '创建', exact: true }).click()
  await expect(fromAsset).toHaveCount(0)
  await expect(assetDetail.getByText(assetQualityTask, { exact: true })).toBeVisible()
  const results = (await requireData(
    businessUrl,
    admin,
    'GET',
    `/wdata/quality/asset-results?assetId=${state.assetId}`,
    undefined,
    '读取资产的质量结果'
  )) as { task: Id & { taskName: string; assetFlag: string } }[]
  expect(results.map(item => item.task.taskName).sort()).toEqual([assetQualityTask])
})

test('不在项目里的操作员用不了数据源，没有治理权限的访客看不到菜单', async ({ page }) => {
  await loginViaUiAs(page, env.E2E_USERNAME!, env.E2E_PASSWORD!)
  const admin = await memberSession(page)

  const { clientId, publicKey } = readPublicClientConfig()
  const departments = (await requireData(adminUrl, admin, 'GET', '/system/dept/tree', undefined, '读取部门')) as Id[]
  const createRole = async (name: string, code: string, menuIds: string[]) => {
    const role = (await requireData(
      adminUrl,
      admin,
      'POST',
      '/system/role',
      { name, code, sort: 93, description: '治理批次权限测试', dataScope: 1 },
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
        nickname: `治理成员${username.slice(-4)}`,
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
      { clientId, authType: 'ACCOUNT', username, password: encryptPassword(publicKey, env.E2E_MEMBER_PASSWORD!) },
      `${username} 登录`
    )) as { accessToken: string; tenantId?: string | number }
    return {
      userId: String(user.id),
      session: { token: login.accessToken, tenantId: String(login.tenantId ?? '0') } as Session
    }
  }
  const operatorRoleId = await createRole('治理操作员', 'wi18_governance_operator', [
    ...GOVERNANCE_MENUS,
    PROJECT_QUERY_MENU,
    ...DATASOURCE_READ_MENUS
  ])
  const visitorRoleId = await createRole('治理访客', 'wi18_governance_visitor', DATASOURCE_READ_MENUS)
  const operatorName = `gov_operator_${randomBytes(3).toString('hex')}`
  const visitorName = `gov_visitor_${randomBytes(3).toString('hex')}`
  const operator = await createUser(operatorName, operatorRoleId)
  const visitor = await createUser(visitorName, visitorRoleId)

  // 访客：没有治理与资产的权限串，接口一律 403。
  for (const path of [
    '/wdata/metadata/collection-tasks',
    '/wdata/assets',
    '/wdata/quality/tasks',
    '/wdata/quality/logs'
  ]) {
    expect((await apiCall(businessUrl, visitor.session, 'GET', path)).status, path).toBe(403)
  }
  expect(
    (
      await apiCall(businessUrl, visitor.session, 'POST', '/wdata/assets/query', {
        projectId: state.projectId,
        datasourceId: state.pgDatasourceId,
        statement: 'SELECT 1',
        maxRows: 10
      })
    ).status
  ).toBe(403)

  // 操作员有治理权限，但不是项目成员：候选数据源不为他开放（与发现相同的 404）。
  expect(
    (
      await apiCall(
        businessUrl,
        operator.session,
        'GET',
        metadata(`/collection-discoverables?projectId=${state.projectId}`)
      )
    ).status
  ).toBe(404)
  expect(
    (
      await apiCall(
        businessUrl,
        operator.session,
        'GET',
        `/wdata/quality/tasks/discoverable?projectId=${state.projectId}`
      )
    ).status
  ).toBe(404)

  await page.context().clearCookies()
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  mark('访客登录')
  await loginViaUiAs(page, visitorName, env.E2E_MEMBER_PASSWORD!)
  await expect(sidebar(page).getByText('数据治理', { exact: true })).toHaveCount(0)
  await expect(sidebar(page).getByText('资产地图', { exact: true })).toHaveCount(0)
  mark('访客打开采集任务页')
  await page.goto('/governance/collection/task')
  await expect(page.getByText('无访问权限')).toBeVisible()

  await page.context().clearCookies()
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  mark('操作员登录')
  await loginViaUiAs(page, operatorName, env.E2E_MEMBER_PASSWORD!)
  await expect(sidebar(page).getByText('数据治理', { exact: true })).toBeVisible()
  // 不在项目里：页头选不到这个项目，没有当前项目就不出现「新增采集任务」。
  await page.goto('/governance/collection/task')
  await expect(page.getByLabel('切换项目').locator(`option[value="${state.projectId}"]`)).toHaveCount(0)
  await expect(page.getByRole('button', { name: '新增采集任务' })).toHaveCount(0)

  // 成为项目管理员之后，同一个数据源对他就可用了。
  const path = `/wdata/projects/${state.projectId}`
  await requireData(businessUrl, admin, 'POST', `${path}/members`, { userId: operator.userId }, '添加治理成员')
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
  // 同一个地址在入组后必须给出 200：这同时证明地址存在，前面那条 404 才是项目归属的判定，
  // 而不是路径写错（本用例曾把 discoverables 写成单数，两条断言都落在不存在的地址上）。
  const allowed = await apiCall(
    businessUrl,
    operator.session,
    'GET',
    metadata(`/collection-discoverables?projectId=${state.projectId}`)
  )
  expect(allowed.status, '操作员成为项目管理员后应能发现数据源').toBe(200)
  const qualityAllowed = await apiCall(
    businessUrl,
    operator.session,
    'GET',
    `/wdata/quality/tasks/discoverable?projectId=${state.projectId}`
  )
  expect(qualityAllowed.status).toBe(200)
  await page.reload()
  mark('切换项目')
  await page.getByLabel('切换项目').selectOption(state.projectId)
  await expect(page.getByRole('button', { name: '新增采集任务' })).toBeVisible()
})
