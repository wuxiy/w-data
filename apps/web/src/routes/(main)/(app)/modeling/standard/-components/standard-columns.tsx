import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { Eye, PenLine } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { usePermission } from '@/hooks/use-permission'
import { standardStatusLabels, standardTypeLabels, type Standard } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const STANDARD_COLUMN_LABELS: Record<string, string> = {
  type: '类型',
  status: '状态',
  issuingAgency: '发布机构',
  version: '版本',
  releaseDate: '发布日期',
  implementationDate: '实施日期',
  abolitionDate: '废止日期',
  fileUrl: '文件',
  remark: '备注'
}

type Ctx = CellContext<DataTableFeatures, Standard, unknown>

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function TextCell({ row, column }: Ctx) {
  const key = column.id as
    | 'issuingAgency'
    | 'version'
    | 'releaseDate'
    | 'implementationDate'
    | 'abolitionDate'
    | 'remark'
  return <span>{text(row.original[key])}</span>
}

function TypeCell({ row }: Ctx) {
  return <span>{standardTypeLabels[row.original.type]}</span>
}

function StatusCell({ row }: Ctx) {
  return <span>{standardStatusLabels[row.original.status]}</span>
}

function FileCell({ row }: Ctx) {
  const { fileUrl, fileName } = row.original
  if (!fileUrl) return <span>{text(fileName)}</span>
  return (
    <a
      href={fileUrl}
      target="_blank"
      rel="noreferrer noopener"
      className="text-primary underline"
      onClick={event => event.stopPropagation()}
    >
      {fileName || fileUrl}
    </a>
  )
}

export interface StandardTableContextValue {
  readonly onEdit: (standard: Standard) => void
  readonly onDetail: (standard: Standard) => void
}

export const StandardTableContext = React.createContext<StandardTableContextValue | null>(null)

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const actions = React.useContext(StandardTableContext)
  if (!actions) return null
  const standard = row.original
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      {hasPermission('dp:document:edit') ? (
        <Button variant="ghost" size="sm" onClick={() => actions.onEdit(standard)}>
          <PenLine />
          编辑
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => actions.onDetail(standard)}>
        <Eye />
        详情
      </Button>
    </div>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const STANDARD_COLUMNS: ColumnDef<DataTableFeatures, Standard>[] = [
  { accessorKey: 'id', header: '编号', cell: ({ row }) => <span>{row.original.id}</span> },
  { accessorKey: 'code', header: '标准编码', enableHiding: false, cell: ({ row }) => <span>{row.original.code}</span> },
  { accessorKey: 'name', header: '标准名称', enableHiding: false, cell: ({ row }) => <span>{row.original.name}</span> },
  { accessorKey: 'type', header: '类型', cell: TypeCell },
  { accessorKey: 'status', header: '状态', cell: StatusCell },
  { accessorKey: 'issuingAgency', header: '发布机构', cell: TextCell },
  { accessorKey: 'version', header: '版本', cell: TextCell },
  { accessorKey: 'releaseDate', header: '发布日期', cell: TextCell },
  { accessorKey: 'implementationDate', header: '实施日期', cell: TextCell },
  { accessorKey: 'abolitionDate', header: '废止日期', cell: TextCell },
  { accessorKey: 'fileUrl', header: '文件', cell: FileCell },
  { accessorKey: 'remark', header: '备注', cell: TextCell },
  { id: 'actions', header: '操作', enableHiding: false, cell: ActionsCell },
  deleteColumn<Standard>()
]
