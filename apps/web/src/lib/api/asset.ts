import { http } from '@/lib/http'
import type { Page } from '@/lib/api/project'

const assetRequest = { handleForbiddenLocally: true } as const

export type Asset = {
  id: string
  name: string
  catCode: string | null
  datasourceId: string
  datasourceName: string | null
  tableName: string
  tableComment: string | null
  dataCount: number | null
  fieldCount: number | null
  status: '1' | '2'
  tableType: string | null
  dataLayerId: string | null
  dataDomainId: string | null
  businessCategoryId: string | null
  themeDomainId: string | null
  description: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type AssetQuery = {
  page: number
  size: number
  name?: string
  status?: '1' | '2'
  tableType?: string
  catCode?: string
  sort?: 'id,asc' | 'id,desc' | 'name,asc' | 'name,desc' | 'createTime,desc'
}

export const tableTypeLabels: Record<string, string> = {
  '1': '明细表',
  '2': '汇总表',
  '3': '维度表',
  '4': '应用表'
}

export const assetStatusLabels: Record<'1' | '2', string> = {
  '1': '未发布',
  '2': '已发布'
}

export function listAssets(query: AssetQuery, signal?: AbortSignal) {
  return http.get<Page<Asset>>('/wdata/assets', { ...assetRequest, query, signal })
}

export type RegisterItemInput = {
  tableName: string
  assetName: string | null
  tableComment: string | null
}

export type RegisterInput = {
  projectId: string
  datasourceId: string
  catCode: string | null
  tableType: string | null
  dataLayerId: string | null
  dataDomainId: string | null
  businessCategoryId: string | null
  themeDomainId: string | null
  description: string | null
  items: RegisterItemInput[]
}

export function registerAssets(input: RegisterInput) {
  return http.post<{ id: string }[]>('/wdata/assets', input, assetRequest)
}

export function getAsset(id: string, signal?: AbortSignal) {
  return http.get<Asset>(`/wdata/assets/${encodeURIComponent(id)}`, { ...assetRequest, signal })
}

export function updateAsset(
  id: string,
  input: {
    name: string
    catCode: string | null
    tableType: string | null
    dataLayerId: string | null
    dataDomainId: string | null
    businessCategoryId: string | null
    themeDomainId: string | null
    description: string | null
  }
) {
  return http.put<void>(`/wdata/assets/${encodeURIComponent(id)}`, input, assetRequest)
}

export type AssetColumn = {
  id: string
  assetId: string
  columnName: string
  columnComment: string | null
  columnType: string | null
  columnLength: number | null
  columnScale: number | null
  pkFlag: string
  nullableFlag: string
  dataElemId: string | null
  description: string | null
}

export function listAssetColumns(id: string, signal?: AbortSignal) {
  return http.get<AssetColumn[]>(`/wdata/assets/${encodeURIComponent(id)}/columns`, {
    ...assetRequest,
    signal
  })
}

export function updateAssetColumn(
  columnId: string,
  input: {
    columnComment: string | null
    nullableFlag: string | null
    pkFlag: string | null
    dataElemId: string | null
    description: string | null
  }
) {
  return http.patch<void>(`/wdata/assets/columns/${encodeURIComponent(columnId)}`, input, assetRequest)
}

export type AssetPreview = {
  columns: { name: string; type: string }[]
  rows: (string | null)[][]
  truncated: boolean
}

export function previewAsset(id: string, projectId: string, signal?: AbortSignal) {
  return http.post<AssetPreview>(
    `/wdata/assets/${encodeURIComponent(id)}/preview`,
    { projectId },
    { ...assetRequest, signal }
  )
}

export type QueryResult = {
  outcome: 'COMPLETED' | 'REFUSED' | 'UNKNOWN'
  columns: { name: string; type: string }[] | null
  rows: (string | null)[][] | null
  truncated: boolean
  reason: string | null
  vendorCode: number | null
}

export function runDataQuery(
  input: {
    projectId: string
    datasourceId: string
    statement: string
    maxRows: number
  },
  signal?: AbortSignal
) {
  return http.post<QueryResult>('/wdata/assets/query', input, { ...assetRequest, signal })
}
