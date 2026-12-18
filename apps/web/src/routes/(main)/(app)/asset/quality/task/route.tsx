import { createFileRoute } from '@tanstack/react-router'

import { QualityTaskList } from './-components/task-list'

export const Route = createFileRoute('/(main)/(app)/asset/quality/task')({
  component: QualityTaskList
})
