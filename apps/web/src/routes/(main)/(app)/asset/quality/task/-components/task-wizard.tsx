import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { EntityDrawer } from '@/components/entity-drawer'
import { toast } from '@/components/ui/toast'
import { PersonPicker } from '@/components/person-picker'
import {
  createQualityTask,
  listQualityColumns,
  listQualityDiscoverables,
  qualityRuleTypes,
  updateQualityTask,
  type QualityEvaluateInput,
  type QualityEvaluateRow,
  type QualityTaskDetail,
  type QualityTaskInput
} from '@/lib/api/quality'
import { getCategoryTree } from '@/lib/api/modeling'
import { listDataSourceSchemas, listDataSourceTables } from '@/lib/api/datasource'
import { reportError } from '@/lib/http'

import { defaultRule, timeOrderColumns } from '@/lib/quality-rule-form'

import { RuleConfigFields } from './rule-config'

type ObjectDraft = { name: string; datasourceId: string; tableName: string }

type EvaluateDraft = {
  objectName: string
  name: string
  ruleCode: string
  ruleName: string
  ruleType: string
  columns: string[]
  rule: Record<string, unknown>
  whereClause: string
  ruleDescription: string
}

const STEP_TITLES = ['基本信息与稽查对象', '评测规则'] as const

function emptyObject(): ObjectDraft {
  return { name: '', datasourceId: '', tableName: '' }
}

function emptyEvaluate(): EvaluateDraft {
  return {
    objectName: '',
    name: '',
    ruleCode: '',
    ruleName: '',
    ruleType: qualityRuleTypes[0].key,
    columns: [],
    rule: defaultRule(qualityRuleTypes[0].key),
    whereClause: '',
    ruleDescription: ''
  }
}

function toDraft(detail: QualityTaskDetail) {
  return {
    taskName: detail.task.taskName,
    catCode: detail.task.catCode,
    contactId: detail.task.contactId,
    contactLabel: null as string | null,
    description: detail.task.description ?? '',
    objects: detail.objects.map(object => ({
      name: object.name,
      datasourceId: object.datasourceId,
      tableName: object.tableName
    })),
    evaluates: detail.evaluates.map(toEvaluateDraft)
  }
}

function toEvaluateDraft(row: QualityEvaluateRow): EvaluateDraft {
  return {
    objectName: row.objectName ?? '',
    name: row.name,
    ruleCode: row.ruleCode,
    ruleName: row.ruleName,
    ruleType: row.ruleType,
    columns: row.columns,
    rule: row.rule,
    whereClause: row.whereClause ?? '',
    ruleDescription: row.ruleDescription ?? ''
  }
}

/** A labelled form field; every input carries an explicit label for the browser suite. */
function Field(props: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-muted-foreground">{props.label}</span>
      {props.children}
    </label>
  )
}

const SELECT_CLASS = 'w-full rounded-md border border-control-border bg-transparent px-2 py-1.5 text-sm'

/**
 * The new/edit wizard in two steps: 基本信息 and 稽查对象 together, then 评测规则. The whole task
 * is saved at once; the server decides every refusal before it writes.
 */
export function QualityTaskWizard(props: {
  readonly projectId: string
  readonly detail: QualityTaskDetail | null
  readonly assetId?: string | null
  readonly onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [step, setStep] = React.useState(0)
  const [taskName, setTaskName] = React.useState(props.detail?.task.taskName ?? '')
  const [catCode, setCatCode] = React.useState(props.detail?.task.catCode ?? '')
  const [contact, setContact] = React.useState<{ id: string; label: string } | null>(
    props.detail?.task.contactId ? { id: props.detail.task.contactId, label: props.detail.task.contactId } : null
  )
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [description, setDescription] = React.useState(props.detail?.task.description ?? '')
  const [objects, setObjects] = React.useState<ObjectDraft[]>(() =>
    props.detail ? toDraft(props.detail).objects : [emptyObject()]
  )
  const [evaluates, setEvaluates] = React.useState<EvaluateDraft[]>(() =>
    props.detail ? toDraft(props.detail).evaluates : []
  )

  const discoverables = useQuery({
    queryKey: ['quality-discoverables', props.projectId],
    queryFn: ({ signal }) => listQualityDiscoverables(props.projectId, signal)
  })
  const categories = useQuery({
    queryKey: ['quality-categories'],
    queryFn: ({ signal }) =>
      getCategoryTree(signal).then(function flatten(
        items: { code: string; name: string; children: unknown[] }[]
      ): { code: string; name: string }[] {
        return items.flatMap(item => [
          { code: item.code, name: item.name },
          ...flatten(item.children as { code: string; name: string; children: unknown[] }[])
        ])
      })
  })

  const save = useMutation({
    mutationFn: () => {
      const body: QualityTaskInput = {
        taskName: taskName.trim(),
        catCode,
        contactId: contact ? Number(contact.id) : null,
        description: description.trim() ? description.trim() : null,
        assetId: props.assetId ? Number(props.assetId) : null,
        projectId: props.projectId,
        objects: objects.map(object => ({ ...object, name: object.name.trim() })),
        evaluates: evaluates.map((item): QualityEvaluateInput => ({
          objectName: item.objectName,
          name: item.name.trim(),
          ruleCode: item.ruleCode.trim(),
          ruleName: item.ruleName.trim(),
          ruleType: item.ruleType,
          columns: item.columns,
          rule: item.rule,
          whereClause: item.whereClause.trim() ? item.whereClause.trim() : null,
          ruleDescription: item.ruleDescription.trim() ? item.ruleDescription.trim() : null
        }))
      }
      return props.detail
        ? updateQualityTask(props.detail.task.id, body)
        : createQualityTask(body).then(() => undefined)
    },
    onSuccess: () => {
      toast.add({ title: props.detail ? '质量任务已修改' : '质量任务已创建', type: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['quality-tasks'] })
      props.onClose()
    },
    onError: error => reportError(error, props.detail ? '修改失败' : '创建失败')
  })

  const firstStepValid =
    taskName.trim() !== '' &&
    catCode !== '' &&
    objects.length > 0 &&
    objects.every(object => object.name.trim() !== '' && object.datasourceId !== '' && object.tableName !== '')
  const secondStepValid = evaluates.every(
    item =>
      item.objectName !== '' &&
      item.name.trim() !== '' &&
      item.ruleCode.trim() !== '' &&
      item.ruleName.trim() !== '' &&
      item.columns.length > 0
  )

  return (
    <EntityDrawer
      open
      onClose={() => {
        if (!save.isPending) props.onClose()
      }}
      title={props.detail ? '修改质量任务' : '新建质量任务'}
      description={`第 ${step + 1} 步：${STEP_TITLES[step]}`}
      width={48}
    >
      <form
        className="space-y-4 px-1 pb-4"
        onSubmit={event => {
          event.preventDefault()
          if (step === 0) {
            setStep(1)
            return
          }
          save.mutate()
        }}
      >
        {step === 0 ? (
          <>
            <Field label="任务名称">
              <Input
                aria-label="任务名称"
                value={taskName}
                maxLength={256}
                required
                onChange={event => setTaskName(event.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="类目">
                <select
                  aria-label="类目"
                  className={SELECT_CLASS}
                  value={catCode}
                  required
                  onChange={event => setCatCode(event.target.value)}
                >
                  <option value="">请选择类目</option>
                  {(categories.data ?? []).map(category => (
                    <option key={category.code} value={category.code}>
                      {category.name}（{category.code}）
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="负责人">
                {contact ? (
                  <span className="flex items-center gap-2">
                    {contact.label ?? contact.id}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setContact(null)
                      }}
                    >
                      清除
                    </Button>
                  </span>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                    选择负责人
                  </Button>
                )}
              </Field>
            </div>
            {pickerOpen ? (
              <div className="rounded-md border p-2">
                <PersonPicker
                  onSelect={person => {
                    setContact({ id: person.id, label: person.nickname || person.username })
                    setPickerOpen(false)
                  }}
                />
              </div>
            ) : null}
            <Field label="描述">
              <Textarea
                aria-label="描述"
                value={description}
                maxLength={512}
                onChange={event => setDescription(event.target.value)}
              />
            </Field>
            <section className="space-y-2">
              <h4 className="text-sm font-medium">稽查对象</h4>
              {objects.map((object, index) => (
                <ObjectRowForm
                  key={index}
                  draft={object}
                  projectId={props.projectId}
                  discoverables={discoverables.data ?? []}
                  onChange={next => setObjects(previous => previous.map((item, i) => (i === index ? next : item)))}
                  onRemove={() => setObjects(previous => previous.filter((_, i) => i !== index))}
                />
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setObjects(previous => [...previous, emptyObject()])}
              >
                添加稽查对象
              </Button>
            </section>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={props.onClose} disabled={save.isPending}>
                取消
              </Button>
              <Button type="submit" disabled={!firstStepValid}>
                下一步
              </Button>
            </div>
          </>
        ) : (
          <>
            <section className="space-y-3">
              <h4 className="text-sm font-medium">评测规则</h4>
              {evaluates.length === 0 ? (
                <p className="text-sm text-muted-foreground">还没有评测规则，可以添加后再保存。</p>
              ) : null}
              {evaluates.map((item, index) => (
                <EvaluateRowForm
                  key={index}
                  draft={item}
                  projectId={props.projectId}
                  objects={objects}
                  onChange={next => setEvaluates(previous => previous.map((item2, i) => (i === index ? next : item2)))}
                  onRemove={() => setEvaluates(previous => previous.filter((_, i) => i !== index))}
                />
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEvaluates(previous => [...previous, emptyEvaluate()])}
              >
                添加评测规则
              </Button>
            </section>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setStep(0)} disabled={save.isPending}>
                上一步
              </Button>
              <Button type="submit" disabled={save.isPending || !secondStepValid}>
                {props.detail ? '保存' : '创建'}
              </Button>
            </div>
          </>
        )}
      </form>
    </EntityDrawer>
  )
}

function ObjectRowForm(props: {
  readonly draft: ObjectDraft
  readonly projectId: string
  readonly discoverables: { id: string; name: string; type: string; database: string }[]
  readonly onChange: (next: ObjectDraft) => void
  readonly onRemove: () => void
}) {
  const { draft } = props
  const schemas = useQuery({
    queryKey: ['asset-register-schemas', draft.datasourceId, props.projectId],
    queryFn: ({ signal }) => listDataSourceSchemas(draft.datasourceId, props.projectId, signal),
    enabled: draft.datasourceId !== ''
  })
  const schema = schemas.data?.[0] ?? ''
  const tables = useQuery({
    queryKey: ['asset-register-tables', draft.datasourceId, schema, props.projectId],
    queryFn: ({ signal }) => listDataSourceTables(draft.datasourceId, props.projectId, schema, signal),
    enabled: draft.datasourceId !== '' && schema !== ''
  })
  return (
    <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
      <Field label="对象名称">
        <Input
          aria-label="对象名称"
          value={draft.name}
          maxLength={128}
          required
          onChange={event => props.onChange({ ...draft, name: event.target.value })}
        />
      </Field>
      <Field label="数据源">
        <select
          aria-label="对象数据源"
          className={SELECT_CLASS}
          value={draft.datasourceId}
          required
          onChange={event => props.onChange({ ...draft, datasourceId: event.target.value, tableName: '' })}
        >
          <option value="">请选择数据源</option>
          {props.discoverables.map(item => (
            <option key={item.id} value={item.id}>
              {item.name}（{item.type}）
            </option>
          ))}
        </select>
      </Field>
      <Field label="表">
        <select
          aria-label="对象表"
          className={SELECT_CLASS}
          value={draft.tableName}
          required
          onChange={event => props.onChange({ ...draft, tableName: event.target.value })}
        >
          <option value="">{tables.isPending ? '加载中…' : '请选择表'}</option>
          {(tables.data ?? []).map(table => (
            <option key={table.name} value={table.name}>
              {table.name}
            </option>
          ))}
        </select>
      </Field>
      <Button type="button" variant="ghost" size="sm" onClick={props.onRemove}>
        移除
      </Button>
    </div>
  )
}

function EvaluateRowForm(props: {
  readonly draft: EvaluateDraft
  readonly projectId: string
  readonly objects: ObjectDraft[]
  readonly onChange: (next: EvaluateDraft) => void
  readonly onRemove: () => void
}) {
  const { draft } = props
  const object = props.objects.find(item => item.name === draft.objectName)
  const shape = qualityRuleTypes.find(item => item.key === draft.ruleType)?.columns ?? 'one'
  const columns = useQuery({
    queryKey: ['quality-columns', props.projectId, object?.datasourceId ?? '', object?.tableName ?? ''],
    queryFn: ({ signal }) =>
      listQualityColumns(props.projectId, object?.datasourceId ?? '', object?.tableName ?? '', signal),
    enabled: Boolean(object)
  })
  const patch = (changes: Partial<EvaluateDraft>) => props.onChange({ ...draft, ...changes })
  const toggleColumn = (name: string, checked: boolean) => {
    const next = checked ? [...draft.columns, name] : draft.columns.filter(item => item !== name)
    patch({ columns: shape === 'one' ? next.slice(-1) : next })
  }
  const timeOrder = draft.ruleType === 'TIME_ORDER_VALIDATION'
  const changeRule = (rule: Record<string, unknown>) =>
    patch(timeOrder ? { rule, columns: timeOrderColumns(rule) } : { rule })
  return (
    <fieldset className="space-y-2 rounded-md border p-3">
      <legend className="px-1 text-sm text-muted-foreground">{draft.name || '新规则'}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Field label="稽查对象">
          <select
            aria-label="规则稽查对象"
            className={SELECT_CLASS}
            value={draft.objectName}
            required
            onChange={event => patch({ objectName: event.target.value, columns: [] })}
          >
            <option value="">请选择稽查对象</option>
            {props.objects.map(item => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="规则类型">
          <select
            aria-label="规则类型"
            className={SELECT_CLASS}
            value={draft.ruleType}
            onChange={event =>
              patch({ ruleType: event.target.value, columns: [], rule: defaultRule(event.target.value) })
            }
          >
            {qualityRuleTypes.map(item => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="评测名称">
          <Input
            aria-label="评测名称"
            value={draft.name}
            maxLength={256}
            required
            onChange={event => patch({ name: event.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="规则编码">
            <Input
              aria-label="规则编码"
              value={draft.ruleCode}
              maxLength={32}
              required
              onChange={event => patch({ ruleCode: event.target.value })}
            />
          </Field>
          <Field label="规则名称">
            <Input
              aria-label="规则名称"
              value={draft.ruleName}
              maxLength={128}
              required
              onChange={event => patch({ ruleName: event.target.value })}
            />
          </Field>
        </div>
      </div>
      {!timeOrder ? (
        <Field label={shape === 'one' ? '检查字段' : '检查字段（可多选）'}>
          {shape === 'one' ? (
            <select
              aria-label="检查字段"
              className={SELECT_CLASS}
              value={draft.columns[0] ?? ''}
              required
              onChange={event => patch({ columns: event.target.value ? [event.target.value] : [] })}
            >
              <option value="">{columns.isPending ? '加载中…' : '请选择字段'}</option>
              {(columns.data ?? []).map(name => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex flex-wrap gap-3 rounded-md border p-2">
              {(columns.data ?? []).map(name => (
                <label key={name} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.columns.includes(name)}
                    onChange={event => toggleColumn(name, event.target.checked)}
                  />
                  {name}
                </label>
              ))}
              {columns.data?.length === 0 ? <span className="text-muted-foreground">没有可发现的字段</span> : null}
            </div>
          )}
        </Field>
      ) : null}
      <RuleConfigFields
        ruleType={draft.ruleType}
        rule={draft.rule}
        columns={columns.data ?? []}
        onChange={changeRule}
      />
      <Field label="过滤条件（WHERE 片段，可空）">
        <Textarea
          aria-label="过滤条件"
          value={draft.whereClause}
          maxLength={2000}
          placeholder="例如 amount > 0 AND city = 'sinuiju'"
          onChange={event => patch({ whereClause: event.target.value })}
        />
      </Field>
      <Field label="规则描述（可空）">
        <Input
          aria-label="规则描述"
          value={draft.ruleDescription}
          maxLength={512}
          onChange={event => patch({ ruleDescription: event.target.value })}
        />
      </Field>
      <Button type="button" variant="ghost" size="sm" onClick={props.onRemove}>
        移除这条规则
      </Button>
    </fieldset>
  )
}
