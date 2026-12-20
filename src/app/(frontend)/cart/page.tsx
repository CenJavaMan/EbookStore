import type { Metadata } from 'next'
import Link from 'next/link'

import { removeFromCartAction } from '@/actions/cart'
import { CoverImage } from '@/components/store/cover-image'
import { getCart } from '@/lib/cart'
import { formatAmount } from '@/lib/currency'
import { currencyFor } from '@/lib/i18n'
import { getMessages } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return { title: t.cartTitle, robots: { index: false, follow: false } }
}

export default async function CartPage() {
  const { locale, t } = await getMessages()
  const currency = currencyFor(locale)
  const cart = await getCart(currency)

  if (cart.lines.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center">
        <h1 className="text-3xl font-semibold tracking-tight">{t.cartEmpty}</h1>
        <p className="text-muted-foreground">{t.cartEmptyLead}</p>
        <Link
          href="/books"
          className="inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground outline-none transition-colors hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/60"
        >
          {t.continueBrowsing}
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">{t.cartTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.cartBookCount(cart.lines.length)}</p>
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem] lg:items-start">
        <ul className="flex flex-col divide-y rounded-xl border">
          {cart.lines.map(({ book, price }) => (
            <li key={book.id} className="flex gap-4 p-4">
              <Link href={`/books/${book.slug}`} className="w-16 shrink-0 self-start sm:w-20">
                <CoverImage cover={book.cover} title={book.title} sizes="80px" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link href={`/books/${book.slug}`} className="line-clamp-2 font-medium leading-snug hover:underline">
                  {book.title}
                </Link>
                <p className="line-clamp-1 text-sm text-muted-foreground">{book.authors.join(', ')}</p>
                {price ? (
                  <p className="mt-1 text-sm font-medium tabular-nums">{formatAmount(price.amount, price.currency)}</p>
                ) : (
                  <p className="mt-1 text-sm font-medium text-destructive">{t.notAvailableIn(currency)}</p>
                )}
                <form action={removeFromCartAction} className="mt-auto pt-2">
                  <input type="hidden" name="bookId" value={book.id} />
                  <button
                    type="submit"
                    aria-label={t.removeLabel(book.title)}
                    className="text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
                  >
                    {t.removeFromCart}
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>

        <aside className="flex flex-col gap-4 rounded-xl border p-5" aria-label={t.total}>
          <div className="flex items-baseline justify-between">
            <span className="text-muted-foreground">{t.total}</span>
            <span className="text-2xl font-semibold tabular-nums">{formatAmount(cart.total, currency)}</span>
          </div>
          {cart.unavailableCount > 0 && <p className="text-sm text-muted-foreground">{t.unavailableHelp}</p>}
          <button
            type="button"
            disabled
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground opacity-50"
          >
            {t.checkout}
          </button>
          <p className="text-center text-xs text-muted-foreground">{t.checkoutSoon}</p>
        </aside>
      </div>
    </div>
  )
}
