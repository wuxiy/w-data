import type { Page } from '@playwright/test'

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

const dorisSource = {
  id: '32',
  datasourceName: '分析连接',
  datasourceType: 'Doris',
  ip: 'doris.example',
  port: 9030,
  database: 'analytics',
  schema: 'analytics',
  username: 'olap_reader',
  sslMode: 'disable',
  description: 'Doris 测试数据源',
  remark: '',
  validFlag: '0',
  projectIds: ['1'],
  hasPassword: true,
  createBy: 'fixture',
  createTime: '2026-01-02T00:00:00Z',
  updateBy: 'fixture',
  updateTime: '2026-01-02T00:00:00Z'
}

export type StatusMode = 'normal' | 'hold' | { status: number; msg: string }

export async function installFixture(
  page: Page,
  origin: string,
  options: {
    failTest?: boolean
    failSave?: boolean
    primaryKey?: boolean | null
    paginated?: boolean
    permissions?: string[]
    twoRows?: boolean
    initialValidFlag?: '0' | '1'
  } = {}
) {
  const queries: URLSearchParams[] = []
  const saves: Array<{ method: string; body: Record<string, unknown> }> = []
  const statusChanges: Array<{ method: string; path: string; body: Record<string, unknown> }> = []
  const metadataUrls: string[] = []
  let popupAttempts = 0
  const rows = options.twoRows
    ? [
        { ...source, validFlag: options.initialValidFlag ?? source.validFlag, projectIds: [...source.projectIds] },
        { ...dorisSource, projectIds: [...dorisSource.projectIds] }
      ]
    : [{ ...source, validFlag: options.initialValidFlag ?? source.validFlag, projectIds: [...source.projectIds] }]
  let detail = rows[0]
  let detailMode: 'normal' | 'hold' | 'fail' = 'normal'
  let detailRequests = 0
  let releaseDetail: (() => void) | undefined
  let statusMode: StatusMode = 'normal'
  let releaseStatus: (() => void) | undefined
  const permissions = options.permissions ?? ['*:*:*']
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
          data: { id: 1, username: 'fixture', nickname: '测试用户', roles: [], permissions }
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
    if (url.pathname === '/api/wdata/datasources' && request.method() === 'GET') {
      queries.push(url.searchParams)
      const type = url.searchParams.get('datasourceType')
      const name = url.searchParams.get('name')
      if (options.twoRows) {
        const filtered = rows
          .filter(item => (!type || item.datasourceType === type) && (!name || item.datasourceName.includes(name)))
          .map(item => ({ ...item }))
        return route.fulfill({ json: { success: true, data: { list: filtered, total: filtered.length } } })
      }
      const total = options.paginated ? (type ? 12 : name ? 24 : 30) : rows.length
      const list = [{ ...rows[0], datasourceType: type ?? rows[0].datasourceType }]
      return route.fulfill({ json: { success: true, data: { list, total } } })
    }
    if (url.pathname === '/api/wdata/datasources' && request.method() === 'POST') {
      saves.push({ method: request.method(), body: request.postDataJSON() })
      return route.fulfill({ json: { success: true, data: { id: '32' } } })
    }
    const statusMatch = /^\/api\/wdata\/datasources\/([^/]+)\/status$/.exec(url.pathname)
    if (statusMatch && request.method() === 'PATCH') {
      const body = request.postDataJSON() as Record<string, unknown>
      statusChanges.push({ method: request.method(), path: url.pathname, body })
      if (statusMode === 'hold') {
        await new Promise<void>(resolve => {
          releaseStatus = resolve
        })
      }
      if (typeof statusMode === 'object') {
        return route.fulfill({
          status: statusMode.status,
          json: { success: false, code: String(statusMode.status), msg: statusMode.msg }
        })
      }
      const target = rows.find(item => item.id === statusMatch[1])
      if (target && (body.validFlag === '0' || body.validFlag === '1')) {
        target.validFlag = body.validFlag
      }
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources/31' && request.method() === 'PUT') {
      saves.push({ method: request.method(), body: request.postDataJSON() })
      if (options.failSave)
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '保存失败' } })
      detail = { ...detail, projectIds: request.postDataJSON().projectIds }
      rows[0] = detail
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
                primaryKey: options.primaryKey === undefined ? true : options.primaryKey,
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
    queries,
    statusChanges,
    metadataUrls,
    popupAttempts: () => popupAttempts,
    setDetailMode: (mode: 'normal' | 'hold' | 'fail') => (detailMode = mode),
    detailRequests: () => detailRequests,
    releaseDetail: () => releaseDetail?.(),
    setStatusMode: (mode: StatusMode) => (statusMode = mode),
    releaseStatus: () => releaseStatus?.()
  }
}
