import type { ReactNode } from 'react'

import { CURRENCIES, type Currency } from '@/lib/currency'
import type { SalesBreakdown, SalesReport } from '@/lib/reports'

import { StatusPill } from './cells'
import { ColumnChart, type ColumnDatum } from './column-chart'
import { adminText, localeOf, type AdminText } from './i18n'

/**
 * The charts of the owner dashboard and the sales report. Each takes the already computed report, so a chart can
 * never disagree with the figures beside it. IDR keeps the first series colour and USD the second everywhere.
 */

const SERIES_COLOR: Record<Currency, string> = { IDR: 'var(--cs-series-1)', USD: 'var(--cs-series-2)' }

const seriesName = (currency: Currency, t: AdminText) => (currency === 'IDR' ? t.idrOrders : t.usdOrders)

/** Turns "2026-12-21" (a Jakarta day or month bucket) into axis and tooltip labels. */
const labelsFor = (report: SalesReport, bucket: string, language: string) => {
  const date = new Date(`${bucket}T00:00:00Z`)
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(localeOf(language), { ...options, timeZone: 'UTC' }).format(date)
  if (report.granularity === 'month') {
    const month = format({ month: 'short', year: 'numeric' })
    return { short: month, label: month }
  }
  return { short: format({ day: 'numeric', month: 'short' }), label: format({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }
}

const overTime = (report: SalesReport, language: string, values: (bucket: string, index: number) => number[]): ColumnDatum[] =>
  report.buckets.map((bucket, index) => ({ ...labelsFor(report, bucket, language), values: values(bucket, index) }))

const unitOf = (report: SalesReport, t: AdminText) => (report.granularity === 'month' ? t.month : t.day)

export function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="cs-chartcard">
      <header>
        <h3>{title}</h3>
      </header>
      {children}
    </section>
  )
}

/** Horizontal bars for ranked things. Every bar carries its value, so there is nothing to hover for. */
function BarList({ rows, empty }: { rows: { key: string; label: ReactNode; value: number; text: string }[]; empty: string }) {
  if (rows.length === 0 || rows.every((row) => row.value === 0)) return <p className="cs-empty">{empty}</p>
  const max = Math.max(...rows.map((row) => row.value))
  return (
    <ul className="cs-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="cs-bars__label">{row.label}</span>
          <span className="cs-bars__track">
            <span className="cs-bars__bar" style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <span className="cs-bars__value">{row.text}</span>
        </li>
      ))}
    </ul>
  )
}

export function RevenueChart({ report, currency, language }: { report: SalesReport; currency: Currency; language: string }) {
  const t = adminText(language)
  const revenue = new Map(report.series.filter((p) => p.currency === currency).map((p) => [p.bucket, p.revenue]))
  const title = t.revenuePer(unitOf(report, t))
  return (
    <ChartCard title={`${title} (${currency})`}>
      <ColumnChart
        title={`${title} (${currency})`}
        format={currency}
        series={[{ name: t.revenueIn(currency), color: SERIES_COLOR[currency] }]}
        data={overTime(report, language, (bucket) => [revenue.get(bucket) ?? 0])}
      />
    </ChartCard>
  )
}

export function OrdersChart({ report, language }: { report: SalesReport; language: string }) {
  const t = adminText(language)
  const counts = new Map(report.series.map((p) => [`${p.bucket}|${p.currency}`, p.orders]))
  const title = t.paidOrdersPer(unitOf(report, t))
  return (
    <ChartCard title={title}>
      <ColumnChart
        title={title}
        format="count"
        series={CURRENCIES.map((currency) => ({ name: seriesName(currency, t), color: SERIES_COLOR[currency] }))}
        data={overTime(report, language, (bucket) => CURRENCIES.map((currency) => counts.get(`${bucket}|${currency}`) ?? 0))}
      />
    </ChartCard>
  )
}

export function CustomersChart({ report, breakdown, language }: { report: SalesReport; breakdown: SalesBreakdown; language: string }) {
  const t = adminText(language)
  const title = t.customersPer(unitOf(report, t))
  return (
    <ChartCard title={title}>
      <ColumnChart
        title={title}
        format="count"
        series={[{ name: t.newCustomers, color: 'var(--cs-series-1)' }]}
        data={overTime(report, language, (_, index) => [breakdown.newCustomers[index] ?? 0])}
      />
    </ChartCard>
  )
}

const STATUS_ORDER = ['paid', 'pending', 'expired', 'cancelled', 'failed']

export function OutcomesChart({ report, language }: { report: SalesReport; language: string }) {
  const t = adminText(language)
  const rows = STATUS_ORDER.map((status) => ({ status, count: report.funnel.byStatus[status] ?? 0 }))
  return (
    <ChartCard title={t.outcomes}>
      <BarList
        empty={t.noOrders}
        rows={rows.map(({ status, count }) => ({
          key: status,
          label: <StatusPill value={status} language={language} />,
          value: count,
          text: report.funnel.created > 0 ? `${count} · ${Math.round((count / report.funnel.created) * 100)}%` : String(count),
        }))}
      />
    </ChartCard>
  )
}

export function BestSellersChart({ report, language, limit = 10 }: { report: SalesReport; language: string; limit?: number }) {
  const t = adminText(language)
  return (
    <ChartCard title={t.bestSellers}>
      <BarList
        empty={t.noSales}
        rows={report.topBooks.slice(0, limit).map((book) => ({ key: String(book.bookId), label: book.title, value: book.units, text: String(book.units) }))}
      />
    </ChartCard>
  )
}

export function CategoriesChart({ breakdown, language }: { breakdown: SalesBreakdown; language: string }) {
  const t = adminText(language)
  return (
    <ChartCard title={t.byCategory}>
      <BarList empty={t.noSales} rows={breakdown.categories.map((c) => ({ key: c.name, label: c.name, value: c.units, text: String(c.units) }))} />
    </ChartCard>
  )
}

export function WeekdayChart({ breakdown, language }: { breakdown: SalesBreakdown; language: string }) {
  const t = adminText(language)
  return (
    <ChartCard title={t.whichDay}>
      <ColumnChart
        title={t.whichDay}
        format="count"
        series={[{ name: t.paidOrders, color: 'var(--cs-series-1)' }]}
        data={t.weekdays.map((day, i) => ({ label: day, short: day.slice(0, 3), values: [breakdown.weekdays[i]] }))}
      />
    </ChartCard>
  )
}

export function HoursChart({ breakdown, language }: { breakdown: SalesBreakdown; language: string }) {
  const t = adminText(language)
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <ChartCard title={t.whatTime}>
      <ColumnChart
        title={t.whatTime}
        format="count"
        series={[{ name: t.paidOrders, color: 'var(--cs-series-1)' }]}
        data={breakdown.hours.map((count, hour) => ({ label: t.hourRange(two(hour)), short: two(hour), values: [count] }))}
      />
    </ChartCard>
  )
}
