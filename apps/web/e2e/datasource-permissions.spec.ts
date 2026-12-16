import { randomBytes } from 'node:crypto'

import { expect, test as base, type BrowserContext, type Page, type Response } from '@playwright/test'

import {
  apiCall,
  encryptPassword,
  loginViaUiAs,
  memberSession,
  readPublicClientConfig,
  requireData,
  type Session
} from './member-api'
import { discardPageContentOnFailure, fillPasswordSafely, responseFailure } from './safe-diagnostics'
import { sidebar } from './selectors'

// 一个普通成员会话贯穿全部用例，以验证登录后撤权立即生效。
const test = base.extend<{ page: Page }, { sharedPage: Page }>({
  sharedPage: [
    async ({ browser }, use) => {
      const context = await browser.newContext({
        baseURL: 'http://localhost:5173',
        viewport: { width: 1440, height: 900 }
      })
      const page = await context.newPage()
      await use(page)
      await context.close()
    },
    { scope: 'worker' }
  ],
  page: async ({ sharedPage }, use) => {
    await use(sharedPage)
  }
})
test.describe.configure({ mode: 'serial' })

/*
 * WI19 / WI47 / WI48 / WI49 / WI50 / WI51 / WI15：普通成员经真实后端使用数据源的浏览器全流程（26 条，串行、状态前后衔接）。
 * 必须经仓库根的 scripts/isolated-stack.sh 或 scripts/isolated-doris-stack.sh 运行：
 * 它拉起隔离 Admin（18100）与业务服务（8100），并导出本文件需要的全部环境变量。
 * 准备与清理只经接口、以管理员身份进行；用例不打印令牌、口令与主密钥。
 */

const ADMIN_URL = process.env.WDATA_ADMIN_URL
const BUSINESS_URL = process.env.WDATA_BUSINESS_URL
const MEMBER_USERNAME = process.env.E2E_MEMBER_USERNAME
const MEMBER_PASSWORD = process.env.E2E_MEMBER_PASSWORD
const MEMBER_NICKNAME = 'wi19权限套件成员'
const MEMBER_SYNTHETIC_PHONE = '13900008848'
const MEMBER_MASKED_PHONE = '139****8848'

const PREFIX = 'wi19_e2e_'
// ContiNew 覆盖层菜单种子：…017 数据资产目录、…018 数据连接，…019 list、…020 query、
// …021 add、…022 edit、…024 test、…025 assign；…001 基础管理、…002 项目管理、…003 att:project:list、
// …004 att:project:query。不给 …023 remove（删除）。
const ROLE_A_MENUS = [
  '900000000000000017',
  '900000000000000018',
  '900000000000000019',
  '900000000000000020',
  '900000000000000021',
  '900000000000000022',
  '900000000000000024',
  '900000000000000025',
  '900000000000000001',
  '900000000000000002',
  '900000000000000003',
  '900000000000000004'
]
const ROLE_B_MENUS = ['900000000000000017', '900000000000000018', '900000000000000019', '900000000000000020']

interface AdminSession extends Session {
  userId: string
}

interface DataSourceRecord {
  id: string
  datasourceName: string
  datasourceType: string
  ip: string
  port: number
  database: string
  schema: string
  username: string
  sslMode: string
  description: string | null
  remark: string | null
  validFlag: string
  projectIds: string[]
  hasPassword: boolean
  createTime: string
  updateTime: string
}

const state = {
  admin: null as AdminSession | null,
  roleA: '',
  roleB: '',
  memberId: '',
  p1: '',
  p1Name: 'wi19_p1',
  p2: '',
  p2Name: 'wi19_p2',
  p3: '',
  p3Name: 'wi19_p3',
  r1: '',
  dtId: '',
  dtName: `${PREFIX}dt`,
  duId: '',
  duName: `${PREFIX}du`,
  duDesc: 'wi19 权限套件他人数据源',
  m1Id: '',
  m1Name: `${PREFIX}m1`,
  m1Renamed: `${PREFIX}m1r`
}

async function adminLogin(): Promise<AdminSession> {
  const { clientId, publicKey } = readPublicClientConfig()
  const res = await apiCall(ADMIN_URL!, null, 'POST', '/auth/login', {
    clientId,
    authType: 'ACCOUNT',
    username: process.env.E2E_USERNAME!,
    password: encryptPassword(publicKey, process.env.E2E_PASSWORD!)
  })
  const data = res.envelope?.data as { accessToken?: string; tenantId?: number | string } | undefined
  if (res.status !== 200 || res.envelope?.success !== true || typeof data?.accessToken !== 'string') {
    throw responseFailure('管理员登录失败', res.status)
  }
  const session: AdminSession = {
    token: data.accessToken,
    tenantId: data.tenantId == null ? '0' : String(data.tenantId),
    userId: ''
  }
  const me = await requireData(ADMIN_URL!, session, 'GET', '/wdata-identity/me', undefined, '读取当前用户')
  session.userId = String((me as { id: number | string }).id)
  return session
}

async function createPlatformRole(admin: AdminSession, name: string, code: string, menuIds: string[]): Promise<string> {
  const created = await requireData(
    ADMIN_URL!,
    admin,
    'POST',
    '/system/role',
    { name, code, sort: 90, description: 'WI19 权限套件', dataScope: 1 },
    `创建平台角色 ${name}`
  )
  const id = String((created as { id: number | string }).id)
  if (code === 'wi19_ds_operator') state.roleA = id
  else state.roleB = id
  await requireData(
    ADMIN_URL!,
    admin,
    'PUT',
    `/system/role/${id}/permission`,
    { roleId: id, menuIds, menuCheckStrictly: false },
    `授予角色 ${name} 菜单`
  )
  return id
}

async function createMemberUser(
  admin: AdminSession,
  username: string,
  password: string,
  roleIds: string[]
): Promise<string> {
  const { publicKey } = readPublicClientConfig()
  const tree = await requireData(ADMIN_URL!, admin, 'GET', '/system/dept/tree', undefined, '读取部门树')
  const first = (tree as Array<{ id: number | string } | undefined>)[0]
  if (!first) throw new Error('部门树为空，无法确定普通成员的所属部门')
  const created = await requireData(
    ADMIN_URL!,
    admin,
    'POST',
    '/system/user',
    {
      username,
      nickname: MEMBER_NICKNAME,
      phone: MEMBER_SYNTHETIC_PHONE,
      password: encryptPassword(publicKey, password),
      gender: 1,
      deptId: first.id,
      roleIds
    },
    '创建普通成员'
  )
  return String((created as { id: number | string }).id)
}

async function createProject(admin: AdminSession, name: string, managerId = admin.userId): Promise<string> {
  const data = await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    '/wdata/projects',
    { name, managerId, description: 'WI19 权限套件项目', validFlag: '1', remark: null },
    `创建项目 ${name}`
  )
  return String((data as { id: number | string }).id)
}

function datasourceInput(overrides: Partial<Record<string, unknown>>): Record<string, unknown> {
  return {
    datasourceType: 'PostgreSQL',
    ip: process.env.WDATA_E2E_TARGET_HOST ?? '127.0.0.1',
    port: Number(process.env.WDATA_E2E_TARGET_PORT ?? 0),
    database: process.env.WDATA_E2E_TARGET_DATABASE ?? '',
    schema: process.env.WDATA_E2E_TARGET_SCHEMA ?? 'public',
    username: process.env.WDATA_E2E_TARGET_USERNAME ?? '',
    sslMode: 'disable',
    description: 'WI19 权限套件',
    remark: '',
    ...overrides
  }
}

test.beforeAll(async () => {
  const missing = [
    'WDATA_ADMIN_URL',
    'WDATA_BUSINESS_URL',
    'E2E_USERNAME',
    'E2E_PASSWORD',
    'E2E_MEMBER_USERNAME',
    'E2E_MEMBER_PASSWORD'
  ].filter(name => !process.env[name])
  if (missing.length > 0) {
    throw new Error(
      `缺少环境变量 ${missing.join('、')}。本套件必须在仓库根经 scripts/isolated-stack.sh 运行：` +
        '它会拉起隔离 Admin 与业务服务并导出这些变量。'
    )
  }

  const admin = await adminLogin()
  state.admin = admin
  state.roleA = await createPlatformRole(admin, '数据源操作员', 'wi19_ds_operator', ROLE_A_MENUS)
  state.roleB = await createPlatformRole(admin, '数据源只读', 'wi19_ds_reader', ROLE_B_MENUS)
  state.memberId = await createMemberUser(admin, MEMBER_USERNAME!, MEMBER_PASSWORD!, [state.roleA])

  state.p1 = await createProject(admin, state.p1Name, admin.userId)
  // P2 以普通成员 M 为负责人创建，服务端自动将 M 加入成员并授予系统项目管理员角色 gly，
  // 同时使 P1（管理员负责）与 P2（M 负责）拥有不同负责人，便于验证按负责人筛选。
  state.p2 = await createProject(admin, state.p2Name, state.memberId)
  state.p3 = await createProject(admin, state.p3Name, admin.userId)

  // P1：M 是成员、任自定义角色 R1（只有查询）。P2：M 已作为负责人任系统项目管理员角色 gly。
  await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    `/wdata/projects/${state.p1}/members`,
    { userId: state.memberId },
    'P1 添加成员'
  )
  const r1 = await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    `/wdata/projects/${state.p1}/roles`,
    {
      name: 'wi19_reader',
      code: 'wi19_reader',
      sort: 1,
      status: '0',
      description: 'WI19 权限套件只读项目角色',
      permissions: ['att:project:query', 'da:dataSource:query']
    },
    'P1 创建项目角色 R1'
  )
  state.r1 = String((r1 as { id: number | string }).id)
  await requireData(
    BUSINESS_URL!,
    admin,
    'PUT',
    `/wdata/projects/${state.p1}/members/${state.memberId}/roles`,
    { roleIds: [state.r1] },
    'P1 给成员派角色 R1'
  )

  // D_t：启用、指向目标库（口令正确，服务端启用时会真实连接），分配 P1 与 P3。
  const dt = await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    '/wdata/datasources',
    datasourceInput({
      datasourceName: state.dtName,
      password: process.env.WDATA_E2E_TARGET_PASSWORD,
      description: 'WI19 权限套件目标库数据源',
      validFlag: '1',
      projectIds: [state.p1, state.p3]
    }),
    '创建数据源 D_t'
  )
  state.dtId = String((dt as { id: number | string }).id)
  // D_u：停用、不分配，由管理员创建（M 不是创建者）。
  const du = await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    '/wdata/datasources',
    datasourceInput({
      datasourceName: state.duName,
      username: 'wi19_du',
      password: randomBytes(12).toString('hex'),
      description: state.duDesc,
      validFlag: '0',
      projectIds: []
    }),
    '创建数据源 D_u'
  )
  state.duId = String((du as { id: number | string }).id)
})

async function cleanupViaApi(): Promise<void> {
  const admin = state.admin
  const leftovers: string[] = []
  const remove = async (base: string, path: string, label: string, body?: unknown, allow404 = false) => {
    try {
      const res = await apiCall(base, admin!, 'DELETE', path, body)
      if (!(allow404 && res.status === 404) && (res.status !== 200 || res.envelope?.success !== true)) {
        leftovers.push(`${label}失败：HTTP ${res.status}`)
      }
    } catch {
      leftovers.push(`${label}请求异常`)
    }
  }
  if (admin) {
    // 先按前缀解除关联再删除测试里出现的数据源（含用例 3、10 经界面新建的）。
    try {
      const list = await apiCall(
        BUSINESS_URL!,
        admin,
        'GET',
        `/wdata/datasources?page=1&size=100&name=${encodeURIComponent(PREFIX)}`
      )
      const data = list.envelope?.data as { list?: DataSourceRecord[]; total?: number } | undefined
      if (list.status !== 200 || list.envelope?.success !== true || !Array.isArray(data?.list)) {
        throw responseFailure('数据源列表失败', list.status)
      }
      if (typeof data.total !== 'number' || data.total > data.list.length) {
        throw new Error('数据源列表不完整，无法确认全部待清理数据')
      }
      const rows = data.list
      for (const row of rows.filter(item => item.datasourceName.startsWith(PREFIX))) {
        try {
          const detail = await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${row.id}`)
          const cur = detail.envelope?.data as DataSourceRecord | undefined
          if (detail.status === 200 && detail.envelope?.success === true && cur) {
            const release = await apiCall(BUSINESS_URL!, admin, 'PUT', `/wdata/datasources/${row.id}`, {
              datasourceName: cur.datasourceName,
              datasourceType: cur.datasourceType,
              ip: cur.ip,
              port: cur.port,
              database: cur.database,
              schema: cur.schema,
              username: cur.username,
              password: null,
              sslMode: cur.sslMode,
              description: cur.description ?? '',
              remark: cur.remark ?? '',
              validFlag: cur.validFlag,
              projectIds: []
            })
            if (release.status !== 200 || release.envelope?.success !== true)
              leftovers.push(`数据源解除关联返回 HTTP ${release.status}`)
          } else {
            leftovers.push(`数据源详情读取失败：HTTP ${detail.status}`)
          }
          const del = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${row.id}`)
          if (del.status !== 200 || del.envelope?.success !== true) leftovers.push(`数据源删除返回 HTTP ${del.status}`)
        } catch {
          leftovers.push('数据源清理异常')
        }
      }
      const remaining = await apiCall(
        BUSINESS_URL!,
        admin,
        'GET',
        `/wdata/datasources?page=1&size=100&name=${encodeURIComponent(PREFIX)}`
      )
      const remainingData = remaining.envelope?.data as { list?: DataSourceRecord[]; total?: number } | undefined
      if (remaining.status !== 200 || remaining.envelope?.success !== true || !Array.isArray(remainingData?.list)) {
        leftovers.push('清理后数据源列表读取失败，无法确认残留')
      } else if (typeof remainingData.total !== 'number' || remainingData.total > remainingData.list.length) {
        leftovers.push('清理后数据源列表不完整，无法确认残留')
      } else if (remainingData.list.some(item => item.datasourceName.startsWith(PREFIX))) {
        leftovers.push('清理后仍有测试前缀数据源')
      }
    } catch {
      leftovers.push('按前缀清理数据源异常或列表不完整')
    }
    // P2 的负责人就是成员 M，删除 P2 时服务端会一并清理其负责人成员记录，无需单独移除成员。
    if (state.p1 && state.memberId) {
      await remove(
        BUSINESS_URL!,
        `/wdata/projects/${state.p1}/members/${state.memberId}`,
        `项目 ${state.p1} 成员移除`,
        undefined,
        true
      )
    }
    if (state.p1 && state.r1) {
      await remove(BUSINESS_URL!, `/wdata/projects/${state.p1}/roles/${state.r1}`, '项目角色 R1 删除', undefined, true)
    }
    for (const [name, projectId] of [
      ['P1', state.p1],
      ['P2', state.p2],
      ['P3', state.p3]
    ] as const) {
      if (!projectId) continue
      await remove(BUSINESS_URL!, `/wdata/projects/${projectId}`, `项目 ${name}（${projectId}）删除`)
    }
    if (state.memberId) {
      await remove(ADMIN_URL!, '/system/user', '用户 M 删除', { ids: [state.memberId] })
    }
    const platformRoles = [state.roleA, state.roleB].filter(Boolean)
    if (platformRoles.length > 0) {
      await remove(ADMIN_URL!, '/system/role', '平台角色 A/B 删除', { ids: platformRoles })
    }
  } else {
    leftovers.push('管理员会话不可用，接口清理无法进行')
  }
  if (leftovers.length > 0) throw new Error(`清理失败或有残留：${leftovers.join('；')}`)
  else console.log('清理完成（数据源、成员、项目角色、项目、用户与平台角色均已删除）')
}

test.afterAll(async ({ sharedPage }) => {
  try {
    await cleanupViaApi()
  } finally {
    // 清理失败时同样不让页面内容落盘，见下方 afterEach 的说明。
    await sharedPage.close().catch(() => {})
  }
})

// 失败时不让页面内容落盘：Playwright 会把页面的可访问性快照写进 test-results/<用例>/error-context.md，
// 其中有密码框的值与服务端消息。该处理须放在 afterEach（原因见 discardPageContentOnFailure）。
test.afterEach(async ({ page }, testInfo) => {
  await discardPageContentOnFailure(page, testInfo)
})

test('1 登录与菜单：普通成员只看到数据资产与基础管理', async ({ page }) => {
  await loginViaUiAs(page, MEMBER_USERNAME!, MEMBER_PASSWORD!)
  const sb = sidebar(page)
  await expect(sb.getByText('数据资产', { exact: true })).toBeVisible()
  await expect(sb.getByText('数据连接', { exact: true })).toBeVisible()
  await expect(sb.getByText('基础管理', { exact: true })).toBeVisible()
  await expect(sb.getByText('项目管理', { exact: true })).toBeVisible()
  await expect(sb.getByText('系统管理', { exact: true })).toHaveCount(0)
})

test('2 列表与按钮：有测试连接、详情、表结构、编辑，没有删除，行内状态开关可见', async ({ page }) => {
  await page.goto('/asset/datasource')
  const rowDt = page.getByRole('row').filter({ hasText: state.dtName })
  await expect(rowDt).toBeVisible()
  await expect(rowDt.locator('[data-field="id"]')).toHaveText(state.dtId)
  await expect(rowDt.getByRole('checkbox', { name: `选择 ${state.dtName}` })).toBeVisible()
  for (const name of ['测试连接', '详情', '表结构', '编辑']) {
    await expect(rowDt.getByRole('button', { name })).toBeVisible()
  }
  await expect(rowDt.getByRole('button', { name: '删除' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '新增数据连接' })).toBeVisible()
  const toggleDt = rowDt.getByRole('switch', { name: `${state.dtName}状态` })
  await expect(toggleDt).toBeVisible()
  await expect(toggleDt).toBeChecked()
  const rowDu = page.getByRole('row').filter({ hasText: state.duName })
  await expect(rowDu).toBeVisible()
  await expect(rowDu.locator('[data-field="id"]')).toHaveText(state.duId)
  const toggleDu = rowDu.getByRole('switch', { name: `${state.duName}状态` })
  await expect(toggleDu).toBeVisible()
  await expect(toggleDu).not.toBeChecked()
})

test('3 新增：自动测试失败后只能停用保存', async ({ page }) => {
  await page.goto('/asset/datasource')
  await page.getByRole('button', { name: '新增数据连接' }).click()
  await page.getByLabel('数据源名称 *').fill(state.m1Name)
  await page.getByLabel('主机地址 *').fill(process.env.WDATA_E2E_TARGET_HOST!)
  await page.getByLabel('端口 *').fill(process.env.WDATA_E2E_TARGET_PORT!)
  await page.getByLabel('账号 *').fill(process.env.WDATA_E2E_TARGET_USERNAME!)
  // 主机与端口在允许名单里，只有口令是错的：自动测试会真实连接并失败。
  await page.getByLabel('密码 *').fill('wi19-wrong-password')
  await page.getByLabel('数据库名 *').fill(process.env.WDATA_E2E_TARGET_DATABASE!)
  // 使用不同的 Schema 避免与 D_t 的连接唯一键重复；连接失败由错误口令触发。
  await page.getByLabel('Schema *').fill('wi19_member')
  await page.getByLabel('描述 *').fill('权限套件用例三新建')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toContainText('连接测试未通过')
  await page.getByRole('button', { name: '停用并保存' }).click()
  await expect(page.getByText('数据连接已创建')).toBeVisible()
  const row = page.getByRole('row').filter({ hasText: state.m1Name })
  await expect(row).toBeVisible()
  const toggleM1 = row.getByRole('switch', { name: `${state.m1Name}状态` })
  await expect(toggleM1).toBeVisible()
  await expect(toggleM1).not.toBeChecked()
  const list = await apiCall(
    BUSINESS_URL!,
    state.admin!,
    'GET',
    `/wdata/datasources?page=1&size=20&name=${encodeURIComponent(state.m1Name)}`
  )
  const found = ((list.envelope?.data as { list: DataSourceRecord[] } | undefined)?.list ?? []).find(
    item => item.datasourceName === state.m1Name
  )
  if (!found) throw new Error(`用例三新建的数据源 ${state.m1Name} 未在列表接口中找到`)
  state.m1Id = found.id
  await expect.poll(() => state.m1Id, { message: '编号为空' }).not.toBe('')
})

test('4 候选项目表格与筛选：P2 可选、P1 禁用、P3 不出现，展示负责人与脱敏联系方式并支持按名称与负责人筛选', async ({
  page
}) => {
  await page.goto('/asset/datasource')
  const member = await memberSession(page)
  const lookupRes = await apiCall(
    ADMIN_URL!,
    member,
    'GET',
    `/wdata-identity/users/lookup?ids=${encodeURIComponent(`${state.memberId},${state.admin!.userId}`)}`
  )
  expect(lookupRes.status).toBe(200)
  const people =
    (lookupRes.envelope?.data as
      | Array<{ id: string; username: string; nickname: string; phone: string | null }>
      | undefined) ?? []
  const memberPerson = people.find(item => String(item.id) === state.memberId)
  const adminPerson = people.find(item => String(item.id) === state.admin!.userId)
  expect(memberPerson?.nickname).toBe(MEMBER_NICKNAME)
  expect(memberPerson?.phone).toBe(MEMBER_MASKED_PHONE)
  expect(adminPerson).toBeDefined()
  const p2ExpectedManager = memberPerson!.nickname || memberPerson!.username
  const p2ExpectedContact = memberPerson!.phone || '—'
  const p1ExpectedManager = adminPerson!.nickname || adminPerson!.username
  const p1ExpectedContact = adminPerson!.phone || '—'

  await page.getByRole('button', { name: '新增数据连接' }).click()
  const form = page.getByRole('dialog', { name: '新增数据连接' })
  const p2Box = form.getByRole('checkbox', { name: `选择项目 ${state.p2Name}`, exact: true })
  const p1Box = form.getByRole('checkbox', { name: `选择项目 ${state.p1Name}`, exact: true })
  await expect(p2Box).toBeEnabled()
  await expect(p1Box).toBeDisabled()
  await expect(form.getByRole('row').filter({ hasText: state.p3Name })).toHaveCount(0)

  // 直接断言候选表格的编号、项目名称、负责人与联系方式四列（取值来自真实人员目录）
  const p2Row = form.getByRole('row').filter({ hasText: state.p2Name })
  await expect(p2Row.getByRole('cell').nth(1)).toHaveText(state.p2)
  await expect(p2Row.getByRole('cell').nth(2)).toHaveText(state.p2Name)
  await expect(p2Row.getByRole('cell').nth(3)).toHaveText(p2ExpectedManager)
  await expect(p2Row.getByRole('cell').nth(4)).toHaveText(p2ExpectedContact)

  const p1Row = form.getByRole('row').filter({ hasText: state.p1Name })
  await expect(p1Row.getByRole('cell').nth(1)).toHaveText(state.p1)
  await expect(p1Row.getByRole('cell').nth(2)).toHaveText(state.p1Name)
  await expect(p1Row.getByRole('cell').nth(3)).toHaveText(p1ExpectedManager)
  await expect(p1Row.getByRole('cell').nth(4)).toHaveText(p1ExpectedContact)

  // 界面按名称搜索 P3 应无结果
  await form.getByLabel('项目名称', { exact: true }).fill(state.p3Name)
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(form.getByText('暂无可选项目', { exact: true })).toBeVisible()
  await expect(form.getByRole('row').filter({ hasText: state.p3Name })).toHaveCount(0)

  // 重置恢复 P1 与 P2，再按负责人（普通成员 M）筛选仅见 P2
  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(p1Box).toBeVisible()
  await expect(p2Box).toBeVisible()

  await form.getByRole('button', { name: '选择负责人', exact: true }).click()
  await page.getByLabel('搜索用户', { exact: true }).fill(MEMBER_NICKNAME)
  await page.getByRole('button', { name: new RegExp(MEMBER_NICKNAME) }).click()
  await form.getByRole('button', { name: '查询', exact: true }).click()
  await expect(p2Box).toBeVisible()
  await expect(form.getByRole('row').filter({ hasText: state.p1Name })).toHaveCount(0)
  await expect(form.getByRole('row').filter({ hasText: state.p3Name })).toHaveCount(0)

  await form.getByRole('button', { name: '重置', exact: true }).click()
  await expect(p1Box).toBeVisible()
  await expect(p2Box).toBeVisible()
  await form.getByRole('button', { name: '取消', exact: true }).click()

  // 接口验证当前项目列表按名称与负责人筛选，P3 始终不出现
  const byNameP2 = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/projects/current?page=1&size=10&name=${encodeURIComponent(state.p2Name)}`
  )
  expect(byNameP2.status).toBe(200)
  const p2Items = (byNameP2.envelope?.data as { list?: Array<{ id: string }> } | undefined)?.list ?? []
  expect(p2Items.map(item => item.id)).toEqual([state.p2])

  const byNameP3 = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/projects/current?page=1&size=10&name=${encodeURIComponent(state.p3Name)}`
  )
  expect(byNameP3.status).toBe(200)
  const p3Items = (byNameP3.envelope?.data as { list?: Array<{ id: string }> } | undefined)?.list ?? []
  expect(p3Items).toHaveLength(0)

  const byMemberManager = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/projects/current?page=1&size=10&managerId=${encodeURIComponent(state.memberId)}`
  )
  expect(byMemberManager.status).toBe(200)
  const memberManagerItems =
    (byMemberManager.envelope?.data as { list?: Array<{ id: string }> } | undefined)?.list ?? []
  expect(memberManagerItems.map(item => item.id)).toEqual([state.p2])

  const byAdminManager = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/projects/current?page=1&size=10&managerId=${encodeURIComponent(state.admin!.userId)}`
  )
  expect(byAdminManager.status).toBe(200)
  const adminManagerItems = (byAdminManager.envelope?.data as { list?: Array<{ id: string }> } | undefined)?.list ?? []
  expect(adminManagerItems.map(item => item.id)).toEqual([state.p1])
})

test('5 分配与解除：编辑时经候选表格分配到 P2 再从已选项目解除', async ({ page }) => {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: state.m1Name })
  await expect(row).toBeVisible()

  await row.getByRole('button', { name: '编辑' }).click()
  const editForm = page.getByRole('dialog', { name: '编辑数据连接' })
  await editForm.getByRole('checkbox', { name: `选择项目 ${state.p2Name}`, exact: true }).check()
  await editForm.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('数据连接已更新')).toBeVisible()

  await row.getByRole('button', { name: '详情' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(state.p2Name)).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()

  await row.getByRole('button', { name: '编辑' }).click()
  const removeForm = page.getByRole('dialog', { name: '编辑数据连接' })
  await removeForm.getByRole('button', { name: `移除 ${state.p2Name}`, exact: true }).click()
  const removalResponse = page.waitForResponse(
    response => response.request().method() === 'PUT' && response.url().includes(`/wdata/datasources/${state.m1Id}`)
  )
  await removeForm.getByRole('button', { name: '保存', exact: true }).click()
  const removal = await removalResponse
  expect(removal.request().postDataJSON().projectIds).toEqual([])
  expect(removal.status()).toBe(200)
  await expect(page.getByRole('dialog', { name: '编辑数据连接' })).toHaveCount(0)
  const postRemoval = await apiCall(BUSINESS_URL!, await memberSession(page), 'GET', `/wdata/datasources/${state.m1Id}`)
  expect(postRemoval.status).toBe(200)
  const remainingProjects = (postRemoval.envelope?.data as DataSourceRecord | undefined)?.projectIds
  expect(Array.isArray(remainingProjects) && remainingProjects.length === 0).toBe(true)

  await row.getByRole('button', { name: '详情' }).click()
  await expect(page.getByRole('dialog').getByText('未分配')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()
})

test('6 越权分配：界面对 P1 禁用，直接调用返回 403', async ({ page }) => {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: state.m1Name })
  await row.getByRole('button', { name: '编辑' }).click()
  const editForm = page.getByRole('dialog', { name: '编辑数据连接' })
  await expect(editForm.getByRole('checkbox', { name: `选择项目 ${state.p1Name}`, exact: true })).toBeDisabled()
  await editForm.getByRole('button', { name: '取消', exact: true }).click()

  const member = await memberSession(page)
  const detail = await apiCall(BUSINESS_URL!, member, 'GET', `/wdata/datasources/${state.m1Id}`)
  expect(detail.status).toBe(200)
  const cur = detail.envelope?.data as DataSourceRecord
  const res = await apiCall(BUSINESS_URL!, member, 'PUT', `/wdata/datasources/${state.m1Id}`, {
    datasourceName: cur.datasourceName,
    datasourceType: cur.datasourceType,
    ip: cur.ip,
    port: cur.port,
    database: cur.database,
    schema: cur.schema,
    username: cur.username,
    password: null,
    sslMode: cur.sslMode,
    description: cur.description ?? '',
    remark: cur.remark ?? '',
    validFlag: cur.validFlag,
    projectIds: [state.p1]
  })
  expect(res.status).toBe(403)
})

test('7 元数据发现的项目范围：下拉只有 P1，按 P3 直接调用返回 404', async ({ page }) => {
  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: state.dtName }).getByRole('button', { name: '表结构' }).click()
  const projectSelect = page.getByLabel('项目', { exact: true })
  await expect(projectSelect.locator('option').filter({ hasText: state.p1Name })).toHaveCount(1)
  await expect(projectSelect.locator('option').filter({ hasText: state.p2Name })).toHaveCount(0)
  await expect(projectSelect.locator('option').filter({ hasText: state.p3Name })).toHaveCount(0)
  await projectSelect.selectOption({ label: state.p1Name })
  await expect(page.getByLabel('Schema')).toHaveValue(process.env.WDATA_E2E_TARGET_SCHEMA!)
  const tableSelect = page.getByLabel('数据表或视图')
  await expect(tableSelect.locator('option').filter({ hasText: 'wd_e2e_orders' })).toHaveCount(1)
  await expect(tableSelect.locator('option').filter({ hasText: 'wd_e2e_customers' })).toHaveCount(1)
  await tableSelect.selectOption('wd_e2e_orders')
  await expect(page.getByRole('row').filter({ hasText: 'order_name' })).toBeVisible()

  const member = await memberSession(page)
  const res = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/datasources/${state.dtId}/schemas?projectId=${state.p3}`
  )
  expect(res.status).toBe(404)
})

test('8 行内停用越权：只有查询角色时停用 D_t 返回 403 并回拨', async ({ page }) => {
  await page.goto('/asset/datasource')
  const toggleDt = page.getByRole('switch', { name: `${state.dtName}状态` })
  await expect(toggleDt).toBeChecked()
  await toggleDt.click()
  const rejected = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${state.dtId}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  expect((await rejected).status()).toBe(403)
  await expect(page.getByText('没有项目操作权限')).toBeVisible()
  await expect(toggleDt).toBeChecked()

  const member = await memberSession(page)
  const direct = await apiCall(BUSINESS_URL!, member, 'PATCH', `/wdata/datasources/${state.dtId}/status`, {
    validFlag: '0'
  })
  expect(direct.status).toBe(403)
})

test('9 撤销项目授权即时生效：移出 P1 后下拉不再可选，直接调用返回 404', async ({ page }) => {
  const removed = await apiCall(
    BUSINESS_URL!,
    state.admin!,
    'DELETE',
    `/wdata/projects/${state.p1}/members/${state.memberId}`
  )
  expect(removed.status).toBe(200)

  await page.goto('/asset/datasource')
  await page.getByRole('row').filter({ hasText: state.dtName }).getByRole('button', { name: '表结构' }).click()
  const projectSelect = page.getByLabel('项目', { exact: true })
  await expect(projectSelect.locator('option').filter({ hasText: state.p1Name })).toHaveCount(0)

  const member = await memberSession(page)
  const res = await apiCall(
    BUSINESS_URL!,
    member,
    'GET',
    `/wdata/datasources/${state.dtId}/schemas?projectId=${state.p1}`
  )
  expect(res.status).toBe(404)
  const statusRes = await apiCall(BUSINESS_URL!, member, 'PATCH', `/wdata/datasources/${state.dtId}/status`, {
    validFlag: '0'
  })
  expect(statusRes.status).toBe(404)
})

test('10 他人未分配的数据源：编辑保存被拒（403），详情仍是原值', async ({ page }) => {
  await page.goto('/asset/datasource')
  const rowDu = page.getByRole('row').filter({ hasText: state.duName })
  await expect(rowDu).toBeVisible()
  await rowDu.getByRole('button', { name: '编辑' }).click()
  // 不改任何连接属性（停用、无分配），保存应由服务端按归属规则拒绝。
  const rejectedSave = page.waitForResponse(
    response => response.request().method() === 'PUT' && response.url().includes(`/wdata/datasources/${state.duId}`)
  )
  await page.getByRole('button', { name: '保存', exact: true }).click()
  expect((await rejectedSave).status()).toBe(403)
  await expect(page.getByText('未分配的数据源仅允许创建者管理')).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()

  await rowDu.getByRole('button', { name: '详情' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(state.duDesc)).toBeVisible()
  await expect(dialog.getByText('未分配', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '关闭' }).click()
})

test('11 他人未分配的数据源：行内启用返回 403 并回拨，直接停用同样 403', async ({ page }) => {
  await page.goto('/asset/datasource')
  const toggleDu = page.getByRole('switch', { name: `${state.duName}状态` })
  await expect(toggleDu).not.toBeChecked()
  await toggleDu.click()
  const rejected = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${state.duId}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  expect((await rejected).status()).toBe(403)
  await expect(page.getByText('未分配的数据源仅允许创建者管理')).toBeVisible()
  await expect(toggleDu).not.toBeChecked()

  const member = await memberSession(page)
  const directDisable = await apiCall(BUSINESS_URL!, member, 'PATCH', `/wdata/datasources/${state.duId}/status`, {
    validFlag: '0'
  })
  expect(directDisable.status).toBe(403)
})

test('12 自己未分配的数据源：改名保存成功', async ({ page }) => {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: state.m1Name })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '编辑' }).click()
  await page.getByLabel('数据源名称 *').fill(state.m1Renamed)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('数据连接已更新')).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: state.m1Renamed })).toBeVisible()
})

test('13 口令错误的数据源：行内启用弹出警告框并回拨，列表接口仍为停用', async ({ page }) => {
  await page.goto('/asset/datasource')
  const toggleM1 = page.getByRole('switch', { name: `${state.m1Renamed}状态` })
  await expect(toggleM1).not.toBeChecked()
  await toggleM1.click()
  const failed = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${state.m1Id}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  expect((await failed).status()).toBe(502)
  const alert = page.getByRole('alertdialog')
  await expect(alert).toBeVisible()
  await expect(alert.getByText('数据连接', { exact: true })).toBeVisible()
  await expect(alert.getByText('数据连接启动失败，请查看数据库连接信息', { exact: true })).toBeVisible()
  await alert.getByRole('button', { name: '确定', exact: true }).click()
  await expect(alert).toHaveCount(0)
  await expect(toggleM1).not.toBeChecked()

  const list = await apiCall(
    BUSINESS_URL!,
    await memberSession(page),
    'GET',
    `/wdata/datasources?page=1&size=20&name=${encodeURIComponent(state.m1Renamed)}`
  )
  expect(list.status).toBe(200)
  const found = ((list.envelope?.data as { list: DataSourceRecord[] } | undefined)?.list ?? []).find(
    item => item.id === state.m1Id
  )
  expect(found?.validFlag).toBe('0')
})

test('14 更正口令后：行内启用与停用均成功', async ({ page }) => {
  await page.goto('/asset/datasource')
  const row = page.getByRole('row').filter({ hasText: state.m1Renamed })
  await row.getByRole('button', { name: '编辑' }).click()
  const edit = page.getByRole('dialog', { name: '编辑数据连接' })
  await fillPasswordSafely(edit.getByLabel('密码', { exact: true }), process.env.WDATA_E2E_TARGET_PASSWORD!)
  await expect(edit.getByLabel('状态', { exact: true })).toHaveValue('0')
  await edit.getByRole('button', { name: '保存', exact: true }).click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByText('数据连接已更新')).toBeVisible()

  const toggleM1 = row.getByRole('switch', { name: `${state.m1Renamed}状态` })
  await expect(toggleM1).not.toBeChecked()
  await toggleM1.click()
  const enableResponse = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${state.m1Id}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '启用', exact: true }).click()
  const enabled = await enableResponse
  expect(enabled.request().postDataJSON()).toEqual({ validFlag: '1' })
  expect(enabled.status()).toBe(200)
  await expect(page.getByText('数据连接已启用')).toBeVisible()
  await expect(toggleM1).toBeChecked()

  await toggleM1.click()
  const disableResponse = page.waitForResponse(
    response =>
      response.request().method() === 'PATCH' && response.url().includes(`/wdata/datasources/${state.m1Id}/status`)
  )
  await page.getByRole('alertdialog').getByRole('button', { name: '停用', exact: true }).click()
  const disabled = await disableResponse
  expect(disabled.request().postDataJSON()).toEqual({ validFlag: '0' })
  expect(disabled.status()).toBe(200)
  await expect(page.getByText('数据连接已停用')).toBeVisible()
  await expect(toggleM1).not.toBeChecked()
})

test('15 平台权限收回即时生效：按钮消失、行内开关禁用，直接调用返回 403', async ({ page }) => {
  const res = await apiCall(ADMIN_URL!, state.admin!, 'PATCH', `/system/user/${state.memberId}/role`, {
    roleIds: [state.roleB]
  })
  expect(res.status).toBe(200)
  expect(res.envelope?.success).toBe(true)

  await page.goto('/asset/datasource')
  await expect(page.getByRole('button', { name: '新增数据连接' })).toHaveCount(0)
  const rowDt = page.getByRole('row').filter({ hasText: state.dtName })
  await expect(rowDt).toBeVisible()
  await expect(rowDt.locator('[data-field="id"]')).toHaveText(state.dtId)
  await expect(rowDt.getByRole('button', { name: '测试连接' })).toHaveCount(0)
  await expect(rowDt.getByRole('button', { name: '编辑' })).toHaveCount(0)
  await expect(rowDt.getByRole('button', { name: '详情' })).toBeVisible()
  await expect(rowDt.getByRole('button', { name: '表结构' })).toBeVisible()
  for (const name of [state.dtName, state.duName, state.m1Renamed]) {
    const toggle = page.getByRole('switch', { name: `${name}状态` })
    await expect(toggle).toBeVisible()
    await expect(toggle).toBeDisabled()
    await toggle.click({ force: true })
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
  }

  const member = await memberSession(page)
  const probe = await apiCall(
    BUSINESS_URL!,
    member,
    'POST',
    '/wdata/datasources',
    datasourceInput({
      datasourceName: `${PREFIX}probe15`,
      password: randomBytes(12).toString('hex'),
      description: '权限收回后的新增探测',
      validFlag: '0',
      projectIds: []
    })
  )
  expect(probe.status).toBe(403)
  const statusProbe = await apiCall(BUSINESS_URL!, member, 'PATCH', `/wdata/datasources/${state.m1Id}/status`, {
    validFlag: '1'
  })
  expect(statusProbe.status).toBe(403)
})

test('16 列表交互：排序、列显隐与行多选翻页清空', async ({ page }) => {
  const member = await memberSession(page)

  // 接口验证排序：升序与降序相反，非法排序返回 400
  const descRes = await apiCall(BUSINESS_URL!, member, 'GET', '/wdata/datasources?page=1&size=20&sort=createTime,desc')
  expect(descRes.status).toBe(200)
  const descIds = ((descRes.envelope?.data as { list?: DataSourceRecord[] } | undefined)?.list ?? []).map(
    item => item.id
  )
  expect(descIds.length).toBeGreaterThanOrEqual(3)

  const ascRes = await apiCall(BUSINESS_URL!, member, 'GET', '/wdata/datasources?page=1&size=20&sort=createTime,asc')
  expect(ascRes.status).toBe(200)
  const ascIds = ((ascRes.envelope?.data as { list?: DataSourceRecord[] } | undefined)?.list ?? []).map(item => item.id)
  expect(ascIds).toEqual([...descIds].reverse())

  const invalidSort = await apiCall(BUSINESS_URL!, member, 'GET', '/wdata/datasources?page=1&size=20&sort=invalid,desc')
  expect(invalidSort.status).toBe(400)

  // 界面验证排序：点击创建时间表头后列表顺序翻转
  await page.goto('/asset/datasource')
  const idCells = page.locator('tbody tr [data-field="id"]')
  await expect(idCells).toHaveCount(descIds.length)
  expect(await idCells.allInnerTexts()).toEqual(descIds)

  const sortButton = page.getByRole('button', { name: /创建时间/ })
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,desc')
  await sortButton.click()
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,asc')
  await expect.poll(() => idCells.allInnerTexts()).toEqual(ascIds)

  await sortButton.click()
  await expect(sortButton).toHaveAttribute('data-sort', 'createTime,desc')
  await expect.poll(() => idCells.allInnerTexts()).toEqual(descIds)

  // 界面验证列显隐：隐藏并恢复「描述」列
  const columnTrigger = page
    .locator('[data-slot="card"]')
    .locator('button[data-slot="dropdown-menu-trigger"]:has(svg.lucide-sliders-horizontal)')
  await columnTrigger.click()
  const menu = page.getByRole('menu')
  await expect(menu.getByText('显示的列', { exact: true })).toBeVisible()
  await menu.getByRole('menuitemcheckbox', { name: '描述', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toHaveCount(0)

  if (!(await menu.isVisible())) {
    await columnTrigger.click()
  }
  await menu.getByRole('menuitemcheckbox', { name: '描述', exact: true }).click()
  await expect(page.getByRole('columnheader', { name: '描述', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  // 界面验证行多选与翻页清空：临时创建 9 条停用数据源形成两页，勾选两行显示「已选 2 项」，翻页后清空
  const extraIds: string[] = []
  try {
    for (let index = 1; index <= 9; index++) {
      const seq = String(index).padStart(2, '0')
      const created = await requireData(
        BUSINESS_URL!,
        state.admin!,
        'POST',
        '/wdata/datasources',
        datasourceInput({
          datasourceName: `${PREFIX}p${seq}`,
          username: `wi48_p${seq}`,
          password: randomBytes(12).toString('hex'),
          description: `WI48 分页验证 ${seq}`,
          validFlag: '0',
          projectIds: []
        }),
        `创建分页临时数据源 ${seq}`
      )
      extraIds.push(String((created as { id: number | string }).id))
    }

    await page.locator('[data-slot="card"]').locator('button:has(svg.lucide-refresh-cw)').click()
    await expect(page.locator('tbody tr')).toHaveCount(10)
    await expect(page.getByText('共 12 条，第 1 / 2 页', { exact: true })).toBeVisible()

    await page.locator('tbody tr').nth(0).getByRole('checkbox').check()
    await page.locator('tbody tr').nth(1).getByRole('checkbox').check()
    await expect(page.getByText('已选 2 项', { exact: true })).toBeVisible()

    await page.locator('a[data-slot="pagination-link"][aria-label="下一页"]').click()
    await expect(page.getByText('共 12 条，第 2 / 2 页', { exact: true })).toBeVisible()
    await expect(page.getByText('已选 0 项', { exact: true })).toBeVisible()
  } finally {
    for (const id of extraIds) {
      await apiCall(BUSINESS_URL!, state.admin!, 'DELETE', `/wdata/datasources/${id}`)
    }
  }
})

test('17 列表查询契约：多值类型、主机、端口、描述、创建时间、编号集合、三列排序与分页边界', async ({ page }) => {
  const member = await memberSession(page)
  const admin = state.admin!
  const tempIds: string[] = []
  const cleanupErrors: string[] = []
  const waitTick = () => new Promise(resolve => setTimeout(resolve, 25))
  const listPage = async (query: string) => {
    const res = await apiCall(BUSINESS_URL!, member, 'GET', `/wdata/datasources?${query}`)
    expect(res.status).toBe(200)
    expect(res.envelope?.success).toBe(true)
    const data = res.envelope?.data as { list?: DataSourceRecord[]; total?: number } | undefined
    expect(Array.isArray(data?.list)).toBe(true)
    expect(typeof data?.total).toBe('number')
    return { list: data!.list!, total: data!.total! }
  }

  try {
    const pgInitialDesc = 'WI50 初始 PG 描述'
    const pgUpdatedDesc = 'WI50 更新后 PG 描述'
    const dorisDesc = 'WI50 独立 Doris 描述'

    const pgCreated = await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      '/wdata/datasources',
      {
        datasourceName: `${PREFIX}wi50_pg`,
        datasourceType: 'PostgreSQL',
        ip: 'Wi50-Pg.Example',
        port: 5439,
        database: 'wi50_pg_db',
        schema: 'public',
        username: 'wi50_pg_user',
        password: randomBytes(12).toString('hex'),
        sslMode: 'disable',
        description: pgInitialDesc,
        remark: '',
        validFlag: '0',
        projectIds: []
      },
      '创建 WI50 临时 PostgreSQL 数据源'
    )
    const pgId = String((pgCreated as { id: number | string }).id)
    tempIds.push(pgId)

    await waitTick()

    const dorisCreated = await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      '/wdata/datasources',
      {
        datasourceName: `${PREFIX}wi50_doris`,
        datasourceType: 'Doris',
        ip: 'Wi50-Doris.Example',
        port: 9030,
        database: 'wi50_doris_db',
        schema: 'wi50_doris_db',
        username: 'wi50_doris_user',
        password: randomBytes(12).toString('hex'),
        sslMode: 'disable',
        description: dorisDesc,
        remark: '',
        validFlag: '0',
        projectIds: []
      },
      '创建 WI50 临时 Doris 数据源'
    )
    const dorisId = String((dorisCreated as { id: number | string }).id)
    tempIds.push(dorisId)

    await waitTick()

    // 更新较早创建的 PG 源描述，使其 updateTime 严格晚于较晚创建的 Doris 源。
    await requireData(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/datasources/${pgId}`,
      {
        datasourceName: `${PREFIX}wi50_pg`,
        datasourceType: 'PostgreSQL',
        ip: 'Wi50-Pg.Example',
        port: 5439,
        database: 'wi50_pg_db',
        schema: 'public',
        username: 'wi50_pg_user',
        password: null,
        sslMode: 'disable',
        description: pgUpdatedDesc,
        remark: '',
        validFlag: '0',
        projectIds: []
      },
      '更新 WI50 临时 PostgreSQL 描述'
    )

    const pgDetail = (await requireData(
      BUSINESS_URL!,
      member,
      'GET',
      `/wdata/datasources/${pgId}`,
      undefined,
      '读取 WI50 PG 详情'
    )) as DataSourceRecord
    const dorisDetail = (await requireData(
      BUSINESS_URL!,
      member,
      'GET',
      `/wdata/datasources/${dorisId}`,
      undefined,
      '读取 WI50 Doris 详情'
    )) as DataSourceRecord

    expect(BigInt(pgId) < BigInt(dorisId)).toBe(true)
    expect(Date.parse(pgDetail.createTime)).toBeLessThan(Date.parse(dorisDetail.createTime))
    expect(Date.parse(dorisDetail.updateTime)).toBeLessThan(Date.parse(pgDetail.updateTime))

    const pairParam = encodeURIComponent(`${pgId},${dorisId}`)

    // 多值与单值 datasourceType 筛选
    const bothTypes = await listPage(`page=1&size=50&datasourceType=${encodeURIComponent('PostgreSQL,Doris')}`)
    expect(bothTypes.list.some(item => item.id === pgId && item.datasourceType === 'PostgreSQL')).toBe(true)
    expect(bothTypes.list.some(item => item.id === dorisId && item.datasourceType === 'Doris')).toBe(true)

    const dorisOnly = await listPage('page=1&size=50&datasourceType=Doris')
    expect(dorisOnly.list.map(item => item.id)).toEqual([dorisId])
    expect(dorisOnly.total).toBe(1)

    const pgOnly = await listPage('page=1&size=50&datasourceType=PostgreSQL')
    expect(pgOnly.list.some(item => item.id === pgId)).toBe(true)
    expect(pgOnly.list.some(item => item.id === dorisId)).toBe(false)

    // ip 大小写不敏感精确匹配
    const byDorisIp = await listPage(`page=1&size=20&ip=${encodeURIComponent('WI50-DORIS.EXAMPLE')}`)
    expect(byDorisIp.total).toBe(1)
    expect(byDorisIp.list.map(item => item.id)).toEqual([dorisId])

    const byPgIp = await listPage(`page=1&size=20&ip=${encodeURIComponent('wi50-pg.EXAMPLE')}`)
    expect(byPgIp.total).toBe(1)
    expect(byPgIp.list.map(item => item.id)).toEqual([pgId])

    // port 精确匹配
    const byDorisPort = await listPage('page=1&size=20&port=9030')
    expect(byDorisPort.total).toBe(1)
    expect(byDorisPort.list.map(item => item.id)).toEqual([dorisId])

    const byPgPort = await listPage('page=1&size=20&port=5439')
    expect(byPgPort.total).toBe(1)
    expect(byPgPort.list.map(item => item.id)).toEqual([pgId])

    // description 精确匹配
    const byDorisDesc = await listPage(`page=1&size=20&description=${encodeURIComponent(dorisDesc)}`)
    expect(byDorisDesc.total).toBe(1)
    expect(byDorisDesc.list.map(item => item.id)).toEqual([dorisId])

    const byPgDesc = await listPage(`page=1&size=20&description=${encodeURIComponent(pgUpdatedDesc)}`)
    expect(byPgDesc.total).toBe(1)
    expect(byPgDesc.list.map(item => item.id)).toEqual([pgId])

    // createTime 单点与闭区间匹配
    const byPointTime = await listPage(`page=1&size=20&createTime=${encodeURIComponent(dorisDetail.createTime)}`)
    expect(byPointTime.total).toBe(1)
    expect(byPointTime.list.map(item => item.id)).toEqual([dorisId])

    const byRangeTime = await listPage(
      `page=1&size=20&createTime=${encodeURIComponent(`${pgDetail.createTime},${dorisDetail.createTime}`)}`
    )
    expect(byRangeTime.total).toBe(2)
    expect(byRangeTime.list.map(item => item.id)).toEqual([dorisId, pgId])

    // ids 集合与去重
    const byIds = await listPage(`page=1&size=20&ids=${encodeURIComponent(`${dorisId},${pgId},${dorisId}`)}`)
    expect(byIds.total).toBe(2)
    expect(byIds.list.map(item => item.id)).toEqual([dorisId, pgId])

    // sort: id 与 updateTime 升降序，且 updateTime 顺序严格不同于 id 与 createTime
    const pairIdAsc = await listPage(`page=1&size=20&ids=${pairParam}&sort=id,asc`)
    const pairIdDesc = await listPage(`page=1&size=20&ids=${pairParam}&sort=id,desc`)
    const pairCreateAsc = await listPage(`page=1&size=20&ids=${pairParam}&sort=createTime,asc`)
    const pairCreateDesc = await listPage(`page=1&size=20&ids=${pairParam}&sort=createTime,desc`)
    const pairUpdateAsc = await listPage(`page=1&size=20&ids=${pairParam}&sort=updateTime,asc`)
    const pairUpdateDesc = await listPage(`page=1&size=20&ids=${pairParam}&sort=updateTime,desc`)

    expect(pairIdAsc.list.map(item => item.id)).toEqual([pgId, dorisId])
    expect(pairIdDesc.list.map(item => item.id)).toEqual([dorisId, pgId])
    expect(pairCreateAsc.list.map(item => item.id)).toEqual([pgId, dorisId])
    expect(pairCreateDesc.list.map(item => item.id)).toEqual([dorisId, pgId])
    expect(pairUpdateAsc.list.map(item => item.id)).toEqual([dorisId, pgId])
    expect(pairUpdateDesc.list.map(item => item.id)).toEqual([pgId, dorisId])

    const allIdAsc = await listPage('page=1&size=50&sort=id,asc')
    const allIdDesc = await listPage('page=1&size=50&sort=id,desc')
    const allCreateDesc = await listPage('page=1&size=50&sort=createTime,desc')
    const allUpdateDesc = await listPage('page=1&size=50&sort=updateTime,desc')
    const allUpdateAsc = await listPage('page=1&size=50&sort=updateTime,asc')

    expect(allIdDesc.list.map(item => item.id)).toEqual(allIdAsc.list.map(item => item.id).reverse())
    expect(allUpdateAsc.list.map(item => item.id)).toEqual(allUpdateDesc.list.map(item => item.id).reverse())
    expect(allIdDesc.list[0]?.id).toBe(dorisId)
    expect(allCreateDesc.list[0]?.id).toBe(dorisId)
    expect(allUpdateDesc.list[0]?.id).toBe(pgId)

    // 分页超页返回空列表但保留真实 total
    const overflow = await listPage(`page=10&size=10&ids=${pairParam}`)
    expect(overflow.total).toBe(2)
    expect(overflow.list).toEqual([])

    // 非法分页、端口、类型、创建时间、编号集合与排序一律返回 Result 400
    for (const invalidQuery of [
      'page=1&size=-1',
      'page=1&size=9999',
      'page=1&size=10&port=abc',
      'page=1&size=10&port=0',
      'page=1&size=10&port=5432&port=9030',
      'page=1&size=10&datasourceType=MySQL',
      'page=1&size=10&datasourceType=%20',
      'page=1&size=10&createTime=bad',
      'page=1&size=10&ids=0',
      'page=1&size=10&sort=invalid,desc'
    ]) {
      const res = await apiCall(BUSINESS_URL!, member, 'GET', `/wdata/datasources?${invalidQuery}`)
      expect(res.status).toBe(400)
      expect(res.envelope?.success).toBe(false)
      expect(res.envelope?.code).toBe('400')
    }
  } finally {
    for (const id of tempIds) {
      const del = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${id}`)
      if (del.status !== 200 || del.envelope?.success !== true) {
        cleanupErrors.push(`WI50 临时数据源 ${id} 清理返回 HTTP ${del.status}`)
      }
    }
  }
  expect(cleanupErrors).toEqual([])
})

// WI49：批量删除与删除界面在真实后端上的两条串行用例。临时记录一律在 try ... finally 里清理，
// 清理错误只收集、不在 finally 里抛出；直接调用接口只断言状态码，服务端提示只用 getByText。
// 能解析为 64 位整数的最大编号：顺序号发不到这里，用作「不存在的编号」。
const ABSENT_ID = '9223372036854775807'
// 用例 19 另开管理员浏览器页；失败时同样不让页面内容落盘（原因见上方 afterEach 的说明）。
// 共享的成员页由上方的 afterEach 处理；Playwright 要求夹具参数写成对象解构，这里用不到夹具。
let adminPage: Page | null = null

test.afterEach(async ({ page: _page }, testInfo) => {
  if (adminPage) {
    await discardPageContentOnFailure(adminPage, testInfo)
    adminPage = null
  }
})

async function createTempProject(admin: AdminSession, name: string): Promise<string> {
  const project = await requireData(
    BUSINESS_URL!,
    admin,
    'POST',
    '/wdata/projects',
    { name, managerId: admin.userId, description: 'WI49 删除验证项目', validFlag: '1', remark: null },
    `创建临时项目 ${name}`
  )
  return String((project as { id: number | string }).id)
}

async function createTempSource(admin: AdminSession, input: Record<string, unknown>, what: string): Promise<string> {
  const created = await requireData(BUSINESS_URL!, admin, 'POST', '/wdata/datasources', input, what)
  return String((created as { id: number | string }).id)
}

/** 先解除分配再删除临时数据源，最后删除临时项目；已经不在的记录按 404 视为已清理。 */
async function cleanupTempRecords(
  admin: AdminSession,
  sourceIds: string[],
  projectIds: string[],
  errors: string[]
): Promise<void> {
  for (const id of sourceIds) {
    try {
      const detail = await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${id}`)
      const current = detail.envelope?.data as DataSourceRecord | undefined
      if (detail.status === 200 && detail.envelope?.success === true && current && current.projectIds.length > 0) {
        const release = await apiCall(BUSINESS_URL!, admin, 'PUT', `/wdata/datasources/${id}`, {
          datasourceName: current.datasourceName,
          datasourceType: current.datasourceType,
          ip: current.ip,
          port: current.port,
          database: current.database,
          schema: current.schema,
          username: current.username,
          password: null,
          sslMode: current.sslMode,
          description: current.description ?? '',
          remark: current.remark ?? '',
          validFlag: current.validFlag,
          projectIds: []
        })
        if (release.status !== 200 || release.envelope?.success !== true) {
          errors.push(`WI49 临时数据源 ${id} 解除分配返回 HTTP ${release.status}`)
        }
      }
      const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${id}`)
      if (removed.status !== 200 && removed.status !== 404) {
        errors.push(`WI49 临时数据源 ${id} 清理返回 HTTP ${removed.status}`)
      }
    } catch {
      errors.push(`WI49 临时数据源 ${id} 清理请求异常`)
    }
  }
  for (const id of projectIds) {
    try {
      const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${id}`)
      if (removed.status !== 200 && removed.status !== 404) {
        errors.push(`WI49 临时项目 ${id} 清理返回 HTTP ${removed.status}`)
      }
    } catch {
      errors.push(`WI49 临时项目 ${id} 清理请求异常`)
    }
  }
}

/** 匹配路径里编号集合（不计顺序）恰好为给定编号的 DELETE 响应。 */
function deleteOf(...ids: string[]) {
  const wanted = JSON.stringify([...ids].sort())
  return (response: Response) => {
    if (response.request().method() !== 'DELETE') return false
    const path = new URL(response.url()).pathname
    if (!path.startsWith('/api/wdata/datasources/')) return false
    return JSON.stringify(path.split('/').pop()!.split(',').sort()) === wanted
  }
}

test('18 批量删除契约：无删除权限的成员被拒且界面无入口，已分配或不存在的编号使整批被拒，未分配的整批删除成功', async ({
  page
}) => {
  const admin = state.admin!
  const member = await memberSession(page)
  const tempSourceIds: string[] = []
  const tempProjectIds: string[] = []
  const cleanupErrors: string[] = []
  const assignedName = `${PREFIX}wi49_pg_assigned`
  const pgFreeName = `${PREFIX}wi49_pg_free`
  const dorisFreeName = `${PREFIX}wi49_doris_free`
  try {
    tempProjectIds.push(await createTempProject(admin, `${PREFIX}wi49_p18`))
    tempSourceIds.push(
      await createTempSource(
        admin,
        datasourceInput({
          datasourceName: assignedName,
          username: 'wi49_pg_assigned',
          password: randomBytes(12).toString('hex'),
          description: 'WI49 已分配的临时数据源',
          validFlag: '0',
          projectIds: [tempProjectIds[0]]
        }),
        '创建已分配的临时 PostgreSQL 数据源'
      ),
      await createTempSource(
        admin,
        datasourceInput({
          datasourceName: pgFreeName,
          username: 'wi49_pg_free',
          password: randomBytes(12).toString('hex'),
          description: 'WI49 未分配的临时 PostgreSQL 数据源',
          validFlag: '0',
          projectIds: []
        }),
        '创建未分配的临时 PostgreSQL 数据源'
      ),
      await createTempSource(
        admin,
        {
          datasourceName: dorisFreeName,
          datasourceType: 'Doris',
          ip: 'Wi49-Doris.Example',
          port: 9030,
          database: 'wi49_doris_db',
          schema: 'wi49_doris_db',
          username: 'wi49_doris_user',
          password: randomBytes(12).toString('hex'),
          sslMode: 'disable',
          description: 'WI49 未分配的临时 Doris 数据源',
          remark: '',
          validFlag: '0',
          projectIds: []
        },
        '创建未分配的临时 Doris 数据源'
      )
    )
    const [assigned, pgFree, dorisFree] = tempSourceIds

    // 缺 da:dataSource:remove 的成员直接调用批量删除：403
    const denied = await apiCall(
      BUSINESS_URL!,
      member,
      'DELETE',
      `/wdata/datasources/${assigned},${pgFree},${dorisFree}`
    )
    expect(denied.status).toBe(403)

    // 界面上勾选一行后没有「批量删除」按钮
    await page.goto('/asset/datasource')
    await page.getByRole('row').filter({ hasText: assignedName }).getByRole('checkbox').check()
    await expect(page.getByText('已选 1 项', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '批量删除' })).toHaveCount(0)

    // 管理员把已分配的那条放进批次：整批 409，逐个读取确认批次里的记录都还在
    const conflicted = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${assigned},${pgFree}`)
    expect(conflicted.status).toBe(409)
    for (const id of [assigned, pgFree]) {
      expect((await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${id}`)).status).toBe(200)
    }

    // 批次里混入不存在的编号：整批 404，记录都还在
    const missing = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${pgFree},${ABSENT_ID}`)
    expect(missing.status).toBe(404)
    for (const id of tempSourceIds) {
      expect((await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${id}`)).status).toBe(200)
    }

    // 两条未分配的记录整批删除成功，逐个读取为 404
    const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/datasources/${dorisFree},${pgFree}`)
    expect(removed.status).toBe(200)
    expect(removed.envelope?.success).toBe(true)
    for (const id of [pgFree, dorisFree]) {
      expect((await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${id}`)).status).toBe(404)
    }
  } finally {
    await cleanupTempRecords(admin, tempSourceIds, tempProjectIds, cleanupErrors)
  }
  expect(cleanupErrors).toEqual([])
})

test('19 删除界面：有删除权限时批量删除两条成功，行内删除成功，已分配的行内删除被拒并提示服务端消息', async ({
  browser
}) => {
  const apiAdmin = state.admin!
  const tempSourceIds: string[] = []
  const tempProjectIds: string[] = []
  const cleanupErrors: string[] = []
  const names = {
    batchA: `${PREFIX}wi49_batch_a`,
    batchB: `${PREFIX}wi49_batch_b`,
    inline: `${PREFIX}wi49_inline`,
    assigned: `${PREFIX}wi49_ui_assigned`
  }
  let adminContext: BrowserContext | null = null
  try {
    const projectId = await createTempProject(apiAdmin, `${PREFIX}wi49_p19`)
    tempProjectIds.push(projectId)
    const tempInput = (datasourceName: string, username: string, description: string, projectIds: string[]) =>
      datasourceInput({
        datasourceName,
        username,
        password: randomBytes(12).toString('hex'),
        description,
        validFlag: '0',
        projectIds
      })
    tempSourceIds.push(
      await createTempSource(
        apiAdmin,
        tempInput(names.batchA, 'wi49_batch_a', 'WI49 批量删除甲', []),
        '创建批量删除甲'
      ),
      await createTempSource(
        apiAdmin,
        tempInput(names.batchB, 'wi49_batch_b', 'WI49 批量删除乙', []),
        '创建批量删除乙'
      ),
      await createTempSource(
        apiAdmin,
        {
          datasourceName: names.inline,
          datasourceType: 'Doris',
          ip: 'Wi49-Inline.Example',
          port: 9030,
          database: 'wi49_inline_db',
          schema: 'wi49_inline_db',
          username: 'wi49_inline_user',
          password: randomBytes(12).toString('hex'),
          sslMode: 'disable',
          description: 'WI49 行内删除',
          remark: '',
          validFlag: '0',
          projectIds: []
        },
        '创建行内删除的临时 Doris 数据源'
      ),
      await createTempSource(
        apiAdmin,
        tempInput(names.assigned, 'wi49_ui_assigned', 'WI49 已分配的临时数据源', [projectId]),
        '创建已分配的临时数据源'
      )
    )
    const [batchA, batchB, inline, assigned] = tempSourceIds

    // 管理员另开一个浏览器上下文登录，不改动成员会话；登录后以浏览器里的会话为准，清理沿用同一会话。
    adminContext = await browser.newContext({
      baseURL: 'http://localhost:5173',
      viewport: { width: 1440, height: 900 }
    })
    const page19 = await adminContext.newPage()
    adminPage = page19
    await loginViaUiAs(page19, process.env.E2E_USERNAME!, process.env.E2E_PASSWORD!)
    const admin: AdminSession = { ...(await memberSession(page19)), userId: apiAdmin.userId }
    state.admin = admin

    await page19.goto('/asset/datasource')
    const rowOf = (name: string) => page19.getByRole('row').filter({ hasText: name })
    const dialog = page19.getByRole('alertdialog')
    for (const name of Object.values(names)) {
      await expect(rowOf(name)).toBeVisible()
    }

    // 勾选两条临时数据源，点击「批量删除」
    await rowOf(names.batchA).getByRole('checkbox').check()
    await rowOf(names.batchB).getByRole('checkbox').check()
    await expect(page19.getByText('已选 2 项', { exact: true })).toBeVisible()
    const batchRequest = page19.waitForResponse(deleteOf(batchA, batchB))
    await page19.getByRole('button', { name: '批量删除' }).click()
    await expect(dialog.getByText('确定删除选中的 2 项数据连接吗？')).toBeVisible()
    await dialog.getByRole('button', { name: '删除', exact: true }).click()
    expect((await batchRequest).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    await expect(rowOf(names.batchA)).toHaveCount(0)
    await expect(rowOf(names.batchB)).toHaveCount(0)
    await expect(page19.getByText('已选 0 项', { exact: true })).toBeVisible()

    // 对第三条临时数据源点击行内「删除」
    const inlineRequest = page19.waitForResponse(deleteOf(inline))
    await rowOf(names.inline).getByRole('button', { name: '删除' }).click()
    await expect(dialog.getByText(`确定删除数据连接“${names.inline}”吗？`)).toBeVisible()
    await dialog.getByRole('button', { name: '删除', exact: true }).click()
    expect((await inlineRequest).status()).toBe(200)
    await expect(dialog).toHaveCount(0)
    await expect(rowOf(names.inline)).toHaveCount(0)

    // 对已分配的那条点击行内「删除」：服务端拒绝并提示，该行仍在
    const rejected = page19.waitForResponse(deleteOf(assigned))
    await rowOf(names.assigned).getByRole('button', { name: '删除' }).click()
    await expect(dialog.getByText(`确定删除数据连接“${names.assigned}”吗？`)).toBeVisible()
    await dialog.getByRole('button', { name: '删除', exact: true }).click()
    expect((await rejected).status()).toBe(409)
    await expect(page19.getByText('请先取消数据源的项目分配')).toBeVisible()
    // 确认框保持打开时表格被标记为 aria-hidden，按 DOM 定位该行
    await expect(page19.locator('tbody tr').filter({ hasText: names.assigned })).toBeVisible()

    // 逐个读取：已删除的为 404，已分配的仍在
    for (const id of [batchA, batchB, inline]) {
      expect((await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${id}`)).status).toBe(404)
    }
    expect((await apiCall(BUSINESS_URL!, admin, 'GET', `/wdata/datasources/${assigned}`)).status).toBe(200)
  } finally {
    await adminContext?.close().catch(() => {})
    await cleanupTempRecords(state.admin!, tempSourceIds, tempProjectIds, cleanupErrors)
  }
  expect(cleanupErrors).toEqual([])
})

// WI51：新增、修改、详情与连接测试的契约对齐（用例 20、21）。临时记录在 try ... finally 里清理，
// 清理错误只收集、不在 finally 里抛出；直接调用接口只断言状态码，服务端提示只用 getByText 定位并断言可见。
test('20 重复与提示：同名与相同连接的新增各出现对应服务端消息且无成功保存，直接调用均返回 409', async ({ page }) => {
  const admin = state.admin!
  const member = await memberSession(page)
  const tempSourceIds: string[] = []
  const cleanupErrors: string[] = []
  const dupName = `${PREFIX}wi51_conn`
  try {
    // 用例 15 已把成员平台角色换成只读 roleB；这里先恢复 roleA，本用例需要新增权限。
    const restore = await apiCall(ADMIN_URL!, admin, 'PATCH', `/system/user/${state.memberId}/role`, {
      roleIds: [state.roleA]
    })
    expect(restore.status).toBe(200)
    tempSourceIds.push(
      await createTempSource(
        admin,
        datasourceInput({
          datasourceName: dupName,
          ip: 'Wi51-Conn.Example',
          port: 15432,
          database: 'wi51_conn_db',
          schema: 'public',
          username: 'wi51_conn_user',
          password: randomBytes(12).toString('hex'),
          description: 'WI51 重复提示临时数据源',
          validFlag: '0',
          projectIds: []
        }),
        '创建重复提示临时数据源'
      )
    )

    await page.goto('/asset/datasource')
    // 界面上以同名新增（连接不同）：新连接不在允许名单，自动测试被拒后经「停用并保存」发出保存请求
    await page.getByRole('button', { name: '新增数据连接' }).click()
    await page.getByLabel('数据源名称 *').fill(dupName)
    await page.getByLabel('主机地址 *').fill('Wi51-Other.Example')
    await page.getByLabel('端口 *').fill('5432')
    await page.getByLabel('账号 *').fill('wi51_other_user')
    await page.getByLabel('密码 *').fill('wi51-synthetic-password-1')
    await page.getByLabel('数据库名 *').fill('wi51_other_db')
    await page.getByLabel('描述 *').fill('WI51 同名新增')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '停用并保存' }).click()
    await expect(page.getByText('已存在同名数据源，请修改名称')).toBeVisible()
    await expect(page.getByText('数据连接已创建')).toHaveCount(0)
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '新增数据连接' })).toHaveCount(0)

    // 界面上以相同连接新增（主机仅大小写不同、名称不同）
    await page.getByRole('button', { name: '新增数据连接' }).click()
    await page.getByLabel('数据源名称 *').fill(`${PREFIX}wi51_conn_attempt`)
    await page.getByLabel('主机地址 *').fill('wi51-conn.EXAMPLE')
    await page.getByLabel('端口 *').fill('15432')
    await page.getByLabel('账号 *').fill('wi51_conn_user')
    await page.getByLabel('密码 *').fill('wi51-synthetic-password-2')
    await page.getByLabel('数据库名 *').fill('wi51_conn_db')
    await page.getByLabel('描述 *').fill('WI51 相同连接新增')
    await page.getByRole('button', { name: '保存', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '停用并保存' }).click()
    await expect(page.getByText('已存在相同连接信息的数据源')).toBeVisible()
    await expect(page.getByText('数据连接已创建')).toHaveCount(0)
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '新增数据连接' })).toHaveCount(0)

    // 直接调用接口：同名（连接不同）与相同连接（名称不同）均返回 409
    const sameName = await apiCall(BUSINESS_URL!, member, 'POST', '/wdata/datasources', {
      datasourceType: 'PostgreSQL',
      ip: 'wi51-direct.example',
      port: 15433,
      database: 'wi51_direct',
      schema: 'public',
      username: 'wi51_direct_user',
      password: randomBytes(12).toString('hex'),
      sslMode: 'disable',
      description: 'WI51 同名直调',
      remark: '',
      validFlag: '0',
      projectIds: [],
      datasourceName: dupName
    })
    expect(sameName.status).toBe(409)
    const sameConnection = await apiCall(BUSINESS_URL!, member, 'POST', '/wdata/datasources', {
      datasourceType: 'PostgreSQL',
      ip: 'WI51-CONN.example',
      port: 15432,
      database: 'wi51_conn_db',
      schema: 'public',
      username: 'wi51_conn_user',
      password: randomBytes(12).toString('hex'),
      sslMode: 'disable',
      description: 'WI51 相同连接直调',
      remark: '',
      validFlag: '0',
      projectIds: [],
      datasourceName: `${PREFIX}wi51_conn_direct`
    })
    expect(sameConnection.status).toBe(409)

    // 界面两次被拒后临时记录仍只有原始一条
    const list = await apiCall(
      BUSINESS_URL!,
      admin,
      'GET',
      `/wdata/datasources?page=1&size=20&name=${encodeURIComponent(dupName)}`
    )
    expect(list.status).toBe(200)
    const rows = (list.envelope?.data as { list?: DataSourceRecord[] } | undefined)?.list ?? []
    expect(rows.map(item => item.datasourceName)).toEqual([dupName])
  } finally {
    await cleanupTempRecords(admin, tempSourceIds, [], cleanupErrors)
  }
  expect(cleanupErrors).toEqual([])
})

test('21 详情与测试原因：详情抽屉逐行显示且连接测试被 502 拒绝时原因可见', async ({ page }) => {
  const admin = state.admin!
  const tempSourceIds: string[] = []
  const cleanupErrors: string[] = []
  const pgName = `${PREFIX}wi51_pg_detail`
  const dorisName = `${PREFIX}wi51_doris_detail`
  const pgHost = process.env.WDATA_E2E_TARGET_HOST!
  const pgPort = process.env.WDATA_E2E_TARGET_PORT!
  const pgDatabase = process.env.WDATA_E2E_TARGET_DATABASE!
  try {
    // 停用的临时 PostgreSQL 记录：连接指向允许名单内的目标库（行内测试能成功，表单内错误口令触发 502），分配 P1 供成员查看
    tempSourceIds.push(
      await createTempSource(
        admin,
        datasourceInput({
          datasourceName: pgName,
          ip: pgHost,
          port: Number(pgPort),
          database: pgDatabase,
          schema: 'wi51_ui_schema',
          username: process.env.WDATA_E2E_TARGET_USERNAME!,
          password: process.env.WDATA_E2E_TARGET_PASSWORD,
          description: 'WI51 详情验证 PostgreSQL',
          remark: 'wi51 备注甲',
          validFlag: '0',
          projectIds: [state.p2]
        }),
        '创建 WI51 详情验证 PostgreSQL 数据源'
      ),
      await createTempSource(
        admin,
        {
          datasourceName: dorisName,
          datasourceType: 'Doris',
          ip: 'Wi51-Doris-Ui.Example',
          port: 9030,
          database: 'wi51_doris_ui',
          schema: 'wi51_doris_ui',
          username: 'wi51_doris_detail',
          password: randomBytes(12).toString('hex'),
          sslMode: 'disable',
          description: 'WI51 详情验证 Doris',
          remark: '',
          validFlag: '0',
          projectIds: []
        },
        '创建 WI51 详情验证 Doris 数据源'
      )
    )

    await page.goto('/asset/datasource')
    const pgDialog = page.getByRole('dialog', { name: '数据连接详情' })
    const pgRowTexts = (label: string) => pgDialog.locator('dl > div', { hasText: label }).locator('dd')
    await page.getByRole('row').filter({ hasText: pgName }).getByRole('button', { name: '详情' }).click()
    for (const [label, value] of [
      ['数据源名称', pgName],
      ['数据源类型', 'PostgreSQL'],
      ['主机地址', pgHost],
      ['端口', pgPort],
      ['账号', process.env.WDATA_E2E_TARGET_USERNAME!],
      ['密码', '已设置'],
      ['数据库名', pgDatabase],
      ['Schema', 'wi51_ui_schema'],
      ['SSL 模式', '不启用'],
      ['描述', 'WI51 详情验证 PostgreSQL'],
      ['所属项目', 'wi19_p2'],
      ['状态', '停用'],
      ['备注', 'wi51 备注甲']
    ] as const) {
      await expect(pgRowTexts(label)).toHaveText(value)
    }
    await pgDialog.getByRole('button', { name: '关闭' }).click()
    await expect(pgDialog).toHaveCount(0)

    const dorisDialog = page.getByRole('dialog', { name: '数据连接详情' })
    const dorisRowTexts = (label: string) => dorisDialog.locator('dl > div', { hasText: label }).locator('dd')
    await page.getByRole('row').filter({ hasText: dorisName }).getByRole('button', { name: '详情' }).click()
    for (const [label, value] of [
      ['数据源类型', 'Doris'],
      ['主机地址', 'wi51-doris-ui.example'],
      ['端口', '9030'],
      ['账号', 'wi51_doris_detail'],
      ['密码', '已设置'],
      ['数据库名', 'wi51_doris_ui'],
      ['SSL 模式', '不启用'],
      ['描述', 'WI51 详情验证 Doris'],
      ['所属项目', '未分配'],
      ['状态', '停用'],
      ['备注', '—']
    ] as const) {
      await expect(dorisRowTexts(label)).toHaveText(value)
    }
    await expect(dorisRowTexts('Schema')).toHaveCount(0)
    await dorisDialog.getByRole('button', { name: '关闭' }).click()
    await expect(dorisDialog).toHaveCount(0)

    // 表单内用错误口令测试：被服务端以 502 拒绝，固定文案之外出现服务端原因
    await page.getByRole('row').filter({ hasText: pgName }).getByRole('button', { name: '编辑' }).click()
    await fillPasswordSafely(page.getByLabel('密码', { exact: true }), 'wi51-wrong-password')
    await page.getByRole('button', { name: '测试连接', exact: true }).click()
    await expect(page.getByText('连接测试未通过，请检查连接信息或网络。可确认后停用保存。')).toBeVisible()
    await expect(page.getByText('数据源连接或元数据读取失败')).toBeVisible()
    await page.getByRole('button', { name: '取消', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '编辑数据连接' })).toHaveCount(0)

    // 行内测试使用已存口令：成功提示不变
    await page.getByRole('row').filter({ hasText: pgName }).getByRole('button', { name: '测试连接' }).click()
    await expect(page.getByText('连接测试通过')).toBeVisible()
  } finally {
    await cleanupTempRecords(admin, tempSourceIds, [], cleanupErrors)
  }
  expect(cleanupErrors).toEqual([])
})

// WI15：用户停用后的会话失效与最后管理员保护（用例 22、23）。新建用户的口令在用例内运行时生成、
// 只存在于内存里；新建用户不填手机号与邮箱；停用与恢复启用只回填 username、nickname、gender、
// deptId、roleIds、description 并改写 status，不回填 Admin 返回的脱敏手机号与邮箱，不传密码。
async function userSession(username: string, password: string): Promise<AdminSession> {
  const { clientId, publicKey } = readPublicClientConfig()
  const res = await apiCall(ADMIN_URL!, null, 'POST', '/auth/login', {
    clientId,
    authType: 'ACCOUNT',
    username,
    password: encryptPassword(publicKey, password)
  })
  const data = res.envelope?.data as { accessToken?: string; tenantId?: number | string } | undefined
  if (res.status !== 200 || res.envelope?.success !== true || typeof data?.accessToken !== 'string') {
    throw responseFailure('用户登录失败', res.status)
  }
  const session: AdminSession = {
    token: data.accessToken,
    tenantId: data.tenantId == null ? '0' : String(data.tenantId),
    userId: ''
  }
  const me = await requireData(ADMIN_URL!, session, 'GET', '/wdata-identity/me', undefined, '读取当前用户')
  session.userId = String((me as { id: number | string }).id)
  return session
}

async function createPlainUser(
  admin: AdminSession,
  username: string,
  password: string,
  roleIds: string[]
): Promise<string> {
  const { publicKey } = readPublicClientConfig()
  const tree = await requireData(ADMIN_URL!, admin, 'GET', '/system/dept/tree', undefined, '读取部门树')
  const first = (tree as Array<{ id: number | string } | undefined>)[0]
  if (!first) throw new Error('部门树为空，无法确定新建用户的所属部门')
  const created = await requireData(
    ADMIN_URL!,
    admin,
    'POST',
    '/system/user',
    {
      username,
      nickname: 'wi15套件用户',
      password: encryptPassword(publicKey, password),
      gender: 1,
      deptId: first.id,
      roleIds
    },
    '创建合成用户'
  )
  return String((created as { id: number | string }).id)
}

async function disableUser(admin: AdminSession, userId: string, enabled: boolean): Promise<void> {
  const current = await requireData(ADMIN_URL!, admin, 'GET', `/system/user/${userId}`, undefined, '读取用户')
  const user = current as {
    username: string
    nickname: string
    gender: number
    deptId: number | string
    roleIds: Array<number | string>
    description: string | null
  }
  await requireData(
    ADMIN_URL!,
    admin,
    'PUT',
    `/system/user/${userId}`,
    {
      username: user.username,
      nickname: user.nickname,
      gender: user.gender,
      deptId: user.deptId,
      roleIds: user.roleIds,
      description: user.description,
      status: enabled ? 1 : 2
    },
    enabled ? '启用用户' : '停用用户'
  )
}

test('22 用户停用后的会话：同一令牌立即被业务接口与身份接口拒绝', async () => {
  const admin = state.admin!
  const username = `${PREFIX}wi15m22`
  const password = randomBytes(12).toString('hex')
  const cleanupErrors: string[] = []
  let userId = ''
  let projectId = ''
  try {
    userId = await createPlainUser(admin, username, password, [state.roleA])
    projectId = await createProject(admin, `${PREFIX}wi15_p22`, userId)
    const session = await userSession(username, password)
    expect((await apiCall(BUSINESS_URL!, session, 'GET', `/wdata/projects/${projectId}`)).status).toBe(200)
    await disableUser(admin, userId, false)
    const denied = await apiCall(BUSINESS_URL!, session, 'GET', `/wdata/projects/${projectId}`)
    // 状态码以实测为准（按代码推断是 401），实测值写进执行记录与测试记录。
    expect(denied.status).toBe(401)
    expect(denied.envelope?.code).toBe('IDENTITY_DENIED')
    const meDenied = await apiCall(ADMIN_URL!, session, 'GET', '/wdata-identity/me')
    expect(meDenied.status !== 200 || meDenied.envelope?.success !== true).toBe(true)
    console.log(
      `用例22实测：业务接口 HTTP ${denied.status}（code=${String(denied.envelope?.code)}），身份接口 HTTP ${meDenied.status}`
    )
  } finally {
    if (projectId) {
      try {
        const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${projectId}`)
        if (removed.status !== 200) cleanupErrors.push(`用例22删除项目返回 HTTP ${removed.status}`)
      } catch {
        cleanupErrors.push('用例22删除项目请求异常')
      }
    }
    if (userId) {
      try {
        // 删除用户的接口不检查用户状态，不必先恢复启用。
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/user', { ids: [userId] })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例22删除用户返回 HTTP ${removed.status}`)
        }
      } catch {
        cleanupErrors.push('用例22删除用户请求异常')
      }
    }
  }
  expect(cleanupErrors).toEqual([])
})

test('23 负责人被停用后，另一名管理员不能卸任（WI15 修复后形态）', async () => {
  const admin = state.admin!
  const username = `${PREFIX}wi15m23`
  const password = randomBytes(12).toString('hex')
  const cleanupErrors: string[] = []
  let userId = ''
  let projectId = ''
  try {
    userId = await createPlainUser(admin, username, password, [state.roleA])
    projectId = await createProject(admin, `${PREFIX}wi15_p23`, userId)
    await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      `/wdata/projects/${projectId}/members`,
      { userId: state.memberId },
      '用例23添加套件成员'
    )
    const roles = (await requireData(
      BUSINESS_URL!,
      admin,
      'GET',
      `/wdata/projects/${projectId}/roles`,
      undefined,
      '用例23读取项目角色'
    )) as Array<{ id: number | string; code: string }>
    const gly = roles.find(role => role.code === 'gly')
    if (!gly) throw new Error('用例23的项目角色里没有 gly')
    const glyId = String(gly.id)
    await requireData(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${state.memberId}/roles`,
      { roleIds: [glyId] },
      '用例23授予套件成员 gly'
    )
    await disableUser(admin, userId, false)
    // 修复后：判定只计入 ContiNew 中仍启用的管理员，负责人 M 已停用时撤销另一名管理员被 409 拒绝。
    const revoked = await apiCall(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${state.memberId}/roles`,
      { roleIds: [] }
    )
    expect(revoked.status).toBe(409)
    expect(revoked.envelope?.msg).toBe('至少保留一名项目管理员')
    const membersWhileDisabled = (await requireData(
      BUSINESS_URL!,
      admin,
      'GET',
      `/wdata/projects/${projectId}/members`,
      undefined,
      '用例23读取项目成员'
    )) as Array<{ userId: string; roles: Array<{ code: string }> }>
    const memberRow = membersWhileDisabled.find(member => member.userId === state.memberId)
    expect(memberRow?.roles.some(role => role.code === 'gly')).toBe(true)
    await disableUser(admin, userId, true)
    await requireData(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${state.memberId}/roles`,
      { roleIds: [] },
      '用例23恢复 M 后卸任成员'
    )
  } finally {
    // 清理第一步：把 M 恢复为启用（幂等），之后才能移除仍持有 gly 的成员并删除项目。
    try {
      if (userId) await disableUser(admin, userId, true)
    } catch {
      cleanupErrors.push('用例23恢复用户启用失败')
    }
    try {
      if (projectId && state.memberId) {
        const removed = await apiCall(
          BUSINESS_URL!,
          admin,
          'DELETE',
          `/wdata/projects/${projectId}/members/${state.memberId}`
        )
        if (removed.status !== 200 && removed.status !== 404) {
          cleanupErrors.push(`用例23移除成员返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例23移除成员请求异常')
    }
    try {
      if (projectId) {
        const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${projectId}`)
        if (removed.status !== 200) cleanupErrors.push(`用例23删除项目返回 HTTP ${removed.status}`)
      }
    } catch {
      cleanupErrors.push('用例23删除项目请求异常')
    }
    try {
      if (userId) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/user', { ids: [userId] })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例23删除用户返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例23删除用户请求异常')
    }
  }
  expect(cleanupErrors).toEqual([])
})

// WI15 用例 25 的平台角色 R：四个目录（基础管理、项目管理、数据资产、数据连接）+ …003 至 …016
//（项目与成员、项目角色的全部 14 个权限码）+ …020（数据源查询）+ …025（数据源分配）。
// …003（att:project:list）满足身份查询的目录权限前置条件；14 个项目权限码齐全是卸任能走到
// 最后的前提——非超级管理员卸任时 assign 以被撤角色的全部权限调用 requireDelegable，
// 平台权限缺任何一个都会得到 403「不能授予本人不具备的权限」。
const ROLE_R_MENUS = [
  '900000000000000001',
  '900000000000000002',
  '900000000000000017',
  '900000000000000018',
  '900000000000000003',
  '900000000000000004',
  '900000000000000005',
  '900000000000000006',
  '900000000000000007',
  '900000000000000008',
  '900000000000000009',
  '900000000000000010',
  '900000000000000011',
  '900000000000000012',
  '900000000000000013',
  '900000000000000014',
  '900000000000000015',
  '900000000000000016',
  '900000000000000020',
  '900000000000000025'
]
// WI15 用例 26 的平台角色 S：两个目录 + 移除成员（…010）、分配成员角色（…011）、项目角色列表（…012），
// 六个目录权限码里的任何一个都不含。
const ROLE_S_MENUS = [
  '900000000000000001',
  '900000000000000002',
  '900000000000000010',
  '900000000000000011',
  '900000000000000012'
]

/** 在用例内创建平台角色（不调用 createPlatformRole：它会把新角色的编号写进 state.roleA/roleB）。 */
async function createAdHocPlatformRole(
  admin: AdminSession,
  name: string,
  code: string,
  menuIds: string[]
): Promise<string> {
  const created = await requireData(
    ADMIN_URL!,
    admin,
    'POST',
    '/system/role',
    { name, code, sort: 91, description: 'WI15 权限套件', dataScope: 1 },
    `创建平台角色 ${name}`
  )
  const id = String((created as { id: number | string }).id)
  await requireData(
    ADMIN_URL!,
    admin,
    'PUT',
    `/system/role/${id}/permission`,
    { roleId: id, menuIds, menuCheckStrictly: false },
    `授予角色 ${name} 菜单`
  )
  return id
}

/** 读取项目里 code 为 gly 的角色编号。 */
async function glyRoleId(admin: AdminSession, projectId: string, label: string): Promise<string> {
  const roles = (await requireData(
    BUSINESS_URL!,
    admin,
    'GET',
    `/wdata/projects/${projectId}/roles`,
    undefined,
    `${label}读取项目角色`
  )) as Array<{ id: number | string; code: string }>
  const gly = roles.find(role => role.code === 'gly')
  if (!gly) throw new Error(`${label}的项目角色里没有 gly`)
  return String(gly.id)
}

/** 断言给定用户在项目成员列表里仍持有 gly。 */
async function expectHoldsGly(admin: AdminSession, projectId: string, userId: string, label: string): Promise<void> {
  const members = (await requireData(
    BUSINESS_URL!,
    admin,
    'GET',
    `/wdata/projects/${projectId}/members`,
    undefined,
    `${label}读取项目成员`
  )) as Array<{ userId: string; roles: Array<{ code: string }> }>
  const row = members.find(member => member.userId === userId)
  expect(row?.roles.some(role => role.code === 'gly')).toBe(true)
}

test('24 被停用的管理员可以被撤销', async () => {
  const admin = state.admin!
  const managerName = `${PREFIX}wi15m24`
  const managerPassword = randomBytes(12).toString('hex')
  const adminName = `${PREFIX}wi15a24`
  const adminPassword = randomBytes(12).toString('hex')
  const cleanupErrors: string[] = []
  let managerId = ''
  let adminUserId = ''
  let projectId = ''
  try {
    managerId = await createPlainUser(admin, managerName, managerPassword, [state.roleA])
    adminUserId = await createPlainUser(admin, adminName, adminPassword, [state.roleA])
    projectId = await createProject(admin, `${PREFIX}wi15_p24`, managerId)
    await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      `/wdata/projects/${projectId}/members`,
      { userId: adminUserId },
      '用例24添加成员 A'
    )
    const glyId = await glyRoleId(admin, projectId, '用例24')
    await requireData(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${adminUserId}/roles`,
      { roleIds: [glyId] },
      '用例24授予 A gly'
    )
    await disableUser(admin, adminUserId, false)
    // A 已停用、不再是有效管理员：撤销 A 的管理员角色放行，M 仍持有 gly。
    const revoked = await apiCall(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${adminUserId}/roles`,
      { roleIds: [] }
    )
    expect(revoked.status).toBe(200)
    await expectHoldsGly(admin, projectId, managerId, '用例24')
  } finally {
    try {
      if (projectId && adminUserId) {
        const removed = await apiCall(
          BUSINESS_URL!,
          admin,
          'DELETE',
          `/wdata/projects/${projectId}/members/${adminUserId}`
        )
        if (removed.status !== 200 && removed.status !== 404) {
          cleanupErrors.push(`用例24移除 A 返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例24移除 A 请求异常')
    }
    try {
      if (projectId) {
        const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${projectId}`)
        if (removed.status !== 200) cleanupErrors.push(`用例24删除项目返回 HTTP ${removed.status}`)
      }
    } catch {
      cleanupErrors.push('用例24删除项目请求异常')
    }
    try {
      const ids = [adminUserId, managerId].filter(Boolean)
      if (ids.length > 0) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/user', { ids })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例24删除用户返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例24删除用户请求异常')
    }
  }
  expect(cleanupErrors).toEqual([])
})

test('25 非超级管理员的项目管理员作为操作者：负责人被停用时卸任被拒，恢复后放行', async () => {
  const admin = state.admin!
  const operatorName = `${PREFIX}wi15a25`
  const operatorPassword = randomBytes(12).toString('hex')
  const managerName = `${PREFIX}wi15m25`
  const managerPassword = randomBytes(12).toString('hex')
  const cleanupErrors: string[] = []
  let operatorId = ''
  let managerId = ''
  let projectId = ''
  let roleId = ''
  try {
    roleId = await createAdHocPlatformRole(admin, 'WI15项目管理员', 'wi15_proj_admin', ROLE_R_MENUS)
    operatorId = await createPlainUser(admin, operatorName, operatorPassword, [roleId])
    managerId = await createPlainUser(admin, managerName, managerPassword, [state.roleA])
    projectId = await createProject(admin, `${PREFIX}wi15_p25`, managerId)
    await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      `/wdata/projects/${projectId}/members`,
      { userId: operatorId },
      '用例25添加成员 A'
    )
    const glyId = await glyRoleId(admin, projectId, '用例25')
    await requireData(
      BUSINESS_URL!,
      admin,
      'PUT',
      `/wdata/projects/${projectId}/members/${operatorId}/roles`,
      { roleIds: [glyId] },
      '用例25授予 A gly'
    )
    await disableUser(admin, managerId, false)
    // A 持有 …003（目录权限）与全部 14 个项目权限码；负责人 M 停用后其他管理员都无效，卸任 409。
    const operator = await userSession(operatorName, operatorPassword)
    const denied = await apiCall(
      BUSINESS_URL!,
      operator,
      'PUT',
      `/wdata/projects/${projectId}/members/${operatorId}/roles`,
      { roleIds: [] }
    )
    expect(denied.status).toBe(409)
    expect(denied.envelope?.msg).toBe('至少保留一名项目管理员')
    await disableUser(admin, managerId, true)
    await requireData(
      BUSINESS_URL!,
      operator,
      'PUT',
      `/wdata/projects/${projectId}/members/${operatorId}/roles`,
      { roleIds: [] },
      '用例25恢复 M 后 A 卸任'
    )
  } finally {
    // 清理第一步：把 M 恢复为启用（幂等）——否则移除仍持有 gly 的成员会被修复后的规则挡住。
    try {
      if (managerId) await disableUser(admin, managerId, true)
    } catch {
      cleanupErrors.push('用例25恢复用户启用失败')
    }
    try {
      if (projectId && operatorId) {
        const removed = await apiCall(
          BUSINESS_URL!,
          admin,
          'DELETE',
          `/wdata/projects/${projectId}/members/${operatorId}`
        )
        if (removed.status !== 200 && removed.status !== 404) {
          cleanupErrors.push(`用例25移除 A 返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例25移除 A 请求异常')
    }
    try {
      if (projectId) {
        const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${projectId}`)
        if (removed.status !== 200) cleanupErrors.push(`用例25删除项目返回 HTTP ${removed.status}`)
      }
    } catch {
      cleanupErrors.push('用例25删除项目请求异常')
    }
    try {
      const ids = [operatorId, managerId].filter(Boolean)
      if (ids.length > 0) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/user', { ids })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例25删除用户返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例25删除用户请求异常')
    }
    try {
      if (roleId) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/role', { ids: [roleId] })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例25删除角色返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例25删除角色请求异常')
    }
  }
  expect(cleanupErrors).toEqual([])
})

test('26 没有人员目录权限的操作者被本地拒绝，且直调身份查询接口读不到用户', async () => {
  const admin = state.admin!
  const operatorName = `${PREFIX}wi15b26`
  const operatorPassword = randomBytes(12).toString('hex')
  const managerName = `${PREFIX}wi15m26`
  const managerPassword = randomBytes(12).toString('hex')
  const memberName = `${PREFIX}wi15a26`
  const memberPassword = randomBytes(12).toString('hex')
  const cleanupErrors: string[] = []
  let operatorId = ''
  let managerId = ''
  let memberId = ''
  let projectId = ''
  let roleId = ''
  try {
    roleId = await createAdHocPlatformRole(admin, 'WI15无目录权限', 'wi15_no_dir', ROLE_S_MENUS)
    operatorId = await createPlainUser(admin, operatorName, operatorPassword, [roleId])
    managerId = await createPlainUser(admin, managerName, managerPassword, [state.roleA])
    memberId = await createPlainUser(admin, memberName, memberPassword, [state.roleA])
    projectId = await createProject(admin, `${PREFIX}wi15_p26`, managerId)
    await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      `/wdata/projects/${projectId}/members`,
      { userId: memberId },
      '用例26添加成员 A'
    )
    await requireData(
      BUSINESS_URL!,
      admin,
      'POST',
      `/wdata/projects/${projectId}/members`,
      { userId: operatorId },
      '用例26添加成员 B'
    )
    const glyId = await glyRoleId(admin, projectId, '用例26')
    for (const userId of [memberId, operatorId]) {
      await requireData(
        BUSINESS_URL!,
        admin,
        'PUT',
        `/wdata/projects/${projectId}/members/${userId}/roles`,
        { roleIds: [glyId] },
        '用例26授予成员 gly'
      )
    }
    const operator = await userSession(operatorName, operatorPassword)
    // B 卸任：其他管理员列表非空，但 B 没有六个目录权限码里的任何一个，被业务服务本地 403 拒绝。
    const deniedResign = await apiCall(
      BUSINESS_URL!,
      operator,
      'PUT',
      `/wdata/projects/${projectId}/members/${operatorId}/roles`,
      { roleIds: [] }
    )
    expect(deniedResign.status).toBe(403)
    expect(deniedResign.envelope?.msg).toBe('当前账号没有人员目录权限，不能撤销或移除项目管理员')
    await expectHoldsGly(admin, projectId, operatorId, '用例26')
    // B 移除 A：同一个 403，A 仍持有 gly。
    const deniedRemove = await apiCall(
      BUSINESS_URL!,
      operator,
      'DELETE',
      `/wdata/projects/${projectId}/members/${memberId}`
    )
    expect(deniedRemove.status).toBe(403)
    expect(deniedRemove.envelope?.msg).toBe('当前账号没有人员目录权限，不能撤销或移除项目管理员')
    await expectHoldsGly(admin, projectId, memberId, '用例26')
    // B 直调 Admin 的身份查询接口：目录权限不足时 Admin 的全局响应把覆盖层抛出的 403 转成 HTTP 200 加
    // 失败信封（不是 403），业务侧因此会把它映射成 400「用户不存在或已停用」——这是业务服务在本地先做
    // 目录权限校验的理由。实测形态在这里钉成断言：套件通过就是真实栈上的取证。
    const lookup = await apiCall(ADMIN_URL!, operator, 'GET', `/wdata-identity/users/${managerId}`)
    expect(lookup.status).toBe(200)
    expect(lookup.envelope?.success).toBe(false)
    expect(lookup.envelope?.msg).toBe('服务器异常，请联系管理员')
    expect(lookup.envelope?.data).toBeFalsy()
  } finally {
    try {
      if (projectId && memberId) {
        const removed = await apiCall(
          BUSINESS_URL!,
          admin,
          'DELETE',
          `/wdata/projects/${projectId}/members/${memberId}`
        )
        if (removed.status !== 200 && removed.status !== 404) {
          cleanupErrors.push(`用例26移除 A 返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例26移除 A 请求异常')
    }
    try {
      if (projectId && operatorId) {
        const removed = await apiCall(
          BUSINESS_URL!,
          admin,
          'DELETE',
          `/wdata/projects/${projectId}/members/${operatorId}`
        )
        if (removed.status !== 200 && removed.status !== 404) {
          cleanupErrors.push(`用例26移除 B 返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例26移除 B 请求异常')
    }
    try {
      if (projectId) {
        const removed = await apiCall(BUSINESS_URL!, admin, 'DELETE', `/wdata/projects/${projectId}`)
        if (removed.status !== 200) cleanupErrors.push(`用例26删除项目返回 HTTP ${removed.status}`)
      }
    } catch {
      cleanupErrors.push('用例26删除项目请求异常')
    }
    try {
      const ids = [operatorId, managerId, memberId].filter(Boolean)
      if (ids.length > 0) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/user', { ids })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例26删除用户返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例26删除用户请求异常')
    }
    try {
      if (roleId) {
        const removed = await apiCall(ADMIN_URL!, admin, 'DELETE', '/system/role', { ids: [roleId] })
        if (removed.status !== 200 || removed.envelope?.success !== true) {
          cleanupErrors.push(`用例26删除角色返回 HTTP ${removed.status}`)
        }
      }
    } catch {
      cleanupErrors.push('用例26删除角色请求异常')
    }
  }
  expect(cleanupErrors).toEqual([])
})
