import { http } from '@/lib/http'
import type { Page } from '@/lib/api/project'

const modelingRequest = { handleForbiddenLocally: true } as const

export type DataLayerCategory = '1' | '2' | '3'

/** qData dict `dm_data_layer_category`: 1 source, 2 common, 3 application. */
export const dataLayerCategories: readonly DataLayerCategory[] = ['1', '2', '3'] as const

export const dataLayerCategoryLabels: Record<DataLayerCategory, string> = {
  '1': '贴源层',
  '2': '公共层',
  '3': '应用层'
}

export type DataLayerInput = {
  name: string
  engName: string
  category: DataLayerCategory
  ownerUserId: string
  description: string | null
  remark: string | null
}

export type DataLayerSpecification = {
  id: string
  dataLayerId: string
  prefixName: string
  businessEngName: string
  ownerUserId: string
  status: '0' | '1'
  description: string | null
}

export type DataLayerSpecificationInput = {
  prefixName: string
  businessEngName: string
  ownerUserId: string
  status: '0' | '1'
  description: string | null
}

export type DataLayer = {
  id: string
  name: string
  engName: string
  category: DataLayerCategory
  ownerUserId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  specification: DataLayerSpecification | null
}

export type DataLayerListQuery = {
  page: number
  size: number
  name?: string
  category?: DataLayerCategory
  sort?: 'id,asc' | 'id,desc' | 'createTime,asc' | 'createTime,desc' | 'updateTime,asc' | 'updateTime,desc'
}

export function listDataLayers(query: DataLayerListQuery, signal?: AbortSignal) {
  return http.get<Page<DataLayer>>('/wdata/modeling/data-layers', { ...modelingRequest, query, signal })
}

export function createDataLayer(input: DataLayerInput) {
  return http.post<{ id: string }>('/wdata/modeling/data-layers', input, modelingRequest)
}

export function updateDataLayer(id: string, input: DataLayerInput) {
  return http.put<void>(`/wdata/modeling/data-layers/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeDataLayerStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/data-layers/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export function getDataLayerSpecification(id: string, signal?: AbortSignal) {
  return http.get<DataLayerSpecification>(`/wdata/modeling/data-layers/${encodeURIComponent(id)}/specification`, {
    ...modelingRequest,
    signal
  })
}

export function updateDataLayerSpecification(id: string, input: DataLayerSpecificationInput) {
  return http.put<void>(`/wdata/modeling/data-layers/${encodeURIComponent(id)}/specification`, input, modelingRequest)
}

export type DataLayerTreeItem = {
  id: string
  name: string
  engName: string
  validFlag: '0' | '1'
}

export type DataLayerTreeGroup = {
  category: DataLayerCategory
  label: string
  layers: DataLayerTreeItem[]
}

export function getLayerTree(signal?: AbortSignal) {
  return http.get<DataLayerTreeGroup[]>('/wdata/modeling/data-layers/tree', { ...modelingRequest, signal })
}

export type ThemeDomainInput = {
  name: string
  engName: string
  parentId: string
  dataLayerId: string
  ownerUserId: string
  description: string | null
  remark: string | null
}

export type ThemeDomain = {
  id: string
  parentId: string
  code: string
  name: string
  engName: string
  dataLayerId: string
  dataLayerName: string | null
  ownerUserId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  children: ThemeDomain[]
}

export function getThemeDomainTree(signal?: AbortSignal) {
  return http.get<ThemeDomain[]>('/wdata/modeling/theme-domains', { ...modelingRequest, signal })
}

export function createThemeDomain(input: ThemeDomainInput) {
  return http.post<{ id: string }>('/wdata/modeling/theme-domains', input, modelingRequest)
}

export function updateThemeDomain(id: string, input: ThemeDomainInput) {
  return http.put<void>(`/wdata/modeling/theme-domains/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeThemeDomainStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/theme-domains/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export type DataDomainInput = {
  name: string
  engName: string
  ownerUserId: string
  description: string | null
  remark: string | null
}

export type DataDomain = {
  id: string
  name: string
  engName: string
  ownerUserId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type DataDomainListQuery = {
  page: number
  size: number
  name?: string
  engName?: string
  sort?: 'id,asc' | 'id,desc' | 'createTime,asc' | 'createTime,desc' | 'updateTime,asc' | 'updateTime,desc'
}

export function listDataDomains(query: DataDomainListQuery, signal?: AbortSignal) {
  return http.get<Page<DataDomain>>('/wdata/modeling/data-domains', { ...modelingRequest, query, signal })
}

export function createDataDomain(input: DataDomainInput) {
  return http.post<{ id: string }>('/wdata/modeling/data-domains', input, modelingRequest)
}

export function updateDataDomain(id: string, input: DataDomainInput) {
  return http.put<void>(`/wdata/modeling/data-domains/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeDataDomainStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/data-domains/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export type CategoryInput = {
  code: string
  name: string
  parentId: string
  sortOrder: number | null
  description: string | null
  remark: string | null
}

export type Category = {
  id: string
  parentId: string
  code: string
  name: string
  sortOrder: number
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  children: Category[]
}

export function getCategoryTree(signal?: AbortSignal) {
  return http.get<Category[]>('/wdata/modeling/categories', { ...modelingRequest, signal })
}

export function createCategory(input: CategoryInput) {
  return http.post<{ id: string }>('/wdata/modeling/categories', input, modelingRequest)
}

export function updateCategory(id: string, input: CategoryInput) {
  return http.put<void>(`/wdata/modeling/categories/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeCategoryStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/categories/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export type DataDomainRef = {
  id: string
  name: string | null
  engName: string | null
}

export type BusinessCategoryInput = {
  parentId: string
  name: string
  engName: string
  dataDomainIds: string[]
  sortOrder: number | null
  ownerUserId: string
  description: string | null
  remark: string | null
}

export type BusinessCategory = {
  id: string
  parentId: string
  code: string
  name: string
  engName: string
  sortOrder: number
  ownerUserId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  dataDomains: DataDomainRef[]
  children: BusinessCategory[]
}

export function getBusinessCategoryTree(signal?: AbortSignal) {
  return http.get<BusinessCategory[]>('/wdata/modeling/business-categories', { ...modelingRequest, signal })
}

export function getBusinessCategory(id: string, signal?: AbortSignal) {
  return http.get<BusinessCategory>(`/wdata/modeling/business-categories/${encodeURIComponent(id)}`, {
    ...modelingRequest,
    signal
  })
}

export function createBusinessCategory(input: BusinessCategoryInput) {
  return http.post<{ id: string }>('/wdata/modeling/business-categories', input, modelingRequest)
}

export function updateBusinessCategory(id: string, input: BusinessCategoryInput) {
  return http.put<void>(`/wdata/modeling/business-categories/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeBusinessCategoryStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/business-categories/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}
