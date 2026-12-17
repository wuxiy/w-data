import { createFileRoute } from '@tanstack/react-router'

import { DataLayerList } from './-components/data-layer-list'

export const Route = createFileRoute('/(main)/(app)/modeling/data-layer')({
  component: DataLayerList
})
