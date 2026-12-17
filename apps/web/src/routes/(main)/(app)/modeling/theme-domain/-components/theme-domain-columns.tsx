import * as React from 'react'
import type { CellContext, ColumnDef } from '@tanstack/react-table'
import { ChevronRight, Network, PenLine, Plus } from 'lucide-react'

import { RowActionsMenu } from '@/components/row-actions-menu'
import { Switch } from '@/components/ui/switch'
import { DropdownMenuGroup, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { usePermission } from '@/hooks/use-permission'
import type { ThemeDomain } from '@/lib/api/modeling'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { cn } from 'cn'
import { deleteColumn } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

export const THEME_DOMAIN_COLUMN_LABELS: Record<string, string> = {
  engName: '英文缩写',
  dataLayerName: '所属数仓分层',
  description: '描述'
}

export interface ThemeDomainTableContextValue {
  readonly ownerNames: ReadonlyMap<string, string>
  readonly pendingStatus: ReadonlySet<string>
  readonly onToggleStatus: (theme: ThemeDomain, next: '0' | '1') => void
  readonly onEdit: (theme: ThemeDomain) => void
  readonly onAddChild: (theme: ThemeDomain) => void
}

export const ThemeDomainTableContext = React.createContext<ThemeDomainTableContextValue | null>(null)

function useThemeDomainTableContext(): ThemeDomainTableContextValue {
  const value = React.useContext(ThemeDomainTableContext)
  if (!value) {
    throw new Error('ThemeDomainTableContext is missing')
  }
  return value
}

function NameCell({ row }: CellContext<DataTableFeatures, ThemeDomain, unknown>) {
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
      <Network className="size-4 shrink-0 text-muted-foreground" />
      <span className={cn('truncate text-sm', row.depth === 0 && 'font-medium')}>{row.original.name}</span>
    </div>
  )
}

function TextCell({ getValue }: CellContext<DataTableFeatures, ThemeDomain, unknown>) {
  return <span>{String(getValue() || '—')}</span>
}

function OwnerCell({ row }: CellContext<DataTableFeatures, ThemeDomain, unknown>) {
  const { ownerNames } = useThemeDomainTableContext()
  const name = ownerNames.get(row.original.ownerUserId)
  return <span title={name === undefined ? row.original.ownerUserId : undefined}>{name ?? '—'}</span>
}

function StatusCell({ row }: CellContext<DataTableFeatures, ThemeDomain, unknown>) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onToggleStatus } = useThemeDomainTableContext()
  const theme = row.original

  return (
    <Switch
      aria-label={`${theme.name}状态`}
      checked={theme.validFlag === '1'}
      disabled={!hasPermission('dm:themeDomain:edit') || pendingStatus.has(theme.id)}
      onCheckedChange={next => onToggleStatus(theme, next ? '1' : '0')}
    />
  )
}

function ActionsCell({ row }: CellContext<DataTableFeatures, ThemeDomain, unknown>) {
  const { hasPermission } = usePermission()
  const { pendingStatus, onEdit, onAddChild } = useThemeDomainTableContext()
  const theme = row.original
  const locked = pendingStatus.has(theme.id)

  return (
    <div className="flex items-center justify-center">
      <RowActionsMenu>
        <DropdownMenuGroup>
          {hasPermission('dm:themeDomain:edit') && (
            <DropdownMenuItem disabled={locked} onClick={() => onEdit(theme)}>
              <PenLine />
              修改主题域
            </DropdownMenuItem>
          )}
          {hasPermission('dm:themeDomain:add') && (
            <DropdownMenuItem onClick={() => onAddChild(theme)}>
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
export const THEME_DOMAIN_COLUMNS: ColumnDef<DataTableFeatures, ThemeDomain>[] = [
  { accessorKey: 'name', header: '主题域名称', enableHiding: false, cell: NameCell },
  { accessorKey: 'code', header: '层级编码', cell: TextCell },
  { accessorKey: 'engName', header: '英文缩写', cell: TextCell },
  { accessorKey: 'dataLayerName', header: '所属数仓分层', cell: TextCell },
  { accessorKey: 'ownerUserId', header: '负责人', cell: OwnerCell },
  { accessorKey: 'description', header: '描述', cell: TextCell },
  { accessorKey: 'validFlag', header: '状态', cell: StatusCell },
  { id: 'actions', header: () => <div className="text-center">操作</div>, enableHiding: false, cell: ActionsCell },
  deleteColumn<ThemeDomain>()
]
