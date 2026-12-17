import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { Eye, PenLine } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { usePermission } from '@/hooks/use-permission'
import { MODEL_STATUS_LABELS, modelTableTypeLabels, type Model } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const MODEL_COLUMN_LABELS: Record<string, string> = {
  tableType: '表类型',
  categoryName: '类目',
  placement: '归属',
  contact: '联系人',
  updateTime: '更新时间'
}

type Ctx = CellContext<DataTableFeatures, Model, unknown>

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function TextCell({ row, column }: Ctx) {
  const key = column.id as 'categoryName' | 'contact' | 'contactNumber'
  return <span>{text(row.original[key])}</span>
}

/** Where the model sits: the layer, domain and category of a non-application table, or the theme domain. */
function placement(model: Model) {
  if (model.tableType === '4')
    return model.themeDomainName ? `${model.themeDomainName}（${model.themeDomainCode ?? ''}）` : null
  return [model.dataLayerName, model.dataDomainName, model.businessCategoryName].filter(Boolean).join(' / ') || null
}

function TypeCell({ row }: Ctx) {
  return <span>{modelTableTypeLabels[row.original.tableType]}</span>
}

function PlacementCell({ row }: Ctx) {
  return <span>{text(placement(row.original))}</span>
}

function StatusCell({ row }: Ctx) {
  return <span>{MODEL_STATUS_LABELS[row.original.status]}</span>
}

function SwitchCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const actions = React.useContext(ModelTableContext)
  const model = row.original
  if (!actions) return null
  return (
    <Switch
      aria-label={`${model.modelName}启停`}
      checked={model.validFlag === '1'}
      disabled={!hasPermission('dp:model:edit') || actions.pendingStatus.has(model.id)}
      onCheckedChange={next => actions.onToggleStatus(model, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const actions = React.useContext(ModelTableContext)
  if (!actions) return null
  const model = row.original
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {hasPermission('dp:model:edit') ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={actions.pendingStatus.has(model.id)}
          onClick={() => actions.onEdit(model)}
        >
          <PenLine />
          编辑
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => actions.onDetail(model)}>
        <Eye />
        详情
      </Button>
    </div>
  )
}

export interface ModelTableContextValue {
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (model: Model, next: '0' | '1') => void
  readonly onEdit: (model: Model) => void
  readonly onDetail: (model: Model) => void
}

export const ModelTableContext = React.createContext<ModelTableContextValue | null>(null)

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const MODEL_COLUMNS: ColumnDef<DataTableFeatures, Model>[] = [
  { accessorKey: 'id', header: '编号', cell: ({ row }) => <span>{row.original.id}</span> },
  {
    accessorKey: 'modelName',
    header: '模型编码',
    enableHiding: false,
    cell: ({ row }) => <span>{row.original.modelName}</span>
  },
  {
    accessorKey: 'modelComment',
    header: '模型名称',
    enableHiding: false,
    cell: ({ row }) => <span>{row.original.modelComment}</span>
  },
  { accessorKey: 'tableType', header: '表类型', cell: TypeCell },
  { accessorKey: 'status', header: '发布状态', cell: StatusCell },
  { accessorKey: 'categoryName', header: '类目', cell: TextCell },
  { accessorKey: 'placement', header: '归属', cell: PlacementCell },
  { accessorKey: 'contact', header: '联系人', cell: TextCell },
  { accessorKey: 'validFlag', header: '启停', cell: SwitchCell },
  {
    accessorKey: 'updateTime',
    header: '更新时间',
    cell: ({ row }) => <>{new Date(row.original.updateTime).toLocaleString()}</>
  },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell },
  deleteColumn<Model>()
]
