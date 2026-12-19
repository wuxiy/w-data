import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePermission } from '@/hooks/use-permission'
import { listAssetQualityResults, qualityRunStatusLabels } from '@/lib/api/quality'
import { useProjectContext } from '@/stores/project-context'
import { QualityTaskWizard } from '@/routes/(main)/(app)/asset/quality/task/-components/task-wizard'
import { EvaluateResults } from '@/routes/(main)/(app)/asset/quality/log/-components/run-detail'

function when(value: string | null): string {
  return value ? value.replace('T', ' ').slice(0, 19) : '—'
}

/** The asset's quality tab: the quality tasks created for it, each with its latest execution. */
export function AssetQualityPanel(props: { readonly assetId: string }) {
  const { hasPermission } = usePermission()
  const projectId = useProjectContext(state => state.projectId)
  const canRead = hasPermission('da:qualityTask:index')
  const canAdd = hasPermission('da:qualityTask:add')
  const [wizard, setWizard] = React.useState(false)
  const queryClient = useQueryClient()

  const results = useQuery({
    queryKey: ['asset-quality-results', props.assetId],
    queryFn: ({ signal }) => listAssetQualityResults(props.assetId, signal),
    enabled: canRead,
    refetchOnMount: 'always'
  })

  if (!canRead) {
    return <p className="text-sm text-muted-foreground">没有查看质量任务的权限，无法显示这个资产的质量结果。</p>
  }
  if (results.isPending) return <p className="text-sm text-muted-foreground">加载中…</p>
  if (results.isError) return <p className="text-sm text-muted-foreground">质量结果加载失败。</p>
  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <h4 className="font-medium">质量任务</h4>
        {canAdd && projectId ? (
          <Button size="sm" variant="outline" onClick={() => setWizard(true)}>
            新建质量任务
          </Button>
        ) : null}
      </div>
      {results.data.length === 0 ? <p className="text-muted-foreground">这个资产还没有质量任务。</p> : null}
      {results.data.map(result => {
        const log = result.latestLog
        const status = log ? qualityRunStatusLabels[log.successFlag] : null
        return (
          <section key={result.task.id} className="space-y-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{result.task.taskName}</span>
              {status ? (
                <Badge variant={status.variant}>最近一次：{status.label}</Badge>
              ) : (
                <Badge variant="outline">尚未执行</Badge>
              )}
              {log ? (
                <span className="text-muted-foreground">
                  {when(log.startTime)}
                  {log.problemData === null ? '' : ` · 问题数据 ${log.problemData}`}
                </span>
              ) : null}
            </div>
            {log ? <EvaluateResults evaluates={result.evaluates} logId={log.id} /> : null}
          </section>
        )
      })}
      {wizard && projectId ? (
        <QualityTaskWizard
          projectId={projectId}
          detail={null}
          assetId={props.assetId}
          onClose={() => {
            setWizard(false)
            // The wizard refreshes the task list; this tab's results are its own query.
            void queryClient.invalidateQueries({ queryKey: ['asset-quality-results', props.assetId] })
          }}
        />
      ) : null}
    </div>
  )
}
