import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { toast } from '@/components/ui/toast'
import { assignProjectMemberRoles, type Member, type ProjectRole } from '@/lib/api/project'
import { reportError } from '@/lib/http'

type Props = {
  readonly projectId: string
  readonly member: Member
  readonly memberName: string
  readonly roles: ProjectRole[]
  readonly onClose: () => void
}

export function ProjectMemberRoles({ projectId, member, memberName, roles, onClose }: Props) {
  const [selected, setSelected] = React.useState<string[]>(() => (member.roles ?? []).map(role => role.id))
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)
  const id = React.useId()
  const queryClient = useQueryClient()
  const missing = (member.roles ?? []).filter(role => !roles.some(available => available.id === role.id))
  const mutation = useMutation({
    mutationFn: () => assignProjectMemberRoles(projectId, member.userId, selected),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-members', projectId] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.add({ title: '成员角色已更新', type: 'success' })
      onClose()
    },
    onError: error => reportError(error, '分配角色失败')
  })

  function toggle(roleId: string, checked: boolean) {
    setSelected(current => (checked ? [...new Set([...current, roleId])] : current.filter(value => value !== roleId)))
  }

  async function submit() {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      await mutation.mutateAsync()
    } catch {
      // Keep the selection available for correction or retry.
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => !open && !saving && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-lg" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle>分配项目角色</DialogTitle>
          <DialogDescription>为成员「{memberName}」选择此项目中的角色。</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            void submit()
          }}
        >
          <FieldSet className="min-h-0 overflow-auto">
            <FieldLegend variant="label">可分配角色</FieldLegend>
            {roles.length === 0 && missing.length === 0 && <FieldDescription>暂无项目角色</FieldDescription>}
            {roles.map((role, index) => {
              const inputId = `${id}-role-${index}`
              const checked = selected.includes(role.id)
              return (
                <Field orientation="horizontal" key={role.id}>
                  <Checkbox
                    id={inputId}
                    checked={checked}
                    disabled={saving || (role.status === '1' && !checked)}
                    onCheckedChange={value => toggle(role.id, value)}
                  />
                  <FieldLabel htmlFor={inputId}>
                    {role.name}
                    {role.status === '1' ? '（停用）' : ''}
                  </FieldLabel>
                </Field>
              )
            })}
            {missing.map((role, index) => {
              const inputId = `${id}-missing-${index}`
              return (
                <Field orientation="horizontal" key={role.id}>
                  <Checkbox
                    id={inputId}
                    checked={selected.includes(role.id)}
                    disabled={saving}
                    onCheckedChange={value => toggle(role.id, value)}
                  />
                  <FieldLabel htmlFor={inputId}>{role.name}（已不可用）</FieldLabel>
                </Field>
              )
            })}
          </FieldSet>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Spinner />
                  保存中
                </>
              ) : (
                '保存'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
