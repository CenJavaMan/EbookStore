/**
 * Runs every black-box suite against a disposable environment:
 *  - a throwaway Postgres database (ebookstore_test) in the docker-compose container
 *  - throwaway upload folders under the OS temp dir
 *  - a dev server on port 3100 started and stopped by this script
 *
 * It never touches the development database or the project's upload folders.
 * Requires `docker compose up -d` to be running.
 *
 *   npm test                 run all suites
 *   npm test -- access       run only scripts/test-access.mjs
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const PORT = 3100
const BASE = `http://localhost:${PORT}`
const CONTAINER = 'ebookstore-postgres'
const PG_USER = process.env.POSTGRES_USER || 'ebookstore'
const PG_PASSWORD = process.env.POSTGRES_PASSWORD || 'ebookstore_dev_password'
const PG_PORT = process.env.POSTGRES_PORT || '5432'
const TEST_DB = 'ebookstore_test'

const ALL_SUITES = ['access', 'catalog']
const requested = process.argv.slice(2).filter((arg) => ALL_SUITES.includes(arg))
const suites = requested.length ? requested : ALL_SUITES

const psql = (db, sql) =>
  execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', db, '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })

const resetData = () =>
  psql(
    TEST_DB,
    `DO $$ DECLARE t text; BEGIN
       FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE 'payload\\_migrations%' LOOP
         EXECUTE format('TRUNCATE TABLE %I RESTART IDENTITY CASCADE', t);
       END LOOP;
     END $$;`,
  )

const killTree = (child) => {
  if (!child?.pid) return
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGTERM')
  } catch {}
}

const runNode = (args, env) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', ...args], { stdio: 'inherit', env })
    child.on('exit', (code) => resolve(code ?? 1))
  })

async function waitForServer(child) {
  const deadline = Date.now() + 180_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Dev server exited early. Is port 3100 already in use?')
    try {
      const res = await fetch(`${BASE}/api/users/me`, { signal: AbortSignal.timeout(5000) })
      if (res.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error('Dev server did not become ready in time.')
}

const uploadRoot = mkdtempSync(path.join(tmpdir(), 'ebookstore-test-'))
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://${PG_USER}:${PG_PASSWORD}@localhost:${PG_PORT}/${TEST_DB}`,
  NEXT_PUBLIC_SERVER_URL: BASE,
  UPLOADS_DIR: path.join(uploadRoot, 'public'),
  PRIVATE_UPLOADS_DIR: path.join(uploadRoot, 'private'),
}

let server
let exitCode = 1
try {
  psql('postgres', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`)
  psql('postgres', `CREATE DATABASE ${TEST_DB}`)

  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', String(PORT)], {
    env,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
  })
  await waitForServer(server)

  exitCode = 0
  for (const suite of suites) {
    resetData()
    console.log(`\n=== ${suite} ===`)
    const code = await runNode([`scripts/test-${suite}.mjs`, BASE], env)
    if (code !== 0) exitCode = code
  }
  console.log(exitCode === 0 ? '\nAll suites passed.' : '\nSome suites FAILED.')
} catch (error) {
  console.error(`\nCould not run tests: ${error.message}`)
  exitCode = 2
} finally {
  killTree(server)
  await new Promise((r) => setTimeout(r, 1500))
  try {
    psql('postgres', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`)
  } catch {}
  rmSync(uploadRoot, { recursive: true, force: true })
}
process.exit(exitCode)
