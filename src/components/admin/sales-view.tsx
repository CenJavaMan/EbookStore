import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter, SetStepNav } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { hasRole } from '@/access/index'
import { CURRENCIES, formatAmount } from '@/lib/currency'
import { getSalesBreakdown, getSalesReport, type CurrencyTotals } from '@/lib/reports'
import { PRESETS, resolvePeriod, type Period } from '@/lib/reports/period'

import { AdminStyles } from './admin-styles'
import { adminText, localeOf, type AdminText } from './i18n'
import { BestSellersChart, CategoriesChart, CustomersChart, HoursChart, OrdersChart, OutcomesChart, RevenueChart, WeekdayChart } from './sales-charts'

const presetLabels = (t: AdminText): Record<(typeof PRESETS)[number], string> => ({ '7d': t.last7, '30d': t.last30, '90d': t.last90, all: t.allTime })

const exportQuery = (period: Period) => (period.key === 'all' ? 'period=all' : `from=${period.fromDay}&to=${period.toDay}`)

function Totals({ totals, t }: { totals: CurrencyTotals; t: AdminText }) {
  const { currency } = totals
  const cards: [string, string][] = [
    [t.revenue, formatAmount(totals.revenue, currency)],
    [t.paidOrders, String(totals.orders)],
    [t.booksSold, String(totals.units)],
    [t.averageOrder, formatAmount(totals.averageOrder, currency)],
    [t.buyers, String(totals.buyers)],
  ]
  return (
    <div className="cs-cards">
      {cards.map(([label, value], index) => (
        <div key={label} className={`cs-card${index === 0 ? ' cs-card--lead' : ''}`}>
          <div className="cs-card__label">{label}</div>
          <div className="cs-card__value">{value}</div>
        </div>
      ))}
    </div>
  )
}

export async function SalesView({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult
  const user = req.user
  const language = req.i18n.language
  const t = adminText(language)
  const percent = (value: number | null) => (value === null ? t.noConversion : `${(value * 100).toFixed(1)}%`)
  const presets = presetLabels(t)
  const day = (value: string) => new Intl.DateTimeFormat(localeOf(language), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
  const allowed = Boolean(user) && hasRole(user, 'superadmin', 'owner')
  const period = resolvePeriod(searchParams ?? {})
  const report = allowed ? await getSalesReport(req.payload, period) : null
  const breakdown = report ? await getSalesBreakdown(req.payload, report) : null

  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} searchParams={searchParams} user={user || undefined} visibleEntities={visibleEntities}>
      <AdminStyles />
      <SetStepNav nav={[{ label: t.salesTitle }]} />
      <Gutter>
        <div className="cs-sales">
          <header className="cs-head">
            <div>
              <h1>{t.salesTitle}</h1>
              {period.fromDay && <p className="cs-muted">{t.range(day(period.fromDay), day(period.toDay))}</p>}
            </div>
            {allowed && (
              <a className="cs-button" href={`/reports/sales.csv?${exportQuery(period)}`} download>
                {t.downloadCsv}
              </a>
            )}
          </header>

          {!report || !breakdown ? (
            <p>{t.staffOnly}</p>
          ) : (
            <>
              <nav className="cs-periods" aria-label={t.periodLabel}>
                {PRESETS.map((key) => (
                  <a key={key} href={`/admin/sales?period=${key}`} aria-current={period.key === key ? 'page' : undefined} className={period.key === key ? 'is-active' : undefined}>
                    {presets[key]}
                  </a>
                ))}
                <form method="get" action="/admin/sales" className="cs-range">
                  <label>
                    {t.from} <input type="date" name="from" defaultValue={period.fromDay ?? ''} required />
                  </label>
                  <label>
                    {t.to} <input type="date" name="to" defaultValue={period.toDay} required />
                  </label>
                  <button type="submit" className={period.key === 'custom' ? 'is-active' : undefined}>
                    {t.apply}
                  </button>
                </form>
              </nav>

              {report.totals.length === 0 ? (
                <p className="cs-empty">{t.noPaidOrders}</p>
              ) : (
                CURRENCIES.map((currency) => {
                  const totals = report.totals.find((t) => t.currency === currency)
                  if (!totals) return null
                  return (
                    <section key={currency} aria-labelledby={`cs-${currency}`}>
                      <h2 id={`cs-${currency}`}>
                        {currency === 'IDR' ? t.rupiah : t.dollars}
                      </h2>
                      <Totals totals={totals} t={t} />
                      <RevenueChart report={report} currency={currency} language={language} />
                    </section>
                  )
                })
              )}

              <section aria-labelledby="cs-orders">
                <h2 id="cs-orders">{t.ordersAndCustomers}</h2>
                <div className="cs-cards">
                  <div className="cs-card">
                    <div className="cs-card__label">{t.ordersPlaced}</div>
                    <div className="cs-card__value">{report.funnel.created}</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">{t.conversion}</div>
                    <div className="cs-card__value">{percent(report.funnel.conversion)}</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">{t.newCustomers}</div>
                    <div className="cs-card__value">{report.newBuyers}</div>
                  </div>
                  <div className="cs-card">
                    <div className="cs-card__label">{t.openNow}</div>
                    <div className="cs-card__value">{report.openOrders}</div>
                  </div>
                </div>
              </section>

              <section aria-labelledby="cs-trends">
                <h2 id="cs-trends">{t.trends}</h2>
                <div className="cs-chartgrid">
                  <OrdersChart report={report} language={language} />
                  <CustomersChart report={report} breakdown={breakdown} language={language} />
                  <OutcomesChart report={report} language={language} />
                  <CategoriesChart breakdown={breakdown} language={language} />
                  <WeekdayChart breakdown={breakdown} language={language} />
                  <HoursChart breakdown={breakdown} language={language} />
                </div>
              </section>

              <section aria-labelledby="cs-top">
                <h2 id="cs-top">{t.bestSellers}</h2>
                {report.topBooks.length > 0 && <BestSellersChart report={report} language={language} />}
                {report.topBooks.length === 0 ? (
                  <p className="cs-empty">{t.noSalesYet}</p>
                ) : (
                  <div className="cs-scroll">
                    <table className="cs-table">
                      <thead>
                        <tr>
                          <th scope="col">{t.book}</th>
                          <th scope="col" className="num">{t.sold}</th>
                          {CURRENCIES.map((c) => (
                            <th key={c} scope="col" className="num">{t.revenueColumn(c)}</th>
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
                  </div>
                )}
              </section>

            </>
          )}
        </div>
      </Gutter>
    </DefaultTemplate>
  )
}
