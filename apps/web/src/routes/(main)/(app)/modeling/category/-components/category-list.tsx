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
import { changeCategoryStatus, getCategoryTree, type Category, deleteCategory } from '@/lib/api/modeling'
import { dataTableFeatures } from '@/lib/data-table-features'
import { reportError } from '@/lib/http'

import {
  CATEGORY_COLUMNS,
  CATEGORY_COLUMN_LABELS,
  CategoryTableContext,
  type CategoryTableContextValue
} from './category-columns'
import { CategoryForm } from './category-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const EMPTY_TREE: Category[] = []

/** Recursively filters tree nodes by name or code, keeping the parent path. */
function filterTree(nodes: readonly Category[], keyword: string): Category[] {
  const wanted = keyword.toLowerCase()
  if (!wanted) return [...nodes]
  return nodes.flatMap(node => {
    const matches = node.name.toLowerCase().includes(wanted) || node.code.toLowerCase().includes(wanted)
    const children = filterTree(node.children ?? [], keyword)
    return matches || children.length > 0 ? [{ ...node, children }] : []
  })
}

interface FormTarget {
  readonly category: Category | null
  readonly parent: Category | null
}

export function CategoryList() {
  const { hasPermission } = usePermission()
  const canList = hasPermission('dm:category:list')
  const canAdd = hasPermission('dm:category:add')
  const queryClient = useQueryClient()

  const [search, setSearch] = React.useState('')
  const keyword = search.trim()
  const [expanded, setExpanded] = React.useState<ExpandedState>({})
  const [formTarget, setFormTarget] = React.useState<FormTarget | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ category: Category; next: '0' | '1' } | null>(null)
  const fullscreen = useFullscreenTransition()

  const query = useQuery({
    queryKey: ['modeling-categories'],
    queryFn: ({ signal }) => getCategoryTree(signal),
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
    columns: CATEGORY_COLUMNS,
    getSubRows: (row: Category) => row.children,
    getRowId: row => row.id,
    autoResetExpanded: false,
    state: { expanded },
    manualPagination: true,
    paginateExpandedRows: false,
    onExpandedChange: setExpanded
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
    mutationFn: ({ category, next }: { category: Category; next: '0' | '1' }) =>
      changeCategoryStatus(category.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.category.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-categories'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '类目已启用' : '类目已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const handleToggleStatus = React.useCallback(
    (category: Category, next: '0' | '1') => setStatusConfirm({ category, next }),
    []
  )

  const tableContext = React.useMemo<CategoryTableContextValue>(
    () => ({
      pendingStatus,
      onToggleStatus: handleToggleStatus,
      onEdit: category => setFormTarget({ category, parent: null }),
      onAddChild: category => setFormTarget({ category: null, parent: category })
    }),
    [pendingStatus, handleToggleStatus]
  )

  const isAllExpanded = table.getIsAllRowsExpanded()
  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ category: null, parent: null })}>
      <Plus />
      新增类目
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dm:category:remove',
        noun: '类目',
        remove: deleteCategory,
        labelOf: (row: Category) => row.name,
        invalidate: [['modeling-categories']]
      }}
    >
      <ListPageCard
        title="类目管理"
        description="数据元、标准与逻辑模型共用的类目树，按类目编码引用"
        fullscreen={fullscreen}
        filters={
          <InputGroup className="w-full sm:w-64">
            <InputGroupAddon>
              <Search className="size-4" />
            </InputGroupAddon>
            <InputGroupInput
              className="text-sm"
              placeholder="搜索类目名称或编码"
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
              columnLabels={CATEGORY_COLUMN_LABELS}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看类目的权限。</p>
        ) : (
          <CategoryTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={['w-48', 'w-28', 'w-12', 'w-32', 'w-10', 'w-12']}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle={keyword ? '没有匹配的类目' : '暂无类目'}
                showPagination={false}
                fillHeight
              />
            </TableFillArea>
          </CategoryTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && (
        <CategoryForm
          category={formTarget.category}
          parent={formTarget.parent}
          tree={rawTree}
          onClose={() => setFormTarget(null)}
        />
      )}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用类目' : '停用类目'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用类目“${statusConfirm?.category.name ?? ''}”吗？`
                : `确认要停用类目“${statusConfirm?.category.name ?? ''}”吗？`}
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
