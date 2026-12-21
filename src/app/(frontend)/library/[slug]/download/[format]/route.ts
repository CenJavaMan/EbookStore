import { getCurrentUser } from '@/lib/auth'
import { getOwnedFile, markDownloaded } from '@/lib/library'
import { createBookFileUrl } from '@/lib/storage/signed-url'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * GET /library/:slug/download/:format
 *
 * A plain link a buyer can click. After the ownership check it answers with a redirect to a 60 second signed
 * URL that makes the browser save the file. Not logged in: sent to the login page. Not owned, or no such
 * book or format: 404.
 */
export async function GET(request: Request, { params }: RouteContext<'/library/[slug]/download/[format]'>) {
  const { slug, format } = await params
  const user = await getCurrentUser()
  if (!user) {
    const next = encodeURIComponent('/library')
    return new Response(null, { status: 303, headers: { ...NO_STORE, Location: new URL(`/login?next=${next}`, request.url).toString() } })
  }

  const owned = await getOwnedFile(user, slug, format)
  if (!owned) return new Response('Not found', { status: 404, headers: NO_STORE })

  const signed = await createBookFileUrl({ file: owned.file, downloadName: `${owned.book.slug}.${format}`, purpose: 'download' })
  // Shows the book under "Downloaded" in the library. A failure here must not stop the download itself.
  await markDownloaded(user, owned.book.id).catch((error) => console.error('Could not record a download:', error instanceof Error ? error.message : error))
  return new Response(null, { status: 302, headers: { ...NO_STORE, Location: signed.url } })
}
