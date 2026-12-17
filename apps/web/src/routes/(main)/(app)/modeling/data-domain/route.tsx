import { createFileRoute } from '@tanstack/react-router'

import { DataDomainList } from './-components/data-domain-list'

export const Route = createFileRoute('/(main)/(app)/modeling/data-domain')({
  component: DataDomainList
})
