import * as React from 'react'

import { Tree, type TreeNodeData } from '@/components/ui/tree'
import { Tags } from 'lucide-react'

import type { Category } from '@/lib/api/modeling'

interface CategoryNodeOptions {
  /** Appends the code to the label; on by default. */
  readonly withCode?: boolean
  /** Makes disabled categories unselectable, as the modeling form pickers require. */
  readonly disableInactive?: boolean
  /** Ids that must not be picked (the record's own subtree in a parent picker). */
  readonly disabledIds?: ReadonlySet<string>
}

/** Category tree nodes keyed by category id, labelled with the name and the code. */
export function toCategoryNodes(
  categories: readonly Category[],
  options: CategoryNodeOptions = {}
): TreeNodeData<Category>[] {
  const withCode = options.withCode ?? true
  return categories.map(category => ({
    id: category.id,
    parentId: category.parentId === '0' ? null : category.parentId,
    label: withCode ? `${category.name}（${category.code}）` : category.name,
    icon: Tags,
    disabled:
      options.disabledIds?.has(category.id) || (options.disableInactive && category.validFlag === '0') || undefined,
    data: category,
    children:
      category.children && category.children.length > 0 ? toCategoryNodes(category.children, options) : undefined
  }))
}

/** The category a tree key stands for, or null for the "all categories" key. */
export function findCategory(categories: readonly Category[], id: string | null): Category | null {
  if (id === null) return null
  for (const category of categories) {
    if (category.id === id) return category
    const hit = findCategory(category.children ?? [], id)
    if (hit) return hit
  }
  return null
}

/** The id of the category carrying a code, or null when the code is unknown. */
export function findCategoryIdByCode(categories: readonly Category[], code: string | null): string | null {
  if (code === null) return null
  for (const category of categories) {
    if (category.code === code) return category.id
    const hit = findCategoryIdByCode(category.children ?? [], code)
    if (hit !== null) return hit
  }
  return null
}

interface CategoryTreePanelProps {
  readonly categories: readonly Category[]
  readonly selectedId: string | null
  readonly onSelect: (category: Category | null) => void
}

/** The left-hand category filter of the modeling lists: "全部" plus the tree of this domain's categories. */
export function CategoryTreePanel({ categories, selectedId, onSelect }: CategoryTreePanelProps) {
  const nodes = React.useMemo(() => toCategoryNodes(categories), [categories])
  return (
    <div className="flex w-60 shrink-0 flex-col gap-1 overflow-hidden">
      <button
        type="button"
        aria-pressed={selectedId === null}
        className={`rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent ${
          selectedId === null ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground'
        }`}
        onClick={() => onSelect(null)}
      >
        全部类目
      </button>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-md border p-1">
        <Tree
          data={nodes}
          selectedKey={selectedId}
          onSelect={(_key, node) => onSelect(node.data ?? null)}
          defaultExpandAll
          emptyText="暂无类目"
        />
      </div>
    </div>
  )
}
