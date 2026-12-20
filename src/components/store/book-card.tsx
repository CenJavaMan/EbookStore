import Link from 'next/link'

import type { CatalogBook } from '@/lib/catalog'
import type { Currency } from '@/lib/currency'
import type { Messages } from '@/lib/i18n/messages'

import { CoverImage } from './cover-image'
import { Price } from './price'

export function BookCard({ book, currency, t, priority = false }: { book: CatalogBook; currency: Currency; t: Messages; priority?: boolean }) {
  return (
    <article className="group relative flex flex-col gap-3">
      <Link
        href={`/books/${book.slug}`}
        className="rounded-md outline-none transition-transform duration-200 focus-visible:ring-3 focus-visible:ring-ring/60 group-hover:-translate-y-1"
        aria-label={t.bookLabel(book.title, book.authors.join(', '))}
      >
        <CoverImage
          cover={book.cover}
          title={book.title}
          priority={priority}
          sizes="(min-width: 1280px) 16vw, (min-width: 768px) 22vw, 45vw"
        />
      </Link>
      <div className="flex flex-col gap-0.5 text-sm">
        <h3 className="line-clamp-2 font-semibold leading-snug">
          <Link href={`/books/${book.slug}`} className="hover:underline">
            {book.title}
          </Link>
        </h3>
        <p className="line-clamp-1 text-muted-foreground">{book.authors.join(', ')}</p>
        <Price prices={book.prices} currency={currency} t={t} className="mt-1 text-sm" />
      </div>
    </article>
  )
}

export function BookGrid({ books, currency, t }: { books: CatalogBook[]; currency: Currency; t: Messages }) {
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
      {books.map((book, index) => (
        <li key={book.id}>
          <BookCard book={book} currency={currency} t={t} priority={index < 6} />
        </li>
      ))}
    </ul>
  )
}
