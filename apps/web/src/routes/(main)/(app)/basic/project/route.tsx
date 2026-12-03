import { createFileRoute } from '@tanstack/react-router'
import { ProjectList } from './-components/project-list'

export const Route = createFileRoute('/(main)/(app)/basic/project')({
  component: ProjectList
})
