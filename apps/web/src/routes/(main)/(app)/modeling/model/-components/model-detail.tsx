import { useQuery } from '@tanstack/react-query'
import { Table2 } from 'lucide-react'

import { DetailField, DetailGrid } from '@/components/detail-field'
import { EntityDrawer } from '@/components/entity-drawer'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePermission } from '@/hooks/use-permission'
import { getModel, getStandard, MODEL_STATUS_LABELS, modelTableTypeLabels } from '@/lib/api/modeling'

import { ModelColumnTab } from './model-column-tab'

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—'
}

/** A logical model: its basic information and its columns. */
export function ModelDetail({ modelId, onClose }: { readonly modelId: string; readonly onClose: () => void }) {
  const { hasPermission } = usePermission()
  const canEdit = hasPermission('dp:model:modelcolumn:edit') || hasPermission('dp:model:modelcolumn:add')
  const query = useQuery({
    queryKey: ['modeling-model', modelId],
    queryFn: ({ signal }) => getModel(modelId, signal)
  })
  const model = query.data
  const standardQuery = useQuery({
    queryKey: ['modeling-standard', model?.documentId ?? ''],
    queryFn: ({ signal }) => getStandard(model?.documentId ?? '', signal),
    enabled: Boolean(model?.documentId) && hasPermission('dp:document:query'),
    retry: false
  })
  const application = model?.tableType === '4'

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="模型详情"
      icon={<Table2 />}
      badge={model ? `${model.modelName} ${model.modelComment}` : undefined}
      description={
        model ? `${modelTableTypeLabels[model.tableType]} · ${MODEL_STATUS_LABELS[model.status]}` : undefined
      }
      width={48}
    >
      {query.isPending ? (
        <p className="p-5 text-sm text-muted-foreground">加载中…</p>
      ) : query.isError || !model ? (
        <button type="button" className="p-5 text-sm" onClick={() => void query.refetch()}>
          模型加载失败，点击重试
        </button>
      ) : (
        <Tabs defaultValue="info" className="min-h-0 gap-0">
          <TabsList variant="line" className="w-full justify-start gap-4 px-5 *:data-[slot=tabs-trigger]:flex-none">
            <TabsTrigger value="info" className="after:hidden">
              基本信息
            </TabsTrigger>
            <TabsTrigger value="columns" className="after:hidden">
              模型字段
            </TabsTrigger>
          </TabsList>
          <TabsContent value="info" className="p-5">
            <DetailGrid>
              <DetailField label="模型编码">{text(model.modelName)}</DetailField>
              <DetailField label="模型名称">{text(model.modelComment)}</DetailField>
              <DetailField label="表类型">{modelTableTypeLabels[model.tableType]}</DetailField>
              <DetailField label="发布状态">{MODEL_STATUS_LABELS[model.status]}</DetailField>
              <DetailField label="类目">{text(model.categoryName ?? model.catCode)}</DetailField>
              {application ? (
                <DetailField label="主题域">
                  {text(model.themeDomainName)}
                  {model.themeDomainCode ? `（${model.themeDomainCode}）` : ''}
                </DetailField>
              ) : (
                <>
                  <DetailField label="数仓分层">{text(model.dataLayerName)}</DetailField>
                  <DetailField label="数据分域">{text(model.dataDomainName)}</DetailField>
                  <DetailField label="业务分类">
                    {text(model.businessCategoryName)}
                    {model.businessCategoryCode ? `（${model.businessCategoryCode}）` : ''}
                  </DetailField>
                </>
              )}
              <DetailField label="引用标准">
                {standardQuery.data ? `${standardQuery.data.code} ${standardQuery.data.name}` : text(model.documentId)}
              </DetailField>
              <DetailField label="联系人">{text(model.contact)}</DetailField>
              <DetailField label="联系电话">{text(model.contactNumber)}</DetailField>
              <DetailField label="描述">{text(model.description)}</DetailField>
              <DetailField label="备注">{text(model.remark)}</DetailField>
              <DetailField label="创建人 / 时间">
                {text(model.createBy)} · {formatTime(model.createTime)}
              </DetailField>
              <DetailField label="修改人 / 时间">
                {text(model.updateBy)} · {formatTime(model.updateTime)}
              </DetailField>
            </DetailGrid>
          </TabsContent>
          <TabsContent value="columns" className="p-5">
            <ModelColumnTab modelId={model.id} canEdit={canEdit} />
          </TabsContent>
        </Tabs>
      )}
    </EntityDrawer>
  )
}
