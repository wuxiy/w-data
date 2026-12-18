import { createFileRoute } from '@tanstack/react-router'

import { AssetCatalog } from './-components/asset-catalog'

export const Route = createFileRoute('/(main)/(app)/asset/catalog')({
  component: AssetCatalog
})
