import { http, ApiError } from '@/lib/http'
import type { Page } from '@/lib/api/project'

const datasourceRequest = { handleForbiddenLocally: true } as const

export const dataSourceTypes = ['PostgreSQL', 'Doris'] as const
export type DataSourceType = (typeof dataSourceTypes)[number]
export type DataSourceSort = 'createTime,desc' | 'createTime,asc'
export type DataSourceSslMode = 'disable' | 'require' | 'verify-full'

/** Form option labels and the detail drawer share this mapping. */
export const dataSourceSslModeLabels: Record<DataSourceSslMode, string> = {
  disable: '不启用',
  require: '加密连接',
  'verify-full': '验证服务器证书和主机名'
}

/**
 * The server-provided reason of a failed connection test, or null when the request layer generated
 * its own fallback text (network errors carry no HTTP status).
 */
export function testFailureReason(error: unknown): string | null {
  if (error instanceof ApiError && typeof error.status === 'number' && error.message !== '') {
    return error.message
  }
  return null
}
export type DataSourceInput = {
  datasourceName: string
  datasourceType: DataSourceType
  ip: string
  port: number
  database: string
  schema: string
  username: string
  password: string | null
  sslMode: DataSourceSslMode
  description: string
  remark: string
  validFlag: '0' | '1'
  projectIds: string[]
}

export type DataSource = Omit<DataSourceInput, 'password' | 'remark'> & {
  id: string
  remark: string | null
  hasPassword: boolean
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type DataSourceTable = { name: string; type: string; remarks: string | null }
export type DataSourceColumn = {
  name: string
  type: string
  size: number | null
  scale: number | null
  nullable: boolean
  remarks: string | null
  primaryKey: boolean | null
  ordinal: number
  defaultValue: string | null
}

export type DataSourceListQuery = {
  page: number
  size: number
  name?: string
  datasourceType?: DataSourceType
  sort?: DataSourceSort
}

export function listDataSources(query: DataSourceListQuery, signal?: AbortSignal) {
  return http.get<Page<DataSource>>('/wdata/datasources', { query, signal, ...datasourceRequest })
}

export function getDataSource(id: string) {
  return http.get<DataSource>(`/wdata/datasources/${encodeURIComponent(id)}`, datasourceRequest)
}

export async function saveDataSource(id: string | null, input: DataSourceInput): Promise<void> {
  if (id) await http.put<void>(`/wdata/datasources/${encodeURIComponent(id)}`, input, datasourceRequest)
  else await http.post<{ id: string }>('/wdata/datasources', input, datasourceRequest)
}

export function deleteDataSource(id: string) {
  return deleteDataSources([id])
}

/** One request for the whole batch: the server deletes every id or none of them. */
export function deleteDataSources(ids: string[]) {
  return http.del<void>(`/wdata/datasources/${ids.map(encodeURIComponent).join(',')}`, datasourceRequest)
}

export function changeDataSourceStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/datasources/${encodeURIComponent(id)}/status`,
    { validFlag },
    {
      ...datasourceRequest,
      silent: true
    }
  )
}

export function testDataSource(input: DataSourceInput, id?: string) {
  return http.post<void>(
    '/wdata/datasources/test',
    { ...input, ...(id ? { id } : {}) },
    {
      ...datasourceRequest,
      silent: true
    }
  )
}

export function listDataSourceSchemas(id: string, projectId: string, signal?: AbortSignal) {
  return http.get<string[]>(`/wdata/datasources/${encodeURIComponent(id)}/schemas`, {
    ...datasourceRequest,
    query: { projectId },
    signal
  })
}

export function listDataSourceTables(id: string, projectId: string, schema: string, signal?: AbortSignal) {
  return http.get<DataSourceTable[]>(`/wdata/datasources/${encodeURIComponent(id)}/tables`, {
    ...datasourceRequest,
    query: { projectId, schema },
    signal
  })
}

export function listDataSourceColumns(
  id: string,
  projectId: string,
  schema: string,
  table: string,
  signal?: AbortSignal
) {
  return http.get<DataSourceColumn[]>(`/wdata/datasources/${encodeURIComponent(id)}/columns`, {
    ...datasourceRequest,
    query: { projectId, schema, table },
    signal
  })
}
