import type { Metadata } from 'next'
import Link from 'next/link'

import { BookGrid } from '@/components/store/book-card'
import { CategoryFilter } from '@/components/store/category-filter'
import { LoadMore } from '@/components/store/load-more'
import { listBooks, listCategories, PAGE_SIZE } from '@/lib/catalog'
import { catalogHref, parseCatalogParams } from '@/lib/catalog/search-params'
import { currencyFor } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n/server'
import { cn } from '@/lib/utils'

export async function generateMetadata({ searchParams }: PageProps<'/books'>): Promise<Metadata> {
  const [query, { t }] = await Promise.all([searchParams.then(parseCatalogParams), getMessages()])
  // Search results and deep pages are thin duplicates: keep them out of search engines.
  const noindex = Boolean(query.q) || query.limit > PAGE_SIZE
  return {
    title: query.q ? t.searchTitle(query.q) : t.browseTitle,
    description: t.browseDescription,
    alternates: { canonical: catalogHref({ category: query.category }) },
    robots: noindex ? { index: false, follow: true } : undefined,
  }
}

export default async function BooksPage({ searchParams }: PageProps<'/books'>) {
  const query = parseCatalogParams(await searchParams)
  const [{ locale, t }, result, categories] = await Promise.all([getMessages(), listBooks(query), listCategories()])
  const currency = currencyFor(locale)
  const activeCategory = categories.find((c) => c.slug === query.category)

  const heading = query.q ? t.resultsFor(query.q) : activeCategory ? activeCategory.name : t.allBooks
  const sortLink = (sort: 'newest' | 'title', label: string) => (
    <Link
      href={catalogHref({ q: query.q, category: query.category, sort })}
      aria-current={query.sort === sort ? 'true' : undefined}
      className={cn(
        'rounded-full px-3 py-1 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60',
        query.sort === sort ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {label}
    </Link>
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{heading}</h1>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {t.bookCount(result.totalDocs)}
        </p>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <CategoryFilter categories={categories} query={query} t={t} />
        <div className="flex shrink-0 items-center gap-1 text-sm" role="group" aria-label={t.sort}>
          {sortLink('newest', t.sortNewest)}
          {sortLink('title', t.sortTitle)}
        </div>
      </div>

      {result.books.length > 0 ? (
        <>
          <BookGrid books={result.books} currency={currency} t={t} />
          <LoadMore query={query} shown={result.books.length} total={result.totalDocs} t={t} />
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-12 text-center">
          <p className="text-lg font-medium">{t.noBooks}</p>
          <p className="text-muted-foreground">
            {query.q || query.category ? t.tryDifferent : t.catalogEmpty}
          </p>
          {(query.q || query.category) && (
            <Link href="/books" className="text-sm underline underline-offset-4">
              {t.clearFilters}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
