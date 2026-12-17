import { createFileRoute } from '@tanstack/react-router'

import { BusinessCategoryList } from './-components/business-category-list'

export const Route = createFileRoute('/(main)/(app)/modeling/business-category')({
  component: BusinessCategoryList
})
