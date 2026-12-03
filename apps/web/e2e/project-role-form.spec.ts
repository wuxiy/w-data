import { expect, test } from '@playwright/test'

test('新增项目角色默认可提交并携带选中权限', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  await page.addInitScript(() => {
    sessionStorage.setItem('continew.access-token', 'fixture-only-token')
    sessionStorage.setItem('continew.tenant-id', '0')
  })
  await page.routeWebSocket('**/*', () => {})

  const project = {
    id: '1',
    name: '角色测试',
    managerId: '1',
    description: '',
    validFlag: '1',
    remark: '',
    code: null,
    createBy: 'fixture',
    createTime: '2026-01-01T00:00:00Z',
    updateBy: 'fixture',
    updateTime: '2026-01-01T00:00:00Z',
    schedulerStatus: 'PENDING',
    permissions: ['*:*:*']
  }
  const systemRole = {
    id: '1',
    name: '项目管理员',
    code: 'gly',
    sort: 1,
    status: '0',
    description: null,
    permissions: ['att:project:query'],
    system: true
  }
  let savedRole: Record<string, unknown> | undefined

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
              title: '基础管理',
              path: '/basic',
              children: [{ id: '2', parentId: '1', type: 2, title: '项目管理', path: '/basic/project' }]
            }
          ]
        }
      })
    if (url.pathname === '/api/system/common/dict/option/site')
      return route.fulfill({ json: { success: true, data: [] } })
    if (url.pathname === '/api/wdata/projects' || url.pathname === '/api/wdata/projects/current')
      return route.fulfill({ json: { success: true, data: { list: [project], total: 1 } } })
    if (url.pathname === '/api/wdata-identity/users/lookup')
      return route.fulfill({
        json: { success: true, data: [{ id: '1', username: 'fixture', nickname: '测试用户', phone: null }] }
      })
    if (url.pathname === '/api/wdata/projects/1/roles') {
      if (request.method() === 'GET') return route.fulfill({ json: { success: true, data: [systemRole] } })
      savedRole = request.postDataJSON()
      return route.fulfill({ json: { success: true, data: { id: '2' } } })
    }
    if (url.pathname === '/api/wdata/projects/1/role-permissions')
      return route.fulfill({
        json: {
          success: true,
          data: [
            { code: 'att:project:query', label: '查看项目', group: '项目管理' },
            { code: 'att:project:edit', label: '修改项目', group: '项目管理' }
          ]
        }
      })
    if (url.pathname.startsWith('/api/') || ['fetch', 'xhr'].includes(request.resourceType()))
      return route.abort('blockedbyclient')
    return route.continue()
  })

  await page.goto('/basic/project')
  await page.getByRole('button', { name: '成员' }).click()
  await page.getByRole('tab', { name: '项目角色' }).click()
  await page.getByRole('button', { name: '新增角色' }).click()

  await expect(page.getByLabel('角色名称 *')).toHaveValue('')
  await expect(page.getByLabel('显示顺序')).toHaveValue('1')
  await page.getByLabel('角色名称 *').fill('查看项目')
  await page.getByLabel('权限字符 *').fill('v')
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled()
  await page.getByLabel('权限字符 *').fill('viewer')
  await page.getByLabel('显示顺序').fill('0')
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeDisabled()
  await page.getByLabel('显示顺序').fill('1')
  await page.getByRole('checkbox', { name: '查看项目' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()

  await expect(page.getByText('角色已创建')).toBeVisible()
  expect(savedRole).toMatchObject({
    name: '查看项目',
    code: 'viewer',
    sort: 1,
    status: '0',
    permissions: ['att:project:query']
  })
})
