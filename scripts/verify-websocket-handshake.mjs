#!/usr/bin/env node
// Handshake probe for the Admin message WebSocket, run against an isolated Admin instance only.
//
// It logs in with a test account, sends raw WebSocket handshakes to /websocket and checks, in order:
//   1. a `Bearer.<base64url>` sub-protocol credential is accepted, only `continew.auth.v1` is
//      negotiated, no response header echoes the credential, and a push arrives on the connection
//   2. no Admin log file contains the credential
//   3. the `?token=` query channel is rejected (alone, and 4. next to a credential-free sub-protocol)
//   5. an undecodable Bearer item is rejected, and 6. a handshake without any credential is rejected
//   7. logging out closes the authenticated connection
// The script only performs one handshake per case, one "read all" and one logout; it creates and
// deletes no business data. It never prints the credential.
//
// Exit codes: 0 all cases passed, 1 at least one case failed, 2 setup failed (missing environment,
// login failure, Admin unreachable).
import { constants, createPublicKey, publicEncrypt, randomBytes } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { delimiter as PATH_DELIMITER } from 'node:path'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const AUTH_PROTOCOL = 'continew.auth.v1'
const BEARER_PREFIX = 'Bearer.'
// The Admin dev configuration allows the refresh cookie only for this origin; logout with a cookie
// is rejected without it.
const ALLOWED_ORIGIN = process.env.WDATA_ADMIN_ALLOWED_ORIGIN ?? 'http://localhost:5173'
const WAIT_MS = 10_000
const REQUEST_TIMEOUT_MS = 20_000

class ProbeError extends Error {}

const required = ['WDATA_ADMIN_URL', 'WDATA_ADMIN_LOG_PATHS', 'E2E_USERNAME', 'E2E_PASSWORD']
const missing = required.filter(name => !process.env[name])
if (missing.length > 0) {
  console.error(`Missing environment: ${missing.join(', ')}.`)
  process.exit(2)
}

const baseUrl = new URL(process.env.WDATA_ADMIN_URL)
if (
  !['http:', 'https:'].includes(baseUrl.protocol) ||
  baseUrl.username ||
  baseUrl.password ||
  baseUrl.pathname !== '/'
) {
  console.error('WDATA_ADMIN_URL must be an HTTP(S) origin without credentials or a path.')
  process.exit(2)
}

const httpModule = baseUrl.protocol === 'https:' ? https : http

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

function request({ method, path, headers = {}, body }) {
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
            rawHeaders: res.rawHeaders,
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
  const response = await request({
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
  // The super administrator gets the numeric tenant id 0, so only a missing value falls back.
  const tenantId = envelope.data.tenantId == null ? process.env.WDATA_ADMIN_TENANT_ID : String(envelope.data.tenantId)
  if (tenantId == null || !/^[0-9]+$/.test(tenantId)) {
    throw new ProbeError('the login response carries no tenant id; set WDATA_ADMIN_TENANT_ID')
  }
  return { accessToken, tenantId, setCookies: response.setCookies }
}

/** Sends one raw WebSocket handshake so that the status line and every response header stay visible. */
function handshake({ search = '', protocols } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpModule.request(baseUrl, {
      method: 'GET',
      path: `/websocket${search}`,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        Origin: ALLOWED_ORIGIN,
        ...(protocols ? { 'Sec-WebSocket-Protocol': protocols } : {})
      }
    })
    req.setTimeout(WAIT_MS, () => {
      req.destroy(new ProbeError(`handshake: no answer within ${WAIT_MS} ms`))
    })
    req.on('error', reject)
    req.on('response', res => {
      res.on('error', reject)
      res.on('end', () =>
        resolve({ upgraded: false, status: res.statusCode, headers: res.headers, rawHeaders: res.rawHeaders })
      )
      res.resume()
    })
    req.on('upgrade', (res, socket, head) =>
      resolve({
        upgraded: true,
        status: res.statusCode,
        headers: res.headers,
        rawHeaders: res.rawHeaders,
        socket,
        head
      })
    )
    req.end()
  })
}

/** Splits server frames off the stream buffer; a partial frame stays in the buffer. */
function takeFrames(buffer, onFrame) {
  let offset = 0
  while (buffer.length - offset >= 2) {
    const fin = (buffer[offset] & 0x80) !== 0
    const opcode = buffer[offset] & 0x0f
    const masked = (buffer[offset + 1] & 0x80) !== 0
    let length = buffer[offset + 1] & 0x7f
    let cursor = offset + 2
    if (length === 126) {
      if (buffer.length < cursor + 2) break
      length = buffer.readUInt16BE(cursor)
      cursor += 2
    } else if (length === 127) {
      if (buffer.length < cursor + 8) break
      length = Number(buffer.readBigUInt64BE(cursor))
      cursor += 8
    }
    const maskKey = masked ? buffer.subarray(cursor, cursor + 4) : null
    if (masked) cursor += 4
    if (buffer.length < cursor + length) break
    const payload = Buffer.from(buffer.subarray(cursor, cursor + length))
    if (maskKey) {
      for (let index = 0; index < payload.length; index += 1) payload[index] ^= maskKey[index % 4]
    }
    onFrame({ fin, opcode, payload })
    offset = cursor + length
  }
  return buffer.subarray(offset)
}

/** Wraps an upgraded socket: records text frames and the server-side close. */
function openConnection({ socket, head }) {
  const texts = []
  let pending = null
  let close = null
  let buffer = Buffer.from(head ?? [])
  const listeners = new Set()

  const notify = () => {
    for (const listener of listeners) listener()
  }
  const sendPong = payload => {
    const mask = randomBytes(4)
    const masked = Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]))
    const header = Buffer.allocUnsafe(2 + 4)
    header[0] = 0x8a
    header[1] = 0x80 | payload.length
    mask.copy(header, 2)
    socket.write(Buffer.concat([header, masked]))
  }
  const onFrame = ({ fin, opcode, payload }) => {
    if (opcode === 0x8) {
      close = { source: 'server', code: payload.length >= 2 ? payload.readUInt16BE(0) : null }
      notify()
      return
    }
    if (opcode === 0x9) {
      sendPong(payload)
      return
    }
    if (opcode === 0x0 || opcode === 0x1) {
      pending = Buffer.concat([pending ?? Buffer.alloc(0), payload])
      if (fin) {
        texts.push(pending.toString('utf8'))
        pending = null
        notify()
      }
    }
  }

  socket.on('data', chunk => {
    buffer = takeFrames(Buffer.concat([buffer, chunk]), onFrame)
  })
  socket.on('error', () => {})
  socket.on('close', () => {
    close ??= { source: 'socket', code: null }
    notify()
  })
  socket.on('end', () => {
    close ??= { source: 'socket', code: null }
    notify()
  })
  buffer = takeFrames(buffer, onFrame)

  const waitFor = (done, timeout, message) =>
    new Promise((resolve, reject) => {
      if (done()) {
        resolve()
        return
      }
      const listener = () => {
        if (done()) finish()
      }
      const timer = setTimeout(() => finish(new ProbeError(message)), timeout)
      const finish = (error) => {
        clearTimeout(timer)
        listeners.delete(listener)
        if (error) reject(error)
        else resolve()
      }
      listeners.add(listener)
    })

  return {
    waitForText: () => waitFor(() => texts.length > 0 || close !== null, WAIT_MS, `no frame within ${WAIT_MS} ms`),
    waitForClose: () => waitFor(() => close !== null, WAIT_MS, `not closed within ${WAIT_MS} ms`),
    texts,
    getClose: () => close,
    destroy: () => socket.destroy()
  }
}

function listLogFiles(roots) {
  const files = []
  const walk = path => {
    let stats
    try {
      stats = statSync(path)
    } catch {
      return
    }
    if (stats.isDirectory()) {
      for (const entry of readdirSync(path)) walk(join(path, entry))
    } else if (stats.isFile()) {
      files.push(path)
    }
  }
  for (const root of roots) walk(root)
  return files.sort()
}

function countOccurrences(haystack, needle) {
  let count = 0
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    count += 1
    index = haystack.indexOf(needle, index + needle.length)
  }
  return count
}

async function main() {
  const username = process.env.E2E_USERNAME
  const password = process.env.E2E_PASSWORD
  const logRoots = process.env.WDATA_ADMIN_LOG_PATHS.split(PATH_DELIMITER).filter(Boolean)
  const results = []

  const runCase = async (index, total, title, check) => {
    try {
      const detail = await check()
      results.push(true)
      console.log(`[case ${index}/${total}] PASS  ${title}${detail ? ` (${detail})` : ''}`)
    } catch (error) {
      results.push(false)
      console.log(
        `[case ${index}/${total}] FAIL  ${title} (${error instanceof Error ? error.message : String(error)})`
      )
    }
  }

  const session = await login(username, password)
  const { accessToken, tenantId, setCookies } = session
  const encodedToken = base64Url(accessToken)
  const apiHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'X-Tenant-Id': tenantId
  }
  let connection = null
  const TOTAL = 7

  await runCase(1, TOTAL, 'sub-protocol credential is accepted and the connection receives a push', async () => {
    const response = await handshake({ protocols: `${AUTH_PROTOCOL}, ${BEARER_PREFIX}${encodedToken}` })
    if (!response.upgraded || response.status !== 101) {
      throw new ProbeError(`expected 101, got HTTP ${response.status}`)
    }
    if (connection === null) connection = openConnection(response)
    const negotiated = response.headers['sec-websocket-protocol']
    if (negotiated !== AUTH_PROTOCOL) {
      connection.destroy()
      throw new ProbeError(`negotiated protocol is ${JSON.stringify(negotiated ?? null)}, expected ${AUTH_PROTOCOL}`)
    }
    const values = response.rawHeaders.filter((_, index) => index % 2 === 1)
    const leaking = values.filter(value => value.includes(accessToken) || value.includes(encodedToken)).length
    if (leaking > 0) {
      connection.destroy()
      throw new ProbeError(`${leaking} response header value(s) contain the credential`)
    }
    const readAll = await request({ method: 'PATCH', path: '/user/message/readAll', headers: apiHeaders })
    if (readAll.status !== 200 || parseEnvelope(readAll)?.success !== true) {
      throw new ProbeError(`read all answered HTTP ${readAll.status}, code ${parseEnvelope(readAll)?.code ?? 'unknown'}`)
    }
    await connection.waitForText()
    const close = connection.getClose()
    if (connection.texts.length === 0) {
      throw new ProbeError(`the connection was closed (${close.source}) before any text frame`)
    }
    return `HTTP 101, protocol ${AUTH_PROTOCOL}, ${connection.texts.length} text frame(s), credential in 0 response header value`
  })

  await runCase(2, TOTAL, 'no Admin log file contains the credential', async () => {
    const files = listLogFiles(logRoots)
    if (files.length === 0) {
      throw new ProbeError('no log file found under WDATA_ADMIN_LOG_PATHS')
    }
    const needles = {
      rawToken: Buffer.from(accessToken, 'utf8'),
      base64UrlToken: Buffer.from(encodedToken, 'utf8'),
      bearerLiteral: Buffer.from(BEARER_PREFIX, 'utf8')
    }
    const hits = { files: files.length, rawToken: 0, base64UrlToken: 0, bearerLiteral: 0 }
    for (const file of files) {
      const content = readFileSync(file)
      for (const [name, needle] of Object.entries(needles)) hits[name] += countOccurrences(content, needle)
    }
    const summary = Object.entries(hits)
      .map(([name, count]) => `${name}=${count}`)
      .join(', ')
    if (Object.keys(needles).some(name => hits[name] !== 0)) {
      throw new ProbeError(`credential found in logs: ${summary}`)
    }
    return `${files.length} file(s) scanned, ${summary}`
  })

  const expectRejected = async detail => {
    const response = await handshake(detail)
    if (response.upgraded) {
      response.socket.destroy()
      throw new ProbeError('the handshake was accepted')
    }
    const hasAccept = Object.keys(response.headers).some(name => name.toLowerCase() === 'sec-websocket-accept')
    if (response.status === 101 || hasAccept) {
      throw new ProbeError(`the handshake was accepted (HTTP ${response.status})`)
    }
    return `rejected: HTTP ${response.status} without upgrade`
  }

  await runCase(3, TOTAL, 'query credential alone is rejected', () =>
    expectRejected({ search: `?token=${encodeURIComponent(accessToken)}` })
  )
  await runCase(4, TOTAL, 'query credential next to a credential-free sub-protocol is rejected', () =>
    expectRejected({ search: `?token=${encodeURIComponent(accessToken)}`, protocols: AUTH_PROTOCOL })
  )
  await runCase(5, TOTAL, 'undecodable Bearer item is rejected', () =>
    expectRejected({ protocols: `${AUTH_PROTOCOL}, ${BEARER_PREFIX}${'*'.repeat(16)}` })
  )
  await runCase(6, TOTAL, 'handshake without any credential is rejected', () => expectRejected({}))

  await runCase(7, TOTAL, 'logout closes the authenticated connection', async () => {
    if (connection === null) {
      throw new ProbeError('case 1 left no authenticated connection')
    }
    if (connection.getClose() !== null) {
      throw new ProbeError('the connection was already closed before the logout')
    }
    const cookies = setCookies.map(cookie => cookie.split(';')[0]).join('; ')
    const logout = await request({
      method: 'POST',
      path: '/auth/logout',
      headers: { Authorization: apiHeaders.Authorization, Cookie: cookies }
    })
    if (logout.status !== 200 || parseEnvelope(logout)?.success !== true) {
      throw new ProbeError(`logout answered HTTP ${logout.status}, code ${parseEnvelope(logout)?.code ?? 'unknown'}`)
    }
    await connection.waitForClose()
    const close = connection.getClose()
    return `closed by the ${close.source}${close.code === null ? '' : ` with code ${close.code}`}`
  })

  connection?.destroy()
  const failed = results.filter(passed => !passed).length
  console.log(`${results.length - failed}/${results.length} cases passed.`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch(error => {
  console.error(`Setup failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(2)
})
