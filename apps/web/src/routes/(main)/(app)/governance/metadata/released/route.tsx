import { createFileRoute } from '@tanstack/react-router'

import { ReleasedMetadataList } from './-components/released-list'

export const Route = createFileRoute('/(main)/(app)/governance/metadata/released')({
  component: ReleasedMetadataList
})
