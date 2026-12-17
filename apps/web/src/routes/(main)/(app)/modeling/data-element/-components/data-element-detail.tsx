import { useQuery } from '@tanstack/react-query'
import { BookOpen } from 'lucide-react'

import { DetailField, DetailGrid } from '@/components/detail-field'
import { EntityDrawer } from '@/components/entity-drawer'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePermission } from '@/hooks/use-permission'
import { dataElementTypeLabels, getDataElement, getStandard } from '@/lib/api/modeling'
import { DIRECTORY_PERMISSIONS, lookupPeople } from '@/lib/api/project'

import { AssetRelTab } from './asset-rel-tab'
import { CodeDictTab } from './code-dict-tab'
import { CodeMapTab } from './code-map-tab'
import { RuleRelTab } from './rule-rel-tab'

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—'
}

const TABS = [
  { value: 'info', label: '基本信息' },
  { value: 'rules', label: '规则关联' },
  { value: 'assets', label: '资产关联' },
  { value: 'codes', label: '代码字典' },
  { value: 'maps', label: '代码映射' }
] as const

/** The data element (or code table) with the tabs a code table carries on top of its basic information. */
export function DataElementDetail({
  elementId,
  onClose
}: {
  readonly elementId: string
  readonly onClose: () => void
}) {
  const { hasPermission, hasAnyPermission } = usePermission()
  const canEdit = hasPermission('dp:dataElem:edit')
  const canReadDirectory = hasAnyPermission(DIRECTORY_PERMISSIONS)
  const query = useQuery({
    queryKey: ['modeling-data-element', elementId],
    queryFn: ({ signal }) => getDataElement(elementId, signal)
  })
  const element = query.data
  const ownerQuery = useQuery({
    queryKey: ['modeling-data-element-owner', element?.ownerUserId ?? ''],
    queryFn: ({ signal }) =>
      lookupPeople([element?.ownerUserId ?? ''], { handleForbiddenLocally: true, silent: true, signal }),
    enabled: Boolean(element?.ownerUserId) && canReadDirectory,
    retry: false
  })
  const ownerName = ownerQuery.data?.[0]?.nickname || ownerQuery.data?.[0]?.username
  const standardQuery = useQuery({
    queryKey: ['modeling-standard', element?.documentId ?? ''],
    queryFn: ({ signal }) => getStandard(element?.documentId ?? '', signal),
    enabled: Boolean(element?.documentId) && hasPermission('dp:document:query'),
    retry: false
  })
  const standardLabel = standardQuery.data ? `${standardQuery.data.code} ${standardQuery.data.name}` : null
  const isCodeTable = element?.type === '2'

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="数据元详情"
      icon={<BookOpen />}
      badge={element ? `${element.name}（${dataElementTypeLabels[element.type]}）` : undefined}
      description="基本信息、规则关联与资产关联；代码表另有代码字典与代码映射"
      width={48}
    >
      {query.isPending ? (
        <p className="p-5 text-sm text-muted-foreground">加载中…</p>
      ) : query.isError || !element ? (
        <button type="button" className="p-5 text-sm" onClick={() => void query.refetch()}>
          数据元加载失败，点击重试
        </button>
      ) : (
        <Tabs defaultValue="info" className="min-h-0 gap-0">
          <TabsList variant="line" className="w-full justify-start gap-4 px-5 *:data-[slot=tabs-trigger]:flex-none">
            {TABS.filter(tab => !['codes', 'maps'].includes(tab.value) || isCodeTable).map(tab => (
              <TabsTrigger key={tab.value} value={tab.value} className="gap-2 after:hidden">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="info" className="p-5">
            <DetailGrid>
              <DetailField label="名称">{text(element.name)}</DetailField>
              <DetailField label="英文名称">{text(element.engName)}</DetailField>
              <DetailField label="类型">{dataElementTypeLabels[element.type]}</DetailField>
              <DetailField label="类目">{text(element.categoryName ?? element.catCode)}</DetailField>
              <DetailField label="字段类型">{text(element.columnType)}</DetailField>
              <DetailField label="状态">{element.status === '1' ? '启用' : '停用'}</DetailField>
              <DetailField label="责任人">{ownerName ?? text(element.ownerUserId)}</DetailField>
              <DetailField label="引用标准">{standardLabel ?? text(element.documentId)}</DetailField>
              <DetailField label="描述">{text(element.description)}</DetailField>
              <DetailField label="备注">{text(element.remark)}</DetailField>
              <DetailField label="创建人 / 时间">
                {text(element.createBy)} · {formatTime(element.createTime)}
              </DetailField>
              <DetailField label="修改人 / 时间">
                {text(element.updateBy)} · {formatTime(element.updateTime)}
              </DetailField>
            </DetailGrid>
          </TabsContent>
          <TabsContent value="rules" className="p-5">
            <RuleRelTab elementId={element.id} canEdit={canEdit} />
          </TabsContent>
          <TabsContent value="assets" className="p-5">
            <AssetRelTab elementId={element.id} canEdit={canEdit} />
          </TabsContent>
          {isCodeTable ? (
            <>
              <TabsContent value="codes" className="p-5">
                <CodeDictTab elementId={element.id} canEdit={canEdit} />
              </TabsContent>
              <TabsContent value="maps" className="p-5">
                <CodeMapTab elementId={element.id} canEdit={canEdit} />
              </TabsContent>
            </>
          ) : null}
        </Tabs>
      )}
    </EntityDrawer>
  )
}
