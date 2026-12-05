import { connect, createServer, type Server, type Socket } from 'node:net'

import { expect, test, type Page, type WebSocket } from '@playwright/test'

import { loginViaUi } from './helpers'

const PROXY_HOST = '127.0.0.1'
const PROXY_PORT = 18123
const PUSH_TIMEOUT_MS = 10_000
const RECONNECT_TIMEOUT_MS = 15_000
const ACCESS_TOKEN_KEY = 'continew.access-token'
const TENANT_ID_KEY = 'continew.tenant-id'

interface Session {
  accessToken: string | null
  tenantId: string | null
}

interface MessageSocket {
  url: string
  texts: string[]
  closed: boolean
}

interface DisconnectionProxy {
  listen: () => Promise<void>
  dropConnections: () => void
  close: () => Promise<void>
}

/**
 * 只监听 127.0.0.1:18123 的 TCP 转发代理：登记全部活动连接，`dropConnections` 销毁它们来模拟网络中断。
 * 浏览器看到的是异常断线，重连后的重新握手由页面自己完成。
 */
function startDisconnectionProxy(target: { host: string; port: number }): DisconnectionProxy {
  const sockets = new Set<Socket>()
  const server: Server = createServer(client => {
    const upstream = connect({ host: target.host, port: target.port })
    sockets.add(client)
    sockets.add(upstream)
    const drop = () => {
      client.destroy()
      upstream.destroy()
    }
    client.on('error', drop)
    upstream.on('error', drop)
    client.on('close', () => upstream.destroy())
    upstream.on('close', () => client.destroy())
    client.pipe(upstream)
    upstream.pipe(client)
  })
  return {
    listen: () =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(PROXY_PORT, PROXY_HOST, () => {
          server.off('error', reject)
          resolve()
        })
      }),
    dropConnections: () => {
      for (const socket of sockets) socket.destroy()
      sockets.clear()
    },
    close: () =>
      new Promise<void>(resolve => {
        for (const socket of sockets) socket.destroy()
        sockets.clear()
        server.close(() => resolve())
      })
  }
}

/** 消息 WebSocket 以 `/api/websocket` 结尾；Vite HMR 的连接不在其列。 */
function isMessageSocket(url: string): boolean {
  try {
    return url.startsWith('ws') && new URL(url).pathname.endsWith('/api/websocket')
  } catch {
    return false
  }
}

/** 登记页面打开的消息 WebSocket。`page.on('websocket')` 对失败的握手也会触发，所以连接成功以收到文本帧为准。 */
function trackMessageSockets(page: Page): MessageSocket[] {
  const sockets: MessageSocket[] = []
  page.on('websocket', (socket: WebSocket) => {
    const url = socket.url()
    if (!isMessageSocket(url)) return
    const entry: MessageSocket = { url, texts: [], closed: false }
    sockets.push(entry)
    socket.on('framereceived', frame => entry.texts.push(String(frame.payload)))
    socket.on('close', () => {
      entry.closed = true
    })
  })
  return sockets
}

/** 从页面存储取出访问令牌与租户 ID，只留在测试进程内存里。 */
async function readSession(page: Page): Promise<Session> {
  return page.evaluate(
    ([tokenKey, tenantKey]) => {
      const read = (key: string) => window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
      return { accessToken: read(tokenKey), tenantId: read(tenantKey) }
    },
    [ACCESS_TOKEN_KEY, TENANT_ID_KEY] as const
  )
}

/** 以给定会话调用“全部已读”，让 Admin 向该会话的全部消息连接推送未读数。 */
async function triggerPush(admin: URL, session: Session): Promise<void> {
  const response = await fetch(new URL('/user/message/readAll', admin), {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${session.accessToken}`, 'X-Tenant-Id': session.tenantId ?? '' },
    signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
  })
  const envelope = (await response.json().catch(() => null)) as { success?: boolean } | null
  if (!response.ok || envelope?.success !== true) {
    throw new Error(`触发推送失败：HTTP ${response.status}`)
  }
}

/**
 * 触发推送直到候选连接之一收到文本帧。握手可能晚于推送（服务端在连接建立后才登记它），
 * 所以在期限内允许重复触发；收到文本帧即证明该连接已完成认证。
 */
async function pushUntilText(
  candidates: () => MessageSocket[],
  admin: URL,
  session: Session,
  timeout: number,
  what: string
): Promise<void> {
  await expect
    .poll(
      async () => {
        const current = candidates()
        if (current.every(entry => entry.texts.length === 0)) await triggerPush(admin, session)
        return current.some(entry => entry.texts.length > 0)
      },
      { timeout, message: what }
    )
    .toBe(true)
}

test('消息 WebSocket 的 URL 不携带令牌，断线后重新握手并恢复推送', async ({ page }) => {
  const adminUrl = process.env.WDATA_ADMIN_URL
  if (!adminUrl) throw new Error('需要 WDATA_ADMIN_URL 指向运行中的隔离 Admin')
  const admin = new URL(adminUrl)
  // 与其余回归一致：不让任何请求经开发代理逃到真实的 ContiNew Hub
  await page.route(
    url => url.pathname.startsWith('/hub/'),
    route => route.abort('blockedbyclient')
  )

  const sockets = trackMessageSockets(page)
  const proxy = startDisconnectionProxy({
    host: admin.hostname,
    port: Number(admin.port || (admin.protocol === 'https:' ? 443 : 80))
  })
  await proxy.listen()
  try {
    await loginViaUi(page)

    const openedBeforeDrop = () => sockets.slice()
    // 开发模式（StrictMode）可能留下一两条被页面主动关闭的连接：以收到推送的那一条为第一条
    await expect
      .poll(() => sockets.length, { timeout: PUSH_TIMEOUT_MS, message: '登录后没有打开消息连接' })
      .toBeGreaterThan(0)
    const session = await readSession(page)
    expect(session.accessToken, '页面存储里应有访问令牌').toBeTruthy()
    await pushUntilText(openedBeforeDrop, admin, session, PUSH_TIMEOUT_MS, '第一条连接未在 10 秒内收到推送')
    const first = openedBeforeDrop().find(entry => entry.texts.length > 0)
    if (!first) throw new Error('没有找到收到推送的第一条连接')

    // 1. 第一条消息连接的 URL 查询串为空
    expect(new URL(first.url).search).toBe('')

    // 3. 代理销毁全部活动连接后，第一条连接关闭，15 秒内出现第二条消息连接
    const openedCount = sockets.length
    proxy.dropConnections()
    await expect.poll(() => first.closed, { timeout: PUSH_TIMEOUT_MS }).toBe(true)
    await expect
      .poll(() => sockets.length, { timeout: RECONNECT_TIMEOUT_MS, message: '15 秒内没有出现重连的消息连接' })
      .toBeGreaterThan(openedCount)
    const reconnected = () => sockets.slice(openedCount)
    expect(reconnected().length).toBeGreaterThanOrEqual(1)
    for (const { url } of reconnected()) expect(new URL(url).search).toBe('')

    // 4. 再次触发推送，第二条连接在 10 秒内收到文本帧
    await pushUntilText(reconnected, admin, session, PUSH_TIMEOUT_MS, '第二条连接未在 10 秒内收到推送')

    // 5. 全程收集到的消息 WebSocket URL 都不含 token
    expect(sockets.length).toBeGreaterThanOrEqual(2)
    for (const { url } of sockets) expect(url).not.toContain('token')
    // 只输出数量，不输出 URL 或令牌
    console.log(
      `消息连接：断线前 ${openedCount} 条（含页面主动关闭的开发模式连接），断线后 ${reconnected().length} 条；URL 查询串均为空且不含 token`
    )
  } finally {
    await proxy.close()
  }
})
