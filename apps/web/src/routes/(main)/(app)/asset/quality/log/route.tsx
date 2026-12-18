import { createFileRoute } from '@tanstack/react-router'

import { QualityLogList } from './-components/log-list'

export const Route = createFileRoute('/(main)/(app)/asset/quality/log')({
  component: QualityLogList
})
