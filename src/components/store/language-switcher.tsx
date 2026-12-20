import { setLocale } from '@/actions/locale'
import { LOCALE_CURRENCY, LOCALE_NAMES, LOCALES, type Locale } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Two-way toggle. A plain form with a server action, so it works without JavaScript. */
export function LanguageSwitcher({ current, label }: { current: Locale; label: string }) {
  return (
    <form action={setLocale} className="inline-flex rounded-full border bg-muted/50 p-0.5 text-xs font-medium" aria-label={label}>
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="submit"
          name="locale"
          value={locale}
          lang={locale}
          title={`${LOCALE_NAMES[locale]} (${LOCALE_CURRENCY[locale]})`}
          aria-label={LOCALE_NAMES[locale]}
          aria-pressed={current === locale}
          className={cn(
            'rounded-full px-2.5 py-1 uppercase sm:px-3 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/60',
            current === locale ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {locale}
        </button>
      ))}
    </form>
  )
}
