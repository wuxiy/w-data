import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'

import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import type { DataDomain } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const DATA_DOMAIN_COLUMN_LABELS: Record<string, string> = {
  engName: '英文缩写',
  description: '描述',
  remark: '备注',
  updateTime: '更新时间'
}

export interface DataDomainTableContextValue {
  readonly canEdit: boolean
  readonly ownerNames: ReadonlyMap<string, string>
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (domain: DataDomain, next: '0' | '1') => void
  readonly onEdit: (domain: DataDomain) => void
}

export const DataDomainTableContext = React.createContext<DataDomainTableContextValue | null>(null)

function useTableContext(): DataDomainTableContextValue {
  const value = React.useContext(DataDomainTableContext)
  if (!value) throw new Error('DataDomainTableContext is missing')
  return value
}

type Ctx = CellContext<DataTableFeatures, DataDomain, unknown>

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as keyof DataDomain]
  return <span>{value === null || value === undefined || value === '' ? '—' : String(value)}</span>
}

function TimeCell({ row, column }: Ctx) {
  return <>{new Date(row.original[column.id as 'createTime' | 'updateTime']).toLocaleString()}</>
}

function OwnerCell({ row }: Ctx) {
  const { ownerNames } = useTableContext()
  const name = ownerNames.get(row.original.ownerUserId)
  return <span title={name === undefined ? row.original.ownerUserId : undefined}>{name ?? '—'}</span>
}

function StatusCell({ row }: Ctx) {
  const { canEdit, pendingStatus, onToggleStatus } = useTableContext()
  const domain = row.original
  return (
    <Switch
      aria-label={`${domain.name}状态`}
      checked={domain.validFlag === '1'}
      disabled={!canEdit || pendingStatus.has(domain.id)}
      onCheckedChange={next => onToggleStatus(domain, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: Ctx) {
  const { canEdit, pendingStatus, onEdit } = useTableContext()
  if (!canEdit) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pendingStatus.has(row.original.id)}
      onClick={() => onEdit(row.original)}
    >
      编辑
    </Button>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const DATA_DOMAIN_COLUMNS: ColumnDef<DataTableFeatures, DataDomain>[] = [
  { accessorKey: 'id', header: '编号', cell: TextCell },
  { accessorKey: 'name', header: '数据分域名称', enableHiding: false, cell: TextCell },
  { accessorKey: 'engName', header: '英文缩写', cell: TextCell },
  { accessorKey: 'ownerUserId', header: '负责人', cell: OwnerCell },
  { accessorKey: 'description', header: '描述', cell: TextCell },
  { accessorKey: 'remark', header: '备注', cell: TextCell },
  { accessorKey: 'createTime', header: '创建时间', cell: TimeCell },
  { accessorKey: 'updateTime', header: '更新时间', cell: TimeCell },
  { accessorKey: 'validFlag', header: '状态', cell: StatusCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell },
  deleteColumn<DataDomain>()
]
