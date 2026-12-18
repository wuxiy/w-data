import { http } from '@/lib/http'
import type { Page } from '@/lib/api/project'

const qualityRequest = { handleForbiddenLocally: true } as const

/** qData's rule registry keys, in the wizard's order; the server validates each type's form. */
export const qualityRuleTypes: readonly {
  key: string
  label: string
  /** How many columns the rule checks: one, several, or two sides of a comparison. */
  columns: 'one' | 'many'
}[] = [
  { key: 'DECIMAL_PRECISION_VALIDATION', label: '数值精度校验', columns: 'one' },
  { key: 'CHARACTER_VALIDATION', label: '字符串类型校验', columns: 'one' },
  { key: 'LENGTH_VALIDATION', label: '字段长度范围校验', columns: 'one' },
  { key: 'NUMERIC_RANGE_VALIDATION', label: '数值字段范围校验', columns: 'one' },
  { key: 'ENUM_VALIDATION', label: '枚举值校验', columns: 'one' },
  { key: 'GROUP_FIELD_COMPLETENESS', label: '字段组完整性校验', columns: 'many' },
  { key: 'TIME_ORDER_VALIDATION', label: '时间字段先后顺序校验', columns: 'many' }
] as const

export const qualityRuleTypeLabels: Record<string, string> = Object.fromEntries(
  qualityRuleTypes.map(item => [item.key, item.label])
)

export type QualityTask = {
  id: string
  taskName: string
  catCode: string
  contactId: string | null
  description: string | null
  assetFlag: '0' | '1'
  assetId: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
}

export type QualityObjectInput = {
  name: string
  datasourceId: string
  tableName: string
}

export type QualityObjectRow = QualityObjectInput & { id: string }

export type QualityEvaluateInput = {
  objectName: string
  name: string
  ruleCode: string
  ruleName: string
  ruleType: string
  columns: string[]
  rule: Record<string, unknown>
  whereClause: string | null
  ruleDescription: string | null
}

export type QualityEvaluateRow = QualityEvaluateInput & { id: string; objectId: string }

export type QualityTaskInput = {
  taskName: string
  catCode: string
  contactId: number | null
  description: string | null
  assetId: number | null
  projectId: string
  objects: QualityObjectInput[]
  evaluates: QualityEvaluateInput[]
}

export type QualityTaskDetail = {
  task: QualityTask
  objects: QualityObjectRow[]
  evaluates: QualityEvaluateRow[]
}

export type DiscoverableSource = { id: string; name: string; type: string; database: string }

function toDiscoverable(
  items: { id: number | string; name: string; type: string; database: string }[]
): DiscoverableSource[] {
  return items.map(item => ({ id: String(item.id), name: item.name, type: item.type, database: item.database }))
}

export function listQualityTasks(query: { page: number; size: number; name?: string }, signal?: AbortSignal) {
  return http.get<Page<QualityTask>>('/wdata/quality/tasks', { ...qualityRequest, query, signal })
}

export function getQualityTask(id: string, signal?: AbortSignal) {
  return http.get<QualityTaskDetail>(`/wdata/quality/tasks/${encodeURIComponent(id)}`, {
    ...qualityRequest,
    signal
  })
}

export function listQualityDiscoverables(projectId: string, signal?: AbortSignal) {
  return http
    .get<{ id: number | string; name: string; type: string; database: string }[]>('/wdata/quality/tasks/discoverable', {
      ...qualityRequest,
      query: { projectId },
      signal
    })
    .then(toDiscoverable)
}

export function listQualityColumns(projectId: string, datasourceId: string, table: string, signal?: AbortSignal) {
  return http.get<string[]>('/wdata/quality/tasks/columns', {
    ...qualityRequest,
    query: { projectId, datasourceId, table },
    signal
  })
}

export function createQualityTask(input: QualityTaskInput) {
  return http.post<{ id: string }>('/wdata/quality/tasks', input, qualityRequest)
}

export function updateQualityTask(id: string, input: QualityTaskInput) {
  return http.put<void>(`/wdata/quality/tasks/${encodeURIComponent(id)}`, input, qualityRequest)
}
