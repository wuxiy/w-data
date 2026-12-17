import * as React from 'react'
import { useQuery } from '@tanstack/react-query'

import { QueryState } from '@/components/query-state'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor
} from '@/components/ui/combobox'
import { Spinner } from '@/components/ui/spinner'
import { usePermission } from '@/hooks/use-permission'
import { listDataDomains, type DataDomainRef } from '@/lib/api/modeling'

interface DomainOption {
  readonly id: string
  readonly name: string
  readonly engName: string
  readonly label: string
}

interface DataDomainMultiSelectProps {
  /** The related domains as the record stores them; names come along so chips survive a failed lookup. */
  readonly value: readonly DataDomainRef[]
  readonly onChange: (next: DataDomainRef[]) => void
  readonly disabled?: boolean
  /** Gates the option query until the drawer hosting the picker is open. */
  readonly enabled?: boolean
}

const PAGE_SIZE = 100
/** Enough pages for ten thousand domains; a tenant with more still keeps its existing relations. */
const PAGE_CAP = 100

async function loadAllDomains(signal: AbortSignal) {
  const first = await listDataDomains({ page: 1, size: PAGE_SIZE, sort: 'createTime,asc' }, signal)
  const all = [...first.list]
  const pages = Math.min(PAGE_CAP, Math.ceil(first.total / PAGE_SIZE))
  for (let page = 2; page <= pages; page += 1) {
    const next = await listDataDomains({ page, size: PAGE_SIZE, sort: 'createTime,asc' }, signal)
    all.push(...next.list)
  }
  return all
}

function toOption(domain: { id: string; name: string; engName: string }): DomainOption {
  return { id: domain.id, name: domain.name, engName: domain.engName, label: `${domain.name}（${domain.engName}）` }
}

/**
 * Data-domain multi-select for the modeling forms.
 *
 * Selected domains render as removable chips and typing filters the list. The options come from the
 * data-domain list endpoint, so a user without `dm:dataDomain:list` can only remove what a record already
 * relates to, never add to it.
 */
export function DataDomainMultiSelect({
  value,
  onChange,
  disabled = false,
  enabled = true
}: DataDomainMultiSelectProps) {
  const anchor = useComboboxAnchor()
  const { hasPermission } = usePermission()
  const canList = hasPermission('dm:dataDomain:list')

  const domains = useQuery({
    queryKey: ['modeling-data-domain-options'],
    queryFn: ({ signal }) => loadAllDomains(signal),
    enabled: enabled && canList
  })

  // Options are the fetched domains plus any selected one the lookup did not return (no list permission,
  // or a domain that is gone), so every chip still has an object to match against.
  const options = React.useMemo<DomainOption[]>(() => {
    const out: DomainOption[] = []
    const seen = new Set<string>()
    for (const domain of domains.data ?? []) {
      out.push(toOption(domain))
      seen.add(domain.id)
    }
    for (const ref of value) {
      if (seen.has(ref.id)) continue
      const name = ref.name ?? ref.id
      out.push({ id: ref.id, name, engName: ref.engName ?? '—', label: `${name}（${ref.engName ?? '—'}）` })
      seen.add(ref.id)
    }
    return out
  }, [domains.data, value])

  const selected = React.useMemo(
    () => value.flatMap(ref => options.find(option => option.id === ref.id) ?? []),
    [value, options]
  )

  return (
    <Combobox
      multiple
      items={options}
      value={selected}
      onValueChange={next =>
        onChange(next.map(option => ({ id: option.id, name: option.name, engName: option.engName })))
      }
      itemToStringLabel={option => option.label}
      disabled={disabled}
    >
      <ComboboxChips ref={anchor}>
        {selected.map(option => (
          <ComboboxChip key={option.id}>{option.label}</ComboboxChip>
        ))}
        <ComboboxChipsInput
          placeholder={selected.length === 0 ? '请选择关联的数据分域' : ''}
          disabled={disabled || !canList}
          aria-label="关联的数据分域"
        />
      </ComboboxChips>

      <ComboboxContent anchor={anchor}>
        {!canList ? (
          <ComboboxEmpty>没有查看数据分域的权限，只能移除已有关联</ComboboxEmpty>
        ) : domains.isPending ? (
          <div className="flex items-center justify-center p-2">
            <Spinner />
          </div>
        ) : domains.isError ? (
          <QueryState state="error" title="数据分域加载失败" onRetry={() => void domains.refetch()} className="p-2" />
        ) : (
          <>
            <ComboboxEmpty>暂无可选的数据分域</ComboboxEmpty>
            <ComboboxList>
              {(option: DomainOption) => (
                <ComboboxItem key={option.id} value={option}>
                  {option.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  )
}
