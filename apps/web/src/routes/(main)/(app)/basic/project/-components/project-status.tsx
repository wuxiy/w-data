import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { Switch } from '@/components/ui/switch'
import { changeProjectStatus, type Project } from '@/lib/api/project'
import { reportError } from '@/lib/http'

export function ProjectStatus({
  project,
  canEdit,
  onPendingChange
}: {
  readonly project: Project
  readonly canEdit: boolean
  readonly onPendingChange: (id: string, pending: boolean) => void
}) {
  const [checked, setChecked] = React.useState(project.validFlag === '1')
  const queryClient = useQueryClient()
  React.useEffect(() => setChecked(project.validFlag === '1'), [project.validFlag])
  const mutation = useMutation({
    mutationFn: (next: boolean) => changeProjectStatus(project.id, next ? '1' : '0'),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (error, next) => {
      setChecked(!next)
      reportError(error, '状态修改失败')
    },
    onSettled: () => onPendingChange(project.id, false)
  })
  return (
    <Switch
      aria-label={`${project.name}状态`}
      checked={checked}
      disabled={!canEdit || mutation.isPending}
      onCheckedChange={next => {
        setChecked(next)
        onPendingChange(project.id, true)
        mutation.mutate(next)
      }}
    />
  )
}
