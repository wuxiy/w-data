import * as React from 'react'
import { useQuery } from '@tanstack/react-query'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EntityDrawer } from '@/components/entity-drawer'
import { usePermission } from '@/hooks/use-permission'
import {
  getQualityLog,
  qualityRuleTypeLabels,
  qualityRunStatusLabels,
  type EvaluateLog,
  type QualityLogDetail
} from '@/lib/api/quality'
import { useProjectContext } from '@/stores/project-context'

import { ProblemDataDialog, SpotCheckDialog } from './problem-data'

const POLL_MS = 3000

function when(value: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 19) : '—'
}

function Row(props: { readonly label: string; readonly value: string | null | undefined }) {
  return (
    <p>
      <span className="text-muted-foreground">{props.label}：</span>
      {props.value === null || props.value === undefined || props.value === '' ? '—' : props.value}
    </p>
  )
}

/**
 * The result rows of one execution: every rule's check, and behind each checked rule its problem rows
 * and the spot check. Those two read the target, so they need the run's id and the current project;
 * without either, the rows are shown read-only.
 */
export function EvaluateResults(props: { readonly evaluates: EvaluateLog[]; readonly logId?: string }) {
  const { hasPermission } = usePermission()
  const projectId = useProjectContext(state => state.projectId)
  const canNote = hasPermission('da:qualityLog:edit')
  const canSpotCheck = hasPermission('da:qualityLog:spotCheck')
  const [problemsOf, setProblemsOf] = React.useState<EvaluateLog | null>(null)
  const [spotCheckOf, setSpotCheckOf] = React.useState<EvaluateLog | null>(null)
  const actionable = Boolean(props.logId && projectId)
  return (
    <div className="space-y-2">
      <div className="max-h-80 overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="text-left text-muted-foreground">
              <th className="px-2 py-1 font-medium">规则</th>
              <th className="px-2 py-1 font-medium">类型</th>
              <th className="px-2 py-1 font-medium">表 / 字段</th>
              <th className="px-2 py-1 text-right font-medium">总数</th>
              <th className="px-2 py-1 text-right font-medium">问题数</th>
              <th className="px-2 py-1 font-medium">结果</th>
              {actionable ? <th className="px-2 py-1 font-medium">操作</th> : null}
            </tr>
          </thead>
          <tbody>
            {props.evaluates.map(row => (
              <tr key={row.id} className="border-t align-top">
                <td className="px-2 py-1">
                  {row.ruleCode}
                  <span className="ml-1 text-muted-foreground">{row.ruleName}</span>
                </td>
                <td className="px-2 py-1">{qualityRuleTypeLabels[row.ruleType ?? ''] ?? row.ruleType}</td>
                <td className="px-2 py-1">
                  {row.tableName} / {row.columnName}
                </td>
                <td className="px-2 py-1 text-right">{row.totalCount}</td>
                <td className="px-2 py-1 text-right">{row.problemTotal}</td>
                <td className="px-2 py-1">
                  {row.successFlag === '0' ? (
                    <Badge variant="outline">已核对</Badge>
                  ) : (
                    <Badge variant="destructive">核对失败</Badge>
                  )}
                  {row.failCause ? <p className="mt-1 text-xs text-muted-foreground">{row.failCause}</p> : null}
                </td>
                {actionable ? (
                  <td className="px-2 py-1">
                    {row.successFlag === '0' && row.problemTotal > 0 ? (
                      <Button variant="ghost" size="sm" onClick={() => setProblemsOf(row)}>
                        问题数据
                      </Button>
                    ) : null}
                    {row.successFlag === '0' && canSpotCheck ? (
                      <Button variant="ghost" size="sm" onClick={() => setSpotCheckOf(row)}>
                        抽查
                      </Button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problemsOf && props.logId ? (
        <ProblemDataDialog
          logId={props.logId}
          evaluateLogId={problemsOf.id}
          ruleLabel={problemsOf.ruleCode ?? ''}
          canEdit={canNote}
          onClose={() => setProblemsOf(null)}
        />
      ) : null}
      {spotCheckOf && props.logId && projectId ? (
        <SpotCheckDialog
          logId={props.logId}
          evaluateLogId={spotCheckOf.id}
          ruleLabel={spotCheckOf.ruleCode ?? ''}
          projectId={projectId}
          onClose={() => setSpotCheckOf(null)}
        />
      ) : null}
    </div>
  )
}

export function QualityLogDetailBody(props: { readonly detail: QualityLogDetail }) {
  const { log } = props.detail
  const status = qualityRunStatusLabels[log.successFlag]
  return (
    <div className="space-y-3 px-1 pb-4 text-sm">
      <section className="space-y-1">
        <Row label="任务" value={log.taskName} />
        <p>
          <span className="text-muted-foreground">结果：</span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </p>
        <Row label="开始时间" value={when(log.startTime)} />
        <Row label="结束时间" value={when(log.endTime)} />
        <Row label="耗时（秒）" value={log.durationSeconds === null ? null : String(log.durationSeconds)} />
        <Row label="问题数据" value={log.problemData === null ? null : String(log.problemData)} />
        <Row label="失败原因" value={log.failCause} />
      </section>
      <EvaluateResults evaluates={props.detail.evaluates} logId={log.id} />
    </div>
  )
}

/** One execution's detail; while it is still running it refreshes itself until it settles. */
export function QualityLogDetailDrawer(props: {
  readonly logId: string
  readonly canRead: boolean
  readonly onClose: () => void
}) {
  const detail = useQuery({
    queryKey: ['quality-log', props.logId],
    queryFn: ({ signal }) => getQualityLog(props.logId, signal),
    enabled: props.canRead,
    refetchOnMount: 'always'
  })
  const running = detail.data?.log.successFlag === '2'
  const { refetch } = detail
  React.useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void refetch(), POLL_MS)
    return () => clearInterval(timer)
  }, [running, refetch])
  return (
    <EntityDrawer open onClose={props.onClose} title="质量任务日志详情" width={48}>
      {!props.canRead ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">没有查看质量任务日志的权限。</p>
      ) : detail.isPending ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">加载中…</p>
      ) : detail.isError ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">日志加载失败。</p>
      ) : (
        <QualityLogDetailBody detail={detail.data} />
      )}
    </EntityDrawer>
  )
}
