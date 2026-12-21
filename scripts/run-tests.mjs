/**
 * Runs every black-box suite against a disposable environment:
 *  - a throwaway Postgres database (ebookstore_test) in the docker-compose container
 *  - a throwaway bucket (ebookstore-test) on the LOCAL S3 container, never on R2
 *  - a dev server on port 3100 started and stopped by this script
 *
 * The S3_* settings are overridden explicitly, so a .env that points at
 * Cloudflare R2 can never be touched by tests. Needs `docker compose up -d`.
 *
 *   npm test                 run all suites
 *   npm test -- storage --real-storage
 *                            run the storage suite against the S3_* settings in .env
 *                            (Cloudflare R2). Opt-in. Never empties or deletes the bucket;
 *                            the suite deletes the few objects it creates.
 *   npm test -- access       run only scripts/test-access.mjs
 *   npm run test:prod        production rehearsal: applies the real migrations to an empty
 *                            database, builds, starts with `next start` and runs the deploy
 *                            suite (security headers, secure cookies, first-admin safeguard).
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { openSync, rmSync } from 'node:fs'
import nextEnv from '@next/env'
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3'

// Opt-in smoke test against the real bucket from .env. Local mode below owns and wipes its bucket;
// real mode must never do that.
const REAL_STORAGE = process.argv.includes('--real-storage')
const PRODUCTION = process.argv.includes('--production')
if (REAL_STORAGE) nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error })

// Two people (or two assistants) working in the same checkout must not share the port, database, bucket and build
// folder. TEST_SLOT=<digit> gives a run its own set of all four, for example `TEST_SLOT=1 npm test -- admin`.
const SLOT = /^\d$/.test(process.env.TEST_SLOT ?? '') ? process.env.TEST_SLOT : ''
const PORT = 3100 + Number(SLOT || 0)
const TEST_DIST_DIR = SLOT ? `.next-test-${SLOT}` : '.next-test'
const BASE = `http://localhost:${PORT}`
const CONTAINER = 'ebookstore-postgres'
const PG_USER = process.env.POSTGRES_USER || 'ebookstore'
const PG_PASSWORD = process.env.POSTGRES_PASSWORD || 'ebookstore_dev_password'
const PG_PORT = process.env.POSTGRES_PORT || '5432'
const TEST_DB = SLOT ? `ebookstore_test_${SLOT}` : 'ebookstore_test'
const S3_ENDPOINT = `http://localhost:${process.env.S3_LOCAL_PORT || '8333'}`
const S3_BUCKET = SLOT ? `ebookstore-test-${SLOT}` : 'ebookstore-test'
const S3_KEY = 'local-dev-access-key' // local container only, see docker/seaweedfs/s3.json
const S3_SECRET = 'local-dev-secret-key'

const s3 = new S3Client({
  endpoint: S3_ENDPOINT,
  region: 'auto',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_KEY, secretAccessKey: S3_SECRET },
})

async function emptyBucket() {
  if (REAL_STORAGE) return // defence in depth: never wipe a real bucket
  let token
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: S3_BUCKET, ContinuationToken: token }))
    if (page.Contents?.length) {
      await s3.send(new DeleteObjectsCommand({ Bucket: S3_BUCKET, Delete: { Objects: page.Contents.map(({ Key }) => ({ Key })) } }))
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
}

const ALL_SUITES = ['access', 'catalog', 'storage', 'storefront', 'cart', 'orders', 'payments', 'library', 'reports', 'admin']
const PROD_SUITES = ['deploy']
const requested = process.argv.slice(2).filter((arg) => ALL_SUITES.includes(arg))
if (REAL_STORAGE && requested.some((suite) => suite !== 'storage')) {
  console.error('--real-storage only supports the storage suite.')
  process.exit(2)
}
const suites = PRODUCTION ? PROD_SUITES : REAL_STORAGE ? ['storage'] : requested.length ? requested : ALL_SUITES
if (PRODUCTION && REAL_STORAGE) {
  console.error('--production and --real-storage cannot be combined.')
  process.exit(2)
}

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

const env = {
  ...process.env,
  DATABASE_URL: `postgresql://${PG_USER}:${PG_PASSWORD}@localhost:${PG_PORT}/${TEST_DB}`,
  NEXT_PUBLIC_SERVER_URL: BASE,
  NEXT_DIST_DIR: TEST_DIST_DIR,
  ...(PRODUCTION
    ? { DEMO_MODE: 'true', INITIAL_ADMIN_EMAIL: 'first-admin@example.test', PAYLOAD_SECRET: process.env.PAYLOAD_SECRET || 'production-rehearsal-secret-0123456789abcdef', PAYMENT_WEBHOOK_SECRET: 'production-rehearsal-webhook-secret-0123456789' }
    : {}),
  ...(REAL_STORAGE
    ? {}
    : {
        S3_ENDPOINT,
        S3_BUCKET,
        S3_ACCESS_KEY_ID: S3_KEY,
        S3_SECRET_ACCESS_KEY: S3_SECRET,
        S3_REGION: 'auto',
        S3_DIRECT_UPLOADS: 'true', // so the upload-address access rules are tested
      }),
}

let server
let exitCode = 1
try {
  psql('postgres', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`)
  psql('postgres', `CREATE DATABASE ${TEST_DB}`)
  if (REAL_STORAGE) {
    const host = new URL(env.S3_ENDPOINT || 'http://missing').host
    console.log(`Using REAL storage: ${host}, bucket ${env.S3_BUCKET}. Objects created by the tests are deleted.`)
  } else {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: S3_BUCKET }))
    } catch (error) {
      if (!['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes(error?.name)) {
        throw new Error(`Local S3 is not reachable at ${S3_ENDPOINT} (${error?.name}). Run: docker compose up -d`)
      }
    }
    await emptyBucket()
  }

  // Own build folder, wiped first: a stale data cache from an earlier run must not leak into this one.
  rmSync(TEST_DIST_DIR, { recursive: true, force: true })
  if (PRODUCTION) {
    console.log('Checking that the migrations match the collections...')
    if ((await runNode(['scripts/check-migrations.mjs'], process.env)) !== 0) throw new Error('Migration check failed.')
    const npm = (args) => spawnSync('npm', args, { env, stdio: 'inherit', shell: process.platform === 'win32' }).status
    console.log('Applying migrations to an empty database...')
    if (npm(['run', 'payload', '--', 'migrate']) !== 0) throw new Error('Migrations failed.')
    console.log('Building for production...')
    if (npm(['run', 'build']) !== 0) throw new Error('Production build failed.')
  }
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', PRODUCTION ? 'start' : 'dev', '-p', String(PORT)], {
    env,
    // TEST_SERVER_LOG=<file> keeps the server output, to debug a failing check.
    stdio: process.env.TEST_SERVER_LOG ? ['ignore', openSync(process.env.TEST_SERVER_LOG, 'w'), openSync(process.env.TEST_SERVER_LOG, 'a')] : 'ignore',
    detached: process.platform !== 'win32',
  })
  await waitForServer(server)

  exitCode = 0
  for (const suite of suites) {
    resetData()
    await emptyBucket()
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
  rmSync(TEST_DIST_DIR, { recursive: true, force: true })
  await new Promise((r) => setTimeout(r, 1500))
  try {
    psql('postgres', `DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`)
  } catch {}
  if (!REAL_STORAGE) {
    try {
      await emptyBucket()
      await s3.send(new DeleteBucketCommand({ Bucket: S3_BUCKET }))
    } catch {}
  }
}
process.exit(exitCode)
