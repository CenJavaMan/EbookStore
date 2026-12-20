import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { CURRENCIES, formatAmount, type Currency } from '@/lib/currency'
import { getSalesReport, type CurrencyTotals, type SalesReport, type SeriesPoint } from '@/lib/reports'
import { PRESETS, REPORT_TIME_ZONE, resolvePeriod, type Period } from '@/lib/reports/period'

import { AdminStyles } from './admin-styles'

const PRESET_LABELS: Record<(typeof PRESETS)[number], string> = { '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', all: 'All time' }

const exportQuery = (period: Period) => (period.key === 'all' ? 'period=all' : `from=${period.fromDay}&to=${period.toDay}`)

const percent = (value: number | null) => (value === null ? 'No orders yet' : `${(value * 100).toFixed(1)}%`)

/** Bar chart of net revenue for one currency. Plain SVG rendered on the server, no chart library. */
function NetChart({ report, currency }: { report: SalesReport; currency: Currency }) {
  const points = new Map(report.series.filter((p: SeriesPoint) => p.currency === currency).map((p) => [p.bucket, p]))
  const values = report.buckets.map((bucket) => points.get(bucket)?.net ?? 0)
  const max = Math.max(...values, 1)
  const W = 800
  const H = 170
  const gap = values.length > 60 ? 1 : 3
  const barWidth = Math.max((W - gap * (values.length - 1)) / Math.max(values.length, 1), 1)
  const label = (bucket: string) => (report.granularity === 'month' ? bucket.slice(0, 7) : bucket.slice(5))
  const first = report.buckets[0]
  const last = report.buckets[report.buckets.length - 1]
  const best = values.indexOf(Math.max(...values))
  return (
    <figure className="cs-chart">
      <svg viewBox={`0 0 ${W} ${H + 2}`} role="img" aria-label={`Net revenue in ${currency} per ${report.granularity}, from ${first} to ${last}. Highest: ${report.buckets[best]} with ${formatAmount(values[best] ?? 0, currency)}.`} preserveAspectRatio="none">
        <line x1="0" x2={W} y1={H} y2={H} className="cs-axis" />
        {values.map((value, i) => {
          const height = Math.round((value / max) * (H - 8))
          return (
            <rect key={report.buckets[i]} x={i * (barWidth + gap)} y={H - height} width={barWidth} height={Math.max(height, value > 0 ? 2 : 0)} rx="1.5" className={value > 0 ? 'cs-bar' : 'cs-bar cs-bar--empty'}>
              <title>{`${report.buckets[i]}: ${formatAmount(value, currency)}`}</title>
            </rect>
          )
        })}
      </svg>
      {/* Labels are HTML, not SVG text, because the SVG stretches to the width of the page. */}
      <div className="cs-ticks" aria-hidden>
        <span>{label(first)}</span>
        <span>{label(last)}</span>
      </div>
      <figcaption className="cs-muted">Tallest bar: {formatAmount(max === 1 && values.every((v) => v === 0) ? 0 : max, currency)}</figcaption>
    </figure>
  )
}

function Totals({ totals }: { totals: CurrencyTotals }) {
  const { currency } = totals
  const cards: [string, string, string?][] = [
    ['Net revenue', formatAmount(totals.net, currency), 'Gross minus refunds'],
    ['Gross sales', formatAmount(totals.gross, currency)],
    ['Refunded', `${formatAmount(totals.refunded, currency)}`, `${totals.refundedOrders} ${totals.refundedOrders === 1 ? 'order' : 'orders'}`],
    ['Paid orders', String(totals.orders)],
    ['Books sold', String(totals.units), 'Not refunded'],
    ['Average order', formatAmount(totals.averageOrder, currency), 'Net, per kept order'],
    ['Buyers', String(totals.buyers), 'Distinct accounts'],
  ]
  return (
    <div className="cs-cards">
      {cards.map(([label, value, hint], index) => (
        <div key={label} className={`cs-card${index === 0 ? ' cs-card--lead' : ''}`}>
          <div className="cs-card__label">{label}</div>
          <div className="cs-card__value">{value}</div>
          {hint && <div className="cs-muted">{hint}</div>}
        </div>
      ))}
    </div>
  )
}

export async function SalesView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult
  const user = req.user
  const allowed = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const period = resolvePeriod(searchParams ?? {})
  const report = allowed ? await getSalesReport(req.payload, period) : null

  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={user || undefined} visibleEntities={visibleEntities}>
      <AdminStyles />
      <Gutter>
        <div className="cs-sales">
          <header className="cs-head">
            <div>
              <h1>Sales</h1>
              <p className="cs-muted">
                {period.fromDay ? `${period.fromDay} to ${period.toDay}` : `Everything up to ${period.toDay}`} · Jakarta time ({REPORT_TIME_ZONE})
              </p>
            </div>
            {allowed && (
              <a className="cs-button" href={`/reports/sales.csv?${exportQuery(period)}`} download>
                Download CSV
              </a>
            )}
          </header>

          {!report ? (
            <p>Only the store owner and administrators can see sales.</p>
          ) : (
            <>
              <nav className="cs-periods" aria-label="Period">
                {PRESETS.map((key) => (
                  <a key={key} href={`/admin/sales?period=${key}`} aria-current={period.key === key ? 'page' : undefined} className={period.key === key ? 'is-active' : undefined}>
                    {PRESET_LABELS[key]}
                  </a>
                ))}
                <form method="get" action="/admin/sales" className="cs-range">
                  <label>
                    From <input type="date" name="from" defaultValue={period.fromDay ?? ''} required />
                  </label>
                  <label>
                    To <input type="date" name="to" defaultValue={period.toDay} required />
                  </label>
                  <button type="submit" className={period.key === 'custom' ? 'is-active' : undefined}>
                    Apply
                  </button>
                </form>
              </nav>

              {report.totals.length === 0 ? (
                <p className="cs-empty">No paid orders in this period yet.</p>
              ) : (
                CURRENCIES.map((currency) => {
                  const totals = report.totals.find((t) => t.currency === currency)
                  if (!totals) return null
                  return (
                    <section key={currency} aria-labelledby={`cs-${currency}`}>
                      <h2 id={`cs-${currency}`}>
                        {currency === 'IDR' ? 'Rupiah (IDR)' : 'US dollars (USD)'}
                      </h2>
                      <Totals totals={totals} />
                      <h3>Net revenue per {report.granularity}</h3>
                      <NetChart report={report} currency={currency} />
                    </section>
                  )
                })
              )}

              <section aria-labelledby="cs-orders">
                <h2 id="cs-orders">Orders and customers</h2>
                <div className="cs-cards">
                  <div className="cs-card">
                    <div className="cs-card__label">Orders placed</div>
                    <div className="cs-card__value">{report.funnel.created}</div>
                    <div className="cs-muted">Created in this period</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">Checkout conversion</div>
                    <div className="cs-card__value">{percent(report.funnel.conversion)}</div>
                    <div className="cs-muted">Orders placed that were paid</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">New customers</div>
                    <div className="cs-card__value">{report.newBuyers}</div>
                    <div className="cs-muted">Accounts registered</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">Open orders now</div>
                    <div className="cs-card__value">{report.openOrders}</div>
                    <div className="cs-muted">Waiting for payment</div>
                  </div>
                </div>
                {Object.keys(report.funnel.byStatus).length > 0 && (
                  <p className="cs-muted">
                    Orders placed by status:{' '}
                    {Object.entries(report.funnel.byStatus)
                      .sort(([a], [b]) => a.localeCompare(b))
                      .map(([status, count]) => `${status} ${count}`)
                      .join(' · ')}
                  </p>
                )}
              </section>

              <section aria-labelledby="cs-top">
                <h2 id="cs-top">Best sellers</h2>
                {report.topBooks.length === 0 ? (
                  <p className="cs-empty">No sales yet.</p>
                ) : (
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th scope="col">Book</th>
                        <th scope="col" className="num">Sold</th>
                        {CURRENCIES.map((c) => (
                          <th key={c} scope="col" className="num">{c} revenue</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.topBooks.map((book) => (
                        <tr key={book.bookId}>
                          <td>
                            <a href={`/admin/collections/books/${book.bookId}`}>{book.title}</a>
                            <div className="cs-muted">{book.authors}</div>
                          </td>
                          <td className="num">{book.units}</td>
                          {CURRENCIES.map((c) => (
                            <td key={c} className="num">{book.revenue[c] ? formatAmount(book.revenue[c], c) : '–'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="cs-muted">Counts only orders that are still paid (refunds excluded).</p>
              </section>

              <p className="cs-muted cs-note">
                A sale is counted on the day it was paid. IDR and USD are never added together: each currency is reported on its own.
                Refunded orders are shown as gross, refunded and net. Generated {report.generatedAt.slice(0, 16).replace('T', ' ')} UTC.
              </p>
            </>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
