import { createFileRoute } from '@tanstack/react-router'

import { ThemeDomainList } from './-components/theme-domain-list'

export const Route = createFileRoute('/(main)/(app)/modeling/theme-domain')({
  component: ThemeDomainList
})
