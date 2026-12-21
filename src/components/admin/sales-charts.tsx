import type { ReactNode } from 'react'

import { CURRENCIES, formatAmount, type Currency } from '@/lib/currency'
import type { SalesBreakdown, SalesReport } from '@/lib/reports'

import { StatusPill } from './cells'
import { ColumnChart, type ColumnDatum } from './column-chart'

/**
 * The charts of the owner dashboard and the sales report. Each takes the already computed report, so a chart can
 * never disagree with the figures beside it. IDR keeps the first series colour and USD the second everywhere.
 */

const SERIES: Record<Currency, { name: string; color: string }> = {
  IDR: { name: 'IDR orders', color: 'var(--cs-series-1)' },
  USD: { name: 'USD orders', color: 'var(--cs-series-2)' },
}

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const fullDayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Turns "2026-12-21" (a Jakarta day or month bucket) into axis and tooltip labels. */
const labelsFor = (report: SalesReport, bucket: string) => {
  const date = new Date(`${bucket}T00:00:00Z`)
  return report.granularity === 'month' ? { short: monthFormat.format(date), label: monthFormat.format(date) } : { short: dayFormat.format(date), label: fullDayFormat.format(date) }
}

const overTime = (report: SalesReport, values: (bucket: string, index: number) => number[]): ColumnDatum[] =>
  report.buckets.map((bucket, index) => ({ ...labelsFor(report, bucket), values: values(bucket, index) }))

export function ChartCard({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="cs-chartcard">
      <header>
        <h3>{title}</h3>
        {hint && <p className="cs-muted">{hint}</p>}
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

export function RevenueChart({ report, currency }: { report: SalesReport; currency: Currency }) {
  const net = new Map(report.series.filter((p) => p.currency === currency).map((p) => [p.bucket, p.net]))
  const title = `Net revenue per ${report.granularity}`
  const total = report.totals.find((t) => t.currency === currency)?.net ?? 0
  return (
    <ChartCard title={`${title} (${currency})`} hint={`${formatAmount(total, currency)} in this period, refunds taken off`}>
      <ColumnChart
        title={`${title} in ${currency}`}
        format={currency}
        series={[{ name: `Net ${currency}`, color: SERIES[currency].color }]}
        data={overTime(report, (bucket) => [Math.max(0, net.get(bucket) ?? 0)])}
      />
    </ChartCard>
  )
}

export function OrdersChart({ report }: { report: SalesReport }) {
  const counts = new Map(report.series.map((p) => [`${p.bucket}|${p.currency}`, p.orders]))
  return (
    <ChartCard title={`Paid orders per ${report.granularity}`} hint="Refunded orders included, on the day they were paid">
      <ColumnChart
        title={`Paid orders per ${report.granularity}`}
        format="count"
        series={CURRENCIES.map((currency) => SERIES[currency])}
        data={overTime(report, (bucket) => CURRENCIES.map((currency) => counts.get(`${bucket}|${currency}`) ?? 0))}
      />
    </ChartCard>
  )
}

export function CustomersChart({ report, breakdown }: { report: SalesReport; breakdown: SalesBreakdown }) {
  return (
    <ChartCard title={`New customers per ${report.granularity}`} hint={`${report.newBuyers} accounts registered in this period`}>
      <ColumnChart
        title={`New customers per ${report.granularity}`}
        format="count"
        series={[{ name: 'New customers', color: 'var(--cs-series-1)' }]}
        data={overTime(report, (_, index) => [breakdown.newCustomers[index] ?? 0])}
      />
    </ChartCard>
  )
}

const STATUS_ORDER = ['paid', 'pending', 'expired', 'cancelled', 'failed', 'refunded']

export function OutcomesChart({ report }: { report: SalesReport }) {
  const rows = STATUS_ORDER.map((status) => ({ status, count: report.funnel.byStatus[status] ?? 0 }))
  return (
    <ChartCard title="What happened to the orders" hint={`${report.funnel.created} placed in this period`}>
      <BarList
        empty="No orders in this period."
        rows={rows.map(({ status, count }) => ({
          key: status,
          label: <StatusPill value={status} />,
          value: count,
          text: report.funnel.created > 0 ? `${count} · ${Math.round((count / report.funnel.created) * 100)}%` : String(count),
        }))}
      />
    </ChartCard>
  )
}

export function BestSellersChart({ report, limit = 10 }: { report: SalesReport; limit?: number }) {
  return (
    <ChartCard title="Best sellers" hint="Copies sold, refunds left out">
      <BarList
        empty="No sales in this period."
        rows={report.topBooks.slice(0, limit).map((book) => ({ key: String(book.bookId), label: book.title, value: book.units, text: String(book.units) }))}
      />
    </ChartCard>
  )
}

export function CategoriesChart({ breakdown }: { breakdown: SalesBreakdown }) {
  return (
    <ChartCard title="Sales by category" hint="A book in two categories counts in both">
      <BarList empty="No sales in this period." rows={breakdown.categories.map((c) => ({ key: c.name, label: c.name, value: c.units, text: String(c.units) }))} />
    </ChartCard>
  )
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function WeekdayChart({ breakdown }: { breakdown: SalesBreakdown }) {
  return (
    <ChartCard title="Which day customers buy" hint="Paid orders by weekday, Jakarta time">
      <ColumnChart
        title="Paid orders by weekday"
        format="count"
        series={[{ name: 'Paid orders', color: 'var(--cs-series-1)' }]}
        data={WEEKDAYS.map((day, i) => ({ label: day, short: day.slice(0, 3), values: [breakdown.weekdays[i]] }))}
      />
    </ChartCard>
  )
}

export function HoursChart({ breakdown }: { breakdown: SalesBreakdown }) {
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <ChartCard title="What time customers buy" hint="Paid orders by hour, Jakarta time">
      <ColumnChart
        title="Paid orders by hour of the day"
        format="count"
        series={[{ name: 'Paid orders', color: 'var(--cs-series-1)' }]}
        data={breakdown.hours.map((count, hour) => ({ label: `${two(hour)}:00 to ${two(hour)}:59`, short: two(hour), values: [count] }))}
      />
    </ChartCard>
  )
}
