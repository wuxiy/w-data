import { useQuery } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { dataSourceSslModeLabels, getDataSource } from '@/lib/api/datasource'
import { DETAIL_STALE_TIME_MS } from '@/lib/query-client'
import { useDataSourceProjects } from './use-datasource-projects'

export function DataSourceDetail({ id, onClose }: { readonly id: string; readonly onClose: () => void }) {
  const source = useQuery({
    queryKey: ['datasources', 'detail', id],
    queryFn: () => getDataSource(id),
    staleTime: DETAIL_STALE_TIME_MS,
    refetchOnMount: 'always'
  })
  const { query: projects, items } = useDataSourceProjects()
  const current = !source.isFetching && !source.isError ? source.data : undefined
  const names = current?.projectIds.map(projectId => items.find(item => item.id === projectId)?.name ?? projectId)
  const rows = current
    ? [
        ['编号', current.id],
        ['数据源名称', current.datasourceName],
        ['数据源类型', current.datasourceType],
        ['主机地址', current.ip],
        ['端口', String(current.port)],
        ['账号', current.username],
        ['密码', current.hasPassword ? '已设置' : '未设置'],
        ['数据库名', current.database],
        ...(current.datasourceType === 'Doris' ? [] : [['Schema', current.schema]]),
        ['SSL 模式', dataSourceSslModeLabels[current.sslMode]],
        ['描述', current.description || '—'],
        ['所属项目', names?.length ? names.join('、') : '未分配'],
        ['状态', current.validFlag === '1' ? '启用' : '停用'],
        ['备注', current.remark || '—'],
        ['创建人', current.createBy || '—'],
        ['创建时间', new Date(current.createTime).toLocaleString()],
        ['更新人', current.updateBy || '—'],
        ['更新时间', new Date(current.updateTime).toLocaleString()]
      ]
    : []

  return (
    <EntityDrawer open onClose={onClose} title="数据连接详情" width={38}>
      <div className="flex-1 overflow-auto p-5">
        {(source.isPending || source.isFetching) && <p>正在加载…</p>}
        {source.isError && !source.isFetching && (
          <Button variant="outline" onClick={() => void source.refetch()}>
            加载失败，重试
          </Button>
        )}
        <dl className="space-y-4">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[7rem_1fr] gap-3 text-sm">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {current && projects.hasNextPage && (
          <Button
            className="mt-4"
            variant="outline"
            size="sm"
            disabled={projects.isFetchingNextPage}
            onClick={() => void projects.fetchNextPage()}
          >
            加载更多项目名称
          </Button>
        )}
      </div>
    </EntityDrawer>
  )
}
