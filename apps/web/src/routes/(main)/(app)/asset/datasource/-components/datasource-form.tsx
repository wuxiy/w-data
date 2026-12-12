import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { EntityDrawer } from '@/components/entity-drawer'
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
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { usePermission } from '@/hooks/use-permission'
import {
  dataSourceTypes,
  type DataSourceType,
  saveDataSource,
  testDataSource,
  type DataSource,
  type DataSourceInput,
  type DataSourceSslMode
} from '@/lib/api/datasource'
import { reportError } from '@/lib/http'
import { hasProjectPermission } from '@/lib/api/project'
import { useDataSourceProjects } from './use-datasource-projects'

type FormState = Omit<DataSourceInput, 'port'> & { port: string }
type TestState = 'untested' | 'passed' | 'failed'

const defaultPorts: Record<DataSourceType, string> = { PostgreSQL: '5432', Doris: '9030' }

function initialForm(source: DataSource | null): FormState {
  return {
    datasourceName: source?.datasourceName ?? '',
    datasourceType: source?.datasourceType ?? 'PostgreSQL',
    ip: source?.ip ?? '',
    port: source ? String(source.port) : defaultPorts.PostgreSQL,
    database: source?.database ?? '',
    schema: source?.schema ?? 'public',
    username: source?.username ?? '',
    password: '',
    sslMode: source?.sslMode ?? 'disable',
    description: source?.description ?? '',
    remark: source?.remark ?? '',
    validFlag: source?.validFlag ?? '0',
    projectIds: source?.projectIds ?? []
  }
}

function connectionChanged(source: DataSource, form: FormState) {
  return (
    form.ip.trim() !== source.ip ||
    Number(form.port) !== source.port ||
    form.username.trim() !== source.username ||
    form.sslMode !== source.sslMode
  )
}

export function DataSourceForm({
  source,
  canTest,
  onClose
}: {
  readonly source: DataSource | null
  readonly canTest: boolean
  readonly onClose: () => void
}) {
  const [form, setForm] = React.useState(() => initialForm(source))
  const [testState, setTestState] = React.useState<TestState>('untested')
  const [busy, setBusy] = React.useState(false)
  const [confirmDisabled, setConfirmDisabled] = React.useState(false)
  const busyRef = React.useRef(false)
  const queryClient = useQueryClient()
  const { hasPermission } = usePermission()
  const canAssign = hasPermission('da:dataSource:assign')
  const { query: projects, items: options } = useDataSourceProjects()
  const missingIds = form.projectIds.filter(id => !options.some(project => project.id === id))
  const requiresPassword = !source || !source.hasPassword || connectionChanged(source, form)
  const isDoris = form.datasourceType === 'Doris'
  const schema = (isDoris ? form.database : form.schema).trim()
  const port = Number(form.port)
  const host = form.ip.trim()
  const validHost = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host) && !host.includes('..')
  const valid = Boolean(
    form.datasourceName.trim() &&
    validHost &&
    form.database.trim() &&
    schema &&
    form.username.trim() &&
    form.description.trim() &&
    Number.isInteger(port) &&
    port >= 1 &&
    port <= 65535 &&
    (!requiresPassword || form.password) &&
    (form.validFlag === '0' || canTest)
  )

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(current => ({ ...current, [key]: value }))
    setTestState('untested')
  }

  function changeType(datasourceType: DataSourceType) {
    setForm(current => ({
      ...current,
      datasourceType,
      port:
        !current.port || current.port === defaultPorts[current.datasourceType]
          ? defaultPorts[datasourceType]
          : current.port,
      password: ''
    }))
    setTestState('untested')
  }

  function payload(forceDisabled = false): DataSourceInput {
    return {
      ...form,
      datasourceName: form.datasourceName.trim(),
      ip: form.ip.trim(),
      port,
      database: form.database.trim(),
      schema,
      username: form.username.trim(),
      password: form.password || null,
      description: form.description.trim(),
      validFlag: forceDisabled ? '0' : form.validFlag
    }
  }

  async function runTest() {
    try {
      await testDataSource(payload(), source?.id)
      setTestState('passed')
      return true
    } catch {
      setTestState('failed')
      return false
    }
  }

  async function test() {
    if (!valid || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await runTest()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function save(forceDisabled = false) {
    if (!valid || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await saveDataSource(source?.id ?? null, payload(forceDisabled))
      void queryClient.invalidateQueries({ queryKey: ['datasources'] })
      toast.add({ title: source ? '数据连接已更新' : '数据连接已创建', type: 'success' })
      onClose()
    } catch (error) {
      reportError(error, '保存数据连接失败')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function submit() {
    if (!valid || busyRef.current) return
    if (testState === 'failed') {
      setConfirmDisabled(true)
      return
    }
    // qData tests a new connection before creating it; a failed test can only be saved as disabled.
    if (!source && canTest && testState !== 'passed') {
      busyRef.current = true
      setBusy(true)
      let passed = false
      try {
        passed = await runTest()
      } finally {
        busyRef.current = false
        setBusy(false)
      }
      if (!passed) {
        setConfirmDisabled(true)
        return
      }
    }
    await save()
  }

  return (
    <>
      <EntityDrawer
        open
        onClose={onClose}
        title={source ? '编辑数据连接' : '新增数据连接'}
        width={42}
        closeDisabled={busy}
      >
        <form
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          onSubmit={event => {
            event.preventDefault()
            void submit()
          }}
        >
          <fieldset disabled={busy} className="min-h-0 flex-1 space-y-4 overflow-auto p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="datasource-name">数据源名称 *</Label>
                <Input
                  id="datasource-name"
                  required
                  maxLength={128}
                  value={form.datasourceName}
                  onChange={e => update('datasourceName', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-type">数据源类型 *</Label>
                <select
                  id="datasource-type"
                  className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                  value={form.datasourceType}
                  disabled={Boolean(source)}
                  onChange={e => changeType(e.target.value as DataSourceType)}
                >
                  {dataSourceTypes.map(type => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-host">主机地址 *</Label>
                <Input
                  id="datasource-host"
                  required
                  maxLength={253}
                  value={form.ip}
                  onChange={e => update('ip', e.target.value)}
                />
                {form.ip && !validHost && <p className="text-xs text-destructive">请输入有效的主机名或 IPv4 地址。</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-port">端口 *</Label>
                <Input
                  id="datasource-port"
                  type="number"
                  required
                  min={1}
                  max={65535}
                  value={form.port}
                  onChange={e => update('port', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-username">账号 *</Label>
                <Input
                  id="datasource-username"
                  required
                  maxLength={128}
                  value={form.username}
                  onChange={e => update('username', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-password">密码 {requiresPassword ? '*' : ''}</Label>
                <Input
                  id="datasource-password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={1024}
                  required={requiresPassword}
                  value={form.password ?? ''}
                  onChange={e => update('password', e.target.value)}
                  placeholder={source && !requiresPassword ? '留空以保留原密码' : '请输入密码'}
                />
                {source && (
                  <p className="text-xs text-muted-foreground">修改主机、端口、账号或 SSL 模式后须重新输入密码。</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-database">数据库名 *</Label>
                <Input
                  id="datasource-database"
                  required
                  maxLength={63}
                  disabled={Boolean(source)}
                  value={form.database}
                  onChange={e => update('database', e.target.value)}
                />
              </div>
              {!isDoris && (
                <div className="space-y-2">
                  <Label htmlFor="datasource-schema">Schema *</Label>
                  <Input
                    id="datasource-schema"
                    required
                    maxLength={63}
                    disabled={Boolean(source)}
                    value={form.schema}
                    onChange={e => update('schema', e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="datasource-ssl">SSL 模式</Label>
                <select
                  id="datasource-ssl"
                  className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                  value={form.sslMode}
                  onChange={e => update('sslMode', e.target.value as DataSourceSslMode)}
                >
                  <option value="disable">不启用</option>
                  <option value="require">加密连接</option>
                  <option value="verify-full">验证服务器证书和主机名</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="datasource-status">状态</Label>
                <select
                  id="datasource-status"
                  className="h-9 w-full rounded-lg border bg-background px-2 text-sm"
                  value={form.validFlag}
                  onChange={e => update('validFlag', e.target.value as '0' | '1')}
                >
                  <option value="0">停用</option>
                  <option value="1" disabled={!canTest}>
                    启用
                  </option>
                </select>
                {!canTest && <p className="text-xs text-muted-foreground">启用数据连接需要连接测试权限。</p>}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="datasource-description">描述 *</Label>
              <Textarea
                id="datasource-description"
                required
                maxLength={512}
                value={form.description}
                onChange={e => update('description', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>所属项目</Label>
              <p className="text-xs text-muted-foreground">可以暂不分配；仅已授权项目可发现表和列。</p>
              <p className="text-xs text-muted-foreground">分配项目需同时具备项目管理员身份及数据源分配权限。</p>
              {!canAssign && <p className="text-xs text-muted-foreground">当前没有数据源项目分配权限。</p>}
              {projects.isPending && <p className="text-sm">正在加载项目…</p>}
              {projects.isError && (
                <Button type="button" variant="outline" onClick={() => void projects.refetch()}>
                  项目加载失败，重试
                </Button>
              )}
              <div className="max-h-40 space-y-3 overflow-auto rounded-md border p-3">
                {options.map(project => (
                  <label key={project.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={form.projectIds.includes(project.id)}
                      disabled={
                        !canAssign ||
                        !hasProjectPermission(project, 'da:dataSource:assign') ||
                        (!form.projectIds.includes(project.id) && form.projectIds.length >= 100)
                      }
                      onCheckedChange={checked =>
                        update(
                          'projectIds',
                          checked
                            ? [...new Set([...form.projectIds, project.id])]
                            : form.projectIds.filter(id => id !== project.id)
                        )
                      }
                    />
                    {project.name}
                  </label>
                ))}
                {!projects.isPending && !projects.isError && options.length === 0 && (
                  <p className="text-sm text-muted-foreground">暂无可选项目</p>
                )}
                {missingIds.map(id => (
                  <label key={id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked
                      disabled={!canAssign}
                      onCheckedChange={checked => {
                        if (!checked)
                          update(
                            'projectIds',
                            form.projectIds.filter(projectId => projectId !== id)
                          )
                      }}
                    />
                    项目 {id}（未显示在当前项目列表）
                  </label>
                ))}
                {projects.hasNextPage && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={projects.isFetchingNextPage}
                    onClick={() => void projects.fetchNextPage()}
                  >
                    加载更多项目
                  </Button>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="datasource-remark">备注</Label>
              <Textarea
                id="datasource-remark"
                maxLength={512}
                value={form.remark}
                onChange={e => update('remark', e.target.value)}
              />
            </div>
            {testState === 'passed' && (
              <p role="status" className="text-sm">
                连接测试通过
              </p>
            )}
            {testState === 'failed' && (
              <p role="alert" className="text-sm text-destructive">
                连接测试未通过，请检查连接信息或网络。可确认后停用保存。
              </p>
            )}
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2 border-t p-4">
            {canTest && (
              <Button type="button" variant="outline" disabled={!valid || busy} onClick={() => void test()}>
                {busy ? '处理中…' : '测试连接'}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={!valid || busy}>
              {busy ? '处理中…' : '保存'}
            </Button>
          </div>
        </form>
      </EntityDrawer>
      <AlertDialog open={confirmDisabled} onOpenChange={setConfirmDisabled}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>连接测试未通过</AlertDialogTitle>
            <AlertDialogDescription>可以继续编辑，或将数据连接保存为停用状态。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={() => {
                setConfirmDisabled(false)
                void save(true)
              }}
            >
              停用并保存
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
