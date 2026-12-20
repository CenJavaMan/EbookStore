import Link from 'next/link'

import { BookGrid } from '@/components/store/book-card'
import { listBooks, listCategories } from '@/lib/catalog'
import { currencyFor } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n/server'

export default async function HomePage() {
  const [{ locale, t }, latest, categories] = await Promise.all([
    getMessages(),
    listBooks({ sort: 'newest', page: 1, limit: 12 }),
    listCategories(),
  ])

  const currency = currencyFor(locale)

  return (
    <div className="flex flex-col gap-14">
      <section className="flex flex-col gap-4 pt-6 sm:pt-12">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          {t.homeTitle}
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground text-pretty">
          {t.homeLead}
        </p>
        <div>
          <Link
            href="/books"
            className="inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            {t.browseAll}
          </Link>
        </div>
      </section>

      {categories.length > 0 && (
        <section aria-labelledby="categories-heading" className="flex flex-col gap-4">
          <h2 id="categories-heading" className="text-2xl font-semibold tracking-tight">
            {t.browseByCategory}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <li key={category.id}>
                <Link
                  href={`/books?category=${category.slug}`}
                  className="inline-flex rounded-full border px-4 py-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="latest-heading" className="flex flex-col gap-6">
        <div className="flex items-end justify-between">
          <h2 id="latest-heading" className="text-2xl font-semibold tracking-tight">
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
          <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
            {t.shelvesEmpty}
          </p>
        )}
      </section>
    </div>
  )
}
