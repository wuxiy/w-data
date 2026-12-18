import { createFileRoute } from '@tanstack/react-router'

import { LatestMetadataList } from './-components/latest-list'

export const Route = createFileRoute('/(main)/(app)/governance/metadata/latest')({
  component: LatestMetadataList
})
