import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { accessSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

// WI18 disposable stack. `plan` is the single allow-list of what may run here: `--backend`,
// `--backend-tests <pattern>`, the datasource association probe (alone or with the permissions
// Playwright suite), the Doris, the modeling and the governance Playwright suites, and the project
// scheduler contract probe (alone, without Playwright). Everything else is refused before Docker is
// touched, and `expectedSummary` is the only source of a probe's summary line.

const loopback = '127.0.0.1'
const hex = (n = 16) => randomBytes(n).toString('hex')
const label = 'wdata.wi18-stack'
const probe = 'node scripts/verify-datasource-association.mjs'
const permissions = 'cd apps/web && pnpm exec playwright test -c playwright.permissions.config.ts'
const doris = 'cd apps/web && pnpm exec playwright test -c playwright.doris.config.ts'
const modeling = 'cd apps/web && pnpm exec playwright test -c playwright.modeling.config.ts'
const governance = 'cd apps/web && pnpm exec playwright test -c playwright.governance.config.ts'
const schedulerContract = 'node scripts/verify-project-scheduler-contract.mjs'

const modes = [
  { args: ['--backend'], backend: true },
  { args: ['--backend-tests', null], backend: true, backendTests: true },
  { args: ['bash', '-c', probe], probe: 'scripts/verify-datasource-association.mjs' },
  { args: ['bash', '-c', probe + ' && ' + permissions], probe: 'scripts/verify-datasource-association.mjs',
    playwright: 'playwright.permissions.config.ts' },
  { args: ['bash', '-c', doris], playwright: 'playwright.doris.config.ts' },
  { args: ['bash', '-c', modeling], playwright: 'playwright.modeling.config.ts' },
  { args: ['bash', '-c', governance], playwright: 'playwright.governance.config.ts' },
  { args: ['bash', '-c', schedulerContract], probe: 'scripts/verify-project-scheduler-contract.mjs' }
]

// `--backend-tests` takes one Maven test-class pattern: at most 80 characters out of letters,
// digits and `* , . # [ ] $`. Everything else is refused before Docker is touched.
const backendTestsPattern = pattern => /^[A-Za-z0-9*,.#\[$\]]{1,80}$/.test(pattern)

/** Resolves one admitted command line to what it runs; null for anything not listed above. */
export function plan(args) {
  const backendTests = args.length === 2 && args[0] === '--backend-tests'
    && backendTestsPattern(args[1]) ? args[1] : null
  if (args.length === 2 && args[0] === '--backend-tests') {
    return backendTests ? { backend: true, backendTests, probe: null, playwright: null } : null
  }
  const mode = modes.find(candidate => candidate.args.length === args.length
    && candidate.args.every((value, index) => value === args[index]))
  return mode ? { backend: Boolean(mode.backend), backendTests: mode.backendTests ? args[1] : null,
    probe: mode.probe ?? null, playwright: mode.playwright ?? null } : null
}

const summaries = {
  'scripts/verify-datasource-association.mjs': /^9\/9 checks passed\.$/m,
  'scripts/verify-project-scheduler-contract.mjs': /^4\/4 checks passed\.$/m
}

/** The summary line a probe must print; an unregistered script throws instead of matching anything. */
export function expectedSummary(script) {
  const expected = summaries[script]
  if (!expected) throw new Error('isolated stack: no expected summary for ' + script)
  return expected
}

function ensure(condition) {
  if (!condition) throw new Error('isolated stack prerequisite failed')
}

function execute(command, args, input, env = process.env) {
  return execFileSync(command, args, {
    timeout: 60_000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8', input, env
  }).trim()
}

async function freePort(port = 0, host = loopback) {
  return new Promise((accept, reject) => {
    const socket = createServer()
    socket.once('error', reject)
    socket.listen(port, host, () => {
      const value = socket.address().port
      socket.close(() => accept(value))
    })
  })
}

// Only signal descendants from a single process snapshot and re-check start times before escalation.
// A browser may have its own process group, so a group signal alone is insufficient.
function snapshot() {
  const processes = new Map()
  for (const line of execute('ps', ['-axo', 'pid=,ppid=,stat=,lstart=']).split('\n')) {
    const [, pid, parent, state, start] = line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/)
    if (!state.startsWith('Z')) processes.set(Number(pid), { parent: Number(parent), start })
  }
  return processes
}

async function stopTree(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode) return
  const initial = snapshot()
  if (!initial.has(child.pid)) return
  ensure(initial.get(child.pid).parent === process.pid)
  const tree = new Set([child.pid])
  for (const parent of tree) {
    for (const [pid, row] of initial) if (row.parent === parent) tree.add(pid)
  }
  for (let step = 0; step <= 100; step++) {
    const current = snapshot()
    for (const pid of tree) {
      if (current.get(pid)?.start !== initial.get(pid).start) tree.delete(pid)
      else if (step === 0 || step === 50) {
        try { process.kill(pid, step ? 'SIGKILL' : 'SIGTERM') } catch (e) { if (e.code !== 'ESRCH') throw e }
      }
    }
    if (!tree.size) return
    await sleep(100)
  }
  throw new Error('child cleanup failed')
}

function docker(args, input, env) {
  return execute('docker', args, input, env ? { ...process.env, ...env } : undefined)
}

export class Stack {
  id = hex(12)
  containers = []
  children = []
  signal = 0
  stage = 'prerequisites'
  progress(stage) { this.stage = stage; console.log('WI18 ' + stage) }
  docker = docker

  create(kind, internalPort, image, options = [], env, command = []) {
    const name = 'wi18-' + kind + '-' + this.id
    const container = { name, internalPort }
    this.containers.push(container)
    container.id = this.docker(['run', '-d', '--name', name, '--label', label + '=' + this.id,
      '-p', loopback + '::' + internalPort, ...options, image, ...command], undefined, env)
    ensure(/^[a-f0-9]{64}$/.test(container.id))
    container.port = this.verify(container)
    return container
  }

  identity(id, name) {
    const format = '{{.Id}} {{.Name}} {{index .Config.Labels "' + label + '"}}'
    ensure(this.docker(['inspect', '-f', format, id]) === id + ' /' + name + ' ' + this.id)
  }

  verify({ id, name, internalPort }) {
    this.identity(id, name)
    ensure(this.docker(['inspect', '-f', '{{.State.Running}}', id]) === 'true')
    const binding = this.docker(['port', id, internalPort + '/tcp'])
    const match = /^127\.0\.0\.1:([1-9]\d{0,4})$/.exec(binding)
    ensure(match && +match[1] <= 65535)
    return match[1]
  }

  async cleanup() {
    let failed = false
    for (const child of this.children.reverse()) {
      try { await stopTree(child) } catch { failed = true }
    }
    for (const { id, name } of this.containers.reverse()) {
      try {
        // Resolve an interrupted docker run only by the unique label AND exact name.
        const find = () => this.docker(['ps', '-aq', '--no-trunc', '--filter', 'label=' + label + '=' + this.id,
          '--filter', 'name=^/' + name + '$'])
        const actual = find()
        if (!actual && !id) continue
        ensure(/^[a-f0-9]{64}$/.test(actual) && (!id || actual === id))
        this.identity(actual, name)
        this.docker(['rm', '-fv', actual])
        ensure(!find())
      } catch { failed = true }
    }
    if (this.tmp) {
      try { rmSync(this.tmp, { recursive: true }) } catch { failed = true }
    }
    if (this.lock) {
      try { rmdirSync(this.lock) } catch { failed = true }
    }
    ensure(!failed)
  }

  async ready(check, seconds = 300) {
    const end = Date.now() + seconds * 1000
    do {
      ensure(!this.signal && this.children.every(c => c.pid && c.exitCode === null && !c.signalCode))
      if (await check()) return
      await sleep(1000)
    } while (Date.now() < end)
    throw new Error('readiness timeout')
  }

  async databases() {
    this.progress('containers')
    const pg = this.create('postgres', 5432, 'postgres:16-alpine', ['-e', 'POSTGRES_PASSWORD'], { POSTGRES_PASSWORD: hex() })
    const redisPassword = hex()
    const redis = this.create('redis', 6379, 'redis:7.2.17', ['-e', 'REDIS_PASSWORD'], { REDIS_PASSWORD: redisPassword },
      ['sh', '-c', 'exec redis-server --requirepass "$REDIS_PASSWORD"'])
    const fe = this.create('doris', 9030, 'apache/doris:all-in-one-4.1.5', ['-e', 'BE_CONFIG_EXTRA=enable_file_cache = false'])
    ensure(new Set(this.containers.map(c => c.port)).size === 3)
    this.progress('PostgreSQL')
    await this.ready(() => {
      try { this.docker(['exec', pg.id, 'pg_isready', '-h', loopback, '-U', 'postgres']); return true } catch { return false }
    }, 60)
    const adminPassword = hex(), businessPassword = hex(), targetPassword = hex(), dorisPassword = hex()
    const writerPassword = hex(), viewerPassword = hex()
    const psql = db => ['exec', '-i', pg.id, 'psql', '-X', '-U', 'postgres', '-d', db, '-tA', '-v', 'ON_ERROR_STOP=1']
    this.docker(psql('postgres'), `
CREATE ROLE wi18_admin LOGIN PASSWORD '${adminPassword}';
CREATE DATABASE wi18_admin OWNER wi18_admin;
CREATE ROLE wi18_biz LOGIN PASSWORD '${businessPassword}';
CREATE DATABASE wi18_biz OWNER wi18_biz;
\\c wi18_biz
CREATE SCHEMA wdata AUTHORIZATION wi18_biz;
CREATE ROLE wi18_ro LOGIN PASSWORD '${targetPassword}';
CREATE DATABASE wi18_target;
\\c wi18_target
CREATE TABLE wd_e2e_orders (id bigint PRIMARY KEY, order_name text, amount numeric(10,2));
CREATE TABLE wd_e2e_customers (id bigint PRIMARY KEY, customer_name text, city text);
INSERT INTO wd_e2e_orders VALUES (1, 'e2e-order', 12.34);
INSERT INTO wd_e2e_customers VALUES (1, 'e2e-customer', 'sinuiju');
GRANT CONNECT ON DATABASE wi18_target TO wi18_ro;
GRANT USAGE ON SCHEMA public TO wi18_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO wi18_ro;
`)
    this.progress('Doris FE/BE readiness')
    await this.ready(() => {
      try {
        this.docker(['exec', fe.id, 'bash', '-c', 'mysql -h 127.0.0.1 -P 9030 -uroot -N -e "SHOW BACKENDS" | cut -f 10 | grep -qx true'])
        return true
      } catch { return false }
    })
    this.progress('Doris synthetic objects')
    this.docker(['exec', '-i', fe.id, 'mysql', '-h', loopback, '-P', '9030', '-uroot'], `
CREATE DATABASE wi18_doris;
USE wi18_doris;
CREATE TABLE doris_orders (doris_id BIGINT NOT NULL, doris_tag VARCHAR(40)) UNIQUE KEY(doris_id)
  DISTRIBUTED BY HASH(doris_id) BUCKETS 1 PROPERTIES ("replication_num"="1");
CREATE TABLE doris_hidden (id INT) DUPLICATE KEY(id)
  DISTRIBUTED BY HASH(id) BUCKETS 1 PROPERTIES ("replication_num"="1");
CREATE VIEW doris_summary AS SELECT doris_id FROM doris_orders;
CREATE USER 'wi18_reader' IDENTIFIED BY '${dorisPassword}';
GRANT SELECT_PRIV ON wi18_doris.doris_orders TO 'wi18_reader';
GRANT SELECT_PRIV ON wi18_doris.doris_summary TO 'wi18_reader';
CREATE DATABASE wi18_modeling;
CREATE USER 'wi18_writer' IDENTIFIED BY '${writerPassword}';
GRANT CREATE_PRIV, SELECT_PRIV, DROP_PRIV ON wi18_modeling.* TO 'wi18_writer';
CREATE USER 'wi18_viewer' IDENTIFIED BY '${viewerPassword}';
GRANT SELECT_PRIV ON wi18_modeling.* TO 'wi18_viewer';
`)
    return { pg, redis, fe, redisPassword, adminPassword, businessPassword, targetPassword, dorisPassword, writerPassword, viewerPassword, psql }
  }

  async service(java, jar, port, config) {
    ensure(!this.signal && port !== 5173)
    await freePort(port)
    const child = spawn(java, ['-jar', jar], {
      cwd: this.tmp, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: this.tmp, ...config }
    })
    this.children.push(child)
    child.on('error', () => {})
    const url = 'http://' + loopback + ':' + port
    await this.ready(async () => {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'manual' })
        await response.body.cancel()
        return execute('lsof', ['-nP', '-a', '-p', String(child.pid), '-iTCP:' + port, '-sTCP:LISTEN', '-t']) === String(child.pid)
      } catch { return false }
    })
    return url
  }

  checkTargets(db, env) {
    for (const c of this.containers) ensure(this.verify(c) === c.port)
    for (const [prefix, c] of [['WDATA_E2E_TARGET_', db.pg], ['WDATA_E2E_DORIS_', db.fe]]) {
      ensure(env[prefix + 'HOST'] === loopback && env[prefix + 'PORT'] === c.port)
      for (const suffix of ['DATABASE', 'USERNAME', 'PASSWORD']) ensure(env[prefix + suffix])
    }
    ensure(Object.values(env).every(Boolean))
  }

  checkApplicationTargets(db, env, adminUrl, businessUrl) {
    this.checkTargets(db, env)
    for (const key of ['E2E_USERNAME', 'E2E_PASSWORD', 'E2E_MEMBER_USERNAME', 'E2E_MEMBER_PASSWORD',
      'WDATA_E2E_TARGET_SCHEMA', 'WDATA_ADMIN_URL', 'WDATA_BUSINESS_URL', 'WDATA_PROBE_SQL_COMMAND']) ensure(env[key])
    ensure(env.WDATA_ADMIN_URL === adminUrl && env.WDATA_BUSINESS_URL === businessUrl)
    for (const url of [adminUrl, businessUrl]) ensure(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(url))
    ensure(env.WDATA_PROBE_SQL_COMMAND === JSON.stringify(['docker', ...db.psql('wi18_biz')]))
    ensure(db.psql('wi18_biz')[2] === db.pg.id)
  }

  async run(args) {
    const mode = plan(args)
    ensure(mode)
    const backend = mode.backend
    ensure(!Object.keys(process.env).some(key => /^(WDATA_(TEST_|ADMIN_URL|BUSINESS_URL|PROBE_SQL_COMMAND|DORIS_STACK_ID|E2E_(DORIS_|TARGET_|DIAGNOSTICS))|E2E_MEMBER_)/.test(key)))
    this.progress('host lock')
    const lock = backend ? '/private/tmp/wdata-wi18-backend.lock' : '/private/tmp/wdata-wi19-isolated-stack.lock'
    mkdirSync(lock)
    this.lock = lock
    this.tmp = mkdtempSync(resolve(tmpdir(), 'wi18-stack-'))
    if (!backend) {
      this.progress('port 5173')
      await freePort(5173)
      await freePort(5173, 'localhost')
    }
    this.progress('jars and runtime')
    const adminJar = resolve(process.env.WDATA_ADMIN_JAR || '_tmp/continew-admin-wi3/continew-server/target/continew-admin.jar')
    const businessJar = resolve('services/wdata-server/target/wdata-server-0.1.0-SNAPSHOT.jar')
    const isolatedJar = resolve(this.tmp, 'wdata-server.jar')
    if (!backend) {
      accessSync(adminJar)
      copyFileSync(businessJar, isolatedJar)
    }
    const jdk = version => (process.env['WDATA_JDK' + version + '_HOME'] || execute('/usr/libexec/java_home', ['-v', version])) + '/bin/java'
    const java21 = !backend && jdk(21), java17 = jdk(17)
    const helpers = readFileSync('apps/web/e2e/helpers.ts', 'utf8')
    const account = key => process.env[key] ?? helpers.match(new RegExp("^export const " + key + " = process.env." + key + " \\?\\? '([^']+)'$", 'm'))?.[1]
    const db = await this.databases()
    const env = {
      E2E_USERNAME: account('E2E_USERNAME'), E2E_PASSWORD: account('E2E_PASSWORD'),
      E2E_MEMBER_USERNAME: 'member_' + hex(4), E2E_MEMBER_PASSWORD: hex(14) + 'A7',
      WDATA_E2E_TARGET_HOST: loopback, WDATA_E2E_TARGET_PORT: db.pg.port, WDATA_E2E_TARGET_DATABASE: 'wi18_target',
      WDATA_E2E_TARGET_SCHEMA: 'public', WDATA_E2E_TARGET_USERNAME: 'wi18_ro', WDATA_E2E_TARGET_PASSWORD: db.targetPassword,
      WDATA_E2E_DORIS_HOST: loopback, WDATA_E2E_DORIS_PORT: db.fe.port, WDATA_E2E_DORIS_DATABASE: 'wi18_doris',
      WDATA_E2E_DORIS_USERNAME: 'wi18_reader', WDATA_E2E_DORIS_PASSWORD: db.dorisPassword,
      // The one account that may create tables: what the modeling materialization chain runs with.
      WDATA_E2E_DORIS_WRITER_HOST: loopback, WDATA_E2E_DORIS_WRITER_PORT: db.fe.port,
      WDATA_E2E_DORIS_WRITER_DATABASE: 'wi18_modeling', WDATA_E2E_DORIS_WRITER_USERNAME: 'wi18_writer',
      WDATA_E2E_DORIS_WRITER_PASSWORD: db.writerPassword,
      // Sees the same database but may not create tables: the refused-account case.
      WDATA_E2E_DORIS_VIEWER_HOST: loopback, WDATA_E2E_DORIS_VIEWER_PORT: db.fe.port,
      WDATA_E2E_DORIS_VIEWER_DATABASE: 'wi18_modeling', WDATA_E2E_DORIS_VIEWER_USERNAME: 'wi18_viewer',
      WDATA_E2E_DORIS_VIEWER_PASSWORD: db.viewerPassword,
      WDATA_DORIS_STACK_ID: this.id, WDATA_PROBE_SQL_COMMAND: JSON.stringify(['docker', ...db.psql('wi18_biz')])
    }
    if (backend) {
      this.progress('backend fixtures')
      const migration = 'services/wdata-server/src/main/resources/db/migration'
      // Every migration the application's own changelog registers, applied in changelog order.
      const changelog = readFileSync('services/wdata-server/src/main/resources/db/changelog.xml', 'utf8')
      const files = [...changelog.matchAll(/<sqlFile path="db\/migration\/([0-9][0-9A-Za-z_-]*\.sql)"/g)]
        .map(match => match[1])
      ensure(files.length > 0 && new Set(files).size === files.length)
      for (const file of files) accessSync(resolve(migration, file))
      this.docker(db.psql('postgres'), 'CREATE DATABASE wi18_test OWNER wi18_biz;')
      this.docker(db.psql('wi18_test'), 'SET ROLE wi18_biz;\n' +
        files.map(file => readFileSync(resolve(migration, file), 'utf8')).join('\n'))
      this.docker(db.psql('wi18_target'), `
CREATE SCHEMA fixture;
CREATE TABLE fixture."customer_%" (id BIGINT PRIMARY KEY, "amount_%" numeric(10,2), note text);
INSERT INTO fixture."customer_%" VALUES (1, 10.00, 'alpha'), (2, 20.00, 'beta'), (3, 30.00, 'gamma');
GRANT USAGE ON SCHEMA fixture TO wi18_ro;
GRANT CREATE ON SCHEMA fixture TO wi18_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA fixture TO wi18_ro;
`)
      this.docker(['exec', '-i', db.fe.id, 'mysql', '-h', loopback, '-P', '9030', '-uroot'], [
        'CREATE DATABASE `wi18-alt`;',
        'CREATE TABLE `wi18-alt`.`doris_orders` (alt_id INT NOT NULL, alt_value VARCHAR(30)) DUPLICATE KEY(alt_id)',
        '  DISTRIBUTED BY HASH(alt_id) BUCKETS 1 PROPERTIES ("replication_num"="1");',
        'CREATE TABLE `wi18_doris`.`doris``quoted` (quoted_id INT NOT NULL, quoted_value VARCHAR(30)) DUPLICATE KEY(quoted_id)',
        '  DISTRIBUTED BY HASH(quoted_id) BUCKETS 1 PROPERTIES ("replication_num"="1");',
        'CREATE TABLE `wi18_doris`.`doris_select_rows` (row_id INT NOT NULL, row_text VARCHAR(20))'
          + ' DUPLICATE KEY(row_id) DISTRIBUTED BY HASH(row_id) BUCKETS 1 PROPERTIES ("replication_num"="1");',
        'INSERT INTO `wi18_doris`.`doris_select_rows` VALUES '
          + Array.from({ length: 1200 }, (_, i) => `(${i}, 'r${i}')`).join(',') + ';',
        'CREATE TABLE `wi18_doris`.`doris_char_rows` (id INT NOT NULL, name VARCHAR(40))'
          + ' DUPLICATE KEY(id) DISTRIBUTED BY HASH(id) BUCKETS 1 PROPERTIES ("replication_num"="1");',
        // Names with spaces, a tab, an empty string and a null: what the whitespace class of a quality rule matches.
        "INSERT INTO `wi18_doris`.`doris_char_rows` VALUES (1, 'ab cd'), (2, 'abcd'), (3, 'a-b'), (4, NULL),"
          + " (5, ''), (6, ' cd'), (7, CONCAT('ab', CHAR(9), 'cd')), (8, 'a1b'), (9, 'ab1'), (10, '7');",
        "GRANT SELECT_PRIV ON `wi18-alt`.`doris_orders` TO 'wi18_reader';",
        "GRANT SELECT_PRIV ON `wi18_doris`.`doris_char_rows` TO 'wi18_reader';",
        "GRANT SELECT_PRIV ON `wi18_doris`.`doris``quoted` TO 'wi18_reader';",
        "GRANT SELECT_PRIV ON `wi18_doris`.`doris_select_rows` TO 'wi18_reader';"
      ].join('\n'))
      Object.assign(env, {
        WDATA_E2E_DORIS_ALT_DATABASE: 'wi18-alt',
        JAVA_HOME: resolve(java17, '../..'),
        WDATA_TEST_DB_URL: 'jdbc:postgresql://' + loopback + ':' + db.pg.port + '/wi18_test',
        WDATA_TEST_DB_USER: 'wi18_biz', WDATA_TEST_DB_PASSWORD: db.businessPassword,
        WDATA_TEST_SOURCE_HOST: loopback, WDATA_TEST_SOURCE_PORT: db.pg.port, WDATA_TEST_SOURCE_DATABASE: 'wi18_target',
        WDATA_TEST_SOURCE_USER: 'wi18_ro', WDATA_TEST_SOURCE_PASSWORD: db.targetPassword
      })
      this.progress('tests')
      this.checkTargets(db, env)
      await this.dispatch(mode, env)
      this.checkTargets(db, env)
      return
    }
    this.progress('Admin')
    this.checkTargets(db, env)
    const jdbc = 'jdbc:postgresql://' + loopback + ':' + db.pg.port + '/'
    const adminPort = await freePort()
    const adminUrl = await this.service(java21, adminJar, adminPort, {
      PROFILES_ACTIVE: 'dev', SERVER_ADDRESS: loopback, SERVER_PORT: adminPort,
      SPRING_DATASOURCE_URL: jdbc + 'wi18_admin?stringtype=unspecified',
      SPRING_DATASOURCE_DRIVER_CLASS_NAME: 'org.postgresql.Driver', SPRING_DATASOURCE_USERNAME: 'wi18_admin',
      DB_PWD: db.adminPassword, REDIS_HOST: loopback, REDIS_PORT: db.redis.port, REDIS_PWD: db.redisPassword, REDIS_DB: '0',
      SPRING_LIQUIBASE_CHANGE_LOG: 'classpath:/db/changelog/db.changelog-wdata-postgresql.yaml'
    })
    env.WDATA_ADMIN_URL = adminUrl
    this.progress('captcha')
    ensure(this.docker(db.psql('wi18_admin'), "UPDATE sys_option SET value='0' WHERE code='LOGIN_CAPTCHA_ENABLED';") === 'UPDATE 1')
    const redis = ['exec', db.redis.id, 'sh', '-c', 'export REDISCLI_AUTH="$REDIS_PASSWORD"; exec redis-cli -e "$@"', 'sh']
    const scan = [...redis, '--scan', '--pattern', '*LOGIN_CAPTCHA_ENABLED*']
    for (const key of this.docker(scan).split('\n').filter(Boolean)) this.docker([...redis, 'DEL', key])
    ensure(!this.docker(scan))
    this.progress('business service')
    this.checkTargets(db, env)
    const businessPort = await freePort()
    const businessUrl = await this.service(java17, isolatedJar, businessPort, {
      WDATA_DB_URL: jdbc + 'wi18_biz?currentSchema=wdata', WDATA_DB_USER: 'wi18_biz', WDATA_DB_PASSWORD: db.businessPassword,
      WDATA_IDENTITY_BASE_URL: env.WDATA_ADMIN_URL, WDATA_PORT: businessPort, WDATA_BIND_ADDRESS: loopback,
      WDATA_DS_ENABLED: 'false', WDATA_DATASOURCE_MASTER_KEY: randomBytes(32).toString('base64'),
      WDATA_DATASOURCE_ALLOWED_HOSTS: loopback + ':' + db.pg.port + ',' + loopback + ':' + db.fe.port
    })
    env.WDATA_BUSINESS_URL = businessUrl
    this.progress('tests')
    this.checkApplicationTargets(db, env, adminUrl, businessUrl)
    console.log('WI18 PostgreSQL, Redis, Doris 4.1.5, Admin and business service ready')
    // Execute known commands only. A successful shell exit without test results cannot pass.
    await this.dispatch(mode, env)
    this.checkTargets(db, env)
    ensure(this.children.slice(0, 2).every(c => c.exitCode === null && !c.signalCode))
  }

  /** Runs exactly the children a mode describes, through `this.tests`; nothing else happens here. */
  async dispatch(mode, env) {
    if (mode.backend) {
      if (mode.backendTests) {
        await this.tests('mvn', ['-Dtest=' + mode.backendTests, 'test'], 'services/wdata-server', env)
        return
      }
      await this.tests('mvn', ['verify'], 'services/wdata-server', env)
      await this.tests('mvn', ['-Dtest=DorisDatasourceConnectorLiveTest', 'test'], 'services/wdata-server', env)
      await this.tests('mvn', ['-Dtest=ModelingMaterializationDorisLiveTest', 'test'], 'services/wdata-server', env)
      return
    }
    if (mode.probe) await this.tests('node', [mode.probe], '.', env)
    if (mode.playwright) await this.tests('pnpm', ['exec', 'playwright', 'test', '-c', mode.playwright], 'apps/web', env)
  }

  async tests(command, args, cwd, env, summary) {
    ensure(!this.signal)
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env, FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'] })
    this.children.push(child)
    let output = ''
    child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-64000) })
    child.stderr.on('data', chunk => { output = (output + chunk.toString()).slice(-64000) })
    await new Promise((resolve, reject) => {
      const timer = setInterval(() => { if (this.signal) { clearInterval(timer); reject(new Error('interrupted')) } }, 100)
      child.on('error', () => { clearInterval(timer); reject(new Error('launch failed')) })
      child.on('close', code => { clearInterval(timer); if (code === 0) resolve(); else reject(new Error('test failed')) })
    }).catch(error => {
      const details = output.match(/(?:datasource-(?:doris|permissions)\.spec\.ts|member-api\.ts|verify-project-scheduler-contract\.mjs|DorisDatasourceConnectorLiveTest\.java):\d+(?::\d+)?|HTTP [1-5]\d{2}|WI18_STEP=\d+|Tests run: \d+, Failures: \d+, Errors: \d+, Skipped: \d+/g)
      console.error('WI18 diagnostic', [...new Set(details ?? [])].slice(-30))
      throw error
    })
    if (command === 'mvn') {
      const counts = output.match(/Tests run: [1-9]\d*, Failures: 0, Errors: 0, Skipped: \d+/g)
      ensure(counts?.length)
      const total = counts.at(-1)
      console.log(args[0], total)
      // The two real DolphinScheduler cases belong to a different, non-provisioned integration.
      if (args[0] === 'verify') {
        ensure(total.endsWith('Skipped: 2') && /Skipped: 2, .*SchedulerProjectDolphinTest/.test(output))
        for (const name of ['PgDatasourceConnectorLiveTest', 'DorisDatasourceConnectorLiveTest', 'ModelingMaterializationDorisLiveTest', 'DatasourceServicePostgresTest']) {
          ensure(output.split('\n').some(line => line.includes(name) && line.includes('Skipped: 0,')))
        }
      } else ensure(total.endsWith('Skipped: 0'))
      return
    }
    // A probe's expected line comes from `summary` when given, otherwise from its registered script name.
    const expected = summary ?? (command === 'node' ? expectedSummary(args[0]) : /^\s*[1-9]\d* passed \([0-9.hms ]+\)$/m)
    const result = output.match(expected)
    ensure(result && !/^\s*\d+ (skipped|flaky|did not run)/m.test(output))
    console.log(command, result[0].trim())
  }
}

async function main() {
  const stack = new Stack()
  for (const [name, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) {
    process.on(name, () => { stack.signal ||= code })
  }
  try {
    await stack.run(process.argv.slice(2))
  } catch (error) {
    const code = /^[A-Z_]{1,32}$/.test(error.code) ? error.code : ''
    const sql = error.stderr?.match?.(/^ERROR [0-9]+ \([A-Z0-9]{5}\) at line \d+/m)
    if (sql) console.error('WI18 SQL diagnostic', sql[0])
    const line = error.stack?.match(/isolated-doris-stack\.mjs:(\d+):\d+/g)?.slice(0, 4)
    console.error('WI18 failed at ' + stack.stage, code, line, '(raw output suppressed)')
    process.exitCode = stack.stage === 'tests' ? 1 : 2
  } finally {
    try {
      await stack.cleanup()
      console.log('WI18 cleanup verified')
    } catch {
      console.error('WI18 cleanup failed for run ' + stack.id)
      process.exitCode = 1
    }
    if (stack.signal) process.exitCode = stack.signal
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
