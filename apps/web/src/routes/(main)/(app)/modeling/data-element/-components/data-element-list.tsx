import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

import { CategoryTreePanel } from '@/routes/(main)/(app)/modeling/-components/category-tree'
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
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import {
  changeDataElementStatus,
  dataElementTypeLabels,
  getCategoryTree,
  listDataElements,
  type Category,
  type DataElement,
  type DataElementListQuery,
  type DataElementType,
  deleteDataElement
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

import {
  DATA_ELEMENT_COLUMNS,
  DATA_ELEMENT_COLUMN_LABELS,
  DataElementTableContext,
  type DataElementTableContextValue
} from './data-element-columns'
import { DataElementDetail } from './data-element-detail'
import { DataElementForm } from './data-element-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  name: 'w-32',
  engName: 'w-32',
  type: 'w-16',
  categoryName: 'w-28',
  columnType: 'w-20',
  status: 'w-10',
  remark: 'w-32',
  createTime: 'w-32',
  actions: 'w-32'
}

interface Filters {
  readonly name: string
  readonly engName: string
  readonly type: DataElementType | ''
  readonly status: '0' | '1' | ''
  readonly catCode: string
}

const NO_FILTERS: Filters = { name: '', engName: '', type: '', status: '', catCode: '' }

function findCategoryByCode(categories: readonly Category[], code: string): Category | null {
  for (const category of categories) {
    if (category.code === code) return category
    const hit = findCategoryByCode(category.children ?? [], code)
    if (hit) return hit
  }
  return null
}

export function DataElementList() {
  const { hasPermission, hasAnyPermission } = usePermission()
  const canList = hasPermission('dp:dataElem:list')
  const canAdd = hasPermission('dp:dataElem:add')
  const canSeeCategories = hasPermission('dm:category:list')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const queryClient = useQueryClient()
  const fullscreen = useFullscreenTransition()

  const [name, setName] = React.useState('')
  const [engName, setEngName] = React.useState('')
  const [type, setType] = React.useState<DataElementType | ''>('')
  const [status, setStatus] = React.useState<'0' | '1' | ''>('')
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS)
  const [formTarget, setFormTarget] = React.useState<{ element: DataElement | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ element: DataElement; next: '0' | '1' } | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['modeling-categories'],
    queryFn: ({ signal }) => getCategoryTree(signal),
    enabled: canSeeCategories
  })
  const categories = categoriesQuery.data ?? []
  const selectedCategory = filters.catCode ? findCategoryByCode(categories, filters.catCode) : null

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params: DataElementListQuery = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filters.name || undefined,
        engName: filters.engName || undefined,
        type: filters.type || undefined,
        status: filters.status || undefined,
        catCode: filters.catCode || undefined,
        sort: 'createTime,desc'
      }
      return {
        queryKey: ['modeling-data-elements', params],
        queryFn: (signal: AbortSignal) => listDataElements(params, signal)
      }
    },
    [filters]
  )

  const { query, table, resetPage } = useListTable<DataElement, { list: DataElement[]; total: number }>({
    buildQuery,
    buildColumns: () => DATA_ELEMENT_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const ownerIds = React.useMemo(
    () => [...new Set((query.data?.list ?? []).flatMap(row => (row.ownerUserId ? [row.ownerUserId] : [])))].sort(),
    [query.data]
  )
  const ownersQuery = useQuery({
    queryKey: ['modeling-data-element-owners', ownerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(ownerIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && canReadDirectory && ownerIds.length > 0,
    retry: false
  })

  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      if (pending ? previous.has(id) : !previous.has(id)) return previous
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const statusMutation = useMutation({
    mutationFn: ({ element, next }: { element: DataElement; next: '0' | '1' }) =>
      changeDataElementStatus(element.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.element.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-elements'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '数据元已启用' : '数据元已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const tableContext = React.useMemo<DataElementTableContextValue>(
    () => ({
      ownerNames: new Map(
        (ownersQuery.data ?? []).map(person => [person.id, person.nickname || person.username] as const)
      ),
      pendingStatus,
      onToggleStatus: (element, next) => setStatusConfirm({ element, next }),
      onEdit: element => setFormTarget({ element }),
      onDetail: element => setDetailId(element.id)
    }),
    [ownersQuery.data, pendingStatus]
  )

  const applyFilters = (patch: Partial<Filters>) => {
    setFilters(current => ({ ...current, ...patch }))
    resetPage()
  }

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ element: null })}>
      <Plus />
      新增数据元
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dp:dataElem:remove',
        noun: '数据元',
        remove: deleteDataElement,
        labelOf: (row: DataElement) => row.name,
        invalidate: [['modeling-data-elements'], ['modeling-models', 'options'], ['modeling-standards', 'options']]
      }}
    >
      <div className="flex items-start gap-4">
        {canSeeCategories ? (
          <CategoryTreePanel
            categories={categories}
            selectedId={selectedCategory?.id ?? null}
            onSelect={category => applyFilters({ catCode: category?.code ?? '' })}
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <ListPageCard
            title="标准数据元"
            description="数据元与代码表共用一套页面：代码表在详情里维护代码字典与代码映射"
            fullscreen={fullscreen}
            filters={
              <>
                <Input
                  aria-label="名称"
                  placeholder="名称"
                  className="sm:w-40"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') applyFilters({ name: name.trim(), engName: engName.trim() })
                  }}
                />
                <Input
                  aria-label="英文名称"
                  placeholder="英文名称"
                  className="sm:w-40"
                  value={engName}
                  onChange={e => setEngName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') applyFilters({ name: name.trim(), engName: engName.trim() })
                  }}
                />
                <select
                  aria-label="类型"
                  className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-32"
                  value={type}
                  onChange={e => {
                    const next = e.target.value as DataElementType | ''
                    setType(next)
                    applyFilters({ type: next, name: name.trim(), engName: engName.trim() })
                  }}
                >
                  <option value="">全部类型</option>
                  {(Object.keys(dataElementTypeLabels) as DataElementType[]).map(value => (
                    <option key={value} value={value}>
                      {dataElementTypeLabels[value]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="状态"
                  className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-28"
                  value={status}
                  onChange={e => {
                    const next = e.target.value as '0' | '1' | ''
                    setStatus(next)
                    applyFilters({ status: next, name: name.trim(), engName: engName.trim() })
                  }}
                >
                  <option value="">全部状态</option>
                  <option value="1">启用</option>
                  <option value="0">停用</option>
                </select>
                <Button variant="outline" onClick={() => applyFilters({ name: name.trim(), engName: engName.trim() })}>
                  查询
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setName('')
                    setEngName('')
                    setType('')
                    setStatus('')
                    setFilters(NO_FILTERS)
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
                  columnLabels={DATA_ELEMENT_COLUMN_LABELS}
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
              <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看数据元的权限。</p>
            ) : (
              <DataElementTableContext.Provider value={tableContext}>
                <TableFillArea fullscreen={fullscreen}>
                  <DataTable
                    table={table}
                    skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                    isLoading={query.isPending}
                    isError={query.isError}
                    isShowingPreviousRows={query.isPlaceholderData}
                    onRetry={() => void query.refetch()}
                    emptyTitle="暂无数据元"
                    fillHeight
                  />
                </TableFillArea>
              </DataElementTableContext.Provider>
            )}
          </ListPageCard>
        </div>
      </div>
      {formTarget && (
        <DataElementForm element={formTarget.element} categories={categories} onClose={() => setFormTarget(null)} />
      )}
      {detailId && <DataElementDetail elementId={detailId} onClose={() => setDetailId(null)} />}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用数据元' : '停用数据元'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用“${statusConfirm?.element.name ?? ''}”吗？`
                : `确认要停用“${statusConfirm?.element.name ?? ''}”吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.element.id, true)
                statusMutation.mutate({ element: statusConfirm.element, next: statusConfirm.next })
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
