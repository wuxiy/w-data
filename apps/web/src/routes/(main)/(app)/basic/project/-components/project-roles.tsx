import * as React from 'react'

import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { deleteProjectRole, hasProjectPermission, type Project, type ProjectRole } from '@/lib/api/project'
import { ProjectRoleForm } from './project-role-form'

type Props = {
  readonly project: Project
  readonly roles: ProjectRole[] | undefined
  readonly isPending: boolean
  readonly isError: boolean
  readonly onRetry: () => void
}

export function ProjectRoles({ project, roles, isPending, isError, onRetry }: Props) {
  const [formTarget, setFormTarget] = React.useState<{ role: ProjectRole | null } | null>(null)
  const [deleting, setDeleting] = React.useState<ProjectRole | null>(null)

  if (!hasProjectPermission(project, 'att:project:role:list')) {
    return <p className="text-muted-foreground">没有查看项目角色的权限</p>
  }
  return (
    <div className="flex flex-col gap-4">
      {hasProjectPermission(project, 'att:project:role:add') && (
        <div>
          <Button onClick={() => setFormTarget({ role: null })}>新增角色</Button>
        </div>
      )}
      {isPending ? (
        <p>正在加载角色…</p>
      ) : isError ? (
        <Button variant="outline" onClick={onRetry}>
          角色加载失败，重试
        </Button>
      ) : !roles?.length ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>暂无项目角色</EmptyTitle>
            <EmptyDescription>可根据项目职责新增角色。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>角色名称</TableHead>
              <TableHead>权限字符</TableHead>
              <TableHead>排序</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>备注</TableHead>
              <TableHead>操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roles.map(role => (
              <TableRow key={role.id}>
                <TableCell>
                  {role.name}
                  {role.system && (
                    <Badge variant="secondary" className="ml-2">
                      系统角色
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{role.code}</TableCell>
                <TableCell>{role.sort}</TableCell>
                <TableCell>{role.status === '0' ? '正常' : '停用'}</TableCell>
                <TableCell className="max-w-32 truncate">{role.description || '—'}</TableCell>
                <TableCell>
                  {!role.system &&
                    hasProjectPermission(project, 'att:project:role:edit') &&
                    hasProjectPermission(project, 'att:project:role:query') && (
                      <Button variant="ghost" size="sm" onClick={() => setFormTarget({ role })}>
                        编辑
                      </Button>
                    )}
                  {!role.system && hasProjectPermission(project, 'att:project:role:remove') && (
                    <Button variant="ghost" size="sm" onClick={() => setDeleting(role)}>
                      删除
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {formTarget && (
        <ProjectRoleForm projectId={project.id} role={formTarget.role} onClose={() => setFormTarget(null)} />
      )}
      <DeleteConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="删除项目角色"
        description={`确定删除角色“${deleting?.name ?? ''}”吗？`}
        action={() => deleteProjectRole(project.id, deleting!.id)}
        invalidateKeys={[['project-roles', project.id], ['project-members', project.id], ['projects']]}
        successMessage="角色已删除"
        errorMessage="删除角色失败"
      />
    </div>
  )
}
