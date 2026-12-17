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
import {
  changeModelStatus,
  getCategoryTree,
  listModels,
  MODEL_STATUS_LABELS,
  modelTableTypeLabels,
  type Category,
  type Model,
  type ModelListQuery,
  type ModelTableType,
  deleteModel
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

import { MODEL_COLUMNS, MODEL_COLUMN_LABELS, ModelTableContext } from './model-columns'
import { ModelDetail } from './model-detail'
import { ModelForm } from './model-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  modelName: 'w-36',
  modelComment: 'w-36',
  tableType: 'w-16',
  status: 'w-16',
  categoryName: 'w-24',
  placement: 'w-48',
  contact: 'w-20',
  validFlag: 'w-10',
  updateTime: 'w-32',
  actions: 'w-32'
}

interface Filters {
  readonly keyword: string
  readonly catCode: string
  readonly tableType: ModelTableType | ''
  readonly status: '0' | '1' | ''
  readonly validFlag: '0' | '1' | ''
}

const NO_FILTERS: Filters = { keyword: '', catCode: '', tableType: '', status: '', validFlag: '' }

function findCategoryByCode(categories: readonly Category[], code: string): Category | null {
  for (const category of categories) {
    if (category.code === code) return category
    const hit = findCategoryByCode(category.children ?? [], code)
    if (hit) return hit
  }
  return null
}

export function ModelList() {
  const { hasPermission } = usePermission()
  const canList = hasPermission('dp:model:list')
  const canAdd = hasPermission('dp:model:add')
  const canSeeCategories = hasPermission('dm:category:list')
  const queryClient = useQueryClient()
  const fullscreen = useFullscreenTransition()

  const [keyword, setKeyword] = React.useState('')
  const [tableType, setTableType] = React.useState<ModelTableType | ''>('')
  const [status, setStatus] = React.useState<'0' | '1' | ''>('')
  const [validFlag, setValidFlag] = React.useState<'0' | '1' | ''>('')
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS)
  const [formTarget, setFormTarget] = React.useState<{ model: Model | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ model: Model; next: '0' | '1' } | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['modeling-categories'],
    queryFn: ({ signal }) => getCategoryTree(signal),
    enabled: canSeeCategories
  })
  const categories = categoriesQuery.data ?? []
  const selectedCategory = filters.catCode ? findCategoryByCode(categories, filters.catCode) : null

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params: ModelListQuery = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        keyword: filters.keyword || undefined,
        catCode: filters.catCode || undefined,
        tableType: filters.tableType || undefined,
        status: filters.status || undefined,
        validFlag: filters.validFlag || undefined,
        sort: 'createTime,desc'
      }
      return {
        queryKey: ['modeling-models', params],
        queryFn: (signal: AbortSignal) => listModels(params, signal)
      }
    },
    [filters]
  )

  const { query, table, resetPage } = useListTable<Model, { list: Model[]; total: number }>({
    buildQuery,
    buildColumns: () => MODEL_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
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
    mutationFn: ({ model, next }: { model: Model; next: '0' | '1' }) => changeModelStatus(model.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.model.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-models'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '模型已启用' : '模型已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const applyFilters = (patch: Partial<Filters>) => {
    setFilters(current => ({ ...current, ...patch }))
    resetPage()
  }

  const search = () => applyFilters({ keyword: keyword.trim() })

  const tableContext = React.useMemo(
    () => ({
      pendingStatus,
      onToggleStatus: (model: Model, next: '0' | '1') => setStatusConfirm({ model, next }),
      onEdit: (model: Model) => setFormTarget({ model }),
      onDetail: (model: Model) => setDetailId(model.id)
    }),
    [pendingStatus]
  )

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ model: null })}>
      <Plus />
      新增模型
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dp:model:remove',
        noun: '模型',
        remove: deleteModel,
        labelOf: (row: Model) => row.modelName,
        invalidate: [
          ['modeling-models'],
          ['modeling-models', 'options'],
          ['modeling-business-category-models'],
          ['modeling-standard-models']
        ]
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
            title="逻辑模型"
            description="模型编码就是将来物化的表名；表类型决定它归属数仓分层与业务分类，还是归属主题域"
            fullscreen={fullscreen}
            filters={
              <>
                <Input
                  aria-label="模型编码或名称"
                  placeholder="模型编码或名称"
                  className="sm:w-48"
                  value={keyword}
                  onChange={e => setKeyword(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') search()
                  }}
                />
                <select
                  aria-label="表类型"
                  className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-32"
                  value={tableType}
                  onChange={e => {
                    const next = e.target.value as ModelTableType | ''
                    setTableType(next)
                    applyFilters({ tableType: next, keyword: keyword.trim() })
                  }}
                >
                  <option value="">全部表类型</option>
                  {(Object.keys(modelTableTypeLabels) as ModelTableType[]).map(value => (
                    <option key={value} value={value}>
                      {modelTableTypeLabels[value]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="发布状态"
                  className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-28"
                  value={status}
                  onChange={e => {
                    const next = e.target.value as '0' | '1' | ''
                    setStatus(next)
                    applyFilters({ status: next, keyword: keyword.trim() })
                  }}
                >
                  <option value="">全部发布状态</option>
                  <option value="0">{MODEL_STATUS_LABELS['0']}</option>
                  <option value="1">{MODEL_STATUS_LABELS['1']}</option>
                </select>
                <select
                  aria-label="启停"
                  className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-28"
                  value={validFlag}
                  onChange={e => {
                    const next = e.target.value as '0' | '1' | ''
                    setValidFlag(next)
                    applyFilters({ validFlag: next, keyword: keyword.trim() })
                  }}
                >
                  <option value="">全部启停</option>
                  <option value="1">启用</option>
                  <option value="0">停用</option>
                </select>
                <Button variant="outline" onClick={search}>
                  查询
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setKeyword('')
                    setTableType('')
                    setStatus('')
                    setValidFlag('')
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
                  columnLabels={MODEL_COLUMN_LABELS}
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
              <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看模型的权限。</p>
            ) : (
              <ModelTableContext.Provider value={tableContext}>
                <TableFillArea fullscreen={fullscreen}>
                  <DataTable
                    table={table}
                    skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                    isLoading={query.isPending}
                    isError={query.isError}
                    isShowingPreviousRows={query.isPlaceholderData}
                    onRetry={() => void query.refetch()}
                    emptyTitle="暂无模型"
                    fillHeight
                  />
                </TableFillArea>
              </ModelTableContext.Provider>
            )}
          </ListPageCard>
        </div>
      </div>
      {formTarget && <ModelForm model={formTarget.model} categories={categories} onClose={() => setFormTarget(null)} />}
      {detailId && <ModelDetail modelId={detailId} onClose={() => setDetailId(null)} />}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用模型' : '停用模型'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用模型“${statusConfirm?.model.modelComment ?? ''}”吗？`
                : `确认要停用模型“${statusConfirm?.model.modelComment ?? ''}”吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.model.id, true)
                statusMutation.mutate({ model: statusConfirm.model, next: statusConfirm.next })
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
