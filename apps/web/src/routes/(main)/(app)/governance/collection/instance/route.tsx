import { createFileRoute } from '@tanstack/react-router'

import { CollectionInstanceList } from './-components/instance-list'

export const Route = createFileRoute('/(main)/(app)/governance/collection/instance')({
  component: CollectionInstanceList
})
