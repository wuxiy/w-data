import { constants, createPublicKey, publicEncrypt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'

import { expect, type Page } from '@playwright/test'

import { fillPasswordSafely, responseFailure } from './safe-diagnostics'
import { loginButton, passwordInput, usernameInput } from './selectors'

/*
 * 普通成员套件经接口准备与断言时用的客户端，以及成员的界面登录（WI19）。
 * 放在用例文件之外，是为了让泄漏回归（safe-diagnostics.spec.ts）能直接调用这里同一段代码：
 * 服务端返回的 msg、code 与响应体都不可信，任何失败路径都不得把它们带进错误对象。
 */

export interface Envelope<T> {
  success: boolean
  code: string
  msg: string
  data: T
}

export interface Session {
  token: string
  tenantId: string
}

export function readPublicClientConfig(): { clientId: string; publicKey: string } {
  const envFile = fileURLToPath(new URL('../.env.development', import.meta.url))
  const values: Record<string, string> = {}
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(VITE_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (!match) continue
    const quoted = /^(['"])(.*)\1$/.exec(match[2])
    values[match[1]] = quoted ? quoted[2] : match[2].replace(/\s+#.*$/, '').trim()
  }
  const clientId = values.VITE_CLIENT_ID
  const publicKey = values.VITE_APP_RSA_PUBLIC_KEY
  if (!clientId || !publicKey) {
    throw new Error('apps/web/.env.development 必须定义 VITE_CLIENT_ID 与 VITE_APP_RSA_PUBLIC_KEY')
  }
  return { clientId, publicKey }
}

export function encryptPassword(publicKey: string, password: string): string {
  const pem = ['-----BEGIN PUBLIC KEY-----', ...(publicKey.match(/.{1,64}/g) ?? []), '-----END PUBLIC KEY-----'].join(
    '\n'
  )
  return publicEncrypt(
    { key: createPublicKey(pem), padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(password, 'utf8')
  ).toString('base64')
}

export function httpRequest(
  baseUrl: string,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body), 'utf8')
    const req = http.request(
      new URL(path, baseUrl),
      {
        method,
        headers: {
          Accept: 'application/json',
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
          ...headers
        }
      },
      res => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
        })
      }
    )
    req.setTimeout(30_000, () => req.destroy(new Error(`${method} ${path} 超时`)))
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

export async function apiCall(
  baseUrl: string,
  session: Session | null,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; envelope: Envelope<unknown> | null }> {
  const headers: Record<string, string> = {}
  if (session) {
    headers.Authorization = `Bearer ${session.token}`
    headers['X-Tenant-Id'] = session.tenantId
  }
  const res = await httpRequest(baseUrl, method, path, headers, body)
  let envelope: Envelope<unknown> | null = null
  try {
    envelope = JSON.parse(res.body) as Envelope<unknown>
  } catch {
    // 非 JSON 响应保持 null，由调用方断言状态码。
  }
  return { status: res.status, envelope }
}

export async function requireData(
  baseUrl: string,
  session: Session | null,
  method: string,
  path: string,
  body: unknown,
  what: string
): Promise<unknown> {
  const res = await apiCall(baseUrl, session, method, path, body)
  if (res.status !== 200 || res.envelope?.success !== true) {
    throw responseFailure(`${what} 失败`, res.status)
  }
  return res.envelope.data
}

export async function memberSession(page: Page): Promise<Session> {
  const token = await page.evaluate(
    () => localStorage.getItem('continew.access-token') ?? sessionStorage.getItem('continew.access-token')
  )
  const tenantId = await page.evaluate(
    () => localStorage.getItem('continew.tenant-id') ?? sessionStorage.getItem('continew.tenant-id')
  )
  if (!token || tenantId == null) throw new Error('浏览器会话里没有访问令牌或租户编号')
  return { token, tenantId }
}

export async function loginViaUiAs(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/auth/login')
  await usernameInput(page).fill(username)
  await fillPasswordSafely(passwordInput(page), password)
  await loginButton(page).click()
  await expect(page).toHaveURL(/\/dashboard/)
}
