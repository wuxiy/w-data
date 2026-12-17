import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ExpandedState, useTable } from '@tanstack/react-table'
import { ChevronsDownUp, ChevronsUpDown, Plus, Search, X } from 'lucide-react'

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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import {
  changeBusinessCategoryStatus,
  getBusinessCategoryTree,
  type BusinessCategory,
  deleteBusinessCategory
} from '@/lib/api/modeling'
import { dataTableFeatures } from '@/lib/data-table-features'
import { reportError } from '@/lib/http'

import {
  BUSINESS_CATEGORY_COLUMNS,
  BUSINESS_CATEGORY_COLUMN_LABELS,
  BusinessCategoryTableContext,
  type BusinessCategoryTableContextValue
} from './business-category-columns'
import { BusinessCategoryDetail } from './business-category-detail'
import { BusinessCategoryForm } from './business-category-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const EMPTY_TREE: BusinessCategory[] = []

/** Recursively filters tree nodes by name, abbreviation or code, keeping the parent path. */
function filterTree(nodes: readonly BusinessCategory[], keyword: string): BusinessCategory[] {
  const wanted = keyword.toLowerCase()
  if (!wanted) return [...nodes]
  return nodes.flatMap(node => {
    const matches =
      node.name.toLowerCase().includes(wanted) ||
      node.engName.toLowerCase().includes(wanted) ||
      node.code.toLowerCase().includes(wanted)
    const children = filterTree(node.children ?? [], keyword)
    return matches || children.length > 0 ? [{ ...node, children }] : []
  })
}

function collect(nodes: readonly BusinessCategory[], out: BusinessCategory[] = []): BusinessCategory[] {
  for (const node of nodes) {
    out.push(node)
    collect(node.children ?? [], out)
  }
  return out
}

interface FormTarget {
  readonly category: BusinessCategory | null
  readonly parent: BusinessCategory | null
}

export function BusinessCategoryList() {
  const { hasPermission, hasAnyPermission } = usePermission()
  const canList = hasPermission('dm:businesscategory:list')
  const canAdd = hasPermission('dm:businesscategory:add')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const queryClient = useQueryClient()

  const [search, setSearch] = React.useState('')
  const keyword = search.trim()
  const [expanded, setExpanded] = React.useState<ExpandedState>({})
  const [formTarget, setFormTarget] = React.useState<FormTarget | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ category: BusinessCategory; next: '0' | '1' } | null>(null)
  const fullscreen = useFullscreenTransition()

  const query = useQuery({
    queryKey: ['modeling-business-categories'],
    queryFn: ({ signal }) => getBusinessCategoryTree(signal),
    enabled: canList
  })
  const rawTree = query.data ?? EMPTY_TREE
  const filteredTree = React.useMemo(() => filterTree(rawTree, keyword), [rawTree, keyword])

  // Top-level categories start expanded; deeper levels wait for the user.
  const rootsInitialized = React.useRef(false)
  React.useEffect(() => {
    if (rootsInitialized.current || !rawTree.length) return
    rootsInitialized.current = true
    setExpanded(Object.fromEntries(rawTree.map(node => [node.id, true])))
  }, [rawTree])
  React.useEffect(() => {
    if (keyword) setExpanded(true)
  }, [keyword])

  const table = useTable({
    features: dataTableFeatures,
    data: filteredTree,
    columns: BUSINESS_CATEGORY_COLUMNS,
    getSubRows: (row: BusinessCategory) => row.children,
    getRowId: row => row.id,
    autoResetExpanded: false,
    state: { expanded },
    manualPagination: true,
    paginateExpandedRows: false,
    onExpandedChange: setExpanded
  })

  const ownerIds = React.useMemo(
    () => [...new Set(collect(rawTree).map(category => category.ownerUserId))].sort(),
    [rawTree]
  )
  const ownersQuery = useQuery({
    queryKey: ['modeling-business-category-owners', ownerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(ownerIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && canReadDirectory && ownerIds.length > 0,
    retry: false
  })
  const ownerNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const person of ownersQuery.data ?? []) map.set(person.id, person.nickname || person.username)
    return map
  }, [ownersQuery.data])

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
    mutationFn: ({ category, next }: { category: BusinessCategory; next: '0' | '1' }) =>
      changeBusinessCategoryStatus(category.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.category.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-business-categories'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '业务分类已启用' : '业务分类已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const handleToggleStatus = React.useCallback(
    (category: BusinessCategory, next: '0' | '1') => setStatusConfirm({ category, next }),
    []
  )

  const tableContext = React.useMemo<BusinessCategoryTableContextValue>(
    () => ({
      ownerNames,
      pendingStatus,
      onToggleStatus: handleToggleStatus,
      onEdit: category => setFormTarget({ category, parent: null }),
      onAddChild: category => setFormTarget({ category: null, parent: category }),
      onDetail: category => setDetailId(category.id)
    }),
    [ownerNames, pendingStatus, handleToggleStatus]
  )

  const isAllExpanded = table.getIsAllRowsExpanded()
  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ category: null, parent: null })}>
      <Plus />
      新增业务分类
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dm:businesscategory:remove',
        noun: '业务分类',
        remove: deleteBusinessCategory,
        labelOf: (row: BusinessCategory) => row.name,
        invalidate: [['modeling-business-categories'], ['modeling-models', 'options']]
      }}
    >
      <ListPageCard
        title="业务分类"
        description="按业务对象划分的层级分类，可关联数据分域，供逻辑模型引用"
        fullscreen={fullscreen}
        filters={
          <InputGroup className="w-full sm:w-64">
            <InputGroupAddon>
              <Search className="size-4" />
            </InputGroupAddon>
            <InputGroupInput
              className="text-sm"
              placeholder="搜索业务分类名称、英文缩写或层级编码"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <Button type="button" variant="ghost" size="icon-xs" onClick={() => setSearch('')}>
                  <X className="size-3.5" />
                </Button>
              </InputGroupAddon>
            )}
          </InputGroup>
        }
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={BUSINESS_CATEGORY_COLUMN_LABELS}
              isRefreshing={query.isFetching && !query.isPending}
              isFullscreen={fullscreen.isFullscreen}
              onRefresh={() => void query.refetch()}
              onToggleFullscreen={fullscreen.toggleFullscreen}
              onResetColumns={() => table.setColumnVisibility({})}
              actions={
                <>
                  {addButton}
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={isAllExpanded ? '全部收起' : '全部展开'}
                    onClick={() => setExpanded(isAllExpanded ? {} : true)}
                  >
                    {isAllExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
                  </Button>
                </>
              }
            />
          ) : (
            addButton
          )
        }
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看业务分类的权限。</p>
        ) : (
          <BusinessCategoryTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={['w-48', 'w-28', 'w-20', 'w-40', 'w-20', 'w-32', 'w-10', 'w-12']}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle={keyword ? '没有匹配的业务分类' : '暂无业务分类'}
                showPagination={false}
                fillHeight
              />
            </TableFillArea>
          </BusinessCategoryTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && (
        <BusinessCategoryForm
          category={formTarget.category}
          parent={formTarget.parent}
          tree={rawTree}
          onClose={() => setFormTarget(null)}
        />
      )}
      {detailId && <BusinessCategoryDetail categoryId={detailId} tree={rawTree} onClose={() => setDetailId(null)} />}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用业务分类' : '停用业务分类'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用业务分类“${statusConfirm?.category.name ?? ''}”吗？上级未启用时不能启用。`
                : `确认要停用业务分类“${statusConfirm?.category.name ?? ''}”吗？它的全部下级会一起停用。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.category.id, true)
                statusMutation.mutate({ category: statusConfirm.category, next: statusConfirm.next })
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
