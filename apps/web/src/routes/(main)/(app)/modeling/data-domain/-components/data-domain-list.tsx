import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PaginationState } from '@tanstack/react-table'
import { Plus } from 'lucide-react'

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
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { useListTable } from '@/hooks/use-list-table'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import {
  changeDataDomainStatus,
  listDataDomains,
  type DataDomain,
  type DataDomainListQuery,
  deleteDataDomain
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

import {
  DATA_DOMAIN_COLUMNS,
  DATA_DOMAIN_COLUMN_LABELS,
  DataDomainTableContext,
  type DataDomainTableContextValue
} from './data-domain-columns'
import { DataDomainForm } from './data-domain-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const SKELETON_WIDTHS: Record<string, string> = {
  id: 'w-12',
  name: 'w-28',
  engName: 'w-20',
  ownerUserId: 'w-20',
  description: 'w-32',
  remark: 'w-24',
  createTime: 'w-32',
  updateTime: 'w-32',
  validFlag: 'w-10',
  actions: 'w-20'
}

export function DataDomainList() {
  const [name, setName] = React.useState('')
  const [engName, setEngName] = React.useState('')
  const [filter, setFilter] = React.useState({ name: '', engName: '' })
  const [formTarget, setFormTarget] = React.useState<{ domain: DataDomain | null } | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ domain: DataDomain; next: '0' | '1' } | null>(null)

  const fullscreen = useFullscreenTransition()
  const { hasPermission, hasAnyPermission } = usePermission()
  const canList = hasPermission('dm:dataDomain:list')
  const canEdit = hasPermission('dm:dataDomain:edit')
  const canAdd = hasPermission('dm:dataDomain:add')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const queryClient = useQueryClient()

  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      if (pending ? previous.has(id) : !previous.has(id)) return previous
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const buildQuery = React.useCallback(
    (pagination: PaginationState) => {
      const params: DataDomainListQuery = {
        page: pagination.pageIndex + 1,
        size: pagination.pageSize,
        name: filter.name || undefined,
        engName: filter.engName || undefined,
        sort: 'createTime,desc'
      }
      return {
        queryKey: ['modeling-data-domains', params],
        queryFn: (signal: AbortSignal) => listDataDomains(params, signal)
      }
    },
    [filter]
  )

  const { query, table, resetPage } = useListTable<DataDomain, { list: DataDomain[]; total: number }>({
    buildQuery,
    buildColumns: () => DATA_DOMAIN_COLUMNS,
    getRowId: row => row.id,
    enabled: canList
  })

  const ownerIds = React.useMemo(
    () => [...new Set((query.data?.list ?? []).map(domain => domain.ownerUserId))].sort(),
    [query.data]
  )
  const ownersQuery = useQuery({
    queryKey: ['modeling-data-domain-owners', ownerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(ownerIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && canReadDirectory && ownerIds.length > 0,
    retry: false
  })
  const ownerNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const person of ownersQuery.data ?? []) map.set(person.id, person.nickname || person.username)
    return map
  }, [ownersQuery.data])

  const statusMutation = useMutation({
    mutationFn: ({ domain, next }: { domain: DataDomain; next: '0' | '1' }) => changeDataDomainStatus(domain.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.domain.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-domains'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '数据分域已启用' : '数据分域已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const handleToggleStatus = React.useCallback(
    (domain: DataDomain, next: '0' | '1') => setStatusConfirm({ domain, next }),
    []
  )

  const tableContext = React.useMemo<DataDomainTableContextValue>(
    () => ({
      canEdit,
      ownerNames,
      pendingStatus,
      onToggleStatus: handleToggleStatus,
      onEdit: domain => setFormTarget({ domain })
    }),
    [canEdit, ownerNames, pendingStatus, handleToggleStatus]
  )

  const handleSubmitFilters = () => {
    setFilter({ name: name.trim(), engName: engName.trim() })
    resetPage()
  }

  const handleResetFilters = () => {
    setName('')
    setEngName('')
    setFilter({ name: '', engName: '' })
    resetPage()
  }

  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ domain: null })}>
      <Plus />
      新增数据分域
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dm:dataDomain:remove',
        noun: '数据分域',
        remove: deleteDataDomain,
        labelOf: (row: DataDomain) => row.name,
        invalidate: [['modeling-data-domains']]
      }}
    >
      <ListPageCard
        title="数据分域"
        description="按业务对象划分的数据域，供逻辑模型与业务分类引用"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="数据分域名称"
              placeholder="数据分域名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleSubmitFilters()
              }}
            />
            <Input
              aria-label="英文缩写"
              placeholder="英文缩写"
              className="sm:w-40"
              value={engName}
              onChange={e => setEngName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleSubmitFilters()
              }}
            />
            <Button variant="outline" onClick={handleSubmitFilters}>
              查询
            </Button>
            <Button variant="ghost" onClick={handleResetFilters}>
              重置
            </Button>
          </>
        }
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={DATA_DOMAIN_COLUMN_LABELS}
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
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看数据分域的权限。</p>
        ) : (
          <DataDomainTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={table.getVisibleLeafColumns().map(column => SKELETON_WIDTHS[column.id] ?? 'w-24')}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle="暂无数据分域"
                fillHeight
              />
            </TableFillArea>
          </DataDomainTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && <DataDomainForm domain={formTarget.domain} onClose={() => setFormTarget(null)} />}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用数据分域' : '停用数据分域'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用数据分域“${statusConfirm?.domain.name ?? ''}”吗？`
                : `确认要停用数据分域“${statusConfirm?.domain.name ?? ''}”吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.domain.id, true)
                statusMutation.mutate({ domain: statusConfirm.domain, next: statusConfirm.next })
              }}
            >
              {statusConfirm?.next === '1' ? '启用' : '停用'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ModelingDeleteProvider>
  )
}
