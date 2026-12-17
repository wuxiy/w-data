import { useQuery } from '@tanstack/react-query'
import { BookOpen } from 'lucide-react'

import { DetailField, DetailGrid } from '@/components/detail-field'
import { EntityDrawer } from '@/components/entity-drawer'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  dataElementTypeLabels,
  getStandard,
  listStandardElements,
  listStandardModels,
  MODEL_STATUS_LABELS,
  modelTableTypeLabels,
  standardStatusLabels,
  standardTypeLabels
} from '@/lib/api/modeling'

function text(value: string | null | undefined) {
  return value === null || value === undefined || value === '' ? '—' : value
}

function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : '—'
}

/** A registered standard with the data elements that refer to it. */
export function StandardDetail({ standardId, onClose }: { readonly standardId: string; readonly onClose: () => void }) {
  const query = useQuery({
    queryKey: ['modeling-standard', standardId],
    queryFn: ({ signal }) => getStandard(standardId, signal)
  })
  const elements = useQuery({
    queryKey: ['modeling-standard-elements', standardId],
    queryFn: ({ signal }) => listStandardElements(standardId, signal)
  })
  const standard = query.data
  const models = useQuery({
    queryKey: ['modeling-standard-models', standardId],
    queryFn: ({ signal }) => listStandardModels(standardId, signal)
  })

  return (
    <EntityDrawer
      open
      onClose={onClose}
      title="标准详情"
      icon={<BookOpen />}
      badge={standard ? `${standard.code} ${standard.name}` : undefined}
      description={
        standard ? `${standardTypeLabels[standard.type]} · ${standardStatusLabels[standard.status]}` : undefined
      }
      width={44}
    >
      {query.isPending ? (
        <p className="p-5 text-sm text-muted-foreground">加载中…</p>
      ) : query.isError || !standard ? (
        <button type="button" className="p-5 text-sm" onClick={() => void query.refetch()}>
          标准加载失败，点击重试
        </button>
      ) : (
        <div className="flex flex-col gap-6 overflow-auto p-5">
          <section>
            <h3 className="mb-3 text-sm font-medium">基本信息</h3>
            <DetailGrid>
              <DetailField label="标准编码">{text(standard.code)}</DetailField>
              <DetailField label="标准名称">{text(standard.name)}</DetailField>
              <DetailField label="标准类型">{standardTypeLabels[standard.type]}</DetailField>
              <DetailField label="标准状态">{standardStatusLabels[standard.status]}</DetailField>
              <DetailField label="标准分类">{text(standard.categoryName ?? standard.catCode)}</DetailField>
              <DetailField label="发布机构">{text(standard.issuingAgency)}</DetailField>
              <DetailField label="版本">{text(standard.version)}</DetailField>
              <DetailField label="文件">
                {standard.fileUrl ? (
                  <a
                    href={standard.fileUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-primary underline"
                  >
                    {standard.fileName || standard.fileUrl}
                  </a>
                ) : (
                  text(standard.fileName)
                )}
              </DetailField>
              <DetailField label="发布日期">{text(standard.releaseDate)}</DetailField>
              <DetailField label="实施日期">{text(standard.implementationDate)}</DetailField>
              <DetailField label="废止日期">{text(standard.abolitionDate)}</DetailField>
              <DetailField label="描述">{text(standard.description)}</DetailField>
              <DetailField label="备注">{text(standard.remark)}</DetailField>
              <DetailField label="登记人 / 时间">
                {text(standard.createBy)} · {formatTime(standard.createTime)}
              </DetailField>
            </DetailGrid>
          </section>
          <section>
            <h3 className="mb-3 text-sm font-medium">引用该标准的数据元</h3>
            <div className="overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>名称</TableHead>
                    <TableHead>英文名称</TableHead>
                    <TableHead>类型</TableHead>
                    <TableHead>状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(elements.data ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-14 text-center text-sm text-muted-foreground">
                        暂无数据元引用该标准（最多列出 200 条）
                      </TableCell>
                    </TableRow>
                  ) : (
                    (elements.data ?? []).map(item => (
                      <TableRow key={item.id}>
                        <TableCell>{item.name}</TableCell>
                        <TableCell>{text(item.engName)}</TableCell>
                        <TableCell>{dataElementTypeLabels[item.type]}</TableCell>
                        <TableCell>{item.status === '1' ? '启用' : '停用'}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
          <section>
            <h3 className="mb-3 text-sm font-medium">引用该标准的模型</h3>
            <div className="overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>模型编码</TableHead>
                    <TableHead>模型名称</TableHead>
                    <TableHead>表类型</TableHead>
                    <TableHead>发布状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(models.data ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-14 text-center text-sm text-muted-foreground">
                        暂无模型引用该标准（最多列出 200 条）
                      </TableCell>
                    </TableRow>
                  ) : (
                    (models.data ?? []).map(model => (
                      <TableRow key={model.id}>
                        <TableCell>{model.modelName}</TableCell>
                        <TableCell>{text(model.modelComment)}</TableCell>
                        <TableCell>{modelTableTypeLabels[model.tableType]}</TableCell>
                        <TableCell>{MODEL_STATUS_LABELS[model.status]}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        </div>
      )}
    </EntityDrawer>
  )
}
