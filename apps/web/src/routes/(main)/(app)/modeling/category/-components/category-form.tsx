import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Tags } from 'lucide-react'

import { EntityDrawer } from '@/components/entity-drawer'
import { ParentTreeSelect } from '@/components/parent-tree-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { TreeNodeData } from '@/components/ui/tree'
import { toast } from '@/components/ui/toast'
import { createCategory, updateCategory, type Category, type CategoryInput } from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  code: string
  name: string
  parentId: string
  sortOrder: string
  description: string
  remark: string
}

/** `0` is how the API encodes a top-level category; the tree select uses null for "no parent". */
const ROOT_PARENT = '0'
/** Mirrors the server-side rule on the category code. */
const CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

function toCategoryNodeData(nodes: readonly Category[], disabledIds?: ReadonlySet<string>): TreeNodeData<Category>[] {
  return nodes.map(node => ({
    id: node.id,
    parentId: node.parentId === ROOT_PARENT ? null : node.parentId,
    label: `${node.name}（${node.code}）`,
    icon: Tags,
    disabled: disabledIds?.has(node.id) || undefined,
    data: node,
    children: node.children && node.children.length > 0 ? toCategoryNodeData(node.children, disabledIds) : undefined
  }))
}

function initialForm(category: Category | null, parent: Category | null): FormState {
  return {
    code: category?.code ?? '',
    name: category?.name ?? '',
    parentId: category ? category.parentId : parent ? parent.id : ROOT_PARENT,
    sortOrder: String(category?.sortOrder ?? 0),
    description: category?.description ?? '',
    remark: category?.remark ?? ''
  }
}

export function CategoryForm({
  category,
  parent,
  tree,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly category: Category | null
  /** The node under which a child is created; null for a top-level create. */
  readonly parent: Category | null
  readonly tree: readonly Category[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(category, parent))
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()

  const code = form.code.trim()
  const sortOrder = Number(form.sortOrder)
  const codeValid = category !== null || CODE_PATTERN.test(code)
  const sortValid = form.sortOrder.trim() !== '' && Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 9999
  const valid = Boolean(codeValid && form.name.trim() && sortValid)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: CategoryInput = {
      code,
      name: form.name.trim(),
      parentId: form.parentId || ROOT_PARENT,
      sortOrder,
      description: form.description.trim() || null,
      remark: form.remark.trim() || null
    }
    try {
      if (category) await updateCategory(category.id, payload)
      else await createCategory(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-categories'] })
      toast.add({ title: category ? '类目已更新' : '类目已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存类目失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={category ? '编辑类目' : parent ? `新增下级类目「${parent.name}」` : '新增类目'}
      description="数据元、标准与逻辑模型按类目编码引用类目，编码创建后不可修改"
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
            <Label htmlFor="category-parent">上级类目</Label>
            <ParentTreeSelect
              id="category-parent"
              data={[...tree] as Category[]}
              currentId={category?.id ?? null}
              toNodeData={toCategoryNodeData}
              value={form.parentId === ROOT_PARENT ? null : form.parentId}
              onChange={value => update('parentId', value === null || value === '' ? ROOT_PARENT : String(value))}
              placeholder="选择上级类目"
              searchPlaceholder="搜索上级类目"
              emptyText="未找到相关类目"
              allOptionLabel="无（一级类目）"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-code">类目编码 *</Label>
            <Input
              id="category-code"
              required
              maxLength={64}
              disabled={category !== null}
              title={category ? '编码创建后不可修改' : undefined}
              value={form.code}
              onChange={e => update('code', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-name">类目名称 *</Label>
            <Input
              id="category-name"
              required
              maxLength={64}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-sort">排序</Label>
            <Input
              id="category-sort"
              type="number"
              min={0}
              max={9999}
              step={1}
              value={form.sortOrder}
              onChange={e => update('sortOrder', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-description">描述</Label>
            <Textarea
              id="category-description"
              maxLength={1024}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category-remark">备注</Label>
            <Textarea
              id="category-remark"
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
