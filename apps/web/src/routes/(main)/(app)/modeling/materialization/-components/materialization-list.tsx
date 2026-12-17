import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Rocket } from 'lucide-react'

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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { useProjectContext } from '@/stores/project-context'
import {
  createMaterialization,
  listMaterializationDatasources,
  listMaterializations,
  listModels,
  materializationStatusLabels,
  previewMaterialization,
  recheckMaterialization,
  retryMaterialization,
  type Materialization,
  type MaterializationPreview,
  type Model
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

import {
  MATERIALIZATION_COLUMNS,
  MATERIALIZATION_COLUMN_LABELS,
  MaterializationTableContext
} from './materialization-columns'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  modelName: 'w-36',
  modelAlias: 'w-36',
  status: 'w-16',
  datasource: 'w-40',
  message: 'w-80',
  updateTime: 'w-32',
  actions: 'w-40'
}

const FIELD_CLASS = 'h-9 w-full rounded-lg border bg-background px-2 text-sm'
/** The largest page the server accepts; the picker offers the first hundred models by name. */
const OPTIONS = 100

const PRE_STYLE = 'max-h-64 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre'

function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—'
}

/** One materialization record: what happened and the exact statement that ran. */
function LogDialog({ record, onClose }: { readonly record: Materialization; readonly onClose: () => void }) {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            物化日志 · {record.modelName}
            <Badge className="ml-2">{materializationStatusLabels[record.status]}</Badge>
          </DialogTitle>
          <DialogDescription>
            {record.datasourceName} · {record.datasourceDatabase} · 登记 {formatTime(record.createTime)} · 最后更新{' '}
            {formatTime(record.updateTime)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm">
          <div>
            <Label>结果</Label>
            <p className="mt-1 break-words">{record.message ?? '—'}</p>
          </div>
          <div>
            <Label>执行的建表语句</Label>
            <pre className={PRE_STYLE}>{record.sqlCommand ?? '—'}</pre>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Start one materialization: pick the model and the Doris datasource, read the statement, then run it. */
function PublishDialog({ onClose }: { readonly onClose: () => void }) {
  const queryClient = useQueryClient()
  const projectId = useProjectContext(state => state.projectId)
  const [modelId, setModelId] = React.useState('')
  const [datasourceId, setDatasourceId] = React.useState('')
  const [preview, setPreview] = React.useState<MaterializationPreview | null>(null)
  const [busy, setBusy] = React.useState(false)

  const models = useQuery({
    queryKey: ['modeling-models', 'options'],
    queryFn: ({ signal }) => listModels({ page: 1, size: OPTIONS, sort: 'modelName,asc' }, signal)
  })
  const datasources = useQuery({
    queryKey: ['modeling-materialization-datasources', projectId ?? ''],
    queryFn: ({ signal }) => listMaterializationDatasources(projectId ?? '', signal),
    enabled: Boolean(projectId),
    retry: false
  })
  const previewMutation = useMutation({
    mutationFn: () => previewMaterialization({ modelId, datasourceId, projectId: projectId ?? '' }),
    onSuccess: setPreview,
    onError: error => {
      setPreview(null)
      reportError(error, '读取建表语句失败')
    }
  })

  async function run() {
    if (!projectId || !preview || busy) return
    setBusy(true)
    try {
      await createMaterialization({ modelId, datasourceId, projectId })
      void queryClient.invalidateQueries({ queryKey: ['modeling-materializations'] })
      void queryClient.invalidateQueries({ queryKey: ['modeling-models'] })
      toast.add({ title: '建表语句已处理，结果见列表', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '发布模型失败')
    } finally {
      setBusy(false)
    }
  }

  const datasource = (datasources.data ?? []).find(item => item.id === datasourceId)
  const ready = Boolean(modelId && datasourceId)

  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>发布模型到 Doris</DialogTitle>
          <DialogDescription>
            目标库就是数据源登记时配置的那个库；建表语句只由模型的字段生成，这里不能改。能不能用这个数据源，按数据连接页面同一套规则判定。
          </DialogDescription>
        </DialogHeader>
        {!projectId ? (
          <p className="text-sm text-destructive">请先在工作台选择当前项目，再发布模型。</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="publish-model">模型 *</Label>
                <select
                  id="publish-model"
                  required
                  className={FIELD_CLASS}
                  value={modelId}
                  onChange={e => {
                    setModelId(e.target.value)
                    setPreview(null)
                  }}
                >
                  <option value="">请选择</option>
                  {(models.data?.list ?? []).map((item: Model) => (
                    <option key={item.id} value={item.id}>
                      {item.modelName} {item.modelComment}
                      {item.status === '1' ? '（已发布）' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="publish-datasource">Doris 数据源 *</Label>
                <select
                  id="publish-datasource"
                  required
                  className={FIELD_CLASS}
                  value={datasourceId}
                  onChange={e => {
                    setDatasourceId(e.target.value)
                    setPreview(null)
                  }}
                >
                  <option value="">请选择</option>
                  {(datasources.data ?? []).map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}（{item.database}）
                    </option>
                  ))}
                </select>
                {datasources.isSuccess && datasources.data.length === 0 ? (
                  <p className="text-xs text-muted-foreground">当前项目里没有可用的 Doris 数据源</p>
                ) : null}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="publish-database">目标库</Label>
              <Input
                id="publish-database"
                readOnly
                value={datasource ? datasource.database : ''}
                placeholder="选择数据源后显示"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!ready || previewMutation.isPending}
                onClick={() => previewMutation.mutate()}
              >
                {previewMutation.isPending ? '读取中…' : '预览建表语句'}
              </Button>
              {preview ? (
                <span className="text-sm text-muted-foreground">
                  目标表 {preview.table}
                  {preview.present ? '（已存在：执行只会记为「已存在」，不建表也不发布）' : '（尚不存在）'}
                </span>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>建表语句（只读）</Label>
              <pre className={PRE_STYLE}>{preview ? preview.ddl : '选择模型与数据源后预览'}</pre>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button type="button" disabled={!ready || !preview || busy} onClick={() => void run()}>
            {busy ? '执行中…' : '执行'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MaterializationList() {
  const { hasPermission } = usePermission()
  const canList = hasPermission('dp:releaseModel:list')
  const canAct = hasPermission('dp:model:edit')
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()
  const fullscreen = useFullscreenTransition()

  const [publishing, setPublishing] = React.useState(false)
  const [log, setLog] = React.useState<Materialization | null>(null)
  const [confirm, setConfirm] = React.useState<{ record: Materialization; kind: 'recheck' | 'retry' } | null>(null)
  const [busy, setBusy] = React.useState<Set<string>>(() => new Set())

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => ({
      queryKey: ['modeling-materializations', pagination.pageIndex, pagination.pageSize],
      queryFn: (signal: AbortSignal) =>
        listMaterializations({ page: pagination.pageIndex + 1, size: pagination.pageSize }, signal)
    }),
    []
  )

  const { query, table } = useListTable<Materialization, { list: Materialization[]; total: number }>({
    buildQuery,
    buildColumns: () => MATERIALIZATION_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const act = useMutation({
    mutationFn: ({ record, kind }: { record: Materialization; kind: 'recheck' | 'retry' }) => {
      if (!projectId) throw new Error('请先在工作台选择当前项目')
      setBusy(current => new Set(current).add(record.id))
      return kind === 'recheck'
        ? recheckMaterialization(record.id, projectId)
        : retryMaterialization(record.id, projectId)
    },
    onSettled: (_data, _error, variables) => {
      if (variables) {
        setBusy(current => {
          const next = new Set(current)
          next.delete(variables.record.id)
          return next
        })
      }
      setConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-materializations'] })
      void queryClient.invalidateQueries({ queryKey: ['modeling-models'] })
    },
    onError: error => reportError(error, '操作失败')
  })

  const tableContext = React.useMemo(
    () => ({
      busy,
      onRecheck: (record: Materialization) => setConfirm({ record, kind: 'recheck' }),
      onRetry: (record: Materialization) => setConfirm({ record, kind: 'retry' }),
      onLog: (record: Materialization) => setLog(record)
    }),
    [busy]
  )

  return (
    <>
      <ListPageCard
        title="发布模型"
        description="把逻辑模型作为一张表建到 Doris 数据源里；只有「成功」才会把模型置为已发布"
        fullscreen={fullscreen}
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={MATERIALIZATION_COLUMN_LABELS}
              isRefreshing={query.isFetching && !query.isPending}
              isFullscreen={fullscreen.isFullscreen}
              onRefresh={() => void query.refetch()}
              onToggleFullscreen={fullscreen.toggleFullscreen}
              onResetColumns={() => table.setColumnVisibility({})}
              actions={
                canAct ? (
                  <Button onClick={() => setPublishing(true)}>
                    <Rocket />
                    发布模型
                  </Button>
                ) : null
              }
            />
          ) : canAct ? (
            <Button onClick={() => setPublishing(true)}>
              <Rocket />
              发布模型
            </Button>
          ) : null
        }
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看发布记录的权限。</p>
        ) : (
          <MaterializationTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无发布记录"
                fillHeight
              />
            </TableFillArea>
          </MaterializationTableContext.Provider>
        )}
      </ListPageCard>
      {publishing && <PublishDialog onClose={() => setPublishing(false)} />}
      {log && <LogDialog record={log} onClose={() => setLog(null)} />}
      <AlertDialog
        open={confirm !== null}
        onOpenChange={open => {
          if (!open && !act.isPending) setConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === 'recheck' ? '核对结果' : '重试'} · {confirm?.record.modelName ?? ''}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {!projectId
                ? '请先在工作台选择当前项目，再执行这个操作。'
                : confirm?.kind === 'recheck'
                  ? '只读取目标表：存在且字段一致记为成功并发布模型，存在但不一致记为失败，不存在退回未创建。不会再执行建表。'
                  : '先检查目标表：已存在只记为「已存在」；不存在才执行一条建表语句。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!projectId}>取消</AlertDialogCancel>
            <AlertDialogAction disabled={!projectId || act.isPending} onClick={() => confirm && act.mutate(confirm)}>
              {confirm?.kind === 'recheck' ? '核对' : '重试'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
