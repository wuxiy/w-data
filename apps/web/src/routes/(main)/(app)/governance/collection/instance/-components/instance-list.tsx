import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import type { CellContext, ColumnDef, PaginationState } from '@tanstack/react-table'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import {
  instanceStatusLabels,
  listCollectionInstances,
  listInstanceLogs,
  type CollectionInstance
} from '@/lib/api/metadata'
import type { DataTableFeatures } from '@/lib/data-table-features'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  taskName: 'w-28',
  status: 'w-16',
  totalCount: 'w-16',
  counts: 'w-48',
  startTime: 'w-32',
  duration: 'w-20',
  actions: 'w-16'
}

type Ctx = CellContext<DataTableFeatures, CollectionInstance, unknown>

interface CollectionInstanceLogContextValue {
  readonly canViewLogs: boolean
  readonly onLogs: (instance: CollectionInstance) => void
}

const CollectionInstanceContext = React.createContext<CollectionInstanceLogContextValue | null>(null)

function StatusCell({ row }: Ctx) {
  const known = instanceStatusLabels[row.original.status]
  if (!known) return <Badge variant="secondary">{row.original.status}</Badge>
  return <Badge variant={known.variant}>{known.label}</Badge>
}

function CountsCell({ row }: Ctx) {
  const value = row.original
  const format = (input: number | null) => (input === null ? '—' : String(input))
  return (
    <span>
      {format(value.successCount)} / {format(value.failCount)} / {format(value.addCount)} / {format(value.updateCount)}{' '}
      / {format(value.delCount)}
    </span>
  )
}

function StartTimeCell({ row }: Ctx) {
  return <span>{row.original.startTime.replace('T', ' ').slice(0, 19)}</span>
}

function DurationCell({ row }: Ctx) {
  return <span>{row.original.durationSeconds === null ? '—' : String(row.original.durationSeconds)}</span>
}

function ActionsCell({ row }: Ctx) {
  const context = React.useContext(CollectionInstanceContext)
  if (!context?.canViewLogs) return null
  return (
    <Button variant="ghost" size="sm" onClick={() => context.onLogs(row.original)}>
      日志
    </Button>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
const COLLECTION_INSTANCE_COLUMNS: ColumnDef<DataTableFeatures, CollectionInstance>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'taskName', header: '任务名称', enableHiding: false },
  { id: 'status', header: '状态', cell: StatusCell },
  { accessorKey: 'totalCount', header: '采集总数' },
  { id: 'counts', header: '成功 / 失败 / 新增 / 变更 / 删除', cell: CountsCell },
  { id: 'startTime', header: '开始时间', cell: StartTimeCell },
  { id: 'duration', header: '耗时（秒）', cell: DurationCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell }
]

export function CollectionInstanceList() {
  const [logsId, setLogsId] = React.useState<string | null>(null)

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('mc:instance:structured:list')
  const canViewLogs = hasPermission('mc:instance:structured:log:view')

  const buildQuery = React.useCallback((pagination: PaginationState) => {
    const params = { page: pagination.pageIndex + 1, size: pagination.pageSize }
    return {
      queryKey: ['metadata-collection-instances', params],
      queryFn: (signal: AbortSignal) => listCollectionInstances(params, signal)
    }
  }, [])

  const tableContext = React.useMemo<CollectionInstanceLogContextValue>(
    () => ({
      canViewLogs,
      onLogs: instance => setLogsId(instance.id)
    }),
    [canViewLogs]
  )

  const { query, table } = useListTable<CollectionInstance, { list: CollectionInstance[]; total: number }>({
    buildQuery,
    buildColumns: () => COLLECTION_INSTANCE_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const logsQuery = useQuery({
    queryKey: ['metadata-collection-instance-logs', logsId],
    queryFn: ({ signal }) => listInstanceLogs(logsId ?? '', signal),
    enabled: logsId !== null,
    refetchOnMount: 'always'
  })

  return (
    <>
      <ListPageCard
        title="采集实例"
        description="每次立即采集的运行记录与日志"
        fullscreen={fullscreen}
        filters={<span className="text-sm text-muted-foreground">最近的运行排在最前</span>}
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={{}}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看采集实例的权限。</p>
        ) : (
          <CollectionInstanceContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无采集实例"
                fillHeight
              />
            </TableFillArea>
          </CollectionInstanceContext.Provider>
        )}
      </ListPageCard>
      <Dialog
        open={logsId !== null}
        onOpenChange={open => {
          if (!open) setLogsId(null)
        }}
      >
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>采集日志（实例 {logsId}）</DialogTitle>
          </DialogHeader>
          {logsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">加载中…</p>
          ) : logsQuery.isError ? (
            <p className="text-sm text-muted-foreground">日志加载失败。</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {(logsQuery.data ?? []).map(log => (
                <li key={log.id}>
                  <span className="text-muted-foreground">{log.time.replace('T', ' ').slice(0, 19)}</span>
                  <span className="ml-2">{log.content}</span>
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
