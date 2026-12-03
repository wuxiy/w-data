import { expect, test } from '@playwright/test'

test('项目状态先反馈，保存失败后恢复原状态', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin
  await page.addInitScript(() => {
    sessionStorage.setItem('continew.access-token', 'fixture-only-token')
    sessionStorage.setItem('continew.tenant-id', '0')
  })
  await page.routeWebSocket('**/*', () => {})
  let releaseRequest: (() => void) | undefined
  const hold = new Promise<void>(resolve => {
    releaseRequest = resolve
  })
  const project = {
    id: '1',
    name: '回退测试',
    managerId: '1',
    description: '',
    validFlag: '1',
    remark: '',
    code: null,
    createBy: 'fixture',
    createTime: '2026-01-01T00:00:00Z',
    updateBy: 'fixture',
    updateTime: '2026-01-01T00:00:00Z',
    permissions: ['*:*:*']
  }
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
    if (url.pathname === '/api/wdata/projects/1/status' && request.method() === 'PATCH') {
      await hold
      return route.fulfill({ status: 503, json: { success: false, msg: '测试保存失败' } })
    }
    if (url.pathname === '/api/wdata/projects' || url.pathname === '/api/wdata/projects/current')
      return route.fulfill({ json: { success: true, data: { list: [project], total: 1 } } })
    if (url.pathname === '/api/wdata-identity/users/lookup')
      return route.fulfill({
        json: { success: true, data: [{ id: '1', username: 'fixture', nickname: '测试用户', phone: null }] }
      })
    if (
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/hub/') ||
      ['fetch', 'xhr'].includes(request.resourceType())
    )
      return route.abort('blockedbyclient')
    return route.continue()
  })
  await page.goto('/basic/project')
  const status = page.getByRole('switch', { name: '回退测试状态' })
  await expect(status).toBeChecked()
  await status.click()
  await expect(status).not.toBeChecked()
  await expect(
    page.getByRole('row').filter({ hasText: '回退测试' }).getByRole('button', { name: '编辑' })
  ).toBeDisabled()
  releaseRequest?.()
  await expect(status).toBeChecked()
  await expect(
    page.getByRole('row').filter({ hasText: '回退测试' }).getByRole('button', { name: '编辑' })
  ).toBeEnabled()
})
