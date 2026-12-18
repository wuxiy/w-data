import * as React from 'react'
import type { CellContext, ColumnDef, PaginationState } from '@tanstack/react-table'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { listQualityLogs, qualityRunStatusLabels, type QualityLog } from '@/lib/api/quality'
import type { DataTableFeatures } from '@/lib/data-table-features'

import { QualityLogDetailDrawer } from './run-detail'

const POLL_MS = 3000
const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  taskName: 'w-40',
  successFlag: 'w-16',
  startTime: 'w-32',
  duration: 'w-16',
  problemData: 'w-16',
  actions: 'w-16'
}

type Ctx = CellContext<DataTableFeatures, QualityLog, unknown>

function when(value: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 19) : '—'
}

function StatusCell({ row }: Ctx) {
  const status = qualityRunStatusLabels[row.original.successFlag]
  if (!status) return <Badge variant="outline">{row.original.successFlag}</Badge>
  return <Badge variant={status.variant}>{status.label}</Badge>
}

const QUALITY_LOG_COLUMNS: ColumnDef<DataTableFeatures, QualityLog>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'taskName', header: '任务名称', enableHiding: false, cell: ({ row }) => row.original.taskName ?? '—' },
  { id: 'successFlag', header: '结果', cell: StatusCell },
  { id: 'startTime', header: '开始时间', cell: ({ row }) => when(row.original.startTime) },
  { id: 'duration', header: '耗时（秒）', cell: ({ row }) => row.original.durationSeconds ?? '—' },
  { id: 'problemData', header: '问题数据', cell: ({ row }) => row.original.problemData ?? '—' },
  { accessorKey: 'failCause', header: '说明', cell: ({ row }) => row.original.failCause ?? '—' },
  { id: 'actions', header: '操作', enableHiding: false, cell: ({ row }) => <DetailCell id={row.original.id} /> }
]

function DetailCell({ id }: { readonly id: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        详情
      </Button>
      {open ? <QualityLogDetailDrawer logId={id} canRead onClose={() => setOpen(false)} /> : null}
    </>
  )
}

export function QualityLogList() {
  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:qualityLog:index')

  const buildQuery = React.useCallback((pagination: PaginationState) => {
    const params = { page: pagination.pageIndex + 1, size: pagination.pageSize }
    return {
      queryKey: ['quality-logs', params],
      queryFn: (signal: AbortSignal) => listQualityLogs(params, signal)
    }
  }, [])

  const { query, table } = useListTable<QualityLog, { list: QualityLog[]; total: number }>({
    buildQuery,
    buildColumns: () => QUALITY_LOG_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  // While any execution on the page is still running, the list refreshes itself until they settle.
  const running = (query.data?.list ?? []).some(row => row.successFlag === '2')
  const { refetch } = query
  React.useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void refetch(), POLL_MS)
    return () => clearInterval(timer)
  }, [running, refetch])

  return (
    <ListPageCard
      title="质量任务日志"
      description="质量任务每次执行的结果；执行中的记录会自动刷新"
      fullscreen={fullscreen}
      filters={<span className="text-sm text-muted-foreground">最近的执行排在最前</span>}
      actions={
        canList ? (
          <TableToolbar
            table={table}
            columnLabels={{
              successFlag: '结果',
              startTime: '开始时间',
              duration: '耗时（秒）',
              problemData: '问题数据',
              failCause: '说明'
            }}
            isRefreshing={query.isFetching && !query.isPending}
            isFullscreen={fullscreen.isFullscreen}
            onRefresh={() => void query.refetch()}
            onToggleFullscreen={fullscreen.toggleFullscreen}
            onResetColumns={() => table.setColumnVisibility({})}
          />
        ) : null
      }
    >
      {!canList ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看质量任务日志的权限。</p>
      ) : (
        <TableFillArea fullscreen={fullscreen}>
          <DataTable
            table={table}
            skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
            isLoading={query.isPending}
            isError={query.isError}
            isShowingPreviousRows={query.isPlaceholderData}
            onRetry={() => void query.refetch()}
            emptyTitle="暂无执行记录"
            fillHeight
          />
        </TableFillArea>
      )}
    </ListPageCard>
  )
}
