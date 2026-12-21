import 'server-only'

import { GetObjectCommand } from '@aws-sdk/client-s3'

import { BUCKET } from './config.ts'
import { bookFileKey, getClient, safeDownloadName } from './signed-url.ts'

/** A single byte range such as "bytes=0-65535", "bytes=100-" or "bytes=-500". Anything else is ignored (full file). */
const SINGLE_RANGE = /^bytes=(\d{0,15})-(\d{0,15})$/

export const parseRangeHeader = (header: string | null): string | null => {
  if (!header) return null
  const match = SINGLE_RANGE.exec(header.trim())
  if (!match || (match[1] === '' && match[2] === '')) return null
  if (match[1] !== '' && match[2] !== '' && Number(match[1]) > Number(match[2])) return null
  return `bytes=${match[1]}-${match[2]}`
}

const FORMAT_TYPES = { pdf: 'application/pdf', epub: 'application/epub+zip' } as const

/**
 * Streams a book file from the private bucket through the server, honouring Range requests.
 *
 * The in-browser readers use this instead of a signed URL: the browser never sees a bucket address, the bucket
 * needs no CORS rules, and ownership is checked on EVERY request, so revoked access stops reading at once.
 * Call it only after the caller has verified that this user may have the file.
 */
export async function streamBookFile(args: {
  file: { filename?: string | null; prefix?: string | null; _objectKey?: string | null; format?: string | null }
  downloadName: string
  range: string | null
  signal?: AbortSignal
}): Promise<Response> {
  const { file, downloadName, range, signal } = args
  const type = file.format === 'pdf' || file.format === 'epub' ? FORMAT_TYPES[file.format] : 'application/octet-stream'
  try {
    const object = await getClient().send(new GetObjectCommand({ Bucket: BUCKET, Key: bookFileKey(file), Range: range ?? undefined }), { abortSignal: signal })
    if (!object.Body) return new Response(null, { status: 404 })
    const headers = new Headers({
      'Content-Type': type,
      'Content-Disposition': `inline; filename="${safeDownloadName(downloadName)}"`,
      'Accept-Ranges': 'bytes',
      // Private to this user, never stored by a cache or a CDN.
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      // A book file is data, never a page: if anything ever rendered it, it could run nothing.
      'Content-Security-Policy': "default-src 'none'; sandbox",
    })
    if (object.ContentLength !== undefined) headers.set('Content-Length', String(object.ContentLength))
    if (object.ContentRange) headers.set('Content-Range', object.ContentRange)
    return new Response(object.Body.transformToWebStream(), { status: object.ContentRange ? 206 : 200, headers })
  } catch (error) {
    const name = (error as { name?: string })?.name
    if (name === 'NoSuchKey' || name === 'NotFound') return new Response(null, { status: 404 })
    if (name === 'InvalidRange') return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */*' } })
    if (name === 'AbortError') return new Response(null, { status: 499 })
    throw error
  }
}
