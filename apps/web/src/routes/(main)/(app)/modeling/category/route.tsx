import { createFileRoute } from '@tanstack/react-router'

import { CategoryList } from './-components/category-list'

export const Route = createFileRoute('/(main)/(app)/modeling/category')({
  component: CategoryList
})
