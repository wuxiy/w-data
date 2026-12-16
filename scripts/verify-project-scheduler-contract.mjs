#!/usr/bin/env node
// Project scheduler-contract probe (WI35). Run ONLY against an isolated Admin instance and an isolated
// business service, both on loopback, with a disposable business database and the scheduler integration
// switched off (WDATA_DS_ENABLED=false); it creates and deletes its own synthetic project and edits only
// that project's scheduler association row.
//
// Four checks, in order:
//   1. a fresh project has exactly one PENDING association row, and both the list and the detail
//      endpoint report schedulerStatus=PENDING with schedulerCanRecheck=true on the detail
//   2. recheck on a PENDING row is refused (409, fixed message)
//   3. after the row is set to FAILED through SQL (synthetic target and attempt ids), the detail shows
//      FAILED, recheck succeeds and the detail shows UNKNOWN
//   4. deleting the project while UNKNOWN is refused (409, fixed message); once the row is PENDING again
//      with an empty project code, deletion succeeds and the project row carries del_flag=1
//
// Login and the SQL channel self-check are prerequisites, not checks. It never prints tokens or
// passwords: the lines it produces stay in one buffer until the end, and that buffer is scanned for
// the login password and the session token before any of it is printed; a hit exits non-zero without
// printing the buffer. Exit codes: 0 all checks passed, 1 at least one check failed (cleanup still
// runs and leftovers are reported), 2 setup failed.
import { constants, createPublicKey, publicEncrypt, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REQUEST_TIMEOUT_MS = 20_000

class ProbeError extends Error {}

const required = ['WDATA_ADMIN_URL', 'WDATA_BUSINESS_URL', 'E2E_USERNAME', 'E2E_PASSWORD', 'WDATA_PROBE_SQL_COMMAND']
const missing = required.filter(name => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing environment: ${missing.join(', ')}.`)
  process.exit(2)
}

let sqlCommand
try {
  sqlCommand = JSON.parse(process.env.WDATA_PROBE_SQL_COMMAND)
} catch {
  console.error('WDATA_PROBE_SQL_COMMAND must be a JSON array describing one command prefix.')
  process.exit(2)
}
if (!Array.isArray(sqlCommand) || sqlCommand.length === 0 || sqlCommand.some(part => typeof part !== 'string')) {
  console.error('WDATA_PROBE_SQL_COMMAND must be a non-empty JSON array of strings.')
  process.exit(2)
}

function parseOrigin(name) {
  const url = new URL(process.env[name])
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/') {
    console.error(`${name} must be an HTTP(S) origin without credentials or a path.`)
    process.exit(2)
  }
  return url
}

const adminUrl = parseOrigin('WDATA_ADMIN_URL')
const businessUrl = parseOrigin('WDATA_BUSINESS_URL')
const adminModule = adminUrl.protocol === 'https:' ? https : http
const businessModule = businessUrl.protocol === 'https:' ? https : http

// The Admin dev configuration allows the refresh cookie only for this origin; logout with a cookie
// is rejected without it.
const ALLOWED_ORIGIN = process.env.WDATA_ADMIN_ALLOWED_ORIGIN ?? 'http://localhost:5173'

let schemaName = null
let tenantId = null
let projectId = null
let loginContext = null

// Nothing is printed while the checks run: every line goes into one buffer, which is scanned for the
// login password and the session token before a single line leaves the process.
const transcript = []
function emit(line) {
  transcript.push(line)
}

function base64Url(value) {
  return Buffer.from(value, 'utf8').toString('base64url')
}

/** Reads the public client id and RSA public key the workbench uses for login (non-secret config). */
function readPublicClientConfig() {
  const envFile = fileURLToPath(new URL('../apps/web/.env.development', import.meta.url))
  const values = {}
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(VITE_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (!match) continue
    const quoted = /^(['"])(.*)\1$/.exec(match[2])
    values[match[1]] = quoted ? quoted[2] : match[2].replace(/\s+#.*$/, '').trim()
  }
  const { VITE_CLIENT_ID: clientId, VITE_APP_RSA_PUBLIC_KEY: publicKey } = values
  if (!clientId || !publicKey) {
    throw new ProbeError('apps/web/.env.development must define VITE_CLIENT_ID and VITE_APP_RSA_PUBLIC_KEY')
  }
  return { clientId, publicKey }
}

/** Encrypts the password with RSA PKCS#1 v1.5, as `apps/web/src/lib/crypto.ts` does. */
function encryptPassword(publicKey, password) {
  const pem = [
    '-----BEGIN PUBLIC KEY-----',
    ...(publicKey.match(/.{1,64}/g) ?? []),
    '-----END PUBLIC KEY-----'
  ].join('\n')
  const encrypted = publicEncrypt(
    { key: createPublicKey(pem), padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(password, 'utf8')
  )
  return encrypted.toString('base64')
}

function request(baseUrl, httpModule, { method, path, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body), 'utf8')
    const req = httpModule.request(
      baseUrl,
      {
        method,
        path,
        headers: {
          Accept: 'application/json',
          Origin: ALLOWED_ORIGIN,
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
          ...headers
        }
      },
      res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            setCookies: res.headers['set-cookie'] ?? [],
            body: Buffer.concat(chunks).toString('utf8')
          })
        })
      }
    )
    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new ProbeError(`${method} ${path}: no answer within ${REQUEST_TIMEOUT_MS} ms`))
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function parseEnvelope(response) {
  try {
    return JSON.parse(response.body)
  } catch {
    return null
  }
}

async function login(username, password) {
  const { clientId, publicKey } = readPublicClientConfig()
  const response = await request(adminUrl, adminModule, {
    method: 'POST',
    path: '/auth/login',
    body: { clientId, authType: 'ACCOUNT', username, password: encryptPassword(publicKey, password) }
  })
  const envelope = parseEnvelope(response)
  const accessToken = envelope?.data?.accessToken
  if (response.status !== 200 || envelope?.success !== true || typeof accessToken !== 'string') {
    throw new ProbeError(`login failed: HTTP ${response.status}`)
  }
  const tenant = envelope.data.tenantId == null ? process.env.WDATA_ADMIN_TENANT_ID : String(envelope.data.tenantId)
  if (tenant == null || !/^[0-9]+$/.test(tenant)) {
    throw new ProbeError('the login response carries no tenant id; set WDATA_ADMIN_TENANT_ID')
  }
  return { accessToken, tenantId: tenant, setCookies: response.setCookies }
}

/** Sends SQL through the documented channel; non-zero exit is a hard ProbeError. */
function runSql(sql) {
  const result = spawnSync(sqlCommand[0], sqlCommand.slice(1), { input: sql, encoding: 'utf8' })
  if (result.error) throw new ProbeError('SQL 通道不可用')
  if (result.status !== 0) {
    throw new ProbeError(`SQL 通道返回非零退出码 ${result.status}`)
  }
  return String(result.stdout)
}

/** The probe's own association row; every statement is scoped to the tenant and project it created. */
function linkRow(setters) {
  return runSql(`UPDATE ${schemaName}.wdata_scheduler_project SET ${setters} `
    + `WHERE tenant_id=${tenantId} AND project_id=${projectId};`).trim()
}

function linkStatus() {
  return runSql(`SELECT status FROM ${schemaName}.wdata_scheduler_project `
    + `WHERE tenant_id=${tenantId} AND project_id=${projectId};`).split('\n').map(line => line.trim()).filter(Boolean)
}

function projectColumn(column) {
  const value = runSql(`SELECT ${column} FROM ${schemaName}.att_project `
    + `WHERE tenant_id=${tenantId} AND id=${projectId};`).trim()
  return value === '' ? null : value.split('\n')[0].trim()
}

/** Brings the row back to the only state in which the project may be deleted. */
function makeDeletable() {
  linkRow("status='PENDING',target_id=NULL,attempt_id=NULL,remote_code=NULL,attempted_at=NULL,"
    + 'checked_at=NULL,reason=NULL')
}

async function main() {
  const results = []
  const total = 4
  const runCheck = async (n, title, expected, action) => {
    let observed
    let passed = false
    try {
      observed = await action()
      passed = true
    } catch (error) {
      observed = error instanceof ProbeError ? error.message : '操作异常（不输出未经信任的错误内容）'
    }
    results.push(passed)
    emit(`检查 ${n}/${total} ${title}`)
    emit(`  预期：${expected}`)
    emit(`  观察：${observed}`)
    emit(`  结果：${passed ? 'PASS' : 'FAIL'}`)
    return passed
  }

  // --- prerequisites: failure here is exit 2 and no synthetic data exists yet ---
  loginContext = await login(process.env.E2E_USERNAME, process.env.E2E_PASSWORD)
  tenantId = loginContext.tenantId
  const apiHeaders = { Authorization: `Bearer ${loginContext.accessToken}`, 'X-Tenant-Id': tenantId }
  const userId = await currentUserId(apiHeaders)

  const business = async ({ method, path, body }) =>
    request(businessUrl, businessModule, { method, path, headers: apiHeaders, body })

  const one = runSql('SELECT 1;')
  if (one.trim() !== '1') throw new ProbeError('SELECT 1 未返回 1')
  const schemas = runSql(`SELECT table_schema FROM information_schema.tables `
    + `WHERE table_name='wdata_scheduler_project';`).split('\n').map(line => line.trim()).filter(Boolean)
  if (schemas.length !== 1) throw new ProbeError(`wdata_scheduler_project 所在模式数是 ${schemas.length}，不是恰好一个`)
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schemas[0])) throw new ProbeError('模式名形态异常')
  schemaName = schemas[0]

  try {
    await runCheck(1, '新建项目后的待关联记录与接口字段',
      '库里恰有一条 PENDING 关联行；列表与详情的 schedulerStatus 都是 PENDING；详情的 schedulerCanRecheck 为 true', async () => {
        const name = `wi35_probe_${base64Url(randomBytes(8))}`
        const created = await business({
          method: 'POST',
          path: '/wdata/projects',
          body: {
            name,
            managerId: userId,
            description: 'WI35 调度契约探针的合成项目',
            validFlag: '1',
            remark: null
          }
        })
        const createdEnvelope = parseEnvelope(created)
        const id = createdEnvelope?.data?.id
        if (created.status !== 200 || createdEnvelope?.success !== true || !/^[0-9]+$/.test(String(id))) {
          throw new ProbeError(`POST /wdata/projects: HTTP ${created.status}`)
        }
        projectId = String(id)
        const rows = linkStatus()
        if (rows.length !== 1 || rows[0] !== 'PENDING') {
          throw new ProbeError(`关联行是 ${rows.length} 条，取值 [${rows.join(', ')}]`)
        }
        const list = await business({ method: 'GET', path: `/wdata/projects?name=${encodeURIComponent(name)}` })
        const listEnvelope = parseEnvelope(list)
        const listed = listEnvelope?.data?.list ?? []
        if (list.status !== 200 || listEnvelope?.success !== true || listEnvelope?.data?.total !== 1
          || listed.length !== 1 || String(listed[0]?.id) !== projectId
          || listed[0]?.schedulerStatus !== 'PENDING') {
          throw new ProbeError(`GET /wdata/projects: HTTP ${list.status}，列表项与预期不符`)
        }
        const detail = await business({ method: 'GET', path: `/wdata/projects/${projectId}` })
        const project = parseEnvelope(detail)?.data
        if (detail.status !== 200 || project?.schedulerStatus !== 'PENDING' || project?.schedulerCanRecheck !== true) {
          throw new ProbeError(`GET /wdata/projects/${projectId}: HTTP ${detail.status}，详情字段与预期不符`)
        }
        return `恰有一条 PENDING 关联行；列表与详情都是 PENDING，schedulerCanRecheck 为 true；项目编号 ${projectId}`
      })

    await runCheck(2, 'PENDING 下调用重新核验', '被拒（冲突），文案「当前关联状态无需重新核验」', async () => {
      const response = await business({ method: 'POST', path: `/wdata/projects/${projectId}/scheduler/recheck` })
      const envelope = parseEnvelope(response)
      if (response.status !== 409 || envelope?.success !== false || envelope?.msg !== '当前关联状态无需重新核验') {
        throw new ProbeError(`POST …/scheduler/recheck: HTTP ${response.status}，响应与预期不符`)
      }
      return '返回 409，文案「当前关联状态无需重新核验」'
    })

    await runCheck(3, 'FAILED 下重新核验只把状态改回 UNKNOWN',
      '详情显示 FAILED；重新核验成功；详情变为 UNKNOWN', async () => {
        const marked = linkRow(`status='FAILED',target_id='wi35-probe-target',attempt_id='${randomUUID()}',`
          + "reason='NAME_OR_MARKER_CONFLICT',checked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP")
        if (marked !== 'UPDATE 1') throw new ProbeError(`把关联行改为 FAILED 的影响行标记是 ${marked}`)
        const before = await business({ method: 'GET', path: `/wdata/projects/${projectId}` })
        if (before.status !== 200 || parseEnvelope(before)?.data?.schedulerStatus !== 'FAILED') {
          throw new ProbeError(`GET /wdata/projects/${projectId}: HTTP ${before.status}，详情未显示 FAILED`)
        }
        const recheck = await business({ method: 'POST', path: `/wdata/projects/${projectId}/scheduler/recheck` })
        const recheckEnvelope = parseEnvelope(recheck)
        if (recheck.status !== 200 || recheckEnvelope?.success !== true) {
          throw new ProbeError(`POST …/scheduler/recheck: HTTP ${recheck.status}`)
        }
        const after = await business({ method: 'GET', path: `/wdata/projects/${projectId}` })
        if (after.status !== 200 || parseEnvelope(after)?.data?.schedulerStatus !== 'UNKNOWN') {
          throw new ProbeError(`GET /wdata/projects/${projectId}: HTTP ${after.status}，详情未变为 UNKNOWN`)
        }
        return '详情 FAILED → 重新核验 200 → 详情 UNKNOWN'
      })

    await runCheck(4, 'UNKNOWN 阻止删除，改回 PENDING 且编号为空后可删除',
      '409 与文案「调度项目已关联或结果待确认，暂不能删除」；改回后删除成功且 del_flag 为 1', async () => {
        const refused = await business({ method: 'DELETE', path: `/wdata/projects/${projectId}` })
        const refusedEnvelope = parseEnvelope(refused)
        if (refused.status !== 409 || refusedEnvelope?.success !== false
          || refusedEnvelope?.msg !== '调度项目已关联或结果待确认，暂不能删除') {
          throw new ProbeError(`DELETE /wdata/projects/${projectId}: HTTP ${refused.status}，响应与预期不符`)
        }
        makeDeletable()
        const code = projectColumn('COALESCE(code, \'<null>\')')
        if (code !== '<null>') throw new ProbeError('项目的 code 不为空')
        const deleted = await business({ method: 'DELETE', path: `/wdata/projects/${projectId}` })
        const deletedEnvelope = parseEnvelope(deleted)
        if (deleted.status !== 200 || deletedEnvelope?.success !== true) {
          throw new ProbeError(`DELETE /wdata/projects/${projectId}: HTTP ${deleted.status}`)
        }
        const flag = projectColumn('del_flag')
        if (flag !== '1') throw new ProbeError(`删除后 del_flag 是 ${flag}`)
        return '409 与预期文案；改回 PENDING 且 code 为空后删除 200，库里 del_flag 为 1'
      })
  } finally {
    // Cleanup runs on check failure too: put the row back to PENDING, then delete the project.
    if (projectId != null && schemaName != null) {
      const leftovers = []
      try {
        makeDeletable()
        const del = await business({ method: 'DELETE', path: `/wdata/projects/${projectId}` })
        if (del.status !== 200) leftovers.push(`项目 ${projectId} 删除返回 HTTP ${del.status}`)
      } catch {
        leftovers.push(`项目 ${projectId} 未能删除`)
      }
      if (leftovers.length) emit(`清理后有残留：${leftovers.join('；')}`)
      else emit('清理完成（项目已删除）')
      projectId = null
    }
    // Logout so the access token stops working; never fail the run for logout errors.
    if (loginContext != null) {
      try {
        const cookies = loginContext.setCookies.map(cookie => cookie.split(';')[0]).join('; ')
        await request(adminUrl, adminModule, {
          method: 'POST',
          path: '/auth/logout',
          headers: { Authorization: `Bearer ${loginContext.accessToken}`, Cookie: cookies }
        })
      } catch { /* logout is best-effort */ }
    }
  }

  const failed = results.filter(passed => !passed).length
  transcript.push(`${results.length - failed}/${results.length} checks passed.`)
  // Self-check last, on everything about to be printed: the buffer must carry neither secret, or
  // nothing but a fixed notice is printed. No line is added after this point.
  const secrets = [process.env.E2E_PASSWORD, loginContext?.accessToken]
    .filter(value => typeof value === 'string' && value.length > 0)
  if (secrets.some(secret => transcript.join('\n').includes(secret))) {
    console.error('自检失败：本次输出里出现了登录口令或会话令牌的字面值')
    process.exit(1)
  }
  for (const line of transcript) console.log(line)
  process.exit(failed === 0 ? 0 : 1)
}

/** Resolves the current user's id through Admin (the same lookup the workbench does). */
async function currentUserId(headers) {
  const me = await request(adminUrl, adminModule, { method: 'GET', path: '/wdata-identity/me', headers })
  const id = String(parseEnvelope(me)?.data?.id ?? '')
  if (me.status !== 200 || !/^[0-9]+$/.test(id)) {
    throw new ProbeError(`GET /wdata-identity/me: HTTP ${me.status}`)
  }
  return id
}

main().catch(error => {
  console.error(`Setup failed: ${error instanceof ProbeError ? error.message : '操作异常（不输出未经信任的错误内容）'}`)
  process.exit(2)
})
