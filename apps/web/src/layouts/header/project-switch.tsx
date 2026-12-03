import * as React from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'

import { currentProjects } from '@/lib/api/project'
import { getTenantId } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth/auth-provider'
import { useProjectContext } from '@/stores/project-context'

export function ProjectSwitch() {
  const userId = useAuthStore(state => state.user?.id)
  const owner = `${getTenantId() ?? ''}:${userId ?? ''}`
  const selectedOwner = useProjectContext(state => state.owner)
  const projectId = useProjectContext(state => state.projectId)
  const selectProject = useProjectContext(state => state.selectProject)
  const projects = useInfiniteQuery({
    queryKey: ['projects', 'current', owner],
    queryFn: ({ pageParam }) => currentProjects(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      pages.reduce((count, page) => count + page.list.length, 0) < last.total ? pages.length + 1 : undefined,
    enabled: userId != null
  })
  const items = React.useMemo(() => projects.data?.pages.flatMap(page => page.list) ?? [], [projects.data])
  React.useEffect(() => {
    if (selectedOwner !== owner) {
      if (selectedOwner !== null || projectId !== null) selectProject(owner, null)
      return
    }
    if (projectId && projects.isSuccess && !projects.hasNextPage && !items.some(project => project.id === projectId)) {
      selectProject(owner, null)
    }
  }, [items, owner, projectId, projects.hasNextPage, projects.isSuccess, selectProject, selectedOwner])
  const selected = selectedOwner === owner && items.some(project => project.id === projectId) ? projectId : ''

  return (
    <select
      aria-label="切换项目"
      title={projects.isError ? '项目加载失败' : '切换项目'}
      className="h-8 max-w-40 rounded-lg border border-control-border bg-background px-2 text-sm"
      value={selected ?? ''}
      onChange={event => {
        if (event.target.value === '__more') {
          void projects.fetchNextPage()
        } else {
          selectProject(owner, event.target.value || null)
        }
      }}
    >
      <option value="">{projects.isPending ? '加载项目...' : projects.isError ? '项目加载失败' : '选择项目'}</option>
      {items.map(project => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
      {projects.hasNextPage && (
        <option value="__more">{projects.isFetchingNextPage ? '加载中...' : '加载更多项目'}</option>
      )}
    </select>
  )
}
