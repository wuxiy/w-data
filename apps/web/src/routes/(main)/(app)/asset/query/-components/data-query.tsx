import * as React from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { usePermission } from '@/hooks/use-permission'
import { runDataQuery, type QueryResult } from '@/lib/api/asset'
import { listDiscoverables } from '@/lib/api/metadata'
import { listDataSourceColumns, listDataSourceSchemas, listDataSourceTables } from '@/lib/api/datasource'
import { reportError } from '@/lib/http'
import { useProjectContext } from '@/stores/project-context'

const PAGE_SIZES = [50, 100, 200, 500]

/** Quotes an identifier the way the page inserts it into the statement. */
function quoteIdentifier(name: string, doris: boolean): string {
  return doris ? '`' + name.replace(/`/g, '``') + '`' : '"' + name.replace(/"/g, '""') + '"'
}

/** The one statement the page sends: read-only, validated again by the datasource domain. */
function toCsv(result: QueryResult): string {
  const escape = (value: string | null) => {
    if (value === null) return ''
    return /[",\n\r]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value
  }
  const header = (result.columns ?? []).map(column => escape(column.name)).join(',')
  const rows = (result.rows ?? []).map(row => row.map(escape).join(',')).join('\n')
  return rows ? header + '\n' + rows : header
}

export function DataQuery() {
  const { hasPermission } = usePermission()
  const canList = hasPermission('da:dataQuery:list')
  const projectId = useProjectContext(state => state.projectId)

  const [datasourceId, setDatasourceId] = React.useState('')
  const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set())
  const [statement, setStatement] = React.useState('')
  const [result, setResult] = React.useState<QueryResult | null>(null)
  const [pageIndex, setPageIndex] = React.useState(0)
  const [pageSize, setPageSize] = React.useState(50)

  const discoverables = useQuery({
    queryKey: ['metadata-collection-discoverables', projectId],
    queryFn: ({ signal }) => listDiscoverables(projectId ?? '', signal),
    enabled: canList && projectId !== null && projectId !== ''
  })
  const selected = discoverables.data?.find(item => item.id === datasourceId)
  // Discovery is scoped to the registered schema: on PostgreSQL it is not the database name.
  const schemas = useQuery({
    queryKey: ['data-query-schemas', datasourceId, projectId],
    queryFn: ({ signal }) => listDataSourceSchemas(datasourceId, projectId ?? '', signal),
    enabled: datasourceId !== ''
  })
  const schema = schemas.data?.[0] ?? ''

  const tables = useQuery({
    queryKey: ['data-query-tables', datasourceId, projectId, schema],
    queryFn: ({ signal }) => listDataSourceTables(datasourceId, projectId ?? '', schema, signal),
    enabled: canList && datasourceId !== '' && schema !== '' && projectId !== null
  })

  const columnsOf = (table: string) => ({
    queryKey: ['data-query-columns', datasourceId, projectId, schema, table],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      listDataSourceColumns(datasourceId, projectId ?? '', schema, table, signal) as Promise<
        { name: string; type: string }[]
      >
  })

  const insert = (text: string) => {
    setStatement(previous => previous + (previous && !/\s$/.test(previous) ? ' ' : '') + text)
  }

  const run = useMutation({
    mutationFn: () => runDataQuery({ projectId: projectId ?? '', datasourceId, statement, maxRows: 1000 }),
    onSuccess: data => {
      setResult(data)
      setPageIndex(0)
      if (data.outcome !== 'COMPLETED') toast.add({ title: data.reason ?? '查询未完成', type: 'error' })
    },
    onError: error => reportError(error, '查询失败')
  })

  const exportCsv = () => {
    if (!result || !result.rows) return
    const blob = new Blob(['\ufeff' + toCsv(result)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'query-result.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const rows = result?.rows ?? []
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const pageRows = rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)
  const doris = selected?.type === 'Doris'

  return (
    <div className="flex h-full min-h-0 gap-3 p-3">
      <Card className="flex w-72 shrink-0 flex-col">
        <CardContent className="flex min-h-0 flex-col gap-2 p-3">
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">数据源（当前项目内可发现的）</span>
            <select
              aria-label="数据源"
              className="w-full rounded-md border border-control-border bg-transparent px-2 py-1.5 text-sm"
              value={datasourceId}
              onChange={event => {
                setDatasourceId(event.target.value)
                setExpanded(new Set())
              }}
            >
              <option value="">请选择数据源</option>
              {(discoverables.data ?? []).map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}（{item.type} / {item.database}）
                </option>
              ))}
            </select>
          </label>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border p-2 text-sm">
            {!selected ? (
              <p className="text-muted-foreground">选择数据源后显示库 → 表 → 字段。</p>
            ) : tables.isPending ? (
              <p className="text-muted-foreground">加载中…</p>
            ) : tables.isError || schemas.isError ? (
              <p className="text-muted-foreground">表加载失败，请确认当前项目与数据源查询权限。</p>
            ) : (
              <>
                <p className="font-medium">{schema}</p>
                <ul className="mt-1 ml-3 space-y-0.5">
                  {(tables.data ?? []).map(table => {
                    const open = expanded.has(table.name)
                    return (
                      <li key={table.name}>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="w-4 text-muted-foreground"
                            aria-label={open ? '收起' : '展开'}
                            onClick={() =>
                              setExpanded(previous => {
                                const next = new Set(previous)
                                if (open) next.delete(table.name)
                                else next.add(table.name)
                                return next
                              })
                            }
                          >
                            {open ? '▾' : '▸'}
                          </button>
                          <button
                            type="button"
                            className="truncate text-left"
                            title="点击插入表名"
                            onClick={() => insert(quoteIdentifier(table.name, doris))}
                          >
                            {table.name}
                          </button>
                        </div>
                        {open ? <ColumnList load={columnsOf(table.name)} doris={doris} onInsert={insert} /> : null}
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="flex min-w-0 flex-1 flex-col">
        <CardContent className="flex min-h-0 flex-1 flex-col gap-2 p-3">
          <textarea
            aria-label="SQL"
            className="min-h-32 w-full resize-y rounded-md border border-control-border bg-transparent p-2 font-mono text-sm"
            placeholder="输入只读查询语句（SELECT 或 WITH 开头，最多 1000 行）；点击左侧节点插入名称"
            value={statement}
            onChange={event => setStatement(event.target.value)}
            spellCheck={false}
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={run.isPending || !datasourceId || !statement.trim()}
              onClick={() => run.mutate()}
            >
              {run.isPending ? '执行中…' : '执行'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setStatement('')
                setResult(null)
              }}
            >
              清空
            </Button>
            <Button size="sm" variant="outline" disabled={!result?.rows?.length} onClick={exportCsv}>
              导出 CSV
            </Button>
            {result ? (
              <span className="text-xs text-muted-foreground">
                共 {rows.length} 行{result.truncated ? '（已截断）' : ''}
              </span>
            ) : null}
          </div>
          {result && result.outcome !== 'COMPLETED' ? (
            <Badge variant={result.outcome === 'REFUSED' ? 'destructive' : 'outline'}>{result.reason}</Badge>
          ) : null}
          {result?.columns ? (
            <div className="min-h-0 flex-1 overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background">
                  <tr className="text-left">
                    {result.columns.map((column, index) => (
                      <th key={index} className="px-2 py-1 font-medium whitespace-nowrap">
                        {column.name}
                        <span className="ml-1 font-normal text-muted-foreground">{column.type}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, index) => (
                    <tr key={index} className="border-t">
                      {row.map((value, index2) => (
                        <td key={index2} className="px-2 py-1 whitespace-nowrap">
                          {value === null ? 'NULL' : value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {rows.length > 0 ? (
            <div className="flex items-center justify-end gap-2 text-sm">
              <select
                aria-label="每页行数"
                className="rounded-md border border-control-border bg-transparent px-2 py-1"
                value={pageSize}
                onChange={event => {
                  setPageSize(Number(event.target.value))
                  setPageIndex(0)
                }}
              >
                {PAGE_SIZES.map(size => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                variant="ghost"
                disabled={pageIndex === 0}
                onClick={() => setPageIndex(previous => previous - 1)}
              >
                上一页
              </Button>
              <span>
                {pageIndex + 1} / {pageCount}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={pageIndex >= pageCount - 1}
                onClick={() => setPageIndex(previous => previous + 1)}
              >
                下一页
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}

type ColumnRows = { name: string; type: string }[]

function ColumnList(props: {
  readonly load: { queryKey: unknown[]; queryFn: (args: { signal: AbortSignal }) => Promise<ColumnRows> }
  readonly doris: boolean
  readonly onInsert: (text: string) => void
}) {
  const columns = useQuery({
    ...props.load,
    staleTime: 60_000
  })
  if (columns.isPending) return <p className="ml-6 text-xs text-muted-foreground">加载中…</p>
  if (columns.isError) return <p className="ml-6 text-xs text-muted-foreground">字段加载失败。</p>
  return (
    <ul className="ml-6 border-l pl-2">
      {columns.data.map(column => (
        <li key={column.name}>
          <button
            type="button"
            className="truncate text-left"
            title="点击插入字段名"
            onClick={() => props.onInsert(quoteIdentifier(column.name, props.doris))}
          >
            {column.name}
            <span className="ml-1 text-xs text-muted-foreground">{column.type}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
