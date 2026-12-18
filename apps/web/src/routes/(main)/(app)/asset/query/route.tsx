import { createFileRoute } from '@tanstack/react-router'

import { DataQuery } from './-components/data-query'

export const Route = createFileRoute('/(main)/(app)/asset/query')({
  component: DataQuery
})
