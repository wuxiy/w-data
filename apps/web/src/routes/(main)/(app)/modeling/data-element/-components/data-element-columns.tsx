import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { Eye, PenLine } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { usePermission } from '@/hooks/use-permission'
import { dataElementTypeLabels, type DataElement } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const DATA_ELEMENT_COLUMN_LABELS: Record<string, string> = {
  engName: '英文名称',
  type: '类型',
  categoryName: '类目',
  columnType: '字段类型',
  remark: '备注',
  createTime: '创建时间'
}

export interface DataElementTableContextValue {
  readonly ownerNames: ReadonlyMap<string, string>
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (element: DataElement, next: '0' | '1') => void
  readonly onEdit: (element: DataElement) => void
  readonly onDetail: (element: DataElement) => void
}

export const DataElementTableContext = React.createContext<DataElementTableContextValue | null>(null)

function useTableContext(): DataElementTableContextValue {
  const value = React.useContext(DataElementTableContext)
  if (!value) throw new Error('DataElementTableContext is missing')
  return value
}

type Ctx = CellContext<DataTableFeatures, DataElement, unknown>

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'engName' | 'categoryName' | 'columnType' | 'remark']
  return <span>{value === null || value === undefined || value === '' ? '—' : value}</span>
}

function TypeCell({ row }: Ctx) {
  const type = row.original.type
  return <Badge variant={type === '2' ? 'default' : 'secondary'}>{dataElementTypeLabels[type]}</Badge>
}

function StatusCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onToggleStatus } = useTableContext()
  const element = row.original

  return (
    <Switch
      aria-label={`${element.name}状态`}
      checked={element.status === '1'}
      disabled={!hasPermission('dp:dataElem:edit') || pendingStatus.has(element.id)}
      onCheckedChange={next => onToggleStatus(element, next ? '1' : '0')}
    />
  )
}

function TimeCell({ row }: Ctx) {
  return <>{new Date(row.original.createTime).toLocaleString()}</>
}

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onEdit, onDetail } = useTableContext()
  const element = row.original

  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {hasPermission('dp:dataElem:edit') ? (
        <Button variant="ghost" size="sm" disabled={pendingStatus.has(element.id)} onClick={() => onEdit(element)}>
          <PenLine />
          编辑
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => onDetail(element)}>
        <Eye />
        详情
      </Button>
    </div>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const DATA_ELEMENT_COLUMNS: ColumnDef<DataTableFeatures, DataElement>[] = [
  { accessorKey: 'id', header: '编号', cell: ({ row }) => <span>{row.original.id}</span> },
  { accessorKey: 'name', header: '名称', enableHiding: false, cell: ({ row }) => <span>{row.original.name}</span> },
  { accessorKey: 'engName', header: '英文名称', cell: TextCell },
  { accessorKey: 'type', header: '类型', cell: TypeCell },
  { accessorKey: 'categoryName', header: '类目', cell: TextCell },
  { accessorKey: 'columnType', header: '字段类型', cell: TextCell },
  { accessorKey: 'status', header: '状态', cell: StatusCell },
  { accessorKey: 'remark', header: '备注', cell: TextCell },
  { accessorKey: 'createTime', header: '创建时间', cell: TimeCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell },
  deleteColumn<DataElement>()
]
