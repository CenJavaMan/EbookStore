import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

import { BOOK_FILES_PREFIX, BUCKET, s3ClientConfig } from './config.ts'

/**
 * Signed URLs are bearer tokens: anyone holding one can fetch the file until it
 * expires. Keep them short and only mint one after the server verified that the
 * user is allowed to have the file.
 *
 * - download: the browser starts the download immediately, 60 seconds is plenty.
 * - read:     in-browser readers (PDF.js, epub.js) issue range requests while the
 *             person reads, so the URL has to outlive the first request.
 */
export const SIGNED_URL_TTL_SECONDS = { download: 60, read: 900 } as const
export type SignedUrlPurpose = keyof typeof SIGNED_URL_TTL_SECONDS

/** Hard ceiling, whatever the caller asks for. */
const MAX_TTL_SECONDS = 900

let client: S3Client | undefined
export const getClient = () => (client ??= new S3Client(s3ClientConfig))

/**
 * Object key of a book file. Mirrors @payloadcms/storage-s3: the plugin stores the
 * collection prefix in the document's `prefix` field, and uses it as-is when it already
 * sits inside the collection prefix, otherwise nests it beneath. Files uploaded straight
 * from the browser additionally sit in their own folder, recorded in the hidden
 * `_objectKey` field (so read the document with `showHiddenFields: true`).
 */
export const bookFileKey = (doc: { filename?: string | null; prefix?: string | null; _objectKey?: string | null }): string => {
  if (!doc.filename) throw new Error('Book file has no filename.')
  const prefix = doc.prefix?.replace(/^\/+|\/+$/g, '')
  const folder = !prefix
    ? BOOK_FILES_PREFIX
    : prefix === BOOK_FILES_PREFIX || prefix.startsWith(`${BOOK_FILES_PREFIX}/`)
      ? prefix
      : `${BOOK_FILES_PREFIX}/${prefix}`
  const own = doc._objectKey?.replace(/^\/+|\/+$/g, '')
  return [folder, own, doc.filename].filter(Boolean).join('/')
}

/** Makes a value safe to put inside a Content-Disposition filename. */
export const safeDownloadName = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._ -]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'ebook'

export type SignedFileUrl = { url: string; expiresIn: number; expiresAt: string }

export async function createBookFileUrl(args: {
  file: { filename?: string | null; prefix?: string | null; _objectKey?: string | null; mimeType?: string | null }
  /** Name the browser should save the file as, e.g. "clean-code.pdf". */
  downloadName: string
  purpose: SignedUrlPurpose
  /** Override the TTL (seconds). Capped at the maximum. Mostly for tests. */
  expiresIn?: number
}): Promise<SignedFileUrl> {
  const { file, downloadName, purpose } = args
  const expiresIn = Math.min(Math.max(1, Math.floor(args.expiresIn ?? SIGNED_URL_TTL_SECONDS[purpose])), MAX_TTL_SECONDS)
  const name = safeDownloadName(downloadName)

  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: bookFileKey(file),
    ResponseContentType: file.mimeType || undefined,
    ResponseContentDisposition: `${purpose === 'read' ? 'inline' : 'attachment'}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  })
  const url = await getSignedUrl(getClient(), command, { expiresIn })
  return { url, expiresIn, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString() }
}
