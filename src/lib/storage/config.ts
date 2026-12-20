/**
 * S3 compatible object storage settings.
 * Production: Cloudflare R2. Development and tests: the local SeaweedFS container.
 * Both are driven purely by environment variables, so switching is a config change.
 */
export const BUCKET = process.env.S3_BUCKET || ''

/** Object key prefixes inside the bucket, one per upload collection. */
export const COVERS_PREFIX = 'covers'
export const BOOK_FILES_PREFIX = 'book-files'

export const s3ClientConfig = {
  endpoint: process.env.S3_ENDPOINT || undefined,
  region: process.env.S3_REGION || 'auto',
  // R2 and most self-hosted S3 servers need path style addressing.
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
  },
}

export const isStorageConfigured = (): boolean =>
  Boolean(
    process.env.S3_ENDPOINT &&
      process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
  )

/**
 * Fail fast in a running production server when storage is not configured.
 * `next build` runs without secrets in CI, so the build phase is exempt.
 */
export const assertStorageConfigured = (): void => {
  if (process.env.NODE_ENV !== 'production') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  if (!isStorageConfigured()) {
    throw new Error(
      'Object storage is not configured. Set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY.',
    )
  }
}
