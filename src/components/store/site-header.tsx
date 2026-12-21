import { BookOpen, Search, ShoppingBag, UserRound } from 'lucide-react'
import Link from 'next/link'

import { Logo } from '@/components/brand/logo'
import { Input } from '@/components/ui/input'
import { getCurrentUser } from '@/lib/auth'
import { getCartCount } from '@/lib/cart'
import type { Locale } from '@/lib/i18n'
import type { Messages } from '@/lib/i18n/messages'

import { LanguageSwitcher } from './language-switcher'
import { ThemeToggle } from './theme-toggle'

export async function SiteHeader({ locale, t }: { locale: Locale; t: Messages }) {
  const [user, cartCount] = await Promise.all([getCurrentUser(), getCartCount()])
  const iconLink =
    'relative inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60'
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      {/* On narrow screens the search box gets its own row: beside the icons it shrinks to a few letters. */}
      <div className="mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center gap-x-2 px-4 sm:gap-x-4 sm:px-6 md:h-16 md:flex-nowrap lg:px-10">
        <Link href="/" className="flex shrink-0 items-center rounded-md whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
          <Logo name={t.siteName} hideNameOnMobile />
        </Link>
        <nav aria-label={t.mainNav} className="hidden text-sm sm:block">
          <Link href="/books" className="text-muted-foreground transition-colors hover:text-foreground">
            {t.browse}
          </Link>
        </nav>
        <form action="/books" method="get" role="search" className="relative order-last mb-3 w-full min-w-0 md:order-none md:mb-0 md:ml-auto md:max-w-xs">
          <label htmlFor="site-search" className="sr-only">
            {t.searchLabel}
          </label>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="site-search" type="search" name="q" maxLength={100} placeholder={t.searchPlaceholder} className="h-9 rounded-full pl-8" />
        </form>
        <div className="ml-auto flex h-16 shrink-0 items-center gap-0.5 md:ml-0">
          {user?.role === 'buyer' && (
            <Link href="/library" className={iconLink} aria-label={t.myLibrary}>
              <BookOpen className="size-5" aria-hidden />
              <span className="hidden lg:inline">{t.myLibrary}</span>
            </Link>
          )}
          <Link href="/cart" className={iconLink} aria-label={t.cartLabelCount(cartCount)}>
            <ShoppingBag className="size-5" aria-hidden />
            {cartCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground" aria-hidden>
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Link>
          {user ? (
            <Link href="/account" className={iconLink} aria-label={t.accountLabel}>
              <UserRound className="size-5" aria-hidden />
              <span className="hidden max-w-24 truncate sm:inline md:hidden lg:inline">{user.name.split(' ')[0]}</span>
            </Link>
          ) : (
            <Link href="/login" className={iconLink} aria-label={t.logIn}>
              <UserRound className="size-5 sm:hidden" aria-hidden />
              <span className="hidden sm:inline">{t.logIn}</span>
            </Link>
          )}
          <ThemeToggle label={t.toggleTheme} />
          <div className="ml-1">
            <LanguageSwitcher current={locale} label={t.languageLabel} />
          </div>
        </div>
      </div>
    </header>
  )
}
