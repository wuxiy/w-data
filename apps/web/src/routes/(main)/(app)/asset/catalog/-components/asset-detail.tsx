import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EntityDrawer } from '@/components/entity-drawer'
import { toast } from '@/components/ui/toast'
import { usePermission } from '@/hooks/use-permission'
import {
  getAsset,
  listAssetColumns,
  previewAsset,
  updateAsset,
  updateAssetColumn,
  type AssetColumn,
  type AssetPreview
} from '@/lib/api/asset'
import { useProjectContext } from '@/stores/project-context'
import { reportError } from '@/lib/http'

import { AssetQualityPanel } from './asset-quality'

/**
 * The asset detail drawer: 概览, 字段, 预览 and 质量 tabs. The column edit dialog edits 中文名、是否必填、
 * 主键、关联数据元、描述 behind da:assetColumn:edit. The lineage tab arrives with the first lineage source.
 */
export function AssetDetailDrawer(props: { readonly assetId: string; readonly onClose: () => void }) {
  const { hasPermission } = usePermission()
  const canEdit = hasPermission('da:asset:edit')
  const canEditColumns = hasPermission('da:assetColumn:edit')
  const [tab, setTab] = React.useState<'overview' | 'columns' | 'preview' | 'quality'>('overview')
  const projectId = useProjectContext(state => state.projectId)
  const queryClient = useQueryClient()

  const detail = useQuery({
    queryKey: ['asset-detail', props.assetId],
    queryFn: ({ signal }) => getAsset(props.assetId, signal),
    refetchOnMount: 'always'
  })
  const columns = useQuery({
    queryKey: ['asset-columns', props.assetId],
    queryFn: ({ signal }) => listAssetColumns(props.assetId, signal),
    enabled: tab === 'columns',
    refetchOnMount: 'always'
  })
  const table = detail.data

  return (
    <EntityDrawer
      open
      onClose={props.onClose}
      title="资产详情"
      badge={table ? <Badge variant="secondary">{assetStatusLabelsSafe(table.status)}</Badge> : null}
      description={table?.name}
      width={44}
    >
      <div className="space-y-3 px-1 pb-4">
        <div className="flex gap-2 text-sm">
          {(['overview', 'columns', 'preview', 'quality'] as const).map(value => (
            <Button
              key={value}
              type="button"
              variant={tab === value ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setTab(value)}
            >
              {value === 'overview' ? '概览' : value === 'columns' ? '字段' : value === 'preview' ? '预览' : '质量'}
            </Button>
          ))}
        </div>
        {tab === 'overview' ? (
          <div className="space-y-2 text-sm">
            <InfoRow label="资产名称" value={table?.name} />
            <InfoRow label="数据源" value={table?.datasourceName} />
            <InfoRow label="表名称" value={table?.tableName} />
            <InfoRow label="表注释" value={table?.tableComment} />
            <InfoRow
              label="行数"
              value={table?.dataCount === null || table?.dataCount === undefined ? '—' : String(table.dataCount)}
            />
            <InfoRow
              label="字段数"
              value={table?.fieldCount === null || table?.fieldCount === undefined ? '—' : String(table.fieldCount)}
            />
            <InfoRow label="描述" value={table?.description} />
            {canEdit ? (
              <AssetEditForm
                assetId={props.assetId}
                table={table}
                onSaved={() => {
                  void queryClient.invalidateQueries({ queryKey: ['asset-detail', props.assetId] })
                  void queryClient.invalidateQueries({ queryKey: ['asset-catalog'] })
                }}
              />
            ) : null}
          </div>
        ) : tab === 'columns' ? (
          <ColumnsPanel
            assetId={props.assetId}
            columns={columns.data ?? []}
            isLoading={columns.isPending}
            canEdit={canEditColumns}
          />
        ) : tab === 'preview' ? (
          <PreviewPanel assetId={props.assetId} projectId={projectId ?? ''} active={tab === 'preview'} />
        ) : (
          <AssetQualityPanel assetId={props.assetId} />
        )}
      </div>
    </EntityDrawer>
  )
}

function assetStatusLabelsSafe(status: '1' | '2') {
  return status === '2' ? '已发布' : '未发布'
}

function InfoRow(props: { readonly label: string; readonly value: string | null | undefined }) {
  return (
    <p>
      <span className="text-muted-foreground">{props.label}：</span>
      {props.value === null || props.value === undefined || props.value === '' ? '—' : props.value}
    </p>
  )
}

function AssetEditForm(props: {
  readonly assetId: string
  readonly table:
    | {
        name: string
        catCode: string | null
        tableType: string | null
        description: string | null
      }
    | undefined
  readonly onSaved: () => void
}) {
  const [name, setName] = React.useState(props.table?.name ?? '')
  const [description, setDescription] = React.useState(props.table?.description ?? '')
  const save = useMutation({
    mutationFn: () =>
      updateAsset(props.assetId, {
        name: name.trim(),
        catCode: props.table?.catCode ?? null,
        tableType: props.table?.tableType ?? null,
        dataLayerId: null,
        dataDomainId: null,
        businessCategoryId: null,
        themeDomainId: null,
        description: description.trim() ? description.trim() : null
      }),
    onSuccess: () => {
      toast.add({ title: '资产已修改', type: 'success' })
      props.onSaved()
    },
    onError: error => reportError(error, '修改失败')
  })
  return (
    <form
      className="space-y-2 rounded-md border p-2"
      onSubmit={event => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <span className="w-20 text-muted-foreground">资产名称</span>
        <Input className="h-7" value={name} onChange={event => setName(event.target.value)} maxLength={256} required />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <span className="w-20 text-muted-foreground">描述</span>
        <Input
          className="h-7"
          value={description}
          onChange={event => setDescription(event.target.value)}
          maxLength={512}
        />
      </label>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={save.isPending}>
          保存
        </Button>
      </div>
    </form>
  )
}

function ColumnsPanel(props: {
  readonly assetId: string
  readonly columns: AssetColumn[]
  readonly isLoading: boolean
  readonly canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = React.useState<string | null>(null)
  const [form, setForm] = React.useState({ comment: '', nullable: '0', pk: '0', dataElemId: '', description: '' })

  const save = useMutation({
    mutationFn: ({ columnId }: { columnId: string }) =>
      updateAssetColumn(columnId, {
        columnComment: form.comment.trim() ? form.comment.trim() : null,
        nullableFlag: form.nullable,
        pkFlag: form.pk,
        dataElemId: form.dataElemId.trim() ? form.dataElemId.trim() : null,
        description: form.description.trim() ? form.description.trim() : null
      }),
    onSuccess: () => {
      toast.add({ title: '字段已更新', type: 'success' })
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['asset-columns', props.assetId] })
    },
    onError: error => reportError(error, '字段更新失败')
  })

  if (props.isLoading) return <p className="text-sm text-muted-foreground">加载中…</p>

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-1">字段</th>
          <th className="py-1">类型</th>
          <th className="py-1">中文名</th>
          <th className="py-1">必填 / 主键</th>
          <th className="py-1">操作</th>
        </tr>
      </thead>
      <tbody>
        {props.columns.map(column => (
          <tr key={column.id} className="border-t">
            <td className="py-1">{column.columnName}</td>
            <td className="py-1">{column.columnType ?? '—'}</td>
            <td className="py-1">{column.columnComment ?? '—'}</td>
            <td className="py-1">
              {column.nullableFlag === '1' ? '必填' : '可空'} / {column.pkFlag === '1' ? '主键' : '—'}
            </td>
            <td className="py-1">
              {props.canEdit && editing !== column.id ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(column.id)
                    setForm({
                      comment: column.columnComment ?? '',
                      nullable: column.nullableFlag,
                      pk: column.pkFlag,
                      dataElemId: column.dataElemId ?? '',
                      description: column.description ?? ''
                    })
                  }}
                >
                  编辑
                </Button>
              ) : null}
              {editing === column.id ? (
                <div className="space-y-1">
                  <Input
                    aria-label="中文名"
                    className="h-7"
                    value={form.comment}
                    onChange={event => setForm(previous => ({ ...previous, comment: event.target.value }))}
                    placeholder="中文名"
                  />
                  <div className="flex gap-2">
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={form.nullable === '1'}
                        onChange={event =>
                          setForm(previous => ({ ...previous, nullable: event.target.checked ? '1' : '0' }))
                        }
                      />
                      必填
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={form.pk === '1'}
                        onChange={event => setForm(previous => ({ ...previous, pk: event.target.checked ? '1' : '0' }))}
                      />
                      主键
                    </label>
                  </div>
                  <Input
                    aria-label="关联数据元编号"
                    className="h-7"
                    value={form.dataElemId}
                    onChange={event => setForm(previous => ({ ...previous, dataElemId: event.target.value }))}
                    placeholder="关联数据元编号，留空清除"
                  />
                  <Input
                    aria-label="描述"
                    className="h-7"
                    value={form.description}
                    onChange={event => setForm(previous => ({ ...previous, description: event.target.value }))}
                    placeholder="描述"
                  />
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={save.isPending}
                      onClick={() => save.mutate({ columnId: column.id })}
                    >
                      保存
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      取消
                    </Button>
                  </div>
                </div>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PreviewPanel(props: { readonly assetId: string; readonly projectId: string; readonly active: boolean }) {
  const preview = useQuery({
    queryKey: ['asset-preview', props.assetId, props.projectId],
    queryFn: ({ signal }) => previewAsset(props.assetId, props.projectId, signal),
    enabled: props.active && props.projectId !== '',
    refetchOnMount: 'always'
  })

  if (props.projectId === '') {
    return <p className="text-sm text-muted-foreground">请先在页头选择当前项目。</p>
  }
  if (preview.isPending) return <p className="text-sm text-muted-foreground">加载中…</p>
  if (preview.isError) {
    return (
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground">数据预览失败。</p>
        <Button variant="outline" size="sm" onClick={() => void preview.refetch()}>
          重试
        </Button>
      </div>
    )
  }
  const result: AssetPreview = preview.data
  if (result.rows.length === 0) {
    return <p className="text-sm text-muted-foreground">前 100 行没有数据。</p>
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">前 100 行{result.truncated ? '（已按行数或大小截断）' : ''}</p>
      <div className="max-h-80 overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="text-left">
              {result.columns.map(column => (
                <th key={column.name} className="px-2 py-1 font-medium whitespace-nowrap">
                  {column.name}
                  <span className="ml-1 font-normal text-muted-foreground">{column.type}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, index) => (
              <tr key={index} className="border-t">
                {row.map((value, index2) => (
                  <td key={index2} className="px-2 py-1 whitespace-nowrap">
                    {value === null ? 'NULL' : value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
