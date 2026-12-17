import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2, Trash2 } from 'lucide-react'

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from '@/components/ui/toast'
import { useProjectContext } from '@/stores/project-context'
import { listDataSourceColumns, listDataSourceSchemas, listDataSourceTables } from '@/lib/api/datasource'
import {
  addElementAsset,
  deleteElementAsset,
  listDiscoverableDatasources,
  listElementAssets,
  type AssetRel
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

const SELECT_CLASS = 'h-9 w-full rounded-lg border bg-background px-2 text-sm'

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

/** One related column of the element, resolved when the relation was saved. */
function AssetTable({
  rows,
  canEdit,
  onRemove
}: {
  readonly rows: readonly AssetRel[]
  readonly canEdit: boolean
  readonly onRemove: (row: AssetRel) => void
}) {
  return (
    <div className="overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>数据源</TableHead>
            <TableHead>表</TableHead>
            <TableHead>字段</TableHead>
            <TableHead>字段类型</TableHead>
            <TableHead>备注</TableHead>
            <TableHead>关联时间</TableHead>
            {canEdit ? <TableHead className="w-16 text-right">操作</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={canEdit ? 7 : 6} className="h-16 text-center text-sm text-muted-foreground">
                暂无关联字段
              </TableCell>
            </TableRow>
          ) : (
            rows.map(row => (
              <TableRow key={row.id}>
                <TableCell>
                  {row.datasourceName}
                  <Badge variant="secondary" className="ml-2">
                    {row.datasourceType}
                  </Badge>
                </TableCell>
                <TableCell>{row.tableName}</TableCell>
                <TableCell>{row.columnName}</TableCell>
                <TableCell>{text(row.columnType)}</TableCell>
                <TableCell>{text(row.remark)}</TableCell>
                <TableCell>{new Date(row.createTime).toLocaleString()}</TableCell>
                {canEdit ? (
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon-xs" aria-label="解除关联" onClick={() => onRemove(row)}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

/** Datasource, table and column picked step by step through the datasource domain's discovery. */
function AssetPickerDialog({
  elementId,
  projectId,
  onClose
}: {
  readonly elementId: string
  readonly projectId: string
  readonly onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [datasourceId, setDatasourceId] = React.useState('')
  const [table, setTable] = React.useState('')
  const [column, setColumn] = React.useState('')
  const [remark, setRemark] = React.useState('')

  const discoverable = useQuery({
    queryKey: ['modeling-element-discoverable', elementId, projectId],
    queryFn: ({ signal }) => listDiscoverableDatasources(elementId, projectId, signal),
    retry: false
  })
  const schemas = useQuery({
    queryKey: ['modeling-asset-schemas', projectId, datasourceId],
    queryFn: () => listDataSourceSchemas(datasourceId, projectId),
    enabled: datasourceId !== '',
    retry: false
  })
  // A datasource is registered with exactly one schema, so discovery yields one value.
  const schema = schemas.data?.[0] ?? ''
  const tables = useQuery({
    queryKey: ['modeling-asset-tables', projectId, datasourceId, schema],
    queryFn: () => listDataSourceTables(datasourceId, projectId, schema),
    enabled: datasourceId !== '' && schema !== '',
    retry: false
  })
  const columns = useQuery({
    queryKey: ['modeling-asset-columns', projectId, datasourceId, schema, table],
    queryFn: () => listDataSourceColumns(datasourceId, projectId, schema, table),
    enabled: table !== '',
    retry: false
  })

  const addMutation = useMutation({
    mutationFn: () =>
      addElementAsset(elementId, {
        projectId,
        datasourceId,
        tableName: table,
        columnName: column,
        remark: remark.trim() || null
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['modeling-element-assets', elementId] })
      toast.add({ title: '字段已关联', type: 'success' })
      onClose()
    },
    onError: error => reportError(error, '关联字段失败')
  })

  const valid = datasourceId !== '' && table !== '' && column !== ''
  const denied = (query: { isError: boolean }) =>
    query.isError ? <p className="text-xs text-destructive">加载失败，可能没有在当前项目内发现该数据源的权限</p> : null

  return (
    <Dialog open onOpenChange={open => !open && !addMutation.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>关联字段</DialogTitle>
          <DialogDescription>
            在当前项目的数据源里选一个字段；能不能看到由数据源域按与数据连接页面相同的规则判定
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            if (valid && !addMutation.isPending) addMutation.mutate()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="asset-datasource">数据源 *</Label>
            <select
              id="asset-datasource"
              required
              className={SELECT_CLASS}
              value={datasourceId}
              onChange={e => {
                setDatasourceId(e.target.value)
                setTable('')
                setColumn('')
              }}
            >
              <option value="">请选择</option>
              {(discoverable.data ?? []).map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}（{item.type}）
                </option>
              ))}
            </select>
            {discoverable.isPending ? <p className="text-xs text-muted-foreground">加载中…</p> : null}
            {denied(discoverable)}
            {discoverable.isSuccess && discoverable.data.length === 0 ? (
              <p className="text-xs text-muted-foreground">当前项目里没有可发现的数据源</p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="asset-table">表 *</Label>
            <select
              id="asset-table"
              required
              className={SELECT_CLASS}
              value={table}
              disabled={!tables.data}
              onChange={e => {
                setTable(e.target.value)
                setColumn('')
              }}
            >
              <option value="">请选择</option>
              {(tables.data ?? []).map(item => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
            {denied(schemas)}
            {denied(tables)}
          </div>
          <div className="space-y-2">
            <Label htmlFor="asset-column">字段 *</Label>
            <select
              id="asset-column"
              required
              className={SELECT_CLASS}
              value={column}
              disabled={!columns.data}
              onChange={e => setColumn(e.target.value)}
            >
              <option value="">请选择</option>
              {(columns.data ?? []).map(item => (
                <option key={item.name} value={item.name}>
                  {item.name}（{item.type}）
                </option>
              ))}
            </select>
            {denied(columns)}
          </div>
          <div className="space-y-2">
            <Label htmlFor="asset-remark">备注</Label>
            <Input id="asset-remark" maxLength={512} value={remark} onChange={e => setRemark(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={addMutation.isPending} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!valid || addMutation.isPending}>
              {addMutation.isPending ? '保存中…' : '确定'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The columns of the project's datasources related to the element (qData's asset relation tab). */
export function AssetRelTab({ elementId, canEdit }: { readonly elementId: string; readonly canEdit: boolean }) {
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()
  const [adding, setAdding] = React.useState(false)
  const [removing, setRemoving] = React.useState<AssetRel | null>(null)

  const assets = useQuery({
    queryKey: ['modeling-element-assets', elementId],
    queryFn: ({ signal }) => listElementAssets(elementId, signal)
  })

  const removeMutation = useMutation({
    mutationFn: (row: AssetRel) => deleteElementAsset(elementId, row.id),
    onSettled: (_data, _error, variables) => {
      if (variables) setRemoving(current => (current === variables ? null : current))
      void queryClient.invalidateQueries({ queryKey: ['modeling-element-assets', elementId] })
    },
    onSuccess: () => toast.add({ title: '已解除关联', type: 'success' }),
    onError: error => reportError(error, '解除关联失败')
  })

  return (
    <div className="space-y-3">
      {canEdit ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {projectId ? '在当前项目的数据源里选择要关联的字段' : '请先在工作台选择当前项目，再关联字段'}
          </p>
          <Button size="sm" disabled={!projectId} onClick={() => setAdding(true)}>
            <Link2 />
            关联字段
          </Button>
        </div>
      ) : null}
      <AssetTable rows={assets.data ?? []} canEdit={canEdit} onRemove={setRemoving} />
      {adding && projectId ? (
        <AssetPickerDialog elementId={elementId} projectId={projectId} onClose={() => setAdding(false)} />
      ) : null}
      <AlertDialog
        open={removing !== null}
        onOpenChange={open => {
          if (!open && removeMutation.isIdle) setRemoving(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>解除关联</AlertDialogTitle>
            <AlertDialogDescription>
              {removing
                ? `确认要解除「${removing.datasourceName} · ${removing.tableName} · ${removing.columnName}」的关联吗？`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={removeMutation.isPending}
              onClick={() => removing && removeMutation.mutate(removing)}
            >
              解除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
