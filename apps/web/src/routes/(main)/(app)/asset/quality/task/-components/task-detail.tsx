import { useQuery } from '@tanstack/react-query'

import { Badge } from '@/components/ui/badge'
import { EntityDrawer } from '@/components/entity-drawer'
import { getQualityTask, qualityRuleTypeLabels, type QualityTaskDetail } from '@/lib/api/quality'

/** A saved rule form as one readable line: `字段 = 值`, lists and objects in JSON. */
function ruleConfigText(rule: Record<string, unknown>): string {
  return Object.entries(rule)
    .map(([key, value]) => {
      if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
        return ''
      }
      const shown = typeof value === 'object' ? JSON.stringify(value) : String(value)
      return `${key} = ${shown}`
    })
    .filter(Boolean)
    .join('；')
}

function Row(props: { readonly label: string; readonly value: string | null | undefined }) {
  return (
    <p>
      <span className="text-muted-foreground">{props.label}：</span>
      {props.value === null || props.value === undefined || props.value === '' ? '—' : props.value}
    </p>
  )
}

/** The read-only task detail: 基本信息、稽查对象、评测规则 (qData button 2569 `da:qualityTask:info`). */
export function QualityTaskDetailBody(props: { readonly detail: QualityTaskDetail }) {
  const { detail } = props
  return (
    <div className="space-y-4 px-1 pb-4 text-sm">
      <section className="space-y-1">
        <h4 className="font-medium">基本信息</h4>
        <Row label="任务名称" value={detail.task.taskName} />
        <Row label="类目" value={detail.task.catCode} />
        <Row label="负责人" value={detail.task.contactId} />
        <Row label="描述" value={detail.task.description} />
        {detail.task.assetFlag === '1' ? <Badge variant="secondary">资产质量任务</Badge> : null}
      </section>
      <section className="space-y-1">
        <h4 className="font-medium">稽查对象</h4>
        <ul className="list-inside list-disc">
          {detail.objects.map(object => (
            <li key={object.id}>
              {object.name}（{object.tableName}）
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-1">
        <h4 className="font-medium">评测规则</h4>
        <ul className="space-y-1">
          {detail.evaluates.map(evaluate => (
            <li key={evaluate.id}>
              {evaluate.name}
              <Badge variant="outline" className="ml-2">
                {qualityRuleTypeLabels[evaluate.ruleType] ?? evaluate.ruleType}
              </Badge>
              <span className="ml-2 text-muted-foreground">
                {evaluate.objectName} · {evaluate.columns.join(', ')}
                {evaluate.whereClause ? ` · ${evaluate.whereClause}` : ''}
              </span>
              {ruleConfigText(evaluate.rule) ? (
                <p className="ml-2 text-xs text-muted-foreground">{ruleConfigText(evaluate.rule)}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export function QualityTaskDetailDrawer(props: {
  readonly taskId: string
  readonly onClose: () => void
  readonly canRead: boolean
}) {
  const detail = useQuery({
    queryKey: ['quality-task', props.taskId],
    queryFn: ({ signal }) => getQualityTask(props.taskId, signal),
    enabled: props.canRead,
    refetchOnMount: 'always'
  })
  return (
    <EntityDrawer open onClose={props.onClose} title="质量任务详情" width={44}>
      {!props.canRead ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">没有查看质量任务详情的权限。</p>
      ) : detail.isPending ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">加载中…</p>
      ) : detail.isError ? (
        <p className="px-1 pb-4 text-sm text-muted-foreground">详情加载失败。</p>
      ) : (
        <QualityTaskDetailBody detail={detail.data} />
      )}
    </EntityDrawer>
  )
}
