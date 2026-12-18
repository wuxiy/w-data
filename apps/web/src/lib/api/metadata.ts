import { http } from '@/lib/http'
import type { Page } from '@/lib/api/project'

const metadataRequest = { handleForbiddenLocally: true } as const

export type CollectionScope = '1' | '2'

export const collectionScopeLabels: Record<CollectionScope, string> = {
  '1': '自定义库',
  '2': '整个数据源'
}

/** Instance status: 1 running, 2 failed, 3 interrupted (w-data), 9 succeeded. */
export const instanceStatusLabels: Record<
  string,
  { label: string; variant: 'default' | 'destructive' | 'outline' | 'secondary' }
> = {
  '1': { label: '运行中', variant: 'default' },
  '2': { label: '失败', variant: 'destructive' },
  '3': { label: '已中断', variant: 'outline' },
  '9': { label: '成功', variant: 'secondary' }
}

export type ScopeInput = {
  dbName: string
  schemaName: string | null
}

export type TaskScope = {
  id: string
  dbName: string
  schemaName: string | null
}

export type TaskInput = {
  name: string
  datasourceId: string
  collectionScope: CollectionScope
  scopes: ScopeInput[] | null
  leaderUserId: string | null
  description: string | null
  remark: string | null
}

export type CollectionTask = {
  id: string
  name: string
  datasourceId: string
  dbType: string
  leaderUserId: string
  collectionScope: CollectionScope
  scopes: TaskScope[]
  description: string | null
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type TaskListQuery = {
  page: number
  size: number
  name?: string
  sort?: 'id,asc' | 'id,desc' | 'createTime,asc' | 'createTime,desc' | 'updateTime,asc' | 'updateTime,desc'
}

export function listCollectionTasks(query: TaskListQuery, signal?: AbortSignal) {
  return http.get<Page<CollectionTask>>('/wdata/metadata/collection-tasks', { ...metadataRequest, query, signal })
}

export function getCollectionTask(id: string, signal?: AbortSignal) {
  return http.get<CollectionTask>(`/wdata/metadata/collection-tasks/${encodeURIComponent(id)}`, {
    ...metadataRequest,
    signal
  })
}

export function createCollectionTask(input: TaskInput, projectId: string) {
  return http.post<{ id: string }>('/wdata/metadata/collection-tasks', input, {
    ...metadataRequest,
    query: { projectId }
  })
}

export function updateCollectionTask(id: string, input: TaskInput, projectId: string) {
  return http.put<void>(`/wdata/metadata/collection-tasks/${encodeURIComponent(id)}`, input, {
    ...metadataRequest,
    query: { projectId }
  })
}

export function runCollectionTask(id: string, projectId: string) {
  return http.post<{ id: string }>(
    `/wdata/metadata/collection-tasks/${encodeURIComponent(id)}/run`,
    {},
    {
      ...metadataRequest,
      query: { projectId }
    }
  )
}

/** The datasources the caller may discover in the project; the task form's source picker. */
export function listDiscoverables(projectId: string, signal?: AbortSignal) {
  return http
    .get<{ id: number | string; name: string; type: string; database: string }[]>(
      '/wdata/metadata/collection-discoverables',
      { ...metadataRequest, query: { projectId }, signal }
    )
    .then(items =>
      items.map(item => ({ id: String(item.id), name: item.name, type: item.type, database: item.database }))
    )
}

export type CollectionInstance = {
  id: string
  taskId: string
  taskName: string
  collectionScope: CollectionScope
  triggerBy: string
  projectId: string
  totalCount: number
  successCount: number | null
  failCount: number | null
  failCause: string | null
  addCount: number | null
  delCount: number | null
  updateCount: number | null
  startTime: string
  endTime: string | null
  durationSeconds: number | null
  status: string
}

export type InstanceQuery = {
  page: number
  size: number
  taskId?: string
}

export function listCollectionInstances(query: InstanceQuery, signal?: AbortSignal) {
  return http.get<Page<CollectionInstance>>('/wdata/metadata/collection-instances', {
    ...metadataRequest,
    query,
    signal
  })
}

export type InstanceLog = {
  id: string
  instanceId: string
  time: string
  content: string
}

export function listInstanceLogs(instanceId: string, signal?: AbortSignal) {
  return http.get<InstanceLog[]>(`/wdata/metadata/collection-instances/${encodeURIComponent(instanceId)}/logs`, {
    ...metadataRequest,
    signal
  })
}

export type DbTreeRow = {
  id: string
  datasourceId: string
  dbType: string
  dbName: string
  schemaName: string | null
  status: string
  version: number
}

export function listMetadataDbs(signal?: AbortSignal) {
  return http.get<DbTreeRow[]>('/wdata/metadata/metadata-dbs', { ...metadataRequest, signal })
}

export type TableInfo = {
  id: string
  dbId: string
  datasourceId: string
  tableName: string
  tableComment: string | null
  dbName: string
  schemaName: string | null
  status: '0' | '1'
  version: number
  columnCount: number | null
  description: string | null
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type TableQuery = {
  page: number
  size: number
  dbId?: string
  name?: string
  status?: '0' | '1'
  sort?: 'id,asc' | 'id,desc' | 'tableName,asc' | 'tableName,desc' | 'updateTime,desc'
}

export function listMetadataTables(query: TableQuery, signal?: AbortSignal) {
  return http.get<Page<TableInfo>>('/wdata/metadata/metadata-tables', { ...metadataRequest, query, signal })
}

export type TableInput = {
  dbId: string
  tableName: string
  tableComment: string | null
  description: string | null
  remark: string | null
}

export function registerMetadataTable(input: TableInput) {
  return http.post<{ id: string }>('/wdata/metadata/metadata-tables', input, metadataRequest)
}

export function updateMetadataTable(id: string, input: TableInput) {
  return http.put<void>(`/wdata/metadata/metadata-tables/${encodeURIComponent(id)}`, input, metadataRequest)
}

export function changeMetadataTableStatus(id: string, status: '0' | '1') {
  return http.patch<void>(`/wdata/metadata/metadata-tables/${encodeURIComponent(id)}/status`, null, {
    ...metadataRequest,
    query: { status },
    silent: true
  })
}

export type ColumnRow = {
  id: string
  tableId: string
  columnName: string
  columnComment: string | null
  columnType: string | null
  columnLength: number | null
  columnScale: number | null
  pkFlag: string
  nullableFlag: string
  dataElemId: string | null
  status: string
  version: number
}

export type TableLogRow = {
  id: string
  tableId: string
  version: number
  instanceId: string | null
  tableName: string
  tableComment: string | null
  updateType: string
  updateMsg: string | null
  createTime: string
}

export function getMetadataTable(id: string, signal?: AbortSignal) {
  return http.get<TableInfo>(`/wdata/metadata/metadata-tables/${encodeURIComponent(id)}`, {
    ...metadataRequest,
    signal
  })
}

export function listMetadataTableColumns(id: string, signal?: AbortSignal) {
  return http.get<ColumnRow[]>(`/wdata/metadata/metadata-tables/${encodeURIComponent(id)}/columns`, {
    ...metadataRequest,
    signal
  })
}

export function listMetadataTableVersions(id: string, signal?: AbortSignal) {
  return http.get<TableLogRow[]>(`/wdata/metadata/metadata-tables/${encodeURIComponent(id)}/versions`, {
    ...metadataRequest,
    signal
  })
}

export function linkMetadataColumn(columnId: string, dataElemId: string | null) {
  return http.patch<void>(
    `/wdata/metadata/metadata-columns/${encodeURIComponent(columnId)}`,
    { dataElemId },
    metadataRequest
  )
}

export type ReleasedTableQuery = {
  page: number
  size: number
  dbId?: string
  name?: string
  sort?: 'tableName,asc' | 'tableName,desc' | 'id,asc' | 'id,desc'
}

export function listReleasedMetadataTables(query: ReleasedTableQuery, signal?: AbortSignal) {
  return http.get<Page<TableInfo>>('/wdata/metadata/released-metadata-tables', { ...metadataRequest, query, signal })
}

export function getReleasedMetadataTable(id: string, signal?: AbortSignal) {
  return http.get<TableInfo>(`/wdata/metadata/released-metadata-tables/${encodeURIComponent(id)}`, {
    ...metadataRequest,
    signal
  })
}

export function listReleasedMetadataTableColumns(id: string, signal?: AbortSignal) {
  return http.get<ColumnRow[]>(`/wdata/metadata/released-metadata-tables/${encodeURIComponent(id)}/columns`, {
    ...metadataRequest,
    signal
  })
}

export function listReleasedMetadataTableVersions(id: string, signal?: AbortSignal) {
  return http.get<TableLogRow[]>(`/wdata/metadata/released-metadata-tables/${encodeURIComponent(id)}/versions`, {
    ...metadataRequest,
    signal
  })
}
