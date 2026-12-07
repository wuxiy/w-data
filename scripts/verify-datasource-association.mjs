#!/usr/bin/env node
// Datasource project-association probe (WI17). Run ONLY against an isolated Admin instance and an
// isolated business service, both on loopback, with a disposable business database; it creates and
// deletes its own synthetic project and datasource.
//
// Nine checks, in order:
//   1. log in to Admin and resolve the current user id
//   2. SQL channel self-check: `SELECT 1` is `1`; the schema holding `da_datasource_project_rel`
//      is exactly one (later SQL always qualifies that schema)
//   3. create a project owned by the current user
//   4. create a disabled datasource assigned to that project (password generated at runtime)
//   5. set the association's `dpp_assigned` to `1` (exactly 1 row; read back `1`/`1`)
//   6. deleting the datasource while the association exists is rejected (conflict)
//   7. updating the datasource without the project succeeds; the association is invalidated while
//      the legacy marker survives
//   8. deleting the datasource and then the project both succeed
//   9. the update endpoint without `Authorization` is rejected (unauthenticated)
//
// It never prints tokens, passwords, or master keys. Exit codes: 0 all checks passed, 1 at least
// one check failed (cleanup still runs and leftover ids are reported), 2 setup failed (missing
// environment, login failure, service unreachable, SQL channel self-check failure).
import { constants, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto'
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
let projectId = null
let datasourceId = null
let loginContext = null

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
    throw new ProbeError(
      `login failed: HTTP ${response.status}, code ${envelope?.code ?? 'unknown'}, msg ${envelope?.msg ?? 'non-JSON body'}`
    )
  }
  const tenantId = envelope.data.tenantId == null ? process.env.WDATA_ADMIN_TENANT_ID : String(envelope.data.tenantId)
  if (tenantId == null || !/^[0-9]+$/.test(tenantId)) {
    throw new ProbeError('the login response carries no tenant id; set WDATA_ADMIN_TENANT_ID')
  }
  return { accessToken, tenantId, setCookies: response.setCookies }
}

/** Sends SQL through the documented channel; non-zero exit is a hard ProbeError. */
function runSql(sql) {
  const result = spawnSync(sqlCommand[0], sqlCommand.slice(1), { input: sql, encoding: 'utf8' })
  if (result.error) throw new ProbeError(`SQL 通道不可用：${result.error.message}`)
  if (result.status !== 0) {
    throw new ProbeError(`SQL 通道返回非零退出码 ${result.status}：${String(result.stderr).trim().split('\n').at(-1) ?? ''}`)
  }
  return String(result.stdout)
}

async function main() {
  const results = []
  const total = 9
  const runCheck = async (n, title, expected, action) => {
    let observed
    let passed = false
    try {
      observed = await action()
      passed = true
    } catch (error) {
      observed = error instanceof Error ? error.message : String(error)
    }
    results.push(passed)
    console.log(`检查 ${n}/${total} ${title}`)
    console.log(`  预期：${expected}`)
    console.log(`  观察：${observed}`)
    console.log(`  结果：${passed ? 'PASS' : 'FAIL'}`)
    return passed
  }

  // --- setup: login and identity (failure here is exit 2, no synthetic data exists yet) ---
  loginContext = await login(process.env.E2E_USERNAME, process.env.E2E_PASSWORD)
  const apiHeaders = { Authorization: `Bearer ${loginContext.accessToken}`, 'X-Tenant-Id': loginContext.tenantId }

  const me = await request(adminUrl, adminModule, {
    method: 'GET',
    path: '/wdata-identity/me',
    headers: apiHeaders
  })
  const meEnvelope = parseEnvelope(me)
  const userId = String(meEnvelope?.data?.id ?? '')
  if (me.status !== 200 || meEnvelope?.success !== true || !/^[0-9]+$/.test(userId)) {
    throw new ProbeError(`GET /wdata-identity/me: HTTP ${me.status}, code ${meEnvelope?.code ?? 'unknown'}`)
  }

  const business = async ({ method, path, body, headers = {} }) =>
    request(businessUrl, businessModule, { method, path, headers: { ...apiHeaders, ...headers }, body })

  try {
    await runCheck(1, '登录 Admin，取当前用户编号', '登录成功，拿到访问令牌、租户编号与用户编号', async () => {
      return `登录成功；租户编号 ${loginContext.tenantId}，当前用户编号 ${userId}`
    })

    await runCheck(2, 'SQL 通道自检', '`SELECT 1` 返回 `1`；`da_datasource_project_rel` 所在的模式恰好一个', async () => {
      const one = runSql('SELECT 1;')
      if (one.trim() !== '1') throw new ProbeError(`SELECT 1 返回 ${JSON.stringify(one)}，不是 1`)
      const rows = runSql(`SELECT table_schema FROM information_schema.tables WHERE table_name='da_datasource_project_rel';`)
      const schemas = rows.split('\n').map(line => line.trim()).filter(Boolean)
      if (schemas.length !== 1) throw new ProbeError(`da_datasource_project_rel 所在模式数是 ${schemas.length}，不是恰好一个`)
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(schemas[0])) throw new ProbeError(`模式名形态异常：${schemas[0]}`)
      schemaName = schemas[0]
      return `SELECT 1 返回 1；模式 ${schemaName} 恰好一个，之后的 SQL 都带上它`
    })

    await runCheck(3, '新建项目，负责人是当前用户', '创建成功', async () => {
      const response = await business({
        method: 'POST',
        path: '/wdata/projects',
        body: {
          name: `wi17_probe_${base64Url(randomBytes(8))}`,
          managerId: userId,
          description: 'WI17 数据源项目关联探针的合成项目',
          validFlag: '1',
          remark: null
        }
      })
      const envelope = parseEnvelope(response)
      const id = envelope?.data?.id
      if (response.status !== 200 || envelope?.success !== true || !/^[0-9]+$/.test(String(id))) {
        throw new ProbeError(`POST /wdata/projects: HTTP ${response.status}, code ${envelope?.code ?? 'unknown'}, msg ${envelope?.msg ?? 'non-JSON body'}`)
      }
      projectId = String(id)
      return `项目创建成功，编号 ${projectId}`
    })

    const datasourcePassword = randomBytes(18).toString('base64url')
    const datasourceBody = {
      datasourceName: `wi17_probe_${base64Url(randomBytes(8))}`,
      datasourceType: 'PostgreSQL',
      ip: 'db.example',
      port: 5432,
      database: 'probe_db',
      schema: 'public',
      username: 'probe_reader',
      password: datasourcePassword,
      sslMode: 'disable',
      description: 'WI17 数据源项目关联探针的合成数据源',
      remark: null,
      validFlag: '0',
      projectIds: [projectId]
    }

    await runCheck(4, '新增停用的数据源并关联该项目', '创建成功；详情的项目列表恰为该项目', async () => {
      const response = await business({ method: 'POST', path: '/wdata/datasources', body: datasourceBody })
      const envelope = parseEnvelope(response)
      const id = envelope?.data?.id
      if (response.status !== 200 || envelope?.success !== true || !/^[0-9]+$/.test(String(id))) {
        throw new ProbeError(`POST /wdata/datasources: HTTP ${response.status}, code ${envelope?.code ?? 'unknown'}, msg ${envelope?.msg ?? 'non-JSON body'}`)
      }
      datasourceId = String(id)
      const detail = await business({ method: 'GET', path: `/wdata/datasources/${datasourceId}` })
      const detailEnvelope = parseEnvelope(detail)
      const projectIds = detailEnvelope?.data?.projectIds
      if (detail.status !== 200 || detailEnvelope?.success !== true) {
        throw new ProbeError(`GET /wdata/datasources/${datasourceId}: HTTP ${detail.status}`)
      }
      if (!Array.isArray(projectIds) || projectIds.length !== 1 || projectIds[0] !== projectId) {
        throw new ProbeError(`详情项目列表是 ${JSON.stringify(projectIds)}，不是 [${projectId}]`)
      }
      return `数据源创建成功，编号 ${datasourceId}；详情项目列表恰为 [${projectId}]`
    })

    await runCheck(5, '把这条关联的 dpp_assigned 置为 1', 'SQL 更新恰好影响 1 行；读回 dpp_assigned=1、valid_flag=1', async () => {
      const update = runSql(`UPDATE ${schemaName}.da_datasource_project_rel SET dpp_assigned='1' `
        + `WHERE datasource_id=${datasourceId} AND project_id=${projectId};`)
      if (update.trim() !== 'UPDATE 1') throw new ProbeError(`更新影响行标记是 ${JSON.stringify(update)}，不是 UPDATE 1`)
      const back = runSql(`SELECT dpp_assigned || '/' || valid_flag FROM ${schemaName}.da_datasource_project_rel `
        + `WHERE datasource_id=${datasourceId} AND project_id=${projectId};`)
      if (back.trim() !== '1/1') throw new ProbeError(`读回 ${JSON.stringify(back)}，不是 1/1`)
      return 'UPDATE 1；读回 dpp_assigned=1、valid_flag=1'
    })

    await runCheck(6, '关联仍在时删除数据源', '被拒（冲突），数据源仍在——删除保持先解除分配', async () => {
      const del = await business({ method: 'DELETE', path: `/wdata/datasources/${datasourceId}` })
      if (del.status !== 409) throw new ProbeError(`DELETE 返回 HTTP ${del.status}，不是 409`)
      const detail = await business({ method: 'GET', path: `/wdata/datasources/${datasourceId}` })
      if (detail.status !== 200) throw new ProbeError(`删除被拒后详情返回 HTTP ${detail.status}，数据源不在了`)
      return 'DELETE 返回 409 冲突；详情仍返回 200，数据源仍在'
    })

    const updateBody = { ...datasourceBody, password: null, projectIds: [] }
    await runCheck(7, '修改数据源，不再带该项目', '成功；详情的项目列表为空；dpp_assigned 仍为 1、valid_flag 为 0', async () => {
      const response = await business({ method: 'PUT', path: `/wdata/datasources/${datasourceId}`, body: updateBody })
      const envelope = parseEnvelope(response)
      if (response.status !== 200 || envelope?.success !== true) {
        throw new ProbeError(`PUT /wdata/datasources/${datasourceId}: HTTP ${response.status}, code ${envelope?.code ?? 'unknown'}, msg ${envelope?.msg ?? 'non-JSON body'}`)
      }
      const detail = await business({ method: 'GET', path: `/wdata/datasources/${datasourceId}` })
      const projectIds = parseEnvelope(detail)?.data?.projectIds
      if (detail.status !== 200 || !Array.isArray(projectIds) || projectIds.length !== 0) {
        throw new ProbeError(`详情项目列表是 ${JSON.stringify(projectIds)}，不是空`)
      }
      const back = runSql(`SELECT dpp_assigned || '/' || valid_flag FROM ${schemaName}.da_datasource_project_rel `
        + `WHERE datasource_id=${datasourceId} AND project_id=${projectId};`)
      if (back.trim() !== '1/0') throw new ProbeError(`读回 ${JSON.stringify(back)}，不是 1/0`)
      return '修改成功，详情项目列表为空；读回 dpp_assigned=1、valid_flag=0（标记原样保留）'
    })

    await runCheck(8, '删除数据源，再删除项目', '都成功', async () => {
      const delSource = await business({ method: 'DELETE', path: `/wdata/datasources/${datasourceId}` })
      const delSourceEnvelope = parseEnvelope(delSource)
      if (delSource.status !== 200 || delSourceEnvelope?.success !== true) {
        throw new ProbeError(`DELETE /wdata/datasources/${datasourceId}: HTTP ${delSource.status}`)
      }
      const delProject = await business({ method: 'DELETE', path: `/wdata/projects/${projectId}` })
      const delProjectEnvelope = parseEnvelope(delProject)
      if (delProject.status !== 200 || delProjectEnvelope?.success !== true) {
        throw new ProbeError(`DELETE /wdata/projects/${projectId}: HTTP ${delProject.status}`)
      }
      const deletedDatasourceId = datasourceId
      const deletedProjectId = projectId
      datasourceId = null
      projectId = null
      return `数据源 ${deletedDatasourceId} 与项目 ${deletedProjectId} 都删除成功`
    })

    await runCheck(9, '不带 Authorization 调用修改接口', '被拒（未认证）', async () => {
      const response = await request(businessUrl, businessModule, {
        method: 'PUT',
        path: '/wdata/datasources/999999999999',
        headers: { 'X-Tenant-Id': loginContext.tenantId, 'Content-Type': 'application/json' },
        body: {}
      })
      if (response.status !== 401) throw new ProbeError(`返回 HTTP ${response.status}，不是 401`)
      const envelope = parseEnvelope(response)
      if (envelope?.success !== false) throw new ProbeError('响应封装不是失败态')
      return 'PUT 返回 401，响应封装为失败态'
    })
  } finally {
    // Cleanup runs on check failure too: invalidate any residual association first, then delete the
    // datasource and the project. Ids are already null when checks 8 passed.
    if (projectId != null || datasourceId != null) {
      const leftovers = []
      if (datasourceId != null && schemaName != null) {
        try {
          runSql(`UPDATE ${schemaName}.da_datasource_project_rel SET valid_flag='0' WHERE datasource_id=${datasourceId};`)
        } catch (error) {
          leftovers.push(`数据源 ${datasourceId} 的关联未能用 SQL 解除：${error.message}`)
        }
        try {
          const del = await business({ method: 'DELETE', path: `/wdata/datasources/${datasourceId}` })
          if (del.status !== 200) leftovers.push(`数据源 ${datasourceId} 删除返回 HTTP ${del.status}`)
        } catch (error) {
          leftovers.push(`数据源 ${datasourceId} 删除失败：${error.message}`)
        }
      }
      if (projectId != null) {
        try {
          const del = await business({ method: 'DELETE', path: `/wdata/projects/${projectId}` })
          if (del.status !== 200) leftovers.push(`项目 ${projectId} 删除返回 HTTP ${del.status}`)
        } catch (error) {
          leftovers.push(`项目 ${projectId} 删除失败：${error.message}`)
        }
      }
      if (leftovers.length) console.log(`清理后有残留：${leftovers.join('；')}`)
      else console.log('清理完成（残留关联已解除，数据源与项目已删除）')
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
  console.log(`${results.length - failed}/${results.length} checks passed.`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch(error => {
  console.error(`Setup failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
})
