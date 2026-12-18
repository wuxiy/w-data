import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EntityDrawer } from '@/components/entity-drawer'
import { toast } from '@/components/ui/toast'
import { usePermission } from '@/hooks/use-permission'
import { listDataElements } from '@/lib/api/modeling'
import {
  getMetadataTable,
  getReleasedMetadataTable,
  linkMetadataColumn,
  listMetadataTableColumns,
  listMetadataTableVersions,
  listReleasedMetadataTableColumns,
  listReleasedMetadataTableVersions,
  type ColumnRow
} from '@/lib/api/metadata'
import { reportError } from '@/lib/http'

/**
 * The metadata detail drawer (基本信息 / 字段列表与治理信息 / 版本记录), shared by the latest and
 * released pages; on the released page everything is read-only behind the released permissions.
 */
export function MetadataDetailDrawer(props: {
  readonly tableId: string
  readonly released: boolean
  readonly onClose: () => void
}) {
  const { hasPermission } = usePermission()
  const canEdit = !props.released && hasPermission('mc:metadata:table:edit')
  const [tab, setTab] = React.useState<'info' | 'columns' | 'versions'>('info')

  const detail = useQuery({
    queryKey: ['metadata-table-detail', props.tableId, props.released],
    queryFn: ({ signal }) =>
      props.released ? getReleasedMetadataTable(props.tableId, signal) : getMetadataTable(props.tableId, signal),
    refetchOnMount: 'always'
  })
  const columns = useQuery({
    queryKey: ['metadata-table-columns', props.tableId, props.released],
    queryFn: ({ signal }) => listColumns(props.tableId, props.released, signal),
    enabled: tab === 'columns',
    refetchOnMount: 'always'
  })
  const versions = useQuery({
    queryKey: ['metadata-table-versions', props.tableId, props.released],
    queryFn: ({ signal }) => listTableVersions(props.tableId, props.released, signal),
    enabled: tab === 'versions',
    refetchOnMount: 'always'
  })
  const table = detail.data

  return (
    <EntityDrawer
      open
      onClose={props.onClose}
      title="元数据表详情"
      badge={<Badge variant="secondary">{table ? `版本 ${table.version}` : ''}</Badge>}
      description={table?.tableName}
      width={44}
    >
      <div className="space-y-3 px-1 pb-4">
        <div className="flex gap-2 text-sm">
          {(['info', 'columns', 'versions'] as const).map(value => (
            <Button
              key={value}
              type="button"
              variant={tab === value ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setTab(value)}
            >
              {value === 'info' ? '基本信息' : value === 'columns' ? '字段列表' : '版本记录'}
            </Button>
          ))}
        </div>
        {tab === 'info' ? (
          <div className="space-y-2 text-sm">
            <InfoRow label="表名称" value={table?.tableName} />
            <InfoRow label="表注释" value={table?.tableComment} />
            <InfoRow
              label="库 / 模式"
              value={table ? `${table.dbName}${table.schemaName ? ` / ${table.schemaName}` : ''}` : ''}
            />
            <InfoRow label="状态" value={table?.status === '1' ? '已定版' : '未定版'} />
            <InfoRow
              label="字段数"
              value={table?.columnCount === null || table?.columnCount === undefined ? '—' : String(table.columnCount)}
            />
            <InfoRow label="描述" value={table?.description} />
            <InfoRow label="备注" value={table?.remark} />
          </div>
        ) : null}
        {tab === 'columns' ? (
          <ColumnsPanel
            tableId={props.tableId}
            columns={columns.data ?? []}
            isLoading={columns.isPending}
            canEdit={canEdit}
          />
        ) : null}
        {tab === 'versions' ? (
          <ol className="space-y-2 text-sm">
            {(versions.data ?? []).map(log => (
              <li key={log.id}>
                <Badge variant="secondary">v{log.version}</Badge>
                <span className="ml-2">{log.updateType}</span>
                <span className="ml-2 text-muted-foreground">{log.updateMsg ?? ''}</span>
                <span className="ml-2 text-muted-foreground">{log.instanceId ? `实例 ${log.instanceId}` : '手工'}</span>
              </li>
            ))}
            {versions.isPending ? <li className="text-muted-foreground">加载中…</li> : null}
          </ol>
        ) : null}
      </div>
    </EntityDrawer>
  )
}

function InfoRow(props: { readonly label: string; readonly value: string | null | undefined }) {
  return (
    <p>
      <span className="text-muted-foreground">{props.label}：</span>
      {props.value === null || props.value === undefined || props.value === '' ? '—' : props.value}
    </p>
  )
}

function ColumnsPanel(props: {
  readonly tableId: string
  readonly columns: ColumnRow[]
  readonly isLoading: boolean
  readonly canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canReadElements = hasPermission('dp:dataElem:list')
  const [editing, setEditing] = React.useState<string | null>(null)
  const [elementInput, setElementInput] = React.useState('')

  const elementNames = useQuery({
    queryKey: ['metadata-column-element-names'],
    queryFn: ({ signal }) =>
      listDataElements({ page: 1, size: 100, type: '1' }, signal).then(page =>
        page.list.map(element => ({ id: element.id, label: `${element.name}（${element.engName}）` }))
      ),
    enabled: props.canEdit && canReadElements,
    retry: false
  })

  const link = useMutation({
    mutationFn: ({ columnId, dataElemId }: { columnId: string; dataElemId: string | null }) =>
      linkMetadataColumn(columnId, dataElemId),
    onSuccess: () => {
      toast.add({ title: '关联数据元已更新', type: 'success' })
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['metadata-table-columns', props.tableId, false] })
    },
    onError: error => reportError(error, '关联失败')
  })

  const nameOf = (dataElemId: string | null) => {
    if (!dataElemId) return '—'
    const found = (elementNames.data ?? []).find(item => item.id === dataElemId)
    return found ? found.label : `数据元 ${dataElemId}`
  }

  if (props.isLoading) return <p className="text-sm text-muted-foreground">加载中…</p>

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-1">字段</th>
          <th className="py-1">类型</th>
          <th className="py-1">注释</th>
          <th className="py-1">关联数据元</th>
        </tr>
      </thead>
      <tbody>
        {props.columns.map(column => (
          <tr key={column.id} className="border-t">
            <td className="py-1">
              {column.columnName}
              {column.pkFlag === '1' ? (
                <Badge variant="secondary" className="ml-1">
                  PK
                </Badge>
              ) : null}
            </td>
            <td className="py-1">{column.columnType ?? '—'}</td>
            <td className="py-1">{column.columnComment ?? '—'}</td>
            <td className="py-1">
              {editing === column.id ? (
                <div className="flex gap-1">
                  <Input
                    aria-label="数据元编号"
                    className="h-7 w-32"
                    value={elementInput}
                    onChange={event => setElementInput(event.target.value)}
                    placeholder="数据元编号，留空清除"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={link.isPending}
                    onClick={() =>
                      link.mutate({
                        columnId: column.id,
                        dataElemId: elementInput.trim() ? elementInput.trim() : null
                      })
                    }
                  >
                    保存
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    取消
                  </Button>
                </div>
              ) : (
                <span className="flex items-center gap-2">
                  {nameOf(column.dataElemId)}
                  {props.canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditing(column.id)
                        setElementInput(column.dataElemId ?? '')
                      }}
                    >
                      关联
                    </Button>
                  ) : null}
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

async function listColumns(tableId: string, released: boolean, signal?: AbortSignal) {
  return released ? listReleasedMetadataTableColumns(tableId, signal) : listMetadataTableColumns(tableId, signal)
}

async function listTableVersions(tableId: string, released: boolean, signal?: AbortSignal) {
  return released ? listReleasedMetadataTableVersions(tableId, signal) : listMetadataTableVersions(tableId, signal)
}
