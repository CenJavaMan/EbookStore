/**
 * Supported currencies and how amounts are stored.
 *
 * Amounts are always integers in the currency's display minor unit:
 *   IDR -> whole rupiah       (149000 = Rp149.000)
 *   USD -> cents              (999    = $9.99)
 *
 * IDR is deliberately stored without decimals even though ISO 4217 lists two,
 * because rupiah are never priced in sen. The payment adapter is responsible
 * for translating to what a given gateway expects (some want IDR x 100).
 *
 * Prices are set explicitly per currency. They are NOT converted from each
 * other with exchange rates, so the price a customer sees is the price charged.
 */
export const CURRENCIES = ['IDR', 'USD'] as const

export type Currency = (typeof CURRENCIES)[number]

export const isCurrency = (value: unknown): value is Currency =>
  typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value)

export const CURRENCY_DECIMALS: Record<Currency, number> = { IDR: 0, USD: 2 }

const NUMBER_LOCALES: Record<Currency, string> = { IDR: 'id-ID', USD: 'en-US' }

/** formatAmount(14900, 'IDR') -> "Rp 14.900", formatAmount(999, 'USD') -> "$9.99" */
export const formatAmount = (amount: number, currency: Currency): string => {
  const digits = CURRENCY_DECIMALS[currency]
  return new Intl.NumberFormat(NUMBER_LOCALES[currency], {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / 10 ** digits)
}
