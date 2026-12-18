import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { asConditions } from '@/lib/quality-rule-form'

type Change = (rule: Record<string, unknown>) => void

const COMPARISONS = ['<', '<=', '=', '<>', '>', '>='] as const

function Label(props: { readonly children: React.ReactNode }) {
  return <span className="text-muted-foreground">{props.children}</span>
}

function NumberField(props: {
  readonly label: string
  readonly value: unknown
  readonly onChange: (value: number | null) => void
}) {
  const text = typeof props.value === 'number' ? String(props.value) : ''
  return (
    <label className="block space-y-1 text-sm">
      <Label>{props.label}</Label>
      <Input
        aria-label={props.label}
        type="number"
        className="h-7"
        value={text}
        onChange={event => props.onChange(event.target.value === '' ? null : Number(event.target.value))}
      />
    </label>
  )
}

function Check(props: {
  readonly label: string
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-center gap-1 text-sm">
      <input
        aria-label={props.label}
        type="checkbox"
        checked={props.checked}
        onChange={event => props.onChange(event.target.checked)}
      />
      {props.label}
    </label>
  )
}

/**
 * The type-specific part of a rule form, the fields qData's rule components expose. The server
 * validates every field again; this only collects them.
 */
export function RuleConfigFields(props: {
  readonly ruleType: string
  readonly rule: Record<string, unknown>
  readonly columns: string[]
  readonly onChange: Change
}) {
  const { rule, onChange } = props
  const patch = (changes: Record<string, unknown>) => onChange({ ...rule, ...changes })
  const flag = (key: string) => rule[key] === true || rule[key] === '1' || rule[key] === 1
  switch (props.ruleType) {
    case 'DECIMAL_PRECISION_VALIDATION':
      return (
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="小数位数" value={rule.scale} onChange={value => patch({ scale: value })} />
          <Check
            label="整数也算通过"
            checked={flag('skipInteger')}
            onChange={checked => patch({ skipInteger: checked })}
          />
          <Check
            label="忽略空值"
            checked={flag('ignoreNullValue')}
            onChange={checked => patch({ ignoreNullValue: checked })}
          />
        </div>
      )
    case 'CHARACTER_VALIDATION':
      return (
        <div className="space-y-2">
          <Check
            label="使用正则表达式"
            checked={flag('useRegexFlag')}
            onChange={checked => patch({ useRegexFlag: checked })}
          />
          {flag('useRegexFlag') ? (
            <label className="block space-y-1 text-sm">
              <Label>正则表达式</Label>
              <Input
                aria-label="正则表达式"
                className="h-7"
                value={String(rule.regex ?? '')}
                onChange={event => patch({ regex: event.target.value })}
              />
            </label>
          ) : (
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="text-muted-foreground">允许的字符类型</span>
              {(
                [
                  ['1', '数字'],
                  ['2', '字母'],
                  ['3', '空格'],
                  ['4', '特殊字符']
                ] as const
              ).map(([value, label]) => {
                const selected = Array.isArray(rule.allowedChars) ? (rule.allowedChars as string[]) : []
                return (
                  <Check
                    key={value}
                    label={label}
                    checked={selected.includes(value)}
                    onChange={checked =>
                      patch({
                        allowedChars: checked ? [...selected, value] : selected.filter(item => item !== value)
                      })
                    }
                  />
                )
              })}
            </div>
          )}
          <Check
            label="忽略空值"
            checked={flag('ignoreNullValue')}
            onChange={checked => patch({ ignoreNullValue: checked })}
          />
        </div>
      )
    case 'LENGTH_VALIDATION':
      return (
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="最小长度" value={rule.minLength} onChange={value => patch({ minLength: value })} />
          <NumberField label="最大长度" value={rule.maxLength} onChange={value => patch({ maxLength: value })} />
          <Check
            label="忽略空值"
            checked={flag('ignoreNullValue')}
            onChange={checked => patch({ ignoreNullValue: checked })}
          />
        </div>
      )
    case 'NUMERIC_RANGE_VALIDATION':
      return (
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label="最小值" value={rule.minValue} onChange={value => patch({ minValue: value })} />
          <NumberField label="最大值" value={rule.maxValue} onChange={value => patch({ maxValue: value })} />
          <Check
            label="包含边界"
            checked={flag('includeBoundary')}
            onChange={checked => patch({ includeBoundary: checked })}
          />
        </div>
      )
    case 'ENUM_VALIDATION':
      return (
        <div className="space-y-2">
          <label className="block space-y-1 text-sm">
            <Label>枚举值（每行一个）</Label>
            <Textarea
              aria-label="枚举值"
              value={Array.isArray(rule.validValues) ? (rule.validValues as string[]).join('\n') : ''}
              onChange={event =>
                patch({
                  validValues: event.target.value
                    .split('\n')
                    .map(item => item.trim())
                    .filter(Boolean)
                })
              }
            />
          </label>
          <Check label="忽略大小写" checked={flag('ignoreCase')} onChange={checked => patch({ ignoreCase: checked })} />
        </div>
      )
    case 'GROUP_FIELD_COMPLETENESS':
      return (
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="text-muted-foreground">填写策略</span>
          <label className="flex items-center gap-1">
            <input
              aria-label="全部非空"
              type="radio"
              name="fillStrategy"
              checked={Number(rule.fillStrategy ?? 1) === 1}
              onChange={() => patch({ fillStrategy: 1 })}
            />
            全部非空
          </label>
          <label className="flex items-center gap-1">
            <input
              aria-label="全部为空或全部非空"
              type="radio"
              name="fillStrategy"
              checked={Number(rule.fillStrategy) === 2}
              onChange={() => patch({ fillStrategy: 2 })}
            />
            全部为空或全部非空
          </label>
        </div>
      )
    case 'TIME_ORDER_VALIDATION': {
      const conditions = asConditions(rule.conditions)
      const option = () => (
        <>
          <option value="">请选择字段</option>
          {props.columns.map(name => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </>
      )
      return (
        <div className="space-y-2">
          <span className="text-sm text-muted-foreground">时间先后条件（每行：左字段 比较符 右字段）</span>
          {conditions.map((condition, index) => (
            <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
              <select
                aria-label="左字段"
                className="rounded-md border border-control-border bg-transparent px-2 py-1"
                value={condition.leftField}
                onChange={event =>
                  patch({
                    conditions: conditions.map((item, i) =>
                      i === index ? { ...item, leftField: event.target.value } : item
                    )
                  })
                }
              >
                {option()}
              </select>
              <select
                aria-label="比较符"
                className="rounded-md border border-control-border bg-transparent px-2 py-1"
                value={condition.operator}
                onChange={event =>
                  patch({
                    conditions: conditions.map((item, i) =>
                      i === index ? { ...item, operator: event.target.value } : item
                    )
                  })
                }
              >
                {COMPARISONS.map(item => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <select
                aria-label="右字段"
                className="rounded-md border border-control-border bg-transparent px-2 py-1"
                value={condition.rightField}
                onChange={event =>
                  patch({
                    conditions: conditions.map((item, i) =>
                      i === index ? { ...item, rightField: event.target.value } : item
                    )
                  })
                }
              >
                {option()}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => patch({ conditions: conditions.filter((_, i) => i !== index) })}
              >
                移除
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => patch({ conditions: [...conditions, { leftField: '', operator: '<', rightField: '' }] })}
          >
            添加条件
          </Button>
          <Check
            label="忽略空值"
            checked={flag('ignoreNullValue')}
            onChange={checked => patch({ ignoreNullValue: checked })}
          />
        </div>
      )
    }
    default:
      return null
  }
}
