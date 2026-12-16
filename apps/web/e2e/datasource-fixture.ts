import type { Page } from '@playwright/test'

type FixtureRow = {
  id: string
  datasourceName: string
  datasourceType: 'PostgreSQL' | 'Doris'
  ip: string
  port: number
  database: string
  schema: string
  username: string
  sslMode: 'disable' | 'require' | 'verify-full'
  description: string
  remark: string
  validFlag: '0' | '1'
  projectIds: string[]
  hasPassword: boolean
  createBy: string
  createTime: string
  updateBy: string
  updateTime: string
}

const source: FixtureRow = {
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
  remark: '测试备注',
  validFlag: '1',
  projectIds: ['1', '2'],
  hasPassword: true,
  createBy: 'fixture',
  createTime: '2026-01-01T00:00:00Z',
  updateBy: 'fixture',
  updateTime: '2026-01-01T00:00:00Z'
}

const dorisSource: FixtureRow = {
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

function buildMultiPageRows(count: number): FixtureRow[] {
  const baseMs = Date.parse('2026-01-01T00:00:00Z')
  return Array.from({ length: count }, (_, index) => {
    const seq = String(index + 1).padStart(2, '0')
    const isDoris = index % 2 === 1
    const timestamp = new Date(baseMs + index * 86_400_000).toISOString()
    return {
      id: String(101 + index),
      datasourceName: `合成连接-${seq}`,
      datasourceType: isDoris ? 'Doris' : 'PostgreSQL',
      ip: `node-${seq}.example`,
      port: isDoris ? 9030 : 5432,
      database: `db_${seq}`,
      schema: isDoris ? `db_${seq}` : 'public',
      username: 'reader',
      sslMode: 'disable',
      description: `说明-${seq}`,
      remark: `备注-${seq}`,
      validFlag: isDoris ? '0' : '1',
      projectIds: ['1'],
      hasPassword: true,
      createBy: 'fixture',
      createTime: timestamp,
      updateBy: 'fixture',
      updateTime: timestamp
    }
  })
}

function sortRows(items: FixtureRow[], sort: string | null): FixtureRow[] {
  const direction = sort === 'createTime,asc' ? 1 : -1
  return [...items].sort((left, right) => {
    const timeDiff = Date.parse(left.createTime) - Date.parse(right.createTime)
    if (timeDiff !== 0) return timeDiff * direction
    return (Number(left.id) - Number(right.id)) * direction
  })
}

export type FixtureProject = {
  id: string
  name: string
  managerId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  code: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  schedulerStatus: 'PENDING' | 'UNKNOWN' | 'LINKED' | 'FAILED' | 'LEGACY' | null
  schedulerCanRecheck: boolean
  permissions: string[]
}

export type FixturePerson = {
  id: string
  username: string
  nickname: string
  phone: string | null
}

export type StatusMode = 'normal' | 'hold' | { status: number; msg: string }
export type DeleteMode = 'normal' | 'hold' | { status: number; msg: string }
export type ListMode = 'normal' | 'hold' | 'fail'
export type PeopleMode = 'normal' | 'fail' | 'forbidden'
export type FailureMode = { status: number; msg: string }

const defaultPeople: FixturePerson[] = [
  { id: '101', username: 'alice', nickname: '张研', phone: '138****0001' },
  { id: '102', username: 'bob', nickname: '李数', phone: '139****0002' }
]

function makeFixtureProject(partial: Partial<FixtureProject> & { id: string; name: string }): FixtureProject {
  return {
    managerId: '101',
    description: null,
    validFlag: '1',
    remark: null,
    code: null,
    createBy: 'fixture',
    createTime: '2026-01-01T00:00:00Z',
    updateBy: 'fixture',
    updateTime: '2026-01-01T00:00:00Z',
    schedulerStatus: 'PENDING',
    schedulerCanRecheck: false,
    permissions: ['*:*:*'],
    ...partial
  }
}

export async function installFixture(
  page: Page,
  origin: string,
  options: {
    failTest?: boolean | FailureMode
    failSave?: boolean | FailureMode
    primaryKey?: boolean | null
    paginated?: boolean
    permissions?: string[]
    twoRows?: boolean
    initialValidFlag?: '0' | '1'
    initialProjectIds?: string[]
    multiPageCount?: number
    initialListMode?: ListMode
    detailRow?: Partial<FixtureRow>
    projects?: Array<Partial<FixtureProject> & { id: string; name: string }>
    people?: FixturePerson[]
    peopleMode?: PeopleMode
    peopleSearchMode?: PeopleMode
  } = {}
) {
  const queries: URLSearchParams[] = []
  const projectQueries: URLSearchParams[] = []
  const saves: Array<{ method: string; body: Record<string, unknown> }> = []
  const statusChanges: Array<{ method: string; path: string; body: Record<string, unknown> }> = []
  const deletes: Array<{ method: string; path: string }> = []
  const metadataUrls: string[] = []
  let popupAttempts = 0
  const failureMode = (value: boolean | FailureMode | undefined, fallback: FailureMode): 'normal' | FailureMode =>
    value === undefined || value === false ? 'normal' : value === true ? fallback : value
  let testFailure = failureMode(options.failTest, { status: 400, msg: '测试失败' })
  let saveFailure = failureMode(options.failSave, { status: 500, msg: '保存失败' })
  const initialSourceProjects = options.initialProjectIds ?? source.projectIds
  let rows: FixtureRow[] =
    options.multiPageCount !== undefined
      ? buildMultiPageRows(options.multiPageCount)
      : options.twoRows
        ? [
            {
              ...source,
              validFlag: options.initialValidFlag ?? source.validFlag,
              projectIds: [...initialSourceProjects]
            },
            { ...dorisSource, projectIds: [...dorisSource.projectIds] }
          ]
        : [
            {
              ...source,
              validFlag: options.initialValidFlag ?? source.validFlag,
              projectIds: [...initialSourceProjects]
            }
          ]
  if (options.detailRow && rows[0]) rows[0] = { ...rows[0], ...options.detailRow }
  const projectRows: FixtureProject[] = (options.projects ?? [{ id: '1', name: '项目甲', managerId: '101' }]).map(
    makeFixtureProject
  )
  const peopleRows: FixturePerson[] = (options.people ?? defaultPeople).map(person => ({ ...person }))
  let peopleMode: PeopleMode = options.peopleMode ?? 'normal'
  let peopleSearchMode: PeopleMode | null = options.peopleSearchMode ?? null
  let detail = rows[0]
  let listMode: ListMode = options.initialListMode ?? 'normal'
  let releaseList: (() => void) | undefined
  let detailMode: 'normal' | 'hold' | 'fail' = 'normal'
  let detailRequests = 0
  let releaseDetail: (() => void) | undefined
  let statusMode: StatusMode = 'normal'
  let releaseStatus: (() => void) | undefined
  let deleteMode: DeleteMode = 'normal'
  let releaseDelete: (() => void) | undefined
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
    if (url.pathname === '/api/wdata/projects/current' && request.method() === 'GET') {
      projectQueries.push(url.searchParams)
      const projectName = url.searchParams.get('name')?.trim().toLowerCase() ?? ''
      const managerId = url.searchParams.get('managerId')?.trim() ?? ''
      const pageNum = Math.max(Number(url.searchParams.get('page') ?? '1') || 1, 1)
      const pageSize = Math.max(Number(url.searchParams.get('size') ?? '100') || 100, 1)
      const filtered = projectRows.filter(
        project =>
          (!projectName || project.name.toLowerCase().includes(projectName)) &&
          (!managerId || project.managerId === managerId)
      )
      const start = (pageNum - 1) * pageSize
      const sliced = filtered.slice(start, start + pageSize).map(project => ({ ...project }))
      return route.fulfill({
        json: { success: true, data: { list: sliced, total: filtered.length } }
      })
    }
    if (url.pathname === '/api/wdata-identity/users/lookup' && request.method() === 'GET') {
      if (peopleMode === 'forbidden')
        return route.fulfill({ status: 403, json: { success: false, code: '403', msg: '拒绝访问' } })
      if (peopleMode === 'fail')
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '人员查询失败' } })
      const requestedIds = new Set(
        (url.searchParams.get('ids') ?? '')
          .split(',')
          .map(item => item.trim())
          .filter(Boolean)
      )
      const matched = peopleRows.filter(person => requestedIds.has(person.id)).map(person => ({ ...person }))
      return route.fulfill({ json: { success: true, data: matched } })
    }
    if (url.pathname === '/api/wdata-identity/users' && request.method() === 'GET') {
      const effectiveSearchMode = peopleSearchMode ?? peopleMode
      if (effectiveSearchMode === 'forbidden')
        return route.fulfill({ status: 403, json: { success: false, code: '403', msg: '拒绝访问' } })
      if (effectiveSearchMode === 'fail')
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '人员查询失败' } })
      const keyword = (url.searchParams.get('keyword') ?? '').trim().toLowerCase()
      const pageNum = Math.max(Number(url.searchParams.get('page') ?? '1') || 1, 1)
      const matched = peopleRows.filter(
        person =>
          !keyword || person.username.toLowerCase().includes(keyword) || person.nickname.toLowerCase().includes(keyword)
      )
      const start = (pageNum - 1) * 20
      const sliced = matched.slice(start, start + 20).map(person => ({ ...person }))
      return route.fulfill({ json: { success: true, data: { list: sliced, total: matched.length } } })
    }
    if (url.pathname === '/api/wdata/datasources/test') {
      if (testFailure !== 'normal') {
        return route.fulfill({
          status: testFailure.status,
          json: { success: false, code: String(testFailure.status), msg: testFailure.msg }
        })
      }
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources' && request.method() === 'GET') {
      queries.push(url.searchParams)
      if (listMode === 'hold') {
        await new Promise<void>(resolve => {
          releaseList = resolve
        })
      }
      if (listMode === 'fail') {
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '列表加载失败' } })
      }
      const type = url.searchParams.get('datasourceType')
      const name = url.searchParams.get('name')
      const sort = url.searchParams.get('sort')
      const pageNum = Math.max(Number(url.searchParams.get('page') ?? '1') || 1, 1)
      const pageSize = Math.max(Number(url.searchParams.get('size') ?? '10') || 10, 1)
      if (options.multiPageCount !== undefined || options.twoRows) {
        const filtered = sortRows(
          rows.filter(item => (!type || item.datasourceType === type) && (!name || item.datasourceName.includes(name))),
          sort
        )
        const start = (pageNum - 1) * pageSize
        const sliced = filtered.slice(start, start + pageSize).map(item => ({ ...item }))
        return route.fulfill({ json: { success: true, data: { list: sliced, total: filtered.length } } })
      }
      const total = options.paginated ? (type ? 12 : name ? 24 : 30) : rows.length
      // 单行模式下删光以后没有可回显的记录，返回空列表。
      const list = rows[0]
        ? [{ ...rows[0], datasourceType: (type as 'PostgreSQL' | 'Doris' | null) ?? rows[0].datasourceType }]
        : []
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
    // DELETE：路径里是逗号连接的编号串；正常模式移除这些记录，保持模式挂起到 releaseDelete，失败模式按给定状态码返回。
    const deleteMatch = /^\/api\/wdata\/datasources\/([^/]+)$/.exec(url.pathname)
    if (deleteMatch && request.method() === 'DELETE') {
      deletes.push({ method: request.method(), path: url.pathname })
      if (deleteMode === 'hold') {
        await new Promise<void>(resolve => {
          releaseDelete = resolve
        })
      }
      if (typeof deleteMode === 'object') {
        return route.fulfill({
          status: deleteMode.status,
          json: { success: false, code: String(deleteMode.status), msg: deleteMode.msg }
        })
      }
      const removed = new Set(deleteMatch[1].split(','))
      rows = rows.filter(item => !removed.has(item.id))
      return route.fulfill({ json: { success: true, data: null } })
    }
    if (url.pathname === '/api/wdata/datasources/31' && request.method() === 'PUT') {
      saves.push({ method: request.method(), body: request.postDataJSON() })
      if (saveFailure !== 'normal') {
        return route.fulfill({
          status: saveFailure.status,
          json: { success: false, code: String(saveFailure.status), msg: saveFailure.msg }
        })
      }
      detail = { ...detail, projectIds: request.postDataJSON().projectIds }
      rows[0] = detail
      return route.fulfill({ json: { success: true, data: null } })
    }
    // 详情按编号返回对应记录（含 Doris 行），使详情抽屉可对任意行断言。
    const detailMatch = /^\/api\/wdata\/datasources\/(\d+)$/.exec(url.pathname)
    if (detailMatch && request.method() === 'GET') {
      detailRequests += 1
      if (detailMode === 'hold') await new Promise<void>(resolve => (releaseDetail = resolve))
      if (detailMode === 'fail')
        return route.fulfill({ status: 500, json: { success: false, code: '500', msg: '详情读取失败' } })
      const found = rows.find(item => item.id === detailMatch[1])
      if (!found) return route.fulfill({ status: 404, json: { success: false, code: '404', msg: '数据源不存在' } })
      return route.fulfill({ json: { success: true, data: found } })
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
    projectQueries,
    statusChanges,
    deletes,
    metadataUrls,
    popupAttempts: () => popupAttempts,
    setListMode: (mode: ListMode) => (listMode = mode),
    releaseList: () => releaseList?.(),
    removeRow: (id: string) => {
      rows = rows.filter(item => item.id !== id)
    },
    setPeopleMode: (mode: PeopleMode) => (peopleMode = mode),
    setPeopleSearchMode: (mode: PeopleMode | null) => (peopleSearchMode = mode),
    setDetailMode: (mode: 'normal' | 'hold' | 'fail') => (detailMode = mode),
    detailRequests: () => detailRequests,
    releaseDetail: () => releaseDetail?.(),
    setStatusMode: (mode: StatusMode) => (statusMode = mode),
    releaseStatus: () => releaseStatus?.(),
    setDeleteMode: (mode: DeleteMode) => (deleteMode = mode),
    releaseDelete: () => releaseDelete?.(),
    setTestFailure: (mode: 'normal' | FailureMode) => (testFailure = mode),
    setSaveFailure: (mode: 'normal' | FailureMode) => (saveFailure = mode)
  }
}
