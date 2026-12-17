import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'

import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { ListPageCard } from '@/components/list-page-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useFullscreenTransition } from '@/hooks/use-fullscreen-transition'
import { usePermission } from '@/hooks/use-permission'
import {
  deleteProject,
  hasProjectPermission,
  listProjects,
  lookupPeople,
  schedulerProjectStatusLabel,
  type Person,
  type Project
} from '@/lib/api/project'
import { PersonPicker } from '@/components/person-picker'
import { ProjectDetail } from './project-detail'
import { ProjectForm } from './project-form'
import { ProjectMembers } from './project-members'
import { ProjectStatus } from './project-status'

export function ProjectList() {
  const [name, setName] = React.useState('')
  const [manager, setManager] = React.useState<Person | null>(null)
  const [managerPickerOpen, setManagerPickerOpen] = React.useState(false)
  const [filters, setFilters] = React.useState<{ name?: string; managerId?: string }>({})
  const [page, setPage] = React.useState(1)
  const [formTarget, setFormTarget] = React.useState<{ project: Project | null } | null>(null)
  const [memberTarget, setMemberTarget] = React.useState<Project | null>(null)
  const [deleting, setDeleting] = React.useState<Project | null>(null)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [pendingStatus, setPendingStatus] = React.useState<Set<string>>(() => new Set())
  const fullscreen = useFullscreenTransition()
  const { hasPermission } = usePermission()
  const updatePendingStatus = React.useCallback((id: string, pending: boolean) => {
    setPendingStatus(previous => {
      const next = new Set(previous)
      if (pending) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])
  const projects = useQuery({
    queryKey: ['projects', page, filters],
    queryFn: () => listProjects({ page, size: 10, ...filters }),
    refetchInterval: query =>
      query.state.data?.list.some(project => ['PENDING', 'UNKNOWN'].includes(project.schedulerStatus ?? ''))
        ? 15000
        : false
  })
  const ids = [...new Set(projects.data?.list.map(project => project.managerId) ?? [])]
  const managers = useQuery({
    queryKey: ['project-people-lookup', ids.join(',')],
    queryFn: () => lookupPeople(ids),
    enabled: ids.length > 0
  })
  const selectedMemberProject = memberTarget
    ? (projects.data?.list.find(project => project.id === memberTarget.id) ?? null)
    : null

  return (
    <>
      <ListPageCard
        title="项目管理"
        description="管理项目空间、负责人和项目成员"
        fullscreen={fullscreen}
        filters={
          <>
            <Input
              aria-label="项目名称"
              placeholder="项目名称"
              className="sm:w-48"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            <Popover open={managerPickerOpen} onOpenChange={setManagerPickerOpen}>
              <PopoverTrigger
                render={
                  <Button variant="outline" className="justify-start font-normal sm:w-40" aria-label="选择负责人">
                    {manager?.nickname || manager?.username || '选择负责人'}
                  </Button>
                }
              />
              <PopoverContent align="start">
                <PersonPicker
                  onSelect={person => {
                    setManager(person)
                    setManagerPickerOpen(false)
                  }}
                />
              </PopoverContent>
            </Popover>
            <Button
              variant="outline"
              onClick={() => {
                setPage(1)
                setFilters({ name: name.trim() || undefined, managerId: manager?.id })
              }}
            >
              查询
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setName('')
                setManager(null)
                setPage(1)
                setFilters({})
              }}
            >
              重置
            </Button>
          </>
        }
        actions={
          hasPermission('att:project:add') && (
            <Button onClick={() => setFormTarget({ project: null })}>
              <Plus />
              新增项目
            </Button>
          )
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>编号</TableHead>
              <TableHead>项目名称</TableHead>
              <TableHead>项目描述</TableHead>
              <TableHead>负责人</TableHead>
              <TableHead>负责人电话</TableHead>
              <TableHead>创建人</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>调度项目</TableHead>
              <TableHead>备注</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.isPending && (
              <TableRow>
                <TableCell colSpan={11}>加载中...</TableCell>
              </TableRow>
            )}
            {projects.isError && (
              <TableRow>
                <TableCell colSpan={11}>
                  <Button variant="ghost" onClick={() => void projects.refetch()}>
                    加载失败，点击重试
                  </Button>
                </TableCell>
              </TableRow>
            )}
            {!projects.isPending && !projects.isError && projects.data?.list.length === 0 && (
              <TableRow>
                <TableCell colSpan={11}>暂无项目</TableCell>
              </TableRow>
            )}
            {projects.data?.list.map(project => {
              const manager = managers.data?.find(item => item.id === project.managerId)
              return (
                <TableRow key={project.id}>
                  <TableCell>{project.id}</TableCell>
                  <TableCell>{project.name}</TableCell>
                  <TableCell className="max-w-48 truncate">{project.description || '—'}</TableCell>
                  <TableCell>{manager?.nickname || manager?.username || project.managerId}</TableCell>
                  <TableCell>{manager?.phone || '—'}</TableCell>
                  <TableCell>{project.createBy || '—'}</TableCell>
                  <TableCell>{new Date(project.createTime).toLocaleString()}</TableCell>
                  <TableCell>
                    <ProjectStatus
                      project={project}
                      canEdit={hasProjectPermission(project, 'att:project:edit')}
                      onPendingChange={updatePendingStatus}
                    />
                  </TableCell>
                  <TableCell>{schedulerProjectStatusLabel(project.schedulerStatus)}</TableCell>
                  <TableCell className="max-w-36 truncate">{project.remark || '—'}</TableCell>
                  <TableCell>
                    {hasProjectPermission(project, 'att:project:query') && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pendingStatus.has(project.id)}
                        onClick={() => setDetailId(project.id)}
                      >
                        详情
                      </Button>
                    )}
                    {hasProjectPermission(project, 'att:project:edit') && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pendingStatus.has(project.id)}
                        onClick={() => setFormTarget({ project })}
                      >
                        编辑
                      </Button>
                    )}
                    {(hasProjectPermission(project, 'att:projectUserRel:list') ||
                      hasProjectPermission(project, 'att:project:role:list')) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pendingStatus.has(project.id)}
                        onClick={() => setMemberTarget(project)}
                      >
                        成员
                      </Button>
                    )}
                    {hasProjectPermission(project, 'att:project:remove') && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pendingStatus.has(project.id) || project.schedulerStatus !== 'PENDING'}
                        title={project.schedulerStatus !== 'PENDING' ? '调度关联结果需先确认' : undefined}
                        onClick={() => setDeleting(project)}
                      >
                        删除
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
        <div className="flex items-center justify-end gap-3 px-4 pb-4 text-sm text-muted-foreground">
          <span>共 {projects.data?.total ?? 0} 条</span>
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            上一页
          </Button>
          <span>{page}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page * 10 >= (projects.data?.total ?? 0)}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </Button>
        </div>
      </ListPageCard>
      {formTarget && <ProjectForm project={formTarget.project} onClose={() => setFormTarget(null)} />}
      {selectedMemberProject && (
        <ProjectMembers project={selectedMemberProject} onClose={() => setMemberTarget(null)} />
      )}
      {detailId && <ProjectDetail id={detailId} onClose={() => setDetailId(null)} />}
      <DeleteConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="删除项目"
        description={`确定删除项目“${deleting?.name ?? ''}”吗？`}
        action={() => deleteProject(deleting!.id)}
        invalidateKeys={[['projects']]}
      />
    </>
  )
}
