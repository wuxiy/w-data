import { useQuery } from '@tanstack/react-query'
import { Shapes } from 'lucide-react'

import { DetailField, DetailGrid } from '@/components/detail-field'
import { EntityDrawer } from '@/components/entity-drawer'
import { Badge } from '@/components/ui/badge'
import { usePermission } from '@/hooks/use-permission'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'
import {
  getBusinessCategory,
  listBusinessCategoryModels,
  modelTableTypeLabels,
  MODEL_STATUS_LABELS,
  type BusinessCategory
} from '@/lib/api/modeling'

function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—'
}

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function findById(nodes: readonly BusinessCategory[], id: string): BusinessCategory | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const hit = findById(node.children ?? [], id)
    if (hit) return hit
  }
  return null
}

export function BusinessCategoryDetail({
  categoryId,
  tree,
  onClose
}: {
  readonly categoryId: string
  /** The loaded tree, used to name the parent category without another request. */
  readonly tree: readonly BusinessCategory[]
  readonly onClose: () => void
}) {
  const { hasAnyPermission } = usePermission()
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)

  const query = useQuery({
    queryKey: ['modeling-business-category', categoryId],
    queryFn: ({ signal }) => getBusinessCategory(categoryId, signal)
  })
  const category = query.data

  const ownerQuery = useQuery({
    queryKey: ['modeling-business-category-owner', category?.ownerUserId ?? ''],
    queryFn: ({ signal }) =>
      category ? lookupPeople([category.ownerUserId], { handleForbiddenLocally: true, silent: true, signal }) : [],
    enabled: Boolean(category) && canReadDirectory,
    retry: false
  })
  const ownerName = ownerQuery.data?.[0]?.nickname || ownerQuery.data?.[0]?.username

  const parent = category && category.parentId !== '0' ? findById(tree, category.parentId) : null
  const models = useQuery({
    queryKey: ['modeling-business-category-models', categoryId],
    queryFn: ({ signal }) => listBusinessCategoryModels(categoryId, signal),
    enabled: Boolean(category)
  })

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="业务分类详情"
      icon={<Shapes />}
      badge={category ? category.name : undefined}
      description="基本信息与关联的数据分域"
      width={36}
    >
      <div className="min-h-0 flex-1 space-y-6 overflow-auto p-5">
        {query.isPending ? (
          <p className="text-sm text-muted-foreground">加载中…</p>
        ) : query.isError || !category ? (
          <button type="button" className="text-sm" onClick={() => void query.refetch()}>
            业务分类加载失败，点击重试
          </button>
        ) : (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-medium">基本信息</h3>
              <DetailGrid>
                <DetailField label="层级编码">{text(category.code)}</DetailField>
                <DetailField label="名称">{text(category.name)}</DetailField>
                <DetailField label="英文缩写">{text(category.engName)}</DetailField>
                <DetailField label="上级业务分类">
                  {category.parentId === '0' ? '无（一级业务分类）' : (parent?.name ?? category.parentId)}
                </DetailField>
                <DetailField label="负责人">{ownerName ?? text(category.ownerUserId)}</DetailField>
                <DetailField label="状态">{category.validFlag === '1' ? '启用' : '停用'}</DetailField>
                <DetailField label="排序">{category.sortOrder}</DetailField>
                <DetailField label="描述">{text(category.description)}</DetailField>
                <DetailField label="备注">{text(category.remark)}</DetailField>
                <DetailField label="创建人 / 时间">
                  {text(category.createBy)} · {formatTime(category.createTime)}
                </DetailField>
                <DetailField label="修改人 / 时间">
                  {text(category.updateBy)} · {formatTime(category.updateTime)}
                </DetailField>
              </DetailGrid>
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-medium">关联的数据分域</h3>
              {category.dataDomains.length === 0 ? (
                <p className="text-sm text-muted-foreground">未关联数据分域</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {category.dataDomains.map(domain => (
                    <Badge key={domain.id} variant="secondary">
                      {domain.name ?? domain.id}
                      {domain.engName ? `（${domain.engName}）` : ''}
                    </Badge>
                  ))}
                </div>
              )}
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-medium">名下模型</h3>
              {(models.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">没有模型归属这个业务分类（最多列出 200 条）</p>
              ) : (
                <div className="overflow-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="px-2 py-1.5 font-medium">模型编码</th>
                        <th className="px-2 py-1.5 font-medium">模型名称</th>
                        <th className="px-2 py-1.5 font-medium">表类型</th>
                        <th className="px-2 py-1.5 font-medium">发布状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(models.data ?? []).map(model => (
                        <tr key={model.id} className="border-b last:border-b-0">
                          <td className="px-2 py-1.5">{model.modelName}</td>
                          <td className="px-2 py-1.5">{model.modelComment}</td>
                          <td className="px-2 py-1.5">{modelTableTypeLabels[model.tableType]}</td>
                          <td className="px-2 py-1.5">{MODEL_STATUS_LABELS[model.status]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </EntityDrawer>
  )
}
