import type { Locale } from '@/lib/i18n'

/**
 * Date and time for people. Indonesian visitors see Jakarta time, everyone else UTC, always with the
 * zone name, because the server runs in UTC and a deadline without a zone would be ambiguous.
 */
export function formatDateTime(value: string | Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: locale === 'id' ? 'Asia/Jakarta' : 'UTC',
    timeZoneName: 'short',
  }).format(new Date(value))
}
