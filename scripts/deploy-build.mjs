/**
 * Build step for Vercel (see vercel.json): check the environment, apply database
 * migrations, then build the app. Run locally with: npm run deploy:build
 *
 * Why migrate during the build: the schema in production must match the code that is
 * about to be deployed. If a migration fails, the build fails and the previous
 * deployment keeps serving traffic, so a bad migration never goes live half-applied.
 */
import { spawnSync } from 'node:child_process'

const REQUIRED = ['DATABASE_URL', 'PAYLOAD_SECRET', 'NEXT_PUBLIC_SERVER_URL', 'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'PAYMENT_WEBHOOK_SECRET']
const missing = REQUIRED.filter((name) => !process.env[name]?.trim())
if (missing.length) {
  console.error(`\nMissing environment variables: ${missing.join(', ')}\nSee docs/deployment.md.`)
  process.exit(1)
}
if (process.env.PAYLOAD_SECRET.length < 32) {
  console.error('\nPAYLOAD_SECRET is too short. Use at least 32 random characters (see docs/deployment.md).')
  process.exit(1)
}
if (process.env.PAYMENT_WEBHOOK_SECRET.length < 32) {
  console.error('\nPAYMENT_WEBHOOK_SECRET is too short. Use at least 32 random characters (see docs/deployment.md).')
  process.exit(1)
}
if (!/^https:\/\//.test(process.env.NEXT_PUBLIC_SERVER_URL) && process.env.NODE_ENV === 'production' && process.env.VERCEL) {
  console.error('\nNEXT_PUBLIC_SERVER_URL must start with https:// in production.')
  process.exit(1)
}

const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env }, shell: process.platform === 'win32' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

// DDL is safest over a direct connection. Neon provides one as DATABASE_URL_UNPOOLED.
const migrationUrl = process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL
console.log('\n> Applying database migrations')
run('npm', ['run', 'payload', '--', 'migrate'], { DATABASE_URL: migrationUrl })

console.log('\n> Building')
run('npm', ['run', 'build'])
