import type { Currency } from '@/lib/currency'

/**
 * Supported interface languages. The language also decides the display currency:
 * Indonesian shows IDR prices, English shows USD prices. Prices are explicit per
 * currency on each book, never converted (see src/lib/currency.ts).
 */
export const LOCALES = ['en', 'id'] as const

export type Locale = (typeof LOCALES)[number]

export const LOCALE_COOKIE = 'locale'

/** Used when the visitor has not chosen a language and their browser gives no usable hint. */
export const DEFAULT_LOCALE: Locale = 'id'

export const LOCALE_CURRENCY: Record<Locale, Currency> = { en: 'USD', id: 'IDR' }

/** Native names, shown in the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', id: 'Bahasa Indonesia' }

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value)

export const currencyFor = (locale: Locale): Currency => LOCALE_CURRENCY[locale]

/**
 * Picks the best supported language from an Accept-Language header,
 * for example "id-ID,id;q=0.9,en;q=0.8". Returns null if nothing matches.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null
  const ranked = header
    .slice(0, 300)
    .split(',')
    .map((part) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      const quality = q ? Number(q.slice(2)) : 1
      return { language: tag.trim().toLowerCase().split('-')[0] ?? '', quality: Number.isFinite(quality) ? quality : 0 }
    })
    .filter((entry) => entry.quality > 0)
    .sort((a, b) => b.quality - a.quality)
  for (const { language } of ranked) {
    // "in" is the legacy ISO 639 code for Indonesian that some browsers still send.
    const code = language === 'in' ? 'id' : language
    if (isLocale(code)) return code
  }
  return null
}
