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

export type DataElementType = '1' | '2'

export const dataElementTypeLabels: Record<DataElementType, string> = {
  '1': '数据元',
  '2': '代码表'
}

/** qData's `column_type` dictionary, as the server validates it. */
export const dataElementColumnTypes: readonly string[] = [
  'TINYINT',
  'INTEGER',
  'BIGINT',
  'DECIMAL',
  'NUMERIC',
  'FLOAT',
  'DOUBLE',
  'NUMBER',
  'CHAR',
  'VARCHAR',
  'VARCHAR2',
  'TEXT',
  'DATE',
  'TIMESTAMP',
  'DATETIME'
] as const

export type DataElementInput = {
  name: string
  engName: string
  catCode: string
  type: DataElementType
  columnType: string | null
  status: '0' | '1' | null
  ownerUserId: string | null
  description: string | null
  remark: string | null
  /** Optional: the registered standard the element follows. */
  documentId: string | null
}

export type DataElement = {
  id: string
  name: string
  engName: string
  catCode: string
  categoryName: string | null
  type: DataElementType
  columnType: string | null
  status: '0' | '1'
  description: string | null
  documentId: string | null
  ownerUserId: string | null
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type DataElementListQuery = {
  page: number
  size: number
  name?: string
  engName?: string
  type?: DataElementType
  catCode?: string
  status?: '0' | '1'
  sort?: 'id,asc' | 'id,desc' | 'createTime,asc' | 'createTime,desc' | 'updateTime,asc' | 'updateTime,desc'
}

export function listDataElements(query: DataElementListQuery, signal?: AbortSignal) {
  return http.get<Page<DataElement>>('/wdata/modeling/data-elements', { ...modelingRequest, query, signal })
}

export function getDataElement(id: string, signal?: AbortSignal) {
  return http.get<DataElement>(`/wdata/modeling/data-elements/${encodeURIComponent(id)}`, {
    ...modelingRequest,
    signal
  })
}

export function createDataElement(input: DataElementInput) {
  return http.post<{ id: string }>('/wdata/modeling/data-elements', input, modelingRequest)
}

export function updateDataElement(id: string, input: DataElementInput) {
  return http.put<void>(`/wdata/modeling/data-elements/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeDataElementStatus(id: string, status: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/data-elements/${encodeURIComponent(id)}/status`,
    { validFlag: status },
    { ...modelingRequest, silent: true }
  )
}

export type CodeInput = {
  codeValue: string
  codeName: string
  remark: string | null
}

export type CodeRow = {
  id: string
  dataElementId: string
  codeValue: string
  codeName: string
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type CodeMapInput = {
  originalValue: string
  codeValue: string
  remark: string | null
}

export type CodeMap = {
  id: string
  dataElementId: string
  originalValue: string
  codeValue: string
  codeName: string | null
  remark: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

function elementPath(id: string, suffix: string) {
  return `/wdata/modeling/data-elements/${encodeURIComponent(id)}${suffix}`
}

export function listElementCodes(elementId: string, signal?: AbortSignal) {
  return http.get<CodeRow[]>(elementPath(elementId, '/codes'), { ...modelingRequest, signal })
}

export function addElementCode(elementId: string, input: CodeInput) {
  return http.post<{ id: string }>(elementPath(elementId, '/codes'), input, modelingRequest)
}

export function updateElementCode(elementId: string, codeId: string, input: CodeInput) {
  return http.put<void>(elementPath(elementId, `/codes/${encodeURIComponent(codeId)}`), input, modelingRequest)
}

export function deleteElementCode(elementId: string, codeId: string) {
  return http.del<void>(elementPath(elementId, `/codes/${encodeURIComponent(codeId)}`), modelingRequest)
}

export function listElementCodeMaps(elementId: string, signal?: AbortSignal) {
  return http.get<CodeMap[]>(elementPath(elementId, '/code-maps'), { ...modelingRequest, signal })
}

export function addElementCodeMap(elementId: string, input: CodeMapInput) {
  return http.post<{ id: string }>(elementPath(elementId, '/code-maps'), input, modelingRequest)
}

export function updateElementCodeMap(elementId: string, mapId: string, input: CodeMapInput) {
  return http.put<void>(elementPath(elementId, `/code-maps/${encodeURIComponent(mapId)}`), input, modelingRequest)
}

export function deleteElementCodeMap(elementId: string, mapId: string) {
  return http.del<void>(elementPath(elementId, `/code-maps/${encodeURIComponent(mapId)}`), modelingRequest)
}

export type RuleType = '1' | '2'

export const ruleTypeLabels: Record<RuleType, string> = {
  '1': '稽核规则',
  '2': '清洗规则'
}

/** A rule is registered by code with a snapshot; the rule itself belongs to the rule domain. */
export type RuleRelInput = {
  type: RuleType
  ruleCode: string
  ruleName: string
  /** `1` online, `0` offline. */
  status: '0' | '1'
  dimensionType: string | null
  ruleDescription: string | null
  errDescription: string | null
  suggestion: string | null
  whereClause: string | null
  ruleType: string | null
  remark: string | null
}

export type RuleRel = RuleRelInput & {
  id: string
  dataElementId: string
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type DiscoverableDatasource = {
  id: string
  name: string
  type: string
  /** The one database the datasource is registered with. */
  database: string
}

export type AssetRelInput = {
  projectId: string
  datasourceId: string
  tableName: string
  columnName: string
  remark: string | null
}

export type AssetRel = {
  id: string
  dataElementId: string
  datasourceId: string
  datasourceName: string
  datasourceType: string
  tableName: string
  columnName: string
  columnType: string | null
  remark: string | null
  createBy: string | null
  createTime: string
}

export function listElementRules(elementId: string, signal?: AbortSignal) {
  return http.get<RuleRel[]>(elementPath(elementId, '/rules'), { ...modelingRequest, signal })
}

export function addElementRule(elementId: string, input: RuleRelInput) {
  return http.post<{ id: string }>(elementPath(elementId, '/rules'), input, modelingRequest)
}

export function updateElementRule(elementId: string, relId: string, input: RuleRelInput) {
  return http.put<void>(elementPath(elementId, `/rules/${encodeURIComponent(relId)}`), input, modelingRequest)
}

export function deleteElementRule(elementId: string, relId: string) {
  return http.del<void>(elementPath(elementId, `/rules/${encodeURIComponent(relId)}`), modelingRequest)
}

/** The datasources the caller may discover in the project, decided by the datasource domain. */
export function listDiscoverableDatasources(elementId: string, projectId: string, signal?: AbortSignal) {
  return http
    .get<{ id: number | string; name: string; type: string; database: string }[]>(
      elementPath(elementId, '/assets/discoverable'),
      { ...modelingRequest, query: { projectId }, signal }
    )
    .then(items =>
      items.map(item => ({ id: String(item.id), name: item.name, type: item.type, database: item.database }))
    )
}

export function listElementAssets(elementId: string, signal?: AbortSignal) {
  return http.get<AssetRel[]>(elementPath(elementId, '/assets'), { ...modelingRequest, signal })
}

export function addElementAsset(elementId: string, input: AssetRelInput) {
  return http.post<{ id: string }>(elementPath(elementId, '/assets'), input, modelingRequest)
}

export function deleteElementAsset(elementId: string, relId: string) {
  return http.del<void>(elementPath(elementId, `/assets/${encodeURIComponent(relId)}`), modelingRequest)
}

export type StandardType = '1' | '2' | '3' | '4'

export const standardTypeLabels: Record<StandardType, string> = {
  '1': '国家标准',
  '2': '行业标准',
  '3': '地方标准',
  '4': '团体标准'
}

export type StandardStatus = '1' | '2' | '3' | '4' | '5' | '6'

export const standardStatusLabels: Record<StandardStatus, string> = {
  '1': '草案',
  '2': '即将实施',
  '3': '现行',
  '4': '修订中',
  '5': '过渡期',
  '6': '废止'
}

export type StandardInput = {
  code: string
  name: string
  type: StandardType
  status: StandardStatus
  catCode: string | null
  issuingAgency: string | null
  version: string | null
  releaseDate: string | null
  implementationDate: string | null
  abolitionDate: string | null
  fileUrl: string | null
  fileName: string | null
  description: string | null
  remark: string | null
}

export type Standard = StandardInput & {
  id: string
  categoryName: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type StandardListQuery = {
  page: number
  size: number
  code?: string
  name?: string
  type?: StandardType
  status?: StandardStatus
  sort?:
    | 'id,asc'
    | 'id,desc'
    | 'code,asc'
    | 'code,desc'
    | 'createTime,asc'
    | 'createTime,desc'
    | 'updateTime,asc'
    | 'updateTime,desc'
}

export function listStandards(query: StandardListQuery, signal?: AbortSignal) {
  return http.get<Page<Standard>>('/wdata/modeling/standards', { ...modelingRequest, query, signal })
}

export function getStandard(id: string, signal?: AbortSignal) {
  return http.get<Standard>(`/wdata/modeling/standards/${encodeURIComponent(id)}`, { ...modelingRequest, signal })
}

export function createStandard(input: StandardInput) {
  return http.post<{ id: string }>('/wdata/modeling/standards', input, modelingRequest)
}

export function updateStandard(id: string, input: StandardInput) {
  return http.put<void>(`/wdata/modeling/standards/${encodeURIComponent(id)}`, input, modelingRequest)
}

export type ElementRef = {
  id: string
  name: string
  engName: string
  type: DataElementType
  status: '0' | '1'
}

export function listStandardElements(standardId: string, signal?: AbortSignal) {
  return http.get<ElementRef[]>(`/wdata/modeling/standards/${encodeURIComponent(standardId)}/elements`, {
    ...modelingRequest,
    signal
  })
}

export type ModelTableType = '1' | '2' | '3' | '4'

export const modelTableTypeLabels: Record<ModelTableType, string> = {
  '1': '明细表',
  '2': '汇总表',
  '3': '维度表',
  '4': '应用表'
}

export const MODEL_STATUS_LABELS: Record<'0' | '1', string> = {
  '0': '未发布',
  '1': '已发布'
}

export type ModelInput = {
  modelName: string
  modelComment: string
  catCode: string
  tableType: ModelTableType
  validFlag: '0' | '1'
  contact: string | null
  contactNumber: string | null
  description: string | null
  documentId: string | null
  remark: string | null
  /** A non-application table takes the first three; an application table takes the theme domain. */
  dataLayerId: string | null
  dataDomainId: string | null
  businessCategoryId: string | null
  themeDomainId: string | null
}

export type Model = ModelInput & {
  id: string
  categoryName: string | null
  status: '0' | '1'
  createType: '1' | '2'
  datasourceId: string | null
  dataLayerName: string | null
  dataDomainName: string | null
  businessCategoryName: string | null
  businessCategoryCode: string | null
  themeDomainName: string | null
  themeDomainCode: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type ModelListQuery = {
  page: number
  size: number
  keyword?: string
  catCode?: string
  tableType?: ModelTableType
  createType?: '1' | '2'
  status?: '0' | '1'
  validFlag?: '0' | '1'
  sort?:
    | 'id,asc'
    | 'id,desc'
    | 'modelName,asc'
    | 'modelName,desc'
    | 'createTime,asc'
    | 'createTime,desc'
    | 'updateTime,asc'
    | 'updateTime,desc'
}

export function listModels(query: ModelListQuery, signal?: AbortSignal) {
  return http.get<Page<Model>>('/wdata/modeling/models', { ...modelingRequest, query, signal })
}

export function getModel(id: string, signal?: AbortSignal) {
  return http.get<Model>(`/wdata/modeling/models/${encodeURIComponent(id)}`, { ...modelingRequest, signal })
}

export function createModel(input: ModelInput) {
  return http.post<{ id: string }>('/wdata/modeling/models', input, modelingRequest)
}

export function updateModel(id: string, input: ModelInput) {
  return http.put<void>(`/wdata/modeling/models/${encodeURIComponent(id)}`, input, modelingRequest)
}

export function changeModelStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(
    `/wdata/modeling/models/${encodeURIComponent(id)}/status`,
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export type ModelColumnInput = {
  engName: string
  cnName: string | null
  columnType: string
  columnLength: number | null
  columnScale: number | null
  defaultValue: string | null
  pkFlag: '0' | '1'
  requiredFlag: '0' | '1'
  sortOrder: number | null
  dataElemId: string | null
  validFlag: '0' | '1'
  remark: string | null
}

export type ModelColumn = ModelColumnInput & {
  id: string
  modelId: string
  dataElementName: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

function modelPath(id: string, suffix: string) {
  return `/wdata/modeling/models/${encodeURIComponent(id)}${suffix}`
}

export function listModelColumns(modelId: string, signal?: AbortSignal) {
  return http.get<ModelColumn[]>(modelPath(modelId, '/columns'), { ...modelingRequest, signal })
}

export function addModelColumn(modelId: string, input: ModelColumnInput) {
  return http.post<{ id: string }>(modelPath(modelId, '/columns'), input, modelingRequest)
}

export function updateModelColumn(modelId: string, columnId: string, input: ModelColumnInput) {
  return http.put<void>(modelPath(modelId, `/columns/${encodeURIComponent(columnId)}`), input, modelingRequest)
}

export function changeModelColumnStatus(modelId: string, columnId: string, validFlag: '0' | '1') {
  return http.patch<void>(
    modelPath(modelId, `/columns/${encodeURIComponent(columnId)}/status`),
    { validFlag },
    { ...modelingRequest, silent: true }
  )
}

export type ModelRef = {
  id: string
  modelName: string
  modelComment: string
  tableType: ModelTableType
  status: '0' | '1'
  validFlag: '0' | '1'
}

export function listBusinessCategoryModels(categoryId: string, signal?: AbortSignal) {
  return http.get<ModelRef[]>(`/wdata/modeling/business-categories/${encodeURIComponent(categoryId)}/models`, {
    ...modelingRequest,
    signal
  })
}

export function listStandardModels(standardId: string, signal?: AbortSignal) {
  return http.get<ModelRef[]>(`/wdata/modeling/standards/${encodeURIComponent(standardId)}/models`, {
    ...modelingRequest,
    signal
  })
}

export type MaterializationStatus = '1' | '2' | '3' | '4' | '5'

/** qData's five values: not created, creating, succeeded, failed, already exists. */
export const materializationStatusLabels: Record<MaterializationStatus, string> = {
  '1': '未创建',
  '2': '创建中',
  '3': '成功',
  '4': '失败',
  '5': '已存在'
}

export type Materialization = {
  id: string
  modelId: string
  modelName: string
  modelAlias: string
  datasourceId: string
  datasourceName: string
  datasourceDatabase: string
  status: MaterializationStatus
  message: string | null
  sqlCommand: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type MaterializationInput = {
  modelId: string
  datasourceId: string
  projectId: string
}

export type MaterializationPreview = {
  database: string
  table: string
  ddl: string
  present: boolean
}

export function listMaterializations(query: { page: number; size: number }, signal?: AbortSignal) {
  return http.get<Page<Materialization>>('/wdata/modeling/model-materializations', {
    ...modelingRequest,
    query,
    signal
  })
}

export function getMaterialization(id: string, signal?: AbortSignal) {
  return http.get<Materialization>(`/wdata/modeling/model-materializations/${encodeURIComponent(id)}`, {
    ...modelingRequest,
    signal
  })
}

/** The Doris datasources the caller may use in the project; each carries the database it is registered with. */
export function listMaterializationDatasources(projectId: string, signal?: AbortSignal) {
  return http
    .get<{ id: number | string; name: string; type: string; database: string }[]>(
      '/wdata/modeling/model-materializations/discoverable',
      { ...modelingRequest, query: { projectId }, signal }
    )
    .then(items =>
      items.map(item => ({ id: String(item.id), name: item.name, type: item.type, database: item.database }))
    )
}

export function previewMaterialization(input: MaterializationInput) {
  return http.post<MaterializationPreview>('/wdata/modeling/model-materializations/preview', input, modelingRequest)
}

export function createMaterialization(input: MaterializationInput) {
  return http.post<{ id: string }>('/wdata/modeling/model-materializations', input, modelingRequest)
}

export function retryMaterialization(id: string, projectId: string) {
  return http.post<Materialization>(
    `/wdata/modeling/model-materializations/${encodeURIComponent(id)}/retry`,
    { projectId },
    modelingRequest
  )
}

export function recheckMaterialization(id: string, projectId: string) {
  return http.post<Materialization>(
    `/wdata/modeling/model-materializations/${encodeURIComponent(id)}/recheck`,
    { projectId },
    modelingRequest
  )
}

/** Logical deletes; the server answers 409 while something still refers to the record. */
export function deleteDataLayer(id: string) {
  return http.del<void>(`/wdata/modeling/data-layers/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteThemeDomain(id: string) {
  return http.del<void>(`/wdata/modeling/theme-domains/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteDataDomain(id: string) {
  return http.del<void>(`/wdata/modeling/data-domains/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteBusinessCategory(id: string) {
  return http.del<void>(`/wdata/modeling/business-categories/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteCategory(id: string) {
  return http.del<void>(`/wdata/modeling/categories/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteDataElement(id: string) {
  return http.del<void>(`/wdata/modeling/data-elements/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteStandard(id: string) {
  return http.del<void>(`/wdata/modeling/standards/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteModel(id: string) {
  return http.del<void>(`/wdata/modeling/models/${encodeURIComponent(id)}`, modelingRequest)
}

export function deleteModelColumn(modelId: string, columnId: string) {
  return http.del<void>(modelPath(modelId, `/columns/${encodeURIComponent(columnId)}`), modelingRequest)
}
