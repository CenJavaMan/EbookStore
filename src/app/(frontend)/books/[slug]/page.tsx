import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { BookGrid } from '@/components/store/book-card'
import { CoverImage } from '@/components/store/cover-image'
import { addToCartAction } from '@/actions/cart'
import { Price } from '@/components/store/price'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { getCurrentUser } from '@/lib/auth'
import { getBookBySlug, getRelatedBooks } from '@/lib/catalog'
import { CURRENCY_DECIMALS } from '@/lib/currency'
import { getCartBookIds } from '@/lib/cart'
import { listOwnedBookIds } from '@/lib/orders/ownership'
import { currencyFor, LOCALE_CURRENCY, LOCALE_NAMES, LOCALES, type Locale } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n/server'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const languageName = (code: string, locale: Locale): string => {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

export async function generateMetadata({ params }: PageProps<'/books/[slug]'>): Promise<Metadata> {
  const [{ slug }, { t }] = await Promise.all([params, getMessages()])
  const book = SLUG.test(slug) ? await getBookBySlug(slug) : null
  if (!book) return { title: t.bookNotFound, robots: { index: false } }

  const description = book.description.replace(/\s+/g, ' ').slice(0, 200)
  const image = book.cover?.detail ?? book.cover?.card
  return {
    title: t.bookLabel(book.title, book.authors.join(', ')),
    description,
    alternates: { canonical: `/books/${book.slug}` },
    openGraph: {
      type: 'book',
      title: book.title,
      description,
      images: image ? [{ url: image.src, width: image.width, height: image.height, alt: book.cover?.alt }] : undefined,
    },
  }
}

export default async function BookPage({ params }: PageProps<'/books/[slug]'>) {
  const { slug } = await params
  if (!SLUG.test(slug)) notFound()

  const [book, { locale, t }] = await Promise.all([getBookBySlug(slug), getMessages()])
  if (!book) notFound()
  const currency = currencyFor(locale)

  const [related, cartIds] = await Promise.all([getRelatedBooks(book.id, book.categories[0]?.id ?? null), getCartBookIds()])
  const inCart = cartIds.includes(book.id)
  const user = await getCurrentUser()
  const owned = user?.role === 'buyer' && (await listOwnedBookIds(user.id)).has(book.id)
  const canBuyHere = book.prices.some((p) => p.currency === currency)
  const otherLocale = LOCALES.find((l) => book.prices.some((p) => p.currency === LOCALE_CURRENCY[l]))

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: book.title,
    author: book.authors.map((name) => ({ '@type': 'Person', name })),
    inLanguage: book.language,
    isbn: book.isbn ?? undefined,
    numberOfPages: book.pageCount ?? undefined,
    bookFormat: 'https://schema.org/EBook',
    description: book.description,
    image: book.cover?.detail?.src,
    offers: book.prices.map((p) => ({
      '@type': 'Offer',
      price: (p.amount / 10 ** CURRENCY_DECIMALS[p.currency]).toFixed(CURRENCY_DECIMALS[p.currency]),
      priceCurrency: p.currency,
      availability: 'https://schema.org/InStock',
    })),
  }

  const details: [string, string][] = [
    [t.detailLanguage, languageName(book.language, locale)],
    ...(book.pageCount ? ([[t.detailPages, String(book.pageCount)]] as [string, string][]) : []),
    ...(book.publisher ? ([[t.detailPublisher, book.publisher]] as [string, string][]) : []),
    ...(book.isbn ? ([[t.detailIsbn, book.isbn]] as [string, string][]) : []),
  ]

  return (
    <article className="flex flex-col gap-14">
      {/* "<" is escaped so book text can never close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <nav aria-label={t.breadcrumb} className="text-sm text-muted-foreground">
        <Link href="/books" className="hover:text-foreground">
          {t.books}
        </Link>
        <span aria-hidden> / </span>
        <span className="text-foreground">{book.title}</span>
      </nav>

      <div className="grid gap-10 md:grid-cols-[minmax(0,320px)_1fr] lg:gap-16">
        <div className="mx-auto w-full max-w-xs md:max-w-none">
          <CoverImage cover={book.cover} title={book.title} variant="detail" priority sizes="(min-width: 768px) 320px, 80vw" />
        </div>

        <div className="flex flex-col gap-6">
          <header className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">{book.title}</h1>
            <p className="text-lg text-muted-foreground">{t.byAuthors(book.authors.join(', '))}</p>
          </header>

          {book.categories.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t.categories}>
              {book.categories.map((category) => (
                <li key={category.id}>
                  <Link href={`/books?category=${category.slug}`}>
                    <Badge variant="secondary">{category.name}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-3 rounded-xl border p-5">
            <Price prices={book.prices} currency={currency} t={t} showNote className="text-2xl" />
            {owned ? (
              <Link
                href="/library"
                className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                {t.ownedLabel} · {t.goToLibrary}
              </Link>
            ) : canBuyHere ? (
              inCart ? (
                <Link
                  href="/cart"
                  className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60"
                >
                  {t.inCart} · {t.viewCart}
                </Link>
              ) : (
                <form action={addToCartAction}>
                  <input type="hidden" name="bookId" value={book.id} />
                  <button
                    type="submit"
                    className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60 sm:w-auto"
                  >
                    {t.addToCart}
                  </button>
                </form>
              )
            ) : (
              otherLocale && <p className="text-sm text-muted-foreground">{t.switchToBuy(LOCALE_NAMES[otherLocale], LOCALE_CURRENCY[otherLocale])}</p>
            )}
            {book.formats.length > 0 && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                {t.formatsIncluded}
                {book.formats.map((format) => (
                  <Badge key={format} variant="outline" className="uppercase">
                    {format}
                  </Badge>
                ))}
              </p>
            )}
          </div>

          <section aria-labelledby="about-heading" className="flex flex-col gap-2">
            <h2 id="about-heading" className="text-xl font-semibold">
              {t.aboutThisBook}
            </h2>
            <p className="whitespace-pre-line leading-relaxed text-pretty">{book.description}</p>
          </section>

          <Separator />

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="flex flex-col gap-6">
          <h2 id="related-heading" className="text-2xl font-semibold tracking-tight">
            {t.moreIn(book.categories[0]?.name ?? '')}
          </h2>
          <BookGrid books={related} currency={currency} t={t} />
        </section>
      )}
    </article>
  )
}
