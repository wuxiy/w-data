import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import {
  listProjectRolePermissions,
  saveProjectRole,
  type ProjectRole,
  type ProjectRoleInput,
  type ProjectRolePermission
} from '@/lib/api/project'
import { reportError } from '@/lib/http'

type Props = {
  readonly projectId: string
  readonly role: ProjectRole | null
  readonly onClose: () => void
}

export function ProjectRoleForm({ projectId, role, onClose }: Props) {
  const [form, setForm] = React.useState<ProjectRoleInput>({
    name: role?.name ?? '',
    code: role?.code ?? '',
    sort: role?.sort ?? 1,
    status: role?.status ?? '0',
    description: role?.description ?? '',
    permissions: role?.permissions ?? []
  })
  const [sort, setSort] = React.useState(String(role?.sort ?? 1))
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)
  const id = React.useId()
  const queryClient = useQueryClient()
  const options = useQuery({
    queryKey: ['project-role-permissions', projectId],
    queryFn: () => listProjectRolePermissions(projectId)
  })
  const groups = React.useMemo(() => {
    const result = new Map<string, ProjectRolePermission[]>()
    for (const option of options.data ?? []) {
      const group = result.get(option.group) ?? []
      group.push(option)
      result.set(option.group, group)
    }
    const known = new Set((options.data ?? []).map(option => option.code))
    const unknown = form.permissions.filter(code => !known.has(code))
    if (options.data && unknown.length) {
      result.set(
        '其他权限',
        unknown.map(code => ({ code, label: code, group: '其他权限' }))
      )
    }
    return [...result]
  }, [options.data, form.permissions])
  const mutation = useMutation({
    mutationFn: () =>
      saveProjectRole(projectId, role?.id ?? null, {
        ...form,
        name: form.name.trim(),
        code: form.code.trim(),
        sort: Number(sort)
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project-roles', projectId] })
      void queryClient.invalidateQueries({ queryKey: ['project-members', projectId] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      toast.add({ title: role ? '角色已更新' : '角色已创建', type: 'success' })
      onClose()
    },
    onError: error => reportError(error, '保存角色失败')
  })
  const canSave =
    Boolean(form.name.trim()) &&
    /^[A-Za-z][A-Za-z0-9_]{1,63}$/.test(form.code.trim()) &&
    /^[0-9]+$/.test(sort) &&
    Number.isSafeInteger(Number(sort)) &&
    Number(sort) >= 1 &&
    Number(sort) <= 2147483647 &&
    options.isSuccess &&
    !saving

  function togglePermission(code: string, checked: boolean) {
    setForm(current => ({
      ...current,
      permissions: checked
        ? [...new Set([...current.permissions, code])]
        : current.permissions.filter(item => item !== code)
    }))
  }

  async function submit() {
    if (!canSave || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    try {
      await mutation.mutateAsync()
    } catch {
      // The form remains open with the user's changes.
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => !open && !saving && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-2xl" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle>{role ? '编辑项目角色' : '新增项目角色'}</DialogTitle>
          <DialogDescription>配置当前项目内角色的名称、状态及功能权限。</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col gap-4"
          onSubmit={event => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="min-h-0 flex-1 overflow-auto px-1">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>角色名称 *</FieldLabel>
                <Input
                  id={`${id}-name`}
                  value={form.name}
                  maxLength={30}
                  disabled={saving}
                  required
                  onChange={event => setForm(current => ({ ...current, name: event.target.value }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-code`}>权限字符 *</FieldLabel>
                <Input
                  id={`${id}-code`}
                  value={form.code}
                  maxLength={64}
                  disabled={saving}
                  required
                  onChange={event => setForm(current => ({ ...current, code: event.target.value }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-sort`}>显示顺序</FieldLabel>
                <Input
                  id={`${id}-sort`}
                  type="number"
                  min="1"
                  max="2147483647"
                  step="1"
                  value={sort}
                  disabled={saving}
                  required
                  onChange={event => setSort(event.target.value)}
                />
              </Field>
              <Field orientation="horizontal">
                <FieldLabel htmlFor={`${id}-status`}>角色状态</FieldLabel>
                <Switch
                  id={`${id}-status`}
                  checked={form.status === '0'}
                  disabled={saving}
                  onCheckedChange={checked => setForm(current => ({ ...current, status: checked ? '0' : '1' }))}
                />
                <span>{form.status === '0' ? '正常' : '停用'}</span>
              </Field>
              <FieldSet>
                <FieldLegend variant="label">功能权限</FieldLegend>
                {options.isPending ? (
                  <FieldDescription>正在加载权限…</FieldDescription>
                ) : options.isError ? (
                  <Button type="button" variant="outline" onClick={() => void options.refetch()}>
                    权限加载失败，重试
                  </Button>
                ) : options.data.length === 0 && form.permissions.length === 0 ? (
                  <FieldDescription>暂无可分配权限</FieldDescription>
                ) : (
                  groups.map(([group, permissions]) => (
                    <FieldSet key={group}>
                      <FieldLegend variant="label">{group}</FieldLegend>
                      {permissions.map((permission, index) => {
                        const inputId = `${id}-permission-${group}-${index}`
                        return (
                          <Field orientation="horizontal" key={permission.code}>
                            <Checkbox
                              id={inputId}
                              checked={form.permissions.includes(permission.code)}
                              disabled={saving}
                              onCheckedChange={checked => togglePermission(permission.code, checked)}
                            />
                            <FieldLabel htmlFor={inputId}>{permission.label}</FieldLabel>
                          </Field>
                        )
                      })}
                    </FieldSet>
                  ))
                )}
              </FieldSet>
              <Field>
                <FieldLabel htmlFor={`${id}-description`}>备注</FieldLabel>
                <Textarea
                  id={`${id}-description`}
                  value={form.description}
                  maxLength={500}
                  disabled={saving}
                  onChange={event => setForm(current => ({ ...current, description: event.target.value }))}
                />
              </Field>
            </FieldGroup>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!canSave}>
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
