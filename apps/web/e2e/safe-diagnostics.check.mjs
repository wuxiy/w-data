#!/usr/bin/env node
// Leak regression for the WI19 member datasource suite and the WI17 datasource-association probe.
//
// Replays, with synthetic sentinels and no real credential, the three leak paths that a synthetic sentinel
// proved during WI19:
//   1. a failing password fill must not carry the password into the reporter output or test artifacts;
//   2. an untrusted server message must not reach error objects, the reporter output, test artifacts
//      (test-results/<test>/error-context.md) or logs;
//   3. scripts/verify-datasource-association.mjs must not print a server `msg`/`code` nor the SQL channel's
//      stderr/stdout.
//
// The sentinels are generated here at run time and handed over through the environment only. This script
// never prints them: on failure it names the file (or reporter line) a sentinel was found in.
//
// Usage (inside apps/web, WDATA_E2E_BROWSER pointing at the system Chrome; `pnpm e2e:diagnostics`):
//   node e2e/safe-diagnostics.check.mjs [ui|probe] [--app-dir <dir>] [--probe <file>]
// `--app-dir` runs the UI half against another copy of this directory (e.g. a draft that reintroduces a
// leak); `--probe` points the probe half at another copy of the probe script. Both exist to show that
// this regression fails on a leaking implementation.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function parseArgs(argv) {
  const options = {
    parts: ['ui', 'probe'],
    appDir: process.cwd(),
    probe: join(REPO_ROOT, 'scripts', 'verify-datasource-association.mjs')
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === 'ui' || arg === 'probe') options.parts = [arg]
    else if (arg === '--app-dir') options.appDir = resolve(argv[++i])
    else if (arg === '--probe') options.probe = resolve(argv[++i])
    else {
      console.error(`unknown argument: ${arg}`)
      process.exit(2)
    }
  }
  return options
}

const sentinel = () => `wi19diag-${randomBytes(16).toString('hex')}`
const report = { failed: 0 }
function verdict(name, findings) {
  if (findings.length === 0) {
    console.log(`  ${name}: PASS`)
    return
  }
  report.failed += 1
  for (const finding of findings) {
    // A verdict must say why it failed; anything but a message means this script is wrong, not the suite.
    if (typeof finding !== 'string' || finding.length === 0) throw new Error('verdict-without-message')
    console.log(`  ${name}: FAIL — ${finding}`)
  }
}
// One finding unless the expectation holds; lets a verdict list several independent expectations.
const unless = (expectation, message) => (expectation ? [] : [message])

// Every path through which a sentinel could leave the run: the reporter output of one process, and
// every file under a directory tree (test artifacts, logs).
function scanText(label, text, sentinels, findings) {
  const lines = text.split('\n')
  sentinels.forEach(sentinelValue => {
    const index = lines.findIndex(line => line.includes(sentinelValue))
    if (index >= 0) findings.push(`sentinel found in ${label} (line ${index + 1})`)
  })
}
function scanTree(root, sentinels, findings) {
  let files = 0
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else {
        files += 1
        scanText(relative(process.cwd(), path) || path, readFileSync(path).toString('latin1'), sentinels, findings)
      }
    }
  }
  if (statSync(root, { throwIfNoEntry: false })) walk(root)
  return files
}

function run(command, args, options) {
  return new Promise(resolvePromise => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', chunk => {
      output += chunk
    })
    child.stderr.on('data', chunk => {
      output += chunk
    })
    child.on('error', error => {
      output += `\n${error.message}`
    })
    child.on('close', (code, signal) => resolvePromise({ code, signal, output: stripVTControlCharacters(output) }))
  })
}

// The regression needs none of the credentials the isolated-stack runner exports, so they are not passed on.
const RUNNER_CREDENTIALS = [
  'E2E_PASSWORD',
  'E2E_MEMBER_PASSWORD',
  'WDATA_E2E_TARGET_PASSWORD',
  'WDATA_DATASOURCE_MASTER_KEY'
]
function childEnv(extra) {
  const env = { ...process.env }
  for (const name of RUNNER_CREDENTIALS) delete env[name]
  return { ...env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`, ...extra }
}

// The untrusted fields of a failing envelope. Both carry the message sentinel: an implementation that
// prints `code` leaks just as much as one that prints `msg`.
const failingEnvelope = messageSentinel => ({
  success: false,
  code: `DIAG-${messageSentinel}`,
  msg: messageSentinel,
  data: null
})

// A loopback stand-in for a backend: answers every request with HTTP 200 and a failing envelope whose
// `msg` carries the message sentinel. Unreachable ports and real services are never touched.
function startMessageStub(messageSentinel) {
  const requests = []
  const server = http.createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`)
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(failingEnvelope(messageSentinel)))
  })
  return new Promise((resolvePromise, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () =>
      resolvePromise({ server, url: `http://127.0.0.1:${server.address().port}`, requests })
    )
  })
}

async function checkUi(appDir, passwordSentinel, messageSentinel) {
  console.log('UI leak regression (datasource-permissions helpers through the Playwright reporter)')
  if (!process.env.WDATA_E2E_BROWSER) {
    console.log('  skipped: WDATA_E2E_BROWSER is not set (the system Chrome is needed)')
    report.failed += 1
    return
  }
  const stub = await startMessageStub(messageSentinel)
  const resultsDir = join(appDir, 'test-results')
  rmSync(resultsDir, { recursive: true, force: true })
  const runOutput = await run('pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.permissions.config.ts'], {
    cwd: appDir,
    env: childEnv({
      WDATA_E2E_DIAGNOSTICS: '1',
      WDIAG_SENTINEL_PASSWORD: passwordSentinel,
      WDIAG_SENTINEL_MESSAGE: messageSentinel,
      WDIAG_STUB_URL: stub.url
    })
  })
  await new Promise(resolvePromise => stub.server.close(resolvePromise))
  const sentinels = [passwordSentinel, messageSentinel]

  // The scenarios must really have run: four are designed to fail, one self-check passes, each failure
  // for its own known reason. Otherwise "no sentinel anywhere" would prove nothing.
  const count = kind => Number(new RegExp(`^\\s*(\\d+) ${kind}\\b`, 'm').exec(runOutput.output)?.[1] ?? -1)
  const designed = [
    ['密码填写失败', '密码输入失败'],
    ['登录被拒后断言失败', 'toHaveURL'],
    ['测试超时', 'timeout of 4000ms'],
    ['服务端消息', '创建数据源 失败：HTTP 200']
  ]
  verdict('designed failures reached the reporter', [
    ...unless(
      runOutput.code === 1 && count('failed') === 4 && count('passed') === 1,
      `expected exit 1 with 4 failed and 1 passed, got exit ${runOutput.code} with ${count('failed')} failed and ${count('passed')} passed`
    ),
    ...designed
      .filter(([, marker]) => !runOutput.output.includes(marker))
      .map(([name]) => `scenario "${name}" did not fail for its designed reason`)
  ])
  const contexts = []
  const walkContexts = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walkContexts(path)
      else if (entry.name === 'error-context.md') contexts.push(path)
    }
  }
  if (statSync(resultsDir, { throwIfNoEntry: false })) walkContexts(resultsDir)
  verdict(
    'failed tests wrote error-context.md (artifact path exercised)',
    unless(
      contexts.length >= 3 && contexts.some(path => readFileSync(path, 'utf8').includes('# Error details')),
      `expected at least 3 error-context.md files with error details, found ${contexts.length}`
    )
  )

  const reporterFindings = []
  scanText('reporter output', runOutput.output, sentinels, reporterFindings)
  verdict('reporter output', reporterFindings)
  const artifactFindings = []
  const files = scanTree(resultsDir, sentinels, artifactFindings)
  console.log(
    `  scanned: reporter output ${runOutput.output.split('\n').length} lines; test-results ${files} files (${contexts.length} error-context.md)`
  )
  verdict('test artifacts', artifactFindings)
}

// A stateful loopback stand-in for Admin and the business service: everything the probe needs succeeds
// except at `failAt`, which answers with a failing envelope whose `msg` carries the message sentinel.
function startProbeStub(messageSentinel, failAt) {
  let released = false
  const server = http.createServer((request, response) => {
    request.resume()
    const fail = status => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(failingEnvelope(messageSentinel)))
    }
    const ok = data => {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ success: true, code: '', msg: '成功', data }))
    }
    const { method, url } = request
    if (url === '/auth/login') return failAt === 'login' ? fail(200) : ok({ accessToken: 'diag-token', tenantId: 0 })
    if (url === '/auth/logout') return ok(null)
    if (url === '/wdata-identity/me') return failAt === 'me' ? fail(403) : ok({ id: 1 })
    if (method === 'POST' && url === '/wdata/projects') return failAt === 'projects' ? fail(500) : ok({ id: 101 })
    if (method === 'POST' && url === '/wdata/datasources') return failAt === 'datasources' ? fail(500) : ok({ id: 501 })
    if (url === '/wdata/datasources/501') {
      if (method === 'GET') return ok({ id: 501, projectIds: released ? [] : [101] })
      if (method === 'PUT') {
        if (failAt === 'update') return fail(500)
        released = true
        return ok(1)
      }
      if (method === 'DELETE') return released ? ok(1) : fail(409)
    }
    if (method === 'DELETE' && url === '/wdata/projects/101') return ok(1)
    if (method === 'PUT' && url === '/wdata/datasources/999999999999') return fail(401)
    return fail(404)
  })
  return new Promise((resolvePromise, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () =>
      resolvePromise({
        server,
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise(resolveClose => server.close(resolveClose))
      })
    )
  })
}

// The SQL channel: reads SQL from stdin like psql does, always writes a warning that carries the message
// sentinel to stderr, and misbehaves as the scenario needs — non-zero exit, or a wrong answer on stdout.
function sqlChannelScript(messageSentinel, mode, counterFile) {
  const selectOne = mode === 'wrong-answer' ? `echo "${messageSentinel}"` : 'echo 1'
  const schemaQuery = mode === 'nonzero-exit' ? 'exit 3' : 'echo wdata'
  return [
    'echo "psql: WARNING: ' + messageSentinel + '" >&2',
    'sql=$(cat)',
    'case "$sql" in',
    `  'SELECT 1;'*) ${selectOne} ;;`,
    `  *table_schema*) ${schemaQuery} ;;`,
    "  UPDATE*) echo 'UPDATE 1' ;;",
    `  *dpp_assigned*) n=$(($(cat "${counterFile}" 2>/dev/null || echo 0) + 1)); echo "$n" > "${counterFile}"; [ "$n" -eq 1 ] && echo 1/1 || echo 1/0 ;;`,
    '  *) echo 0 ;;',
    'esac'
  ].join('\n')
}

async function checkProbe(probePath, passwordSentinel, messageSentinel) {
  console.log('Probe leak regression (verify-datasource-association.mjs against loopback stand-ins)')
  const counterDir = mkdtempSync(join(tmpdir(), 'wi19-diag-sql-'))
  const scenarios = [
    {
      name: 'login failure carries a server message',
      failAt: 'login',
      sql: 'normal',
      code: 2,
      markers: ['login failed']
    },
    {
      name: 'identity lookup failure carries a server message',
      failAt: 'me',
      sql: 'normal',
      code: 2,
      markers: ['/wdata-identity/me']
    },
    {
      name: 'SQL channel exits non-zero and writes the sentinel to stderr',
      failAt: 'none',
      sql: 'nonzero-exit',
      code: 1,
      markers: ['SQL 通道', '检查 2/9']
    },
    {
      name: 'SQL channel answers the sentinel on stdout',
      failAt: 'none',
      sql: 'wrong-answer',
      code: 1,
      markers: ['检查 2/9', 'FAIL']
    },
    {
      name: 'update failure inside a check, then cleanup',
      failAt: 'update',
      sql: 'normal',
      code: 1,
      markers: ['检查 7/9', 'HTTP 500']
    }
  ]
  try {
    for (const scenario of scenarios) {
      const counterFile = join(counterDir, 'reads')
      rmSync(counterFile, { force: true })
      const stub = await startProbeStub(messageSentinel, scenario.failAt)
      try {
        const probe = await run(process.execPath, [probePath], {
          cwd: REPO_ROOT,
          env: childEnv({
            WDATA_ADMIN_URL: stub.url,
            WDATA_BUSINESS_URL: stub.url,
            E2E_USERNAME: 'diag_admin',
            E2E_PASSWORD: passwordSentinel,
            WDATA_PROBE_SQL_COMMAND: JSON.stringify([
              '/bin/sh',
              '-c',
              sqlChannelScript(messageSentinel, scenario.sql, counterFile)
            ])
          })
        })
        const leaked = []
        scanText('probe output', probe.output, [passwordSentinel, messageSentinel], leaked)
        verdict(`probe: ${scenario.name}`, [
          ...unless(probe.code === scenario.code, `expected exit ${scenario.code}, got exit ${probe.code}`),
          ...scenario.markers
            .filter(marker => !probe.output.includes(marker))
            .map(marker => `scenario did not reach its designed failure (missing "${marker}")`),
          ...leaked
        ])
      } finally {
        await stub.close()
      }
    }
  } finally {
    rmSync(counterDir, { recursive: true, force: true })
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const passwordSentinel = sentinel()
  const messageSentinel = sentinel()
  if (options.parts.includes('ui')) await checkUi(options.appDir, passwordSentinel, messageSentinel)
  if (options.parts.includes('probe')) await checkProbe(options.probe, passwordSentinel, messageSentinel)
  console.log(
    report.failed === 0
      ? 'safe-diagnostics leak regression: PASS'
      : `safe-diagnostics leak regression: FAIL (${report.failed})`
  )
  process.exit(report.failed === 0 ? 0 : 1)
}

main().catch(error => {
  console.error(
    `safe-diagnostics leak regression could not run: ${error && typeof error.code === 'string' ? error.code : 'unexpected error'}`
  )
  process.exit(2)
})
