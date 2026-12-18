/** The rule forms' pure helpers: what a freshly chosen type starts with, and what a time-order rule checks. */

export type Condition = { leftField: string; operator: string; rightField: string }

/** The conditions of a time-order form, ignoring anything that is not a condition object. */
export function asConditions(value: unknown): Condition[] {
  return Array.isArray(value)
    ? value.filter((item): item is Condition => typeof item === 'object' && item !== null && 'leftField' in item)
    : []
}

/** The union of the fields a time-order rule compares: these are the rule's checked columns. */
export function timeOrderColumns(rule: Record<string, unknown>): string[] {
  const names = new Set<string>()
  for (const condition of asConditions(rule.conditions)) {
    if (condition.leftField) names.add(condition.leftField)
    if (condition.rightField) names.add(condition.rightField)
  }
  return [...names]
}

/** The fields a freshly chosen rule type starts with (qData's own defaults where it has one). */
export function defaultRule(ruleType: string): Record<string, unknown> {
  switch (ruleType) {
    case 'CHARACTER_VALIDATION':
      return { useRegexFlag: false, allowedChars: ['1'], ignoreNullValue: false }
    case 'NUMERIC_RANGE_VALIDATION':
      return { includeBoundary: false }
    case 'GROUP_FIELD_COMPLETENESS':
      return { fillStrategy: 1 }
    case 'TIME_ORDER_VALIDATION':
      return { ignoreNullValue: false, conditions: [] }
    default:
      return {}
  }
}
