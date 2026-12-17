import { useQuery } from '@tanstack/react-query'

import { ElementSubTable } from '@/routes/(main)/(app)/modeling/-components/element-sub-table'
import { ruleTypeLabels, type RuleRel, type RuleType } from '@/lib/api/modeling'
import { addElementRule, deleteElementRule, listElementRules, updateElementRule } from '@/lib/api/modeling'

type RuleForm = {
  type: string
  ruleCode: string
  ruleName: string
  status: string
  dimensionType: string
  ruleDescription: string
  errDescription: string
  suggestion: string
  whereClause: string
  ruleType: string
  remark: string
}

const RULE_TYPE_OPTIONS = (Object.keys(ruleTypeLabels) as RuleType[]).map(value => ({
  value,
  label: ruleTypeLabels[value]
}))

const STATUS_OPTIONS = [
  { value: '1', label: '上线' },
  { value: '0', label: '下线' }
]

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

/** The audit and cleansing rules related to an element, each registered by its rule code. */
export function RuleRelTab({ elementId, canEdit }: { readonly elementId: string; readonly canEdit: boolean }) {
  const rules = useQuery({
    queryKey: ['modeling-element-rules', elementId],
    queryFn: ({ signal }) => listElementRules(elementId, signal)
  })
  const rows = rules.data ?? []

  return (
    <ElementSubTable<RuleRel, RuleForm>
      columns={[
        { key: 'type', header: '规则类型', render: row => ruleTypeLabels[row.type] },
        { key: 'ruleCode', header: '规则编码', render: row => row.ruleCode },
        { key: 'ruleName', header: '规则名称', render: row => row.ruleName },
        { key: 'status', header: '状态', render: row => (row.status === '1' ? '上线' : '下线') },
        { key: 'dimensionType', header: '规则维度', render: row => text(row.dimensionType) },
        { key: 'ruleDescription', header: '规则描述', render: row => text(row.ruleDescription) },
        { key: 'errDescription', header: '错误描述', render: row => text(row.errDescription) },
        { key: 'suggestion', header: '修复建议', render: row => text(row.suggestion) },
        { key: 'whereClause', header: 'where 条件', render: row => text(row.whereClause) },
        { key: 'ruleType', header: '规则分类', render: row => text(row.ruleType) }
      ]}
      fields={[
        { key: 'type', label: '规则类型', maxLength: 1, options: RULE_TYPE_OPTIONS },
        { key: 'ruleCode', label: '规则编码', maxLength: 32 },
        { key: 'ruleName', label: '规则名称', maxLength: 128 },
        { key: 'status', label: '状态', maxLength: 1, options: STATUS_OPTIONS },
        { key: 'dimensionType', label: '规则维度', maxLength: 32, optional: true },
        { key: 'ruleDescription', label: '规则描述', maxLength: 512, optional: true },
        { key: 'errDescription', label: '错误描述', maxLength: 512, optional: true },
        { key: 'suggestion', label: '修复建议', maxLength: 512, optional: true },
        { key: 'whereClause', label: 'where 条件', maxLength: 512, optional: true },
        { key: 'ruleType', label: '规则分类', maxLength: 32, optional: true },
        { key: 'remark', label: '备注', maxLength: 512, optional: true }
      ]}
      rows={rows}
      rowId={row => row.id}
      describe={row => `规则「${row.ruleCode} ${row.ruleName}」的关联`}
      formOf={row => ({
        type: row.type,
        ruleCode: row.ruleCode,
        ruleName: row.ruleName,
        status: row.status,
        dimensionType: row.dimensionType ?? '',
        ruleDescription: row.ruleDescription ?? '',
        errDescription: row.errDescription ?? '',
        suggestion: row.suggestion ?? '',
        whereClause: row.whereClause ?? '',
        ruleType: row.ruleType ?? '',
        remark: row.remark ?? ''
      })}
      canEdit={canEdit}
      addLabel="关联规则"
      noun="规则关联"
      queryKey={['modeling-element-rules', elementId]}
      onAdd={form => addElementRule(elementId, toInput(form))}
      onUpdate={(id, form) => updateElementRule(elementId, id, toInput(form))}
      onRemove={id => deleteElementRule(elementId, id)}
    />
  )
}

function toInput(form: RuleForm) {
  return {
    type: form.type as RuleType,
    ruleCode: form.ruleCode,
    ruleName: form.ruleName,
    status: form.status as '0' | '1',
    dimensionType: form.dimensionType || null,
    ruleDescription: form.ruleDescription || null,
    errDescription: form.errDescription || null,
    suggestion: form.suggestion || null,
    whereClause: form.whereClause || null,
    ruleType: form.ruleType || null,
    remark: form.remark || null
  }
}
