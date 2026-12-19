import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CellContext, ColumnDef, PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { DataTable } from '@/components/data-table'
import { EntityDrawer } from '@/components/entity-drawer'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { assetStatusLabels, listAssets, registerAssets, tableTypeLabels, type Asset } from '@/lib/api/asset'
import { AssetDetailDrawer } from './asset-detail'
import { listDiscoverables } from '@/lib/api/metadata'
import { listDataLayers, listDataDomains, getBusinessCategoryTree } from '@/lib/api/modeling'
import { listDataSourceSchemas, listDataSourceTables } from '@/lib/api/datasource'
import { useProjectContext } from '@/stores/project-context'
import { reportError } from '@/lib/http'
import type { DataTableFeatures } from '@/lib/data-table-features'

const SKELETON_WIDTHS: Record<string, string> = {
  name: 'w-32',
  datasourceName: 'w-24',
  tableName: 'w-28',
  tableType: 'w-16',
  dataCount: 'w-16',
  fieldCount: 'w-16',
  status: 'w-16',
  updateTime: 'w-32'
}

type Ctx = CellContext<DataTableFeatures, Asset, unknown>

/** Timestamps arrive as ISO strings from the API; the table shows them in local time like the other lists. */
function TimeCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'createTime' | 'updateTime']
  return <span>{value ? new Date(value).toLocaleString() : '—'}</span>
}

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as keyof Asset]
  return <span>{value === null || value === undefined || value === '' ? '—' : String(value)}</span>
}

const ASSET_COLUMNS: ColumnDef<DataTableFeatures, Asset>[] = [
  { accessorKey: 'name', header: '资产名称', enableHiding: false },
  { accessorKey: 'datasourceName', header: '数据源', cell: TextCell },
  { accessorKey: 'tableName', header: '表名称', cell: TextCell },
  {
    id: 'tableType',
    header: '表类型',
    cell: ({ row }) => (row.original.tableType ? tableTypeLabels[row.original.tableType] : '—')
  },
  { accessorKey: 'dataCount', header: '数据量', cell: TextCell },
  { accessorKey: 'fieldCount', header: '字段量', cell: TextCell },
  {
    id: 'status',
    header: '状态',
    cell: ({ row }) => (
      <Badge variant={row.original.status === '2' ? 'secondary' : 'outline'}>
        {assetStatusLabels[row.original.status]}
      </Badge>
    )
  },
  { accessorKey: 'createTime', header: '创建时间', cell: TimeCell },
  { accessorKey: 'updateTime', header: '更新时间', cell: TimeCell },
  {
    id: 'actions',
    header: '操作',
    enableHiding: false,
    cell: ({ row }) => <DetailCell id={row.original.id} />
  }
]

function DetailCell({ id }: { readonly id: string }) {
  const canQuery = usePermission().hasPermission('da:asset:query')
  const [open, setOpen] = React.useState(false)
  if (!canQuery) return null
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        详情
      </Button>
      {open ? <AssetDetailDrawer assetId={id} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

export function AssetCatalog() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [registerOpen, setRegisterOpen] = React.useState(false)

  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:asset:list')
  const canAdd = hasPermission('da:asset:add')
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
        queryKey: ['asset-catalog', params],
        queryFn: (signal: AbortSignal) => listAssets(params, signal)
      }
    },
    [filter]
  )

  const { query, table, resetPage } = useListTable<Asset, { list: Asset[]; total: number }>({
    buildQuery,
    buildColumns: () => ASSET_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const addButton =
    canAdd && projectId ? (
      <Button onClick={() => setRegisterOpen(true)}>
        <Plus />
        注册资产
      </Button>
    ) : null

  return (
    <>
      <ListPageCard
        title="资产地图"
        description="从当前项目可发现的数据源批量登记的表类型资产"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="资产名称"
              placeholder="资产名称"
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看资产地图的权限。</p>
        ) : !projectId ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">请先在页头选择当前项目。</p>
        ) : (
          <TableFillArea fullscreen={fullscreen}>
            <DataTable
              table={table}
              skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
              isLoading={query.isPending}
              isError={query.isError}
              isShowingPreviousRows={query.isPlaceholderData}
              onRetry={() => void query.refetch()}
              emptyTitle="暂无资产"
              fillHeight
            />
          </TableFillArea>
        )}
      </ListPageCard>
      {registerOpen && projectId ? (
        <RegisterDialog
          projectId={projectId}
          onClose={() => setRegisterOpen(false)}
          onRegistered={() => {
            setRegisterOpen(false)
            void queryClient.invalidateQueries({ queryKey: ['asset-catalog'] })
          }}
        />
      ) : null}
    </>
  )
}

function RegisterDialog(props: {
  readonly projectId: string
  readonly onClose: () => void
  readonly onRegistered: () => void
}) {
  const [datasourceId, setDatasourceId] = React.useState('')
  const [picked, setPicked] = React.useState<Map<string, string>>(new Map())
  const [tableType, setTableType] = React.useState('1')
  const [catCode, setCatCode] = React.useState('')
  const [layerId, setLayerId] = React.useState('')
  const [domainId, setDomainId] = React.useState('')
  const [categoryId, setCategoryId] = React.useState('')
  const [description, setDescription] = React.useState('')

  const discoverables = useQuery({
    queryKey: ['metadata-collection-discoverables', props.projectId],
    queryFn: ({ signal }) => listDiscoverables(props.projectId, signal)
  })
  // Discovery is scoped to the schema the datasource is registered with: the registered schema on
  // PostgreSQL, where it differs from the database name, and the database on Doris.
  const schemas = useQuery({
    queryKey: ['asset-register-schemas', datasourceId, props.projectId],
    queryFn: ({ signal }) => listDataSourceSchemas(datasourceId, props.projectId, signal),
    enabled: datasourceId !== ''
  })
  const schema = schemas.data?.[0] ?? ''
  const tables = useQuery({
    queryKey: ['asset-register-tables', datasourceId, schema, props.projectId],
    queryFn: ({ signal }) =>
      listDataSourceTables(datasourceId, props.projectId, schema, signal).then(items =>
        items.map(item => ({ name: item.name, comment: item.remarks }))
      ),
    enabled: datasourceId !== '' && schema !== ''
  })

  const layers = useQuery({
    queryKey: ['asset-register-layers'],
    queryFn: ({ signal }) => listDataLayers({ page: 1, size: 100 }, signal).then(page => page.list)
  })
  const domains = useQuery({
    queryKey: ['asset-register-domains'],
    queryFn: ({ signal }) => listDataDomains({ page: 1, size: 100 }, signal).then(page => page.list)
  })
  const categories = useQuery({
    queryKey: ['asset-register-categories'],
    queryFn: ({ signal }) =>
      getBusinessCategoryTree(signal).then(function flatten(items): { id: string; name: string }[] {
        return items.flatMap(item => [{ id: item.id, name: item.name }, ...flatten(item.children)])
      })
  })

  const register = useMutation({
    mutationFn: () =>
      registerAssets({
        projectId: props.projectId,
        datasourceId,
        catCode: catCode.trim() ? catCode.trim() : null,
        tableType,
        dataLayerId: layerId || null,
        dataDomainId: domainId || null,
        businessCategoryId: categoryId || null,
        themeDomainId: null,
        description: description.trim() ? description.trim() : null,
        items: [...picked.entries()].map(([tableName, assetName]) => ({
          tableName,
          assetName: assetName.trim() && assetName !== tableName ? assetName.trim() : null,
          tableComment: tables.data?.find(table => table.name === tableName)?.comment ?? null
        }))
      }),
    onSuccess: result => {
      toast.add({ title: `已登记 ${result.length} 个资产`, type: 'success' })
      props.onRegistered()
    },
    onError: error => reportError(error, '登记失败')
  })

  return (
    <EntityDrawer open onClose={props.onClose} title="注册资产" width={44}>
      <form
        className="space-y-4 px-1 pb-4"
        onSubmit={event => {
          event.preventDefault()
          register.mutate()
        }}
      >
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">数据源（当前项目内可发现的）</span>
          <select
            className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5 text-sm"
            value={datasourceId}
            onChange={event => {
              setDatasourceId(event.target.value)
              setPicked(new Map())
            }}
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
        {datasourceId ? (
          <div className="space-y-2 text-sm">
            <span className="text-muted-foreground">选择表（实时发现）</span>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-2">
              {(tables.data ?? []).map(table => (
                <label key={table.name} className="flex items-center gap-2">
                  <Checkbox
                    checked={picked.has(table.name)}
                    onCheckedChange={checked => {
                      setPicked(previous => {
                        const next = new Map(previous)
                        if (checked) next.set(table.name, table.name)
                        else next.delete(table.name)
                        return next
                      })
                    }}
                  />
                  {table.name}
                  {table.comment ? <span className="text-muted-foreground">{table.comment}</span> : null}
                </label>
              ))}
              {tables.isPending ? <p className="text-muted-foreground">加载中…</p> : null}
              {tables.data?.length === 0 ? <p className="text-muted-foreground">该数据源没有可发现的普通表。</p> : null}
            </div>
            {[...picked.keys()].map(tableName => (
              <label key={tableName} className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">资产名称（{tableName}）</span>
                <Input
                  className="h-7 w-56"
                  value={picked.get(tableName) ?? tableName}
                  onChange={event => setPicked(previous => new Map(previous).set(tableName, event.target.value))}
                />
              </label>
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="space-y-1">
            <span className="text-muted-foreground">表类型</span>
            <select
              className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5"
              value={tableType}
              onChange={event => setTableType(event.target.value)}
            >
              {Object.entries(tableTypeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">类目（建模类目编码，可选）</span>
            <Input value={catCode} onChange={event => setCatCode(event.target.value)} maxLength={256} />
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">数仓分层（可选）</span>
            <select
              className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5"
              value={layerId}
              onChange={event => setLayerId(event.target.value)}
            >
              <option value="">—</option>
              {(layers.data ?? []).map(layer => (
                <option key={layer.id} value={layer.id}>
                  {layer.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">数据分域（可选）</span>
            <select
              className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5"
              value={domainId}
              onChange={event => setDomainId(event.target.value)}
            >
              <option value="">—</option>
              {(domains.data ?? []).map(domain => (
                <option key={domain.id} value={domain.id}>
                  {domain.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">业务分类（可选）</span>
            <select
              className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5"
              value={categoryId}
              onChange={event => setCategoryId(event.target.value)}
            >
              <option value="">—</option>
              {(categories.data ?? []).map(category => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground">描述（可选）</span>
            <Input value={description} onChange={event => setDescription(event.target.value)} maxLength={512} />
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={props.onClose} disabled={register.isPending}>
            取消
          </Button>
          <Button type="submit" disabled={register.isPending || picked.size === 0 || !datasourceId}>
            登记选中 {picked.size} 张表
          </Button>
        </div>
      </form>
    </EntityDrawer>
  )
}
