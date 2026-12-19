import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataTable } from '@/components/data-table'
import { EntityDrawer } from '@/components/entity-drawer'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { lookupPeople } from '@/lib/api/project'
import {
  collectionScopeLabels,
  createCollectionTask,
  getCollectionTask,
  listCollectionTasks,
  listDiscoverables,
  runCollectionTask,
  updateCollectionTask,
  type CollectionTask,
  type CollectionScope,
  type ScopeInput,
  type TaskInput
} from '@/lib/api/metadata'
import { PersonPicker } from '@/components/person-picker'
import { useProjectContext } from '@/stores/project-context'
import { reportError } from '@/lib/http'
import type { DataTableFeatures } from '@/lib/data-table-features'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  name: 'w-28',
  dbType: 'w-20',
  scope: 'w-20',
  leaderUserId: 'w-20',
  createTime: 'w-32',
  actions: 'w-36'
}

export interface CollectionTaskTableContextValue {
  readonly leaderNames: ReadonlyMap<string, string>
  readonly canEdit: boolean
  readonly onDetail: (task: CollectionTask) => void
  readonly onEdit: (task: CollectionTask) => void
  readonly onRun: (task: CollectionTask) => void
}

const CollectionTaskTableContext = React.createContext<CollectionTaskTableContextValue | null>(null)

function useTableContext(): CollectionTaskTableContextValue {
  const value = React.useContext(CollectionTaskTableContext)
  if (!value) throw new Error('CollectionTaskTableContext is missing')
  return value
}

type Ctx = CellContext<DataTableFeatures, CollectionTask, unknown>

/** Timestamps arrive as ISO strings from the API; the table shows them in local time like the other lists. */
function TimeCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'createTime' | 'updateTime']
  return <span>{value ? new Date(value).toLocaleString() : '—'}</span>
}

function ScopeCell({ row }: Ctx) {
  return <span>{collectionScopeLabels[row.original.collectionScope]}</span>
}

function LeaderCell({ row }: Ctx) {
  const { leaderNames } = useTableContext()
  const id = row.original.leaderUserId
  if (!id) return <span>—</span>
  const name = leaderNames.get(id)
  return <span title={name === undefined ? id : undefined}>{name ?? id}</span>
}

function ActionsCell({ row }: Ctx) {
  const { canEdit, onDetail, onEdit, onRun } = useTableContext()
  return (
    <div className="flex gap-1">
      <Button variant="ghost" size="sm" onClick={() => onDetail(row.original)}>
        详情
      </Button>
      {canEdit ? (
        <>
          <Button variant="ghost" size="sm" onClick={() => onEdit(row.original)}>
            修改
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onRun(row.original)}>
            立即采集
          </Button>
        </>
      ) : null}
    </div>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
const COLLECTION_TASK_COLUMNS: ColumnDef<DataTableFeatures, CollectionTask>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'name', header: '任务名称', enableHiding: false },
  { accessorKey: 'dbType', header: '数据源类型' },
  { id: 'scope', header: '采集范围', cell: ScopeCell },
  { id: 'leaderUserId', header: '负责人', cell: LeaderCell },
  { accessorKey: 'createTime', header: '创建时间', cell: TimeCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell }
]

export function CollectionTaskList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [formTarget, setFormTarget] = React.useState<{ task: CollectionTask | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [runTarget, setRunTarget] = React.useState<CollectionTask | null>(null)

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('mc:task:structured:list')
  const canEdit = hasPermission('mc:task:structured:edit')
  const canAdd = hasPermission('mc:task:structured:add')
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filter || undefined,
        sort: 'createTime,desc' as const
      }
      return {
        queryKey: ['metadata-collection-tasks', params],
        queryFn: (signal: AbortSignal) => listCollectionTasks(params, signal)
      }
    },
    [filter]
  )

  const { query, table, resetPage } = useListTable<CollectionTask, { list: CollectionTask[]; total: number }>({
    buildQuery,
    buildColumns: () => COLLECTION_TASK_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const leaderIds = React.useMemo(
    () => [...new Set((query.data?.list ?? []).map(task => task.leaderUserId).filter(Boolean))].sort(),
    [query.data]
  )
  const leadersQuery = useQuery({
    queryKey: ['metadata-collection-leaders', leaderIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(leaderIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && leaderIds.length > 0,
    retry: false
  })
  const leaderNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const person of leadersQuery.data ?? []) map.set(person.id, person.nickname || person.username)
    return map
  }, [leadersQuery.data])

  const tableContext = React.useMemo<CollectionTaskTableContextValue>(
    () => ({
      leaderNames,
      canEdit,
      onDetail: task => setDetailId(task.id),
      onEdit: task => setFormTarget({ task }),
      onRun: task => setRunTarget(task)
    }),
    [leaderNames, canEdit]
  )

  const detailQuery = useQuery({
    queryKey: ['metadata-collection-task', detailId],
    queryFn: ({ signal }) => getCollectionTask(detailId ?? '', signal),
    enabled: detailId !== null,
    refetchOnMount: 'always'
  })

  const runMutation = useMutation({
    mutationFn: (task: CollectionTask) => runCollectionTask(task.id, projectId ?? ''),
    onSettled: () => setRunTarget(null),
    onSuccess: () => {
      toast.add({ title: '已触发采集，可在采集实例页查看进度', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['metadata-collection-instances'] })
    },
    onError: error => reportError(error, '触发采集失败')
  })

  const addButton =
    canAdd && projectId ? (
      <Button onClick={() => setFormTarget({ task: null })}>
        <Plus />
        新增采集任务
      </Button>
    ) : null

  return (
    <>
      <ListPageCard
        title="采集任务"
        description="从当前项目可发现的数据源采集技术元数据"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="任务名称"
              placeholder="任务名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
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
              columnLabels={{}}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看采集任务的权限。</p>
        ) : !projectId ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">请先在页头选择当前项目。</p>
        ) : (
          <CollectionTaskTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无采集任务"
                fillHeight
              />
            </TableFillArea>
          </CollectionTaskTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && projectId && (
        <TaskForm task={formTarget.task} projectId={projectId} onClose={() => setFormTarget(null)} />
      )}
      <EntityDrawer open={detailId !== null} onClose={() => setDetailId(null)} title="采集任务详情" width={36}>
        {detailQuery.data ? (
          <div className="space-y-3 px-1 pb-4 text-sm">
            <p>
              <span className="text-muted-foreground">名称：</span>
              {detailQuery.data.name}
            </p>
            <p>
              <span className="text-muted-foreground">数据源编号：</span>
              {detailQuery.data.datasourceId}
              <Badge variant="secondary" className="ml-2">
                {detailQuery.data.dbType}
              </Badge>
            </p>
            <p>
              <span className="text-muted-foreground">采集范围：</span>
              {collectionScopeLabels[detailQuery.data.collectionScope]}
            </p>
            {detailQuery.data.scopes.length > 0 ? (
              <div>
                <p className="text-muted-foreground">自定义库</p>
                <ul className="mt-1 list-inside list-disc">
                  {detailQuery.data.scopes.map(scope => (
                    <li key={scope.id}>
                      {scope.dbName}
                      {scope.schemaName ? ` / ${scope.schemaName}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p>
              <span className="text-muted-foreground">描述：</span>
              {detailQuery.data.description ?? '—'}
            </p>
          </div>
        ) : (
          <p className="px-1 pb-4 text-sm text-muted-foreground">加载中…</p>
        )}
      </EntityDrawer>
      {runTarget ? (
        <AlertDialog
          open
          onOpenChange={open => {
            if (!open) setRunTarget(null)
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>立即采集</AlertDialogTitle>
              <AlertDialogDescription>
                确认要立即采集“{runTarget.name}”吗？同一任务同时只运行一个实例。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction onClick={() => runMutation.mutate(runTarget)} disabled={runMutation.isPending}>
                立即采集
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  )
}

type FormState = {
  name: string
  datasourceId: string
  scope: CollectionScope
  scopes: ScopeInput[]
  leader: string | null
  leaderLabel: string | null
  description: string
}

function TaskForm(props: {
  readonly task: CollectionTask | null
  readonly projectId: string
  readonly onClose: () => void
}) {
  const [state, setState] = React.useState<FormState>(() =>
    props.task
      ? {
          name: props.task.name,
          datasourceId: props.task.datasourceId,
          scope: props.task.collectionScope,
          scopes: props.task.scopes.map(item => ({ dbName: item.dbName, schemaName: item.schemaName })),
          leader: props.task.leaderUserId || null,
          leaderLabel: props.task.leaderUserId || null,
          description: props.task.description ?? ''
        }
      : {
          name: '',
          datasourceId: '',
          scope: '2',
          scopes: [],
          leader: null,
          leaderLabel: null,
          description: ''
        }
  )
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const queryClient = useQueryClient()

  const discoverables = useQuery({
    queryKey: ['metadata-collection-discoverables', props.projectId],
    queryFn: ({ signal }) => listDiscoverables(props.projectId, signal)
  })

  const save = useMutation({
    mutationFn: () => {
      const input: TaskInput = {
        name: state.name.trim(),
        datasourceId: state.datasourceId,
        collectionScope: state.scope,
        scopes: state.scope === '1' ? state.scopes : null,
        leaderUserId: state.leader,
        description: state.description.trim() ? state.description.trim() : null,
        remark: null
      }
      return props.task
        ? updateCollectionTask(props.task.id, input, props.projectId).then(() => undefined)
        : createCollectionTask(input, props.projectId).then(() => undefined)
    },
    onSuccess: () => {
      toast.add({ title: props.task ? '采集任务已修改' : '采集任务已创建', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['metadata-collection-tasks'] })
      props.onClose()
    },
    onError: error => reportError(error, props.task ? '修改失败' : '创建失败')
  })

  const patch = (changes: Partial<FormState>) => setState(previous => ({ ...previous, ...changes }))

  return (
    <EntityDrawer
      open
      onClose={() => {
        if (!save.isPending) props.onClose()
      }}
      title={props.task ? '修改采集任务' : '新增采集任务'}
      width={38}
    >
      <form
        className="space-y-4 px-1 pb-4"
        onSubmit={event => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">任务名称</span>
          <Input value={state.name} onChange={e => patch({ name: e.target.value })} maxLength={128} required />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">数据源（当前项目内可发现的）</span>
          <select
            className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5 text-sm"
            value={state.datasourceId}
            onChange={e => patch({ datasourceId: e.target.value })}
            required
          >
            <option value="">请选择数据源</option>
            {(discoverables.data ?? []).map(item => (
              <option key={item.id} value={item.id}>
                {item.name}（{item.type} / {item.database}）
              </option>
            ))}
          </select>
        </label>
        <div className="space-y-1 text-sm">
          <span className="text-muted-foreground">采集范围</span>
          <div className="flex gap-3">
            {(['2', '1'] as CollectionScope[]).map(value => (
              <label key={value} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="collectionScope"
                  checked={state.scope === value}
                  onChange={() => patch({ scope: value })}
                />
                {collectionScopeLabels[value]}
              </label>
            ))}
          </div>
        </div>
        {state.scope === '1' ? (
          <div className="space-y-2 text-sm">
            <span className="text-muted-foreground">自定义库（逐行：库名 / 可选模式名）</span>
            {state.scopes.map((row, index) => (
              <div key={index} className="flex gap-2">
                <Input
                  aria-label="库名"
                  value={row.dbName}
                  maxLength={64}
                  onChange={e =>
                    patch({
                      scopes: state.scopes.map((item, i) => (i === index ? { ...item, dbName: e.target.value } : item))
                    })
                  }
                  required
                />
                <Input
                  aria-label="模式名"
                  value={row.schemaName ?? ''}
                  maxLength={64}
                  onChange={e =>
                    patch({
                      scopes: state.scopes.map((item, i) =>
                        i === index ? { ...item, schemaName: e.target.value || null } : item
                      )
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => patch({ scopes: state.scopes.filter((_, i) => i !== index) })}
                >
                  移除
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                patch({
                  scopes: state.scopes.length < 100 ? [...state.scopes, { dbName: '', schemaName: null }] : state.scopes
                })
              }
            >
              添加一行
            </Button>
          </div>
        ) : null}
        <div className="space-y-1 text-sm">
          <span className="text-muted-foreground">负责人（可选）</span>
          {state.leader ? (
            <div className="flex items-center gap-2">
              <span>{state.leaderLabel ?? state.leader}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => patch({ leader: null, leaderLabel: null })}
              >
                清除
              </Button>
            </div>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
              选择负责人
            </Button>
          )}
          {pickerOpen ? (
            <div className="rounded-md border p-2">
              <PersonPicker
                onSelect={person => {
                  patch({ leader: person.id, leaderLabel: person.nickname || person.username })
                  setPickerOpen(false)
                }}
              />
            </div>
          ) : null}
        </div>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">描述</span>
          <Input value={state.description} onChange={e => patch({ description: e.target.value })} maxLength={512} />
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={props.onClose} disabled={save.isPending}>
            取消
          </Button>
          <Button type="submit" disabled={save.isPending || !state.datasourceId || !state.name.trim()}>
            {props.task ? '保存' : '创建'}
          </Button>
        </div>
      </form>
    </EntityDrawer>
  )
}
