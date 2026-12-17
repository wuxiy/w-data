import { createFileRoute } from '@tanstack/react-router'

import { StandardList } from './-components/standard-list'

export const Route = createFileRoute('/(main)/(app)/modeling/standard')({
  component: StandardList
})
