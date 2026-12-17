import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'

import {
  findCategory,
  findCategoryIdByCode,
  toCategoryNodes
} from '@/routes/(main)/(app)/modeling/-components/category-tree'
import { EntityDrawer } from '@/components/entity-drawer'
import { ParentTreeSelect } from '@/components/parent-tree-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import {
  createStandard,
  standardStatusLabels,
  standardTypeLabels,
  updateStandard,
  type Category,
  type Standard,
  type StandardInput,
  type StandardStatus,
  type StandardType
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  code: string
  name: string
  type: StandardType
  status: StandardStatus
  catId: string
  issuingAgency: string
  version: string
  releaseDate: string
  implementationDate: string
  abolitionDate: string
  fileUrl: string
  fileName: string
  description: string
  remark: string
}

const FIELD_CLASS = 'h-9 w-full rounded-lg border bg-background px-2 text-sm'

/** An empty optional field is sent as null. */
function optional(value: string) {
  return value.trim() || null
}

function initialForm(standard: Standard | null, categories: readonly Category[]): FormState {
  return {
    code: standard?.code ?? '',
    name: standard?.name ?? '',
    type: standard?.type ?? '1',
    status: standard?.status ?? '3',
    catId: findCategoryIdByCode(categories, standard?.catCode ?? null) ?? '',
    issuingAgency: standard?.issuingAgency ?? '',
    version: standard?.version ?? '',
    releaseDate: standard?.releaseDate ?? '',
    implementationDate: standard?.implementationDate ?? '',
    abolitionDate: standard?.abolitionDate ?? '',
    fileUrl: standard?.fileUrl ?? '',
    fileName: standard?.fileName ?? '',
    description: standard?.description ?? '',
    remark: standard?.remark ?? ''
  }
}

function payloadOf(form: FormState, categories: readonly Category[]): StandardInput {
  return {
    code: form.code.trim(),
    name: form.name.trim(),
    type: form.type,
    status: form.status,
    catCode: findCategory(categories, form.catId)?.code ?? null,
    issuingAgency: optional(form.issuingAgency),
    version: optional(form.version),
    releaseDate: optional(form.releaseDate),
    implementationDate: optional(form.implementationDate),
    abolitionDate: optional(form.abolitionDate),
    fileUrl: optional(form.fileUrl),
    fileName: optional(form.fileName),
    description: optional(form.description),
    remark: optional(form.remark)
  }
}

export function StandardForm({
  standard,
  categories,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly standard: Standard | null
  readonly categories: readonly Category[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(standard, categories))
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const valid = Boolean(form.code.trim() && form.name.trim())

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload = payloadOf(form, categories)
    try {
      if (standard) await updateStandard(standard.id, payload)
      else await createStandard(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-standards'] })
      toast.add({ title: standard ? '标准已更新' : '标准已登记', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存标准失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={standard ? '编辑标准' : '登记标准'}
      description="编码在租户内唯一，保存时转为大写；日期格式为 YYYY-MM-DD"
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
            <Label htmlFor="standard-code">标准编码 *</Label>
            <Input
              id="standard-code"
              required
              maxLength={128}
              value={form.code}
              onChange={e => update('code', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-name">标准名称 *</Label>
            <Input
              id="standard-name"
              required
              maxLength={128}
              value={form.name}
              onChange={e => update('name', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-type">标准类型 *</Label>
            <select
              id="standard-type"
              required
              className={FIELD_CLASS}
              value={form.type}
              onChange={e => update('type', e.target.value as StandardType)}
            >
              {(Object.keys(standardTypeLabels) as StandardType[]).map(value => (
                <option key={value} value={value}>
                  {standardTypeLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-status">标准状态 *</Label>
            <select
              id="standard-status"
              required
              className={FIELD_CLASS}
              value={form.status}
              onChange={e => update('status', e.target.value as StandardStatus)}
            >
              {(Object.keys(standardStatusLabels) as StandardStatus[]).map(value => (
                <option key={value} value={value}>
                  {standardStatusLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-category">标准分类</Label>
            <ParentTreeSelect
              id="standard-category"
              data={[...categories] as Category[]}
              currentId={null}
              toNodeData={(nodes, disabledIds) => toCategoryNodes(nodes, { disableInactive: true, disabledIds })}
              value={form.catId || null}
              onChange={value => update('catId', value === null || value === '' ? '' : String(value))}
              disabled={busy}
              placeholder="选择类目"
              searchPlaceholder="搜索类目"
              emptyText="未找到相关类目"
              allOptionLabel="不设置分类"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-agency">发布机构</Label>
            <Input
              id="standard-agency"
              maxLength={128}
              value={form.issuingAgency}
              onChange={e => update('issuingAgency', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-version">版本</Label>
            <Input
              id="standard-version"
              maxLength={128}
              value={form.version}
              onChange={e => update('version', e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="standard-release-date">发布日期</Label>
              <Input
                id="standard-release-date"
                type="date"
                value={form.releaseDate}
                onChange={e => update('releaseDate', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="standard-implementation-date">实施日期</Label>
              <Input
                id="standard-implementation-date"
                type="date"
                value={form.implementationDate}
                onChange={e => update('implementationDate', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="standard-abolition-date">废止日期</Label>
              <Input
                id="standard-abolition-date"
                type="date"
                value={form.abolitionDate}
                onChange={e => update('abolitionDate', e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-file-name">文件名称</Label>
            <Input
              id="standard-file-name"
              maxLength={256}
              value={form.fileName}
              onChange={e => update('fileName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-file-url">文件地址</Label>
            <Input
              id="standard-file-url"
              type="url"
              maxLength={512}
              placeholder="https://…"
              value={form.fileUrl}
              onChange={e => update('fileUrl', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-description">描述</Label>
            <Textarea
              id="standard-description"
              maxLength={512}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="standard-remark">备注</Label>
            <Textarea
              id="standard-remark"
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
