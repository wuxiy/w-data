import { useQuery } from '@tanstack/react-query'

import { ElementSubTable } from '@/routes/(main)/(app)/modeling/-components/element-sub-table'
import { usePermission } from '@/hooks/use-permission'
import {
  addModelColumn,
  dataElementColumnTypes,
  deleteModelColumn,
  listDataElements,
  listModelColumns,
  updateModelColumn,
  type ModelColumn
} from '@/lib/api/modeling'

type ColumnForm = {
  engName: string
  cnName: string
  columnType: string
  columnLength: string
  columnScale: string
  defaultValue: string
  pkFlag: string
  requiredFlag: string
  sortOrder: string
  dataElemId: string
  validFlag: string
  remark: string
}

const YES_NO = [
  { value: '1', label: '是' },
  { value: '0', label: '否' }
]

const STATUS = [
  { value: '1', label: '启用' },
  { value: '0', label: '停用' }
]

/** The largest page the server accepts; the picker offers the first hundred elements. */
const ELEMENT_OPTIONS = 100

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function numberOrNull(value: string) {
  const trimmed = value.trim()
  return trimmed === '' ? null : Number(trimmed)
}

function isWhole(value: string) {
  return value.trim() === '' || /^\d+$/.test(value.trim())
}

function formOf(row: ModelColumn): ColumnForm {
  return {
    engName: row.engName,
    cnName: row.cnName ?? '',
    columnType: row.columnType,
    columnLength: row.columnLength === null ? '' : String(row.columnLength),
    columnScale: row.columnScale === null ? '' : String(row.columnScale),
    defaultValue: row.defaultValue ?? '',
    pkFlag: row.pkFlag,
    requiredFlag: row.requiredFlag,
    sortOrder: row.sortOrder === null ? '' : String(row.sortOrder),
    dataElemId: row.dataElemId ?? '',
    validFlag: row.validFlag,
    remark: row.remark ?? ''
  }
}

/** The columns of one model. A column may be deleted only while the model is unpublished and never materialized; the server enforces it. */
export function ModelColumnTab({ modelId, canEdit }: { readonly modelId: string; readonly canEdit: boolean }) {
  const { hasPermission } = usePermission()
  const canListElements = hasPermission('dp:dataElem:list')
  const canRemove = hasPermission('dp:model:modelcolumn:remove')
  const columns = useQuery({
    queryKey: ['modeling-model-columns', modelId],
    queryFn: ({ signal }) => listModelColumns(modelId, signal)
  })
  const elements = useQuery({
    queryKey: ['modeling-data-elements', 'options'],
    queryFn: ({ signal }) => listDataElements({ page: 1, size: ELEMENT_OPTIONS, sort: 'id,asc' }, signal),
    enabled: canListElements
  })
  const rows = columns.data ?? []
  // The related element is picked from the element list; an element the picker cannot show stays selectable.
  const elementOptions = (elements.data?.list ?? []).map(item => ({
    value: item.id,
    label: `${item.name}（${item.engName}）`
  }))
  const known = new Set(elementOptions.map(option => option.value))
  for (const row of rows) {
    if (row.dataElemId && !known.has(row.dataElemId)) {
      elementOptions.push({ value: row.dataElemId, label: row.dataElementName ?? row.dataElemId })
    }
  }

  return (
    <ElementSubTable<ModelColumn, ColumnForm>
      columns={[
        { key: 'sortOrder', header: '排序', render: row => row.sortOrder ?? 0 },
        { key: 'engName', header: '字段名称', render: row => row.engName },
        { key: 'cnName', header: '中文名称', render: row => text(row.cnName) },
        { key: 'columnType', header: '数据类型', render: row => row.columnType },
        {
          key: 'length',
          header: '长度 / 小数位',
          render: row =>
            `${text(row.columnLength === null ? null : String(row.columnLength))} / ${text(row.columnScale === null ? null : String(row.columnScale))}`
        },
        { key: 'pkFlag', header: '主键', render: row => (row.pkFlag === '1' ? '是' : '否') },
        { key: 'requiredFlag', header: '必填', render: row => (row.requiredFlag === '1' ? '是' : '否') },
        { key: 'defaultValue', header: '默认值', render: row => text(row.defaultValue) },
        { key: 'dataElementName', header: '关联数据元', render: row => text(row.dataElementName ?? row.dataElemId) },
        { key: 'validFlag', header: '状态', render: row => (row.validFlag === '1' ? '启用' : '停用') },
        { key: 'remark', header: '备注', render: row => text(row.remark) }
      ]}
      fields={[
        { key: 'engName', label: '字段名称', maxLength: 256, placeholder: '如 order_id' },
        { key: 'cnName', label: '中文名称', maxLength: 2000, optional: true },
        {
          key: 'columnType',
          label: '数据类型',
          maxLength: 128,
          options: dataElementColumnTypes.map(type => ({ value: type, label: type }))
        },
        { key: 'columnLength', label: '长度', maxLength: 9, optional: true },
        { key: 'columnScale', label: '小数位', maxLength: 9, optional: true },
        { key: 'defaultValue', label: '默认值', maxLength: 256, optional: true },
        { key: 'pkFlag', label: '主键', maxLength: 1, options: YES_NO },
        { key: 'requiredFlag', label: '必填', maxLength: 1, options: YES_NO },
        { key: 'sortOrder', label: '排序', maxLength: 9, optional: true },
        { key: 'dataElemId', label: '关联数据元', maxLength: 19, options: elementOptions, optional: true },
        { key: 'validFlag', label: '状态', maxLength: 1, options: STATUS },
        { key: 'remark', label: '备注', maxLength: 512, optional: true }
      ]}
      rows={rows}
      rowId={row => row.id}
      describe={row => `字段「${row.engName}」`}
      formOf={formOf}
      canEdit={canEdit}
      canRemove={canRemove}
      addLabel="新增字段"
      noun="字段"
      queryKey={['modeling-model-columns', modelId]}
      validate={form =>
        isWhole(form.columnLength) && isWhole(form.columnScale) && isWhole(form.sortOrder)
          ? null
          : '长度、小数位与排序必须是非负整数'
      }
      onAdd={form =>
        addModelColumn(modelId, {
          engName: form.engName,
          cnName: form.cnName || null,
          columnType: form.columnType,
          columnLength: numberOrNull(form.columnLength),
          columnScale: numberOrNull(form.columnScale),
          defaultValue: form.defaultValue || null,
          pkFlag: form.pkFlag as '0' | '1',
          requiredFlag: form.requiredFlag as '0' | '1',
          sortOrder: numberOrNull(form.sortOrder),
          dataElemId: form.dataElemId || null,
          validFlag: form.validFlag as '0' | '1',
          remark: form.remark || null
        })
      }
      onUpdate={(id, form) =>
        updateModelColumn(modelId, id, {
          engName: form.engName,
          cnName: form.cnName || null,
          columnType: form.columnType,
          columnLength: numberOrNull(form.columnLength),
          columnScale: numberOrNull(form.columnScale),
          defaultValue: form.defaultValue || null,
          pkFlag: form.pkFlag as '0' | '1',
          requiredFlag: form.requiredFlag as '0' | '1',
          sortOrder: numberOrNull(form.sortOrder),
          dataElemId: form.dataElemId || null,
          validFlag: form.validFlag as '0' | '1',
          remark: form.remark || null
        })
      }
      onRemove={id => deleteModelColumn(modelId, id)}
    />
  )
}
