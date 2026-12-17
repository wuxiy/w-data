import { createFileRoute } from '@tanstack/react-router'

import { DataElementList } from './-components/data-element-list'

export const Route = createFileRoute('/(main)/(app)/modeling/data-element')({
  component: DataElementList
})
