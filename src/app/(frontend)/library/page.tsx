import { BookOpen, Download } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { CoverImage } from '@/components/store/cover-image'
import { DownloadLink } from '@/components/store/download-link'
import { ShelfButtons } from '@/components/store/shelf-buttons'
import { getCurrentUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format'
import { getMessages } from '@/lib/i18n/server'
import { listLibrary, type LibraryBook } from '@/lib/library'
import { cn } from '@/lib/utils'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.libraryTitle, robots: { index: false, follow: false } }
}

const button =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60'

/** The tabs above the list. The address carries the choice, so it survives a reload and can be bookmarked. */
const FILTERS = {
  all: () => true,
  want: (item: LibraryBook) => item.shelf === 'want_to_read',
  finished: (item: LibraryBook) => item.shelf === 'finished',
  downloaded: (item: LibraryBook) => item.downloadedAt !== null,
} as const
type Filter = keyof typeof FILTERS

export default async function LibraryPage({ searchParams }: PageProps<'/library'>) {
  const [{ locale, t }, user] = await Promise.all([getMessages(), getCurrentUser()])
  if (!user) redirect('/login?next=/library')
  // Only customers own books. Staff manage the catalog in the admin panel.
  if (user.role !== 'buyer') redirect('/account')
  const [books, query] = await Promise.all([listLibrary(user), searchParams])
  const filter: Filter = typeof query.shelf === 'string' && query.shelf in FILTERS ? (query.shelf as Filter) : 'all'
  const shown = books.filter(FILTERS[filter])
  const tabs: { key: Filter; label: string }[] = [
    { key: 'all', label: t.shelfAll },
    { key: 'want', label: t.wantToRead },
    { key: 'finished', label: t.finishedReading },
    { key: 'downloaded', label: t.downloadedShelf },
  ]
  const emptyShelf = { all: '', want: t.shelfEmptyWant, finished: t.shelfEmptyFinished, downloaded: t.shelfEmptyDownloaded }[filter]

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 py-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t.libraryTitle}</h1>
        <p className="text-muted-foreground">{t.libraryLead}</p>
      </div>

      {books.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed p-12 text-center">
          <p className="text-lg font-medium">{t.libraryEmpty}</p>
          <p className="text-muted-foreground">{t.libraryEmptyLead}</p>
          <Link href="/books" className={`${button} bg-primary text-primary-foreground hover:bg-primary/85`}>
            {t.continueBrowsing}
          </Link>
        </div>
      ) : (
        <>
          <nav aria-label={t.shelfFilter} className="flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={tab.key === 'all' ? '/library' : `/library?shelf=${tab.key}`}
                aria-current={filter === tab.key ? 'page' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60',
                  filter === tab.key ? 'border-foreground bg-foreground text-background' : 'hover:bg-muted',
                )}
              >
                {tab.label}
                <span className="text-xs tabular-nums opacity-60">{books.filter(FILTERS[tab.key]).length}</span>
              </Link>
            ))}
          </nav>

          {shown.length === 0 && (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
              <p className="text-muted-foreground">{emptyShelf}</p>
              <Link href="/library" className="text-sm underline underline-offset-4">
                {t.showAllBooks}
              </Link>
            </div>
          )}

        <ul className="flex flex-col gap-4">
          {shown.map(({ book, formats, grantedAt, shelf, downloadedAt }) => (
            <li key={book.id} className="flex gap-4 rounded-xl border p-4 sm:gap-6">
              <Link href={`/books/${book.slug}`} className="w-20 shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60 sm:w-28" aria-label={book.title}>
                <CoverImage cover={book.cover} title={book.title} sizes="112px" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-lg font-semibold leading-snug">{book.title}</h2>
                  <p className="text-sm text-muted-foreground">{book.authors.join(', ')}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.libraryAdded(formatDateTime(grantedAt, locale))}
                    {downloadedAt ? ` · ${t.downloadedOn(formatDateTime(downloadedAt, locale))}` : ''}
                  </p>
                </div>
                <ShelfButtons bookId={book.id} title={book.title} shelf={shelf} t={t} />
                {formats.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t.filesPreparing}</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2">
                      {formats.map((format) => (
                        <Link
                          key={format}
                          href={`/library/${book.slug}/read/${format}`}
                          className={`${button} bg-primary text-primary-foreground hover:bg-primary/85`}
                        >
                          <BookOpen className="size-4" aria-hidden />
                          {t.readFormat(format.toUpperCase())}
                        </Link>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {formats.map((format) => (
                        // A plain link on purpose: the route checks ownership, then redirects to a short-lived signed URL.
                        <DownloadLink key={format} href={`/library/${book.slug}/download/${format}`} className={`${button} border hover:bg-muted`}>
                          <Download className="size-4" aria-hidden />
                          {t.downloadFormat(format.toUpperCase())}
                        </DownloadLink>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  )
}
