import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Stack, plan, expectedSummary } from './isolated-doris-stack.mjs'

function fixture() {
  const stack = new Stack()
  const saved = new Map()
  const foreign = 'a'.repeat(64)
  saved.set(foreign, { name: 'existing', label: 'previous' })
  const state = { binding: '127.0.0.1:54321', saved, stack, foreign }
  stack.docker = ([op, ...args]) => {
    const last = args.at(-1)
    switch (op) {
      case 'run': {
        const name = args[args.indexOf('--name') + 1]
        const label = args[args.indexOf('--label') + 1].split('=')[1]
        const id = String(saved.size).repeat(64)
        saved.set(id, { name, label })
        if (state.startFailure) throw new Error('start failed after creation')
        return id
      }
      case 'inspect': {
        const { name, label } = saved.get(last)
        if (args[1] === '{{.State.Running}}') return 'true'
        return [last, '/' + name, state.wrongLabel ? 'previous' : label].join(' ')
      }
      case 'port': return state.binding
      case 'ps': return Array.from(saved).find(([, row]) =>
        last === 'name=^/' + row.name + '$' && args.includes('label=wdata.wi18-stack=' + row.label))?.[0] ?? ''
      case 'rm':
        assert.notEqual(last, foreign)
        if (!state.leaveBehind) saved.delete(last)
        return ''
      default: throw new Error('unexpected operation')
    }
  }
  state.create = () => stack.create('doris', 9030, 'apache/doris:all-in-one-4.1.5')
  return state
}

for (const binding of ['', '127.0.0.1:0', '127.0.0.1:65536', '192.0.2.1:3306', '127.0.0.1:1234\n0.0.0.0:1234']) {
  test('reject missing, invalid or non-loopback binding ' + JSON.stringify(binding), async () => {
    const f = fixture()
    f.binding = binding
    assert.throws(f.create)
    await f.stack.cleanup()
    assert.deepEqual([...f.saved.keys()], [f.foreign])
  })
}

test('refuse wrong container identity including during cleanup', async () => {
  const f = fixture()
  f.wrongLabel = true
  assert.throws(f.create)
  await assert.rejects(f.stack.cleanup())
  assert.equal(f.saved.size, 2)
})

test('recover failed docker run from unique label and name', async () => {
  const f = fixture()
  f.startFailure = true
  assert.throws(f.create)
  await f.stack.cleanup()
  assert.deepEqual([...f.saved.keys()], [f.foreign])
})

test('cleanup verifies disappearance', async () => {
  const f = fixture()
  f.create()
  f.leaveBehind = true
  await assert.rejects(f.stack.cleanup())
  assert.equal(f.saved.size, 2)
})

test('reject missing credentials, cross-stack addresses and remapped ports', async () => {
  const f = fixture()
  const fe = f.create()
  const pg = f.stack.create('postgres', 5432, 'postgres:16-alpine')
  const env = {}
  for (const type of ['TARGET', 'DORIS']) {
    const prefix = 'WDATA_E2E_' + type + '_'
    for (const suffix of ['HOST', 'PORT', 'DATABASE', 'USERNAME', 'PASSWORD']) {
      env[prefix + suffix] = suffix === 'HOST' ? '127.0.0.1' : suffix === 'PORT' ? fe.port : f.stack.id
    }
  }
  const check = overrides => f.stack.checkTargets({ pg, fe }, { ...env, ...overrides })
  check()
  const db = { pg, fe, psql: () => ['exec', '-i', pg.id, 'psql'] }
  const app = { ...env, E2E_USERNAME: 'admin', E2E_PASSWORD: 'synthetic', E2E_MEMBER_USERNAME: 'member',
    E2E_MEMBER_PASSWORD: 'synthetic', WDATA_E2E_TARGET_SCHEMA: 'public',
    WDATA_ADMIN_URL: 'http://127.0.0.1:18100', WDATA_BUSINESS_URL: 'http://127.0.0.1:18101',
    WDATA_PROBE_SQL_COMMAND: JSON.stringify(['docker', ...db.psql('wi18_biz')]) }
  const verifyApp = value => f.stack.checkApplicationTargets(db, value, app.WDATA_ADMIN_URL, app.WDATA_BUSINESS_URL)
  verifyApp(app)
  for (const key of Object.keys(app)) {
    const missing = { ...app }
    delete missing[key]
    assert.throws(() => verifyApp(missing))
  }
  assert.throws(() => verifyApp({ ...app, WDATA_BUSINESS_URL: 'http://127.0.0.1:9999' }))
  assert.throws(() => verifyApp({ ...app, WDATA_PROBE_SQL_COMMAND: JSON.stringify(['docker', 'exec', '-i', f.foreign]) }))
  for (const key of Object.keys(env)) assert.throws(() => check({ [key]: '' }))
  assert.throws(() => check({ WDATA_E2E_DORIS_PORT: '1234' }))
  assert.throws(() => check({ WDATA_E2E_TARGET_HOST: '192.0.2.1' }))
  f.binding = '127.0.0.1:1234'
  assert.throws(() => check())
  await f.stack.cleanup()
  assert.deepEqual([...f.saved.keys()], [f.foreign])
})

test('reject no-op commands', async () => {
  await assert.rejects(fixture().stack.run(['true']))
})

for (const script of ['process.exit(42)', 'process.exit(0)', 'console.log("1 skipped\\n1 passed (1s)")']) {
  test('reject unsuccessful, empty or skipped child ' + script, async () => {
    const f = fixture()
    f.create()
    await assert.rejects(f.stack.tests(process.execPath, ['-e', script], '.', {}))
    await f.stack.cleanup()
    assert.deepEqual([...f.saved.keys()], [f.foreign])
  })
}

test('interruption terminates the live child before container cleanup', async () => {
  const f = fixture()
  f.create()
  const job = f.stack.tests(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], '.', {})
  const child = f.stack.children[0]
  try {
    f.stack.signal = 143
    await assert.rejects(job)
    await f.stack.cleanup()
    assert.ok(child.signalCode)
    assert.deepEqual([...f.saved.keys()], [f.foreign])
  } finally {
    child.kill('SIGKILL')
  }
})

test('refuse a foreign endpoint supplied by the calling shell before touching Docker', async () => {
  const previous = process.env.WDATA_ADMIN_URL
  process.env.WDATA_ADMIN_URL = 'http://127.0.0.1:9999'
  try {
    const f = fixture()
    await assert.rejects(f.stack.run(['node', 'scripts/verify-datasource-association.mjs']))
    assert.equal(f.stack.stage, 'prerequisites')
    assert.deepEqual([...f.saved.keys()], [f.foreign])
  } finally {
    if (previous == null) delete process.env.WDATA_ADMIN_URL
    else process.env.WDATA_ADMIN_URL = previous
  }
})

test('verify that a correctly executed child with positive counts is accepted', async () => {
  const f = fixture()
  await f.stack.tests(process.execPath, ['-e', 'console.log("1 passed (1.1s)")'], '.', {})
  await f.stack.cleanup()
  assert.deepEqual([...f.saved.keys()], [f.foreign])
})

// None of the cases below calls `run()`: its body takes the host lock, probes port 5173 and copies the
// runnable jars, none of which a stand-in can replace. The two cases above that do call `run()` only
// exercise refusals that happen before any of those side effects.

const schedulerContract = 'node scripts/verify-project-scheduler-contract.mjs'
const commandLines = {
  backend: ['--backend'],
  backendTests: ['--backend-tests', 'ModuleBoundaryTest'],
  probe: ['bash', '-c', 'node scripts/verify-datasource-association.mjs'],
  probeAndPermissions: ['bash', '-c', 'node scripts/verify-datasource-association.mjs'
    + ' && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'],
  doris: ['bash', '-c', 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'],
  modeling: ['bash', '-c', 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'],
  governance: ['bash', '-c', 'cd apps/web && pnpm exec playwright test -c playwright.governance.config.ts'],
  schedulerContract: ['bash', '-c', schedulerContract]
}

test('plan admits the scheduler contract probe on its own, without a Playwright suite', () => {
  assert.deepEqual(plan(commandLines.schedulerContract),
    { backend: false, backendTests: null, probe: 'scripts/verify-project-scheduler-contract.mjs', playwright: null })
})

test('plan admits one backend test-class pattern and the modeling browser suite', () => {
  assert.deepEqual(plan(commandLines.backendTests),
    { backend: true, backendTests: 'ModuleBoundaryTest', probe: null, playwright: null })
  assert.deepEqual(plan(commandLines.modeling),
    { backend: false, backendTests: null, probe: null, playwright: 'playwright.modeling.config.ts' })
  assert.deepEqual(plan(commandLines.backend),
    { backend: true, backendTests: null, probe: null, playwright: null })
  const edge = 'Model*,Data#[$].test,pg$Test'
  assert.equal(plan(['--backend-tests', edge])?.backendTests, edge)
  assert.equal(plan(['--backend-tests', 'a'.repeat(80)])?.backendTests, 'a'.repeat(80))
})

test('plan admits the governance browser suite and refuses a pattern one character too long', () => {
  assert.deepEqual(plan(commandLines.governance),
    { backend: false, backendTests: null, probe: null, playwright: 'playwright.governance.config.ts' })
  assert.equal(plan(['--backend-tests', 'a'.repeat(81)]), null)
})

for (const bad of ['', 'a'.repeat(81), 'A B', 'A-B', 'A/B', 'A@B', 'A:B', 'A(B)', 'A\nB', 'A=B']) {
  test('plan refuses an invalid --backend-tests pattern ' + JSON.stringify(bad.slice(0, 12)), () => {
    assert.equal(plan(['--backend-tests', bad]), null)
  })
}

test('plan refuses --backend-tests without a pattern and near-miss spellings', () => {
  assert.equal(plan(['--backend-tests']), null)
  assert.equal(plan(['--backend-test', 'ModuleBoundaryTest']), null)
  assert.equal(plan(['--backend-tests', 'ModuleBoundaryTest', 'extra']), null)
})

test('expectedSummary is bound to the two registered probes and refuses any other script', () => {
  const association = expectedSummary('scripts/verify-datasource-association.mjs')
  const contract = expectedSummary('scripts/verify-project-scheduler-contract.mjs')
  assert.ok(association.test('9/9 checks passed.'))
  assert.ok(!association.test('4/4 checks passed.'))
  assert.ok(contract.test('4/4 checks passed.'))
  assert.ok(!contract.test('3/4 checks passed.'))
  assert.ok(!contract.test('4/4 checks passed'))
  for (const script of ['scripts/verify-unknown.mjs', 'verify', 'scripts/verify-datasource-association.mjs && true']) {
    assert.throws(() => expectedSummary(script), Error, script)
  }
})

for (const args of [
  ['bash', '-c', schedulerContract + ' && true'],
  ['node', 'scripts/verify-project-scheduler-contract.mjs'],
  ['bash', schedulerContract],
  ['bash', '-c', schedulerContract + ' '],
  ['bash', '-c', schedulerContract + ' && cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts']
]) {
  test('plan refuses arguments that only resemble the scheduler contract mode ' + JSON.stringify(args), () => {
    assert.equal(plan(args), null)
  })
}

test('tests accepts the scheduler contract summary alone and rejects wrong or missing output', async () => {
  const f = fixture()
  const expected = expectedSummary('scripts/verify-project-scheduler-contract.mjs')
  await f.stack.tests(process.execPath, ['-e', 'console.log("4/4 checks passed.")'], '.', {}, expected)
  for (const line of ['3/4 checks passed.', '9/9 checks passed.', '4/4 checks passed', '1 skipped\n4/4 checks passed.']) {
    await assert.rejects(f.stack.tests(process.execPath, ['-e', 'console.log(' + JSON.stringify(line) + ')'],
      '.', {}, expected), line)
  }
  await assert.rejects(f.stack.tests(process.execPath, ['-e', 'process.exit(0)'], '.', {}, expected))
  await f.stack.cleanup()
  assert.deepEqual([...f.saved.keys()], [f.foreign])
})

const childrenOf = {
  backend: [['mvn', ['verify'], 'services/wdata-server'],
    ['mvn', ['-Dtest=DorisDatasourceConnectorLiveTest', 'test'], 'services/wdata-server'],
    ['mvn', ['-Dtest=ModelingMaterializationDorisLiveTest', 'test'], 'services/wdata-server']],
  backendTests: [['mvn', ['-Dtest=ModuleBoundaryTest', 'test'], 'services/wdata-server']],
  probe: [['node', ['scripts/verify-datasource-association.mjs'], '.']],
  probeAndPermissions: [['node', ['scripts/verify-datasource-association.mjs'], '.'],
    ['pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.permissions.config.ts'], 'apps/web']],
  doris: [['pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.doris.config.ts'], 'apps/web']],
  modeling: [['pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.modeling.config.ts'], 'apps/web']],
  governance: [['pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.governance.config.ts'], 'apps/web']],
  schedulerContract: [['node', ['scripts/verify-project-scheduler-contract.mjs'], '.']]
}
for (const [name, children] of Object.entries(childrenOf)) {
  test('dispatch runs exactly the children of the ' + name + ' mode', async () => {
    const stack = new Stack()
    const calls = []
    const env = { synthetic: 'marker' }
    stack.tests = async (...args) => { calls.push(args) }
    await stack.dispatch(plan(commandLines[name]), env)
    assert.deepEqual(calls, children.map(([command, args, cwd]) => [command, args, cwd, env]))
  })
}
