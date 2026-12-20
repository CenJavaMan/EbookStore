import { getCurrentUser } from '@/lib/auth'
import { getOwnedFile } from '@/lib/library'
import { parseRangeHeader, streamBookFile } from '@/lib/storage/object'

// Large books stream for a while on slow connections.
export const maxDuration = 60

const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })

/**
 * GET /library/:slug/file/:format
 *
 * The bytes of a book, for the in-browser reader (it supports Range requests). Only for an account that owns
 * the book; checked on every request. Anyone else, and any unknown book or format, gets the same 404.
 */
export async function GET(request: Request, { params }: RouteContext<'/library/[slug]/file/[format]'>) {
  const { slug, format } = await params
  const user = await getCurrentUser()
  if (!user) return new Response('Log in to read this book.', { status: 401, headers: { 'Cache-Control': 'no-store' } })

  const owned = await getOwnedFile(user, slug, format)
  if (!owned) return NOT_FOUND()
  return streamBookFile({
    file: owned.file,
    downloadName: `${owned.book.slug}.${format}`,
    range: parseRangeHeader(request.headers.get('range')),
    signal: request.signal,
  })
}
