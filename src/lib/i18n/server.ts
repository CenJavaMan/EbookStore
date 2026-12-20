import 'server-only'

import { cookies, headers } from 'next/headers'

import type { Currency } from '@/lib/currency'

import { currencyFor, DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, localeFromAcceptLanguage, type Locale } from './index'
import { messages, type Messages } from './messages'

/**
 * The visitor's language: their saved choice, else the browser's preference,
 * else the default. A tampered cookie is ignored.
 */
export async function getLocale(): Promise<Locale> {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value
  if (isLocale(saved)) return saved
  return localeFromAcceptLanguage((await headers()).get('accept-language')) ?? DEFAULT_LOCALE
}

/** Display currency, always derived from the language. */
export async function getCurrency(): Promise<Currency> {
  return currencyFor(await getLocale())
}

export async function getMessages(): Promise<{ locale: Locale; t: Messages }> {
  const locale = await getLocale()
  return { locale, t: messages[locale] }
}
