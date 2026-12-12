import * as React from 'react'
import { useQuery } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getTenantId } from '@/lib/auth-session'
import {
  listDataSourceColumns,
  listDataSourceSchemas,
  listDataSourceTables,
  type DataSource
} from '@/lib/api/datasource'
import { hasProjectPermission } from '@/lib/api/project'
import { useAuthStore } from '@/stores/auth/auth-provider'
import { useProjectContext } from '@/stores/project-context'
import { useDataSourceProjects } from './use-datasource-projects'

const selectClass = 'h-9 w-full rounded-lg border bg-background px-2 text-sm'

function MetadataForProject({ source, projectId }: { readonly source: DataSource; readonly projectId: string }) {
  const isDoris = source.datasourceType === 'Doris'
  const schemaLabel = isDoris ? '数据库' : 'Schema'
  const tableLabel = isDoris ? '数据表' : '数据表或视图'
  const [selectedSchema, setSelectedSchema] = React.useState('')
  const [table, setTable] = React.useState('')
  const schemas = useQuery({
    queryKey: ['datasources', source.id, projectId, 'schemas'],
    queryFn: () => listDataSourceSchemas(source.id, projectId),
    retry: false,
    gcTime: 0
  })
  const schema = selectedSchema || (schemas.data?.includes(source.schema) ? source.schema : schemas.data?.[0]) || ''
  const tables = useQuery({
    queryKey: ['datasources', source.id, projectId, 'tables', schema],
    queryFn: () => listDataSourceTables(source.id, projectId, schema),
    enabled: Boolean(schema),
    retry: false,
    gcTime: 0
  })
  const columns = useQuery({
    queryKey: ['datasources', source.id, projectId, 'columns', schema, table],
    queryFn: () => listDataSourceColumns(source.id, projectId, schema, table),
    enabled: Boolean(schema && table),
    retry: false,
    gcTime: 0
  })

  return (
    <div className="space-y-5">
      {schemas.isPending && <p>正在加载 {schemaLabel}…</p>}
      {schemas.isError && (
        <Button variant="outline" onClick={() => void schemas.refetch()}>
          {schemaLabel} 加载失败，重试
        </Button>
      )}
      {!schemas.isError && schemas.data && schemas.data.length === 0 && <p>没有可访问的 {schemaLabel}。</p>}
      {!schemas.isError && schemas.data && schemas.data.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="metadata-schema">{schemaLabel}</Label>
          <select
            id="metadata-schema"
            className={selectClass}
            value={schema}
            onChange={e => {
              setSelectedSchema(e.target.value)
              setTable('')
            }}
          >
            {schemas.data.map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {schema && tables.isPending && <p>正在加载表…</p>}
      {schema && tables.isError && (
        <Button variant="outline" onClick={() => void tables.refetch()}>
          表加载失败，重试
        </Button>
      )}
      {schema && !schemas.isError && !tables.isError && tables.data && (
        <div className="space-y-2">
          <Label htmlFor="metadata-table">{tableLabel}</Label>
          <select id="metadata-table" className={selectClass} value={table} onChange={e => setTable(e.target.value)}>
            <option value="">{tables.data.length ? `请选择${tableLabel}` : `没有可访问的${tableLabel}`}</option>
            {tables.data.map(item => (
              <option key={item.name} value={item.name}>
                {item.name}（{item.type}）
              </option>
            ))}
          </select>
          {table && tables.data.find(item => item.name === table)?.remarks && (
            <p className="text-xs text-muted-foreground">{tables.data.find(item => item.name === table)?.remarks}</p>
          )}
        </div>
      )}
      {table && columns.isPending && <p>正在加载字段…</p>}
      {table && columns.isError && (
        <Button variant="outline" onClick={() => void columns.refetch()}>
          字段加载失败，重试
        </Button>
      )}
      {table && !schemas.isError && !tables.isError && !columns.isError && columns.data && (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>序号</TableHead>
                <TableHead>字段</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>长度</TableHead>
                <TableHead>小数位</TableHead>
                <TableHead>可空</TableHead>
                <TableHead>主键</TableHead>
                <TableHead>默认值</TableHead>
                <TableHead>备注</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {columns.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9}>没有可访问的字段</TableCell>
                </TableRow>
              )}
              {columns.data.map(column => (
                <TableRow key={`${column.ordinal}:${column.name}`}>
                  <TableCell>{column.ordinal}</TableCell>
                  <TableCell>{column.name}</TableCell>
                  <TableCell>{column.type}</TableCell>
                  <TableCell>{column.size ?? '—'}</TableCell>
                  <TableCell>{column.scale ?? '—'}</TableCell>
                  <TableCell>{column.nullable ? '是' : '否'}</TableCell>
                  <TableCell>{column.primaryKey == null ? '未知' : column.primaryKey ? '是' : '否'}</TableCell>
                  <TableCell>{column.defaultValue ?? '—'}</TableCell>
                  <TableCell>{column.remarks || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

export function DataSourceMetadata({ source, onClose }: { readonly source: DataSource; readonly onClose: () => void }) {
  const { query: projects, items } = useDataSourceProjects()
  const userId = useAuthStore(state => state.user?.id)
  const owner = `${getTenantId() ?? ''}:${userId ?? ''}`
  const selectedOwner = useProjectContext(state => state.owner)
  const currentProjectId = useProjectContext(state => state.projectId)
  const initial =
    selectedOwner === owner && currentProjectId && source.projectIds.includes(currentProjectId) ? currentProjectId : ''
  const [projectId, setProjectId] = React.useState(initial)
  const available = items.filter(
    project => source.projectIds.includes(project.id) && hasProjectPermission(project, 'da:dataSource:query')
  )
  const selectedLoaded = available.some(project => project.id === projectId)

  return (
    <EntityDrawer open onClose={onClose} title="查看表结构" description={source.datasourceName} width={48}>
      <div className="flex-1 space-y-5 overflow-auto p-5">
        <div className="space-y-2">
          <Label htmlFor="metadata-project">项目</Label>
          <select
            id="metadata-project"
            className={selectClass}
            value={projectId}
            disabled={source.validFlag !== '1'}
            onChange={e => setProjectId(e.target.value)}
          >
            <option value="">选择已分配的项目</option>
            {projectId && !selectedLoaded && <option value={projectId}>项目 {projectId}</option>}
            {available.map(project => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
          {source.projectIds.length === 0 && <p className="text-sm text-muted-foreground">此数据连接尚未分配项目。</p>}
          {source.validFlag !== '1' && (
            <p className="text-sm text-muted-foreground">数据连接已停用，请先启用后查看表结构。</p>
          )}
          {projectId && !selectedLoaded && (
            <p className="text-sm text-muted-foreground">当前项目尚未加载或没有数据源查询权限。</p>
          )}
          {projects.isError && (
            <Button variant="outline" size="sm" onClick={() => void projects.refetch()}>
              项目加载失败，重试
            </Button>
          )}
          {projects.hasNextPage && (
            <Button
              variant="outline"
              size="sm"
              disabled={projects.isFetchingNextPage}
              onClick={() => void projects.fetchNextPage()}
            >
              加载更多项目
            </Button>
          )}
        </div>
        {projectId && selectedLoaded && source.validFlag === '1' && (
          <MetadataForProject key={`${source.id}:${projectId}`} source={source} projectId={projectId} />
        )}
      </div>
    </EntityDrawer>
  )
}
