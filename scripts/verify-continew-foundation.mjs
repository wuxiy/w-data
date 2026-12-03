#!/usr/bin/env node
// Read-only smoke test against an isolated ContiNew Admin instance.
// The token must belong to a test tenant administrator with the baseline menus.
const base = process.env.WDATA_ADMIN_URL
const token = process.env.WDATA_ADMIN_TOKEN
const tenant = process.env.WDATA_ADMIN_TENANT_ID
if (!base || !token || tenant == null || !/^[0-9]+$/.test(tenant)) {
  console.error('Set WDATA_ADMIN_URL, WDATA_ADMIN_TOKEN and numeric WDATA_ADMIN_TENANT_ID.')
  process.exit(2)
}
const baseUrl = new URL(base)
if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password || baseUrl.pathname !== '/') {
  throw new Error('WDATA_ADMIN_URL must be an HTTP(S) origin without credentials or a path.')
}
const headers = { Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant }
const checks = [
  ['/auth/user/route', 'route'],
  ['/system/user?page=1&size=10'],
  ['/system/role/list'],
  ['/system/menu/tree'],
  ['/system/dept/tree'],
  ['/system/notice?page=1&size=10'],
  ['/system/file?page=1&size=10'],
  ['/system/dict/list'],
  ['/monitor/online?page=1&size=10'],
  ['/system/log?page=1&size=10'],
  ['/system/sms/log?page=1&size=10'],
  ['/tenant/management?page=1&size=10'],
  ['/tenant/package?page=1&size=10'],
  ['/open/app?page=1&size=10'],
  ['/user/message/unread'],
  ['/user/message/notice/unread'],
  ['/user/message/notice/unread/POPUP'],
  ['/dashboard/notice'],
  ['/dashboard/analysis/overview/pv'],
  ['/dashboard/analysis/overview/ip'],
  ['/dashboard/access/trend/7'],
  ['/dashboard/analysis/geo'],
  ['/dashboard/analysis/timeslot'],
  ['/dashboard/analysis/module'],
  ['/dashboard/analysis/os'],
  ['/dashboard/analysis/browser']
]
async function request(path, requestHeaders) {
  const response = await fetch(new URL(path, baseUrl), {
    headers: requestHeaders, redirect: 'error', signal: AbortSignal.timeout(20000)
  })
  let body
  try { body = await response.json() } catch { throw new Error(`${path}: non-JSON response (${response.status})`) }
  return { response, body }
}
let failures = 0
for (const [path, kind] of checks) {
  try {
    const { response, body } = await request(path, headers)
    if (!response.ok || body.success !== true) throw new Error(`HTTP ${response.status}, code ${body.code ?? 'unknown'}`)
    if (kind === 'route') {
      const flatten = (nodes) => (nodes || []).flatMap(node => [node, ...flatten(node.children)])
      const nodes = flatten(body.data)
      const paths = new Set(nodes.map(node => node.path))
      for (const required of ['/system/user', '/system/role', '/monitor/log', '/tenant/management', '/open/app', '/basic/project']) {
        if (!paths.has(required)) throw new Error(`missing baseline route ${required}`)
      }
      if (nodes.some(node => ['/schedule/job', '/schedule/log'].includes(node.path))) {
        throw new Error('legacy Snail Job route remains visible')
      }
    }
    console.log(`PASS ${path}`)
  } catch (error) {
    failures++
    console.error(`FAIL ${path}: ${error.message}`)
  }
}
try {
  const { response, body } = await request('/auth/user/route', {})
  if (response.ok && body.success === true) throw new Error('unauthenticated route request succeeded')
  console.log('PASS unauthenticated route denied')
} catch (error) {
  failures++
  console.error(`FAIL unauthenticated route denied: ${error.message}`)
}
console.log(`Checked ${checks.length + 1} requests; failures: ${failures}`)
if (failures) process.exitCode = 1
