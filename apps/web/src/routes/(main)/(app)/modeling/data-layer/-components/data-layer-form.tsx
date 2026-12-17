import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { PersonPicker } from '@/components/person-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import {
  createDataLayer,
  dataLayerCategories,
  dataLayerCategoryLabels,
  updateDataLayer,
  type DataLayer,
  type DataLayerCategory,
  type DataLayerInput
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  name: string
  engName: string
  category: DataLayerCategory
  ownerUserId: string
  ownerName: string
  ownerPhone: string
  description: string
}

function initialForm(layer: DataLayer | null): FormState {
  return {
    name: layer?.name ?? '',
    engName: layer?.engName ?? '',
    category: layer?.category ?? '1',
    ownerUserId: layer?.ownerUserId ?? '',
    ownerName: '',
    ownerPhone: '',
    description: layer?.description ?? ''
  }
}

export function DataLayerForm({ layer, onClose }: { readonly layer: DataLayer | null; readonly onClose: () => void }) {
  const [form, setForm] = React.useState(() => initialForm(layer))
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
    const payload: DataLayerInput = {
      name: form.name.trim(),
      engName: form.engName.trim(),
      category: form.category,
      ownerUserId: form.ownerUserId,
      description: form.description.trim() || null,
      remark: layer?.remark ?? null
    }
    try {
      if (layer) await updateDataLayer(layer.id, payload)
      else await createDataLayer(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-layers'] })
      toast.add({ title: layer ? '数仓分层已更新' : '数仓分层已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存数仓分层失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={layer ? '编辑数仓分层' : '新增数仓分层'}
      description="新增后按 qData 规则带出一条默认分层规范"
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
            <Label htmlFor="data-layer-name">名称 *</Label>
            <Input
              id="data-layer-name"
              required
              maxLength={64}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-layer-eng-name">英文缩写 *</Label>
            <Input
              id="data-layer-eng-name"
              required
              maxLength={32}
              value={form.engName}
              onChange={e => update('engName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-layer-category">分类 *</Label>
            <select
              id="data-layer-category"
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
              value={form.category}
              onChange={e => update('category', e.target.value as DataLayerCategory)}
            >
              {dataLayerCategories.map(category => (
                <option key={category} value={category}>
                  {dataLayerCategoryLabels[category]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>负责人 *</Label>
            <div className="flex items-center gap-2">
              <Input
                aria-label="已选负责人"
                value={
                  form.ownerName
                    ? `${form.ownerName}（${form.ownerUserId}）`
                    : layer
                      ? `${layer.ownerUserId}（未显示姓名）`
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
            <Label htmlFor="data-layer-owner-phone">负责人电话</Label>
            <Input id="data-layer-owner-phone" value={form.ownerPhone} readOnly placeholder="选择负责人后自动带出" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-layer-description">描述</Label>
            <Textarea
              id="data-layer-description"
              maxLength={1024}
              value={form.description}
              onChange={e => update('description', e.target.value)}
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
