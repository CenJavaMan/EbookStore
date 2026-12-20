import { BookOpen, Download } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { CoverImage } from '@/components/store/cover-image'
import { getCurrentUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format'
import { getMessages } from '@/lib/i18n/server'
import { listLibrary } from '@/lib/library'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.libraryTitle, robots: { index: false, follow: false } }
}

const button =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60'

export default async function LibraryPage() {
  const [{ locale, t }, user] = await Promise.all([getMessages(), getCurrentUser()])
  if (!user) redirect('/login?next=/library')
  // Only customers own books. Staff manage the catalog in the admin panel.
  if (user.role !== 'buyer') redirect('/account')
  const books = await listLibrary(user)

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
        <ul className="flex flex-col gap-4">
          {books.map(({ book, formats, grantedAt }) => (
            <li key={book.id} className="flex gap-4 rounded-xl border p-4 sm:gap-6">
              <Link href={`/books/${book.slug}`} className="w-20 shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/60 sm:w-28" aria-label={book.title}>
                <CoverImage cover={book.cover} title={book.title} sizes="112px" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-lg font-semibold leading-snug">{book.title}</h2>
                  <p className="text-sm text-muted-foreground">{book.authors.join(', ')}</p>
                  <p className="text-xs text-muted-foreground">{t.libraryAdded(formatDateTime(grantedAt, locale))}</p>
                </div>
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
                        <a key={format} href={`/library/${book.slug}/download/${format}`} className={`${button} border hover:bg-muted`}>
                          <Download className="size-4" aria-hidden />
                          {t.downloadFormat(format.toUpperCase())}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
