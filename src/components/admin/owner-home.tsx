import Link from 'next/link'
import type { ServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { CURRENCIES, formatAmount, isCurrency } from '@/lib/currency'
import { getSalesReport } from '@/lib/reports'
import { getAttention, getRecentOrders } from '@/lib/reports/overview'
import { REPORT_TIME_ZONE, resolvePeriod } from '@/lib/reports/period'

import { StatusPill, formatWib } from './cells'
import { AdminStyles } from './admin-styles'
import { adminText, localeOf, type AdminText } from './i18n'
import { BestSellersChart, OrdersChart, OutcomesChart, RevenueChart } from './sales-charts'

const greeting = (now: Date, t: AdminText): string => {
  const hour = new Date(now.getTime() + 7 * 3_600_000).getUTCHours() // Jakarta
  return hour < 11 ? t.goodMorning : hour < 15 ? t.goodAfternoon : hour < 18 ? t.goodLateAfternoon : t.goodEvening
}

const dateLine = (now: Date, language: string) => new Intl.DateTimeFormat(localeOf(language), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: REPORT_TIME_ZONE }).format(now)

/**
 * The first thing the owner sees after signing in: a greeting, the jobs they do most often, how the last 30 days
 * went, what needs attention, and the latest orders. The standard collection cards follow underneath.
 */
export async function OwnerHome({ user, payload, i18n }: ServerProps) {
  if (!user || !hasRole(user, 'superadmin', 'owner')) return null
  const language = i18n?.language ?? 'en'
  const t = adminText(language)
  const now = new Date()
  const [report, attention, recent] = await Promise.all([getSalesReport(payload, resolvePeriod({ period: '30d' }, now), now), getAttention(payload, now), getRecentOrders(payload)])
  const name = typeof (user as { name?: unknown }).name === 'string' ? String((user as { name: string }).name).split(' ')[0] : ''

  const todo: { tone: 'warn' | 'info'; text: string; href: string; cta: string }[] = []
  if (attention.openOrders > 0) todo.push({ tone: 'info', text: t.openOrdersTodo(attention.openOrders), href: '/admin/collections/orders?where[status][equals]=pending', cta: t.seeOrders })
  if (attention.draftBooks > 0) todo.push({ tone: 'warn', text: t.draftsTodo(attention.draftBooks), href: '/admin/collections/books?where[status][equals]=draft', cta: t.seeDrafts })
  if (attention.publishedWithoutEpub > 0) todo.push({ tone: 'info', text: t.noEpubTodo(attention.publishedWithoutEpub), href: '/admin/collections/book-files/create', cta: t.addEpub })

  const actions: { href: string; title: string; external?: boolean }[] = [
    { href: '/admin/add-book', title: t.addBook },
    { href: '/admin/collections/orders', title: t.orders },
    { href: '/admin/sales', title: t.salesReport },
    { href: '/', title: t.openStore, external: true },
    ...(hasRole(user, 'superadmin') ? [{ href: '/admin/collections/users', title: t.accounts }] : []),
  ]

  return (
    <div className="cs-home">
      <AdminStyles />
      <header className="cs-home__hello">
        <div>
          <h1>
            {greeting(now, t)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="cs-muted">{dateLine(now, language)}</p>
        </div>
      </header>

      <nav className="cs-actions" aria-label={t.quickActions}>
        {actions.map((action) => (
          <Link key={action.href} href={action.href} className="cs-action" {...(action.external ? { target: '_blank', rel: 'noopener' } : {})}>
            <span className="cs-action__title">{action.title}</span>
          </Link>
        ))}
      </nav>

      <section aria-labelledby="cs-home-30">
        <div className="cs-row">
          <h2 id="cs-home-30">{t.last30Days}</h2>
          <Link href="/admin/sales" className="cs-link">
            {t.fullReport}
          </Link>
        </div>
        <div className="cs-cards">
          {CURRENCIES.map((currency) => {
            const totals = report.totals.find((t) => t.currency === currency)
            return (
              <div key={currency} className="cs-card cs-card--lead">
                <div className="cs-card__label">{t.revenueIn(currency)}</div>
                <div className="cs-card__value">{formatAmount(totals?.revenue ?? 0, currency)}</div>
                <div className="cs-muted">{t.paidOrdersCount(totals?.orders ?? 0)}</div>
              </div>
            )
          })}
          <div className="cs-card">
            <div className="cs-card__label">{t.newCustomers}</div>
            <div className="cs-card__value">{report.newBuyers}</div>
          </div>
          <div className="cs-card">
            <div className="cs-card__label">{t.conversion}</div>
            <div className="cs-card__value">{report.funnel.conversion === null ? '–' : `${(report.funnel.conversion * 100).toFixed(0)}%`}</div>
          </div>
        </div>
      </section>

      <section aria-labelledby="cs-home-trends">
        <h2 id="cs-home-trends">{t.trends}</h2>
        <div className="cs-chartgrid">
          {CURRENCIES.map((currency) => (
            <RevenueChart key={currency} report={report} currency={currency} language={language} />
          ))}
          <OrdersChart report={report} language={language} />
          <OutcomesChart report={report} language={language} />
          <BestSellersChart report={report} limit={5} language={language} />
        </div>
      </section>

      <div className="cs-columns">
        <section aria-labelledby="cs-home-todo" className="cs-panel">
          <h2 id="cs-home-todo">{t.attention}</h2>
          {todo.length === 0 ? (
            <p className="cs-ok">{t.nothingToDo}</p>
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
            <h2 id="cs-home-recent">{t.latestOrders}</h2>
            <Link href="/admin/collections/orders" className="cs-link">
              {t.allOrders}
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="cs-muted">{t.noOrdersYet}</p>
          ) : (
            <div className="cs-scroll">
              <table className="cs-table">
                <thead>
                  <tr>
                    <th scope="col">{t.order}</th>
                    <th scope="col">{t.customer}</th>
                    <th scope="col" className="num">{t.total}</th>
                    <th scope="col">{t.status}</th>
                    <th scope="col">{t.placed}</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link href={`/admin/collections/orders/${order.id}`}>{order.orderNumber}</Link>
                      </td>
                      <td>{order.customer ?? t.deletedAccount}</td>
                      <td className="num">{isCurrency(order.currency) ? formatAmount(order.total, order.currency) : order.total}</td>
                      <td>
                        <StatusPill value={order.status} language={language} />
                      </td>
                      <td className="cs-muted">{formatWib(order.createdAt, language)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <h2 className="cs-all">{t.allData}</h2>
    </div>
  )
}
