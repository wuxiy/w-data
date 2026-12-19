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
import { Switch } from '@/components/ui/switch'
import { DataTable } from '@/components/data-table'
import { EntityDrawer } from '@/components/entity-drawer'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import {
  changeMetadataTableStatus,
  listDiscoverables,
  listMetadataDbs,
  listMetadataTables,
  registerMetadataTable,
  updateMetadataTable,
  type TableInfo,
  type TableInput
} from '@/lib/api/metadata'
import { MetadataDetailDrawer } from '@/routes/(main)/(app)/governance/metadata/-components/metadata-detail'
import { useProjectContext } from '@/stores/project-context'
import { reportError } from '@/lib/http'
import type { DataTableFeatures } from '@/lib/data-table-features'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  tableName: 'w-32',
  tableComment: 'w-32',
  version: 'w-12',
  columnCount: 'w-16',
  status: 'w-16',
  updateTime: 'w-32',
  actions: 'w-28'
}

type Ctx = CellContext<DataTableFeatures, TableInfo, unknown>

/** Timestamps arrive as ISO strings from the API; the table shows them in local time like the other lists. */
function TimeCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'createTime' | 'updateTime']
  return <span>{value ? new Date(value).toLocaleString() : '—'}</span>
}

interface LatestTableContextValue {
  readonly canEdit: boolean
  readonly canRead: boolean
  readonly onToggle: (table: TableInfo, next: '0' | '1') => void
  readonly onEdit: (table: TableInfo) => void
  readonly onDetail: (id: string) => void
}

const LatestTableContext = React.createContext<LatestTableContextValue | null>(null)

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as keyof TableInfo]
  return <span>{value === null || value === undefined || value === '' ? '—' : String(value)}</span>
}

function StatusCell({ row }: Ctx) {
  const context = React.useContext(LatestTableContext)
  const table = row.original
  return (
    <Switch
      aria-label={`${table.tableName}定版`}
      checked={table.status === '1'}
      disabled={!context?.canEdit}
      onCheckedChange={next => context?.onToggle(table, next ? '1' : '0')}
    />
  )
}

/** 详情 is there for anyone who may read the table; 处理 (manual edit) only for editors, never on a published row. */
function ActionsCell({ row }: Ctx) {
  const context = React.useContext(LatestTableContext)
  return (
    <div className="flex gap-1">
      {context?.canRead ? (
        <Button variant="ghost" size="sm" onClick={() => context.onDetail(row.original.id)}>
          详情
        </Button>
      ) : null}
      {context?.canEdit ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={row.original.status === '1'}
          onClick={() => context.onEdit(row.original)}
        >
          处理
        </Button>
      ) : null}
    </div>
  )
}

const LATEST_TABLE_COLUMNS: ColumnDef<DataTableFeatures, TableInfo>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'tableName', header: '表名称', enableHiding: false },
  { accessorKey: 'tableComment', header: '表注释', cell: TextCell },
  { accessorKey: 'version', header: '版本' },
  { accessorKey: 'columnCount', header: '字段数' },
  { id: 'status', header: '已定版', cell: StatusCell },
  { accessorKey: 'updateTime', header: '更新时间', cell: TimeCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell }
]

export function LatestMetadataList() {
  const [dbId, setDbId] = React.useState('')
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState<'0' | '1' | ''>('')
  const [formTarget, setFormTarget] = React.useState<{ table: TableInfo | null } | null>(null)
  const [statusConfirm, setStatusConfirm] = React.useState<{ table: TableInfo; next: '0' | '1' } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('mc:metadata:table:list')
  const canEdit = hasPermission('mc:metadata:table:edit')
  const canRead = hasPermission('mc:metadata:table:detail')
  const canAdd = hasPermission('mc:metadata:table:add')
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()

  const dbsQuery = useQuery({
    queryKey: ['metadata-dbs'],
    queryFn: ({ signal }) => listMetadataDbs(signal),
    enabled: canList
  })
  const discoverables = useQuery({
    queryKey: ['metadata-collection-discoverables', projectId],
    queryFn: ({ signal }) => listDiscoverables(projectId ?? '', signal),
    enabled: canList && projectId !== null && projectId !== ''
  })
  const datasourceNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const item of discoverables.data ?? []) map.set(item.id, item.name)
    return map
  }, [discoverables.data])

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        dbId: dbId || undefined,
        name: filter || undefined,
        status: statusFilter || undefined,
        sort: 'updateTime,desc' as const
      }
      return {
        queryKey: ['metadata-latest-tables', params],
        queryFn: (signal: AbortSignal) => listMetadataTables(params, signal)
      }
    },
    [dbId, filter, statusFilter]
  )

  const { query, table, resetPage } = useListTable<TableInfo, { list: TableInfo[]; total: number }>({
    buildQuery,
    buildColumns: () => LATEST_TABLE_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const tableContext = React.useMemo<LatestTableContextValue>(
    () => ({
      canEdit,
      canRead,
      onToggle: (target, next) => setStatusConfirm({ table: target, next }),
      onEdit: target => setFormTarget({ table: target }),
      onDetail: id => setDetailId(id)
    }),
    [canEdit, canRead]
  )

  const statusMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: '0' | '1' }) => changeMetadataTableStatus(id, next),
    onSettled: () => setStatusConfirm(null),
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '已定版' : '已取消定版', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['metadata-latest-tables'] })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ table: null })} disabled={dbsQuery.data?.length === 0}>
      <Plus />
      手工登记
    </Button>
  ) : null

  return (
    <>
      <ListPageCard
        title="最新元数据"
        description="采集与手工登记的结构化表元数据；开关即定版与取消定版"
        fullscreen={fullscreen}
        filters={
          <>
            <select
              aria-label="库"
              className="h-8 rounded-md border border-control-border bg-transparent px-2 text-sm"
              value={dbId}
              onChange={e => {
                setDbId(e.target.value)
                resetPage()
              }}
            >
              <option value="">全部库</option>
              {(dbsQuery.data ?? []).map(db => (
                <option key={db.id} value={db.id}>
                  {datasourceNames.get(db.datasourceId) ?? `数据源 ${db.datasourceId}`} / {db.dbName}
                  {db.schemaName ? ` / ${db.schemaName}` : ''}
                </option>
              ))}
            </select>
            <Input
              aria-label="表名称"
              placeholder="表名称"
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
            <select
              aria-label="状态"
              className="h-8 rounded-md border border-control-border bg-transparent px-2 text-sm"
              value={statusFilter}
              onChange={e => {
                setStatusFilter(e.target.value as '0' | '1' | '')
                resetPage()
              }}
            >
              <option value="">全部状态</option>
              <option value="0">未定版</option>
              <option value="1">已定版</option>
            </select>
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
                setStatusFilter('')
                setDbId('')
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看最新元数据的权限。</p>
        ) : (
          <LatestTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无元数据表"
                fillHeight
              />
            </TableFillArea>
          </LatestTableContext.Provider>
        )}
      </ListPageCard>
      {detailId ? <MetadataDetailDrawer tableId={detailId} released={false} onClose={() => setDetailId(null)} /> : null}
      {formTarget && (
        <TableForm
          table={formTarget.table}
          dbs={dbsQuery.data ?? []}
          datasourceNames={datasourceNames}
          onClose={() => setFormTarget(null)}
        />
      )}
      {statusConfirm ? (
        <StatusConfirm
          target={statusConfirm}
          pending={statusMutation.isPending}
          onCancel={() => setStatusConfirm(null)}
          onConfirm={() => statusMutation.mutate({ id: statusConfirm.table.id, next: statusConfirm.next })}
        />
      ) : null}
    </>
  )
}

function StatusConfirm(props: {
  readonly target: { table: TableInfo; next: '0' | '1' }
  readonly pending: boolean
  readonly onCancel: () => void
  readonly onConfirm: () => void
}) {
  return (
    <AlertDialog
      open
      onOpenChange={open => {
        if (!open) props.onCancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.target.next === '1' ? '定版' : '取消定版'}</AlertDialogTitle>
          <AlertDialogDescription>
            确认要{props.target.next === '1' ? '定版' : '取消定版'}“{props.target.table.tableName}”吗？
            {props.target.next === '1' ? '已定版的表不可编辑。' : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={props.onConfirm} disabled={props.pending}>
            确认
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function TableForm(props: {
  readonly table: TableInfo | null
  readonly dbs: { id: string; dbName: string; schemaName: string | null; datasourceId: string }[]
  readonly datasourceNames: ReadonlyMap<string, string>
  readonly onClose: () => void
}) {
  const [state, setState] = React.useState(() =>
    props.table
      ? {
          dbId: props.table.dbId,
          tableName: props.table.tableName,
          tableComment: props.table.tableComment ?? '',
          description: props.table.description ?? '',
          remark: props.table.remark ?? ''
        }
      : { dbId: props.dbs[0]?.id ?? '', tableName: '', tableComment: '', description: '', remark: '' }
  )
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: () => {
      const input: TableInput = {
        dbId: state.dbId,
        tableName: state.tableName.trim(),
        tableComment: state.tableComment.trim() ? state.tableComment.trim() : null,
        description: state.description.trim() ? state.description.trim() : null,
        remark: state.remark.trim() ? state.remark.trim() : null
      }
      return props.table
        ? updateMetadataTable(props.table.id, input).then(() => undefined)
        : registerMetadataTable(input).then(() => undefined)
    },
    onSuccess: () => {
      toast.add({ title: props.table ? '元数据表已修改' : '元数据表已登记', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['metadata-latest-tables'] })
      props.onClose()
    },
    onError: error => reportError(error, props.table ? '修改失败' : '登记失败')
  })
  const patch = (changes: Partial<typeof state>) => setState(previous => ({ ...previous, ...changes }))

  return (
    <EntityDrawer
      open
      onClose={() => {
        if (!save.isPending) props.onClose()
      }}
      title={props.table ? '处理元数据表' : '手工登记元数据表'}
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
          <span className="text-muted-foreground">所属库</span>
          <select
            className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5 text-sm"
            value={state.dbId}
            onChange={e => patch({ dbId: e.target.value })}
            required
          >
            {props.dbs.map(db => (
              <option key={db.id} value={db.id}>
                {props.datasourceNames.get(db.datasourceId) ?? `数据源 ${db.datasourceId}`} / {db.dbName}
                {db.schemaName ? ` / ${db.schemaName}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">表名称</span>
          <Input
            value={state.tableName}
            onChange={e => patch({ tableName: e.target.value })}
            maxLength={256}
            required
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">表注释（表中文名称）</span>
          <Input value={state.tableComment} onChange={e => patch({ tableComment: e.target.value })} maxLength={2000} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">描述</span>
          <Input value={state.description} onChange={e => patch({ description: e.target.value })} maxLength={512} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">备注</span>
          <Input value={state.remark} onChange={e => patch({ remark: e.target.value })} maxLength={512} />
        </label>
        {props.table ? (
          <p className="text-xs text-muted-foreground">
            <Badge variant="secondary">版本 {props.table.version}</Badge> 已定版的表不可编辑。
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={props.onClose} disabled={save.isPending}>
            取消
          </Button>
          <Button type="submit" disabled={save.isPending || !state.dbId || !state.tableName.trim()}>
            {props.table ? '保存' : '登记'}
          </Button>
        </div>
      </form>
    </EntityDrawer>
  )
}
