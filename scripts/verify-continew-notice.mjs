#!/usr/bin/env node
// Writes and deletes synthetic notices; only run against a dedicated test tenant/database.
import { randomUUID } from 'node:crypto'

const { WDATA_ADMIN_URL: base, WDATA_ADMIN_TOKEN: token, WDATA_ADMIN_TENANT_ID: tenant,
  WDATA_CONFIRM_ISOLATED_TEST: confirmed } = process.env
if (confirmed !== '1' || !base || !token || tenant == null || !/^[0-9]+$/.test(tenant)) {
  console.error('Set WDATA_CONFIRM_ISOLATED_TEST=1 and WDATA_ADMIN_URL, WDATA_ADMIN_TOKEN, WDATA_ADMIN_TENANT_ID.')
  process.exit(2)
}
const origin = new URL(base)
if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== '/') {
  throw new Error('WDATA_ADMIN_URL must be an HTTP(S) origin without credentials or a path.')
}
const headers = { Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'Content-Type': 'application/json' }
const created = []
async function request(path, method = 'GET', body) {
  const response = await fetch(new URL(path, origin), {
    method, headers, redirect: 'error', signal: AbortSignal.timeout(20000),
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const result = await response.json()
  if (!response.ok || result.success !== true) {
    throw new Error(`${method} ${path}: HTTP ${response.status}, code ${result.code ?? 'unknown'}`)
  }
  return result.data
}
try {
  const me = await request('/wdata-identity/me')
  const baseNotice = {
    title: `wdata_test_${randomUUID()}`, content: 'Synthetic test data',
    type: '1', noticeScope: 2, noticeMethods: [2], isTiming: false, isTop: false, status: 3
  }
  for (const userId of [String(me.id), '999999999999999999']) {
    const result = await request('/system/notice', 'POST', {
      ...baseNotice, title: `${baseNotice.title}_${created.length}`, noticeUsers: [userId]
    })
    const noticeId = result?.id ?? result
    if (typeof noticeId === 'number' && !Number.isSafeInteger(noticeId)) throw new Error('Unsafe notice ID; inspect the test tenant for cleanup.')
    if (!/^[0-9]+$/.test(String(noticeId))) throw new Error('Invalid notice ID; inspect the test tenant for cleanup.')
    created.push(String(noticeId))
  }
  const popup = (await request('/user/message/notice/unread/POPUP')).map(String)
  const system = (await request('/user/message/notice/unread/SYSTEM_MESSAGE')).map(String)
  if (!popup.includes(created[0]) || popup.includes(created[1]) || system.includes(created[0])) {
    throw new Error('Notice recipient or numeric notification method filter mismatch.')
  }
  console.log('PASS notice creation and recipient/method filters')
  await request(`/user/message/notice/${created[0]}`)
  const after = (await request('/user/message/notice/unread/POPUP')).map(String)
  if (after.includes(created[0])) throw new Error('Read notice remained unread.')
  console.log('PASS notice read state')
} finally {
  if (created.length) {
    await request('/system/notice', 'DELETE', { ids: created })
    console.log('PASS synthetic notice cleanup')
  }
}
