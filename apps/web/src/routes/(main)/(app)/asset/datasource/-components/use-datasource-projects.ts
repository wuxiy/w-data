import { useInfiniteQuery } from '@tanstack/react-query'

import { getTenantId } from '@/lib/auth-session'
import { currentProjects } from '@/lib/api/project'
import { useAuthStore } from '@/stores/auth/auth-provider'

export function useDataSourceProjects() {
  const userId = useAuthStore(state => state.user?.id)
  const owner = `${getTenantId() ?? ''}:${userId ?? ''}`
  const query = useInfiniteQuery({
    queryKey: ['projects', 'current', owner],
    queryFn: ({ pageParam }) => currentProjects(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      pages.reduce((count, page) => count + page.list.length, 0) < last.total ? pages.length + 1 : undefined,
    enabled: userId != null
  })
  return { query, items: query.data?.pages.flatMap(page => page.list) ?? [] }
}
