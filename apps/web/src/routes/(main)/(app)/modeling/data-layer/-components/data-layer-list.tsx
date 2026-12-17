import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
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
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import {
  changeDataLayerStatus,
  dataLayerCategories,
  dataLayerCategoryLabels,
  listDataLayers,
  type DataLayer,
  type DataLayerCategory,
  deleteDataLayer
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

import {
  DATA_LAYER_COLUMN_LABELS,
  DATA_LAYER_COLUMNS,
  DataLayerTableContext,
  type DataLayerTableContextValue
} from './data-layer-columns'
import { DataLayerForm } from './data-layer-form'
import { DataLayerSpecification } from './data-layer-specification'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  name: 'w-28',
  engName: 'w-20',
  category: 'w-16',
  ownerUserId: 'w-20',
  description: 'w-32',
  createTime: 'w-32',
  validFlag: 'w-10',
  actions: 'w-32'
}

export function DataLayerList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [category, setCategory] = React.useState<DataLayerCategory | ''>('')
  const [sort, setSort] = React.useState<'createTime,desc' | 'createTime,asc'>('createTime,desc')
  const [formTarget, setFormTarget] = React.useState<{ layer: DataLayer | null } | null>(null)
  const [specLayer, setSpecLayer] = React.useState<DataLayer | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ layer: DataLayer; next: '0' | '1' } | null>(null)
  const resetPageRef = React.useRef<() => void>(() => {})

  const fullscreen = useFullscreenTransition()
  const { hasPermission, hasAnyPermission } = usePermission()
  const canList = hasPermission('dm:dataLayer:list')
  const canEdit = hasPermission('dm:dataLayer:edit')
  const canAdd = hasPermission('dm:dataLayer:add')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const queryClient = useQueryClient()

  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      if (pending ? previous.has(id) : !previous.has(id)) return previous
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const handleToggleSort = React.useCallback(() => {
    setSort(current => (current === 'createTime,desc' ? 'createTime,asc' : 'createTime,desc'))
    resetPageRef.current()
  }, [])

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filter || undefined,
        category: category || undefined,
        sort
      }
      return {
        queryKey: ['modeling-data-layers', params],
        queryFn: (signal: AbortSignal) => listDataLayers(params, signal)
      }
    },
    [filter, category, sort]
  )

  const buildColumns = React.useCallback(() => DATA_LAYER_COLUMNS, [])

  const { query, table, resetPage } = useListTable<DataLayer, { list: DataLayer[]; total: number }>({
    buildQuery,
    buildColumns,
    getRowId: row => row.id,
    enabled: canList
  })

  React.useEffect(() => {
    resetPageRef.current = resetPage
  }, [resetPage])

  const ownerIds = React.useMemo(
    () => [...new Set((query.data?.list ?? []).map(layer => layer.ownerUserId))].sort(),
    [query.data]
  )
  const ownersQuery = useQuery({
    queryKey: ['modeling-data-layer-owners', ownerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(ownerIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && canReadDirectory && ownerIds.length > 0,
    retry: false
  })
  const ownerNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const person of ownersQuery.data ?? []) map.set(person.id, person.nickname || person.username)
    return map
  }, [ownersQuery.data])

  const statusMutation = useMutation({
    mutationFn: ({ layer, next }: { layer: DataLayer; next: '0' | '1' }) => changeDataLayerStatus(layer.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.layer.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-layers'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '数仓分层已启用' : '数仓分层已停用', type: 'success' })
    },
    onError: error => {
      reportError(error, '状态修改失败')
    }
  })

  const handleToggleStatus = React.useCallback((layer: DataLayer, next: '0' | '1') => {
    setStatusConfirm({ layer, next })
  }, [])

  const tableContext = React.useMemo<DataLayerTableContextValue>(
    () => ({
      sort,
      onToggleSort: handleToggleSort,
      canEdit,
      ownerNames,
      pendingStatus,
      onPendingStatusChange: updatePendingStatus,
      onToggleStatus: handleToggleStatus,
      onSpecification: layer => setSpecLayer(layer),
      onEdit: layer => setFormTarget({ layer })
    }),
    [sort, handleToggleSort, canEdit, ownerNames, pendingStatus, updatePendingStatus, handleToggleStatus]
  )

  const handleSubmitFilters = () => {
    setFilter(name.trim())
    resetPage()
  }

  const handleResetFilters = () => {
    setName('')
    setFilter('')
    setCategory('')
    resetPage()
  }

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ layer: null })}>
      <Plus />
      新增数仓分层
    </Button>
  ) : null

  const actions = canList ? (
    <TableToolbar
      table={table}
      columnLabels={DATA_LAYER_COLUMN_LABELS}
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

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dm:dataLayer:remove',
        noun: '数仓分层',
        remove: deleteDataLayer,
        labelOf: (row: DataLayer) => row.name,
        invalidate: [['modeling-data-layers'], ['modeling-layer-tree'], ['modeling-data-domains', 'options']]
      }}
    >
      <ListPageCard
        title="数仓分层"
        description="贴源、公共、应用三层数仓分层及其建表规范"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="数仓分层名称"
              placeholder="数仓分层名称"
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
              aria-label="筛选分类"
              className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-40"
              value={category}
              onChange={e => {
                setCategory(e.target.value as DataLayerCategory | '')
                setFilter(name.trim())
                resetPage()
              }}
            >
              <option value="">全部分类</option>
              {dataLayerCategories.map(item => (
                <option key={item} value={item}>
                  {dataLayerCategoryLabels[item]}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看数仓分层的权限。</p>
        ) : (
          <DataLayerTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无数仓分层"
                fillHeight
              />
            </TableFillArea>
          </DataLayerTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && <DataLayerForm layer={formTarget.layer} onClose={() => setFormTarget(null)} />}
      {specLayer && <DataLayerSpecification layer={specLayer} canEdit={canEdit} onClose={() => setSpecLayer(null)} />}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用数仓分层' : '停用数仓分层'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用数仓分层“${statusConfirm?.layer.name ?? ''}”吗？`
                : `确认要停用数仓分层“${statusConfirm?.layer.name ?? ''}”吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.layer.id, true)
                statusMutation.mutate({ layer: statusConfirm.layer, next: statusConfirm.next })
              }}
            >
              {statusConfirm?.next === '1' ? '启用' : '停用'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ModelingDeleteProvider>
  )
}
