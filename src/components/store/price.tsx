import { cn } from '@/lib/utils'
import { priceIn, type CatalogBook } from '@/lib/catalog'
import { formatAmount, type Currency } from '@/lib/currency'
import type { Messages } from '@/lib/i18n/messages'

type Props = {
  prices: CatalogBook['prices']
  currency: Currency
  t: Messages
  className?: string
  /** Show the "only sold in X" note (detail page). */
  showNote?: boolean
}

/**
 * Price in the visitor's currency. If the book has no price in that currency we
 * show the one it does have and say so: prices are set per currency, never converted.
 */
export function Price({ prices, currency, t, className, showNote = false }: Props) {
  const price = priceIn(prices, currency)
  if (!price) return null
  return (
    <span className={cn('inline-flex flex-col', className)}>
      <span className="font-medium tabular-nums">{formatAmount(price.amount, price.currency)}</span>
      {!price.exact && (
        <span className="text-xs font-normal text-muted-foreground">
          {showNote ? t.onlySoldInLong(price.currency) : t.onlySoldInShort(price.currency)}
        </span>
      )}
    </span>
  )
}
