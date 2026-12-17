import { useQuery } from '@tanstack/react-query'

import { ElementSubTable } from '@/routes/(main)/(app)/modeling/-components/element-sub-table'
import {
  addElementCode,
  deleteElementCode,
  listElementCodes,
  updateElementCode,
  type CodeRow
} from '@/lib/api/modeling'

type CodeForm = { codeValue: string; codeName: string; remark: string }

const FIELDS = [
  { key: 'codeValue', label: '代码值', maxLength: 32, placeholder: '如 1' },
  { key: 'codeName', label: '代码名称', maxLength: 128, placeholder: '如 男' },
  { key: 'remark', label: '备注', maxLength: 512, optional: true }
] as const

/** The code dictionary of a code table: value, name and remark per row. */
export function CodeDictTab({ elementId, canEdit }: { readonly elementId: string; readonly canEdit: boolean }) {
  const codes = useQuery({
    queryKey: ['modeling-element-codes', elementId],
    queryFn: ({ signal }) => listElementCodes(elementId, signal)
  })
  const rows = codes.data ?? []

  return (
    <ElementSubTable<CodeRow, CodeForm>
      columns={[
        { key: 'codeValue', header: '代码值', render: row => row.codeValue },
        { key: 'codeName', header: '代码名称', render: row => row.codeName },
        { key: 'remark', header: '备注', render: row => row.remark ?? '—' },
        { key: 'createTime', header: '创建时间', render: row => new Date(row.createTime).toLocaleString() }
      ]}
      fields={FIELDS.map(field => ({ ...field, key: field.key as keyof CodeForm }))}
      rows={rows}
      rowId={row => row.id}
      describe={row => `代码「${row.codeValue} ${row.codeName}」`}
      formOf={row => ({ codeValue: row.codeValue, codeName: row.codeName, remark: row.remark ?? '' })}
      canEdit={canEdit}
      addLabel="新增代码"
      noun="代码"
      queryKey={['modeling-element-codes', elementId]}
      onAdd={form => addElementCode(elementId, { ...form, remark: form.remark || null })}
      onUpdate={(id, form) => updateElementCode(elementId, id, { ...form, remark: form.remark || null })}
      onRemove={id => deleteElementCode(elementId, id)}
    />
  )
}
