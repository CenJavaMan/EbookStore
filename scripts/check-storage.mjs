/**
 * Verifies the S3 compatible storage configured in .env (Cloudflare R2 in
 * production, a local S3 server in development). It never prints secrets.
 *
 *   npm run storage:check
 *
 * Local development only: add --create-bucket to create the bucket if it is missing
 * (never do this against production, create that bucket in the Cloudflare dashboard).
 *
 * Checks: configuration present, bucket reachable, write/read/delete work,
 * the bucket is PRIVATE (anonymous access is refused) and signed URLs work.
 */
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error })

const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION } = process.env

let failed = 0
const step = (name, ok, detail = '') => {
  if (!ok) failed++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`)
  return ok
}
const describe = (error) => `${error?.name ?? 'Error'}: ${error?.message ?? error}`.slice(0, 160)

console.log('Storage check')
const missing = Object.entries({ S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY })
  .filter(([, value]) => !value)
  .map(([name]) => name)
if (!step('configuration present', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : '')) {
  process.exit(1)
}

let endpointOk = true
try {
  const url = new URL(S3_ENDPOINT)
  if (url.pathname !== '/' && url.pathname !== '') endpointOk = false
} catch {
  endpointOk = false
}
if (!step('S3_ENDPOINT is a bare URL without a bucket path', endpointOk, 'e.g. https://<ACCOUNT_ID>.r2.cloudflarestorage.com')) {
  process.exit(1)
}

const client = new S3Client({
  endpoint: S3_ENDPOINT,
  region: S3_REGION || 'auto',
  forcePathStyle: true,
  credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
})

const key = `healthcheck/${Date.now()}.txt`
const body = 'storage check'

try {
  try {
    await client.send(new HeadBucketCommand({ Bucket: S3_BUCKET }))
  } catch (error) {
    if (process.argv.includes('--create-bucket') && (error?.name === 'NotFound' || error?.$metadata?.httpStatusCode === 404)) {
      await client.send(new CreateBucketCommand({ Bucket: S3_BUCKET }))
      console.log('  info bucket did not exist and was created')
    } else {
      throw error
    }
  }
  step('bucket reachable with these credentials', true)
} catch (error) {
  step('bucket reachable with these credentials', false, describe(error))
  process.exit(1)
}

let wrote = false
try {
  await client.send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: body, ContentType: 'text/plain' }))
  wrote = true
  step('can write an object', true)
} catch (error) {
  step('can write an object', false, describe(error))
}

if (wrote) {
  try {
    const signed = await getSignedUrl(client, new GetObjectCommand({ Bucket: S3_BUCKET, Key: key }), { expiresIn: 60 })
    const res = await fetch(signed)
    step('signed URL downloads the object', res.ok && (await res.text()) === body, `HTTP ${res.status}`)

    const anonymous = await fetch(`${S3_ENDPOINT.replace(/\/$/, '')}/${S3_BUCKET}/${key}`)
    step('bucket is private (anonymous GET is refused)', !anonymous.ok, `HTTP ${anonymous.status}`)
  } catch (error) {
    step('signed URL and privacy checks', false, describe(error))
  }
  try {
    await client.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key }))
    step('can delete an object (test object removed)', true)
  } catch (error) {
    step('can delete an object', false, `${describe(error)}; remove ${key} manually`)
  }
}

console.log(failed ? `\n${failed} check(s) failed.` : '\nStorage is ready.')
process.exit(failed ? 1 : 0)
