/**
 * Lets browsers upload straight to the storage bucket (needed for files over 4 MB, see docs/storage.md).
 *
 *   npm run storage:cors                                     allow the site in NEXT_PUBLIC_SERVER_URL
 *   npm run storage:cors -- https://shop.example http://localhost:3000
 *
 * Uses the S3 settings from .env. Cloudflare R2 tokens limited to objects may not change this setting; the
 * script then prints the rules to paste into the Cloudflare dashboard.
 */
import { PutBucketCorsCommand, S3Client } from '@aws-sdk/client-s3'
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error: console.error })

const origins = process.argv.slice(2).length ? process.argv.slice(2) : [process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000']
if (!origins.every((origin) => /^https?:\/\/[^/*\s]+$/.test(origin))) {
  console.error('Each origin must look like https://shop.example (no path, no wildcard).')
  process.exit(2)
}
const rules = [{ AllowedOrigins: origins, AllowedMethods: ['PUT'], AllowedHeaders: ['content-type', 'if-none-match'], ExposeHeaders: ['ETag'], MaxAgeSeconds: 3600 }]

const client = new S3Client({
  region: process.env.S3_REGION || 'auto',
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
})
try {
  await client.send(new PutBucketCorsCommand({ Bucket: process.env.S3_BUCKET, CORSConfiguration: { CORSRules: rules } }))
  console.log(`Browser uploads are now allowed from: ${origins.join(', ')}`)
} catch (error) {
  console.log(`The storage did not accept the change (${error.name}).`)
  console.log('Cloudflare dashboard → R2 → your bucket → Settings → CORS policy → Edit, and paste:\n')
  console.log(JSON.stringify(rules, null, 2))
  process.exitCode = 1
}
