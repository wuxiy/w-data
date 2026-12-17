import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'

import { ListPageCard } from '@/components/list-page-card'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { listDataLayers } from '@/lib/api/modeling'

function ModelingEntry() {
  const fullscreen = useFullscreenTransition()
  const layers = useQuery({
    queryKey: ['modeling', 'data-layers'],
    queryFn: ({ signal }) => listDataLayers(signal)
  })
  const empty = (layers.data?.length ?? 0) === 0

  return (
    <ListPageCard title="数据建模" description="数仓规划与数据标准" fullscreen={fullscreen}>
      {empty ? (
        <div className="py-16 text-center text-sm text-muted-foreground">暂无数仓分层</div>
      ) : (
        <div className="py-16 text-center text-sm">{layers.data?.length} 个数仓分层</div>
      )}
    </ListPageCard>
  )
}

export const Route = createFileRoute('/(main)/(app)/modeling')({
  component: ModelingEntry
})
