import 'server-only'

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import { CURRENCIES, isCurrency, type Currency } from '@/lib/currency'

import { addDays, REPORT_TIME_ZONE, type Period } from './period'

/**
 * Sales figures for the owner dashboard and the CSV export.
 *
 * Rules that keep the numbers honest:
 * - A sale is an order that was paid (status paid, or refunded later) and is counted on the day it was PAID.
 * - Money is never mixed across currencies: IDR and USD are always reported side by side, never added up.
 * - Refunded orders are shown as gross, refunded and net; top books count only orders that are still paid.
 * - Amounts are in the currency's minor unit (rupiah, cents), exactly as stored.
 * Everything is computed in the database with parameterised SQL; nothing is paged through in JavaScript.
 */

type Row = Record<string, unknown>
type Db = { execute: (query: unknown) => Promise<{ rows: Row[] }> }

const run = async (payload: Payload, query: unknown): Promise<Row[]> => ((payload.db as unknown as { drizzle: Db }).drizzle.execute(query)).then((result) => result.rows)
const num = (value: unknown): number => Number(value ?? 0)

export type CurrencyTotals = {
  currency: Currency
  orders: number
  gross: number
  refundedOrders: number
  refunded: number
  net: number
  units: number
  buyers: number
  /** Net revenue divided by the orders that were not refunded. */
  averageOrder: number
}

export type SeriesPoint = { bucket: string; currency: Currency; gross: number; refunded: number; net: number; orders: number }
export type TopBook = { bookId: number; title: string; authors: string; units: number; revenue: Partial<Record<Currency, number>> }
export type Funnel = { created: number; paid: number; byStatus: Record<string, number>; conversion: number | null }

export type SalesReport = {
  period: Period
  generatedAt: string
  totals: CurrencyTotals[]
  granularity: 'day' | 'month'
  /** Every bucket of the period in order (empty ones included), so charts have no gaps. */
  buckets: string[]
  series: SeriesPoint[]
  topBooks: TopBook[]
  funnel: Funnel
  newBuyers: number
  openOrders: number
}

/** Daily buckets up to about three months, monthly beyond that. */
const DAILY_LIMIT_DAYS = 92

function paidRange(period: Period) {
  const to = period.to.toISOString()
  return period.from ? sql`o.paid_at >= ${period.from.toISOString()}::timestamptz and o.paid_at < ${to}::timestamptz` : sql`o.paid_at < ${to}::timestamptz`
}

function createdRange(period: Period, column: ReturnType<typeof sql.raw>) {
  const to = period.to.toISOString()
  return period.from ? sql`${column} >= ${period.from.toISOString()}::timestamptz and ${column} < ${to}::timestamptz` : sql`${column} < ${to}::timestamptz`
}

const monthOf = (day: string) => `${day.slice(0, 7)}-01`

/** All bucket labels between two Jakarta days, inclusive. */
export function bucketsBetween(fromDay: string, toDay: string, granularity: 'day' | 'month'): string[] {
  const out: string[] = []
  if (granularity === 'day') {
    for (let day = fromDay; day <= toDay; day = addDays(day, 1)) out.push(day)
    return out
  }
  const end = monthOf(toDay)
  for (let month = monthOf(fromDay); month <= end; ) {
    out.push(month)
    const [y, m] = month.split('-').map(Number)
    month = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  }
  return out
}

export async function getSalesReport(payload: Payload, period: Period, now: Date = new Date()): Promise<SalesReport> {
  const range = paidRange(period)
  const sold = sql`o.status in ('paid', 'refunded') and o.paid_at is not null and ${range}`

  // For "all time" the first sale decides where the chart starts.
  let fromDay = period.fromDay
  if (!fromDay) {
    const [first] = await run(payload, sql`select to_char(min(o.paid_at) at time zone ${REPORT_TIME_ZONE}, 'YYYY-MM-DD') as day from orders o where ${sold}`)
    fromDay = (first?.day as string | null) ?? period.toDay
  }
  const spanDays = Math.round((Date.parse(`${period.toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86_400_000) + 1
  const granularity: 'day' | 'month' = spanDays <= DAILY_LIMIT_DAYS ? 'day' : 'month'

  const [totalRows, unitRows, seriesRows, topRows, funnelRows, buyerRows, openRows] = await Promise.all([
    run(
      payload,
      sql`select o.currency,
            count(*)::int as orders,
            coalesce(sum(o.total), 0) as gross,
            (count(*) filter (where o.status = 'refunded'))::int as refunded_orders,
            coalesce(sum(o.total) filter (where o.status = 'refunded'), 0) as refunded,
            count(distinct o.user_id)::int as buyers
          from orders o where ${sold} group by o.currency`,
    ),
    run(
      payload,
      sql`select o.currency, (count(*) filter (where o.status = 'paid'))::int as units
          from order_items i join orders o on o.id = i.order_id where ${sold} group by o.currency`,
    ),
    run(
      payload,
      sql`select to_char(date_trunc(${granularity}, o.paid_at at time zone ${REPORT_TIME_ZONE}), 'YYYY-MM-DD') as bucket,
            o.currency,
            coalesce(sum(o.total), 0) as gross,
            coalesce(sum(o.total) filter (where o.status = 'refunded'), 0) as refunded,
            count(*)::int as orders
          from orders o where ${sold} group by 1, 2 order by 1`,
    ),
    run(
      payload,
      sql`select i.book_id, max(i.title) as title, max(i.authors) as authors, o.currency, count(*)::int as units, coalesce(sum(i.unit_amount), 0) as revenue
          from order_items i join orders o on o.id = i.order_id
          where o.status = 'paid' and o.paid_at is not null and ${range}
          group by i.book_id, o.currency limit 2000`,
    ),
    run(payload, sql`select o.status, count(*)::int as count from orders o where ${createdRange(period, sql.raw('o.created_at'))} group by o.status`),
    run(payload, sql`select count(*)::int as count from users u where u.role = 'buyer' and ${createdRange(period, sql.raw('u.created_at'))}`),
    run(payload, sql`select count(*)::int as count from orders o where o.status = 'pending' and o.expires_at > ${now.toISOString()}::timestamptz`),
  ])

  const units = new Map(unitRows.map((r) => [r.currency as string, num(r.units)]))
  const totals: CurrencyTotals[] = totalRows
    .filter((r) => isCurrency(r.currency))
    .map((r) => {
      const orders = num(r.orders)
      const gross = num(r.gross)
      const refunded = num(r.refunded)
      const refundedOrders = num(r.refunded_orders)
      const kept = orders - refundedOrders
      return {
        currency: r.currency as Currency,
        orders,
        gross,
        refundedOrders,
        refunded,
        net: gross - refunded,
        units: units.get(r.currency as string) ?? 0,
        buyers: num(r.buyers),
        averageOrder: kept > 0 ? Math.round((gross - refunded) / kept) : 0,
      }
    })
    .sort((a, b) => CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency))

  const series: SeriesPoint[] = seriesRows
    .filter((r) => isCurrency(r.currency))
    .map((r) => ({ bucket: r.bucket as string, currency: r.currency as Currency, gross: num(r.gross), refunded: num(r.refunded), net: num(r.gross) - num(r.refunded), orders: num(r.orders) }))

  const books = new Map<number, TopBook>()
  for (const r of topRows) {
    if (!isCurrency(r.currency)) continue
    const id = num(r.book_id)
    const book = books.get(id) ?? { bookId: id, title: String(r.title), authors: String(r.authors), units: 0, revenue: {} }
    book.units += num(r.units)
    book.revenue[r.currency as Currency] = (book.revenue[r.currency as Currency] ?? 0) + num(r.revenue)
    books.set(id, book)
  }
  const topBooks = [...books.values()].sort((a, b) => b.units - a.units || a.title.localeCompare(b.title)).slice(0, 10)

  const byStatus = Object.fromEntries(funnelRows.map((r) => [String(r.status), num(r.count)]))
  const created = Object.values(byStatus).reduce((sum, n) => sum + n, 0)
  const paid = (byStatus.paid ?? 0) + (byStatus.refunded ?? 0)

  return {
    period,
    generatedAt: now.toISOString(),
    totals,
    granularity,
    buckets: bucketsBetween(fromDay, period.toDay, granularity),
    series,
    topBooks,
    funnel: { created, paid, byStatus, conversion: created > 0 ? paid / created : null },
    newBuyers: num(buyerRows[0]?.count),
    openOrders: num(openRows[0]?.count),
  }
}

export type SalesBreakdown = {
  /** New customer accounts per bucket, aligned with report.buckets. */
  newCustomers: number[]
  /** Copies still sold per category (a book in two categories counts in both). */
  categories: { name: string; units: number }[]
  /** Paid orders by weekday, Monday first, Jakarta time. */
  weekdays: number[]
  /** Paid orders by hour of the day (0-23), Jakarta time. */
  hours: number[]
}

/** The extra series behind the charts. Same period, bucketing and time zone as the report they belong to. */
export async function getSalesBreakdown(payload: Payload, report: SalesReport): Promise<SalesBreakdown> {
  const { period, granularity } = report
  const range = paidRange(period)
  const sold = sql`o.status in ('paid', 'refunded') and o.paid_at is not null and ${range}`
  const [customerRows, categoryRows, weekdayRows, hourRows] = await Promise.all([
    run(
      payload,
      sql`select to_char(date_trunc(${granularity}, u.created_at at time zone ${REPORT_TIME_ZONE}), 'YYYY-MM-DD') as bucket, count(*)::int as count
          from users u where u.role = 'buyer' and ${createdRange(period, sql.raw('u.created_at'))} group by 1`,
    ),
    run(
      payload,
      sql`select c.name, count(*)::int as units
          from order_items i
          join orders o on o.id = i.order_id
          join books_rels r on r.parent_id = i.book_id and r.path = 'categories'
          join categories c on c.id = r.categories_id
          where o.status = 'paid' and o.paid_at is not null and ${range}
          group by c.name order by units desc, c.name limit 10`,
    ),
    run(payload, sql`select extract(isodow from o.paid_at at time zone ${REPORT_TIME_ZONE})::int as day, count(*)::int as count from orders o where ${sold} group by 1`),
    run(payload, sql`select extract(hour from o.paid_at at time zone ${REPORT_TIME_ZONE})::int as hour, count(*)::int as count from orders o where ${sold} group by 1`),
  ])
  const customers = new Map(customerRows.map((r) => [String(r.bucket), num(r.count)]))
  const weekdays = Array.from({ length: 7 }, () => 0)
  for (const r of weekdayRows) weekdays[num(r.day) - 1] = num(r.count)
  const hours = Array.from({ length: 24 }, () => 0)
  for (const r of hourRows) hours[num(r.hour)] = num(r.count)
  return {
    newCustomers: report.buckets.map((bucket) => customers.get(bucket) ?? 0),
    categories: categoryRows.map((r) => ({ name: String(r.name), units: num(r.units) })),
    weekdays,
    hours,
  }
}

export type SalesLine = { orderNumber: string; paidAt: string; status: string; currency: string; bookId: number; title: string; unitAmount: number }
export const MAX_EXPORT_LINES = 50_000

/** One row per book sold, for accountants. Newest sale last. Capped so one request cannot exhaust memory. */
export async function getSalesLines(payload: Payload, period: Period): Promise<{ lines: SalesLine[]; truncated: boolean }> {
  const sold = sql`o.status in ('paid', 'refunded') and o.paid_at is not null and ${paidRange(period)}`
  const rows = await run(
    payload,
    sql`select o.order_number, o.paid_at, o.status, o.currency, i.book_id, i.title, i.unit_amount
        from order_items i join orders o on o.id = i.order_id
        where ${sold} order by o.paid_at, o.id, i.id limit ${MAX_EXPORT_LINES + 1}`,
  )
  return {
    truncated: rows.length > MAX_EXPORT_LINES,
    lines: rows.slice(0, MAX_EXPORT_LINES).map((r) => ({
      orderNumber: String(r.order_number),
      paidAt: new Date(r.paid_at as string | Date).toISOString(),
      status: String(r.status),
      currency: String(r.currency),
      bookId: num(r.book_id),
      title: String(r.title),
      unitAmount: num(r.unit_amount),
    })),
  }
}
