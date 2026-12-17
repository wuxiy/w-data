import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { PersonPicker } from '@/components/person-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { createDataDomain, updateDataDomain, type DataDomain, type DataDomainInput } from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  name: string
  engName: string
  ownerUserId: string
  ownerName: string
  ownerPhone: string
  description: string
  remark: string
}

function initialForm(domain: DataDomain | null): FormState {
  return {
    name: domain?.name ?? '',
    engName: domain?.engName ?? '',
    ownerUserId: domain?.ownerUserId ?? '',
    ownerName: '',
    ownerPhone: '',
    description: domain?.description ?? '',
    remark: domain?.remark ?? ''
  }
}

export function DataDomainForm({
  domain,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly domain: DataDomain | null
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(domain))
  const [choosing, setChoosing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const valid = Boolean(form.name.trim() && form.engName.trim() && form.ownerUserId)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: DataDomainInput = {
      name: form.name.trim(),
      engName: form.engName.trim(),
      ownerUserId: form.ownerUserId,
      description: form.description.trim() || null,
      remark: form.remark.trim() || null
    }
    try {
      if (domain) await updateDataDomain(domain.id, payload)
      else await createDataDomain(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-domains'] })
      toast.add({ title: domain ? '数据分域已更新' : '数据分域已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存数据分域失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={domain ? '编辑数据分域' : '新增数据分域'}
      description="名称在本租户内唯一"
      width={36}
      closeDisabled={busy}
    >
      <form
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        onSubmit={event => {
          event.preventDefault()
          void submit()
        }}
      >
        <fieldset disabled={busy} className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
          <div className="space-y-2">
            <Label htmlFor="data-domain-name">数据分域名称 *</Label>
            <Input
              id="data-domain-name"
              required
              maxLength={64}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-domain-eng-name">英文缩写 *</Label>
            <Input
              id="data-domain-eng-name"
              required
              maxLength={32}
              value={form.engName}
              onChange={e => update('engName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>负责人 *</Label>
            <div className="flex items-center gap-2">
              <Input
                aria-label="已选负责人"
                value={
                  form.ownerName
                    ? `${form.ownerName}（${form.ownerUserId}）`
                    : domain
                      ? `${domain.ownerUserId}（未显示姓名）`
                      : form.ownerUserId
                }
                readOnly
                placeholder="请选择负责人"
              />
              <Button type="button" variant="outline" onClick={() => setChoosing(!choosing)}>
                选择
              </Button>
            </div>
            {choosing && (
              <PersonPicker
                onSelect={person => {
                  update('ownerUserId', person.id)
                  update('ownerName', person.nickname || person.username)
                  update('ownerPhone', person.phone ?? '')
                  setChoosing(false)
                }}
              />
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-domain-owner-phone">负责人电话</Label>
            <Input id="data-domain-owner-phone" value={form.ownerPhone} readOnly placeholder="选择负责人后自动带出" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-domain-description">描述</Label>
            <Textarea
              id="data-domain-description"
              maxLength={1024}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-domain-remark">备注</Label>
            <Textarea
              id="data-domain-remark"
              maxLength={1024}
              value={form.remark}
              onChange={e => update('remark', e.target.value)}
            />
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 border-t p-4">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={!valid || busy}>
            {busy ? '保存中…' : '确定'}
          </Button>
        </div>
      </form>
    </EntityDrawer>
  )
}
