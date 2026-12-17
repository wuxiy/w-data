import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ExpandedState, useTable } from '@tanstack/react-table'
import { ChevronsDownUp, ChevronsUpDown, Plus, Search, X } from 'lucide-react'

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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { DataTable } from '@/components/data-table'
import { ListPageCard } from '@/components/list-page-card'
import { TableFillArea } from '@/components/table-fill-area'
import { TableToolbar } from '@/components/table-toolbar'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import { changeThemeDomainStatus, getThemeDomainTree, type ThemeDomain, deleteThemeDomain } from '@/lib/api/modeling'
import { dataTableFeatures } from '@/lib/data-table-features'
import { reportError } from '@/lib/http'

import {
  THEME_DOMAIN_COLUMNS,
  THEME_DOMAIN_COLUMN_LABELS,
  ThemeDomainTableContext,
  type ThemeDomainTableContextValue
} from './theme-domain-columns'
import { ThemeDomainForm } from './theme-domain-form'
import { ModelingDeleteProvider } from '@/routes/(main)/(app)/modeling/-components/delete-confirm'

const EMPTY_TREE: ThemeDomain[] = []

/** Recursively filters tree nodes by name, abbreviation or code, keeping the parent path. */
function filterTree(nodes: ThemeDomain[], keyword: string): ThemeDomain[] {
  const wanted = keyword.toLowerCase()
  if (!wanted) return nodes
  return nodes.flatMap(node => {
    const matches =
      node.name.toLowerCase().includes(wanted) ||
      node.engName.toLowerCase().includes(wanted) ||
      node.code.toLowerCase().includes(wanted)
    const children = filterTree(node.children ?? [], keyword)
    return matches || children.length > 0 ? [{ ...node, children }] : []
  })
}

function collect(nodes: ThemeDomain[], out: ThemeDomain[] = []): ThemeDomain[] {
  for (const node of nodes) {
    out.push(node)
    collect(node.children ?? [], out)
  }
  return out
}

interface FormTarget {
  readonly theme: ThemeDomain | null
  readonly parent: ThemeDomain | null
}

export function ThemeDomainList() {
  const { hasPermission, hasAnyPermission } = usePermission()
  const canList = hasPermission('dm:themeDomain:list')
  const canAdd = hasPermission('dm:themeDomain:add')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const queryClient = useQueryClient()

  const [search, setSearch] = React.useState('')
  const keyword = search.trim()
  const [expanded, setExpanded] = React.useState<ExpandedState>({})
  const [formTarget, setFormTarget] = React.useState<FormTarget | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const [statusConfirm, setStatusConfirm] = React.useState<{ theme: ThemeDomain; next: '0' | '1' } | null>(null)
  const fullscreen = useFullscreenTransition()

  const query = useQuery({
    queryKey: ['modeling-theme-domains'],
    queryFn: ({ signal }) => getThemeDomainTree(signal),
    enabled: canList
  })
  const rawTree = query.data ?? EMPTY_TREE
  const filteredTree = React.useMemo(() => filterTree(rawTree, keyword), [rawTree, keyword])

  // Top-level domains start expanded; deeper levels wait for the user.
  const rootsInitialized = React.useRef(false)
  React.useEffect(() => {
    if (rootsInitialized.current || !rawTree.length) return
    rootsInitialized.current = true
    setExpanded(Object.fromEntries(rawTree.map(node => [node.id, true])))
  }, [rawTree])
  React.useEffect(() => {
    if (keyword) setExpanded(true)
  }, [keyword])

  const table = useTable({
    features: dataTableFeatures,
    data: filteredTree,
    columns: THEME_DOMAIN_COLUMNS,
    getSubRows: (row: ThemeDomain) => row.children,
    getRowId: row => row.id,
    autoResetExpanded: false,
    state: { expanded },
    manualPagination: true,
    paginateExpandedRows: false,
    onExpandedChange: setExpanded
  })

  const ownerIds = React.useMemo(() => [...new Set(collect(rawTree).map(theme => theme.ownerUserId))].sort(), [rawTree])
  const ownersQuery = useQuery({
    queryKey: ['modeling-theme-domain-owners', ownerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(ownerIds, { handleForbiddenLocally: true, silent: true, signal }),
    enabled: canList && canReadDirectory && ownerIds.length > 0,
    retry: false
  })
  const ownerNames = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const person of ownersQuery.data ?? []) map.set(person.id, person.nickname || person.username)
    return map
  }, [ownersQuery.data])

  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      if (pending ? previous.has(id) : !previous.has(id)) return previous
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const statusMutation = useMutation({
    mutationFn: ({ theme, next }: { theme: ThemeDomain; next: '0' | '1' }) => changeThemeDomainStatus(theme.id, next),
    onSettled: (_data, _error, variables) => {
      if (variables) updatePendingStatus(variables.theme.id, false)
      setStatusConfirm(null)
      void queryClient.invalidateQueries({ queryKey: ['modeling-theme-domains'] })
    },
    onSuccess: (_data, variables) => {
      toast.add({ title: variables.next === '1' ? '主题域已启用' : '主题域已停用', type: 'success' })
    },
    onError: error => reportError(error, '状态修改失败')
  })

  const handleToggleStatus = React.useCallback(
    (theme: ThemeDomain, next: '0' | '1') => setStatusConfirm({ theme, next }),
    []
  )

  const tableContext = React.useMemo<ThemeDomainTableContextValue>(
    () => ({
      ownerNames,
      pendingStatus,
      onToggleStatus: handleToggleStatus,
      onEdit: theme => setFormTarget({ theme, parent: null }),
      onAddChild: theme => setFormTarget({ theme: null, parent: theme })
    }),
    [ownerNames, pendingStatus, handleToggleStatus]
  )

  const isAllExpanded = table.getIsAllRowsExpanded()
  const addButton = canAdd ? (
    <Button onClick={() => setFormTarget({ theme: null, parent: null })}>
      <Plus />
      新增主题域
    </Button>
  ) : null

  return (
    <ModelingDeleteProvider
      spec={{
        permission: 'dm:themeDomain:remove',
        noun: '主题域',
        remove: deleteThemeDomain,
        labelOf: (row: ThemeDomain) => row.name,
        invalidate: [['modeling-theme-domains'], ['modeling-models', 'options']]
      }}
    >
      <ListPageCard
        title="主题规划"
        description="按业务主题组织数据的层级树，每个主题域归属一个数仓分层"
        fullscreen={fullscreen}
        filters={
          <InputGroup className="w-full sm:w-64">
            <InputGroupAddon>
              <Search className="size-4" />
            </InputGroupAddon>
            <InputGroupInput
              className="text-sm"
              placeholder="搜索主题域名称、英文缩写或层级编码"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <Button type="button" variant="ghost" size="icon-xs" onClick={() => setSearch('')}>
                  <X className="size-3.5" />
                </Button>
              </InputGroupAddon>
            )}
          </InputGroup>
        }
        actions={
          canList ? (
            <TableToolbar
              table={table}
              columnLabels={THEME_DOMAIN_COLUMN_LABELS}
              isRefreshing={query.isFetching && !query.isPending}
              isFullscreen={fullscreen.isFullscreen}
              onRefresh={() => void query.refetch()}
              onToggleFullscreen={fullscreen.toggleFullscreen}
              onResetColumns={() => table.setColumnVisibility({})}
              actions={
                <>
                  {addButton}
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={isAllExpanded ? '全部收起' : '全部展开'}
                    onClick={() => setExpanded(isAllExpanded ? {} : true)}
                  >
                    {isAllExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
                  </Button>
                </>
              }
            />
          ) : (
            addButton
          )
        }
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看主题规划的权限。</p>
        ) : (
          <ThemeDomainTableContext.Provider value={tableContext}>
            <TableFillArea fullscreen={fullscreen}>
              <DataTable
                table={table}
                skeletonWidths={['w-48', 'w-28', 'w-20', 'w-24', 'w-20', 'w-32', 'w-10', 'w-12']}
                isLoading={query.isPending}
                isError={query.isError}
                isShowingPreviousRows={query.isPlaceholderData}
                onRetry={() => void query.refetch()}
                emptyTitle={keyword ? '没有匹配的主题域' : '暂无主题域'}
                showPagination={false}
                fillHeight
              />
            </TableFillArea>
          </ThemeDomainTableContext.Provider>
        )}
      </ListPageCard>
      {formTarget && (
        <ThemeDomainForm
          theme={formTarget.theme}
          parent={formTarget.parent}
          tree={rawTree}
          onClose={() => setFormTarget(null)}
        />
      )}
      <AlertDialog
        open={statusConfirm !== null}
        onOpenChange={open => {
          if (!open) setStatusConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusConfirm?.next === '1' ? '启用主题域' : '停用主题域'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusConfirm?.next === '1'
                ? `确认要启用主题域“${statusConfirm?.theme.name ?? ''}”吗？上级未启用时不能启用。`
                : `确认要停用主题域“${statusConfirm?.theme.name ?? ''}”吗？它的全部下级会一起停用。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!statusConfirm) return
                updatePendingStatus(statusConfirm.theme.id, true)
                statusMutation.mutate({ theme: statusConfirm.theme, next: statusConfirm.next })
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
