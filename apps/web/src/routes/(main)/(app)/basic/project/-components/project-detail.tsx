import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import { getProject, lookupPeople, recheckSchedulerProject, schedulerProjectStatusLabel } from '@/lib/api/project'
import { reportError } from '@/lib/http'

export function ProjectDetail({ id, onClose }: { readonly id: string; readonly onClose: () => void }) {
  const project = useQuery({ queryKey: ['projects', 'detail', id], queryFn: () => getProject(id) })
  const queryClient = useQueryClient()
  const recheck = useMutation({
    mutationFn: () => recheckSchedulerProject(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.add({ title: '已安排重新核验', type: 'success' })
    },
    onError: error => reportError(error, '无法重新核验')
  })
  const managerId = project.data?.managerId
  const manager = useQuery({
    queryKey: ['project-person', managerId],
    queryFn: () => lookupPeople([managerId!]),
    enabled: Boolean(managerId)
  })
  const person = manager.data?.[0]
  const rows = project.data
    ? [
        ['编号', project.data.id],
        ['项目名称', project.data.name],
        ['项目负责人', person?.nickname || person?.username || project.data.managerId],
        ['负责人电话', person?.phone || '—'],
        ['项目描述', project.data.description || '—'],
        ['创建人', project.data.createBy || '—'],
        ['创建时间', new Date(project.data.createTime).toLocaleString()],
        ['更新人', project.data.updateBy || '—'],
        ['更新时间', new Date(project.data.updateTime).toLocaleString()],
        ['状态', project.data.validFlag === '1' ? '启用' : '停用'],
        ['调度项目', schedulerProjectStatusLabel(project.data.schedulerStatus)],
        ['备注', project.data.remark || '—']
      ]
    : []
  return (
    <EntityDrawer open onClose={onClose} title="项目详情">
      <div className="flex-1 overflow-auto p-5">
        {project.isPending && <p>加载中...</p>}
        {project.isError && (
          <Button variant="outline" onClick={() => void project.refetch()}>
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
        {project.data?.schedulerCanRecheck && ['UNKNOWN', 'FAILED'].includes(project.data.schedulerStatus ?? '') && (
          <Button className="mt-5" variant="outline" disabled={recheck.isPending} onClick={() => recheck.mutate()}>
            {recheck.isPending ? '提交中…' : '重新核验调度项目'}
          </Button>
        )}
      </div>
    </EntityDrawer>
  )
}
