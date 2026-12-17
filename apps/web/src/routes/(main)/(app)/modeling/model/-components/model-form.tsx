import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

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
import { usePermission } from '@/hooks/use-permission'
import {
  createModel,
  getBusinessCategoryTree,
  getLayerTree,
  getStandard,
  getThemeDomainTree,
  listDataDomains,
  listStandards,
  modelTableTypeLabels,
  standardTypeLabels,
  updateModel,
  type BusinessCategory,
  type Category,
  type Model,
  type ModelInput,
  type ModelTableType,
  type StandardType,
  type ThemeDomain
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  modelName: string
  modelComment: string
  catId: string
  tableType: ModelTableType
  validFlag: '0' | '1'
  dataLayerId: string
  dataDomainId: string
  businessCategoryId: string
  themeDomainId: string
  contact: string
  contactNumber: string
  standardType: string
  documentId: string
  description: string
  remark: string
}

const FIELD_CLASS = 'h-9 w-full rounded-lg border bg-background px-2 text-sm'
/** Enough options for a personal research platform; the lists are ordered by code or creation time. */
const OPTION_PAGES = 100
const APPLICATION_TABLE: ModelTableType = '4'

function optional(value: string) {
  return value.trim() || null
}

function flattenCategories(nodes: readonly BusinessCategory[], out: BusinessCategory[] = []): BusinessCategory[] {
  for (const node of nodes) {
    out.push(node)
    flattenCategories(node.children ?? [], out)
  }
  return out
}

function flattenThemes(nodes: readonly ThemeDomain[], out: ThemeDomain[] = []): ThemeDomain[] {
  for (const node of nodes) {
    out.push(node)
    flattenThemes(node.children ?? [], out)
  }
  return out
}

function initialForm(model: Model | null, categories: readonly Category[]): FormState {
  return {
    modelName: model?.modelName ?? '',
    modelComment: model?.modelComment ?? '',
    catId: findCategoryIdByCode(categories, model?.catCode ?? null) ?? '',
    tableType: model?.tableType ?? '1',
    validFlag: model?.validFlag ?? '1',
    dataLayerId: model?.dataLayerId ?? '',
    dataDomainId: model?.dataDomainId ?? '',
    businessCategoryId: model?.businessCategoryId ?? '',
    themeDomainId: model?.themeDomainId ?? '',
    contact: model?.contact ?? '',
    contactNumber: model?.contactNumber ?? '',
    standardType: '',
    documentId: model?.documentId ?? '',
    description: model?.description ?? '',
    remark: model?.remark ?? ''
  }
}

export function ModelForm({
  model,
  categories,
  onClose
}: {
  /** The record being edited, or null when creating. */
  readonly model: Model | null
  readonly categories: readonly Category[]
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(model, categories))
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canPickStandard = hasPermission('dp:document:list')
  const application = form.tableType === APPLICATION_TABLE

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  const layersQuery = useQuery({ queryKey: ['modeling-layer-tree'], queryFn: ({ signal }) => getLayerTree(signal) })
  const domainsQuery = useQuery({
    queryKey: ['modeling-data-domains', 'options'],
    queryFn: ({ signal }) => listDataDomains({ page: 1, size: OPTION_PAGES, sort: 'id,asc' }, signal)
  })
  const businessQuery = useQuery({
    queryKey: ['modeling-business-categories'],
    queryFn: ({ signal }) => getBusinessCategoryTree(signal)
  })
  const themesQuery = useQuery({
    queryKey: ['modeling-theme-domains'],
    queryFn: ({ signal }) => getThemeDomainTree(signal)
  })
  // A model that already refers to a standard opens with that standard's kind selected.
  const referenced = useQuery({
    queryKey: ['modeling-standard', model?.documentId ?? ''],
    queryFn: ({ signal }) => getStandard(model?.documentId ?? '', signal),
    enabled: Boolean(model?.documentId) && form.standardType === '',
    retry: false
  })

  // The kind shown in the select: the user's choice, else the kind of the standard already referred to.
  const standardType = form.standardType !== '' ? form.standardType : (referenced.data?.type ?? '')
  const standardsQuery = useQuery({
    queryKey: ['modeling-standards', 'options', standardType],
    queryFn: ({ signal }) =>
      listStandards({ page: 1, size: OPTION_PAGES, type: standardType as StandardType, sort: 'code,asc' }, signal),
    enabled: standardType !== '' && canPickStandard,
    retry: false
  })

  // A disabled row stays selectable only when the model already sits on it.
  const currentId = (value: string | null | undefined) => value ?? ''
  const layerOptions = (layersQuery.data ?? []).flatMap(group => group.layers)
  const domainOptions = (domainsQuery.data?.list ?? []).filter(
    item => item.validFlag === '1' || item.id === currentId(model?.dataDomainId)
  )
  const businessOptions = flattenCategories(businessQuery.data ?? []).filter(
    item => item.validFlag === '1' || item.id === currentId(model?.businessCategoryId)
  )
  const themeOptions = flattenThemes(themesQuery.data ?? []).filter(
    item => item.validFlag === '1' || item.id === currentId(model?.themeDomainId)
  )

  const placed = application
    ? form.themeDomainId !== ''
    : form.dataLayerId !== '' && form.dataDomainId !== '' && form.businessCategoryId !== ''
  const valid = Boolean(form.modelName.trim() && form.modelComment.trim() && form.catId && placed)

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: ModelInput = {
      modelName: form.modelName.trim(),
      modelComment: form.modelComment.trim(),
      catCode: findCategory(categories, form.catId)?.code ?? '',
      tableType: form.tableType,
      validFlag: form.validFlag,
      contact: optional(form.contact),
      contactNumber: optional(form.contactNumber),
      documentId: form.documentId || null,
      remark: optional(form.remark),
      description: optional(form.description),
      dataLayerId: application ? null : form.dataLayerId || null,
      dataDomainId: application ? null : form.dataDomainId || null,
      businessCategoryId: application ? null : form.businessCategoryId || null,
      themeDomainId: application ? form.themeDomainId || null : null
    }
    try {
      if (model) await updateModel(model.id, payload)
      else await createModel(payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-models'] })
      toast.add({ title: model ? '模型已更新' : '模型已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存模型失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title={model ? '编辑模型' : '新增模型'}
      description="模型编码就是将来物化的表名；表类型决定模型归属哪里，创建后不可修改"
      width={40}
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
            <Label htmlFor="model-table-type">表类型 *</Label>
            <select
              id="model-table-type"
              required
              disabled={model !== null}
              className={FIELD_CLASS}
              value={form.tableType}
              onChange={e => update('tableType', e.target.value as ModelTableType)}
            >
              {(Object.keys(modelTableTypeLabels) as ModelTableType[]).map(value => (
                <option key={value} value={value}>
                  {modelTableTypeLabels[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="model-name">模型编码 *</Label>
            <Input
              id="model-name"
              required
              maxLength={256}
              placeholder="如 dwd_trade_order"
              value={form.modelName}
              onChange={e => update('modelName', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="model-comment">模型名称 *</Label>
            <Input
              id="model-comment"
              required
              maxLength={2000}
              value={form.modelComment}
              onChange={e => update('modelComment', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="model-category">类目 *</Label>
            <ParentTreeSelect
              id="model-category"
              data={[...categories] as Category[]}
              currentId={null}
              toNodeData={(nodes, disabledIds) => toCategoryNodes(nodes, { disableInactive: true, disabledIds })}
              value={form.catId || null}
              onChange={value => update('catId', value === null || value === '' ? '' : String(value))}
              disabled={busy}
              placeholder="选择类目"
              searchPlaceholder="搜索类目"
              emptyText="未找到相关类目"
            />
          </div>
          {application ? (
            <div className="space-y-2">
              <Label htmlFor="model-theme-domain">主题域 *</Label>
              <select
                id="model-theme-domain"
                required
                className={FIELD_CLASS}
                value={form.themeDomainId}
                onChange={e => update('themeDomainId', e.target.value)}
              >
                <option value="">请选择</option>
                {themeOptions.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}（{item.code}）
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="model-data-layer">数仓分层 *</Label>
                <select
                  id="model-data-layer"
                  required
                  className={FIELD_CLASS}
                  value={form.dataLayerId}
                  onChange={e => update('dataLayerId', e.target.value)}
                >
                  <option value="">请选择</option>
                  {layerOptions
                    .filter(item => item.validFlag === '1' || item.id === currentId(model?.dataLayerId))
                    .map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="model-data-domain">数据分域 *</Label>
                <select
                  id="model-data-domain"
                  required
                  className={FIELD_CLASS}
                  value={form.dataDomainId}
                  onChange={e => update('dataDomainId', e.target.value)}
                >
                  <option value="">请选择</option>
                  {domainOptions.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="model-business-category">业务分类 *</Label>
                <select
                  id="model-business-category"
                  required
                  className={FIELD_CLASS}
                  value={form.businessCategoryId}
                  onChange={e => update('businessCategoryId', e.target.value)}
                >
                  <option value="">请选择</option>
                  {businessOptions.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="model-contact">联系人</Label>
              <Input
                id="model-contact"
                maxLength={32}
                value={form.contact}
                onChange={e => update('contact', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="model-contact-number">联系电话</Label>
              <Input
                id="model-contact-number"
                maxLength={32}
                value={form.contactNumber}
                onChange={e => update('contactNumber', e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="model-standard-type">引用标准的类型</Label>
              <select
                id="model-standard-type"
                className={FIELD_CLASS}
                value={standardType}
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
              <Label htmlFor="model-standard">引用标准</Label>
              <select
                id="model-standard"
                className={FIELD_CLASS}
                value={form.documentId}
                disabled={standardType === ''}
                onChange={e => update('documentId', e.target.value)}
              >
                <option value="">不引用</option>
                {(standardsQuery.data?.list ?? []).map(item => (
                  <option key={item.id} value={item.id}>
                    {item.code} {item.name}
                  </option>
                ))}
              </select>
            </div>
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
                    name="model-valid-flag"
                    value={value}
                    checked={form.validFlag === value}
                    onChange={() => update('validFlag', value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="model-description">描述</Label>
            <Textarea
              id="model-description"
              maxLength={512}
              value={form.description}
              onChange={e => update('description', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="model-remark">备注</Label>
            <Textarea
              id="model-remark"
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
