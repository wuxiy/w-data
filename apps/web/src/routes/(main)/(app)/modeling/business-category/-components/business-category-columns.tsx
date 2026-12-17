import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { ChevronRight, Eye, PenLine, Plus, Shapes } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { RowActionsMenu } from '@/components/row-actions-menu'
import { DropdownMenuGroup, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { usePermission } from '@/hooks/use-permission'
import type { BusinessCategory } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { cn } from 'cn'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const BUSINESS_CATEGORY_COLUMN_LABELS: Record<string, string> = {
  code: '层级编码',
  engName: '英文缩写',
  dataDomains: '关联的数据分域',
  description: '描述'
}

export interface BusinessCategoryTableContextValue {
  readonly ownerNames: ReadonlyMap<string, string>
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (category: BusinessCategory, next: '0' | '1') => void
  readonly onEdit: (category: BusinessCategory) => void
  readonly onAddChild: (category: BusinessCategory) => void
  readonly onDetail: (category: BusinessCategory) => void
}

export const BusinessCategoryTableContext = React.createContext<BusinessCategoryTableContextValue | null>(null)

function useTableContext(): BusinessCategoryTableContextValue {
  const value = React.useContext(BusinessCategoryTableContext)
  if (!value) throw new Error('BusinessCategoryTableContext is missing')
  return value
}

type Ctx = CellContext<DataTableFeatures, BusinessCategory, unknown>

function NameCell({ row }: Ctx) {
  const canExpand = row.getCanExpand()
  const isExpanded = row.getIsExpanded()

  return (
    <div className="flex items-center gap-2" style={{ paddingLeft: `${row.depth * 24}px` }}>
      {canExpand ? (
        <button
          type="button"
          aria-label={isExpanded ? '收起下级' : '展开下级'}
          onClick={e => {
            e.stopPropagation()
            row.toggleExpanded()
          }}
          className="flex size-5 shrink-0 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronRight className={cn('size-4 transition-transform duration-200', isExpanded && 'rotate-90')} />
        </button>
      ) : (
        <span className="size-5 shrink-0" />
      )}
      <Shapes className="size-4 shrink-0 text-muted-foreground" />
      <span className={cn('truncate text-sm', row.depth === 0 && 'font-medium')}>{row.original.name}</span>
    </div>
  )
}

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'code' | 'engName' | 'description']
  return <span>{value === null || value === undefined || value === '' ? '—' : value}</span>
}

function DomainsCell({ row }: Ctx) {
  const domains = row.original.dataDomains
  if (domains.length === 0) return <span>—</span>
  return (
    <div className="flex max-w-64 flex-wrap gap-1">
      {domains.map(domain => (
        <Badge key={domain.id} variant="secondary" className="max-w-40 truncate">
          {domain.name ?? domain.id}
        </Badge>
      ))}
    </div>
  )
}

function OwnerCell({ row }: Ctx) {
  const { ownerNames } = useTableContext()
  const name = ownerNames.get(row.original.ownerUserId)
  return <span title={name === undefined ? row.original.ownerUserId : undefined}>{name ?? '—'}</span>
}

function StatusCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onToggleStatus } = useTableContext()
  const category = row.original

  return (
    <Switch
      aria-label={`${category.name}状态`}
      checked={category.validFlag === '1'}
      disabled={!hasPermission('dm:businesscategory:edit') || pendingStatus.has(category.id)}
      onCheckedChange={next => onToggleStatus(category, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onEdit, onAddChild, onDetail } = useTableContext()
  const category = row.original
  const locked = pendingStatus.has(category.id)
  // qData keeps an enabled category read-only: edit (and later delete) wait until it is disabled.
  const enabled = category.validFlag === '1'

  return (
    <div className="flex items-center justify-center">
      <RowActionsMenu>
        <DropdownMenuGroup>
          {hasPermission('dm:businesscategory:query') && (
            <DropdownMenuItem onClick={() => onDetail(category)}>
              <Eye />
              详情
            </DropdownMenuItem>
          )}
          {hasPermission('dm:businesscategory:edit') && (
            <DropdownMenuItem disabled={locked || enabled} onClick={() => onEdit(category)}>
              <PenLine />
              {enabled ? '修改业务分类（启用中不可修改，请先停用）' : '修改业务分类'}
            </DropdownMenuItem>
          )}
          {hasPermission('dm:businesscategory:add') && (
            <DropdownMenuItem onClick={() => onAddChild(category)}>
              <Plus />
              添加下级
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </RowActionsMenu>
    </div>
  )
}

/** Column definitions stay at module scope so `flexRender` keeps stable cell components. */
export const BUSINESS_CATEGORY_COLUMNS: ColumnDef<DataTableFeatures, BusinessCategory>[] = [
  { accessorKey: 'name', header: '业务分类名称', enableHiding: false, cell: NameCell },
  { accessorKey: 'code', header: '层级编码', cell: TextCell },
  { accessorKey: 'engName', header: '英文缩写', cell: TextCell },
  { accessorKey: 'dataDomains', header: '关联的数据分域', cell: DomainsCell },
  { accessorKey: 'ownerUserId', header: '负责人', cell: OwnerCell },
  { accessorKey: 'description', header: '描述', cell: TextCell },
  { accessorKey: 'validFlag', header: '状态', cell: StatusCell },
  { id: 'actions', header: () => <div className="text-center">操作</div>, enableHiding: false, cell: ActionsCell },
  deleteColumn<BusinessCategory>()
]
