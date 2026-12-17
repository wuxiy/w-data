import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PenLine, Plus, Trash2 } from 'lucide-react'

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { toast } from '@/components/ui/toast'
import { reportError } from '@/lib/http'

export interface SubTableColumn<Row> {
  readonly key: string
  readonly header: string
  readonly render: (row: Row) => React.ReactNode
}

export interface SubTableField<Form> {
  readonly key: keyof Form & string
  readonly label: string
  readonly maxLength: number
  /** A select fed by fixed options instead of a text input. */
  readonly options?: readonly { readonly value: string; readonly label: string }[]
  readonly placeholder?: string
  /** Optional fields may be saved empty. */
  readonly optional?: boolean
}

interface SubTableProps<Row, Form extends Record<string, string>> {
  readonly columns: readonly SubTableColumn<Row>[]
  readonly fields: readonly SubTableField<Form>[]
  readonly rows: readonly Row[]
  readonly rowId: (row: Row) => string
  readonly describe: (row: Row) => string
  readonly formOf: (row: Row) => Form
  readonly canEdit: boolean
  /** Deleting is hidden unless this is true; a row class without a delete endpoint keeps it false. */
  readonly canRemove?: boolean
  /** Returns why the form cannot be saved, or null when it can. */
  readonly validate?: (form: Form) => string | null
  readonly addLabel: string
  readonly noun: string
  readonly queryKey: readonly unknown[]
  readonly onAdd: (form: Form) => Promise<unknown>
  readonly onUpdate: (id: string, form: Form) => Promise<unknown>
  readonly onRemove?: (id: string) => Promise<unknown>
}

/**
 * The small editable table the data-element detail tabs share: a list, one dialog form for add and edit,
 * and a delete confirmation. Rows arrive as a prop; every write goes through the three callbacks and then
 * invalidates `queryKey`.
 */
export function ElementSubTable<Row, Form extends Record<string, string>>({
  columns,
  fields,
  rows,
  rowId,
  describe,
  formOf,
  canEdit,
  canRemove = canEdit,
  validate,
  addLabel,
  noun,
  queryKey,
  onAdd,
  onUpdate,
  onRemove
}: SubTableProps<Row, Form>) {
  const queryClient = useQueryClient()
  const [editor, setEditor] = React.useState<{ id: string | null; form: Form } | null>(null)
  const [removing, setRemoving] = React.useState<Row | null>(null)
  const [busy, setBusy] = React.useState(false)

  const complete =
    editor !== null && fields.every(field => field.optional || String(editor.form[field.key] ?? '').trim() !== '')
  const invalidReason = editor === null ? null : (validate?.(editor.form) ?? null)
  const valid = complete && invalidReason === null

  async function save() {
    if (!editor || !valid || busy) return
    setBusy(true)
    const form = Object.fromEntries(fields.map(field => [field.key, String(editor.form[field.key]).trim()])) as Form
    try {
      if (editor.id === null) await onAdd(form)
      else await onUpdate(editor.id, form)
      void queryClient.invalidateQueries({ queryKey })
      toast.add({ title: editor.id === null ? `${noun}已添加` : `${noun}已更新`, type: 'success' })
      setEditor(null)
    } catch (error) {
      reportError(error, `保存${noun}失败`)
    } finally {
      setBusy(false)
    }
  }

  const removeMutation = useMutation({
    mutationFn: (row: Row) => {
      if (!onRemove) return Promise.reject(new Error('这一类行不能在这里删除'))
      return onRemove(rowId(row))
    },
    onSettled: (_data, _error, variables) => {
      if (variables) setRemoving(current => (current === variables ? null : current))
      void queryClient.invalidateQueries({ queryKey })
    },
    onSuccess: () => toast.add({ title: `${noun}已删除`, type: 'success' }),
    onError: error => reportError(error, `删除${noun}失败`)
  })

  return (
    <div className="space-y-3">
      {canEdit ? (
        <div className="flex justify-end">
          <Button
            size="sm"
            onClick={() =>
              setEditor({
                id: null,
                form: Object.fromEntries(fields.map(field => [field.key, ''])) as Form
              })
            }
          >
            <Plus />
            {addLabel}
          </Button>
        </div>
      ) : null}
      <div className="overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map(column => (
                <TableHead key={column.key}>{column.header}</TableHead>
              ))}
              {canEdit ? <TableHead className="w-28 text-right">操作</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length + (canEdit ? 1 : 0)}
                  className="h-16 text-center text-sm text-muted-foreground"
                >
                  暂无{noun}
                </TableCell>
              </TableRow>
            ) : (
              rows.map(row => (
                <TableRow key={rowId(row)}>
                  {columns.map(column => (
                    <TableCell key={column.key}>{column.render(row)}</TableCell>
                  ))}
                  {canEdit ? (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`修改${noun}`}
                        onClick={() => setEditor({ id: rowId(row), form: formOf(row) })}
                      >
                        <PenLine />
                      </Button>
                      {canRemove ? (
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`删除${noun}`}
                          disabled={removeMutation.isPending && removing === row}
                          onClick={() => setRemoving(row)}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={editor !== null}
        onOpenChange={open => {
          if (!open && !busy) setEditor(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editor?.id === null ? addLabel : `修改${noun}`}</DialogTitle>
            <DialogDescription>带 * 的为必填项</DialogDescription>
          </DialogHeader>
          {editor && (
            <form
              className="flex flex-col gap-4"
              onSubmit={event => {
                event.preventDefault()
                void save()
              }}
            >
              {fields.map(field => (
                <div key={field.key} className="space-y-2">
                  <Label htmlFor={`sub-table-${field.key}`}>
                    {field.label}
                    {field.optional ? '' : ' *'}
                  </Label>
                  {field.options ? (
                    <select
                      id={`sub-table-${field.key}`}
                      required={!field.optional}
                      className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                      value={editor.form[field.key]}
                      onChange={event =>
                        setEditor(current =>
                          current ? { ...current, form: { ...current.form, [field.key]: event.target.value } } : current
                        )
                      }
                    >
                      <option value="">请选择</option>
                      {field.options.map(option => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={`sub-table-${field.key}`}
                      required={!field.optional}
                      maxLength={field.maxLength}
                      placeholder={field.placeholder}
                      value={editor.form[field.key]}
                      onChange={event =>
                        setEditor(current =>
                          current ? { ...current, form: { ...current.form, [field.key]: event.target.value } } : current
                        )
                      }
                    />
                  )}
                </div>
              ))}
              {invalidReason ? <p className="text-xs text-destructive">{invalidReason}</p> : null}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setEditor(null)}>
                  取消
                </Button>
                <Button type="submit" disabled={!valid || busy}>
                  {busy ? '保存中…' : '确定'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={removing !== null}
        onOpenChange={open => {
          if (!open && removeMutation.isIdle) setRemoving(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除{noun}</AlertDialogTitle>
            <AlertDialogDescription>{removing ? `确认要删除${describe(removing)}吗？` : ''}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={removeMutation.isPending}
              onClick={() => {
                if (removing) removeMutation.mutate(removing)
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
