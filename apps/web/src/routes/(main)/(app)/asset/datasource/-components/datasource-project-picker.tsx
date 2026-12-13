import * as React from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePermission } from '@/hooks/use-permission'
import {
  hasProjectPermission,
  listCurrentProjects,
  lookupPeople,
  searchPeople,
  type Person,
  type Project
} from '@/lib/api/project'
import { getTenantId } from '@/lib/auth-session'
import { ApiError } from '@/lib/http'
import { DETAIL_STALE_TIME_MS } from '@/lib/query-client'
import { useAuthStore } from '@/stores/auth/auth-provider'

const DEFAULT_PAGE_SIZE = 10
const PAGE_SIZE_OPTIONS = [10, 20, 30, 50] as const
const MAX_SELECTED_PROJECTS = 100
const EMPTY_PROJECTS: Project[] = []

// Matches WdataIdentityController.requireDirectoryPermission whitelist.
const DIRECTORY_PERMISSIONS = [
  'att:project:list',
  'att:project:add',
  'att:project:edit',
  'att:projectUserRel:list',
  'att:projectUserRel:add',
  'att:project:project:add'
] as const

const DIRECTORY_REQUEST_OPTIONS = {
  handleForbiddenLocally: true,
  silent: true
} as const

function isForbiddenError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403
}

function selectedProjectLabel(id: string, projectNames: ReadonlyMap<string, string>) {
  return projectNames.get(id) ?? `项目 ${id}（未显示在当前项目列表）`
}

function ManagerSearchPicker({
  attempt,
  onSelect,
  onForbidden,
  onError
}: {
  readonly attempt: number
  readonly onSelect: (person: Person) => void
  readonly onForbidden: () => void
  readonly onError: () => void
}) {
  const [search, setSearch] = React.useState('')
  const query = useInfiniteQuery({
    queryKey: ['datasource-project-people', attempt, search],
    queryFn: ({ pageParam, signal }) => searchPeople(search, pageParam, { ...DIRECTORY_REQUEST_OPTIONS, signal }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      pages.reduce((total, item) => total + item.list.length, 0) < last.total ? pages.length + 1 : undefined,
    retry: false,
    staleTime: DETAIL_STALE_TIME_MS,
    gcTime: 0,
    refetchOnMount: 'always'
  })

  React.useEffect(() => {
    if (!query.isError || query.isFetching) return
    if (isForbiddenError(query.error)) {
      onForbidden()
    } else {
      onError()
    }
  }, [query.isError, query.isFetching, query.error, onForbidden, onError])

  const people = query.data?.pages.flatMap(page => page.list) ?? []

  return (
    <div className="space-y-2">
      <Input
        aria-label="搜索用户"
        placeholder="搜索用户名或姓名"
        value={search}
        onChange={e => setSearch(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') e.preventDefault()
        }}
      />
      <div className="max-h-40 overflow-y-auto rounded-lg border p-1">
        {query.isPending && <p className="p-3 text-sm text-muted-foreground">加载中...</p>}
        {!query.isPending && !query.isError && people.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">未找到用户</p>
        )}
        {people.map(person => (
          <button
            key={person.id}
            type="button"
            className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-accent"
            onClick={() => onSelect(person)}
          >
            <span>{person.nickname || person.username}</span>
            <span className="text-muted-foreground">{person.phone || person.username}</span>
          </button>
        ))}
        {query.hasNextPage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            加载更多
          </Button>
        )}
      </div>
    </div>
  )
}

export interface DataSourceProjectPickerProps {
  readonly value: string[]
  readonly disabled: boolean
  readonly canAssign: boolean
  readonly onChange: (projectIds: string[]) => void
}

export function DataSourceProjectPicker({ value, disabled, canAssign, onChange }: DataSourceProjectPickerProps) {
  const userId = useAuthStore(state => state.user?.id)
  const owner = `${getTenantId() ?? ''}:${userId ?? ''}`
  const { hasAnyPermission } = usePermission()
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)

  const [nameInput, setNameInput] = React.useState('')
  const [manager, setManager] = React.useState<Person | null>(null)
  const [managerPickerOpen, setManagerPickerOpen] = React.useState(false)
  const [appliedFilters, setAppliedFilters] = React.useState<{ name?: string; managerId?: string }>({})
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(DEFAULT_PAGE_SIZE)
  const [directoryDenied, setDirectoryDenied] = React.useState(false)
  const [searchFailed, setSearchFailed] = React.useState(false)
  const [searchAttempt, setSearchAttempt] = React.useState(0)
  const [projectNames, setProjectNames] = React.useState<ReadonlyMap<string, string>>(() => new Map())
  const [projectAssignable, setProjectAssignable] = React.useState<ReadonlyMap<string, boolean>>(() => new Map())

  const sectionDisabled = disabled || !canAssign

  const projectsQuery = useQuery({
    queryKey: [
      'projects',
      'current-picker',
      owner,
      { page, size: pageSize, name: appliedFilters.name, managerId: appliedFilters.managerId }
    ],
    queryFn: ({ signal }) =>
      listCurrentProjects(
        {
          page,
          size: pageSize,
          name: appliedFilters.name,
          managerId: appliedFilters.managerId
        },
        signal
      ),
    enabled: userId != null,
    staleTime: DETAIL_STALE_TIME_MS,
    refetchOnMount: 'always'
  })

  const items = projectsQuery.data?.list ?? EMPTY_PROJECTS
  const total = projectsQuery.data?.total ?? 0
  const pageCount = Math.max(Math.ceil(total / pageSize), 1)
  const currentPage = Math.min(page, pageCount)

  React.useEffect(() => {
    if (projectsQuery.data && page > pageCount) {
      setPage(pageCount)
    }
  }, [page, pageCount, projectsQuery.data])

  React.useEffect(() => {
    if (items.length === 0) return
    setProjectNames(previous => {
      let changed = false
      const next = new Map(previous)
      for (const project of items) {
        if (next.get(project.id) !== project.name) {
          next.set(project.id, project.name)
          changed = true
        }
      }
      return changed ? next : previous
    })
    setProjectAssignable(previous => {
      let changed = false
      const next = new Map(previous)
      for (const project of items) {
        const assignable = hasProjectPermission(project, 'da:dataSource:assign')
        if (next.get(project.id) !== assignable) {
          next.set(project.id, assignable)
          changed = true
        }
      }
      return changed ? next : previous
    })
  }, [items])

  const managerIds = React.useMemo(
    () => [...new Set(items.map(project => project.managerId).filter(Boolean))].sort(),
    [items]
  )

  const managersQuery = useQuery({
    queryKey: ['datasource-project-people-lookup', owner, managerIds.join(',')],
    queryFn: ({ signal }) => lookupPeople(managerIds, { ...DIRECTORY_REQUEST_OPTIONS, signal }),
    enabled: userId != null && canReadDirectory && !directoryDenied && managerIds.length > 0,
    retry: false,
    staleTime: DETAIL_STALE_TIME_MS,
    refetchOnMount: 'always'
  })

  const lookupForbidden = managersQuery.isError && isForbiddenError(managersQuery.error)
  const directoryForbidden = !canReadDirectory || directoryDenied || lookupForbidden
  const lookupFailed = !directoryForbidden && managersQuery.isError
  const managerFilterDisabled = sectionDisabled || directoryForbidden || lookupFailed

  React.useEffect(() => {
    if (lookupForbidden && !directoryDenied) {
      setDirectoryDenied(true)
      setSearchFailed(false)
      setManager(null)
      setManagerPickerOpen(false)
    }
  }, [lookupForbidden, directoryDenied])

  React.useEffect(() => {
    if ((directoryForbidden || lookupFailed) && managerPickerOpen) {
      setManagerPickerOpen(false)
    }
  }, [directoryForbidden, lookupFailed, managerPickerOpen])

  const managerMap = React.useMemo(() => {
    const map = new Map<string, Person>()
    for (const person of managersQuery.data ?? []) {
      map.set(person.id, person)
    }
    return map
  }, [managersQuery.data])

  const resolvedProjectNames = React.useMemo(() => {
    if (items.length === 0) return projectNames
    const merged = new Map(projectNames)
    for (const project of items) {
      merged.set(project.id, project.name)
    }
    return merged
  }, [items, projectNames])

  const resolvedProjectAssignable = React.useMemo(() => {
    if (items.length === 0) return projectAssignable
    const merged = new Map(projectAssignable)
    for (const project of items) {
      merged.set(project.id, hasProjectPermission(project, 'da:dataSource:assign'))
    }
    return merged
  }, [items, projectAssignable])

  const selectedSet = React.useMemo(() => new Set(value), [value])

  const handleSearchForbidden = React.useCallback(() => {
    setDirectoryDenied(true)
    setSearchFailed(false)
    setManager(null)
    setManagerPickerOpen(false)
  }, [])

  const handleSearchError = React.useCallback(() => {
    setSearchFailed(true)
    setManager(null)
    setManagerPickerOpen(false)
  }, [])

  const handleQuery = () => {
    if (sectionDisabled) return
    const nextName = nameInput.trim() || undefined
    const nextManagerId = directoryForbidden || lookupFailed ? undefined : manager?.id
    const same = page === 1 && appliedFilters.name === nextName && appliedFilters.managerId === nextManagerId
    setPage(1)
    setAppliedFilters({ name: nextName, managerId: nextManagerId })
    if (same) {
      void projectsQuery.refetch()
    }
  }

  const handleReset = () => {
    if (sectionDisabled) return
    const same =
      page === 1 &&
      pageSize === DEFAULT_PAGE_SIZE &&
      appliedFilters.name === undefined &&
      appliedFilters.managerId === undefined
    setNameInput('')
    setManager(null)
    setManagerPickerOpen(false)
    setSearchFailed(false)
    setPage(1)
    setPageSize(DEFAULT_PAGE_SIZE)
    setAppliedFilters({})
    if (same) {
      void projectsQuery.refetch()
    }
    if (lookupFailed && managerIds.length > 0) {
      void managersQuery.refetch()
    }
  }

  const handleToggle = (project: Project, checked: boolean) => {
    if (sectionDisabled) return
    if (!hasProjectPermission(project, 'da:dataSource:assign')) return
    if (checked) {
      if (!selectedSet.has(project.id) && value.length >= MAX_SELECTED_PROJECTS) return
      setProjectNames(previous => {
        if (previous.get(project.id) === project.name) return previous
        const next = new Map(previous)
        next.set(project.id, project.name)
        return next
      })
      onChange([...new Set([...value, project.id])])
    } else {
      onChange(value.filter(id => id !== project.id))
    }
  }

  const handleRemove = (id: string) => {
    if (sectionDisabled) return
    if (resolvedProjectAssignable.get(id) === false) return
    onChange(value.filter(projectId => projectId !== id))
  }

  return (
    <section aria-label="所属项目" className="space-y-3">
      <div className="space-y-1">
        <Label>所属项目</Label>
        <p className="text-xs text-muted-foreground">可以暂不分配；仅已授权项目可发现表和列。</p>
        <p className="text-xs text-muted-foreground">分配项目需同时具备项目管理员身份及数据源分配权限。</p>
        {!canAssign && <p className="text-xs text-muted-foreground">当前没有数据源项目分配权限。</p>}
      </div>

      {/* Selected projects */}
      <div className="space-y-2 rounded-md border p-3" data-slot="selected-projects">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            已选项目（{value.length} / {MAX_SELECTED_PROJECTS}）
          </span>
        </div>
        {value.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂未选择项目</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {value.map(id => {
              const label = selectedProjectLabel(id, resolvedProjectNames)
              const removeDisabled = sectionDisabled || resolvedProjectAssignable.get(id) === false
              return (
                <Badge key={id} variant="secondary" className="gap-1 pr-1 font-normal">
                  <span>{label}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={removeDisabled}
                    aria-label={`移除 ${label}`}
                    onClick={() => handleRemove(id)}
                  >
                    <X className="size-3" />
                  </Button>
                </Badge>
              )
            })}
          </div>
        )}
      </div>

      {/* Filter bar */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="项目名称"
            placeholder="请输入项目名称"
            className="h-8 min-w-36 flex-1"
            disabled={sectionDisabled}
            maxLength={128}
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleQuery()
              }
            }}
          />
          <Popover
            open={managerPickerOpen && !managerFilterDisabled}
            onOpenChange={open => {
              if (managerFilterDisabled) {
                setManagerPickerOpen(false)
                return
              }
              if (open) {
                setSearchFailed(false)
                setSearchAttempt(current => current + 1)
              }
              setManagerPickerOpen(open)
            }}
          >
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 justify-start font-normal sm:w-40"
                  aria-label="选择负责人"
                  disabled={managerFilterDisabled}
                >
                  <span className="truncate">{manager?.nickname || manager?.username || '选择负责人'}</span>
                </Button>
              }
            />
            <PopoverContent align="start" className="w-72">
              {managerPickerOpen && !managerFilterDisabled ? (
                <ManagerSearchPicker
                  attempt={searchAttempt}
                  onSelect={person => {
                    setManager(person)
                    setSearchFailed(false)
                    setManagerPickerOpen(false)
                  }}
                  onForbidden={handleSearchForbidden}
                  onError={handleSearchError}
                />
              ) : null}
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            disabled={sectionDisabled}
            onClick={handleQuery}
          >
            查询
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8"
            disabled={sectionDisabled}
            onClick={handleReset}
          >
            重置
          </Button>
        </div>
        {(directoryForbidden || lookupFailed) && (
          <p className="text-xs text-muted-foreground">人员目录不可用，暂不支持按负责人筛选。</p>
        )}
        {!directoryForbidden && !lookupFailed && searchFailed && (
          <p className="text-xs text-muted-foreground">人员搜索暂时失败，可重新点击“选择负责人”重试。</p>
        )}
      </div>

      {/* Candidate projects table */}
      <div className="overflow-hidden rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <span className="sr-only">选择</span>
              </TableHead>
              <TableHead>编号</TableHead>
              <TableHead>项目名称</TableHead>
              <TableHead>负责人</TableHead>
              <TableHead>联系方式</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projectsQuery.isPending ? (
              <TableRow>
                <TableCell colSpan={5} className="py-4 text-center text-sm text-muted-foreground">
                  正在加载项目…
                </TableCell>
              </TableRow>
            ) : projectsQuery.isError ? (
              <TableRow>
                <TableCell colSpan={5} className="py-4 text-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    onClick={() => void projectsQuery.refetch()}
                  >
                    项目加载失败，重试
                  </Button>
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-4 text-center text-sm text-muted-foreground">
                  暂无可选项目
                </TableCell>
              </TableRow>
            ) : (
              items.map(project => {
                const isSelected = selectedSet.has(project.id)
                const canSelectRow = hasProjectPermission(project, 'da:dataSource:assign')
                const limitReached = !isSelected && value.length >= MAX_SELECTED_PROJECTS
                const checkboxDisabled = sectionDisabled || !canSelectRow || limitReached
                const managerInfo =
                  directoryForbidden || managersQuery.isError ? undefined : managerMap.get(project.managerId)
                const managerLabel = managerInfo ? managerInfo.nickname || managerInfo.username || '—' : '—'
                const contactLabel = managerInfo?.phone || '—'

                return (
                  <TableRow key={project.id} data-state={isSelected ? 'selected' : undefined}>
                    <TableCell>
                      <Checkbox
                        aria-label={`选择项目 ${project.name}`}
                        checked={isSelected}
                        disabled={checkboxDisabled}
                        onCheckedChange={checked => handleToggle(project, Boolean(checked))}
                      />
                    </TableCell>
                    <TableCell className="tabular-nums">{project.id}</TableCell>
                    <TableCell>{project.name}</TableCell>
                    <TableCell>{managerLabel}</TableCell>
                    <TableCell>{contactLabel}</TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {!projectsQuery.isError && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                共 {total} 条，第 {currentPage} / {pageCount} 页
              </span>
              <select
                aria-label="候选项目每页条数"
                className="h-7 rounded-md border bg-background px-1.5 text-xs text-foreground"
                disabled={sectionDisabled}
                value={String(pageSize)}
                onChange={event => {
                  setPageSize(Number(event.target.value))
                  setPage(1)
                }}
              >
                {PAGE_SIZE_OPTIONS.map(option => (
                  <option key={option} value={String(option)}>
                    {option} 条/页
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={sectionDisabled || currentPage <= 1}
                onClick={() => setPage(current => Math.max(1, current - 1))}
              >
                上一页
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={sectionDisabled || currentPage >= pageCount}
                onClick={() => setPage(current => Math.min(pageCount, current + 1))}
              >
                下一页
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
