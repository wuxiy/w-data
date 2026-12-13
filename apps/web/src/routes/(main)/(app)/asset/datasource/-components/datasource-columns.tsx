import * as React from 'react'
import type { CellContext, ColumnDef, HeaderContext } from '@tanstack/react-table'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import type { DataSource, DataSourceSort } from '@/lib/api/datasource'
import type { DataTableFeatures } from '@/lib/data-table-features'

import { DataSourceStatus } from './datasource-status'

export const DATASOURCE_COLUMN_LABELS: Record<string, string> = {
  createTime: '创建时间'
}

export interface DataSourceTableContextValue {
  readonly sort: DataSourceSort
  readonly onToggleSort: () => void
  readonly selected: ReadonlySet<string>
  readonly onSelect: (ids: string[], checked: boolean) => void
  readonly canQuery: boolean
  readonly canEdit: boolean
  readonly canRemove: boolean
  readonly canTest: boolean
  readonly isTesting: boolean
  readonly testingSourceId: string | null
  readonly pendingStatus: ReadonlySet<string>
  readonly onPendingStatusChange: (id: string, pending: boolean) => void
  readonly onTest: (source: DataSource) => void
  readonly onDetail: (source: DataSource) => void
  readonly onMetadata: (source: DataSource) => void
  readonly onEdit: (source: DataSource) => void
  readonly onDelete: (source: DataSource) => void
}

export const DataSourceTableContext = React.createContext<DataSourceTableContextValue | null>(null)

function useDataSourceTableContext(): DataSourceTableContextValue {
  const value = React.useContext(DataSourceTableContext)
  if (!value) {
    throw new Error('DataSourceTableContext is missing')
  }
  return value
}

function SelectAllHeaderCell({ table }: HeaderContext<DataTableFeatures, DataSource, unknown>) {
  const { selected, onSelect } = useDataSourceTableContext()
  const ids = table.getRowModel().rows.map(row => row.original.id)
  const selectedCount = ids.filter(id => selected.has(id)).length
  const allSelected = ids.length > 0 && selectedCount === ids.length
  const partial = selectedCount > 0 && selectedCount < ids.length

  return (
    <div className="flex items-center justify-center">
      <Checkbox
        aria-label="全选当前页"
        disabled={ids.length === 0}
        checked={allSelected}
        indeterminate={partial}
        onCheckedChange={checked => onSelect(ids, Boolean(checked))}
      />
    </div>
  )
}

function SelectRowCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  const { selected, onSelect } = useDataSourceTableContext()
  const source = row.original

  return (
    <div className="flex items-center justify-center">
      <Checkbox
        aria-label={`选择 ${source.datasourceName}`}
        checked={selected.has(source.id)}
        onCheckedChange={checked => onSelect([source.id], Boolean(checked))}
      />
    </div>
  )
}

function IdCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  return <span data-field="id">{row.original.id}</span>
}

function DescriptionCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  return <div className="max-w-48 truncate">{row.original.description || '—'}</div>
}

function CreateByCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  return <>{row.original.createBy || '—'}</>
}

function CreateTimeHeaderCell() {
  const { sort, onToggleSort } = useDataSourceTableContext()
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

function CreateTimeCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  return <>{new Date(row.original.createTime).toLocaleString()}</>
}

function StatusCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  const { canEdit, canTest, onPendingStatusChange } = useDataSourceTableContext()

  return (
    <DataSourceStatus
      source={row.original}
      canEdit={canEdit}
      canTest={canTest}
      onPendingChange={onPendingStatusChange}
    />
  )
}

function RemarkCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  return <div className="max-w-36 truncate">{row.original.remark || '—'}</div>
}

function ActionsCell({ row }: CellContext<DataTableFeatures, DataSource, unknown>) {
  const {
    canQuery,
    canEdit,
    canRemove,
    canTest,
    isTesting,
    testingSourceId,
    pendingStatus,
    onTest,
    onDetail,
    onMetadata,
    onEdit,
    onDelete
  } = useDataSourceTableContext()
  const source = row.original
  const isStatusPending = pendingStatus.has(source.id)

  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {canTest && canEdit ? (
        <Button variant="ghost" size="sm" disabled={isTesting || isStatusPending} onClick={() => onTest(source)}>
          {isTesting && testingSourceId === source.id ? '测试中…' : '测试连接'}
        </Button>
      ) : null}
      {canQuery ? (
        <Button variant="ghost" size="sm" onClick={() => onDetail(source)}>
          详情
        </Button>
      ) : null}
      {canQuery ? (
        <Button variant="ghost" size="sm" onClick={() => onMetadata(source)}>
          表结构
        </Button>
      ) : null}
      {canEdit ? (
        <Button variant="ghost" size="sm" disabled={isStatusPending} onClick={() => onEdit(source)}>
          编辑
        </Button>
      ) : null}
      {canRemove ? (
        <Button variant="ghost" size="sm" disabled={isStatusPending} onClick={() => onDelete(source)}>
          删除
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Column definitions stay static at module scope so TanStack Table's `flexRender` keeps stable
 * component references and never unmounts stateful cell components (such as `DataSourceStatus`)
 * when selection, sort or pending status changes.
 */
export const DATASOURCE_COLUMNS: ColumnDef<DataTableFeatures, DataSource>[] = [
  {
    id: 'select',
    header: SelectAllHeaderCell,
    enableHiding: false,
    cell: SelectRowCell
  },
  {
    accessorKey: 'id',
    header: '编号',
    cell: IdCell
  },
  {
    accessorKey: 'datasourceName',
    header: '数据源名称'
  },
  {
    accessorKey: 'description',
    header: '描述',
    cell: DescriptionCell
  },
  {
    accessorKey: 'datasourceType',
    header: '类型'
  },
  {
    accessorKey: 'createBy',
    header: '创建人',
    cell: CreateByCell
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
    accessorKey: 'remark',
    header: '备注',
    cell: RemarkCell
  },
  {
    id: 'actions',
    header: '操作',
    enableHiding: false,
    cell: ActionsCell
  }
]
