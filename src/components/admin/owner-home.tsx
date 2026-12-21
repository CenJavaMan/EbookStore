import Link from 'next/link'
import type { ServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { CURRENCIES, formatAmount, isCurrency } from '@/lib/currency'
import { getSalesReport } from '@/lib/reports'
import { getAttention, getRecentOrders } from '@/lib/reports/overview'
import { REPORT_TIME_ZONE, resolvePeriod } from '@/lib/reports/period'

import { StatusPill, formatWib } from './cells'
import { AdminStyles } from './admin-styles'
import { BestSellersChart, OrdersChart, OutcomesChart, RevenueChart } from './sales-charts'

const greeting = (now: Date): string => {
  const hour = new Date(now.getTime() + 7 * 3_600_000).getUTCHours() // Jakarta
  return hour < 11 ? 'Good morning' : hour < 15 ? 'Good afternoon' : 'Good evening'
}

/** Paid orders that were not refunded later. */
const kept = (totals?: { orders: number; refundedOrders: number }) => (totals ? totals.orders - totals.refundedOrders : 0)

const dateLine = (now: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: REPORT_TIME_ZONE }).format(now)

/**
 * The first thing the owner sees after signing in: a greeting, the jobs they do most often, how the last 30 days
 * went, what needs attention, and the latest orders. The standard collection cards follow underneath.
 */
export async function OwnerHome({ user, payload }: ServerProps) {
  if (!user || !hasRole(user, 'superadmin', 'owner')) return null
  const now = new Date()
  const [report, attention, recent] = await Promise.all([getSalesReport(payload, resolvePeriod({ period: '30d' }, now), now), getAttention(payload, now), getRecentOrders(payload)])
  const name = typeof (user as { name?: unknown }).name === 'string' ? String((user as { name: string }).name).split(' ')[0] : ''

  const todo: { tone: 'bad' | 'warn' | 'info'; text: string; href: string; cta: string }[] = []
  if (attention.latePayments > 0) todo.push({ tone: 'bad', text: `${attention.latePayments} ${attention.latePayments === 1 ? 'payment arrived' : 'payments arrived'} after the order closed. Refund ${attention.latePayments === 1 ? 'it' : 'them'} at your payment provider.`, href: '/admin/collections/payments?where[status][equals]=late', cta: 'See payments' })
  if (attention.openOrders > 0) todo.push({ tone: 'info', text: `${attention.openOrders} ${attention.openOrders === 1 ? 'order is' : 'orders are'} waiting for payment.`, href: '/admin/collections/orders?where[status][equals]=pending', cta: 'See orders' })
  if (attention.draftBooks > 0) todo.push({ tone: 'warn', text: `${attention.draftBooks} ${attention.draftBooks === 1 ? 'book is' : 'books are'} still a draft and not on sale.`, href: '/admin/collections/books?where[status][equals]=draft', cta: 'See drafts' })
  if (attention.publishedWithoutEpub > 0) todo.push({ tone: 'info', text: `${attention.publishedWithoutEpub} published ${attention.publishedWithoutEpub === 1 ? 'book has' : 'books have'} no EPUB, which reads best on phones.`, href: '/admin/collections/book-files/create', cta: 'Add an EPUB' })

  const actions: { href: string; title: string; hint: string; external?: boolean }[] = [
    { href: '/admin/collections/books/create', title: 'Add a book', hint: 'Create a new title' },
    { href: '/admin/collections/orders', title: 'Orders', hint: 'See who bought what' },
    { href: '/admin/sales', title: 'Sales report', hint: 'Revenue, refunds, best sellers' },
    { href: '/', title: 'Open the store', hint: 'See what customers see', external: true },
    ...(hasRole(user, 'superadmin') ? [{ href: '/admin/collections/users', title: 'Accounts', hint: 'Customers and staff' }] : []),
  ]

  return (
    <div className="cs-home">
      <AdminStyles />
      <header className="cs-home__hello">
        <div>
          <h1>
            {greeting(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="cs-muted">{dateLine(now)}</p>
        </div>
      </header>

      <nav className="cs-actions" aria-label="Quick actions">
        {actions.map((action) => (
          <Link key={action.title} href={action.href} className="cs-action" {...(action.external ? { target: '_blank', rel: 'noopener' } : {})}>
            <span className="cs-action__title">{action.title}</span>
            <span className="cs-muted">{action.hint}</span>
          </Link>
        ))}
      </nav>

      <section aria-labelledby="cs-home-30">
        <div className="cs-row">
          <h2 id="cs-home-30">Last 30 days</h2>
          <Link href="/admin/sales" className="cs-link">
            Full sales report
          </Link>
        </div>
        <div className="cs-cards">
          {CURRENCIES.map((currency) => {
            const totals = report.totals.find((t) => t.currency === currency)
            return (
              <div key={currency} className="cs-card cs-card--lead">
                <div className="cs-card__label">Net revenue {currency}</div>
                <div className="cs-card__value">{formatAmount(totals?.net ?? 0, currency)}</div>
                <div className="cs-muted">
                  {kept(totals)} paid {kept(totals) === 1 ? 'order' : 'orders'}
                  {totals && totals.refundedOrders > 0 ? ` · ${totals.refundedOrders} refunded` : ''}
                </div>
              </div>
            )
          })}
          <div className="cs-card">
            <div className="cs-card__label">New customers</div>
            <div className="cs-card__value">{report.newBuyers}</div>
            <div className="cs-muted">Accounts registered</div>
          </div>
          <div className="cs-card">
            <div className="cs-card__label">Checkout conversion</div>
            <div className="cs-card__value">{report.funnel.conversion === null ? '–' : `${(report.funnel.conversion * 100).toFixed(0)}%`}</div>
            <div className="cs-muted">Orders placed that were paid</div>
          </div>
        </div>
      </section>

      <section aria-labelledby="cs-home-trends">
        <h2 id="cs-home-trends">Trends</h2>
        <div className="cs-chartgrid">
          {CURRENCIES.map((currency) => (
            <RevenueChart key={currency} report={report} currency={currency} />
          ))}
          <OrdersChart report={report} />
          <OutcomesChart report={report} />
          <BestSellersChart report={report} limit={5} />
        </div>
      </section>

      <div className="cs-columns">
        <section aria-labelledby="cs-home-todo" className="cs-panel">
          <h2 id="cs-home-todo">Needs your attention</h2>
          {todo.length === 0 ? (
            <p className="cs-ok">Nothing needs your attention right now.</p>
          ) : (
            <ul className="cs-todo">
              {todo.map((item) => (
                <li key={item.text} className={`cs-todo--${item.tone}`}>
                  <span>{item.text}</span>
                  <Link href={item.href} className="cs-link">
                    {item.cta}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="cs-home-recent" className="cs-panel cs-panel--wide">
          <div className="cs-row">
            <h2 id="cs-home-recent">Latest orders</h2>
            <Link href="/admin/collections/orders" className="cs-link">
              All orders
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="cs-muted">No orders yet. They appear here as soon as someone checks out.</p>
          ) : (
            <div className="cs-scroll">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Customer</th>
                    <th scope="col" className="num">Total</th>
                    <th scope="col">Status</th>
                    <th scope="col">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link href={`/admin/collections/orders/${order.id}`}>{order.orderNumber}</Link>
                      </td>
                      <td>{order.customer}</td>
                      <td className="num">{isCurrency(order.currency) ? formatAmount(order.total, order.currency) : order.total}</td>
                      <td>
                        <StatusPill value={order.status} />
                      </td>
                      <td className="cs-muted">{formatWib(order.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <h2 className="cs-all">All data</h2>
    </div>
  )
}
