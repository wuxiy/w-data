import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { toast } from '@/components/ui/toast'
import { changeDataSourceStatus, type DataSource } from '@/lib/api/datasource'
import { ApiError, reportError } from '@/lib/http'

const ENABLE_FAILURE_STATUSES = new Set([422, 502, 503])

export function DataSourceStatus({
  source,
  canEdit,
  canTest,
  onPendingChange
}: {
  readonly source: DataSource
  readonly canEdit: boolean
  readonly canTest: boolean
  readonly onPendingChange: (id: string, pending: boolean) => void
}) {
  const [checked, setChecked] = React.useState(source.validFlag === '1')
  const [confirmDialog, setConfirmDialog] = React.useState<{ open: boolean; target: boolean }>({
    open: false,
    target: false
  })
  const [enableError, setEnableError] = React.useState<string | null>(null)
  const queryClient = useQueryClient()

  React.useEffect(() => setChecked(source.validFlag === '1'), [source.validFlag])
  React.useEffect(() => () => onPendingChange(source.id, false), [onPendingChange, source.id])

  const mutation = useMutation({
    mutationFn: (next: boolean) => changeDataSourceStatus(source.id, next ? '1' : '0'),
    onSettled: () => {
      onPendingChange(source.id, false)
      void queryClient.invalidateQueries({ queryKey: ['datasources'] })
    }
  })

  function handleCheckedChange(next: boolean) {
    if (!canEdit || mutation.isPending) return
    if (next && !canTest) {
      toast.add({ title: '启用数据连接需要连接测试权限。', type: 'warning' })
      return
    }
    setConfirmDialog({ open: true, target: next })
  }

  function handleConfirm() {
    const next = confirmDialog.target
    setConfirmDialog(previous => ({ ...previous, open: false }))
    setChecked(next)
    onPendingChange(source.id, true)
    mutation.mutate(next, {
      onSuccess: () => {
        toast.add({ title: next ? '数据连接已启用' : '数据连接已停用', type: 'success' })
      },
      onError: error => {
        setChecked(!next)
        if (
          next &&
          error instanceof ApiError &&
          error.status !== undefined &&
          ENABLE_FAILURE_STATUSES.has(error.status)
        ) {
          setEnableError(error.message)
          return
        }
        reportError(error, '状态修改失败')
      }
    })
  }

  return (
    <>
      <Switch
        aria-label={`${source.datasourceName}状态`}
        checked={checked}
        disabled={!canEdit || mutation.isPending}
        onCheckedChange={handleCheckedChange}
      />
      <AlertDialog
        open={confirmDialog.open}
        onOpenChange={open => {
          if (!open) setConfirmDialog(previous => ({ ...previous, open: false }))
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDialog.target ? '启用数据连接' : '停用数据连接'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog.target
                ? `确认要启用数据连接“${source.datasourceName}”吗？`
                : `确认要停用数据连接“${source.datasourceName}”吗？`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>{confirmDialog.target ? '启用' : '停用'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={enableError !== null}
        onOpenChange={open => {
          if (!open) setEnableError(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <TriangleAlert />
            </AlertDialogMedia>
            <AlertDialogTitle>数据连接</AlertDialogTitle>
            <AlertDialogDescription render={<div className="space-y-1.5" />}>
              <p>数据连接启动失败，请查看数据库连接信息</p>
              {enableError ? <p>{enableError}</p> : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setEnableError(null)}>确定</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
