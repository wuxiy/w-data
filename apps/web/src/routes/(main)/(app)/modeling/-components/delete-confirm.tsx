import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { CellContext, ColumnDef } from '@tanstack/react-table'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { usePermission } from '@/hooks/use-permission'
import type { DataTableFeatures } from '@/lib/data-table-features'
import { toast } from '@/components/ui/toast'
import { reportError } from '@/lib/http'

interface DeleteTarget {
  readonly id: string
  /** What the user is about to lose, shown in the confirmation. */
  readonly label: string
}

/**
 * The delete every modeling list shares: a confirmation, the request, a toast, and the queries to refetch.
 * The server refuses with 409 while something still refers to the record; that message is shown as is.
 */
export function useDeleteConfirm(
  remove: (id: string) => Promise<unknown>,
  invalidate: ReadonlyArray<ReadonlyArray<unknown>>,
  noun: string
) {
  const queryClient = useQueryClient()
  const [target, setTarget] = React.useState<DeleteTarget | null>(null)

  const mutation = useMutation({
    mutationFn: (chosen: DeleteTarget) => remove(chosen.id),
    onSettled: () => setTarget(null),
    onSuccess: () => {
      for (const queryKey of invalidate) void queryClient.invalidateQueries({ queryKey })
      toast.add({ title: `${noun}已删除`, type: 'success' })
    },
    onError: error => reportError(error, `删除${noun}失败`)
  })

  const dialog = (
    <AlertDialog
      open={target !== null}
      onOpenChange={open => {
        if (!open && mutation.isIdle) setTarget(null)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>删除{noun}</AlertDialogTitle>
          <AlertDialogDescription>
            {target ? `确认要删除${noun}“${target.label}”吗？仍被引用的记录不会被删除，服务器会说明被谁引用。` : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>取消</AlertDialogCancel>
          <AlertDialogAction disabled={mutation.isPending} onClick={() => target && mutation.mutate(target)}>
            删除
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { confirm: setTarget, dialog }
}

interface ModelingDeleteSpec<T extends { id: string }> {
  readonly permission: string
  readonly noun: string
  readonly remove: (id: string) => Promise<unknown>
  readonly labelOf: (row: T) => string
  readonly invalidate: ReadonlyArray<ReadonlyArray<unknown>>
}

interface ModelingDeleteValue<T> {
  readonly permission: string
  readonly ask: (row: T) => void
}

const ModelingDeleteContext = React.createContext<ModelingDeleteValue<{ id: string }> | null>(null)

/**
 * One provider per list page: it names the record type, the remove request and the queries to refetch;
 * the shared delete column below reads it.
 */
export function ModelingDeleteProvider<T extends { id: string }>({
  spec,
  children
}: {
  readonly spec: ModelingDeleteSpec<T>
  readonly children: React.ReactNode
}) {
  const { confirm, dialog } = useDeleteConfirm(spec.remove, spec.invalidate, spec.noun)
  const labelOf = spec.labelOf
  const ask = React.useCallback((row: T) => confirm({ id: row.id, label: labelOf(row) }), [confirm, labelOf])
  const value = React.useMemo<ModelingDeleteValue<{ id: string }>>(
    () => ({ permission: spec.permission, ask: row => ask(row as T) }),
    [ask, spec.permission]
  )
  return (
    <ModelingDeleteContext.Provider value={value}>
      {children}
      {dialog}
    </ModelingDeleteContext.Provider>
  )
}

function DeleteCell<T extends { id: string }>({ row }: CellContext<DataTableFeatures, T, unknown>) {
  const deletion = React.useContext(ModelingDeleteContext)
  if (!deletion) return null
  return <DeleteButton permission={deletion.permission} onClick={() => deletion.ask(row.original)} />
}

function DeleteButton({ permission, onClick }: { readonly permission: string; readonly onClick: () => void }) {
  const { hasPermission } = usePermission()
  if (!hasPermission(permission)) return null
  return (
    <Button variant="ghost" size="sm" className="text-destructive" onClick={onClick}>
      删除
    </Button>
  )
}

/** Appended to a list's columns inside its ModelingDeleteProvider; shows nothing without the permission. */
export function deleteColumn<T extends { id: string }>(): ColumnDef<DataTableFeatures, T> {
  return { id: 'delete', header: '删除', enableHiding: false, cell: DeleteCell }
}
