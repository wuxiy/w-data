import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { ChevronRight, PenLine, Plus, Tags } from 'lucide-react'

import { RowActionsMenu } from '@/components/row-actions-menu'
import { DropdownMenuGroup, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { usePermission } from '@/hooks/use-permission'
import type { Category } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { cn } from 'cn'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const CATEGORY_COLUMN_LABELS: Record<string, string> = {
  code: '类目编码',
  sortOrder: '排序',
  description: '描述'
}

export interface CategoryTableContextValue {
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (category: Category, next: '0' | '1') => void
  readonly onEdit: (category: Category) => void
  readonly onAddChild: (category: Category) => void
}

export const CategoryTableContext = React.createContext<CategoryTableContextValue | null>(null)

function useTableContext(): CategoryTableContextValue {
  const value = React.useContext(CategoryTableContext)
  if (!value) throw new Error('CategoryTableContext is missing')
  return value
}

type Ctx = CellContext<DataTableFeatures, Category, unknown>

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
      <Tags className="size-4 shrink-0 text-muted-foreground" />
      <span className={cn('truncate text-sm', row.depth === 0 && 'font-medium')}>{row.original.name}</span>
    </div>
  )
}

function TextCell({ row, column }: Ctx) {
  const value = row.original[column.id as 'code' | 'description']
  return <span>{value === null || value === undefined || value === '' ? '—' : value}</span>
}

function SortCell({ row }: Ctx) {
  return <span>{row.original.sortOrder}</span>
}

function StatusCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onToggleStatus } = useTableContext()
  const category = row.original

  return (
    <Switch
      aria-label={`${category.name}状态`}
      checked={category.validFlag === '1'}
      disabled={!hasPermission('dm:category:edit') || pendingStatus.has(category.id)}
      onCheckedChange={next => onToggleStatus(category, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: Ctx) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onEdit, onAddChild } = useTableContext()
  const category = row.original
  const locked = pendingStatus.has(category.id)

  return (
    <div className="flex items-center justify-center">
      <RowActionsMenu>
        <DropdownMenuGroup>
          {hasPermission('dm:category:edit') && (
            <DropdownMenuItem disabled={locked} onClick={() => onEdit(category)}>
              <PenLine />
              修改类目
            </DropdownMenuItem>
          )}
          {hasPermission('dm:category:add') && (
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
export const CATEGORY_COLUMNS: ColumnDef<DataTableFeatures, Category>[] = [
  { accessorKey: 'name', header: '类目名称', enableHiding: false, cell: NameCell },
  { accessorKey: 'code', header: '类目编码', cell: TextCell },
  { accessorKey: 'sortOrder', header: '排序', cell: SortCell },
  { accessorKey: 'description', header: '描述', cell: TextCell },
  { accessorKey: 'validFlag', header: '状态', cell: StatusCell },
  { id: 'actions', header: () => <div className="text-center">操作</div>, enableHiding: false, cell: ActionsCell },
  deleteColumn<Category>()
]
