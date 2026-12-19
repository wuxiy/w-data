import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import {
  listProblems,
  spotCheck,
  updateProblem,
  type ProblemRow,
  type SpotCheck as SpotCheckResult
} from '@/lib/api/quality'
import { reportError } from '@/lib/http'

const PAGE_SIZE = 10

function text(value: unknown): string {
  return value === null || value === undefined ? 'NULL' : String(value)
}

/** Rows read from the target, in the columns' own order. */
function RowsTable(props: {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly (string | null)[])[]
  readonly truncated?: boolean
  readonly emptyText: string
}) {
  if (props.rows.length === 0) return <p className="text-sm text-muted-foreground">{props.emptyText}</p>
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        共 {props.rows.length} 行{props.truncated ? '（已按行数或大小截断）' : ''}
      </p>
      <div className="max-h-80 overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="text-left">
              {props.columns.map((name, index) => (
                <th key={`${name}-${index}`} className="px-2 py-1 font-medium whitespace-nowrap">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t">
                {row.map((value, columnIndex) => (
                  <td key={columnIndex} className="px-2 py-1 whitespace-nowrap">
                    {text(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** The problem rows of one rule's check, paged, with a remark and an ignore flag on each row. */
export function ProblemDataDialog(props: {
  readonly logId: string
  readonly evaluateLogId: string
  readonly ruleLabel: string
  readonly canEdit: boolean
  readonly onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [page, setPage] = React.useState(1)
  const [remarkTarget, setRemarkTarget] = React.useState<ProblemRow | null>(null)
  const [remarkText, setRemarkText] = React.useState('')

  const problems = useQuery({
    queryKey: ['quality-problems', props.logId, props.evaluateLogId, page],
    queryFn: ({ signal }) => listProblems(props.logId, props.evaluateLogId, { page, size: PAGE_SIZE }, signal),
    refetchOnMount: 'always'
  })

  const note = useMutation({
    mutationFn: (input: { id: string; body: { remark?: string | null; ignoredFlag?: '0' | '1' } }) =>
      updateProblem(input.id, input.body),
    onSuccess: () => {
      toast.add({ title: '问题数据已更新', type: 'success' })
      setRemarkTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['quality-problems', props.logId, props.evaluateLogId] })
    },
    onError: error => reportError(error, '更新失败')
  })

  const data = problems.data
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  return (
    <Dialog open onOpenChange={open => !open && props.onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>问题数据 · {props.ruleLabel}</DialogTitle>
        </DialogHeader>
        <RowsTable
          columns={[...(data?.columns ?? []), '忽略', '备注']}
          rows={(data?.list ?? []).map(row => [
            ...(data?.columns ?? []).map(name => (row.rowData[name] as string | null | undefined) ?? null),
            row.ignoredFlag === '1' ? '已忽略' : '—',
            row.remark ?? '—'
          ])}
          emptyText={problems.isPending ? '加载中…' : '没有问题数据'}
        />
        {data && data.total > 0 ? (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span>
              第 {page} 页，共 {pages} 页、{data.total} 行
            </span>
            <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              下一页
            </Button>
          </div>
        ) : null}
        {data && props.canEdit ? (
          <div className="space-y-1 text-sm">
            <p className="text-muted-foreground">逐行操作</p>
            {data.list.map(row => (
              <div key={row.id} className="flex items-center gap-2">
                <span className="w-16 text-muted-foreground">#{row.id}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={note.isPending}
                  onClick={() =>
                    note.mutate({ id: row.id, body: { ignoredFlag: row.ignoredFlag === '1' ? '0' : '1' } })
                  }
                >
                  {row.ignoredFlag === '1' ? '恢复' : '忽略'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={note.isPending}
                  onClick={() => {
                    setRemarkTarget(row)
                    setRemarkText(row.remark ?? '')
                  }}
                >
                  备注
                </Button>
              </div>
            ))}
            {remarkTarget ? (
              <form
                className="flex items-center gap-2"
                onSubmit={event => {
                  event.preventDefault()
                  note.mutate({ id: remarkTarget.id, body: { remark: remarkText } })
                }}
              >
                <Input
                  aria-label="备注内容"
                  value={remarkText}
                  maxLength={512}
                  placeholder="备注，留空即清除"
                  onChange={event => setRemarkText(event.target.value)}
                />
                <Button type="submit" size="sm" disabled={note.isPending}>
                  保存
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setRemarkTarget(null)}>
                  取消
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** The spot check: the failing rows or the passing rows of one checked rule, read from the target. */
export function SpotCheckDialog(props: {
  readonly logId: string
  readonly evaluateLogId: string
  readonly ruleLabel: string
  readonly projectId: string
  readonly onClose: () => void
}) {
  const [kind, setKind] = React.useState<'error' | 'pass'>('error')
  const check = useQuery({
    queryKey: ['quality-spot-check', props.logId, props.evaluateLogId, props.projectId, kind],
    queryFn: ({ signal }) => spotCheck(props.logId, props.evaluateLogId, props.projectId, kind, signal),
    refetchOnMount: 'always'
  })
  const result: SpotCheckResult | undefined = check.data
  return (
    <Dialog open onOpenChange={open => !open && props.onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>抽查 · {props.ruleLabel}</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={kind === 'error' ? 'default' : 'outline'} onClick={() => setKind('error')}>
            问题数据
          </Button>
          <Button size="sm" variant={kind === 'pass' ? 'default' : 'outline'} onClick={() => setKind('pass')}>
            正常数据
          </Button>
        </div>
        {check.isPending ? (
          <p className="text-sm text-muted-foreground">读取中…</p>
        ) : check.isError ? (
          <p className="text-sm text-muted-foreground">抽查未能完成，请确认当前项目与抽查权限。</p>
        ) : (
          <RowsTable
            columns={(result?.columns ?? []).map(column => column.name)}
            rows={result?.rows ?? []}
            truncated={result?.truncated}
            emptyText="没有读取到行"
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
