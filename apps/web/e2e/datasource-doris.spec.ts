import { randomBytes } from 'node:crypto'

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
import { discardPageContentOnFailure, fillPasswordSafely } from './safe-diagnostics'

const env = process.env
const adminUrl = env.WDATA_ADMIN_URL!
const businessUrl = env.WDATA_BUSINESS_URL!
const database = env.WDATA_E2E_DORIS_DATABASE!
const projectName = 'wi18_project'
const datasourceName = 'wi18_olap'
const pgName = 'wi18_pg'
const badDorisName = 'wi47_doris_bad'

type Id = { id: string | number }

// 账号、角色、项目及两个合成连接仅存在于一次性容器内，由隔离运行器统一销毁。
async function prepare(admin: Session) {
  const me = (await requireData(adminUrl, admin, 'GET', '/wdata-identity/me', undefined, '读取当前用户')) as Id
  const project = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/projects',
    {
      name: projectName,
      managerId: String(me.id),
      description: 'WI18 测试项目',
      validFlag: '1',
      remark: null
    },
    '创建项目'
  )) as Id
  await requireData(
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
      description: 'WI18 PostgreSQL 对照',
      remark: '',
      validFlag: '1',
      projectIds: [String(project.id)]
    },
    '创建 PostgreSQL 对照连接'
  )
  return String(project.id)
}

async function verifyProjectScope(admin: Session, projectId: string, datasourceId: string) {
  const readOnlyRole = (await requireData(
    adminUrl,
    admin,
    'POST',
    '/system/role',
    {
      name: 'WI18查询员',
      code: 'wi18_query',
      sort: 90,
      description: 'WI18 权限测试',
      dataScope: 1
    },
    '创建只读平台角色'
  )) as Id
  const readOnlyRoleId = String(readOnlyRole.id)
  await requireData(
    adminUrl,
    admin,
    'PUT',
    `/system/role/${readOnlyRoleId}/permission`,
    {
      roleId: readOnlyRoleId,
      menuCheckStrictly: false,
      menuIds: ['900000000000000017', '900000000000000018', '900000000000000019', '900000000000000020']
    },
    '授予平台只读权限'
  )
  const operatorRole = (await requireData(
    adminUrl,
    admin,
    'POST',
    '/system/role',
    {
      name: 'WI47操作员',
      code: 'wi47_operator',
      sort: 91,
      description: 'WI47 启停权限测试',
      dataScope: 1
    },
    '创建操作员平台角色'
  )) as Id
  const operatorRoleId = String(operatorRole.id)
  await requireData(
    adminUrl,
    admin,
    'PUT',
    `/system/role/${operatorRoleId}/permission`,
    {
      roleId: operatorRoleId,
      menuCheckStrictly: false,
      menuIds: [
        '900000000000000017',
        '900000000000000018',
        '900000000000000019',
        '900000000000000020',
        '900000000000000022',
        '900000000000000024',
        '900000000000000025'
      ]
    },
    '授予平台操作权限'
  )
  const { clientId, publicKey } = readPublicClientConfig()
  const password = encryptPassword(publicKey, env.E2E_MEMBER_PASSWORD!)
  const departments = (await requireData(adminUrl, admin, 'GET', '/system/dept/tree', undefined, '读取部门')) as Id[]
  const user = (await requireData(
    adminUrl,
    admin,
    'POST',
    '/system/user',
    {
      username: env.E2E_MEMBER_USERNAME,
      nickname: 'WI18项目成员',
      password,
      gender: 1,
      deptId: departments[0].id,
      roleIds: [operatorRoleId]
    },
    '创建用户'
  )) as Id
  const userId = String(user.id)
  const login = (await requireData(
    adminUrl,
    null,
    'POST',
    '/auth/login',
    {
      clientId,
      authType: 'ACCOUNT',
      username: env.E2E_MEMBER_USERNAME,
      password: encryptPassword(publicKey, env.E2E_MEMBER_PASSWORD!)
    },
    '普通用户登录'
  )) as { accessToken: string; tenantId?: string | number }
  const member: Session = { token: login.accessToken, tenantId: String(login.tenantId ?? '0') }
  const path = `/wdata/projects/${projectId}`
  const query = () =>
    apiCall(businessUrl, member, 'GET', `/wdata/datasources/${datasourceId}/schemas?projectId=${projectId}`)
  const changeStatus = (validFlag: '0' | '1') =>
    apiCall(businessUrl, member, 'PATCH', `/wdata/datasources/${datasourceId}/status`, { validFlag })
  expect((await query()).status).toBe(404)
  expect((await changeStatus('0')).status).toBe(404)
  await requireData(businessUrl, admin, 'POST', `${path}/members`, { userId }, '添加普通成员')
  expect((await query()).status).toBe(403)
  expect((await changeStatus('0')).status).toBe(403)
  const roles = (await requireData(businessUrl, admin, 'GET', `${path}/roles`, undefined, '读取项目角色')) as (Id & {
    code: string
  })[]
  const manager = roles.find(item => item.code === 'gly')
  if (!manager) throw new Error('未找到项目管理员角色')
  await requireData(
    businessUrl,
    admin,
    'PUT',
    `${path}/members/${userId}/roles`,
    { roleIds: [String(manager.id)] },
    '授予项目管理员角色'
  )
  const allowed = await query()
  expect(allowed.status).toBe(200)
  expect(allowed.envelope?.data).toEqual([database])
  expect((await changeStatus('0')).status).toBe(200)
  expect((await query()).status).toBe(404)
  expect((await changeStatus('1')).status).toBe(200)
  const restored = await query()
  expect(restored.status).toBe(200)
  expect(restored.envelope?.data).toEqual([database])
  await requireData(businessUrl, admin, 'DELETE', `${path}/members/${userId}`, undefined, '撤销项目成员资格')
  expect((await query()).status).toBe(404)
  expect((await changeStatus('0')).status).toBe(404)
  return { member, userId, readOnlyRoleId }
}

async function createDoris(page: Page) {
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  await form.getByLabel('数据源名称 *').fill(datasourceName)
  await form.getByLabel('数据源类型 *').selectOption('Doris')
  await expect(form.getByLabel('端口 *')).toHaveValue('9030')
  await form.getByLabel('主机地址 *').fill(env.WDATA_E2E_DORIS_HOST!)
  await form.getByLabel('端口 *').fill(env.WDATA_E2E_DORIS_PORT!)
  await form.getByLabel('账号 *').fill(env.WDATA_E2E_DORIS_USERNAME!)
  await form.getByLabel('数据库名 *').fill(database)
  await form.getByLabel('描述 *').fill('WI18 Doris 隔离连接')
  await form.getByRole('row').filter({ hasText: projectName }).getByRole('checkbox').check()
  await form.getByLabel('状态', { exact: true }).selectOption('1')
  await fillPasswordSafely(form.getByLabel('密码 *'), env.WDATA_E2E_DORIS_PASSWORD!)
  await form.getByRole('button', { name: '测试连接' }).click()
  await expect(form.getByText('连接测试通过')).toBeVisible()
  await form.getByRole('button', { name: '保存', exact: true }).click()
  await expect(form).toHaveCount(0)
}

async function verifyFilters(page: Page) {
  const pg = page.getByRole('row').filter({ hasText: pgName })
  const doris = page.getByRole('row').filter({ hasText: datasourceName })
  await expect(pg).toBeVisible()
  await expect(doris).toContainText('Doris')
  const type = page.getByLabel('筛选数据源类型')
  const name = page.getByLabel('数据源名称', { exact: true })
  await type.selectOption('PostgreSQL')
  await expect(pg).toBeVisible()
  await expect(doris).toHaveCount(0)
  await name.fill(datasourceName)
  await name.press('Enter')
  await expect(page.getByText('暂无数据连接')).toBeVisible()
  await type.selectOption('Doris')
  await expect(doris).toBeVisible()
  await expect(pg).toHaveCount(0)
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(name).toHaveValue('')
  await expect(type).toHaveValue('')
  await expect(pg).toBeVisible()
  await expect(doris).toBeVisible()
  return doris
}

async function checkColumns(page: Page, datasourceId: string, table: string, keys: Record<string, boolean | null>) {
  const metadata = page.getByRole('dialog', { name: '查看表结构' })
  const tables = metadata.locator('#metadata-table')
  const pending = page.waitForResponse(
    response => new URL(response.url()).pathname === `/api/wdata/datasources/${datasourceId}/columns`
  )
  await tables.selectOption(table)
  const response = await pending
  expect(response.status()).toBe(200)
  const body = (await response.json()) as { data: { name: string; primaryKey?: boolean | null }[] }
  expect(body.data.map(column => column.name)).toEqual(Object.keys(keys))
  for (const column of body.data) {
    expect(Object.hasOwn(column, 'primaryKey')).toBe(true)
    const expected = keys[column.name]
    expect(column.primaryKey).toBe(expected)
    await expect(metadata.getByRole('row').filter({ hasText: column.name }).getByRole('cell').nth(6)).toHaveText(
      expected === null ? '未知' : expected ? '是' : '否'
    )
  }
  await metadata.getByRole('button', { name: '关闭' }).click()
}

test.afterEach(async ({ page }, testInfo) => {
  await discardPageContentOnFailure(page, testInfo)
})

test('真实 Doris 连接、筛选、项目授权、表列和主键未知、表单停用与行内启停', async ({ page }) => {
  console.log('WI18_STEP=1')
  await loginViaUiAs(page, env.E2E_USERNAME!, env.E2E_PASSWORD!)
  const admin = await memberSession(page)
  console.log('WI18_STEP=2')
  const projectId = await prepare(admin)
  console.log('WI18_STEP=3')
  await createDoris(page)
  console.log('WI18_STEP=4')
  const row = await verifyFilters(page)
  const datasourceId = await row.locator('[data-field="id"]').innerText()
  await row.getByRole('button', { name: '表结构' }).click()
  const metadata = page.getByRole('dialog', { name: '查看表结构' })
  await metadata.getByLabel('项目', { exact: true }).selectOption(projectId)
  await expect(metadata.getByLabel('数据库', { exact: true })).toHaveValue(database)
  const tables = metadata.getByLabel('数据表', { exact: true })
  await expect(tables.locator('option[value=doris_orders]')).toHaveCount(1)
  await expect(tables.locator('option[value=doris_summary], option[value=doris_hidden]')).toHaveCount(0)
  await checkColumns(page, datasourceId, 'doris_orders', { doris_id: null, doris_tag: null })
  console.log('WI18_STEP=5')
  const pg = page.getByRole('row').filter({ hasText: pgName })
  const pgId = await pg.locator('[data-field="id"]').innerText()
  await pg.getByRole('button', { name: '表结构' }).click()
  await metadata.getByLabel('项目', { exact: true }).selectOption(projectId)
  await expect(metadata.getByLabel('Schema')).toHaveValue(env.WDATA_E2E_TARGET_SCHEMA!)
  await checkColumns(page, pgId, 'wd_e2e_orders', { id: true, order_name: false, amount: false })
  console.log('WI18_STEP=6')
  const { member, userId, readOnlyRoleId } = await verifyProjectScope(admin, projectId, datasourceId)
  console.log('WI18_STEP=7')
  await row.getByRole('button', { name: '编辑' }).click()
  const edit = page.getByRole('dialog', { name: '编辑数据连接' })
  await expect(edit.getByLabel('数据源类型 *')).toHaveValue('Doris')
  await expect(edit.getByLabel('数据源类型 *')).toBeDisabled()
  await expect(edit.getByLabel('数据库名 *')).toBeDisabled()
  await expect(edit.getByLabel('密码', { exact: true })).toHaveValue('')
  await edit.getByLabel('状态', { exact: true }).selectOption('0')
  await edit.getByRole('button', { name: '保存', exact: true }).click()
  const dorisToggle = row.getByRole('switch', { name: `${datasourceName}状态` })
  await expect(dorisToggle).not.toBeChecked()
  expect(
    (await apiCall(businessUrl, admin, 'GET', `/wdata/datasources/${datasourceId}/schemas?projectId=${projectId}`))
      .status
  ).toBe(404)

  console.log('WI47_STEP=8')
  const toggleInline = async (name: string, id: string, next: '0' | '1') => {
    const toggle = page.getByRole('switch', { name: `${name}状态` })
    await toggle.click()
    const pending = page.waitForResponse(
      response => response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${id}/status`)
    )
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: next === '1' ? '启用' : '停用', exact: true })
      .click()
    const res = await pending
    expect(res.request().postDataJSON()).toEqual({ validFlag: next })
    expect(res.status()).toBe(200)
    await expect(page.getByText(next === '1' ? '数据连接已启用' : '数据连接已停用').first()).toBeVisible()
    if (next === '1') await expect(toggle).toBeChecked()
    else await expect(toggle).not.toBeChecked()
  }

  await toggleInline(datasourceName, datasourceId, '1')
  expect(
    (await apiCall(businessUrl, admin, 'GET', `/wdata/datasources/${datasourceId}/schemas?projectId=${projectId}`))
      .status
  ).toBe(200)
  await toggleInline(datasourceName, datasourceId, '0')
  expect(
    (await apiCall(businessUrl, admin, 'GET', `/wdata/datasources/${datasourceId}/schemas?projectId=${projectId}`))
      .status
  ).toBe(404)
  await toggleInline(datasourceName, datasourceId, '1')

  await toggleInline(pgName, pgId, '0')
  await toggleInline(pgName, pgId, '1')

  console.log('WI47_STEP=9')
  const badDoris = (await requireData(
    businessUrl,
    admin,
    'POST',
    '/wdata/datasources',
    {
      datasourceName: badDorisName,
      datasourceType: 'Doris',
      ip: env.WDATA_E2E_DORIS_HOST,
      port: Number(env.WDATA_E2E_DORIS_PORT),
      database,
      schema: database,
      username: 'wi47_bad_doris_user',
      password: randomBytes(12).toString('hex'),
      sslMode: 'disable',
      description: 'WI47 口令错误 Doris 数据源',
      remark: '',
      validFlag: '0',
      projectIds: []
    },
    '创建口令错误 Doris 数据源'
  )) as Id
  const badDorisId = String(badDoris.id)
  expect(
    (
      await apiCall(businessUrl, member, 'PATCH', `/wdata/datasources/${badDorisId}/status`, {
        validFlag: '1'
      })
    ).status
  ).toBe(403)

  await page.reload()
  const badToggle = page.getByRole('switch', { name: `${badDorisName}状态` })
  await expect(badToggle).not.toBeChecked()
  await badToggle.click()
  const failedEnable = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${badDorisId}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  expect((await failedEnable).status()).toBe(502)
  const alert = page.getByRole('alertdialog')
  await expect(alert).toBeVisible()
  await expect(alert.getByText('数据连接', { exact: true })).toBeVisible()
  await expect(alert.getByText('数据连接启动失败，请查看数据库连接信息', { exact: true })).toBeVisible()
  await alert.getByRole('button', { name: '确定', exact: true }).click()
  await expect(alert).toHaveCount(0)
  await expect(badToggle).not.toBeChecked()
  const badRecord = (await requireData(
    businessUrl,
    admin,
    'GET',
    `/wdata/datasources/${badDorisId}`,
    undefined,
    '读取口令错误 Doris 数据源'
  )) as { validFlag: string }
  expect(badRecord.validFlag).toBe('0')

  console.log('WI47_STEP=10')
  const downgrade = await apiCall(adminUrl, admin, 'PATCH', `/system/user/${userId}/role`, {
    roleIds: [readOnlyRoleId]
  })
  expect(downgrade.status).toBe(200)
  await page.context().clearCookies()
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await loginViaUiAs(page, env.E2E_MEMBER_USERNAME!, env.E2E_MEMBER_PASSWORD!)
  await page.goto('/asset/datasource')
  for (const name of [pgName, datasourceName]) {
    const toggle = page.getByRole('switch', { name: `${name}状态` })
    await expect(toggle).toBeVisible()
    await expect(toggle).toBeDisabled()
    await toggle.click({ force: true })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  }
})
