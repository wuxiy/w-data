import * as React from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { searchPeople, type Person } from '@/lib/api/project'

export function PersonPicker({ onSelect }: { readonly onSelect: (person: Person) => void }) {
  const [search, setSearch] = React.useState('')
  const query = useInfiniteQuery({
    queryKey: ['project-people', search],
    queryFn: ({ pageParam }) => searchPeople(search, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      pages.reduce((total, item) => total + item.list.length, 0) < last.total ? pages.length + 1 : undefined
  })
  const people = query.data?.pages.flatMap(page => page.list) ?? []

  return (
    <div className="space-y-2">
      <Input
        aria-label="搜索用户"
        placeholder="搜索用户名或姓名"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <div className="max-h-40 overflow-y-auto rounded-lg border p-1">
        {query.isPending && <p className="p-3 text-sm text-muted-foreground">加载中...</p>}
        {query.isError && (
          <button type="button" className="p-3 text-sm" onClick={() => void query.refetch()}>
            加载失败，点击重试
          </button>
        )}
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
