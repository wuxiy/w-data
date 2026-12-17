import { useQuery } from '@tanstack/react-query'

import { ElementSubTable } from '@/routes/(main)/(app)/modeling/-components/element-sub-table'
import {
  addElementCodeMap,
  deleteElementCodeMap,
  listElementCodeMaps,
  listElementCodes,
  updateElementCodeMap,
  type CodeMap
} from '@/lib/api/modeling'

type MapForm = { originalValue: string; codeValue: string; remark: string }

/** The code mappings of a code table: each original value maps to one entry of the code dictionary. */
export function CodeMapTab({ elementId, canEdit }: { readonly elementId: string; readonly canEdit: boolean }) {
  const maps = useQuery({
    queryKey: ['modeling-element-code-maps', elementId],
    queryFn: ({ signal }) => listElementCodeMaps(elementId, signal)
  })
  const codes = useQuery({
    queryKey: ['modeling-element-codes', elementId],
    queryFn: ({ signal }) => listElementCodes(elementId, signal)
  })
  const rows = maps.data ?? []
  // The target is picked from the dictionary, so the mapping can never point at a value that is not there.
  const options = (codes.data ?? []).map(code => ({
    value: code.codeValue,
    label: `${code.codeName}（${code.codeValue}）`
  }))

  return (
    <ElementSubTable<CodeMap, MapForm>
      columns={[
        { key: 'originalValue', header: '原始值', render: row => row.originalValue },
        { key: 'codeValue', header: '代码值', render: row => row.codeValue },
        { key: 'codeName', header: '代码名称', render: row => row.codeName ?? '—' },
        { key: 'remark', header: '备注', render: row => row.remark ?? '—' },
        { key: 'createTime', header: '创建时间', render: row => new Date(row.createTime).toLocaleString() }
      ]}
      fields={[
        { key: 'originalValue', label: '原始值', maxLength: 32, placeholder: '如 M' },
        { key: 'codeValue', label: '代码', maxLength: 32, options },
        { key: 'remark', label: '备注', maxLength: 512, optional: true }
      ]}
      rows={rows}
      rowId={row => row.id}
      describe={row => `映射「${row.originalValue} → ${row.codeValue}」`}
      formOf={row => ({ originalValue: row.originalValue, codeValue: row.codeValue, remark: row.remark ?? '' })}
      canEdit={canEdit}
      addLabel="新增代码映射"
      noun="代码映射"
      queryKey={['modeling-element-code-maps', elementId]}
      onAdd={form => addElementCodeMap(elementId, { ...form, remark: form.remark || null })}
      onUpdate={(id, form) => updateElementCodeMap(elementId, id, { ...form, remark: form.remark || null })}
      onRemove={id => deleteElementCodeMap(elementId, id)}
    />
  )
}
