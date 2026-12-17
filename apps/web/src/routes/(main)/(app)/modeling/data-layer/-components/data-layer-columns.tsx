import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import type { DataLayer, DataLayerCategory } from '@/lib/api/modeling'
import { dataLayerCategoryLabels } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const DATA_LAYER_COLUMN_LABELS: Record<string, string> = {
  engName: '英文缩写',
  description: '描述',
  updateTime: '更新时间'
}

export interface DataLayerTableContextValue {
  readonly sort: 'createTime,desc' | 'createTime,asc'
  readonly onToggleSort: () => void
  readonly canEdit: boolean
  readonly ownerNames: ReadonlyMap<string, string>
  readonly pendingStatus: ReadonlySet<string>
  readonly onPendingStatusChange: (id: string, pending: boolean) => void
  readonly onToggleStatus: (layer: DataLayer, next: '0' | '1') => void
  readonly onSpecification: (layer: DataLayer) => void
  readonly onEdit: (layer: DataLayer) => void
}

export const DataLayerTableContext = React.createContext<DataLayerTableContextValue | null>(null)

function useDataLayerTableContext(): DataLayerTableContextValue {
  const value = React.useContext(DataLayerTableContext)
  if (!value) {
    throw new Error('DataLayerTableContext is missing')
  }
  return value
}

function IdCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  return <span data-field="id">{row.original.id}</span>
}

function CategoryCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  return <>{dataLayerCategoryLabels[row.original.category as DataLayerCategory]}</>
}

function OwnerCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  const { ownerNames } = useDataLayerTableContext()
  const name = ownerNames.get(row.original.ownerUserId)
  return <span title={name === undefined ? row.original.ownerUserId : undefined}>{name ?? '—'}</span>
}

function DescriptionCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  return <div className="max-w-48 truncate">{row.original.description || '—'}</div>
}

function CreateTimeHeaderCell() {
  const { sort, onToggleSort } = useDataLayerTableContext()
  const isAsc = sort === 'createTime,asc'

  return (
    <button
      type="button"
      className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
      data-sort={sort}
      aria-label={isAsc ? '创建时间（升序）' : '创建时间（降序）'}
      onClick={onToggleSort}
    >
      <span>创建时间</span>
      {isAsc ? (
        <ArrowUp className="size-3.5" aria-hidden="true" />
      ) : (
        <ArrowDown className="size-3.5" aria-hidden="true" />
      )}
    </button>
  )
}

function CreateTimeCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  return <>{new Date(row.original.createTime).toLocaleString()}</>
}

function StatusCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  const { canEdit, pendingStatus, onToggleStatus } = useDataLayerTableContext()
  const layer = row.original
  const checked = layer.validFlag === '1'

  return (
    <Switch
      aria-label={`${layer.name}状态`}
      checked={checked}
      disabled={!canEdit || pendingStatus.has(layer.id)}
      onCheckedChange={next => onToggleStatus(layer, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: CellContext<DataTableFeatures, DataLayer, unknown>) {
  const { canEdit, pendingStatus, onSpecification, onEdit } = useDataLayerTableContext()
  const layer = row.original
  const isStatusPending = pendingStatus.has(layer.id)

  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <Button variant="ghost" size="sm" onClick={() => onSpecification(layer)}>
        分层规范
      </Button>
      {canEdit ? (
        <Button variant="ghost" size="sm" disabled={isStatusPending} onClick={() => onEdit(layer)}>
          编辑
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Column definitions stay static at module scope so TanStack Table's `flexRender` keeps stable
 * component references across re-renders.
 */
export const DATA_LAYER_COLUMNS: ColumnDef<DataTableFeatures, DataLayer>[] = [
  {
    accessorKey: 'id',
    header: '编号',
    cell: IdCell
  },
  {
    accessorKey: 'name',
    header: '名称'
  },
  {
    accessorKey: 'engName',
    header: '英文缩写'
  },
  {
    accessorKey: 'category',
    header: '分类',
    cell: CategoryCell
  },
  {
    accessorKey: 'ownerUserId',
    header: '负责人',
    cell: OwnerCell
  },
  {
    accessorKey: 'description',
    header: '描述',
    cell: DescriptionCell
  },
  {
    accessorKey: 'createTime',
    header: CreateTimeHeaderCell,
    cell: CreateTimeCell
  },
  {
    accessorKey: 'validFlag',
    header: '状态',
    cell: StatusCell
  },
  {
    id: 'actions',
    header: '操作',
    enableHiding: false,
    cell: ActionsCell
  },
  deleteColumn<DataLayer>()
]
