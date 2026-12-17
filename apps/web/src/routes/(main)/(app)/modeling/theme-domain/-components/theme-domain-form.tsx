import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Network } from 'lucide-react'

import { EntityDrawer } from '@/components/entity-drawer'
import { ParentTreeSelect } from '@/components/parent-tree-select'
import { PersonPicker } from '@/components/person-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { TreeNodeData } from '@/components/ui/tree'
import { toast } from '@/components/ui/toast'
import {
  createThemeDomain,
  dataLayerCategoryLabels,
  getLayerTree,
  updateThemeDomain,
  type ThemeDomain,
  type ThemeDomainInput
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  parentId: string
  name: string
  engName: string
  dataLayerId: string
  ownerUserId: string
  ownerName: string
  ownerPhone: string
  description: string
  remark: string
}

/** `null` parent means a top-level theme domain, which the API encodes as `0`. */
const ROOT_PARENT = '0'

function toThemeNodeData(nodes: ThemeDomain[], disabledIds?: ReadonlySet<string>): TreeNodeData<ThemeDomain>[] {
  return nodes.map(node => ({
    id: node.id,
    parentId: node.parentId === ROOT_PARENT ? null : node.parentId,
    label: node.name,
    icon: Network,
    disabled: disabledIds?.has(node.id) || undefined,
    data: node,
    children: node.children && node.children.length > 0 ? toThemeNodeData(node.children, disabledIds) : undefined
  }))
}

function initialForm(theme: ThemeDomain | null, parent: ThemeDomain | null): FormState {
  return {
    parentId: theme ? theme.parentId : parent ? parent.id : ROOT_PARENT,
    name: theme?.name ?? '',
    engName: theme?.engName ?? '',
    dataLayerId: theme?.dataLayerId ?? parent?.dataLayerId ?? '',
    ownerUserId: theme?.ownerUserId ?? '',
    ownerName: '',
    ownerPhone: '',
    description: theme?.description ?? '',
    remark: theme?.remark ?? ''
  }
}

export function ThemeDomainForm({
  theme,
  parent,
  tree,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly theme: ThemeDomain | null
  /** The node under which a child is created; null for a top-level create. */
  readonly parent: ThemeDomain | null
  readonly tree: readonly ThemeDomain[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(theme, parent))
  const [choosing, setChoosing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const layersQuery = useQuery({ queryKey: ['modeling-layer-tree'], queryFn: ({ signal }) => getLayerTree(signal) })
  const valid = Boolean(form.name.trim() && form.engName.trim() && form.dataLayerId && form.ownerUserId)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: ThemeDomainInput = {
      name: form.name.trim(),
      engName: form.engName.trim(),
      parentId: form.parentId || ROOT_PARENT,
      dataLayerId: form.dataLayerId,
      ownerUserId: form.ownerUserId,
      description: form.description.trim() || null,
      remark: form.remark.trim() || null
    }
    try {
      if (theme) await updateThemeDomain(theme.id, payload)
      else await createThemeDomain(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-theme-domains'] })
      toast.add({ title: theme ? '主题域已更新' : '主题域已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存主题域失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={theme ? '编辑主题域' : parent ? `新增下级主题域「${parent.name}」` : '新增主题域'}
      description="层级编码按 qData 的规则由上级编码派生，换上级时随子树一起重排"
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
            <Label htmlFor="theme-domain-parent">上级主题域</Label>
            <ParentTreeSelect
              id="theme-domain-parent"
              data={[...tree] as ThemeDomain[]}
              currentId={theme?.id ?? null}
              toNodeData={toThemeNodeData}
              value={form.parentId === ROOT_PARENT ? null : form.parentId}
              onChange={value => update('parentId', value === null || value === '' ? ROOT_PARENT : String(value))}
              placeholder="选择上级主题域"
              searchPlaceholder="搜索上级主题域"
              emptyText="未找到相关主题域"
              allOptionLabel="无（一级主题域）"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-domain-name">名称 *</Label>
            <Input
              id="theme-domain-name"
              required
              maxLength={64}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-domain-eng-name">英文缩写 *</Label>
            <Input
              id="theme-domain-eng-name"
              required
              maxLength={32}
              value={form.engName}
              onChange={e => update('engName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-domain-layer">所属数仓分层 *</Label>
            <select
              id="theme-domain-layer"
              required
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
              value={form.dataLayerId}
              onChange={e => update('dataLayerId', e.target.value)}
            >
              <option value="">请选择</option>
              {(layersQuery.data ?? []).map(group => (
                <optgroup key={group.category} label={dataLayerCategoryLabels[group.category]}>
                  {group.layers.map(layer => (
                    <option key={layer.id} value={layer.id} disabled={layer.validFlag === '0'}>
                      {layer.name}（{layer.engName}）{layer.validFlag === '0' ? '· 已停用' : ''}
                    </option>
                  ))}
                </optgroup>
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
                    : theme
                      ? `${theme.ownerUserId}（未显示姓名）`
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
            <Label htmlFor="theme-domain-owner-phone">负责人电话</Label>
            <Input id="theme-domain-owner-phone" value={form.ownerPhone} readOnly placeholder="选择负责人后自动带出" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-domain-description">描述</Label>
            <Textarea
              id="theme-domain-description"
              maxLength={1024}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="theme-domain-remark">备注</Label>
            <Textarea
              id="theme-domain-remark"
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
