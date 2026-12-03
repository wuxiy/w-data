import { expect, test } from '@playwright/test'

test('调度结果待确认时展示状态并阻止删除', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  await page.addInitScript(() => {
    sessionStorage.setItem('continew.access-token', 'fixture-only-token')
    sessionStorage.setItem('continew.tenant-id', '0')
  })
  await page.routeWebSocket('**/*', () => {})
  const project = {
    id: '1',
    name: '调度对账测试',
    managerId: '1',
    description: '',
    validFlag: '1',
    remark: '',
    code: null,
    createBy: 'fixture',
    createTime: '2026-01-01T00:00:00Z',
    updateBy: 'fixture',
    updateTime: '2026-01-01T00:00:00Z',
    schedulerStatus: 'UNKNOWN',
    schedulerCanRecheck: true,
    permissions: ['*:*:*']
  }
  let rechecked = false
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
    if (url.pathname === '/api/wdata/projects/1') return route.fulfill({ json: { success: true, data: project } })
    if (url.pathname === '/api/wdata/projects/1/scheduler/recheck' && request.method() === 'POST') {
      rechecked = true
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata-identity/users/lookup')
      return route.fulfill({
        json: { success: true, data: [{ id: '1', username: 'fixture', nickname: '测试用户', phone: null }] }
      })
    if (url.pathname.startsWith('/api/') || ['fetch', 'xhr'].includes(request.resourceType()))
      return route.abort('blockedbyclient')
    return route.continue()
  })
  await page.goto('/basic/project')
  const row = page.getByRole('row').filter({ hasText: '调度对账测试' })
  await expect(row.getByText('结果待确认')).toBeVisible()
  await expect(row.getByRole('button', { name: '删除' })).toBeDisabled()
  await row.getByRole('button', { name: '详情' }).click()
  await expect(page.getByText('结果待确认').last()).toBeVisible()
  await page.getByRole('button', { name: '重新核验调度项目' }).click()
  await expect(page.getByText('已安排重新核验')).toBeVisible()
  expect(rechecked).toBe(true)
})
