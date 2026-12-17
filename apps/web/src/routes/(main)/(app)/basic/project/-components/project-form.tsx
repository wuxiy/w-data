import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { lookupPeople, saveProject, type Person, type Project, type ProjectInput } from '@/lib/api/project'
import { reportError } from '@/lib/http'
import { PersonPicker } from '@/components/person-picker'

export function ProjectForm({ project, onClose }: { readonly project: Project | null; readonly onClose: () => void }) {
  const [form, setForm] = React.useState<ProjectInput>({
    name: project?.name ?? '',
    managerId: project?.managerId ?? '',
    description: project?.description ?? '',
    validFlag: project?.validFlag ?? '1',
    remark: project?.remark ?? ''
  })
  const [selected, setSelected] = React.useState<Person | null>(null)
  const [choosing, setChoosing] = React.useState(!project)
  const queryClient = useQueryClient()
  const manager = useQuery({
    queryKey: ['project-person', form.managerId],
    queryFn: () => lookupPeople([form.managerId]),
    enabled: Boolean(form.managerId) && !selected
  })
  const person = selected ?? manager.data?.[0]
  const mutation = useMutation({
    mutationFn: async () => {
      await saveProject(project?.id ?? null, { ...form, name: form.name.trim() })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.add({ title: project ? '项目已更新' : '项目已创建', type: 'success' })
      onClose()
    },
    onError: error => reportError(error, '保存失败')
  })

  return (
    <EntityDrawer open onClose={onClose} title={project ? '编辑项目' : '新增项目'} closeDisabled={mutation.isPending}>
      <form
        className="flex flex-1 flex-col overflow-hidden"
        onSubmit={event => {
          event.preventDefault()
          if (form.name.trim() && form.managerId) mutation.mutate()
        }}
      >
        <div className="flex-1 space-y-4 overflow-auto p-5">
          <div className="space-y-2">
            <Label htmlFor="project-name">项目名称 *</Label>
            <Input
              id="project-name"
              required
              maxLength={128}
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label>项目负责人 *</Label>
            <div className="flex items-center gap-2">
              <Input
                aria-label="已选负责人"
                value={person ? `${person.nickname || person.username}（${person.username}）` : form.managerId}
                readOnly
                placeholder="请选择负责人"
              />
              <Button type="button" variant="outline" onClick={() => setChoosing(!choosing)}>
                选择
              </Button>
            </div>
            {choosing && (
              <PersonPicker
                onSelect={next => {
                  setSelected(next)
                  setForm({ ...form, managerId: next.id })
                  setChoosing(false)
                }}
              />
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="manager-phone">负责人电话</Label>
            <Input id="manager-phone" value={person?.phone ?? ''} readOnly placeholder="选择负责人后自动带出" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-description">项目描述</Label>
            <Textarea
              id="project-description"
              maxLength={500}
              value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-status">状态</Label>
            <select
              id="project-status"
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
              value={form.validFlag}
              onChange={e => setForm({ ...form, validFlag: e.target.value as '0' | '1' })}
            >
              <option value="1">启用</option>
              <option value="0">停用</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-remark">备注</Label>
            <Textarea
              id="project-remark"
              maxLength={512}
              value={form.remark}
              onChange={e => setForm({ ...form, remark: e.target.value })}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t p-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            取消
          </Button>
          <Button type="submit" disabled={mutation.isPending || !form.name.trim() || !form.managerId}>
            保存
          </Button>
        </div>
      </form>
    </EntityDrawer>
  )
}
