import * as React from 'react'
import { useMutation } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Plus, Trash2 } from 'lucide-react'

import { DataTable } from '@/components/data-table'
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import {
  dataSourceTypes,
  deleteDataSources,
  listDataSources,
  testDataSource,
  testFailureReason,
  type DataSource,
  type DataSourceInput,
  type DataSourceListQuery,
  type DataSourceSort,
  type DataSourceType
} from '@/lib/api/datasource'
import type { Page } from '@/lib/api/project'

import {
  DATASOURCE_COLUMNS,
  DATASOURCE_COLUMN_LABELS,
  DataSourceTableContext,
  type DataSourceTableContextValue
} from './datasource-columns'
import { DataSourceDetail } from './datasource-detail'
import { DataSourceForm } from './datasource-form'
import { DataSourceMetadata } from './datasource-metadata'

const DEFAULT_SORT: DataSourceSort = 'createTime,desc'

const SKELETON_WIDTHS: Record<string, string> = {
  select: 'mx-auto w-4',
  id: 'w-12',
  datasourceName: 'w-28',
  description: 'w-32',
  datasourceType: 'w-20',
  createBy: 'w-20',
  createTime: 'w-32',
  validFlag: 'w-10 rounded-full',
  remark: 'w-24',
  actions: 'w-48'
}

function inputForTest(source: DataSource): DataSourceInput {
  return {
    datasourceName: source.datasourceName,
    datasourceType: source.datasourceType,
    ip: source.ip,
    port: source.port,
    database: source.database,
    schema: source.schema,
    username: source.username,
    password: null,
    sslMode: source.sslMode,
    description: source.description ?? '',
    remark: source.remark ?? '',
    validFlag: source.validFlag,
    projectIds: source.projectIds
  }
}

export function DataSourceList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [type, setType] = React.useState<DataSourceType | ''>('')
  const [sort, setSort] = React.useState<DataSourceSort>(DEFAULT_SORT)
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(() => new Set())
  const [formTarget, setFormTarget] = React.useState<{ source: DataSource | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<{ sources: DataSource[]; batch: boolean } | null>(null)
  const [metadata, setMetadata] = React.useState<DataSource | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const resetPageRef = React.useRef<() => void>(() => {})

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:dataSource:list')
  const canAdd = hasPermission('da:dataSource:add')
  const canQuery = hasPermission('da:dataSource:query')
  const canEdit = hasPermission('da:dataSource:edit')
  const canRemove = hasPermission('da:dataSource:remove')
  const canTest = hasPermission('da:dataSource:test')

  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      if (pending ? previous.has(id) : !previous.has(id)) return previous
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const test = useMutation({
    mutationFn: (source: DataSource) => testDataSource(inputForTest(source), source.id),
    onSuccess: () => toast.add({ title: '连接测试通过', type: 'success' }),
    onError: error => {
      const reason = testFailureReason(error)
      toast.add({
        title: '连接测试未通过，请检查连接信息或网络',
        description: reason ?? undefined,
        type: 'error'
      })
    }
  })
  const runTest = test.mutate
  const isTesting = test.isPending
  const testingSourceId = test.isPending ? (test.variables?.id ?? null) : null

  const handleToggleSort = React.useCallback(() => {
    setSort(current => (current === 'createTime,desc' ? 'createTime,asc' : 'createTime,desc'))
    resetPageRef.current()
  }, [])

  const handleSelect = React.useCallback((ids: string[], checked: boolean) => {
    setSelected(previous => {
      const next = new Set(previous)
      for (const id of ids) {
        if (checked) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])

  const handleTest = React.useCallback((source: DataSource) => runTest(source), [runTest])
  const handleDetail = React.useCallback((source: DataSource) => setDetailId(source.id), [])
  const handleMetadata = React.useCallback((source: DataSource) => setMetadata(source), [])
  const handleEdit = React.useCallback((source: DataSource) => setFormTarget({ source }), [])
  const handleDelete = React.useCallback((source: DataSource) => setDeleting({ sources: [source], batch: false }), [])

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params: DataSourceListQuery = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filter || undefined,
        datasourceType: type || undefined,
        sort
      }
      return {
        queryKey: ['datasources', params],
        queryFn: (signal: AbortSignal) => listDataSources(params, signal)
      }
    },
    [filter, type, sort]
  )

  const buildColumns = React.useCallback(() => DATASOURCE_COLUMNS, [])

  const { query, table, resetPage, resetColumns } = useListTable<DataSource, Page<DataSource>>({
    buildQuery,
    buildColumns,
    getRowId: row => row.id,
    enabled: canList
  })

  React.useEffect(() => {
    resetPageRef.current = resetPage
  }, [resetPage])

  const { pageIndex, pageSize } = table.state.pagination

  // Selection is page-scoped: clear it whenever pagination, filters or sort change.
  React.useEffect(() => {
    setSelected(previous => (previous.size === 0 ? previous : new Set()))
  }, [pageIndex, pageSize, filter, type, sort])

  // Drop selected ids that disappeared from the current page after a refresh.
  React.useEffect(() => {
    if (query.isPlaceholderData) return
    const currentIds = new Set((query.data?.list ?? []).map(item => item.id))
    setSelected(previous => {
      if (previous.size === 0) return previous
      let changed = false
      const next = new Set<string>()
      for (const id of previous) {
        if (currentIds.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : previous
    })
  }, [query.data, query.isPlaceholderData])

  const tableContext = React.useMemo<DataSourceTableContextValue>(
    () => ({
      sort,
      onToggleSort: handleToggleSort,
      selected,
      onSelect: handleSelect,
      canQuery,
      canEdit,
      canRemove,
      canTest,
      isTesting,
      testingSourceId,
      pendingStatus,
      onPendingStatusChange: updatePendingStatus,
      onTest: handleTest,
      onDetail: handleDetail,
      onMetadata: handleMetadata,
      onEdit: handleEdit,
      onDelete: handleDelete
    }),
    [
      sort,
      handleToggleSort,
      selected,
      handleSelect,
      canQuery,
      canEdit,
      canRemove,
      canTest,
      isTesting,
      testingSourceId,
      pendingStatus,
      updatePendingStatus,
      handleTest,
      handleDetail,
      handleMetadata,
      handleEdit,
      handleDelete
    ]
  )

  const handleSubmitFilters = () => {
    setFilter(name.trim())
    resetPage()
  }

  const handleResetFilters = () => {
    setName('')
    setFilter('')
    setType('')
    resetPage()
  }

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ source: null })}>
      <Plus />
      新增数据连接
    </Button>
  ) : null

  const actions = canList ? (
    <TableToolbar
      table={table}
      columnLabels={DATASOURCE_COLUMN_LABELS}
      isRefreshing={query.isFetching && !query.isPending}
      isFullscreen={fullscreen.isFullscreen}
      onRefresh={() => void query.refetch()}
      onToggleFullscreen={fullscreen.toggleFullscreen}
      onResetColumns={resetColumns}
      actions={
        <>
          <span className="text-sm text-muted-foreground tabular-nums">已选 {selected.size} 项</span>
          {canRemove ? (
            <Button
              variant="outline"
              disabled={selected.size === 0 || [...pendingStatus].some(id => selected.has(id))}
              onClick={() =>
                setDeleting({ batch: true, sources: (query.data?.list ?? []).filter(item => selected.has(item.id)) })
              }
            >
              <Trash2 />
              批量删除
            </Button>
          ) : null}
          {addButton}
        </>
      }
    />
  ) : (
    addButton
  )

  return (
    <>
      <ListPageCard
        title="数据连接"
        description="管理数据源、项目分配和数据库表结构"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="数据源名称"
              placeholder="数据源名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  handleSubmitFilters()
                }
              }}
            />
            <select
              aria-label="筛选数据源类型"
              className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-40"
              value={type}
              onChange={e => {
                setType(e.target.value as DataSourceType | '')
                setFilter(name.trim())
                resetPage()
              }}
            >
              <option value="">全部类型</option>
              {dataSourceTypes.map(item => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <Button variant="outline" onClick={handleSubmitFilters}>
              查询
            </Button>
            <Button variant="ghost" onClick={handleResetFilters}>
              重置
            </Button>
          </>
        }
        actions={actions}
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看数据连接的权限。</p>
        ) : (
          <DataSourceTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无数据连接"
                fillHeight
              />
            </TableFillArea>
          </DataSourceTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && (
        <DataSourceForm source={formTarget.source} canTest={canTest} onClose={() => setFormTarget(null)} />
      )}
      {detailId && <DataSourceDetail id={detailId} onClose={() => setDetailId(null)} />}
      {metadata && <DataSourceMetadata source={metadata} onClose={() => setMetadata(null)} />}
      <DeleteConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="删除数据连接"
        description={
          deleting?.batch
            ? `确定删除选中的 ${deleting.sources.length} 项数据连接吗？`
            : `确定删除数据连接“${deleting?.sources[0]?.datasourceName ?? ''}”吗？`
        }
        action={async () => {
          await deleteDataSources((deleting?.sources ?? []).map(item => item.id))
          if (deleting?.batch) setSelected(new Set())
        }}
        invalidateKeys={[['datasources']]}
      />
    </>
  )
}
