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

import { NavItemLink, NavShell } from './nav-client'

type Badge = { count: number; tone: 'info' | 'warn' | 'bad'; label: string }
type Item = { label: string; href: string; icon: ReactNode; exact?: boolean; badge?: Badge }
type Section = { title: string; items: Item[] }

const icon = (Icon: typeof Home) => <Icon className="cs-nav__icon" aria-hidden />

/** The admin sidebar for the owner and administrators: plain names, icons, and a number where work is waiting. */
export async function AdminNav({ user, payload }: ServerProps) {
  const staff = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const superadmin = Boolean(user) && hasRole(user, 'superadmin')
  const counts = staff && payload ? await getNavCounts(payload) : { latePayments: 0, openOrders: 0, draftBooks: 0 }
  const account = (user ?? {}) as { name?: string; email?: string; role?: string }
  const roleName = account.role === 'superadmin' ? 'Administrator' : account.role === 'owner' ? 'Store owner' : 'Account'
  const collection = (slug: string) => `/admin/collections/${slug}`

  const sections: Section[] = staff
    ? [
        {
          title: 'Overview',
          items: [
            { label: 'Home', href: '/admin', exact: true, icon: icon(Home) },
            { label: 'Sales report', href: '/admin/sales', icon: icon(BarChart3) },
          ],
        },
        {
          title: 'Sales',
          items: [
            { label: 'Orders', href: collection('orders'), icon: icon(ShoppingBag), badge: { count: counts.openOrders, tone: 'info', label: 'waiting for payment' } },
            { label: 'Payments', href: collection('payments'), icon: icon(Wallet), badge: { count: counts.latePayments, tone: 'bad', label: 'need a refund' } },
            { label: 'Customer libraries', href: collection('entitlements'), icon: icon(Library) },
          ],
        },
        {
          title: 'Catalog',
          items: [
            { label: 'Books', href: collection('books'), icon: icon(BookOpen), badge: { count: counts.draftBooks, tone: 'warn', label: 'drafts' } },
            { label: 'Ebook files', href: collection('book-files'), icon: icon(FileText) },
            { label: 'Covers', href: collection('covers'), icon: icon(ImageIcon) },
            { label: 'Categories', href: collection('categories'), icon: icon(Tags) },
          ],
        },
        {
          title: 'People',
          items: [
            { label: 'Accounts', href: collection('users'), icon: icon(Users) },
            ...(superadmin ? [{ label: 'Carts', href: collection('cart-items'), icon: icon(ShoppingCart) }] : []),
          ],
        },
        // Raw tables that are only useful when something needs investigating.
        ...(superadmin
          ? [
              {
                title: 'Technical',
                items: [
                  { label: 'Order lines', href: collection('order-items'), icon: icon(ListOrdered) },
                  { label: 'Payment events', href: collection('payment-events'), icon: icon(ScrollText) },
                ],
              },
            ]
          : []),
      ]
    : []

  return (
    <NavShell>
      <div className="cs-nav__brand">
        <svg viewBox="0 0 48 48" width="34" height="34" aria-hidden="true">
          <LogoGlyph background="#b4502b" foreground="#fff6e9" />
        </svg>
        <span>
          <strong>Cookshelf</strong>
          <small>Store admin</small>
        </span>
      </div>

      {staff && (
        <Link href={`${collection('books')}/create`} className="cs-nav__add" prefetch={false}>
          <Plus className="cs-nav__icon" aria-hidden />
          Add a book
        </Link>
      )}

      <nav className="cs-nav__sections" aria-label="Admin">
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
            <span className="cs-nav__label">Open the store</span>
          </a>
        )}
        <NavItemLink href="/admin/account" className="cs-nav__account">
          <span className="cs-nav__avatar" aria-hidden>
            {account.name?.trim().charAt(0).toUpperCase() || <UserRound className="cs-nav__icon" />}
          </span>
          <span className="cs-nav__who">
            <strong>{account.name ?? account.email ?? 'Account'}</strong>
            <small>{roleName}</small>
          </span>
        </NavItemLink>
        <Link href="/admin/logout" className="cs-nav__link" prefetch={false}>
          <LogOut className="cs-nav__icon" aria-hidden />
          <span className="cs-nav__label">Log out</span>
        </Link>
      </div>
    </NavShell>
  )
}

