import { createFileRoute } from '@tanstack/react-router'

import { ModelList } from './-components/model-list'

export const Route = createFileRoute('/(main)/(app)/modeling/model')({
  component: ModelList
})
