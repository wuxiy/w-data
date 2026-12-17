import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import {
  findCategory,
  findCategoryIdByCode,
  toCategoryNodes
} from '@/routes/(main)/(app)/modeling/-components/category-tree'
import { EntityDrawer } from '@/components/entity-drawer'
import { usePermission } from '@/hooks/use-permission'
import { ParentTreeSelect } from '@/components/parent-tree-select'
import { PersonPicker } from '@/components/person-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import {
  createDataElement,
  dataElementColumnTypes,
  dataElementTypeLabels,
  getStandard,
  listStandards,
  standardTypeLabels,
  updateDataElement,
  type Category,
  type DataElement,
  type DataElementInput,
  type DataElementType,
  type StandardType
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  name: string
  engName: string
  type: DataElementType
  catId: string
  columnType: string
  status: '0' | '1'
  ownerUserId: string
  ownerName: string
  /** The kind of the referenced standard; the empty string means no standard. */
  standardType: string
  documentId: string
  description: string
  remark: string
}

function initialForm(element: DataElement | null, categories: readonly Category[]): FormState {
  return {
    name: element?.name ?? '',
    engName: element?.engName ?? '',
    type: element?.type ?? '1',
    catId: findCategoryIdByCode(categories, element?.catCode ?? null) ?? '',
    columnType: element?.columnType ?? '',
    status: element?.status ?? '1',
    ownerUserId: element?.ownerUserId ?? '',
    ownerName: '',
    standardType: '',
    documentId: element?.documentId ?? '',
    description: element?.description ?? '',
    remark: element?.remark ?? ''
  }
}

export function DataElementForm({
  element,
  categories,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly element: DataElement | null
  readonly categories: readonly Category[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(element, categories))
  const [choosing, setChoosing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canPickStandard = hasPermission('dp:document:list')
  const valid = Boolean(form.name.trim() && form.engName.trim() && form.catId)

  // An element that already refers to a standard opens with that standard's kind selected.
  const referenced = useQuery({
    queryKey: ['modeling-standard', element?.documentId ?? ''],
    queryFn: ({ signal }) => getStandard(element?.documentId ?? '', signal),
    enabled: Boolean(element?.documentId) && form.standardType === '',
    retry: false
  })
  React.useEffect(() => {
    // Only the first answer is needed; later choices in the select are the user's.
    if (referenced.data && form.standardType === '') update('standardType', referenced.data.type)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenced.data])
  const standardOptions = useQuery({
    queryKey: ['modeling-standards', 'options', form.standardType],
    queryFn: ({ signal }) =>
      listStandards({ page: 1, size: 100, type: form.standardType as StandardType, sort: 'code,asc' }, signal),
    enabled: form.standardType !== '' && canPickStandard,
    retry: false
  })

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const category = findCategory(categories, form.catId)
    const payload: DataElementInput = {
      name: form.name.trim(),
      engName: form.engName.trim(),
      catCode: category?.code ?? '',
      type: form.type,
      columnType: form.columnType || null,
      status: form.status,
      ownerUserId: form.ownerUserId || null,
      documentId: form.documentId || null,
      description: form.description.trim() || null,
      remark: form.remark.trim() || null
    }
    try {
      if (element) await updateDataElement(element.id, payload)
      else await createDataElement(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-elements'] })
      toast.add({ title: element ? '数据元已更新' : '数据元已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存数据元失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={element ? '编辑数据元' : '新增数据元'}
      description="类型为「代码表」的数据元在详情里维护代码字典与代码映射；类型创建后不可修改"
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
            <Label htmlFor="data-element-type">类型 *</Label>
            <select
              id="data-element-type"
              required
              disabled={element !== null}
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm disabled:opacity-60"
              value={form.type}
              onChange={e => update('type', e.target.value as DataElementType)}
            >
              {(Object.keys(dataElementTypeLabels) as DataElementType[]).map(type => (
                <option key={type} value={type}>
                  {dataElementTypeLabels[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-name">名称 *</Label>
            <Input
              id="data-element-name"
              required
              maxLength={128}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-eng-name">英文名称 *</Label>
            <Input
              id="data-element-eng-name"
              required
              maxLength={128}
              value={form.engName}
              onChange={e => update('engName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-category">类目 *</Label>
            <ParentTreeSelect
              id="data-element-category"
              data={[...categories] as Category[]}
              currentId={null}
              toNodeData={(nodes, disabledIds) => toCategoryNodes(nodes, { disableInactive: true, disabledIds })}
              value={form.catId || null}
              onChange={value => update('catId', value === null || value === '' ? '' : String(value))}
              disabled={busy}
              placeholder="选择类目（已停用的类目不可选）"
              searchPlaceholder="搜索类目"
              emptyText="未找到相关类目"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-column-type">字段类型</Label>
            <select
              id="data-element-column-type"
              className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
              value={form.columnType}
              onChange={e => update('columnType', e.target.value)}
            >
              <option value="">不指定</option>
              {dataElementColumnTypes.map(type => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>状态</Label>
            <div className="flex gap-4 text-sm">
              {(
                [
                  ['1', '启用'],
                  ['0', '停用']
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="data-element-status"
                    value={value}
                    checked={form.status === value}
                    onChange={() => update('status', value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>责任人</Label>
            <div className="flex items-center gap-2">
              <Input
                aria-label="已选责任人"
                value={
                  form.ownerName
                    ? `${form.ownerName}（${form.ownerUserId}）`
                    : element
                      ? `${element.ownerUserId}（未显示姓名）`
                      : form.ownerUserId
                }
                readOnly
                placeholder="可选"
              />
              <Button type="button" variant="outline" onClick={() => setChoosing(!choosing)}>
                选择
              </Button>
              {form.ownerUserId ? (
                <Button type="button" variant="ghost" onClick={() => update('ownerUserId', '')}>
                  清除
                </Button>
              ) : null}
            </div>
            {choosing && (
              <PersonPicker
                onSelect={person => {
                  update('ownerUserId', person.id)
                  update('ownerName', person.nickname || person.username)
                  setChoosing(false)
                }}
              />
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="data-element-standard-type">引用标准的类型</Label>
              <select
                id="data-element-standard-type"
                className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                value={form.standardType}
                onChange={e => {
                  update('standardType', e.target.value)
                  update('documentId', '')
                }}
              >
                <option value="">不引用标准</option>
                {(Object.keys(standardTypeLabels) as StandardType[]).map(value => (
                  <option key={value} value={value}>
                    {standardTypeLabels[value]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="data-element-standard">引用标准</Label>
              <select
                id="data-element-standard"
                className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                value={form.documentId}
                disabled={form.standardType === ''}
                onChange={e => update('documentId', e.target.value)}
              >
                <option value="">不引用</option>
                {(standardOptions.data?.list ?? []).map(item => (
                  <option key={item.id} value={item.id}>
                    {item.code} {item.name}
                  </option>
                ))}
              </select>
              {form.standardType !== '' && !canPickStandard ? (
                <p className="text-xs text-muted-foreground">没有查看标准的权限，只能保留或清除已有的引用</p>
              ) : null}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-description">描述</Label>
            <Textarea
              id="data-element-description"
              maxLength={512}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="data-element-remark">备注</Label>
            <Textarea
              id="data-element-remark"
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
