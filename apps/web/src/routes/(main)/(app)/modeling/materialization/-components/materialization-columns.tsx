import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { FileText, RefreshCw, SearchCheck } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePermission } from '@/hooks/use-permission'
import { materializationStatusLabels, type Materialization } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'

export const MATERIALIZATION_COLUMN_LABELS: Record<string, string> = {
  modelAlias: '模型名称',
  datasource: '数据源',
  message: '结果',
  updateTime: '更新时间'
}

type Ctx = CellContext<DataTableFeatures, Materialization, unknown>

export interface MaterializationTableContextValue {
  readonly busy: ReadonlySet<string>
  readonly onRecheck: (record: Materialization) => void
  readonly onRetry: (record: Materialization) => void
  readonly onLog: (record: Materialization) => void
}

export const MaterializationTableContext = React.createContext<MaterializationTableContextValue | null>(null)

function useTableContext(): MaterializationTableContextValue {
  const value = React.useContext(MaterializationTableContext)
  if (!value) throw new Error('MaterializationTableContext is missing')
  return value
}

const STATUS_VARIANT: Record<Materialization['status'], 'default' | 'secondary' | 'destructive' | 'outline'> = {
  '1': 'outline',
  '2': 'outline',
  '3': 'default',
  '4': 'destructive',
  '5': 'secondary'
}

function StatusCell({ row }: Ctx) {
  const record = row.original
  return <Badge variant={STATUS_VARIANT[record.status]}>{materializationStatusLabels[record.status]}</Badge>
}

function TextCell({ getValue }: Ctx) {
  const value = getValue<string | null | undefined>()
  return <span>{value === null || value === undefined || value === '' ? '—' : value}</span>
}

function DatasourceCell({ row }: Ctx) {
  const record = row.original
  return (
    <span>
      {record.datasourceName}
      <span className="text-muted-foreground"> · {record.datasourceDatabase}</span>
    </span>
  )
}

function MessageCell({ row }: Ctx) {
  const message = row.original.message ?? ''
  return (
    <span title={message || undefined} className="line-clamp-2 max-w-80 text-left whitespace-normal">
      {message || '—'}
    </span>
  )
}

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { busy, onRecheck, onRetry, onLog } = useTableContext()
  const record = row.original
  const canAct = hasPermission('dp:model:edit')
  const locked = busy.has(record.id)
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {canAct && record.status === '2' ? (
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => onRecheck(record)}>
          <SearchCheck />
          核对
        </Button>
      ) : null}
      {canAct && (record.status === '1' || record.status === '4') ? (
        <Button variant="ghost" size="sm" disabled={locked} onClick={() => onRetry(record)}>
          <RefreshCw />
          重试
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => onLog(record)}>
        <FileText />
        日志
      </Button>
    </div>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const MATERIALIZATION_COLUMNS: ColumnDef<DataTableFeatures, Materialization>[] = [
  { accessorKey: 'id', header: '编号', cell: ({ row }) => <span>{row.original.id}</span> },
  {
    accessorKey: 'modelName',
    header: '模型编码（表名）',
    enableHiding: false,
    cell: ({ row }) => <span>{row.original.modelName}</span>
  },
  { accessorKey: 'modelAlias', header: '模型名称', enableHiding: false, cell: TextCell },
  { accessorKey: 'status', header: '状态', cell: StatusCell },
  { accessorKey: 'datasource', header: '数据源', cell: DatasourceCell },
  { accessorKey: 'message', header: '结果', cell: MessageCell },
  {
    accessorKey: 'updateTime',
    header: '更新时间',
    cell: ({ row }) => <>{new Date(row.original.updateTime).toLocaleString()}</>
  },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell }
]
