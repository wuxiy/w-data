import { expect, test, type Page } from '@playwright/test'

import { apiCall, loginViaUiAs, requireData } from './member-api'
import { discardPageContentOnFailure, fillPasswordSafely, responseFailure } from './safe-diagnostics'
import { passwordInput } from './selectors'

/*
 * 泄漏回归（WI19）：合成哨兵证实过的三条泄漏路径，在真实套件用的同一段代码上重放故障——
 *   (1) 密码填写失败：口令不得进入 reporter 输出与测试产物；
 *   (2) 服务端异常消息（含界面上的错误提示）：不得进入错误对象、reporter 输出与测试产物（error-context.md）；
 *   (3) 见 e2e/safe-diagnostics.check.mjs：WI17 探针面对带哨兵 msg 的桩服务与把哨兵写到 stderr 的 SQL 通道。
 *
 * 只经驱动运行：在 apps/web 内执行 `pnpm e2e:diagnostics`（需 WDATA_E2E_BROWSER 指向系统 Chrome）。
 * 驱动在运行时生成哨兵并经环境传入，跑完后扫描 reporter 输出与 test-results；这里不使用任何真实凭据。
 * 页面由路由拦截在内存里提供，不启动开发服务器，也不需要后端。标了“必须失败”的用例是故意失败的：
 * 只有真实的失败才会经过 reporter 与 error-context.md 这两条路径。
 */

const PASSWORD = process.env.WDIAG_SENTINEL_PASSWORD
const MESSAGE = process.env.WDIAG_SENTINEL_MESSAGE
const STUB_URL = process.env.WDIAG_STUB_URL
test.skip(!PASSWORD || !MESSAGE || !STUB_URL, '哨兵与桩服务地址缺失：在 apps/web 内经 pnpm e2e:diagnostics 运行')

// 与权限套件相同的失败处理：没有它，断言失败时页面的可访问性快照（密码框的值、服务端消息）会落盘。
test.afterEach(async ({ page }, testInfo) => {
  await discardPageContentOnFailure(page, testInfo)
})

const LOGIN_PAGE = (
  mode: string
): string => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>登录</title></head>
<body>
  <form id="form">
    <label for="username">用户名</label><input id="username" name="username">
    <label for="password">密码</label><input id="password" name="password" type="password">
    <button type="submit">登录</button>
  </form>
  <div id="toast"></div>
  <script>
    // 照登录表单的行为：提交后密码框不清空，服务端消息以提示条显示在页面上。
    const showToast = () => {
      document.getElementById('toast').setAttribute('role', 'alert')
      document.getElementById('toast').textContent = window.__diag.message
    }
    if (${JSON.stringify(mode)} === 'fill-fails') document.getElementById('password').disabled = true
    if (${JSON.stringify(mode)} === 'filled') {
      document.getElementById('password').value = window.__diag.password
      showToast()
    }
    document.getElementById('form').addEventListener('submit', event => { event.preventDefault(); showToast() })
  </script>
</body></html>`

async function installLoginPage(page: Page, mode: 'fill-fails' | 'login-rejected' | 'filled'): Promise<void> {
  await page.addInitScript(
    arg => {
      ;(window as unknown as { __diag: unknown }).__diag = arg
    },
    { message: MESSAGE, password: PASSWORD }
  )
  await page.route('http://localhost:5173/**', route =>
    route.request().url() === 'http://localhost:5173/auth/login'
      ? route.fulfill({ contentType: 'text/html', body: LOGIN_PAGE(mode) })
      : route.fulfill({ status: 404, body: '' })
  )
}

async function failureOf(action: () => Promise<unknown>): Promise<Error> {
  try {
    await action()
  } catch (error) {
    return error as Error
  }
  throw new Error('预期失败的操作却成功了')
}

const wholeError = (error: Error): string => `${error.name}\n${error.message}\n${error.stack ?? ''}`

test('自检：错误对象不含哨兵，且故障注入确实发生', async ({ page }) => {
  // 故障注入有效：桩服务对任何请求都回 HTTP 200 + success:false + 哨兵 msg。
  const res = await apiCall(STUB_URL!, { token: 'diag-token', tenantId: '0' }, 'GET', '/wdata/datasources/1')
  expect(res.status).toBe(200)
  expect(res.envelope?.success).toBe(false)
  expect(res.envelope?.msg).toBe(MESSAGE)

  const rejected = await failureOf(() =>
    requireData(STUB_URL!, { token: 'diag-token', tenantId: '0' }, 'POST', '/wdata/datasources', {}, '创建数据源')
  )
  expect(rejected.message).toBe('创建数据源 失败：HTTP 200')
  expect(wholeError(rejected)).not.toContain(MESSAGE!)
  expect(wholeError(responseFailure('标签', 503))).not.toContain(MESSAGE!)

  await installLoginPage(page, 'fill-fails')
  await page.goto('/auth/login')
  const notFilled = await failureOf(() => fillPasswordSafely(passwordInput(page), PASSWORD!, 300))
  expect(notFilled.message).toBe('密码输入失败')
  expect(wholeError(notFilled)).not.toContain(PASSWORD!)
  expect(notFilled).not.toHaveProperty('cause')
})

test('[必须失败] 密码填写失败', async ({ page }) => {
  await installLoginPage(page, 'fill-fails')
  await loginViaUiAs(page, 'diag_member', PASSWORD!)
})

test('[必须失败] 登录被拒后断言失败', async ({ page }) => {
  await installLoginPage(page, 'login-rejected')
  await loginViaUiAs(page, 'diag_member', PASSWORD!)
})

test('[必须失败] 测试超时', async ({ page }) => {
  test.setTimeout(4_000)
  await installLoginPage(page, 'filled')
  await page.goto('/auth/login')
  await expect(page.getByRole('alert')).toHaveText(MESSAGE!, { timeout: 1_000 })
  // 页面停着，直到超时：带快照的断言错误来不及在 afterEach 之前到达，只能靠关闭页面。
  await new Promise<never>(() => {})
})

test('[必须失败] 服务端消息', async () => {
  await requireData(STUB_URL!, { token: 'diag-token', tenantId: '0' }, 'POST', '/wdata/datasources', {}, '创建数据源')
})
