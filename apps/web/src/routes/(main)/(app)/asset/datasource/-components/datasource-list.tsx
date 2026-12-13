import * as React from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'

import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { ListPageCard } from '@/components/list-page-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from '@/components/ui/toast'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { usePermission } from '@/hooks/use-permission'
import {
  dataSourceTypes,
  type DataSourceType,
  deleteDataSource,
  listDataSources,
  testDataSource,
  type DataSource,
  type DataSourceInput
} from '@/lib/api/datasource'
import { DataSourceDetail } from './datasource-detail'
import { DataSourceForm } from './datasource-form'
import { DataSourceMetadata } from './datasource-metadata'
import { DataSourceStatus } from './datasource-status'

function inputForTest(source: DataSource): DataSourceInput {
  return {
    datasourceName: source.datasourceName,
    datasourceType: source.datasourceType,
    ip: source.ip,
    port: source.port,
    database: source.database,
    schema: source.schema,
    username: source.username,
    password: null,
    sslMode: source.sslMode,
    description: source.description ?? '',
    remark: source.remark ?? '',
    validFlag: source.validFlag,
    projectIds: source.projectIds
  }
}

export function DataSourceList() {
  const [name, setName] = React.useState('')
  const [filter, setFilter] = React.useState('')
  const [type, setType] = React.useState<DataSourceType | ''>('')
  const [page, setPage] = React.useState(1)
  const [formTarget, setFormTarget] = React.useState<{ source: DataSource | null } | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<DataSource | null>(null)
  const [metadata, setMetadata] = React.useState<DataSource | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:dataSource:list')
  const canEdit = hasPermission('da:dataSource:edit')
  const canTest = hasPermission('da:dataSource:test')
  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const query = { page, size: 10, name: filter || undefined, datasourceType: type || undefined }
  const sources = useQuery({
    queryKey: ['datasources', query],
    queryFn: () => listDataSources(query),
    enabled: canList
  })
  const test = useMutation({
    mutationFn: (source: DataSource) => testDataSource(inputForTest(source), source.id),
    onSuccess: () => toast.add({ title: '连接测试通过', type: 'success' }),
    onError: () => toast.add({ title: '连接测试未通过，请检查连接信息或网络', type: 'error' })
  })

  return (
    <>
      <ListPageCard
        title="数据连接"
        description="管理数据源、项目分配和数据库表结构"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="数据源名称"
              placeholder="数据源名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  setPage(1)
                  setFilter(name.trim())
                }
              }}
            />
            <select
              aria-label="筛选数据源类型"
              className="h-9 min-w-0 rounded-lg border bg-background px-2 text-sm sm:w-40"
              value={type}
              onChange={e => {
                setType(e.target.value as DataSourceType | '')
                setPage(1)
                setFilter(name.trim())
              }}
            >
              <option value="">全部类型</option>
              {dataSourceTypes.map(item => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              onClick={() => {
                setPage(1)
                setFilter(name.trim())
              }}
            >
              查询
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setName('')
                setFilter('')
                setType('')
                setPage(1)
              }}
            >
              重置
            </Button>
          </>
        }
        actions={
          hasPermission('da:dataSource:add') && (
            <Button onClick={() => setFormTarget({ source: null })}>
              <Plus />
              新增数据连接
            </Button>
          )
        }
      >
        {!canList ? (
          <p className="px-4 pb-4 text-sm text-muted-foreground">没有查看数据连接的权限。</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>编号</TableHead>
                  <TableHead>数据源名称</TableHead>
                  <TableHead>描述</TableHead>
                  <TableHead>类型</TableHead>
                  <TableHead>创建人</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>备注</TableHead>
                  <TableHead>操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sources.isPending && (
                  <TableRow>
                    <TableCell colSpan={9}>正在加载…</TableCell>
                  </TableRow>
                )}
                {sources.isError && (
                  <TableRow>
                    <TableCell colSpan={9}>
                      <Button variant="ghost" onClick={() => void sources.refetch()}>
                        加载失败，重试
                      </Button>
                    </TableCell>
                  </TableRow>
                )}
                {!sources.isPending && !sources.isError && sources.data?.list.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9}>暂无数据连接</TableCell>
                  </TableRow>
                )}
                {sources.data?.list.map(source => (
                  <TableRow key={source.id}>
                    <TableCell>{source.id}</TableCell>
                    <TableCell>{source.datasourceName}</TableCell>
                    <TableCell className="max-w-48 truncate">{source.description || '—'}</TableCell>
                    <TableCell>{source.datasourceType}</TableCell>
                    <TableCell>{source.createBy || '—'}</TableCell>
                    <TableCell>{new Date(source.createTime).toLocaleString()}</TableCell>
                    <TableCell>
                      <DataSourceStatus
                        source={source}
                        canEdit={canEdit}
                        canTest={canTest}
                        onPendingChange={updatePendingStatus}
                      />
                    </TableCell>
                    <TableCell className="max-w-36 truncate">{source.remark || '—'}</TableCell>
                    <TableCell>
                      {canTest && canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={test.isPending || pendingStatus.has(source.id)}
                          onClick={() => test.mutate(source)}
                        >
                          {test.isPending && test.variables?.id === source.id ? '测试中…' : '测试连接'}
                        </Button>
                      )}
                      {hasPermission('da:dataSource:query') && (
                        <Button variant="ghost" size="sm" onClick={() => setDetailId(source.id)}>
                          详情
                        </Button>
                      )}
                      {hasPermission('da:dataSource:query') && (
                        <Button variant="ghost" size="sm" onClick={() => setMetadata(source)}>
                          表结构
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pendingStatus.has(source.id)}
                          onClick={() => setFormTarget({ source })}
                        >
                          编辑
                        </Button>
                      )}
                      {hasPermission('da:dataSource:remove') && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pendingStatus.has(source.id)}
                          onClick={() => setDeleting(source)}
                        >
                          删除
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-end gap-3 px-4 pb-4 text-sm text-muted-foreground">
              <span>共 {sources.data?.total ?? 0} 条</span>
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                上一页
              </Button>
              <span>{page}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={page * 10 >= (sources.data?.total ?? 0)}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </Button>
            </div>
          </>
        )}
      </ListPageCard>
      {formTarget && (
        <DataSourceForm source={formTarget.source} canTest={canTest} onClose={() => setFormTarget(null)} />
      )}
      {detailId && <DataSourceDetail id={detailId} onClose={() => setDetailId(null)} />}
      {metadata && <DataSourceMetadata source={metadata} onClose={() => setMetadata(null)} />}
      <DeleteConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="删除数据连接"
        description={`确定删除数据连接“${deleting?.datasourceName ?? ''}”吗？`}
        action={() => deleteDataSource(deleting!.id)}
        invalidateKeys={[['datasources']]}
      />
    </>
  )
}
