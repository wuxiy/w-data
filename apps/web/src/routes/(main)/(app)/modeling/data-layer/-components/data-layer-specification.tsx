import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
import { PersonPicker } from '@/components/person-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { QueryState } from '@/components/query-state'
import {
  getDataLayerSpecification,
  updateDataLayerSpecification,
  type DataLayer,
  type DataLayerSpecificationInput
} from '@/lib/api/modeling'
import { reportError } from '@/lib/http'

type FormState = {
  prefixName: string
  businessEngName: string
  ownerUserId: string
  ownerName: string
  ownerPhone: string
  status: '0' | '1'
  description: string
}

const EMPTY: FormState = {
  prefixName: '',
  businessEngName: '',
  ownerUserId: '',
  ownerName: '',
  ownerPhone: '',
  status: '1',
  description: ''
}

export function DataLayerSpecification({
  layer,
  canEdit,
  onClose
}: {
  readonly layer: DataLayer
  readonly canEdit: boolean
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState<FormState>(EMPTY)
  const [choosing, setChoosing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()

  // Opening, closing, updating and reopening must always show the stored row, never stale cache.
  const query = useQuery({
    queryKey: ['modeling-data-layer-specification', layer.id],
    queryFn: ({ signal }) => getDataLayerSpecification(layer.id, signal),
    refetchOnMount: 'always'
  })

  React.useEffect(() => {
    const spec = query.data
    if (spec) {
      setForm({
        prefixName: spec.prefixName,
        businessEngName: spec.businessEngName,
        ownerUserId: spec.ownerUserId,
        ownerName: '',
        ownerPhone: '',
        status: spec.status,
        description: spec.description ?? ''
      })
    }
  }, [query.data])

  const loaded = query.data !== undefined
  const valid = Boolean(form.prefixName.trim() && form.businessEngName.trim() && form.ownerUserId)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    const payload: DataLayerSpecificationInput = {
      prefixName: form.prefixName.trim(),
      businessEngName: form.businessEngName.trim(),
      ownerUserId: form.ownerUserId,
      status: form.status,
      description: form.description.trim() || null
    }
    try {
      await updateDataLayerSpecification(layer.id, payload)
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-layers'] })
      void queryClient.invalidateQueries({ queryKey: ['modeling-data-layer-specification', layer.id] })
      toast.add({ title: '分层规范已保存', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存分层规范失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="分层规范"
      badge={layer.name}
      description="该分层的建表命名规范；由新增分层时带出的默认规范维护"
      width={36}
      closeDisabled={busy}
    >
      {query.isPending ? (
        <div className="flex-1 space-y-4 p-5">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-9 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <QueryState state="error" title="分层规范加载失败" onRetry={() => void query.refetch()} />
      ) : (
        <form
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          onSubmit={event => {
            event.preventDefault()
            void submit()
          }}
        >
          <fieldset disabled={busy || !canEdit} className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
            <div className="space-y-2">
              <Label htmlFor="layer-spec-prefix">表前缀 *</Label>
              <Input
                id="layer-spec-prefix"
                required
                maxLength={32}
                placeholder="新建规范后填写"
                value={form.prefixName}
                onChange={e => update('prefixName', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="layer-spec-business">业务大类英文缩写 *</Label>
              <Input
                id="layer-spec-business"
                required
                maxLength={32}
                placeholder="新建规范后填写"
                value={form.businessEngName}
                onChange={e => update('businessEngName', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>负责人 *</Label>
              <div className="flex items-center gap-2">
                <Input
                  aria-label="规范负责人"
                  value={
                    form.ownerName
                      ? `${form.ownerName}（${form.ownerUserId}）`
                      : loaded
                        ? `${form.ownerUserId}（未显示姓名）`
                        : ''
                  }
                  readOnly
                  placeholder="请选择负责人"
                />
                {canEdit ? (
                  <Button type="button" variant="outline" onClick={() => setChoosing(!choosing)}>
                    选择
                  </Button>
                ) : null}
              </div>
              {choosing && canEdit && (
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
              <Label htmlFor="layer-spec-status">启停</Label>
              <select
                id="layer-spec-status"
                className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                value={form.status}
                onChange={e => update('status', e.target.value as '0' | '1')}
              >
                <option value="1">开启</option>
                <option value="0">关闭</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="layer-spec-description">描述</Label>
              <Textarea
                id="layer-spec-description"
                maxLength={1024}
                value={form.description}
                onChange={e => update('description', e.target.value)}
              />
            </div>
            {!canEdit ? <p className="text-sm text-muted-foreground">没有修改分层规范的权限，内容只读。</p> : null}
          </fieldset>
          {canEdit ? (
            <div className="flex justify-end gap-2 border-t p-4">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                取消
              </Button>
              <Button type="submit" disabled={!valid || busy}>
                {busy ? '保存中…' : '确定'}
              </Button>
            </div>
          ) : null}
        </form>
      )}
    </EntityDrawer>
  )
}
