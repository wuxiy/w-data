import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import {
  getCategoryTree,
  listStandards,
  standardTypeLabels,
  type Standard,
  type StandardListQuery,
  type StandardType,
  deleteStandard
} from '@/lib/api/modeling'

import { STANDARD_COLUMNS, STANDARD_COLUMN_LABELS, StandardTableContext } from './standard-columns'
import { StandardDetail } from './standard-detail'
import { StandardForm } from './standard-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  code: 'w-32',
  name: 'w-40',
  type: 'w-20',
  status: 'w-16',
  issuingAgency: 'w-36',
  version: 'w-20',
  releaseDate: 'w-24',
  implementationDate: 'w-24',
  abolitionDate: 'w-24',
  fileUrl: 'w-32',
  remark: 'w-32',
  actions: 'w-32'
}

/** qData's four menus (national, industry, local, group standards) are the kinds of one page. */
const ALL_KINDS = 'all'
const KINDS: readonly { readonly value: string; readonly label: string }[] = [
  { value: ALL_KINDS, label: '全部' },
  ...(Object.keys(standardTypeLabels) as StandardType[]).map(value => ({ value, label: standardTypeLabels[value] }))
]

/** The tab value back to a type filter; the "all" tab clears it. */
function kindOf(value: string): StandardType | '' {
  return value === ALL_KINDS ? '' : (value as StandardType)
}

interface Filters {
  readonly code: string
  readonly name: string
  readonly type: StandardType | ''
}

const NO_FILTERS: Filters = { code: '', name: '', type: '' }

export function StandardList() {
  const { hasPermission } = usePermission()
  const canList = hasPermission('dp:document:list')
  const canAdd = hasPermission('dp:document:add')
  const canSeeCategories = hasPermission('dm:category:list')
  const fullscreen = useFullscreenTransition()

  const [code, setCode] = React.useState('')
  const [name, setName] = React.useState('')
  const [filters, setFilters] = React.useState<Filters>(NO_FILTERS)
  const [formTarget, setFormTarget] = React.useState<{ standard: Standard | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['modeling-categories'],
    queryFn: ({ signal }) => getCategoryTree(signal),
    enabled: canSeeCategories
  })
  const categories = categoriesQuery.data ?? []

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params: StandardListQuery = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        code: filters.code || undefined,
        name: filters.name || undefined,
        type: filters.type || undefined,
        sort: 'code,asc'
      }
      return {
        queryKey: ['modeling-standards', params],
        queryFn: (signal: AbortSignal) => listStandards(params, signal)
      }
    },
    [filters]
  )

  const { query, table, resetPage } = useListTable<Standard, { list: Standard[]; total: number }>({
    buildQuery,
    buildColumns: () => STANDARD_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const applyFilters = (patch: Partial<Filters>) => {
    setFilters(current => ({ ...current, ...patch }))
    resetPage()
  }

  const search = () => applyFilters({ code: code.trim(), name: name.trim() })

  const tableContext = React.useMemo(
    () => ({
      onEdit: (standard: Standard) => setFormTarget({ standard }),
      onDetail: (standard: Standard) => setDetailId(standard.id)
    }),
    []
  )

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ standard: null })}>
      <Plus />
      登记标准
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dp:document:remove',
        noun: '标准',
        remove: deleteStandard,
        labelOf: (row: Standard) => row.code,
        invalidate: [
          ['modeling-standards'],
          ['modeling-standards', 'options'],
          ['modeling-standard-elements'],
          ['modeling-standard-models']
        ]
      }}
    >
      <ListPageCard
        title="标准登记"
        description="国家、行业、地方、团体四类标准登记在一处，数据元可以引用它们"
        fullscreen={fullscreen}
        filters={
          <>
            <Tabs
              value={filters.type || ALL_KINDS}
              onValueChange={value => applyFilters({ type: kindOf(String(value)) })}
              className="gap-0"
            >
              <TabsList variant="line" className="gap-3 *:data-[slot=tabs-trigger]:flex-none">
                {KINDS.map(kind => (
                  <TabsTrigger key={kind.value} value={kind.value} className="after:hidden">
                    {kind.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Input
              aria-label="标准编码"
              placeholder="标准编码"
              className="sm:w-40"
              value={code}
              onChange={e => setCode(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') search()
              }}
            />
            <Input
              aria-label="标准名称"
              placeholder="标准名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') search()
              }}
            />
            <Button variant="outline" onClick={search}>
              查询
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setCode('')
                setName('')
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
              columnLabels={STANDARD_COLUMN_LABELS}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看标准的权限。</p>
        ) : (
          <StandardTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无登记的标准"
                fillHeight
              />
            </TableFillArea>
          </StandardTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && (
        <StandardForm standard={formTarget.standard} categories={categories} onClose={() => setFormTarget(null)} />
      )}
      {detailId && <StandardDetail standardId={detailId} onClose={() => setDetailId(null)} />}
    </ModelingDeleteProvider>
  )
}
