import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { CellContext, ColumnDef, PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { Input } from '@/components/ui/input'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import {
  getQualityTask,
  listQualityTasks,
  runQualityTask,
  type QualityTask,
  type QualityTaskDetail
} from '@/lib/api/quality'
import { reportError } from '@/lib/http'
import { useProjectContext } from '@/stores/project-context'
import type { DataTableFeatures } from '@/lib/data-table-features'

import { QualityTaskDetailDrawer } from './task-detail'
import { QualityTaskWizard } from './task-wizard'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  taskName: 'w-40',
  catCode: 'w-24',
  contactId: 'w-20',
  description: 'w-32',
  createTime: 'w-32',
  actions: 'w-32'
}

type Ctx = CellContext<DataTableFeatures, QualityTask, unknown>

interface QualityTaskTableContextValue {
  readonly canEdit: boolean
  readonly canRead: boolean
  readonly canRun: boolean
  readonly onDetail: (task: QualityTask) => void
  readonly onEdit: (task: QualityTask) => void
  readonly onRun: (task: QualityTask) => void
}

const QualityTaskTableContext = React.createContext<QualityTaskTableContextValue | null>(null)

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as keyof QualityTask]
  return <span>{value === null || value === undefined || value === '' ? '—' : String(value)}</span>
}

function ActionsCell({ row }: Ctx) {
  const context = React.useContext(QualityTaskTableContext)
  return (
    <div className="flex gap-1">
      {context?.canRead ? (
        <Button variant="ghost" size="sm" onClick={() => context.onDetail(row.original)}>
          详情
        </Button>
      ) : null}
      {context?.canEdit ? (
        <Button variant="ghost" size="sm" onClick={() => context.onEdit(row.original)}>
          修改
        </Button>
      ) : null}
      {context?.canRun ? (
        <Button variant="ghost" size="sm" onClick={() => context.onRun(row.original)}>
          执行一次
        </Button>
      ) : null}
    </div>
  )
}

const QUALITY_TASK_COLUMNS: ColumnDef<DataTableFeatures, QualityTask>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'taskName', header: '任务名称', enableHiding: false },
  { accessorKey: 'catCode', header: '类目' },
  { accessorKey: 'description', header: '描述', cell: TextCell },
  { accessorKey: 'createTime', header: '创建时间' },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell }
]

export function QualityTaskList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [wizard, setWizard] = React.useState<{ detail: QualityTaskDetail | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:qualityTask:index')
  const canAdd = hasPermission('da:qualityTask:add')
  const canEdit = hasPermission('da:qualityTask:edit')
  const canRead = hasPermission('da:qualityTask:info')
  const canRun = hasPermission('da:qualityTask:once')
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()
  const [runTarget, setRunTarget] = React.useState<QualityTask | null>(null)

  const runMutation = useMutation({
    mutationFn: (task: QualityTask) => runQualityTask(task.id, projectId ?? ''),
    onSettled: () => setRunTarget(null),
    onSuccess: () => {
      toast.add({ title: '已开始执行，可在质量任务日志里查看结果', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['quality-logs'] })
    },
    onError: error => reportError(error, '触发执行失败')
  })

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params = { page: pagination.pageIndex + 1, size: pagination.pageSize, name: filter || undefined }
      return {
        queryKey: ['quality-tasks', params],
        queryFn: (signal: AbortSignal) => listQualityTasks(params, signal)
      }
    },
    [filter]
  )

  const { query, table, resetPage } = useListTable<QualityTask, { list: QualityTask[]; total: number }>({
    buildQuery,
    buildColumns: () => QUALITY_TASK_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const openEdit = async (task: QualityTask) => {
    setWizard({ detail: await getQualityTask(task.id) })
  }

  const tableContext = React.useMemo<QualityTaskTableContextValue>(
    () => ({
      canEdit,
      canRead,
      canRun,
      onDetail: task => setDetailId(task.id),
      onRun: task => setRunTarget(task),
      onEdit: task => {
        void openEdit(task)
      }
    }),
    [canEdit, canRead, canRun]
  )

  const addButton =
    canAdd && projectId ? (
      <Button onClick={() => setWizard({ detail: null })}>
        <Plus />
        新建质量任务
      </Button>
    ) : null

  return (
    <>
      <ListPageCard
        title="数据质量任务"
        description="稽查对象与评测规则组成的质量任务，手动执行一次并查看日志"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="任务名称"
              placeholder="任务名称"
              className="sm:w-48"
              value={name}
              onChange={event => setName(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  setFilter(name.trim())
                  resetPage()
                }
              }}
            />
            <Button
              variant="outline"
              onClick={() => {
                setFilter(name.trim())
                resetPage()
              }}
            >
              查询
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setName('')
                setFilter('')
                resetPage()
              }}
            >
              重置
            </Button>
          </>
        }
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={{ catCode: '类目', description: '描述', createTime: '创建时间' }}
              isRefreshing={query.isFetching && !query.isPending}
              isFullscreen={fullscreen.isFullscreen}
              onRefresh={() => void query.refetch()}
              onToggleFullscreen={fullscreen.toggleFullscreen}
              onResetColumns={() => table.setColumnVisibility({})}
              actions={addButton}
            />
          ) : (
            addButton
          )
        }
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看质量任务的权限。</p>
        ) : !projectId ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">请先在页头选择当前项目。</p>
        ) : (
          <QualityTaskTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无质量任务"
                fillHeight
              />
            </TableFillArea>
          </QualityTaskTableContext.Provider>
        )}
      </ListPageCard>
      {detailId ? (
        <QualityTaskDetailDrawer taskId={detailId} canRead={canRead} onClose={() => setDetailId(null)} />
      ) : null}
      {runTarget ? (
        <AlertDialog
          open
          onOpenChange={open => {
            if (!open) setRunTarget(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>执行一次</AlertDialogTitle>
              <AlertDialogDescription>
                确认要立即执行「{runTarget.taskName}」吗？同一任务同时只执行一次，结果写入质量任务日志。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction disabled={runMutation.isPending} onClick={() => runMutation.mutate(runTarget)}>
                执行
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
      {wizard && projectId ? (
        <QualityTaskWizard projectId={projectId} detail={wizard.detail} onClose={() => setWizard(null)} />
      ) : null}
    </>
  )
}
