import { useQuery } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { getDataSource } from '@/lib/api/datasource'
import { useDataSourceProjects } from './use-datasource-projects'

export function DataSourceDetail({ id, onClose }: { readonly id: string; readonly onClose: () => void }) {
  const source = useQuery({ queryKey: ['datasources', 'detail', id], queryFn: () => getDataSource(id) })
  const { query: projects, items } = useDataSourceProjects()
  const names = source.data?.projectIds.map(projectId => items.find(item => item.id === projectId)?.name ?? projectId)
  const rows = source.data
    ? [
        ['编号', source.data.id],
        ['数据源名称', source.data.datasourceName],
        ['数据源类型', source.data.datasourceType],
        ['主机地址', source.data.ip],
        ['端口', String(source.data.port)],
        ['账号', source.data.username],
        ['密码', source.data.hasPassword ? '已设置' : '未设置'],
        ['数据库名', source.data.database],
        ['Schema', source.data.schema],
        ['SSL 模式', source.data.sslMode],
        ['描述', source.data.description || '—'],
        ['所属项目', names?.length ? names.join('、') : '未分配'],
        ['状态', source.data.validFlag === '1' ? '启用' : '停用'],
        ['备注', source.data.remark || '—'],
        ['创建人', source.data.createBy || '—'],
        ['创建时间', new Date(source.data.createTime).toLocaleString()],
        ['更新人', source.data.updateBy || '—'],
        ['更新时间', new Date(source.data.updateTime).toLocaleString()]
      ]
    : []

  return (
    <EntityDrawer open onClose={onClose} title="数据连接详情" width={38}>
      <div className="flex-1 overflow-auto p-5">
        {source.isPending && <p>正在加载…</p>}
        {source.isError && (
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
        {projects.hasNextPage && (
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
