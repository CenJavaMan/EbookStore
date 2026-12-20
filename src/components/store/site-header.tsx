import { BookOpen, Search } from 'lucide-react'
import Link from 'next/link'

import { Input } from '@/components/ui/input'
import type { Locale } from '@/lib/i18n'
import type { Messages } from '@/lib/i18n/messages'

import { LanguageSwitcher } from './language-switcher'

export function SiteHeader({ locale, t }: { locale: Locale; t: Messages }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold tracking-tight">
          <BookOpen className="size-5 shrink-0" aria-hidden />
          <span className="max-sm:sr-only">{t.siteName}</span>
        </Link>
        <nav aria-label={t.mainNav} className="hidden text-sm sm:block">
          <Link href="/books" className="text-muted-foreground transition-colors hover:text-foreground">
            {t.browse}
          </Link>
        </nav>
        <form action="/books" method="get" role="search" className="relative ml-auto w-full min-w-0 max-w-xs">
          <label htmlFor="site-search" className="sr-only">
            {t.searchLabel}
          </label>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="site-search" type="search" name="q" maxLength={100} placeholder={t.searchPlaceholder} className="h-9 rounded-full pl-8" />
        </form>
        <div className="shrink-0">
          <LanguageSwitcher current={locale} label={t.languageLabel} />
        </div>
      </div>
    </header>
  )
}
