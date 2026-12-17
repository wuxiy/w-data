import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog'
import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/toast'
import {
  addMember,
  hasProjectPermission,
  listMembers,
  listProjectRoles,
  lookupPeople,
  removeMember,
  type Member,
  type Project
} from '@/lib/api/project'
import { reportError } from '@/lib/http'
import { PersonPicker } from '@/components/person-picker'
import { ProjectMemberRoles } from './project-member-roles'
import { ProjectRoles } from './project-roles'

export function ProjectMembers({ project, onClose }: { readonly project: Project; readonly onClose: () => void }) {
  const [adding, setAdding] = React.useState(false)
  const [removing, setRemoving] = React.useState<string | null>(null)
  const [assigning, setAssigning] = React.useState<{ member: Member; name: string } | null>(null)
  const addingRef = React.useRef(false)
  const queryClient = useQueryClient()
  const canViewMembers = hasProjectPermission(project, 'att:projectUserRel:list')
  const canViewRoles = hasProjectPermission(project, 'att:project:role:list')
  const canAssign = canViewRoles && hasProjectPermission(project, 'att:projectUserRel:edit')
  const members = useQuery({
    queryKey: ['project-members', project.id],
    queryFn: () => listMembers(project.id),
    enabled: canViewMembers
  })
  const roles = useQuery({
    queryKey: ['project-roles', project.id],
    queryFn: () => listProjectRoles(project.id),
    enabled: canViewRoles
  })
  const ids = members.data?.map(item => item.userId) ?? []
  const people = useQuery({
    queryKey: ['project-people-lookup', ids.join(',')],
    queryFn: () => lookupPeople(ids),
    enabled: canViewMembers && ids.length > 0
  })
  const add = useMutation({
    mutationFn: (userId: string) => addMember(project.id, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-members', project.id] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      setAdding(false)
      toast.add({ title: '成员已添加，请分配角色', type: 'success' })
    },
    onError: error => reportError(error, '添加成员失败')
  })

  async function addPerson(userId: string) {
    if (addingRef.current) return
    addingRef.current = true
    try {
      await add.mutateAsync(userId)
    } catch {
      // Keep the picker open so the user can retry.
    } finally {
      addingRef.current = false
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="项目成员与角色"
      description={project.name}
      width={48}
      closeDisabled={add.isPending}
    >
      <Tabs defaultValue={canViewMembers ? 'members' : 'roles'} className="min-h-0 flex-1 overflow-hidden">
        <TabsList className="mx-5 mt-4">
          <TabsTrigger value="members">项目成员</TabsTrigger>
          <TabsTrigger value="roles">项目角色</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="min-h-0 overflow-auto p-5">
          {!canViewMembers ? (
            <p className="text-muted-foreground">没有查看项目成员的权限</p>
          ) : (
            <div className="flex flex-col gap-4">
              {hasProjectPermission(project, 'att:project:project:add') && (
                <div className="flex flex-col items-start gap-2">
                  <Button disabled={add.isPending} onClick={() => setAdding(!adding)}>
                    添加成员
                  </Button>
                  <p className="text-sm text-muted-foreground">新成员加入后请分配项目角色。</p>
                </div>
              )}
              {adding && <PersonPicker onSelect={person => void addPerson(person.id)} />}
              {hasProjectPermission(project, 'att:projectUserRel:edit') && !canViewRoles && (
                <p className="text-sm text-muted-foreground">需要项目角色列表权限才能分配角色。</p>
              )}
              {canAssign && roles.isError && (
                <Button variant="outline" onClick={() => void roles.refetch()}>
                  角色加载失败，重试
                </Button>
              )}
              {members.isPending ? (
                <p>正在加载成员…</p>
              ) : members.isError ? (
                <Button variant="outline" onClick={() => void members.refetch()}>
                  成员加载失败，重试
                </Button>
              ) : members.data.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>暂无项目成员</EmptyTitle>
                    <EmptyDescription>添加成员后可为其分配角色。</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>成员</TableHead>
                      <TableHead>手机号</TableHead>
                      <TableHead>角色</TableHead>
                      <TableHead>加入时间</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.data.map(member => {
                      const person = people.data?.find(item => item.id === member.userId)
                      const name = person?.nickname || person?.username || member.userId
                      return (
                        <TableRow key={member.id}>
                          <TableCell>
                            {name}
                            {member.userId === project.managerId ? '（负责人）' : ''}
                          </TableCell>
                          <TableCell>{person?.phone || '—'}</TableCell>
                          <TableCell>
                            {member.roles?.length ? member.roles.map(role => role.name).join('、') : '未分配角色'}
                          </TableCell>
                          <TableCell>{new Date(member.createTime).toLocaleString()}</TableCell>
                          <TableCell>
                            {canAssign && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={!roles.isSuccess}
                                onClick={() => setAssigning({ member, name })}
                              >
                                分配角色
                              </Button>
                            )}
                            {member.userId !== project.managerId &&
                              hasProjectPermission(project, 'att:projectUserRel:remove') && (
                                <Button variant="ghost" size="sm" onClick={() => setRemoving(member.userId)}>
                                  移除
                                </Button>
                              )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
          )}
        </TabsContent>
        <TabsContent value="roles" className="min-h-0 overflow-auto p-5">
          <ProjectRoles
            project={project}
            roles={roles.data}
            isPending={roles.isPending}
            isError={roles.isError}
            onRetry={() => void roles.refetch()}
          />
        </TabsContent>
      </Tabs>
      {assigning && canAssign && roles.isSuccess && (
        <ProjectMemberRoles
          projectId={project.id}
          member={assigning.member}
          memberName={assigning.name}
          roles={roles.data}
          onClose={() => setAssigning(null)}
        />
      )}
      <DeleteConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="移除项目成员"
        description="确定将该成员移出项目吗？"
        confirmLabel="移除"
        action={() => removeMember(project.id, removing!)}
        invalidateKeys={[['project-members', project.id], ['projects']]}
        successMessage="成员已移除"
      />
    </EntityDrawer>
  )
}
