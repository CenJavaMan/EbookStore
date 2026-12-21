'use client'

import { useAllFormFields, useTranslation } from '@payloadcms/ui'

import { CURRENCIES, formatAmount, isCurrency, type Currency } from '@/lib/currency'

import { adminText } from './i18n'

/**
 * Shown under the price rows while editing a book: what customers will see, and which language versions of the
 * store can buy the book. Amounts are stored in rupiah and cents, which is easy to get wrong at a glance.
 */
export function PricePreview() {
  const { i18n } = useTranslation()
  const t = adminText(i18n.language)
  const [fields] = useAllFormFields()
  const rows = new Map<string, { currency?: string; amount?: number }>()
  for (const [path, field] of Object.entries(fields)) {
    const match = /^prices\.(\d+)\.(currency|amount)$/.exec(path)
    if (!match) continue
    const row = rows.get(match[1]) ?? {}
    if (match[2] === 'currency') row.currency = typeof field.value === 'string' ? field.value : undefined
    else row.amount = typeof field.value === 'number' ? field.value : undefined
    rows.set(match[1], row)
  }
  const priced = new Map<Currency, number>()
  for (const row of rows.values()) if (isCurrency(row.currency) && typeof row.amount === 'number') priced.set(row.currency, row.amount)

  return (
    <div className="cs-preview" role="status" aria-live="polite">
      <strong>{t.customersSee}</strong>
      <ul>
        {CURRENCIES.map((currency) => {
          const amount = priced.get(currency)
          return (
            <li key={currency}>
              <span>{currency === 'IDR' ? t.idrStore : t.usdStore}</span>
              {amount === undefined ? <em>{t.notForSale(currency)}</em> : <b>{amount === 0 ? t.free : formatAmount(amount, currency)}</b>}
            </li>
          )
        })}
      </ul>
      <style>{`
        .cs-preview { border: 1px solid var(--theme-elevation-150); background: var(--theme-elevation-50); border-radius: var(--style-radius-m); padding: 0.9rem 1rem; margin: 0.5rem 0 1.25rem; }
        .cs-preview ul { list-style: none; margin: 0.5rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; }
        .cs-preview li { display: flex; justify-content: space-between; gap: 1rem; }
        .cs-preview em { color: var(--theme-warning-700); }
        .cs-preview b { font-variant-numeric: tabular-nums; }
      `}</style>
    </div>
  )
}
