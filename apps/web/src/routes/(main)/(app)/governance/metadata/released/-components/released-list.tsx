import * as React from 'react'
import type { CellContext, ColumnDef, PaginationState } from '@tanstack/react-table'

import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { Input } from '@/components/ui/input'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { listReleasedMetadataTables, type TableInfo } from '@/lib/api/metadata'
import { MetadataDetailDrawer } from '@/routes/(main)/(app)/governance/metadata/-components/metadata-detail'
import type { DataTableFeatures } from '@/lib/data-table-features'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  tableName: 'w-32',
  tableComment: 'w-32',
  version: 'w-12',
  columnCount: 'w-16',
  updateTime: 'w-32',
  actions: 'w-16'
}

type Ctx = CellContext<DataTableFeatures, TableInfo, unknown>

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as keyof TableInfo]
  return <span>{value === null || value === undefined || value === '' ? '—' : String(value)}</span>
}

const RELEASED_COLUMNS: ColumnDef<DataTableFeatures, TableInfo>[] = [
  { accessorKey: 'id', header: '编号', enableHiding: false },
  { accessorKey: 'tableName', header: '表名称', enableHiding: false },
  { accessorKey: 'tableComment', header: '表注释', cell: TextCell },
  { accessorKey: 'version', header: '版本' },
  { accessorKey: 'columnCount', header: '字段数' },
  { accessorKey: 'updateTime', header: '更新时间' },
  { id: 'actions', header: '操作', enableHiding: false, cell: ({ row }) => <DetailCell id={row.original.id} /> }
]

function DetailCell({ id }: { readonly id: string }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        详情
      </Button>
      {open ? <MetadataDetailDrawer tableId={id} released onClose={() => setOpen(false)} /> : null}
    </>
  )
}

export function ReleasedMetadataList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('md:released:structured:table:list')

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filter || undefined,
        sort: 'tableName,asc' as const
      }
      return {
        queryKey: ['metadata-released-tables', params],
        queryFn: (signal: AbortSignal) => listReleasedMetadataTables(params, signal)
      }
    },
    [filter]
  )

  const { query, table, resetPage } = useListTable<TableInfo, { list: TableInfo[]; total: number }>({
    buildQuery,
    buildColumns: () => RELEASED_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  return (
    <ListPageCard
      title="定版元数据"
      description="已定版的结构化元数据，只读列表带版本号"
      fullscreen={fullscreen}
      filters={
        <>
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
          />
        ) : null
      }
    >
      {!canList ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看定版元数据的权限。</p>
      ) : (
        <TableFillArea fullscreen={fullscreen}>
          <DataTable
            table={table}
            skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
            isLoading={query.isPending}
            isError={query.isError}
            isShowingPreviousRows={query.isPlaceholderData}
            onRetry={() => void query.refetch()}
            emptyTitle="暂无定版元数据"
            fillHeight
          />
        </TableFillArea>
      )}
    </ListPageCard>
  )
}
