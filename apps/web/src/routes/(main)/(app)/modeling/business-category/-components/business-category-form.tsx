import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Shapes } from 'lucide-react'

import { DataDomainMultiSelect } from '@/routes/(main)/(app)/modeling/-components/data-domain-multi-select'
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
  createBusinessCategory,
  updateBusinessCategory,
  type BusinessCategory,
  type BusinessCategoryInput,
  type DataDomainRef
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  parentId: string
  name: string
  engName: string
  dataDomains: DataDomainRef[]
  sortOrder: string
  ownerUserId: string
  ownerName: string
  ownerPhone: string
  description: string
  remark: string
}

/** `0` is how the API encodes a top-level category; the tree select uses null for "no parent". */
const ROOT_PARENT = '0'

function toBusinessCategoryNodeData(
  nodes: readonly BusinessCategory[],
  disabledIds?: ReadonlySet<string>
): TreeNodeData<BusinessCategory>[] {
  return nodes.map(node => ({
    id: node.id,
    parentId: node.parentId === ROOT_PARENT ? null : node.parentId,
    label: node.name,
    icon: Shapes,
    disabled: disabledIds?.has(node.id) || undefined,
    data: node,
    children:
      node.children && node.children.length > 0 ? toBusinessCategoryNodeData(node.children, disabledIds) : undefined
  }))
}

function initialForm(category: BusinessCategory | null, parent: BusinessCategory | null): FormState {
  return {
    parentId: category ? category.parentId : parent ? parent.id : ROOT_PARENT,
    name: category?.name ?? '',
    engName: category?.engName ?? '',
    dataDomains: category?.dataDomains ?? [],
    sortOrder: String(category?.sortOrder ?? 0),
    ownerUserId: category?.ownerUserId ?? '',
    ownerName: '',
    ownerPhone: '',
    description: category?.description ?? '',
    remark: category?.remark ?? ''
  }
}

export function BusinessCategoryForm({
  category,
  parent,
  tree,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly category: BusinessCategory | null
  /** The node under which a child is created; null for a top-level create. */
  readonly parent: BusinessCategory | null
  readonly tree: readonly BusinessCategory[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(category, parent))
  const [choosing, setChoosing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()

  const sortOrder = Number(form.sortOrder)
  const sortValid = form.sortOrder.trim() !== '' && Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 9999
  const valid = Boolean(form.name.trim() && form.engName.trim() && form.ownerUserId && sortValid)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: BusinessCategoryInput = {
      name: form.name.trim(),
      engName: form.engName.trim(),
      parentId: form.parentId || ROOT_PARENT,
      dataDomainIds: form.dataDomains.map(domain => domain.id),
      sortOrder,
      ownerUserId: form.ownerUserId,
      description: form.description.trim() || null,
      remark: form.remark.trim() || null
    }
    try {
      if (category) await updateBusinessCategory(category.id, payload)
      else await createBusinessCategory(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-business-categories'] })
      toast.add({ title: category ? '业务分类已更新' : '业务分类已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存业务分类失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={category ? '编辑业务分类' : parent ? `新增下级业务分类「${parent.name}」` : '新增业务分类'}
      description="层级编码按 qData 的规则由上级编码派生，换上级时随子树一起重排；启用中的业务分类要先停用才能修改"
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
            <Label htmlFor="business-category-parent">上级业务分类</Label>
            <ParentTreeSelect
              id="business-category-parent"
              data={[...tree] as BusinessCategory[]}
              currentId={category?.id ?? null}
              toNodeData={toBusinessCategoryNodeData}
              value={form.parentId === ROOT_PARENT ? null : form.parentId}
              onChange={value => update('parentId', value === null || value === '' ? ROOT_PARENT : String(value))}
              disabled={busy}
              placeholder="选择上级业务分类"
              searchPlaceholder="搜索上级业务分类"
              emptyText="未找到相关业务分类"
              allOptionLabel="无（一级业务分类）"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-name">业务分类名称 *</Label>
            <Input
              id="business-category-name"
              required
              maxLength={128}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-eng-name">英文缩写 *</Label>
            <Input
              id="business-category-eng-name"
              required
              maxLength={128}
              value={form.engName}
              onChange={e => update('engName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-domains">关联的数据分域</Label>
            <DataDomainMultiSelect
              value={form.dataDomains}
              onChange={next => update('dataDomains', next)}
              disabled={busy}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-sort">排序</Label>
            <Input
              id="business-category-sort"
              type="number"
              min={0}
              max={9999}
              step={1}
              value={form.sortOrder}
              onChange={e => update('sortOrder', e.target.value)}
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
                    : category
                      ? `${category.ownerUserId}（未显示姓名）`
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
            <Label htmlFor="business-category-owner-phone">负责人电话</Label>
            <Input
              id="business-category-owner-phone"
              value={form.ownerPhone}
              readOnly
              placeholder="选择负责人后自动带出"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-description">描述</Label>
            <Textarea
              id="business-category-description"
              maxLength={512}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="business-category-remark">备注</Label>
            <Textarea
              id="business-category-remark"
              maxLength={512}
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
