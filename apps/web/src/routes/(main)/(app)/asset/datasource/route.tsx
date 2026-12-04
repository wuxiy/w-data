import { createFileRoute } from '@tanstack/react-router'

import { DataSourceList } from './-components/datasource-list'

export const Route = createFileRoute('/(main)/(app)/asset/datasource')({
  component: DataSourceList
})
