import { ArrowLeft, Download } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { ReaderLoader } from '@/components/reader/reader-loader'
import { DownloadLink } from '@/components/store/download-link'
import { ShelfButtons } from '@/components/store/shelf-buttons'
import { getCurrentUser } from '@/lib/auth'
import { getMessages } from '@/lib/i18n/server'
import { getOwnedFile, getShelf, isBookFormat, listFormats } from '@/lib/library'

export async function generateMetadata({ params }: PageProps<'/library/[slug]/read/[format]'>): Promise<Metadata> {
  const { slug } = await params
  return { title: slug.replace(/-/g, ' '), robots: { index: false, follow: false } }
}

const pill =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60'

export default async function ReadPage({ params }: PageProps<'/library/[slug]/read/[format]'>) {
  const [{ t }, user, { slug, format }] = await Promise.all([getMessages(), getCurrentUser(), params])
  const here = `/library/${encodeURIComponent(slug)}/read/${encodeURIComponent(format)}`
  if (!user) redirect(`/login?next=${encodeURIComponent(here)}`)
  if (!isBookFormat(format)) notFound()
  const owned = await getOwnedFile(user, slug, format)
  if (!owned) notFound()
  const [formats, shelf] = await Promise.all([listFormats(owned.book.id), user.role === 'buyer' ? getShelf(user, owned.book.id) : null])
  const other = formats.find((candidate) => candidate !== format)

  return (
    // The reader fills the screen below the site header; the page itself does not scroll.
    <div className="flex h-[calc(100dvh-12rem)] min-h-[30rem] flex-col gap-4 md:h-[calc(100dvh-9rem)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link href="/library" className={pill}>
          <ArrowLeft className="size-4" aria-hidden />
          {t.backToLibrary}
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold leading-tight">{owned.book.title}</h1>
          <p className="truncate text-xs text-muted-foreground">{owned.book.authors?.join(', ')} · {format.toUpperCase()}</p>
        </div>
        {user.role === 'buyer' && <ShelfButtons bookId={owned.book.id} title={owned.book.title} shelf={shelf} t={t} />}
        {other && (
          <Link href={`/library/${slug}/read/${other}`} className={pill}>
            {t.reader.openAs.replace('{format}', other.toUpperCase())}
          </Link>
        )}
        <DownloadLink href={`/library/${slug}/download/${format}`} className={pill}>
          <Download className="size-4" aria-hidden />
          {t.downloadFormat(format.toUpperCase())}
        </DownloadLink>
      </div>
      <div className="min-h-0 flex-1">
        <ReaderLoader format={format} slug={slug} fileUrl={`/library/${slug}/file/${format}`} labels={t.reader} loginHref={`/login?next=${encodeURIComponent(here)}`} />
      </div>
    </div>
  )
}
