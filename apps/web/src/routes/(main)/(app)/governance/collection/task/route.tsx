import { createFileRoute } from '@tanstack/react-router'

import { CollectionTaskList } from './-components/task-list'

export const Route = createFileRoute('/(main)/(app)/governance/collection/task')({
  component: CollectionTaskList
})
