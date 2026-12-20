/**
 * Fails if the collections changed but no migration was written for it.
 * Applies all migrations to a throwaway database, then asks Payload to generate a
 * new migration; if it would not be empty, the schema has drifted.
 *
 *   npm run migrations:check        (needs: docker compose up -d)
 *
 * When this fails run:  npm run payload -- migrate:create <name>
 * then review the generated SQL and commit it.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, rmSync } from 'node:fs'

const CONTAINER = 'ebookstore-postgres'
const USER = process.env.POSTGRES_USER || 'ebookstore'
const PASSWORD = process.env.POSTGRES_PASSWORD || 'ebookstore_dev_password'
const PORT = process.env.POSTGRES_PORT || '5432'
const DB = 'ebookstore_migcheck'
const DIR = 'src/migrations'

const psql = (sql) => execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', USER, '-d', 'postgres', '-c', sql], { stdio: 'ignore' })
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${DB}`,
  PAYLOAD_SECRET: process.env.PAYLOAD_SECRET || 'migration-check-secret-not-used-for-anything',
  S3_ENDPOINT: 'http://localhost:8333',
  S3_BUCKET: 'unused',
  S3_ACCESS_KEY_ID: 'unused',
  S3_SECRET_ACCESS_KEY: 'unused',
}
const payload = (...args) =>
  spawnSync('npm', ['run', 'payload', '--', ...args], { env, encoding: 'utf8', shell: process.platform === 'win32' })

const before = new Set(readdirSync(DIR))
let code = 0
try {
  psql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`)
  psql(`CREATE DATABASE ${DB}`)
  const migrate = payload('migrate')
  if (migrate.status !== 0) {
    console.error(migrate.stdout, migrate.stderr)
    throw new Error('Applying the migrations to an empty database failed.')
  }
  const created = payload('migrate:create', 'drift_check', '--skip-empty')
  if (created.status !== 0) {
    console.error(created.stdout, created.stderr)
    throw new Error('Could not compare the schema with the migrations.')
  }
  const added = readdirSync(DIR).filter((name) => !before.has(name))
  if (added.length) {
    for (const name of added) rmSync(`${DIR}/${name}`)
    // migrate:create also rewrote index.ts; restore it from git.
    spawnSync('git', ['checkout', '--', `${DIR}/index.ts`], { stdio: 'ignore' })
    console.error(`\nSchema drift: the collections differ from the migrations.\nRun: npm run payload -- migrate:create <name>`)
    code = 1
  } else {
    console.log('Migrations match the collections.')
  }
} catch (error) {
  console.error(`\n${error.message}`)
  code = 2
} finally {
  try {
    psql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`)
  } catch {}
}
process.exit(code)
