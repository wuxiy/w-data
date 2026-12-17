import { createFileRoute } from '@tanstack/react-router'

import { MaterializationList } from './-components/materialization-list'

export const Route = createFileRoute('/(main)/(app)/modeling/materialization')({
  component: MaterializationList
})
