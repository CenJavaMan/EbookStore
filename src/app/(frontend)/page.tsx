import Link from 'next/link'

import { LogoMark } from '@/components/brand/logo'
import { BookGrid } from '@/components/store/book-card'
import { CategoryIcon } from '@/components/store/category-icon'
import { CoverImage } from '@/components/store/cover-image'
import { listBooks, listCategories, type CatalogBook } from '@/lib/catalog'
import { currencyFor } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n/server'

/** Up to three covers fanned out like cookbooks leaning on a shelf. Falls back to the logo when the catalog is empty. */
function HeroShelf({ books }: { books: CatalogBook[] }) {
  if (books.length === 0) {
    return (
      <div className="flex items-center justify-center" aria-hidden>
        <LogoMark className="size-40 drop-shadow-lg sm:size-56" />
      </div>
    )
  }
  const tilt = ['-rotate-6 -translate-x-4 translate-y-3', 'z-10 scale-105', 'rotate-6 translate-x-4 translate-y-3']
  const shown = books.slice(0, 3)
  // With fewer than three books, keep the middle slot first so the arrangement stays balanced.
  const slots = shown.length === 3 ? shown : shown.length === 2 ? [shown[0], shown[1]] : [shown[0]]
  const offsets = shown.length === 3 ? tilt : shown.length === 2 ? [tilt[0], tilt[2]] : [tilt[1]]
  return (
    <ul className="mx-auto flex w-full max-w-xl items-center justify-center gap-0 px-6" aria-hidden>
      {slots.map((book, index) => (
        <li key={book.id} className={`w-1/3 min-w-0 transition-transform ${offsets[index]}`}>
          <CoverImage cover={book.cover} title={book.title} priority sizes="(min-width: 1024px) 14vw, 28vw" className="rounded-sm shadow-xl" />
        </li>
      ))}
    </ul>
  )
}

export default async function HomePage() {
  const [{ locale, t }, latest, categories] = await Promise.all([
    getMessages(),
    listBooks({ sort: 'newest', page: 1, limit: 12 }),
    listCategories(),
  ])

  const currency = currencyFor(locale)

  return (
    <div className="flex flex-col gap-14">
      <section className="grid items-center gap-10 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-12">
        <div className="flex flex-col items-start gap-6">
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">{t.homeTitle}</h1>
          <p className="max-w-xl text-lg text-muted-foreground text-pretty">{t.homeLead}</p>
          <Link
            href="/books"
            className="inline-flex h-11 items-center rounded-full bg-primary px-7 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            {t.browseAll}
          </Link>
        </div>
        <HeroShelf books={latest.books} />
      </section>

      {categories.length > 0 && (
        <section aria-labelledby="categories-heading" className="flex flex-col gap-5">
          <h2 id="categories-heading" className="text-3xl font-semibold tracking-tight">
            {t.browseByCategory}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/books?category=${category.slug}`}
                  className="flex h-full flex-col items-center gap-3 rounded-2xl border bg-card p-4 text-center text-sm font-medium outline-none transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
                    <CategoryIcon slug={category.slug} className="size-6" />
                  </span>
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="latest-heading" className="flex flex-col gap-6">
        <div className="flex items-end justify-between">
          <h2 id="latest-heading" className="text-3xl font-semibold tracking-tight">
            {t.newReleases}
          </h2>
          {latest.totalDocs > latest.books.length && (
            <Link href="/books" className="text-sm text-muted-foreground hover:text-foreground">
              {t.seeAll}
            </Link>
          )}
        </div>
        {latest.books.length > 0 ? (
          <BookGrid books={latest.books} currency={currency} t={t} />
        ) : (
          <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">{t.shelvesEmpty}</p>
        )}
      </section>
    </div>
  )
}
