import {
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Home,
  Image as ImageIcon,
  Library,
  ListOrdered,
  LogOut,
  Plus,
  ScrollText,
  ShoppingBag,
  ShoppingCart,
  Tags,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import Link from 'next/link'
import type { ServerProps } from 'payload'
import type { ReactNode } from 'react'

import { LogoGlyph } from '@/components/brand/logo'
import { hasRole } from '@/access/index'
import { getNavCounts } from '@/lib/reports/overview'

import { adminText } from './i18n'
import { LanguageSwitch } from './language-switch'
import { NavItemLink, NavShell } from './nav-client'

type Badge = { count: number; tone: 'info' | 'warn'; label: string }
type Item = { label: string; href: string; icon: ReactNode; exact?: boolean; badge?: Badge }
type Section = { title: string; items: Item[] }

const icon = (Icon: typeof Home) => <Icon className="cs-nav__icon" aria-hidden />

/** The admin sidebar for the owner and administrators: plain names, icons, and a number where work is waiting. */
export async function AdminNav({ user, payload, i18n }: ServerProps) {
  const language = i18n?.language ?? 'en'
  const t = adminText(language)
  const staff = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const superadmin = Boolean(user) && hasRole(user, 'superadmin')
  const counts = staff && payload ? await getNavCounts(payload) : { openOrders: 0, draftBooks: 0 }
  const account = (user ?? {}) as { name?: string; email?: string; role?: string }
  const roleName = account.role === 'superadmin' ? t.administrator : account.role === 'owner' ? t.storeOwner : t.account
  const collection = (slug: string) => `/admin/collections/${slug}`

  const sections: Section[] = staff
    ? [
        {
          title: t.overview,
          items: [
            { label: t.home, href: '/admin', exact: true, icon: icon(Home) },
            { label: t.salesReport, href: '/admin/sales', icon: icon(BarChart3) },
          ],
        },
        {
          title: t.sales,
          items: [
            { label: t.orders, href: collection('orders'), icon: icon(ShoppingBag), badge: { count: counts.openOrders, tone: 'info', label: t.waitingBadge } },
            { label: t.payments, href: collection('payments'), icon: icon(Wallet) },
            { label: t.libraries, href: collection('entitlements'), icon: icon(Library) },
          ],
        },
        {
          title: t.catalog,
          items: [
            { label: t.books, href: collection('books'), icon: icon(BookOpen), badge: { count: counts.draftBooks, tone: 'warn', label: t.draftBadge } },
            { label: t.ebookFiles, href: collection('book-files'), icon: icon(FileText) },
            { label: t.covers, href: collection('covers'), icon: icon(ImageIcon) },
            { label: t.categories, href: collection('categories'), icon: icon(Tags) },
          ],
        },
        {
          title: t.people,
          items: [
            { label: t.accounts, href: collection('users'), icon: icon(Users) },
            ...(superadmin ? [{ label: t.carts, href: collection('cart-items'), icon: icon(ShoppingCart) }] : []),
          ],
        },
        // Raw tables that are only useful when something needs investigating.
        ...(superadmin
          ? [
              {
                title: t.technical,
                items: [
                  { label: t.orderLines, href: collection('order-items'), icon: icon(ListOrdered) },
                  { label: t.paymentEvents, href: collection('payment-events'), icon: icon(ScrollText) },
                ],
              },
            ]
          : []),
      ]
    : []

  return (
    <NavShell closeLabel={t.closeMenu}>
      <div className="cs-nav__brand">
        <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
          <LogoGlyph background="#b4502b" foreground="#fff6e9" />
        </svg>
        <span>
          <strong>Cookshelf</strong>
          <small>{t.storeAdmin}</small>
        </span>
      </div>

      {staff && (
        <Link href="/admin/add-book" className="cs-nav__add" prefetch={false}>
          <Plus className="cs-nav__icon" aria-hidden />
          {t.addBook}
        </Link>
      )}

      <nav className="cs-nav__sections" aria-label={t.adminMenu}>
        {sections.map((section) => (
          <div key={section.title} className="cs-nav__section">
            <p className="cs-nav__title">{section.title}</p>
            <ul>
              {section.items.map((item) => (
                <li key={item.href}>
                  <NavItemLink href={item.href} exact={item.exact}>
                    {item.icon}
                    <span className="cs-nav__label">{item.label}</span>
                    {item.badge && item.badge.count > 0 && (
                      <span className={`cs-nav__badge cs-nav__badge--${item.badge.tone}`} title={`${item.badge.count} ${item.badge.label}`}>
                        {item.badge.count > 99 ? '99+' : item.badge.count}
                        <span className="cs-nav__sr"> {item.badge.label}</span>
                      </span>
                    )}
                  </NavItemLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="cs-nav__footer">
        {staff && (
          <a href="/" target="_blank" rel="noopener" className="cs-nav__link">
            <ExternalLink className="cs-nav__icon" aria-hidden />
            <span className="cs-nav__label">{t.openStore}</span>
          </a>
        )}
        <NavItemLink href="/admin/account" className="cs-nav__account">
          <span className="cs-nav__avatar" aria-hidden>
            {account.name?.trim().charAt(0).toUpperCase() || <UserRound className="cs-nav__icon" />}
          </span>
          <span className="cs-nav__who">
            <strong>{account.name ?? account.email ?? t.account}</strong>
            <small>{roleName}</small>
          </span>
        </NavItemLink>
        <Link href="/admin/logout" className="cs-nav__link" prefetch={false}>
          <LogOut className="cs-nav__icon" aria-hidden />
          <span className="cs-nav__label">{t.logOut}</span>
        </Link>
        <LanguageSwitch current={language} label={t.language} />
      </div>
    </NavShell>
  )
}

